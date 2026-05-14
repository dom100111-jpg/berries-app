import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";
import * as Location from "expo-location";

type ShipmentRow = {
  id: string;
  tracking_code?: string | null;
  title?: string | null;
  package_description?: string | null;
  destination_lat?: number | null;
  destination_lng?: number | null;
  order_id?: string | null;
  buyer_user_id?: string | null;
  seller_user_id?: string | null;
  pickup_name?: string | null;
  pickup_phone?: string | null;
  pickup_address?: string | null;
  pickup_city?: string | null;
  pickup_country?: string | null;
  destination_name?: string | null;
  destination_phone?: string | null;
  destination_address?: string | null;
  destination_city?: string | null;
  destination_country?: string | null;
  current_status?: string | null;
  delivery_status?: string | null;
  current_location_label?: string | null;
  current_lat?: number | null;
  current_lng?: number | null;
  current_handler_user_id?: string | null;
  assigned_to_user_id?: string | null;
  assigned_driver_id?: string | null;
  delivery_type?: string | null;
  priority?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  delivery_scope?: string | null;
smart_status?: string | null;
smart_status_step?: number | null;
proof_required?: boolean | null;
buyer_signature_required?: boolean | null;
qr_confirm_required?: boolean | null;
};

function shortText(value?: string | null, length = 7) {
  const text = String(value || "--");
  if (text.length <= length) return text;
  return `${text.slice(0, length)}...`;
}

function cleanStatus(status?: string | null) {
  return String(status || "assigned").replace(/_/g, " ");
}

function normalize(value?: string | null) {
  return String(value || "").trim();
}

function callPhone(phone?: string | null) {
  const safePhone = String(phone || "").trim();

  if (!safePhone) {
    Alert.alert("No phone number", "No phone number is saved for this delivery.");
    return;
  }

  Linking.openURL(`tel:${safePhone}`).catch(() => {
    Alert.alert("Call failed", "Could not open the phone dialer.");
  });
}

