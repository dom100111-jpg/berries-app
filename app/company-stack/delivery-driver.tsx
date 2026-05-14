import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type DeliveryProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_type?: string | null;
  vehicle_type?: string | null;
  country?: string | null;
  city?: string | null;
  is_available?: boolean | null;
  verification_status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ShipmentRow = {
  id: string;
  tracking_code?: string | null;
  company_id?: string | null;
  seller_user_id?: string | null;
  buyer_user_id?: string | null;
  order_id?: string | null;
  order_type?: string | null;
  title?: string | null;
  package_description?: string | null;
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
  current_handler_user_id?: string | null;
  assigned_to_user_id?: string | null;
  assigned_driver_id?: string | null;
  delivery_type?: string | null;
  priority?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function formatStatus(status?: string | null) {
  return String(status || "created").replace(/_/g, " ");
}

function isDelivered(item: ShipmentRow) {
  const status = String(item.delivery_status || item.current_status || "").toLowerCase();
  return status.includes("delivered") || status.includes("completed");
}

function isActive(item: ShipmentRow) {
  return !isDelivered(item);
}

function MiniLine() {
  return <View style={{ height: 1, backgroundColor: "rgba(15,23,42,0.12)", marginVertical: 8 }} />;
}

function TinyButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flex: 1,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: "rgba(15,23,42,0.18)",
        alignItems: "center",
      }}
    >
      <Text style={{ color: "#0f172a", fontSize: 11, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export default function DeliveryDriverScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingAvailability, setUpdatingAvailability] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [currentUserId, setCurrentUserId] = useState("");
  const [profile, setProfile] = useState<DeliveryProfileRow | null>(null);
  const [assignedShipments, setAssignedShipments] = useState<ShipmentRow[]>([]);
  const [createdShipments, setCreatedShipments] = useState<ShipmentRow[]>([]);
  const [myJobs, setMyJobs] = useState<ShipmentRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const activeShipments = useMemo(() => {
    return myJobs.filter(isActive);
  }, [myJobs]);

  const historyShipments = useMemo(() => {
    const map = new Map<string, ShipmentRow>();

    [...myJobs, ...assignedShipments, ...createdShipments]
      .filter(isDelivered)
      .forEach((item) => {
        if (item.id) map.set(item.id, item);
      });

    return Array.from(map.values());
  }, [myJobs, assignedShipments, createdShipments]);

  const loadData = async () => {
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

      const { data: profileRow, error: profileError } = await supabase
        .from("delivery_profiles")
        .select("*")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      if (profileError) throw profileError;

      if (!profileRow) {
        router.replace("/company-stack/delivery-profile");
        return;
      }

      setProfile(profileRow as DeliveryProfileRow);

      const { data: jobRows, error: jobError } = await supabase
        .from("shipments")
        .select("*")
        .or(
          `assigned_to_user_id.eq.${user.id},assigned_driver_id.eq.${user.id},current_handler_user_id.eq.${user.id},handover_to_user_id.eq.${user.id}`
        )
        .order("created_at", { ascending: false });

      if (jobError) throw jobError;

      const safeJobs = (jobRows || []) as ShipmentRow[];
      setMyJobs(safeJobs);
      setAssignedShipments(safeJobs);

      const { data: createdRows, error: createdError } = await supabase
        .from("shipments")
        .select("*")
        .eq("created_by", user.id)
        .order("created_at", { ascending: false })
        .limit(30);

      if (createdError) throw createdError;

      setCreatedShipments((createdRows || []) as ShipmentRow[]);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load delivery dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleAvailability = async () => {
    try {
      if (!profile) return;

      setUpdatingAvailability(true);

      const nextValue = !profile.is_available;

      const { error } = await supabase
        .from("delivery_profiles")
        .update({
          is_available: nextValue,
          updated_at: new Date().toISOString(),
        })
        .eq("id", profile.id)
        .eq("user_id", currentUserId);

      if (error) throw error;

      setProfile({
        ...profile,
        is_available: nextValue,
      });
    } catch (err: any) {
      Alert.alert("Update failed", err?.message || "Could not update availability.");
    } finally {
      setUpdatingAvailability(false);
    }
  };

  const openShipment = (shipmentId: string) => {
    router.push({
      pathname: "/company-stack/delivery-driver-job",
      params: { shipmentId, deliveryId: shipmentId },
    });
  };

  const renderMiniShipment = (item: ShipmentRow) => {
    const status = item.delivery_status || item.current_status || "created";

    return (
      <Pressable key={item.id} onPress={() => openShipment(item.id)} style={{ paddingVertical: 8 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ color: "#0f172a", fontSize: 12, fontWeight: "700", flex: 1 }}>
            {item.tracking_code || item.title || item.id.slice(0, 8)}
          </Text>
          <Text
            style={{
              color: isDelivered(item) ? "#166534" : "#475569",
              fontSize: 10,
              fontWeight: "600",
              textTransform: "capitalize",
            }}
          >
            {formatStatus(status)}
          </Text>
        </View>

        <Text style={{ color: "#64748b", fontSize: 10, marginTop: 3 }}>
          {item.pickup_city || item.pickup_name || "Pickup"} →{" "}
          {item.destination_city || item.destination_name || "Destination"}
        </Text>

        {!!item.current_location_label ? (
          <Text style={{ color: "#64748b", fontSize: 10, marginTop: 3 }}>
            {item.current_location_label}
          </Text>
        ) : null}

        <MiniLine />
      </Pressable>
    );
  };

  const glass = {
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
    shadowColor: "#0f172a",
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 4,
  } as const;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#eef5ff" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
        contentContainerStyle={{
          paddingHorizontal: 14,
          paddingTop: 8,
          paddingBottom: 30,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/auth/choose-space");
            }}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "rgba(255,255,255,0.78)",
              borderWidth: 1,
              borderColor: "rgba(15,23,42,0.12)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#0f172a", fontSize: 20, fontWeight: "700" }}>‹</Text>
          </Pressable>

          <Pressable
            onPress={() => setProfileOpen((prev) => !prev)}
            style={{
              flex: 1,
              borderRadius: 22,
              padding: 12,
              ...glass,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: "#0f172a", fontSize: 16, fontWeight: "700" }}>
                  {profile?.display_name || "Deliverer"}
                </Text>

                {profileOpen ? (
                  <>
                    <Text style={{ color: "#475569", fontSize: 11, marginTop: 4 }}>
                      {[profile?.city, profile?.country].filter(Boolean).join(", ") || "--"}
                    </Text>
                    <Text style={{ color: "#475569", fontSize: 11, marginTop: 2 }}>
                      {String(profile?.service_type || "local").replace(/_/g, " ")} ·{" "}
                      {String(profile?.vehicle_type || "--").replace(/_/g, " ")}
                    </Text>
                    <Text style={{ color: "#64748b", fontSize: 10, marginTop: 2 }}>
                      Tap to hide profile details
                    </Text>
                  </>
                ) : (
                  <Text style={{ color: "#64748b", fontSize: 10, marginTop: 3 }}>
                    Tap to show driver address
                  </Text>
                )}
              </View>

              <Pressable
                onPress={toggleAvailability}
                disabled={updatingAvailability}
                style={{
                  minWidth: 58,
                  height: 28,
                  borderRadius: 999,
                  backgroundColor: profile?.is_available ? "#dcfce7" : "#fee2e2",
                  borderWidth: 1,
                  borderColor: profile?.is_available ? "#86efac" : "#fecaca",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: updatingAvailability ? 0.6 : 1,
                }}
              >
                {updatingAvailability ? (
                  <ActivityIndicator size="small" />
                ) : (
                  <Text
                    style={{
                      color: profile?.is_available ? "#166534" : "#991b1b",
                      fontSize: 10,
                      fontWeight: "700",
                    }}
                  >
                    {profile?.is_available ? "Online" : "Offline"}
                  </Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </View>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280", fontSize: 12 }}>
              Loading delivery dashboard...
            </Text>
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
                  padding: 12,
                  marginBottom: 12,
                }}
              >
                <Text style={{ color: "#b91c1c", fontWeight: "700", marginBottom: 4 }}>
                  Error
                </Text>
                <Text style={{ color: "#7f1d1d", fontSize: 12 }}>{errorText}</Text>
              </View>
            ) : null}

            <View style={{ ...glass, borderRadius: 24, padding: 12, marginBottom: 12 }}>
              <Text style={{ color: "#0f172a", fontSize: 13, fontWeight: "700", marginBottom: 8 }}>
                Quick actions
              </Text>

              <View style={{ flexDirection: "row", gap: 10 }}>
                <TinyButton label="Profile" onPress={() => router.push("/company-stack/delivery-profile")} />
                <TinyButton label="Track" onPress={() => router.push("/company-stack/delivery-track")} />
                <TinyButton label="Handover" onPress={() => router.push("/company-stack/delivery-handover")} />
                <TinyButton label="History" onPress={() => {}} />
              </View>
            </View>

            <View
              style={{
                ...glass,
                borderRadius: 24,
                padding: 12,
                marginBottom: 12,
              }}
            >
              <View style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#0f172a", fontSize: 13, fontWeight: "700" }}>
                    Assigned
                  </Text>
                  <View style={{ height: 1.5, backgroundColor: "#0f172a", marginTop: 8 }} />

                  {activeShipments.length === 0 ? (
                    <Text style={{ color: "#64748b", fontSize: 10, marginTop: 10 }}>
                      No assigned delivery.
                    </Text>
                  ) : (
                    activeShipments.map(renderMiniShipment)
                  )}
                </View>

                <View style={{ width: 1, backgroundColor: "rgba(15,23,42,0.18)" }} />

                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#0f172a", fontSize: 13, fontWeight: "700" }}>
                    Active
                  </Text>
                  <View style={{ height: 1.5, backgroundColor: "#0f172a", marginTop: 8 }} />

                  {activeShipments.length === 0 ? (
                    <Text style={{ color: "#64748b", fontSize: 10, marginTop: 10 }}>
                      No active order.
                    </Text>
                  ) : (
                    activeShipments.map(renderMiniShipment)
                  )}
                </View>
              </View>
            </View>

            <View style={{ ...glass, borderRadius: 24, padding: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: "#0f172a", fontSize: 13, fontWeight: "700" }}>
                  History
                </Text>
                <Text style={{ color: "#64748b", fontSize: 10 }}>
                  {historyShipments.length}
                </Text>
              </View>

              <View style={{ height: 1.5, backgroundColor: "#0f172a", marginTop: 8 }} />

              {historyShipments.length === 0 ? (
                <Text style={{ color: "#64748b", fontSize: 10, marginTop: 10 }}>
                  Delivered orders will appear here.
                </Text>
              ) : (
                historyShipments.map(renderMiniShipment)
              )}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}