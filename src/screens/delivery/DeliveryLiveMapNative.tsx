// app/company-stack/delivery-live-map.tsx

import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

const LANGUAGES: LangOption[] = [
  { code: "en", label: "English" },
  { code: "ss", label: "siSwati" },
  { code: "zu", label: "isiZulu" },
  { code: "xh", label: "isiXhosa" },
  { code: "st", label: "Sesotho" },
  { code: "tn", label: "Setswana" },
  { code: "af", label: "Afrikaans" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "pt", label: "Portuguese" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "nl", label: "Dutch" },
  { code: "sv", label: "Swedish" },
  { code: "no", label: "Norwegian" },
  { code: "da", label: "Danish" },
  { code: "fi", label: "Finnish" },
  { code: "pl", label: "Polish" },
  { code: "cs", label: "Czech" },
  { code: "sk", label: "Slovak" },
  { code: "hu", label: "Hungarian" },
  { code: "ro", label: "Romanian" },
  { code: "bg", label: "Bulgarian" },
  { code: "el", label: "Greek" },
  { code: "uk", label: "Ukrainian" },
  { code: "ru", label: "Russian" },
  { code: "tr", label: "Turkish" },
  { code: "ar", label: "Arabic" },
  { code: "he", label: "Hebrew" },
  { code: "fa", label: "Persian" },
  { code: "ur", label: "Urdu" },
  { code: "hi", label: "Hindi" },
  { code: "bn", label: "Bengali" },
  { code: "ta", label: "Tamil" },
  { code: "te", label: "Telugu" },
  { code: "mr", label: "Marathi" },
  { code: "gu", label: "Gujarati" },
  { code: "pa", label: "Punjabi" },
  { code: "sw", label: "Swahili" },
  { code: "am", label: "Amharic" },
  { code: "zh", label: "Chinese" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "vi", label: "Vietnamese" },
  { code: "th", label: "Thai" },
  { code: "id", label: "Indonesian" },
  { code: "ms", label: "Malay" },
  { code: "tl", label: "Filipino" },
];
import ConversationHelper, {
  PickedMedia,
} from "../../../src/components/ConversationHelper";

type ShipmentRow = {
  id: string;
  tracking_code?: string | null;
  title?: string | null;
  current_status?: string | null;
  delivery_status?: string | null;
  current_location_label?: string | null;
  current_lat?: number | null;
  current_lng?: number | null;
  pickup_lat?: number | null;
  pickup_lng?: number | null;
  destination_lat?: number | null;
  destination_lng?: number | null;
  current_handler_user_id?: string | null;
};

type DeliveryProfileRow = {
  display_name?: string | null;
  phone?: string | null;
  vehicle_type?: string | null;
};

type ChatPersonRow = {
  user_id: string;
  name: string;
  phone?: string | null;
  avatar_url?: string | null;
  role: "buyer" | "seller" | "driver";
};

type DeliveryChatRow = {
  id: string;
  shipment_id?: string | null;
  buyer_user_id?: string | null;
  seller_user_id?: string | null;
  driver_user_id?: string | null;
};

type DeliveryMessageRow = {
  id: string;
  chat_id: string;
  sender_id: string;
  message_text?: string | null;
  translated_text?: string | null;
  message_type?: string | null;
  created_at?: string | null;
};

type LangOption = {
  code: string;
  label: string;
};

function formatStatus(value?: string | null) {
  return String(value || "tracking").replace(/_/g, " ");
}

function routeColor(status?: string | null) {
  const safe = String(status || "").toLowerCase();
  if (safe.includes("delayed")) return "#f97316";
  if (safe.includes("delivered")) return "#16a34a";
  if (safe.includes("reject") || safe.includes("failed")) return "#dc2626";
  if (safe.includes("picked") || safe.includes("transit")) return "#2563eb";
  return "#5a8dee";
}

