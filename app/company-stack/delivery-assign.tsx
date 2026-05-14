import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

type DeliveryProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  phone?: string | null;
  city?: string | null;
  country?: string | null;
  service_type?: string | null;
  vehicle_type?: string | null;
  is_available?: boolean | null;
  verification_status?: string | null;
  current_lat?: number | null;
  current_lng?: number | null;
  created_at?: string | null;
};

type ShipmentRow = {
  id: string;
  tracking_code?: string | null;
  company_id?: string | null;
  seller_user_id?: string | null;
  buyer_user_id?: string | null;
  order_id?: string | null;
  pickup_name?: string | null;
  pickup_phone?: string | null;
  pickup_address?: string | null;
  pickup_city?: string | null;
  pickup_country?: string | null;
  destination_name?: string | null;
  destination_city?: string | null;
  delivery_status?: string | null;
  assigned_to_user_id?: string | null;
  assigned_driver_id?: string | null;
  current_handler_user_id?: string | null;
  handover_to_user_id?: string | null;
  handover_status?: string | null;
  current_status?: string | null;
};

function cleanCity(value?: string | null) {
  return String(value || "").trim().toLowerCase().replace(" city", "");
}

function DriverCard({
  driver,
  selected,
  onPress,
}: {
  driver: DeliveryProfileRow;
  selected: boolean;
  onPress: () => void;
}) {
  const available = driver.is_available !== false;
  const driverName = driver.display_name || "Delivery Driver";

  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.driverCard,
        selected && styles.driverCardSelected,
        !available && { opacity: 0.55 },
      ]}
    >
      <View style={styles.driverTopRow}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>
            {driverName.trim().charAt(0).toUpperCase() || "D"}
          </Text>
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.driverName}>{driverName}</Text>
          <Text style={styles.driverMeta}>
            {[driver.city, driver.country].filter(Boolean).join(", ") ||
              "No location"}
          </Text>
          <Text style={styles.driverMeta}>
            {driver.service_type || "Delivery"} ·{" "}
            {driver.vehicle_type || "Vehicle not set"}
          </Text>
        </View>

        <View
          style={[
            styles.statusPill,
            available ? styles.availablePill : styles.offlinePill,
          ]}
        >
          <Text
            style={[
              styles.statusPillText,
              available ? styles.availableText : styles.offlineText,
            ]}
          >
            {available ? "Available" : "Offline"}
          </Text>
        </View>
      </View>

      <View style={styles.selectRow}>
        <Text style={styles.selectText}>
          {selected ? "Selected driver" : "Tap to select this driver"}
        </Text>
        <Text style={styles.selectArrow}>{selected ? "✓" : "›"}</Text>
      </View>
    </Pressable>
  );
}