function distanceKm(lat1: number, lng1: number, lat2?: number | null, lng2?: number | null) {
  if (!lat2 || !lng2) return null;

  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function Line() {
  return <View style={{ height: 1, backgroundColor: "#dbe7ff", marginVertical: 10 }} />;
}

function SmallButton({
  label,
  onPress,
  disabled,
  tone = "light",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: "dark" | "light" | "green";
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={{
        flex: 1,
        minHeight: 36,
        borderRadius: 999,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 8,
        backgroundColor:
          tone === "dark" ? "#111827" : tone === "green" ? "#dcfce7" : "rgba(255,255,255,0.76)",
        borderWidth: 1,
        borderColor: tone === "green" ? "#86efac" : "#dbe7ff",
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text
        style={{
          color: tone === "dark" ? "#ffffff" : tone === "green" ? "#166534" : "#111827",
          fontSize: 11,
          fontWeight: "700",
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const STATUS_FLOWS = {
  city: [
    { key: "accepted", label: "Accept" },
    { key: "picked_up", label: "Pickup" },
    { key: "in_transit", label: "Transit" },
    { key: "near_customer", label: "Near" },
    { key: "arrived", label: "Arrived" },
    { key: "delivered", label: "Delivered" },
  ],
  country: [
    { key: "accepted", label: "Accept" },
    { key: "picked_up", label: "Pickup" },
    { key: "departed_city", label: "Departed" },
    { key: "in_transit", label: "Transit" },
    { key: "arrived_city", label: "Arrived City" },
    { key: "out_for_delivery", label: "Out" },
    { key: "delivered", label: "Delivered" },
  ],
  international: [
    { key: "accepted", label: "Accept" },
    { key: "picked_up", label: "Pickup" },
    { key: "export_processing", label: "Export" },
    { key: "customs_out", label: "Customs Out" },
    { key: "in_transit_country", label: "Transit" },
    { key: "customs_in", label: "Customs In" },
    { key: "local_delivery", label: "Local" },
    { key: "delivered", label: "Delivered" },
  ],
};

function getDeliveryScope(shipment?: ShipmentRow | null) {
  const raw = String(
    shipment?.delivery_scope ||
      shipment?.delivery_type ||
      "city"
  ).toLowerCase();

  if (raw.includes("international")) return "international";
  if (raw.includes("country")) return "country";
  if (raw.includes("local")) return "city";
  return "city";
}

function getNextSmartStep(shipment?: ShipmentRow | null) {
  const scope = getDeliveryScope(shipment);
  const flow = STATUS_FLOWS[scope];

  const current = String(
    shipment?.smart_status ||
      shipment?.delivery_status ||
      shipment?.current_status ||
      "assigned"
  ).toLowerCase();

  const index = flow.findIndex((item) => item.key === current);

  if (index < 0) return flow[0];
  return flow[index + 1] || null;
}

function getStepNumber(shipment: ShipmentRow | null, nextStatus: string) {
  const scope = getDeliveryScope(shipment);
  const flow = STATUS_FLOWS[scope];
  const index = flow.findIndex((item) => item.key === nextStatus);
  return index >= 0 ? index + 1 : 0;
}

export default function DeliveryDriverJobScreen() {
  const params = useLocalSearchParams<{
    shipmentId?: string | string[];
    deliveryId?: string | string[];
    id?: string | string[];
  }>();

  const shipmentId = String(
    (Array.isArray(params.shipmentId) ? params.shipmentId[0] : params.shipmentId) ||
      (Array.isArray(params.deliveryId) ? params.deliveryId[0] : params.deliveryId) ||
      (Array.isArray(params.id) ? params.id[0] : params.id) ||
      ""
  );

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [currentUserId, setCurrentUserId] = useState("");
  const [shipment, setShipment] = useState<ShipmentRow | null>(null);
  const [errorText, setErrorText] = useState("");

  const [packageOpen, setPackageOpen] = useState(false);
  const [pickupOpen, setPickupOpen] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      if (!shipmentId) throw new Error("Missing shipment id.");

      const { data, error } = await supabase
        .from("shipments")
        .select("*")
        .eq("id", shipmentId)
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error("Shipment not found.");

      setShipment(data as ShipmentRow);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load delivery job.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [shipmentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

console.log("pickup phone:", shipment?.pickup_phone);
console.log("destination phone:", shipment?.destination_phone);

  const status = useMemo(() => {
    return String(shipment?.delivery_status || shipment?.current_status || "assigned").toLowerCase();
  }, [shipment]);

  const isAssignedToMe = useMemo(() => {
    if (!shipment || !currentUserId) return false;
    const uid = normalize(currentUserId);

    return (
      normalize(shipment.assigned_to_user_id) === uid ||
      normalize(shipment.assigned_driver_id) === uid ||
      normalize(shipment.current_handler_user_id) === uid
    );
  }, [shipment, currentUserId]);

  const addEvent = async (eventType: string, title: string, note?: string | null) => {
    if (!shipment) return;

    await supabase.from("shipment_events").insert({
      shipment_id: shipment.id,
      event_type: eventType,
      event_title: title,
      event_note: note || null,
      location_label:
        shipment.current_location_label || shipment.pickup_city || shipment.pickup_address || null,
      actor_user_id: currentUserId || null,
      visible_to_customer: true,
      created_at: new Date().toISOString(),
    });
  };

  const getDriverLocationPayload = async () => {
    const permission = await Location.requestForegroundPermissionsAsync();

    if (permission.status !== "granted") {
      return {
        current_location_label: shipment?.current_location_label || null,
        current_lat: null,
        current_lng: null,
      };
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });

    const lat = position.coords.latitude;
    const lng = position.coords.longitude;

    return {
      current_location_label: `Live location: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      current_lat: lat,
      current_lng: lng,
    };
  };

  const addDeliveryChatSystemMessage = async (shipmentIdValue: string, message: string) => {
    const { data: chatRow } = await supabase
      .from("delivery_chats")
      .select("id")
      .eq("shipment_id", shipmentIdValue)
      .maybeSingle();

    if (chatRow?.id) {
      await supabase.from("delivery_chat_messages").insert({
        chat_id: chatRow.id,
        sender_id: currentUserId,
        message_type: "system",
        message_text: message,
        translated_text: null,
        created_at: new Date().toISOString(),
      });
    }
  };

  const createDeliveryAutoChat = async () => {
    if (!shipment || !currentUserId) return null;

    let buyerUserId = shipment.buyer_user_id || null;
    let sellerUserId = shipment.seller_user_id || null;

    if ((!buyerUserId || !sellerUserId) && shipment.order_id) {
      const { data: orderRow, error: orderError } = await supabase
        .from("marketplace_orders")
        .select("id, user_id, buyer_profile_id, seller_id")
        .eq("id", shipment.order_id)
        .maybeSingle();

      if (orderError) throw orderError;

      buyerUserId = buyerUserId || orderRow?.user_id || null;

      if (!buyerUserId && orderRow?.buyer_profile_id) {
        const { data: buyerRow } = await supabase
          .from("buyer_profiles")
          .select("user_id")
          .eq("id", orderRow.buyer_profile_id)
          .maybeSingle();

        buyerUserId = buyerRow?.user_id || null;
      }

      if (!sellerUserId && orderRow?.seller_id) {
        const { data: sellerRow } = await supabase
          .from("seller_profiles")
          .select("user_id")
          .eq("id", orderRow.seller_id)
          .maybeSingle();

        sellerUserId = sellerRow?.user_id || null;
      }
    }

    if (!buyerUserId || !sellerUserId) {
      throw new Error("Missing buyer or seller user id for delivery chat.");
    }

    const { data: existingChat, error: existingError } = await supabase
      .from("delivery_chats")
      .select("id")
      .eq("shipment_id", shipment.id)
      .maybeSingle();

    if (existingError) throw existingError;

    if (existingChat?.id) {
      await supabase
        .from("delivery_chats")
        .update({ driver_user_id: currentUserId })
        .eq("id", existingChat.id);

      return existingChat.id;
    }

    const { data: newChat, error: chatError } = await supabase
      .from("delivery_chats")
      .insert({
        shipment_id: shipment.id,
        order_id: shipment.order_id || null,
        buyer_user_id: buyerUserId,
        seller_user_id: sellerUserId,
        driver_user_id: currentUserId,
      })
      .select("id")
      .single();

    if (chatError) throw chatError;

    return newChat.id;
  };

  const syncLinkedOrderStatus = async (nextStatus: string) => {
  if (!shipment?.order_id) return;

  const inboundStatus =
    nextStatus === "delivered"
      ? "completed"
      : nextStatus === "near_customer" || nextStatus === "out_for_delivery"
      ? "out_for_delivery"
      : nextStatus === "accepted" ||
        nextStatus === "picked_up" ||
        nextStatus === "in_transit" ||
        nextStatus === "departed_city" ||
        nextStatus === "arrived_city"
      ? "processing"
      : null;

  if (inboundStatus) {
    await supabase
      .from("inbound_orders")
      .update({
        status: inboundStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", shipment.order_id);
  }

  await supabase
    .from("marketplace_orders")
    .update({
      order_status: nextStatus === "delivered" ? "completed" : "processing",
      updated_at: new Date().toISOString(),
    })
    .eq("id", shipment.order_id);
};

  const updateShipmentStatus = async (
    nextStatus: string,
    eventTitle: string,
    eventNote?: string | null
  ) => {
    try {
      if (!shipment) return;

      setUpdating(true);

      const locationPayload = await getDriverLocationPayload();
      const now = new Date().toISOString();

      const updatePayload: any = {
        delivery_status: nextStatus,
        current_status: nextStatus,
        smart_status: nextStatus,
smart_status_step: getStepNumber(shipment, nextStatus),
delivery_scope: getDeliveryScope(shipment),
        current_handler_user_id: currentUserId,
        updated_at: now,
      };

      if (locationPayload.current_lat && locationPayload.current_lng) {
        updatePayload.current_lat = locationPayload.current_lat;
        updatePayload.current_lng = locationPayload.current_lng;
        updatePayload.current_location_label = locationPayload.current_location_label;
      }

      const { error } = await supabase.from("shipments").update(updatePayload).eq("id", shipment.id);
      if (error) throw error;

      await supabase.from("shipment_events").insert({
        shipment_id: shipment.id,
        event_type: nextStatus,
        event_title: eventTitle,
        event_note: eventNote || null,
        location_label:
          locationPayload.current_location_label ||
          shipment.current_location_label ||
          shipment.pickup_city ||
          shipment.pickup_address ||
          null,
        lat: locationPayload.current_lat,
        lng: locationPayload.current_lng,
        actor_user_id: currentUserId,
        visible_to_customer: true,
        created_at: now,
      });

    await syncLinkedOrderStatus(nextStatus);
await addDeliveryChatSystemMessage(shipment.id, eventTitle);
await loadData();
    } catch (err: any) {
      Alert.alert("Update failed", err?.message || "Could not update delivery.");
    } finally {
      setUpdating(false);
    }
  };

  const acceptPackage = async () => {
    try {
      await updateShipmentStatus(
        "accepted",
        "Driver accepted delivery",
        "Driver accepted this package assignment."
      );

      const chatId = await createDeliveryAutoChat();

      if (chatId) {
        router.push({
          pathname: "/company-stack/delivery-chat",
          params: { chatId, shipmentId: shipment?.id },
        });
      }
    } catch (err: any) {
      Alert.alert("Auto chat failed", err?.message || "Could not create delivery chat.");
    }
  };

  const rejectJob = async () => {
    try {
      if (!shipment) return;

      setUpdating(true);

      const { error } = await supabase
        .from("shipments")
        .update({
          assigned_to_user_id: null,
          assigned_driver_id: null,
          current_handler_user_id: null,
          delivery_status: "driver_rejected",
          current_status: "driver_rejected",
          updated_at: new Date().toISOString(),
        })
        .eq("id", shipment.id);

      if (error) throw error;

      await addEvent("driver_rejected", "Driver rejected delivery", "Driver rejected this job.");
      await addDeliveryChatSystemMessage(
        shipment.id,
        "Driver rejected the delivery. A new driver will be assigned."
      );

      Alert.alert("Rejected", "The seller can now assign another driver.", [
        { text: "OK", onPress: () => router.back() },
      ]);
    } catch (err: any) {
      Alert.alert("Reject failed", err?.message || "Could not reject delivery.");
    } finally {
      setUpdating(false);
    }
  };

  const updateLiveLocation = async () => {
    try {
      if (!shipment) return;

      const permission = await Location.requestForegroundPermissionsAsync();

      if (permission.status !== "granted") {
        Alert.alert("Location needed", "Please allow location to update delivery tracking.");
        return;
      }

      setUpdating(true);

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const locationLabel = `Live location: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;

      const { error } = await supabase
        .from("shipments")
        .update({
          current_lat: lat,
          current_lng: lng,
          current_location_label: locationLabel,
          current_handler_user_id: currentUserId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", shipment.id);

      if (error) throw error;

      await supabase.from("shipment_events").insert({
        shipment_id: shipment.id,
        event_type: "location_update",
        event_title: "Live location updated",
        event_note: "Driver updated the live delivery location.",
        location_label: locationLabel,
        lat,
        lng,
        actor_user_id: currentUserId,
        visible_to_customer: true,
        created_at: new Date().toISOString(),
      });

      const kmToCustomer = distanceKm(lat, lng, shipment.destination_lat, shipment.destination_lng);

      if (kmToCustomer !== null && kmToCustomer <= 0.7) {
        await addDeliveryChatSystemMessage(shipment.id, "Driver is about 2 minutes away.");
        await addEvent("almost_arrived", "Driver is nearby", "Driver is about 2 minutes away.");
      }

      await loadData();

      Alert.alert("Location updated", "Buyer and seller can now see the latest location.");
    } catch (err: any) {
      Alert.alert("Location failed", err?.message || "Could not update live location.");
    } finally {
      setUpdating(false);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
            Loading delivery job...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const nextSmartStep = getNextSmartStep(shipment);
const deliveryScope = getDeliveryScope(shipment);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: 40,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 }}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/delivery-driver");
            }}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "rgba(255,255,255,0.9)",
              borderWidth: 1,
              borderColor: "#dbe7ff",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#111827", fontSize: 20, fontWeight: "700" }}>‹</Text>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={{ color: "#081534", fontSize: 23, fontWeight: "800" }} numberOfLines={1}>
              {shipment?.tracking_code || "Shipment"}
            </Text>
            <Text style={{ color: "#64748b", fontSize: 12, fontWeight: "600" }}>
              Status: {cleanStatus(status)}
            </Text>
          </View>

          <Pressable
            onPress={updateLiveLocation}
            disabled={updating || !isAssignedToMe}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "rgba(255,255,255,0.9)",
              borderWidth: 1,
              borderColor: "#dbe7ff",
              alignItems: "center",
              justifyContent: "center",
              opacity: updating || !isAssignedToMe ? 0.45 : 1,
            }}
          >
            <Text style={{ fontSize: 16 }}>📍</Text>
          </Pressable>

          <Pressable
            onPress={() =>
              shipment &&
              router.push({
                pathname: "/company-stack/delivery-track",
                params: { shipmentId: shipment.id, deliveryId: shipment.id },
              })
            }
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "rgba(255,255,255,0.9)",
              borderWidth: 1,
              borderColor: "#dbe7ff",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 15 }}>♻️</Text>
          </Pressable>
        </View>

        {!!errorText ? (
          <View
            style={{
              backgroundColor: "#fef2f2",
              borderWidth: 1,
              borderColor: "#fecaca",
              borderRadius: 18,
              padding: 12,
              marginBottom: 12,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "800", marginBottom: 4 }}>Error</Text>
            <Text style={{ color: "#7f1d1d", lineHeight: 19 }}>{errorText}</Text>
          </View>
        ) : null}

        {shipment ? (
          <>
            <Pressable
              onPress={() => setPackageOpen((prev) => !prev)}
              style={{
                backgroundColor: "rgba(255,255,255,0.82)",
                borderRadius: 22,
                borderWidth: 1,
                borderColor: "#dbe7ff",
                padding: 14,
                marginBottom: 12,
              }}
            >
              <Text style={{ color: "#0f172a", fontSize: 17, fontWeight: "800" }}>Package</Text>

              <Line />

              <View style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#94a3b8", fontSize: 10, fontWeight: "800" }}>ID</Text>
                  <Text style={{ color: "#111827", fontSize: 12, fontWeight: "600" }}>
                    {packageOpen
                      ? shipment.order_id || shipment.id
                      : shortText(shipment.order_id || shipment.id, 9)}
                  </Text>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#94a3b8", fontSize: 10, fontWeight: "800" }}>TYPE</Text>
                  <Text style={{ color: "#111827", fontSize: 12, fontWeight: "600" }}>
                    {String(shipment.delivery_type || "local").replace(/_/g, " ")} ·{" "}
                    {shipment.priority || "normal"}
                  </Text>
                </View>
              </View>

              {packageOpen ? (
                <>
                  <Line />
                  <Text style={{ color: "#111827", fontSize: 13, fontWeight: "700" }}>
                    {shipment.title || "Package"}
                  </Text>
                  <Text style={{ color: "#64748b", fontSize: 12, lineHeight: 18, marginTop: 4 }}>
                    {shipment.package_description || "No package description."}
                  </Text>
                </>
              ) : null}
            </Pressable>

            <View
              style={{
                backgroundColor: "rgba(219,234,254,0.55)",
                borderRadius: 22,
                borderWidth: 1,
                borderColor: "#c9dcff",
                padding: 14,
                marginBottom: 12,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ color: "#0f172a", fontSize: 17, fontWeight: "800" }}>Route</Text>
                <Text style={{ color: "#64748b", fontSize: 12 }}>Pickup → Deliver</Text>
              </View>

              <Line />

              <Pressable onPress={() => setPickupOpen((prev) => !prev)}>
                <Text style={{ color: "#081534", fontSize: 13, fontWeight: "800" }}>Pickup</Text>
                {pickupOpen ? (
                  <Text style={{ color: "#475569", fontSize: 12, lineHeight: 18, marginTop: 4 }}>
                    {shipment.pickup_name || "Pickup point"}
                    {"\n"}
                    {[shipment.pickup_address, shipment.pickup_city, shipment.pickup_country]
                      .filter(Boolean)
                      .join(", ") || "--"}
                    {shipment.pickup_phone ? `\nPhone: ${shipment.pickup_phone}` : ""}
                  </Text>
                ) : null}
              </Pressable>

              <Line />

              <Pressable onPress={() => setDeliveryOpen((prev) => !prev)}>
                <Text style={{ color: "#081534", fontSize: 13, fontWeight: "800" }}>Deliver to</Text>
                {deliveryOpen ? (
                  <Text style={{ color: "#475569", fontSize: 12, lineHeight: 18, marginTop: 4 }}>
                    {shipment.destination_name || "Customer"}
                    {"\n"}
                    {[
                      shipment.destination_address,
                      shipment.destination_city,
                      shipment.destination_country,
                    ]
                      .filter(Boolean)
                      .join(", ") || "--"}
                    {shipment.destination_phone ? `\nPhone: ${shipment.destination_phone}` : ""}
                  </Text>
                ) : null}
              </Pressable>
            </View>

            {!isAssignedToMe ? (
              <View
                style={{
                  backgroundColor: "#fff7ed",
                  borderWidth: 1,
                  borderColor: "#fed7aa",
                  borderRadius: 18,
                  padding: 12,
                  marginBottom: 12,
                }}
              >
                <Text style={{ color: "#9a3412", fontSize: 12, fontWeight: "800" }}>
                  Not assigned to this driver
                </Text>
                <Text style={{ color: "#9a3412", fontSize: 12, marginTop: 4 }}>
                  This package is not currently assigned to your delivery profile.
                </Text>
              </View>
            ) : null}

            <View
              style={{
                backgroundColor: "rgba(255,255,255,0.85)",
                borderRadius: 22,
                borderWidth: 1,
                borderColor: "#dbe7ff",
                padding: 14,
                marginBottom: 12,
              }}
            >
             <Text style={{ color: "#0f172a", fontSize: 17, fontWeight: "800", marginBottom: 4 }}>
  Actions
</Text>

<Text style={{ color: "#64748b", fontSize: 11, marginBottom: 10 }}>
  {deliveryScope} delivery · next: {nextSmartStep?.label || "Done"}
</Text>

<View style={{ flexDirection: "row", gap: 7 }}>
  {nextSmartStep ? (
   <SmallButton
  label={nextSmartStep.label}
  tone={nextSmartStep.key === "delivered" ? "green" : "dark"}
  disabled={updating || !isAssignedToMe}
 onPress={() => {
  if (nextSmartStep.key === "accepted") {
    acceptPackage();
    return;
  }

  if (nextSmartStep.key === "delivered") {
    router.push({
      pathname: "/company-stack/delivery-proof",
      params: {
        shipmentId: shipment.id,
        deliveryId: shipment.id,
      },
    });
    return;
  }

  updateShipmentStatus(
    nextSmartStep.key,
    cleanStatus(nextSmartStep.key),
    `Driver updated delivery to ${cleanStatus(nextSmartStep.key)}.`
  );
}}
    />
  ) : (
    <SmallButton label="Done" tone="green" disabled onPress={() => {}} />
  )}

  <SmallButton
  label="Call Pickup"
  disabled={updating}
  onPress={() => callPhone(shipment?.pickup_phone)}
/>

<SmallButton
  label="Call Buyer"
  disabled={updating}
  onPress={() => callPhone(shipment?.destination_phone)}
/>

  <SmallButton
    label="Handover"
    disabled={updating || !shipment?.id || status === "delivered"}
    onPress={() =>
      router.push({
        pathname: "/company-stack/delivery-handover",
        params: {
          shipmentId: shipment.id,
          deliveryId: shipment.id,
        },
      })
    }
  />

  <SmallButton
    label="Locate"
    disabled={updating || !isAssignedToMe}
    onPress={updateLiveLocation}
  />

  <SmallButton
    label="Track"
    disabled={!shipment?.id}
    onPress={() =>
      router.push({
        pathname: "/company-stack/delivery-track",
        params: { shipmentId: shipment.id, deliveryId: shipment.id },
      })
    }
  />
</View>

              {updating ? (
                <View style={{ marginTop: 12, alignItems: "center" }}>
                  <ActivityIndicator color="#081534" />
                </View>
              ) : null}
            </View>

            <View
              style={{
                backgroundColor: "rgba(255,255,255,0.78)",
                borderRadius: 22,
                borderWidth: 1,
                borderColor: "#dbe7ff",
                padding: 14,
              }}
            >
              <Text style={{ color: "#0f172a", fontSize: 17, fontWeight: "800", marginBottom: 6 }}>
                Tracking
              </Text>

              <Text style={{ color: "#64748b", fontSize: 12, lineHeight: 18 }}>
                Current: {shipment.current_location_label || "No location update yet"}
              </Text>
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}