function formatTime(value?: string | null) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function DeliveryLiveMapScreen() {
  const params = useLocalSearchParams<{
    shipmentId?: string | string[];
    deliveryId?: string | string[];
  }>();

  const shipmentId =
    (Array.isArray(params.shipmentId) ? params.shipmentId[0] : params.shipmentId) ||
    (Array.isArray(params.deliveryId) ? params.deliveryId[0] : params.deliveryId) ||
    "";

  const mapRef = useRef<any>(null);
  const listRef = useRef<FlatList<DeliveryMessageRow>>(null);

  const [loading, setLoading] = useState(true);
  const [shipment, setShipment] = useState<ShipmentRow | null>(null);
  const [driver, setDriver] = useState<DeliveryProfileRow | null>(null);
  const [chat, setChat] = useState<DeliveryChatRow | null>(null);
  const [messages, setMessages] = useState<DeliveryMessageRow[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [text, setText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [sending, setSending] = useState(false);

  const [showTranslateModal, setShowTranslateModal] = useState(false);
const [selectedMessage, setSelectedMessage] = useState<DeliveryMessageRow | null>(null);
const [translatingMessageId, setTranslatingMessageId] = useState("");
const [langSearch, setLangSearch] = useState("");

  const [viewMode, setViewMode] = useState<"split" | "map" | "chat">("split");
  const [chatPeople, setChatPeople] = useState<ChatPersonRow[]>([]);
const [previewPerson, setPreviewPerson] = useState<ChatPersonRow | null>(null);

  const mapFlex = viewMode === "map" ? 1 : viewMode === "chat" ? 0 : 0.52;
  const chatFlex = viewMode === "chat" ? 1 : viewMode === "map" ? 0 : 0.48;

  const loadChatPeople = async (activeChat: DeliveryChatRow) => {
  const people: ChatPersonRow[] = [];

  if (activeChat.buyer_user_id) {
    const { data } = await supabase
      .from("buyer_profiles")
      .select("user_id, display_name, phone, avatar_url")
      .eq("user_id", activeChat.buyer_user_id)
      .maybeSingle();

    people.push({
      user_id: activeChat.buyer_user_id,
      name: data?.display_name || "Buyer",
      phone: data?.phone || null,
      avatar_url: data?.avatar_url || null,
      role: "buyer",
    });
  }

  if (activeChat.seller_user_id) {
    const { data } = await supabase
      .from("seller_profiles")
      .select("user_id, store_name, display_name, phone, avatar_url")
      .eq("user_id", activeChat.seller_user_id)
      .maybeSingle();

    people.push({
      user_id: activeChat.seller_user_id,
      name: data?.store_name || data?.display_name || "Seller",
      phone: data?.phone || null,
      avatar_url: data?.avatar_url || null,
      role: "seller",
    });
  }

  if (activeChat.driver_user_id) {
    const { data } = await supabase
      .from("delivery_profiles")
      .select("user_id, display_name, phone, avatar_url")
      .eq("user_id", activeChat.driver_user_id)
      .maybeSingle();

    people.push({
      user_id: activeChat.driver_user_id,
      name: data?.display_name || "Driver",
      phone: data?.phone || null,
      avatar_url: data?.avatar_url || null,
      role: "driver",
    });
  }

  setChatPeople(people);
};

  const loadAll = async () => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id || "";
      setCurrentUserId(uid);

      if (!shipmentId) throw new Error("No shipment id was provided.");

      const { data: shipmentRow, error: shipmentError } = await supabase
        .from("shipments")
        .select("*")
        .eq("id", shipmentId)
        .maybeSingle();

      if (shipmentError) throw shipmentError;
      if (!shipmentRow) throw new Error("Shipment not found.");

      const safeShipment = shipmentRow as ShipmentRow;
      setShipment(safeShipment);

      const driverUserId = safeShipment.current_handler_user_id || "";
      if (driverUserId) {
        const { data: driverRow } = await supabase
          .from("delivery_profiles")
          .select("display_name, phone, vehicle_type")
          .eq("user_id", driverUserId)
          .maybeSingle();

        setDriver((driverRow as DeliveryProfileRow) || null);
      }

      const { data: chatRow } = await supabase
        .from("delivery_chats")
        .select("*")
        .eq("shipment_id", shipmentId)
        .maybeSingle();

      if (chatRow) {
        const safeChat = chatRow as DeliveryChatRow;
        setChat(safeChat);

        await loadChatPeople(safeChat);

        const { data: messageRows } = await supabase
          .from("delivery_chat_messages")
          .select("*")
          .eq("chat_id", safeChat.id)
          .order("created_at", { ascending: true });

        setMessages((messageRows || []) as DeliveryMessageRow[]);
      }
    } catch (err: any) {
      Alert.alert("Map error", err?.message || "Could not load live map.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [shipmentId]);

  useEffect(() => {
    if (!shipmentId) return;

    const channel = supabase
      .channel(`live-map-${shipmentId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "shipments",
          filter: `id=eq.${shipmentId}`,
        },
        (payload) => {
          const next = payload.new as ShipmentRow;
          setShipment(next);

          if (next.current_lat && next.current_lng) {
            mapRef.current?.animateToRegion(
              {
                latitude: next.current_lat,
                longitude: next.current_lng,
                latitudeDelta: 0.025,
                longitudeDelta: 0.025,
              },
              700
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [shipmentId]);

  useEffect(() => {
    if (!chat?.id) return;

    const channel = supabase
      .channel(`live-map-chat-${chat.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "delivery_chat_messages",
          filter: `chat_id=eq.${chat.id}`,
        },
        (payload) => {
          const nextMessage = payload.new as DeliveryMessageRow;

          setMessages((prev) => {
            const withoutTemp = prev.filter(
              (item) =>
                !item.id.startsWith("temp-") ||
                item.message_text !== nextMessage.message_text
            );

            if (withoutTemp.some((item) => item.id === nextMessage.id)) {
              return withoutTemp;
            }

            return [...withoutTemp, nextMessage];
          });

          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [chat?.id]);

  const status = shipment?.delivery_status || shipment?.current_status || "tracking";

  const driverCoordinate = useMemo(() => {
    if (!shipment?.current_lat || !shipment?.current_lng) return null;
    return {
      latitude: shipment.current_lat,
      longitude: shipment.current_lng,
    };
  }, [shipment?.current_lat, shipment?.current_lng]);

  const pickupCoordinate = useMemo(() => {
    if (!shipment?.pickup_lat || !shipment?.pickup_lng) return null;
    return {
      latitude: shipment.pickup_lat,
      longitude: shipment.pickup_lng,
    };
  }, [shipment?.pickup_lat, shipment?.pickup_lng]);

  const destinationCoordinate = useMemo(() => {
    if (!shipment?.destination_lat || !shipment?.destination_lng) return null;
    return {
      latitude: shipment.destination_lat,
      longitude: shipment.destination_lng,
    };
  }, [shipment?.destination_lat, shipment?.destination_lng]);

  const routePoints = useMemo(() => {
    return [pickupCoordinate, driverCoordinate, destinationCoordinate].filter(
      Boolean
    ) as { latitude: number; longitude: number }[];
  }, [pickupCoordinate, driverCoordinate, destinationCoordinate]);

  const initialRegion = {
    latitude: driverCoordinate?.latitude || pickupCoordinate?.latitude || 24.15954,
    longitude: driverCoordinate?.longitude || pickupCoordinate?.longitude || 120.65412,
    latitudeDelta: 0.035,
    longitudeDelta: 0.035,
  };

  const callDriver = () => {
    const phone = String(driver?.phone || "").trim();

    if (!phone) {
      Alert.alert("No phone", "Driver phone number is not available yet.");
      return;
    }

    Linking.openURL(`tel:${phone}`).catch(() => {
      Alert.alert("Call failed", "Could not open phone dialer.");
    });
  };

  const sendMessage = async (body: string, translation?: string | null) => {
    try {
      const clean = String(body || "").trim();
      if (!clean || !chat?.id || !currentUserId) return;

      setSending(true);

      const tempMessage: DeliveryMessageRow = {
        id: `temp-${Date.now()}`,
        chat_id: chat.id,
        sender_id: currentUserId,
        message_type: "text",
        message_text: clean,
        translated_text: translation || null,
        created_at: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, tempMessage]);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);

      const { error } = await supabase.from("delivery_chat_messages").insert({
        chat_id: chat.id,
        sender_id: currentUserId,
        message_type: "text",
        message_text: clean,
        translated_text: translation || null,
        created_at: new Date().toISOString(),
      });

      if (error) throw error;

      setText("");
      setTranslatedText("");
    } catch (err: any) {
      Alert.alert("Send failed", err?.message || "Could not send message.");
    } finally {
      setSending(false);
    }
  };

  const handlePickMedia = async (media: PickedMedia) => {
    try {
      if (!chat?.id || !currentUserId) return;

      await supabase.from("delivery_chat_messages").insert({
        chat_id: chat.id,
        sender_id: currentUserId,
        message_type: media.kind,
        message_text: media.name || media.kind,
        translated_text: null,
        created_at: new Date().toISOString(),
      });

      Alert.alert("Media added", `${media.kind} was added to the chat.`);
    } catch (err: any) {
      Alert.alert("Media failed", err?.message || "Could not send media.");
    }
  };

  const translateMessageTo = async (message: DeliveryMessageRow, toLang: string) => {
  try {
    const clean = String(message.message_text || "").trim();
    if (!clean) return;

    setTranslatingMessageId(message.id);

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;

    const accessToken = sessionData.session?.access_token;
    if (!accessToken) throw new Error("No active session found.");

    const response = await fetch(`${SUPABASE_URL}/functions/v1/translate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        text: clean,
        to: toLang,
      }),
    });

    const rawText = await response.text();
    let parsed: any = null;

    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      throw new Error(parsed?.error || `Translate failed (${response.status})`);
    }

    const output = String(parsed?.translated || "").trim();

    setMessages((prev) =>
      prev.map((item) =>
        item.id === message.id
          ? { ...item, translated_text: output }
          : item
      )
    );

    setShowTranslateModal(false);
    setSelectedMessage(null);
  } catch (err: any) {
    Alert.alert("Translate failed", err?.message || "Could not translate message.");
  } finally {
    setTranslatingMessageId("");
  }
};

  const renderMessage = ({ item }: { item: DeliveryMessageRow }) => {
    const mine = item.sender_id === currentUserId;
    const isSystem = item.message_type === "system";

    return (
      <View
        style={{
          alignSelf: isSystem ? "center" : mine ? "flex-end" : "flex-start",
          maxWidth: "84%",
          marginBottom: 8,
          opacity: item.id.startsWith("temp-") ? 0.72 : 1,
        }}
      >
        <Text
          style={{
            color: "#64748b",
            fontSize: 10,
            fontWeight: "800",
            marginBottom: 3,
            textAlign: mine ? "right" : "left",
          }}
        >
          {isSystem ? "System" : mine ? "You" : "Delivery"} {formatTime(item.created_at)}
        </Text>

        <View
          style={{
            backgroundColor: isSystem
              ? "rgba(90,141,238,0.12)"
              : mine
                ? "#081534"
                : "#ffffff",
            borderRadius: 16,
            padding: 10,
            borderWidth: 1,
            borderColor: mine ? "#081534" : "#dbe7ff",
          }}
        >
          <Text
            style={{
              color: mine && !isSystem ? "#ffffff" : "#111827",
              fontWeight: "800",
              lineHeight: 18,
              fontSize: 13,
            }}
          >
            {item.message_text || ""}
          </Text>

        {!!item.translated_text ? (
  <Text
    style={{
      color: mine && !isSystem ? "#dbeafe" : "#64748b",
      fontWeight: "700",
      fontSize: 11,
      marginTop: 5,
      lineHeight: 16,
    }}
  >
    {item.translated_text}
  </Text>
) : null}

{!isSystem ? (
  <Pressable
    onPress={() => {
  setSelectedMessage(item);
  setShowTranslateModal(true);
}}
  >
    <Text
      style={{
        color: mine ? "#ffffff" : "#081534",
        fontSize: 10,
        fontWeight: "900",
      }}
    >
      T
    </Text>
  </Pressable>
) : null}
        </View>
      </View>
    );
  };

  const PersonBubble = ({ person }: { person: ChatPersonRow }) => {
  return (
    <Pressable
      onPress={() => setPreviewPerson(person)}
      style={{
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: "#ffffff",
        borderWidth: 2,
        borderColor:
          person.role === "driver"
            ? "#16a34a"
            : person.role === "seller"
              ? "#7c3aed"
              : "#2563eb",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {person.avatar_url ? (
        <Image
          source={{ uri: person.avatar_url }}
          style={{ width: "100%", height: "100%" }}
        />
      ) : (
        <Text style={{ fontWeight: "900", color: "#081534" }}>
          {person.name.charAt(0).toUpperCase()}
        </Text>
      )}
    </Pressable>
  );
};

const MapAvatarMarker = ({ person, fallback }: { person?: ChatPersonRow; fallback: string }) => (
  <Pressable
    onPress={() => person && setPreviewPerson(person)}
    style={{
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: "#ffffff",
      borderWidth: 3,
      borderColor:
        person?.role === "driver"
          ? "#16a34a"
          : person?.role === "seller"
            ? "#7c3aed"
            : "#2563eb",
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    }}
  >
    {person?.avatar_url ? (
      <Image source={{ uri: person.avatar_url }} style={{ width: "100%", height: "100%" }} />
    ) : (
      <Text style={{ fontSize: 18, fontWeight: "900", color: "#081534" }}>
        {person?.name?.charAt(0).toUpperCase() || fallback}
      </Text>
    )}
  </Pressable>
);

const buyerPerson = chatPeople.find((p) => p.role === "buyer");
const sellerPerson = chatPeople.find((p) => p.role === "seller");
const driverPerson = chatPeople.find((p) => p.role === "driver");

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#081534" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#ffffff" />
          <Text style={{ color: "#dbeafe", marginTop: 10, fontWeight: "800" }}>
            Loading live map...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!shipment) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontWeight: "900", color: "#111827" }}>
            Shipment not found.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
  <SafeAreaView style={{ flex: 1, backgroundColor: "#081534" }}>
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: "#081534" }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {mapFlex > 0 ? (
  <View style={{ flex: mapFlex, backgroundColor: "#081534", overflow: "hidden" }}>
    <MapView
      ref={mapRef}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
      }}
      mapType="standard"
      initialRegion={{
        latitude: Number(initialRegion.latitude) || 24.15954,
        longitude: Number(initialRegion.longitude) || 120.65412,
        latitudeDelta: 0.04,
        longitudeDelta: 0.04,
      }}
      showsUserLocation={false}
      showsMyLocationButton={false}
      loadingEnabled
    >
            {pickupCoordinate ? (
              <Marker coordinate={pickupCoordinate} title={sellerPerson?.name || "Store"}>
  <MapAvatarMarker person={sellerPerson} fallback="S" />
</Marker>
            ) : null}

            {destinationCoordinate ? (
              <Marker coordinate={destinationCoordinate} title={buyerPerson?.name || "Buyer"}>
  <MapAvatarMarker person={buyerPerson} fallback="B" />
</Marker>
            ) : null}

            {driverCoordinate ? (
             <Marker coordinate={driverCoordinate} title={driverPerson?.name || "Driver"}>
  <MapAvatarMarker person={driverPerson} fallback="D" />
</Marker>
            ) : null}

            {routePoints.length >= 2 ? (
              <Polyline
                coordinates={routePoints}
                strokeWidth={6}
                strokeColor={routeColor(status)}
                lineDashPattern={status.includes("delayed") ? [10, 8] : undefined}
              />
            ) : null}
          </MapView>

          <SafeAreaView
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              paddingHorizontal: 14,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Pressable
                onPress={() => router.back()}
                style={{
                  backgroundColor: "rgba(8,21,52,0.86)",
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "900" }}>‹</Text>
              </Pressable>

              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable
                  onPress={() => setViewMode(viewMode === "map" ? "split" : "map")}
                  style={{
                    backgroundColor: "rgba(8,21,52,0.86)",
                    paddingHorizontal: 12,
                    height: 38,
                    borderRadius: 19,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}>
                    {viewMode === "map" ? "Half" : "Map"}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={callDriver}
                  style={{
                    backgroundColor: "#16a34a",
                    width: 38,
                    height: 38,
                    borderRadius: 19,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: "#fff", fontWeight: "900" }}>☎</Text>
                </Pressable>
              </View>
            </View>
          </SafeAreaView>

          {viewMode !== "map" ? (
            <View
              style={{
                position: "absolute",
                left: 14,
                right: 14,
                bottom: 12,
                backgroundColor: "rgba(8,21,52,0.92)",
                borderRadius: 20,
                padding: 12,
              }}
            >
              <Text style={{ color: "#cbd5e1", fontSize: 10, fontWeight: "900" }}>
                LIVE DELIVERY
              </Text>
              <Text
                style={{
                  color: "#ffffff",
                  fontSize: 16,
                  fontWeight: "900",
                  marginTop: 3,
                }}
                numberOfLines={1}
              >
                {shipment.tracking_code || shipment.title || "Delivery"}
              </Text>
              <Text
                style={{
                  color: routeColor(status),
                  fontWeight: "900",
                  marginTop: 4,
                  textTransform: "capitalize",
                }}
              >
                {formatStatus(status)}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {chatFlex > 0 ? (
        <View
          style={{
            flex: chatFlex,
            backgroundColor: "#f3f4f6",
            borderTopLeftRadius: viewMode === "split" ? 26 : 0,
            borderTopRightRadius: viewMode === "split" ? 26 : 0,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              backgroundColor: "#76735f",
              paddingHorizontal: 14,
              paddingTop: viewMode === "chat" ? 0 : 10,
              paddingBottom: 10,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#cbd5e1", fontSize: 10, fontWeight: "900" }}>
                DELIVERY CHAT
              </Text>
              <Text
                style={{
                  color: "#ffffff",
                  fontSize: 15,
                  fontWeight: "900",
                  marginTop: 2,
                }}
                numberOfLines={1}
              >
                {driver?.display_name || "Driver"} • {shipment.tracking_code || "Live order"}
              </Text>
              <Text
                style={{
                  color: "#bfdbfe",
                  fontSize: 11,
                  fontWeight: "700",
                  marginTop: 2,
                }}
                numberOfLines={1}
              >
                {shipment.current_location_label || "No live location yet"}
              </Text>
            </View>

            <View style={{ flexDirection: "row", gap: 6, marginRight: 8 }}>
  {chatPeople.map((person) => (
    <PersonBubble key={`${person.role}-${person.user_id}`} person={person} />
  ))}
</View>

            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable
                onPress={() => setViewMode(viewMode === "chat" ? "split" : "chat")}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: "rgba(255,255,255,0.14)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "900" }}>
                  {viewMode === "chat" ? "↕" : "↧"}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setViewMode("split")}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: "rgba(255,255,255,0.14)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "900" }}>½</Text>
              </Pressable>
            </View>
          </View>

          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            contentContainerStyle={{
              paddingHorizontal: 14,
              paddingTop: Platform.OS === "ios" ? 46 : 18,
              paddingBottom: 12,
            }}
            onContentSizeChange={() =>
              listRef.current?.scrollToEnd({ animated: true })
            }
            onLayout={() => listRef.current?.scrollToEnd({ animated: false })}
          />

          <View
            style={{
              paddingHorizontal: 10,
              paddingTop: 6,
              paddingBottom: Platform.OS === "ios" ? 8 : 6,
              backgroundColor: "rgba(243,244,246,0.98)",
              borderTopWidth: 1,
              borderTopColor: "#dbe7ff",
            }}
          >
            <ConversationHelper
              originalValue={text}
              onOriginalChange={setText}
              translatedValue={translatedText}
              onTranslatedChange={setTranslatedText}
              originalPlaceholder="Message about delivery..."
              translatedPlaceholder="Translation..."
              onSendOriginal={(value) => sendMessage(value, translatedText)}
              onSendTranslation={(value) => sendMessage(text || value, value)}
              onPickMedia={handlePickMedia}
              disabled={sending}
              initialTargetLang="en"
              showTopControls
            />
          </View>
        </View>
      ) : null}
      <Modal
  visible={!!previewPerson}
  transparent
  animationType="fade"
  onRequestClose={() => setPreviewPerson(null)}
>
  <Pressable
    onPress={() => setPreviewPerson(null)}
    style={{
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
      justifyContent: "center",
      alignItems: "center",
      padding: 24,
    }}
  >
    <Pressable
      onPress={() => {}}
      style={{
        backgroundColor: "#ffffff",
        borderRadius: 24,
        padding: 18,
        alignItems: "center",
        width: "100%",
      }}
    >
      <View
        style={{
          width: 96,
          height: 96,
          borderRadius: 48,
          backgroundColor: "#e5e7eb",
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 12,
        }}
      >
        {previewPerson?.avatar_url ? (
          <Image
            source={{ uri: previewPerson.avatar_url }}
            style={{ width: "100%", height: "100%" }}
          />
        ) : (
          <Text style={{ fontSize: 34, fontWeight: "900", color: "#081534" }}>
            {previewPerson?.name?.charAt(0).toUpperCase()}
          </Text>
        )}
      </View>

      <Text style={{ fontSize: 20, fontWeight: "900", color: "#081534" }}>
        {previewPerson?.name}
      </Text>

      <Text style={{ marginTop: 4, color: "#64748b", fontWeight: "800" }}>
        {previewPerson?.role}
      </Text>

      {!!previewPerson?.phone ? (
        <Pressable
          onPress={() => Linking.openURL(`tel:${previewPerson.phone}`)}
          style={{
            marginTop: 14,
            backgroundColor: "#16a34a",
            borderRadius: 16,
            paddingVertical: 12,
            paddingHorizontal: 24,
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "900" }}>Call</Text>
        </Pressable>
      ) : null}
    </Pressable>
  </Pressable>
</Modal>

<Modal
  visible={showTranslateModal}
  transparent
  animationType="fade"
  onRequestClose={() => {
    setShowTranslateModal(false);
    setSelectedMessage(null);
  }}
>
  <Pressable
    onPress={() => {
      setShowTranslateModal(false);
      setSelectedMessage(null);
    }}
    style={{
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
      justifyContent: "center",
      padding: 18,
    }}
  >
    <Pressable
      onPress={() => {}}
      style={{
        backgroundColor: "#ffffff",
        borderRadius: 22,
        padding: 16,
        maxHeight: "80%",
      }}
    >
      <Text style={{ color: "#081534", fontSize: 18, fontWeight: "900" }}>
        Translate message
      </Text>

      <TextInput
        value={langSearch}
        onChangeText={setLangSearch}
        placeholder="Search language..."
        placeholderTextColor="#94a3b8"
        style={{
          marginTop: 12,
          borderWidth: 1,
          borderColor: "#dbe7ff",
          borderRadius: 14,
          paddingHorizontal: 12,
          paddingVertical: 10,
          color: "#111827",
          fontWeight: "700",
        }}
      />

      <ScrollView style={{ marginTop: 12 }}>
        {LANGUAGES.filter((item) => {
          const q = langSearch.trim().toLowerCase();
          if (!q) return true;
          return (
            item.label.toLowerCase().includes(q) ||
            item.code.toLowerCase().includes(q)
          );
        }).map((lang) => (
          <Pressable
            key={lang.code}
            onPress={() => {
              if (selectedMessage) {
                translateMessageTo(selectedMessage, lang.code);
              }
            }}
            disabled={!!translatingMessageId}
            style={{
              borderWidth: 1,
              borderColor: "#dbe7ff",
              borderRadius: 14,
              padding: 12,
              marginBottom: 8,
              backgroundColor: "#ffffff",
              opacity: translatingMessageId ? 0.55 : 1,
            }}
          >
            <Text style={{ color: "#111827", fontWeight: "900" }}>
              {lang.label}
            </Text>
            <Text style={{ color: "#64748b", marginTop: 2, fontWeight: "700" }}>
              {lang.code}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </Pressable>
  </Pressable>
</Modal>
       </KeyboardAvoidingView>
  </SafeAreaView>
  );
}