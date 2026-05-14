import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type ShipmentRow = {
  id: string;
  tracking_code?: string | null;
  order_id?: string | null;
  title?: string | null;
  package_description?: string | null;
  pickup_address?: string | null;
  pickup_city?: string | null;
  pickup_country?: string | null;
  destination_address?: string | null;
  destination_city?: string | null;
  destination_country?: string | null;
  current_status?: string | null;
  delivery_status?: string | null;
  current_location_label?: string | null;
  current_lat?: number | null;
  current_lng?: number | null;
  current_handler_user_id?: string | null;
  delivery_type?: string | null;
  priority?: string | null;
  created_at?: string | null;
  pickup_phone?: string | null;
destination_phone?: string | null;
};

type DeliveryProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_type?: string | null;
  vehicle_type?: string | null;
  city?: string | null;
  country?: string | null;
};

type ShipmentEventRow = {
  id: string;
  shipment_id: string;
  event_type: string;
  event_title?: string | null;
  event_note?: string | null;
  location_label?: string | null;
  lat?: number | null;
  lng?: number | null;
  actor_user_id?: string | null;
  visible_to_customer?: boolean | null;
  created_at?: string | null;
};

function statusColor(status?: string | null) {
  const safe = String(status || "").toLowerCase();

  if (safe.includes("delivered")) return "#166534";
  if (safe.includes("transit")) return "#1d4ed8";
  if (safe.includes("picked")) return "#1d4ed8";
  if (safe.includes("accepted")) return "#1d4ed8";
  if (safe.includes("assigned")) return "#6d28d9";
  if (safe.includes("handover")) return "#92400e";
  if (safe.includes("created")) return "#475569";
  if (safe.includes("delayed")) return "#b91c1c";
  if (safe.includes("reject")) return "#b91c1c";

  return "#334155";
}

function formatStatus(value?: string | null) {
  return String(value || "created").replace(/_/g, " ");
}

function formatDate(value?: string | null) {
  if (!value) return "--";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

function openMap(lat?: number | null, lng?: number | null, label?: string | null) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    Alert.alert("No map location", "The driver has not shared a live location yet.");
    return;
  }

  const safeLabel = encodeURIComponent(label || "Delivery location");
  const googleUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}&query_place_id=${safeLabel}`;
  const appleUrl = `http://maps.apple.com/?ll=${lat},${lng}&q=${safeLabel}`;

  Alert.alert("Open Map", "Choose how to open this delivery location.", [
    {
      text: "Google Maps",
      onPress: () => {
        Linking.openURL(googleUrl).catch(() => {
          Linking.openURL(appleUrl).catch(() => {
            Alert.alert("Map error", "Could not open map.");
          });
        });
      },
    },
    {
      text: "Apple Maps",
      onPress: () => {
        Linking.openURL(appleUrl).catch(() => {
          Linking.openURL(googleUrl).catch(() => {
            Alert.alert("Map error", "Could not open map.");
          });
        });
      },
    },
    { text: "Cancel", style: "cancel" },
  ]);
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