export default function DeliveryAssignScreen() {
  const params = useLocalSearchParams<{
    shipmentId?: string | string[];
    deliveryId?: string | string[];
  }>();

  const shipmentIdParam = Array.isArray(params.shipmentId)
    ? params.shipmentId[0]
    : params.shipmentId;

  const deliveryIdParam = Array.isArray(params.deliveryId)
    ? params.deliveryId[0]
    : params.deliveryId;

  const shipmentId = shipmentIdParam || deliveryIdParam || "";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [shipment, setShipment] = useState<ShipmentRow | null>(null);
  const [drivers, setDrivers] = useState<DeliveryProfileRow[]>([]);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      if (!shipmentId) {
        throw new Error("Missing shipment id.");
      }

      const { data: shipmentRow, error: shipmentError } = await supabase
        .from("shipments")
        .select("*")
        .eq("id", shipmentId)
        .maybeSingle();

      if (shipmentError) throw shipmentError;
      if (!shipmentRow) throw new Error("Shipment not found.");

      const safeShipment = shipmentRow as ShipmentRow;
      setShipment(safeShipment);

      const pickupCity = String(safeShipment.pickup_city || "").trim();
      const pickupCountry = String(safeShipment.pickup_country || "").trim();

      let query = supabase
        .from("delivery_profiles")
        .select(
          "id, user_id, display_name, phone, city, country, service_type, vehicle_type, is_available, verification_status, current_lat, current_lng, created_at"
        )
        .eq("is_available", true)
        .order("created_at", { ascending: false });

      if (pickupCountry) {
        query = query.eq("country", pickupCountry);
      }

      const { data: driverRows, error: driverError } = await query;

      if (driverError) throw driverError;

      let safeDrivers = ((driverRows || []) as DeliveryProfileRow[]).filter(
        (driver) => driver.user_id
      );

      safeDrivers = safeDrivers.sort((a, b) => {
        const pickup = cleanCity(pickupCity);
        const aCity = cleanCity(a.city);
        const bCity = cleanCity(b.city);

        const aCityMatch = pickup && aCity.includes(pickup) ? 0 : 1;
        const bCityMatch = pickup && bCity.includes(pickup) ? 0 : 1;

        if (aCityMatch !== bCityMatch) return aCityMatch - bCityMatch;

        const aApproved =
          String(a.verification_status || "").toLowerCase() === "approved"
            ? 0
            : 1;

        const bApproved =
          String(b.verification_status || "").toLowerCase() === "approved"
            ? 0
            : 1;

        return aApproved - bApproved;
      });

      setDrivers(safeDrivers);

      const activeDriverUserId =
        safeShipment.current_handler_user_id ||
        safeShipment.assigned_to_user_id ||
        safeShipment.assigned_driver_id ||
        safeShipment.handover_to_user_id ||
        "";

      if (activeDriverUserId) {
        const existing = safeDrivers.find((d) => d.user_id === activeDriverUserId);
        if (existing) setSelectedDriverId(existing.id);
      }
    } catch (err: any) {
      setErrorText(err?.message || "Could not load drivers.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [shipmentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedDriver = useMemo(() => {
    return drivers.find((d) => d.id === selectedDriverId) || null;
  }, [drivers, selectedDriverId]);

  const ensureDeliveryChat = async (
    activeShipment: ShipmentRow,
    driverUserId: string
  ) => {
    const { data: existingChat, error: existingError } = await supabase
      .from("delivery_chats")
      .select("id")
      .eq("shipment_id", activeShipment.id)
      .maybeSingle();

    if (existingError) throw existingError;

    if (existingChat?.id) {
      const { error: updateChatError } = await supabase
        .from("delivery_chats")
        .update({
          buyer_user_id: activeShipment.buyer_user_id || null,
          seller_user_id: activeShipment.seller_user_id || null,
          driver_user_id: driverUserId,
        })
        .eq("id", existingChat.id);

      if (updateChatError) throw updateChatError;

      return existingChat.id;
    }

    const { data: newChat, error: createChatError } = await supabase
      .from("delivery_chats")
      .insert({
        shipment_id: activeShipment.id,
        order_id: activeShipment.order_id || null,
        buyer_user_id: activeShipment.buyer_user_id || null,
        seller_user_id: activeShipment.seller_user_id || null,
        driver_user_id: driverUserId,
        created_at: new Date().toISOString(),
      })
      .select("id")
      .single();

    if (createChatError) throw createChatError;

    return newChat.id;
  };

  const assignDriver = async () => {
    try {
      if (!shipment) {
        Alert.alert("Missing shipment", "Shipment was not loaded.");
        return;
      }

      if (!selectedDriver) {
        Alert.alert("Select driver", "Choose one nearby driver first.");
        return;
      }

      setAssigning(true);

      const assignedAt = new Date().toISOString();

      const { error } = await supabase
        .from("shipments")
        .update({
          assigned_to_user_id: selectedDriver.user_id,
          assigned_driver_id: selectedDriver.user_id,
          current_handler_user_id: selectedDriver.user_id,
          handover_to_user_id: null,
          handover_status: null,
          delivery_status: "driver_assigned",
          current_status: "driver_assigned",
          assigned_at: assignedAt,
          updated_at: assignedAt,
        })
        .eq("id", shipment.id);

      if (error) throw error;

      await supabase.from("shipment_events").insert({
        shipment_id: shipment.id,
        event_type: "driver_assigned",
        event_title: "Driver assigned",
        event_note: `${
          selectedDriver.display_name || "Driver"
        } was assigned to this delivery.`,
        location_label: shipment.pickup_city || shipment.pickup_address || null,
        actor_user_id: shipment.seller_user_id || null,
        visible_to_customer: true,
        created_at: assignedAt,
      });

      const chatId = await ensureDeliveryChat(shipment, selectedDriver.user_id);

      await supabase.from("delivery_chat_messages").insert({
        chat_id: chatId,
        sender_id: shipment.seller_user_id || selectedDriver.user_id,
        message_type: "system",
        message_text: `🚚 ${
          selectedDriver.display_name || "Driver"
        } has been assigned to this delivery.`,
        translated_text: null,
        created_at: assignedAt,
      });

      Alert.alert(
        "Driver assigned",
        `${
          selectedDriver.display_name || "Driver"
        } has been assigned to this delivery.`,
        [
          {
            text: "Track",
            onPress: () =>
              router.replace({
                pathname: "/company-stack/delivery-track",
                params: { shipmentId: shipment.id, deliveryId: shipment.id },
              }),
          },
          { text: "Done", onPress: () => router.back() },
        ]
      );
    } catch (err: any) {
      Alert.alert("Assign failed", err?.message || "Could not assign driver.");
    } finally {
      setAssigning(false);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading nearby drivers...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>DELIVERY ASSIGNMENT</Text>
          <Text style={styles.heroTitle}>Assign Driver</Text>
          <Text style={styles.heroText}>
            The store chooses the driver. Nearby available drivers are shown first.
          </Text>
        </View>

        {shipment ? (
          <View style={styles.shipmentCard}>
            <Text style={styles.cardTiny}>SHIPMENT</Text>
            <Text style={styles.shipmentTitle}>
              {shipment.tracking_code || `Shipment ${shipment.id.slice(0, 8)}`}
            </Text>

            <View style={styles.routeBox}>
              <Text style={styles.routeLabel}>Pickup</Text>
              <Text style={styles.routeText}>
                {shipment.pickup_name || "Pickup"}
              </Text>
              <Text style={styles.routeMeta}>
                {[shipment.pickup_city, shipment.pickup_country]
                  .filter(Boolean)
                  .join(", ") ||
                  shipment.pickup_address ||
                  "No pickup location"}
              </Text>

              <View style={styles.routeDivider} />

              <Text style={styles.routeLabel}>Destination</Text>
              <Text style={styles.routeText}>
                {shipment.destination_name || "Customer"}
              </Text>
              <Text style={styles.routeMeta}>
                {[shipment.destination_city].filter(Boolean).join(", ") ||
                  "Destination"}
              </Text>
            </View>
          </View>
        ) : null}

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Nearby Available Drivers</Text>
          <Text style={styles.countText}>{drivers.length}</Text>
        </View>

        {drivers.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No available drivers nearby</Text>
            <Text style={styles.emptyText}>
              No available driver was found for this pickup area. Make sure the
              driver profile is set to available.
            </Text>

            <Pressable onPress={onRefresh} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Refresh Drivers</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {drivers.map((driver) => (
              <DriverCard
                key={driver.id}
                driver={driver}
                selected={selectedDriverId === driver.id}
                onPress={() => setSelectedDriverId(driver.id)}
              />
            ))}
          </View>
        )}

        <Pressable
          onPress={assignDriver}
          disabled={assigning || !selectedDriver}
          style={[
            styles.assignButton,
            (!selectedDriver || assigning) && { opacity: 0.55 },
          ]}
        >
          {assigning ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.assignButtonText}>
              {selectedDriver ? "Assign Selected Driver" : "Select Driver First"}
            </Text>
          )}
        </Pressable>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 30,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "900",
  },
  heroCard: {
    backgroundColor: "rgba(8,21,52,0.92)",
    borderRadius: 26,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  heroMini: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#ffffff",
    fontSize: 30,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroText: {
    color: "#dbeafe",
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "600",
  },
  shipmentCard: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 24,
    padding: 16,
    marginBottom: 14,
  },
  cardTiny: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  shipmentTitle: {
    color: "#081534",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 12,
  },
  routeBox: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 18,
    padding: 12,
  },
  routeLabel: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "900",
    marginBottom: 4,
  },
  routeText: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
  },
  routeMeta: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 3,
  },
  routeDivider: {
    height: 1,
    backgroundColor: "#dbe7ff",
    marginVertical: 12,
  },
  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 5,
  },
  errorText: {
    color: "#7f1d1d",
    fontWeight: "600",
    lineHeight: 20,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 10,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 20,
    fontWeight: "900",
  },
  countText: {
    color: "#081534",
    fontWeight: "900",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  driverCard: {
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 24,
    padding: 14,
  },
  driverCardSelected: {
    borderColor: "#081534",
    backgroundColor: "rgba(219,234,254,0.88)",
  },
  driverTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  avatarCircle: {
    width: 54,
    height: 54,
    borderRadius: 999,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "900",
  },
  driverName: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "900",
    marginBottom: 4,
  },
  driverMeta: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 2,
  },
  statusPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 9,
  },
  availablePill: {
    backgroundColor: "#dcfce7",
    borderColor: "#86efac",
  },
  offlinePill: {
    backgroundColor: "#fee2e2",
    borderColor: "#fca5a5",
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  availableText: {
    color: "#166534",
  },
  offlineText: {
    color: "#991b1b",
  },
  selectRow: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#dbe7ff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selectText: {
    color: "#475569",
    fontWeight: "800",
  },
  selectArrow: {
    color: "#081534",
    fontSize: 20,
    fontWeight: "900",
  },
  emptyCard: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 24,
    padding: 18,
  },
  emptyTitle: {
    color: "#111827",
    fontSize: 19,
    fontWeight: "900",
    marginBottom: 8,
  },
  emptyText: {
    color: "#64748b",
    fontWeight: "600",
    lineHeight: 21,
    marginBottom: 14,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#ffffff",
    fontWeight: "900",
  },
  assignButton: {
    marginTop: 16,
    backgroundColor: "#081534",
    borderRadius: 18,
    minHeight: 58,
    alignItems: "center",
    justifyContent: "center",
  },
  assignButtonText: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 15,
  },
});