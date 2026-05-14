import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { supabase } from "../../src/lib/supabase";

type ShipmentRow = {
  id: string;
  order_id?: string | null;
  tracking_code?: string | null;
  buyer_user_id?: string | null;
  seller_user_id?: string | null;
  current_handler_user_id?: string | null;
  assigned_driver_id?: string | null;
  assigned_to_user_id?: string | null;
  delivery_status?: string | null;
  current_status?: string | null;
  delivery_proof_status?: string | null;
  delivery_proof_photo_url?: string | null;
  delivery_signature_url?: string | null;
  delivery_qr_token?: string | null;
  delivery_confirmed_by?: string | null;
  delivery_confirmed_at?: string | null;
};

type DeliveryProofRow = {
  id: string;
  shipment_id: string;
  driver_user_id: string;
  buyer_user_id?: string | null;
  proof_photo_url?: string | null;
  signature_url?: string | null;
  qr_token?: string | null;
  proof_status?: string | null;
  created_at?: string | null;
  confirmed_at?: string | null;
};

type WorkClientRow = {
  id: string;
  company_name?: string | null;
  display_name?: string | null;
  full_name?: string | null;
};

function makeToken() {
  return `DP-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`.toUpperCase();
}

function fileExt(uri: string) {
  const clean = uri.split("?")[0];
  return clean.split(".").pop() || "jpg";
}

async function uploadImage(uri: string, path: string) {
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: "base64",
  });

  const ext = fileExt(uri).toLowerCase();

  const contentType =
    ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";

  const { error } = await supabase.storage
    .from("delivery-proofs")
    .upload(path, decode(base64), {
      contentType,
      upsert: true,
    });

  if (error) throw error;

  const { data } = supabase.storage.from("delivery-proofs").getPublicUrl(path);

  return data.publicUrl;
}

async function getProofImageUrl(pathOrUrl?: string | null) {
  const raw = String(pathOrUrl || "").trim();
  if (!raw) return "";

  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    return raw;
  }

  const cleanPath = raw.replace(/^\/+/, "");

  const { data } = supabase.storage.from("delivery-proofs").getPublicUrl(cleanPath);

  return data.publicUrl || "";
}

function StatusPill({ confirmed }: { confirmed: boolean }) {
  return (
    <View
      style={{
        backgroundColor: confirmed ? "rgba(22,163,74,0.12)" : "rgba(245,158,11,0.14)",
        borderWidth: 1,
        borderColor: confirmed ? "rgba(134,239,172,0.9)" : "rgba(253,186,116,0.9)",
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 7,
      }}
    >
      <Text
        style={{
          color: confirmed ? "#166534" : "#92400e",
          fontSize: 11,
          fontWeight: "900",
        }}
      >
        {confirmed ? "Confirmed" : "Awaiting"}
      </Text>
    </View>
  );
}

function GlassCard({ children }: { children: React.ReactNode }) {
  return (
    <View
      style={{
        backgroundColor: "rgba(255,255,255,0.82)",
        borderRadius: 26,
        borderWidth: 1,
        borderColor: "rgba(201,220,255,0.9)",
        padding: 14,
        marginBottom: 14,
        shadowColor: "#0f172a",
        shadowOpacity: 0.08,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 10 },
      }}
    >
      {children}
    </View>
  );
}