function GlassCard({
  title,
  children,
  transparent = false,
}: {
  title?: string;
  children: React.ReactNode;
  transparent?: boolean;
}) {
  return (
    <View
      style={{
        backgroundColor: transparent ? "rgba(255,255,255,0.72)" : "#ffffff",
        borderRadius: 22,
        padding: 14,
        borderWidth: 1,
        borderColor: transparent ? "rgba(148,163,184,0.45)" : "#e5e7eb",
        marginBottom: 10,
        shadowColor: "#0f172a",
        shadowOpacity: 0.08,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 5 },
      }}
    >
      {!!title ? (
        <Text
          style={{
            color: "#0f172a",
            fontSize: 15,
            fontWeight: "800",
            marginBottom: 8,
          }}
        >
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View
      style={{
        paddingVertical: 5,
        borderBottomWidth: 1,
        borderBottomColor: "rgba(203,213,225,0.35)",
      }}
    >
      <Text style={{ color: "#64748b", fontSize: 10, fontWeight: "800" }}>
        {label}
      </Text>
      <Text
        style={{
          color: "#111827",
          fontSize: 12,
          fontWeight: "700",
          marginTop: 2,
          lineHeight: 16,
        }}
      >
        {value || "--"}
      </Text>
    </View>
  );
}

export default function DeliveryTrackScreen() {
  const params = useLocalSearchParams<{
    shipmentId?: string | string[];
    deliveryId?: string | string[];
    trackingCode?: string | string[];
    orderId?: string | string[];
  }>();

  const initialShipmentId = String(
    (Array.isArray(params.shipmentId) ? params.shipmentId[0] : params.shipmentId) || ""
  );

  const initialDeliveryId = String(
    (Array.isArray(params.deliveryId) ? params.deliveryId[0] : params.deliveryId) || ""
  );

  const initialTrackingCode = String(
    (Array.isArray(params.trackingCode) ? params.trackingCode[0] : params.trackingCode) || ""
  );

  const initialOrderId = String(
    (Array.isArray(params.orderId) ? params.orderId[0] : params.orderId) || ""
  );

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [driverProfile, setDriverProfile] = useState<DeliveryProfileRow | null>(null);

  const [shipmentId, setShipmentId] = useState(initialShipmentId || initialDeliveryId);
  const [orderId, setOrderId] = useState(initialOrderId);
  const [trackingSearch, setTrackingSearch] = useState(initialTrackingCode || initialOrderId);
  const [shipment, setShipment] = useState<ShipmentRow | null>(null);
  const [events, setEvents] = useState<ShipmentEventRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const [searchOpen, setSearchOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);

  const loadShipment = async (
    lookupShipmentId?: string,
    lookupTrackingCode?: string,
    lookupOrderId?: string
  ) => {
    try {
      setErrorText("");

      const safeShipmentId = String(
        lookupShipmentId || shipmentId || initialDeliveryId || ""
      ).trim();

      const safeOrderId = String(lookupOrderId || orderId || "").trim();

      const safeCode = String(lookupTrackingCode || trackingSearch || "")
        .trim()
        .toUpperCase();

      let shipmentRow: ShipmentRow | null = null;

      if (safeShipmentId) {
        const { data, error } = await supabase
          .from("shipments")
          .select("*")
          .eq("id", safeShipmentId)
          .limit(1)
          .maybeSingle();

        if (error) throw error;
        shipmentRow = (data as ShipmentRow) || null;
      }

      if (!shipmentRow && safeOrderId) {
        const { data, error } = await supabase
          .from("shipments")
          .select("*")
          .eq("order_id", safeOrderId)
          .limit(1)
          .maybeSingle();

        if (error) throw error;
        shipmentRow = (data as ShipmentRow) || null;
      }

      if (!shipmentRow && safeCode) {
        const { data, error } = await supabase
          .from("shipments")
          .select("*")
          .eq("tracking_code", safeCode)
          .limit(1)
          .maybeSingle();

        if (error) throw error;

        if (data) {
          shipmentRow = data as ShipmentRow;
        } else {
          const res = await supabase
            .from("shipments")
            .select("*")
            .eq("order_id", safeCode)
            .limit(1)
            .maybeSingle();

          if (res.error) throw res.error;
          shipmentRow = (res.data as ShipmentRow) || null;
        }
      }

      if (!safeShipmentId && !safeOrderId && !safeCode) {
        setShipment(null);
        setEvents([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!shipmentRow) {
        setShipment(null);
        setEvents([]);
        setErrorText("Shipment not found.");
        return;
      }

      setShipment(shipmentRow);
      setShipmentId(shipmentRow.id);
      setOrderId(shipmentRow.order_id || "");
      setTrackingSearch(shipmentRow.tracking_code || shipmentRow.order_id || "");

      const driverUserId = shipmentRow.current_handler_user_id || "";

      if (driverUserId) {
        const { data: driverRow, error: driverError } = await supabase
          .from("delivery_profiles")
          .select("id, user_id, display_name, phone, email, service_type, vehicle_type, city, country")
          .eq("user_id", driverUserId)
          .maybeSingle();

        if (!driverError) {
          setDriverProfile((driverRow as DeliveryProfileRow) || null);
        }
      } else {
        setDriverProfile(null);
      }

      const { data: eventRows, error: eventError } = await supabase
        .from("shipment_events")
        .select("*")
        .eq("shipment_id", shipmentRow.id)
        .order("created_at", { ascending: false });

      if (eventError) throw eventError;

      setEvents((eventRows || []) as ShipmentEventRow[]);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load shipment tracking.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadShipment(initialShipmentId || initialDeliveryId, initialTrackingCode, initialOrderId);
  }, []);

  useEffect(() => {
  if (!shipment?.id) return;

  const channel = supabase
    .channel(`delivery-track-${shipment.id}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "shipments",
        filter: `id=eq.${shipment.id}`,
      },
      async (payload) => {
        const updatedShipment = payload.new as ShipmentRow;
        setShipment(updatedShipment);

        if (updatedShipment.current_handler_user_id) {
          const { data: driverRow } = await supabase
            .from("delivery_profiles")
            .select("id, user_id, display_name, phone, email, service_type, vehicle_type, city, country")
            .eq("user_id", updatedShipment.current_handler_user_id)
            .maybeSingle();

          setDriverProfile((driverRow as DeliveryProfileRow) || null);
        }
      }
    )
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "shipment_events",
        filter: `shipment_id=eq.${shipment.id}`,
      },
      (payload) => {
        const newEvent = payload.new as ShipmentEventRow;

        setEvents((prev) => {
          if (prev.some((item) => item.id === newEvent.id)) return prev;
          return [newEvent, ...prev];
        });
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}, [shipment?.id]);

  const searchByTracking = async () => {
    const value = trackingSearch.trim();

    if (!value) {
      Alert.alert("Missing tracking/order code", "Enter a tracking code or order number first.");
      return;
    }

    setLoading(true);
    setSearchOpen(false);
    await loadShipment("", value, value);
  };

  const currentStatus = shipment?.delivery_status || shipment?.current_status || "created";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadShipment();
            }}
          />
        }
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 10,
          paddingBottom: 30,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 10,
          }}
        >
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/delivery-driver");
            }}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 14,
              backgroundColor: "rgba(255,255,255,0.9)",
              borderWidth: 1,
              borderColor: "#e5e7eb",
            }}
          >
            <Text style={{ fontWeight: "800", color: "#111827", fontSize: 12 }}>
              ← Back
            </Text>
          </Pressable>

          <Text style={{ color: "#0f172a", fontSize: 18, fontWeight: "900" }}>
            Track
          </Text>

          <Pressable
            onPress={() => setSearchOpen((prev) => !prev)}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: "#ffffff",
              borderWidth: 1,
              borderColor: "#dbe7ff",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 16 }}>🔍</Text>
          </Pressable>
        </View>

        {searchOpen ? (
          <GlassCard transparent>
            <TextInput
              value={trackingSearch}
              onChangeText={(value) => setTrackingSearch(value.toUpperCase())}
              placeholder="Tracking code or order number"
              autoCapitalize="characters"
              style={{
                backgroundColor: "rgba(255,255,255,0.95)",
                borderRadius: 14,
                borderWidth: 1,
                borderColor: "#dbe7ff",
                paddingHorizontal: 12,
                paddingVertical: 11,
                fontSize: 13,
                color: "#111827",
                marginBottom: 8,
              }}
            />

            <Pressable
              onPress={searchByTracking}
              style={{
                backgroundColor: "#081534",
                borderRadius: 14,
                minHeight: 42,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#ffffff", fontWeight: "900", fontSize: 12 }}>
                Search
              </Text>
            </Pressable>
          </GlassCard>
        ) : null}

        {loading ? (
          <View style={{ paddingTop: 30, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>Loading tracking...</Text>
          </View>
        ) : (
          <>
            {!!errorText ? (
              <View
                style={{
                  backgroundColor: "#fef2f2",
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  borderRadius: 18,
                  padding: 14,
                  marginBottom: 12,
                }}
              >
                <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
                  Error
                </Text>
                <Text style={{ color: "#7f1d1d", lineHeight: 20 }}>{errorText}</Text>
              </View>
            ) : null}

            {shipment ? (
              <>
                <GlassCard transparent>
                  <Text
                    style={{
                      color: "#64748b",
                      fontSize: 10,
                      fontWeight: "800",
                      letterSpacing: 0.6,
                      marginBottom: 5,
                    }}
                  >
                    SHIPMENT
                  </Text>

                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 8,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          color: "#0f172a",
                          fontSize: 23,
                          fontWeight: "900",
                        }}
                      >
                        {shipment.tracking_code || shipment.order_id || "Shipment"}
                      </Text>

                      <Text
                        style={{
                          color: "#475569",
                          fontSize: 12,
                          fontWeight: "700",
                          marginTop: 5,
                        }}
                      >
                        {shipment.pickup_city || "--"} → {shipment.destination_city || "--"}
                      </Text>

                      {!!driverProfile?.display_name ? (
                        <Text
                          style={{
                            color: "#64748b",
                            fontSize: 11,
                            fontWeight: "700",
                            marginTop: 4,
                          }}
                        >
                          Driver: {driverProfile.display_name}
                        </Text>
                      ) : null}
                    </View>

                    <View
                      style={{
                        backgroundColor: "rgba(15,23,42,0.08)",
                        borderRadius: 999,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                      }}
                    >
                      <Text
                        style={{
                          color: statusColor(currentStatus),
                          fontSize: 11,
                          fontWeight: "900",
                          textTransform: "capitalize",
                        }}
                      >
                        {formatStatus(currentStatus)}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      marginTop: 14,
                    }}
                  >
                    <Pressable
                      onPress={() => setLocationOpen((prev) => !prev)}
                      style={{
                        width: 44,
                        height: 42,
                        borderRadius: 14,
                        backgroundColor: "#ffffff",
                        borderWidth: 1,
                        borderColor: "#dbe7ff",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ fontSize: 18 }}>📍</Text>
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: "/company-stack/delivery-live-map",
                          params: {
                            shipmentId: shipment.id,
                            deliveryId: shipment.id,
                          },
                        })
                      }
                      style={{
                        width: 44,
                        height: 42,
                        borderRadius: 14,
                        backgroundColor: "#ffffff",
                        borderWidth: 1,
                        borderColor: "#dbe7ff",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ fontSize: 18 }}>🗺️</Text>
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: "/company-stack/delivery-chat",
                          params: {
                            shipmentId: shipment.id,
                            deliveryId: shipment.id,
                          },
                        })
                      }
                      style={{
                        width: 44,
                        height: 42,
                        borderRadius: 14,
                        backgroundColor: "#ffffff",
                        borderWidth: 1,
                        borderColor: "#dbe7ff",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ fontSize: 18 }}>💬</Text>
                    </Pressable>

                    <Pressable
  onPress={() => callPhone(driverProfile?.phone || shipment.destination_phone)}
  style={{
    width: 44,
    height: 42,
    borderRadius: 14,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    alignItems: "center",
    justifyContent: "center",
  }}
>
  <Text style={{ fontSize: 18 }}>☎️</Text>
</Pressable>

<Pressable
  onPress={() =>
    router.push({
      pathname: "/company-stack/delivery-proof",
      params: {
        shipmentId: shipment.id,
        deliveryId: shipment.id,
      },
    })
  }
  style={{
    width: 44,
    height: 42,
    borderRadius: 14,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    alignItems: "center",
    justifyContent: "center",
  }}
>
  <Text style={{ fontSize: 18 }}>✅</Text>
</Pressable>
                  </View>

                  {locationOpen ? (
                    <View style={{ marginTop: 10 }}>
                      <InfoRow
                        label="Location"
                        value={shipment.current_location_label || "No location update yet"}
                      />
                      <InfoRow
                        label="Coordinates"
                        value={
                          shipment.current_lat && shipment.current_lng
                            ? `${shipment.current_lat}, ${shipment.current_lng}`
                            : "No coordinates yet"
                        }
                      />
                    </View>
                  ) : null}
                </GlassCard>

                <GlassCard title="Shipment Details">
                  <InfoRow label="Tracking Code" value={shipment.tracking_code || "--"} />
                  <InfoRow label="Order ID" value={shipment.order_id || "--"} />
                  <InfoRow label="Package" value={shipment.package_description || "--"} />
                  <InfoRow label="Delivery Type" value={formatStatus(shipment.delivery_type)} />
                  <InfoRow label="Priority" value={shipment.priority || "normal"} />
                  <InfoRow label="Pickup" value={shipment.pickup_address || "--"} />
                  <InfoRow label="Destination" value={shipment.destination_address || "--"} />
                  <InfoRow label="Created" value={formatDate(shipment.created_at)} />
                </GlassCard>

                <GlassCard title={`Tracking Timeline (${events.length})`}>
                  {events.length === 0 ? (
                    <Text style={{ color: "#64748b", fontWeight: "700", lineHeight: 22 }}>
                      No tracking events yet.
                    </Text>
                  ) : (
                    events.map((event, index) => (
                      <View
                        key={event.id}
                        style={{
                          flexDirection: "row",
                          paddingBottom: 16,
                        }}
                      >
                        <View style={{ alignItems: "center", marginRight: 12 }}>
                          <View
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: 7,
                              backgroundColor: statusColor(event.event_type),
                              marginTop: 4,
                            }}
                          />
                          {index !== events.length - 1 ? (
                            <View
                              style={{
                                flex: 1,
                                width: 2,
                                backgroundColor: "#e5e7eb",
                                marginTop: 4,
                              }}
                            />
                          ) : null}
                        </View>

                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              color: "#081534",
                              fontSize: 15,
                              fontWeight: "900",
                            }}
                          >
                            {event.event_title || formatStatus(event.event_type)}
                          </Text>

                          <Text
                            style={{
                              color: "#64748b",
                              fontSize: 12,
                              fontWeight: "800",
                              marginTop: 3,
                            }}
                          >
                            {formatDate(event.created_at)}
                          </Text>

                          {!!event.event_note ? (
                            <Text
                              style={{
                                color: "#475569",
                                fontSize: 13,
                                fontWeight: "700",
                                lineHeight: 19,
                                marginTop: 6,
                              }}
                            >
                              {event.event_note}
                            </Text>
                          ) : null}

                          {!!event.location_label ? (
                            <Pressable
                              onPress={() => openMap(event.lat, event.lng, event.location_label)}
                              style={{
                                marginTop: 8,
                                alignSelf: "flex-start",
                                backgroundColor: "rgba(90,141,238,0.12)",
                                borderWidth: 1,
                                borderColor: "#c9dcff",
                                paddingHorizontal: 12,
                                paddingVertical: 7,
                                borderRadius: 999,
                              }}
                            >
                              <Text
                                style={{
                                  color: "#081534",
                                  fontSize: 12,
                                  fontWeight: "900",
                                }}
                              >
                                📍 {event.location_label}
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      </View>
                    ))
                  )}
                </GlassCard>
              </>
            ) : (
              <GlassCard title="No Shipment" transparent>
                <Text style={{ color: "#64748b", fontWeight: "700", lineHeight: 22 }}>
                  Enter a tracking code/order number or open a shipment from your delivery dashboard.
                </Text>
              </GlassCard>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}