function PremiumButton({
  label,
  onPress,
  disabled,
  tone = "dark",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: "dark" | "green" | "light";
}) {
  const backgroundColor =
    tone === "green" ? "#dcfce7" : tone === "light" ? "#ffffff" : "#081534";

  const color = tone === "green" ? "#166534" : tone === "light" ? "#081534" : "#ffffff";

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={{
        flex: 1,
        minHeight: 48,
        borderRadius: 999,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 12,
        backgroundColor,
        borderWidth: 1,
        borderColor: tone === "green" ? "#86efac" : "#dbe7ff",
        opacity: disabled ? 0.45 : 1,
        shadowColor: "#0f172a",
        shadowOpacity: disabled ? 0 : 0.08,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 5 },
      }}
    >
      <Text style={{ color, fontSize: 13, fontWeight: "900" }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function DeliveryProofScreen() {
  const params = useLocalSearchParams<{
    shipmentId?: string | string[];
    deliveryId?: string | string[];
  }>();

  const shipmentId = String(
    (Array.isArray(params.shipmentId) ? params.shipmentId[0] : params.shipmentId) ||
      (Array.isArray(params.deliveryId) ? params.deliveryId[0] : params.deliveryId) ||
      ""
  );

  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(18)).current;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [currentUserId, setCurrentUserId] = useState("");
  const [shipment, setShipment] = useState<ShipmentRow | null>(null);
  const [proof, setProof] = useState<DeliveryProofRow | null>(null);

  const [photoUri, setPhotoUri] = useState("");
  const [photoFailed, setPhotoFailed] = useState(false);
  const [signatureText, setSignatureText] = useState("");
  const [qrInput, setQrInput] = useState("");

  const [buyerCompanyName, setBuyerCompanyName] = useState("");

  const isDriver = useMemo(() => {
    if (!shipment || !currentUserId) return false;

    return (
      shipment.current_handler_user_id === currentUserId ||
      shipment.assigned_driver_id === currentUserId ||
      shipment.assigned_to_user_id === currentUserId
    );
  }, [shipment, currentUserId]);

  const isBuyer = useMemo(() => {
    return !!shipment?.buyer_user_id && shipment.buyer_user_id === currentUserId;
  }, [shipment, currentUserId]);

  const isConfirmed =
    shipment?.delivery_proof_status === "confirmed" || proof?.proof_status === "confirmed";

  const proofToken = proof?.qr_token || shipment?.delivery_qr_token || "";

  const loadData = async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      if (!shipmentId) throw new Error("Missing shipment id.");

      const { data: shipmentRow, error: shipmentError } = await supabase
        .from("shipments")
        .select("*")
        .eq("id", shipmentId)
        .maybeSingle();

      if (shipmentError) throw shipmentError;
      if (!shipmentRow) throw new Error("Shipment not found.");

      const safeShipment = shipmentRow as ShipmentRow;
      setShipment(safeShipment);
      setPhotoFailed(false);

      let companyBuyerName = "";

      if (safeShipment.order_id) {
        const { data: orderRow } = await supabase
          .from("work_orders")
          .select("id, client_id")
          .eq("id", safeShipment.order_id)
          .maybeSingle();

        if (orderRow?.client_id) {
          const { data: clientRow } = await supabase
            .from("work_clients")
            .select("id, company_name, display_name, full_name")
            .eq("id", orderRow.client_id)
            .maybeSingle();

          const client = clientRow as WorkClientRow | null;

          companyBuyerName =
            client?.company_name || client?.display_name || client?.full_name || "";
        }
      }

      setBuyerCompanyName(companyBuyerName);

      const { data: proofRow, error: proofError } = await supabase
        .from("delivery_proofs")
        .select("*")
        .eq("shipment_id", shipmentId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (proofError) throw proofError;

      setProof((proofRow as DeliveryProofRow) || null);

      const rawPhoto = proofRow?.proof_photo_url || safeShipment.delivery_proof_photo_url || "";
      const finalPhotoUrl = await getProofImageUrl(rawPhoto);

      setPhotoFailed(false);
      setPhotoUri(finalPhotoUrl);

      if (safeShipment.delivery_signature_url) setSignatureText(safeShipment.delivery_signature_url);
      if (safeShipment.delivery_qr_token) setQrInput(safeShipment.delivery_qr_token);

      if (proofRow?.signature_url) setSignatureText(proofRow.signature_url);
      if (proofRow?.qr_token) setQrInput(proofRow.qr_token);

      if (!proofRow?.signature_url && !safeShipment.delivery_signature_url) {
        if (companyBuyerName) {
          setSignatureText(companyBuyerName);
        } else if (safeShipment.buyer_user_id) {
          const { data: buyerRow } = await supabase
            .from("buyer_profiles")
            .select("display_name")
            .eq("user_id", safeShipment.buyer_user_id)
            .maybeSingle();

          if (buyerRow?.display_name) setSignatureText(buyerRow.display_name);
        }
      }
    } catch (err: any) {
      Alert.alert("Load failed", err?.message || "Could not load delivery proof.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [shipmentId]);

  useEffect(() => {
    if (!loading) {
      Animated.parallel([
        Animated.timing(fade, {
          toValue: 1,
          duration: 380,
          useNativeDriver: true,
        }),
        Animated.timing(slide, {
          toValue: 0,
          duration: 380,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [loading]);

  const takeProofPhoto = async () => {
    try {
      if (!isDriver) {
        Alert.alert("Driver only", "Only the current delivery driver can add proof.");
        return;
      }

      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Camera needed", "Allow camera access to take delivery proof.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.7,
        allowsEditing: false,
      });

      if (result.canceled) return;

      setPhotoUri(result.assets[0].uri);
      setPhotoFailed(false);
    } catch (err: any) {
      Alert.alert("Camera failed", err?.message || "Could not take proof photo.");
    }
  };

  const saveProof = async () => {
    try {
      if (!shipment || !currentUserId) return;

      if (!isDriver) {
        Alert.alert("Driver only", "Only the current delivery driver can save proof.");
        return;
      }

      if (!photoUri) {
        Alert.alert("Missing photo", "Take a delivery proof photo first.");
        return;
      }

      setSaving(true);

      let proofPhotoUrl = photoUri;

      if (!photoUri.startsWith("http")) {
        const ext = fileExt(photoUri);
        proofPhotoUrl = await uploadImage(photoUri, `${shipment.id}/proof-${Date.now()}.${ext}`);
      }

      const token = proof?.qr_token || shipment.delivery_qr_token || makeToken();

      if (proof?.id) {
        const { error } = await supabase
          .from("delivery_proofs")
          .update({
            proof_photo_url: proofPhotoUrl,
            qr_token: token,
            proof_status: "waiting_buyer",
          })
          .eq("id", proof.id);

        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("delivery_proofs")
          .insert({
            shipment_id: shipment.id,
            driver_user_id: currentUserId,
            buyer_user_id: shipment.buyer_user_id || null,
            proof_photo_url: proofPhotoUrl,
            qr_token: token,
            proof_status: "waiting_buyer",
          })
          .select("*")
          .single();

        if (error) throw error;
        setProof(data as DeliveryProofRow);
      }

      const { error: shipmentError } = await supabase
        .from("shipments")
        .update({
          delivery_proof_status: "waiting_buyer",
          delivery_proof_photo_url: proofPhotoUrl,
          delivery_qr_token: token,
          updated_at: new Date().toISOString(),
        })
        .eq("id", shipment.id);

      if (shipmentError) throw shipmentError;

      await supabase.from("shipment_events").insert({
        shipment_id: shipment.id,
        event_type: "delivery_proof_submitted",
        event_title: "Delivery proof submitted",
        event_note: "Buyer confirmation is required.",
        actor_user_id: currentUserId,
        visible_to_customer: true,
        created_at: new Date().toISOString(),
      });

      const { data: chatRow } = await supabase
        .from("delivery_chats")
        .select("id")
        .eq("shipment_id", shipment.id)
        .maybeSingle();

      if (chatRow?.id) {
        await supabase.from("delivery_chat_messages").insert({
          chat_id: chatRow.id,
          sender_id: currentUserId,
          message_type: "system",
          message_text: "📸 Delivery proof submitted. Buyer confirmation is needed.",
          translated_text: null,
          created_at: new Date().toISOString(),
        });
      }

      Alert.alert("Saved", "Buyer can now confirm.");
      await loadData();
    } catch (err: any) {
      Alert.alert("Save failed", err?.message || "Could not save proof.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelivery = async () => {
    try {
      if (!shipment || !proof || !currentUserId) return;

      if (!isBuyer) {
        Alert.alert("Buyer only", "Only the buyer can confirm this delivery.");
        return;
      }

      if (!signatureText.trim()) {
        Alert.alert("Name needed", "Please enter your name.");
        return;
      }

      if (!qrInput.trim() || qrInput.trim() !== proof.qr_token) {
        Alert.alert("Wrong code", "The confirmation code does not match.");
        return;
      }

      setSaving(true);

      const now = new Date().toISOString();

      const { error: proofError } = await supabase
        .from("delivery_proofs")
        .update({
          signature_url: signatureText.trim(),
          proof_status: "confirmed",
          confirmed_at: now,
        })
        .eq("id", proof.id);

      if (proofError) throw proofError;

      const { error: shipmentError } = await supabase
        .from("shipments")
        .update({
          delivery_status: "delivered",
          current_status: "delivered",
          delivery_proof_status: "confirmed",
          delivery_signature_url: signatureText.trim(),
          delivery_confirmed_by: currentUserId,
          delivery_confirmed_at: now,
          delivered_at: now,
          updated_at: now,
        })
        .eq("id", shipment.id);

      if (shipmentError) throw shipmentError;

      await supabase.from("shipment_events").insert({
        shipment_id: shipment.id,
        event_type: "delivery_confirmed",
        event_title: "Delivery confirmed",
        event_note: "Buyer confirmed delivery.",
        actor_user_id: currentUserId,
        visible_to_customer: true,
        created_at: now,
      });

      const { data: chatRow } = await supabase
        .from("delivery_chats")
        .select("id")
        .eq("shipment_id", shipment.id)
        .maybeSingle();

      if (chatRow?.id) {
        await supabase.from("delivery_chat_messages").insert({
          chat_id: chatRow.id,
          sender_id: currentUserId,
          message_type: "system",
          message_text: "✅ Delivery confirmed by buyer.",
          translated_text: null,
          created_at: now,
        });
      }

      Alert.alert("Confirmed", "Delivery completed.");
      await loadData();
    } catch (err: any) {
      Alert.alert("Confirm failed", err?.message || "Could not confirm delivery.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#eef5ff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "800" }}>
            Loading proof...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#eef5ff" }}>
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 280,
          backgroundColor: "#dbeafe",
        }}
      />
      <View
        style={{
          position: "absolute",
          top: 40,
          right: -80,
          width: 220,
          height: 220,
          borderRadius: 110,
          backgroundColor: "rgba(96,165,250,0.28)",
        }}
      />
      <View
        style={{
          position: "absolute",
          top: 130,
          left: -70,
          width: 180,
          height: 180,
          borderRadius: 90,
          backgroundColor: "rgba(14,165,233,0.18)",
        }}
      />

      <Animated.ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: 34,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{
          opacity: fade,
          transform: [{ translateY: slide }],
        }}
      >
        <View
          style={{
            backgroundColor: "#081534",
            borderRadius: 30,
            padding: 18,
            marginBottom: 14,
            shadowColor: "#081534",
            shadowOpacity: 0.18,
            shadowRadius: 20,
            shadowOffset: { width: 0, height: 12 },
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Pressable
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace("/company-stack/delivery-driver");
              }}
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: "rgba(255,255,255,0.12)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 22, color: "#ffffff", fontWeight: "900" }}>‹</Text>
            </Pressable>

            <View style={{ flex: 1 }}>
              <Text style={{ color: "#bfdbfe", fontSize: 11, fontWeight: "900" }}>
                DELIVERY VERIFICATION
              </Text>
              <Text style={{ color: "#ffffff", fontSize: 25, fontWeight: "900", marginTop: 2 }}>
                Delivery Proof
              </Text>
              <Text style={{ color: "#cbd5e1", fontSize: 12, fontWeight: "800", marginTop: 3 }}>
                {shipment?.tracking_code || "Shipment"} ·{" "}
                {isConfirmed ? "confirmed" : shipment?.delivery_proof_status || "pending"}
              </Text>
            </View>

            <StatusPill confirmed={isConfirmed} />
          </View>
        </View>

        <GlassCard>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 10 }}>
            <View>
              <Text style={{ color: "#0f172a", fontSize: 18, fontWeight: "900" }}>
                Delivery Evidence
              </Text>
              <Text style={{ color: "#64748b", fontSize: 12, fontWeight: "700", marginTop: 2 }}>
                Photo proof from the handler
              </Text>
            </View>

            {!!photoUri ? (
              <Pressable onPress={() => Linking.openURL(photoUri)}>
                <Text style={{ color: "#2563eb", fontSize: 12, fontWeight: "900" }}>
                  View
                </Text>
              </Pressable>
            ) : null}
          </View>

          {photoUri && !photoFailed ? (
            <Pressable onPress={() => Linking.openURL(photoUri)}>
              <Image
                source={{ uri: `${photoUri}?t=${Date.now()}` }}
                style={{
                  width: "100%",
                  height: 218,
                  borderRadius: 22,
                  backgroundColor: "#e5e7eb",
                }}
                resizeMode="cover"
                onError={() => {
                  console.log("Proof photo failed:", photoUri);
                  setPhotoFailed(true);
                }}
              />
            </Pressable>
          ) : (
            <View
              style={{
                height: 180,
                borderRadius: 22,
                backgroundColor: "rgba(219,234,254,0.58)",
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1,
                borderColor: "#dbe7ff",
              }}
            >
              <Text style={{ color: "#64748b", fontWeight: "900", fontSize: 13 }}>
                {photoFailed ? "Photo could not load" : "No photo yet"}
              </Text>
            </View>
          )}

          <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
            <PremiumButton
              label="Take Photo"
              onPress={takeProofPhoto}
              disabled={!isDriver || isConfirmed || saving}
              tone="dark"
            />
            <PremiumButton
              label={saving ? "Saving..." : "Save Proof"}
              onPress={saveProof}
              disabled={!isDriver || isConfirmed || saving}
              tone="green"
            />
          </View>
        </GlassCard>

        <GlassCard>
          <Text style={{ color: "#64748b", fontSize: 11, fontWeight: "900" }}>SECURE QR CODE</Text>
          <Text
            selectable
            style={{
              color: "#081534",
              fontSize: 18,
              fontWeight: "900",
              marginTop: 7,
              letterSpacing: 0.4,
              lineHeight: 25,
            }}
            numberOfLines={2}
          >
            {proofToken || "—"}
          </Text>
        </GlassCard>

        <GlassCard>
          <Text style={{ color: "#0f172a", fontSize: 18, fontWeight: "900", marginBottom: 4 }}>
            Buyer Confirmation
          </Text>
          <Text style={{ color: "#64748b", fontSize: 12, fontWeight: "700", marginBottom: 12 }}>
            Confirm the company name and QR code before completing delivery.
          </Text>

          <TextInput
            value={signatureText}
            onChangeText={setSignatureText}
            placeholder="Buyer name"
            placeholderTextColor="#94a3b8"
            editable={isBuyer && !isConfirmed && !saving}
            style={{
              backgroundColor: "rgba(255,255,255,0.95)",
              borderWidth: 1,
              borderColor: "#dbe7ff",
              borderRadius: 18,
              paddingHorizontal: 14,
              paddingVertical: 13,
              color: "#111827",
              fontWeight: "900",
              marginBottom: 10,
              opacity: isBuyer && !isConfirmed ? 1 : 0.78,
            }}
          />

          <TextInput
            value={qrInput}
            onChangeText={(value) => setQrInput(value.toUpperCase())}
            placeholder="QR code"
            placeholderTextColor="#94a3b8"
            autoCapitalize="characters"
            editable={isBuyer && !isConfirmed && !saving}
            style={{
              backgroundColor: "rgba(255,255,255,0.95)",
              borderWidth: 1,
              borderColor: "#dbe7ff",
              borderRadius: 18,
              paddingHorizontal: 14,
              paddingVertical: 13,
              color: "#111827",
              fontWeight: "900",
              marginBottom: 12,
              opacity: isBuyer && !isConfirmed ? 1 : 0.78,
            }}
          />

          {isConfirmed ? (
            <View
              style={{
                backgroundColor: "#dcfce7",
                borderWidth: 1,
                borderColor: "#86efac",
                borderRadius: 18,
                paddingVertical: 14,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#166534", fontWeight: "900" }}>Delivery confirmed</Text>
            </View>
          ) : (
            <PremiumButton
              label={saving ? "Confirming..." : "Confirm Delivery"}
              onPress={confirmDelivery}
              disabled={!isBuyer || !proof?.id || saving}
              tone="green"
            />
          )}
        </GlassCard>
      </Animated.ScrollView>
    </SafeAreaView>
  );
}