import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import BerriesLoadingScreen from "../../../../src/components/BerriesLoadingScreen";
import { supabase } from "../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type RideRequest = {
  id: string;
  customer_user_id?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  status?: string | null;
  estimated_fare?: number | null;
  currency?: string | null;
  estimated_currency?: string | null;
  created_at?: string | null;
  accepted_provider_id?: string | null;
  provider_id?: string | null;
};

function money(value?: number | null, currency?: string | null) {
  if (value === null || value === undefined) return "--";

  const code = String(currency || "").trim().toUpperCase();

  if (!code) {
    return Number(value).toLocaleString();
  }

  return `${code} ${Number(value).toLocaleString()}`;
}

function statusLabel(status?: string | null) {
  const s = String(status || "open").toLowerCase();

  if (s.includes("complete")) return "Completed";
  if (s.includes("cancel")) return "Cancelled";
  if (s.includes("picked") || s.includes("progress") || s.includes("to_dropoff")) return "On Trip";
  if (s.includes("arrived")) return "Driver Arrived";
  if (s.includes("driver_to_pickup") || s.includes("accepted") || s.includes("assigned")) return "Driver Coming";

  return "Searching";
}

function statusColor(status?: string | null) {
  const label = statusLabel(status);

  if (label === "Completed") return "#16a34a";
  if (label === "Cancelled") return "#dc2626";
  if (label === "On Trip" || label === "Driver Coming") return BLUE;

  return "#f59e0b";
}

function canOpenLive(status?: string | null) {
  const label = statusLabel(status);
  return (
    label === "Searching" ||
    label === "Driver Coming" ||
    label === "Driver Arrived" ||
    label === "On Trip"
  );
}

export default function RideTripsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [trips, setTrips] = useState<RideRequest[]>([]);

  const loadTrips = useCallback(async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login" as any);
        return;
      }

      const { data, error } = await supabase
        .from("berries_ride_requests")
        .select("*")
        .eq("customer_user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setTrips((data || []) as RideRequest[]);
    } catch {
      setTrips([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  function openTrip(item: RideRequest) {
  const s = String(item.status || "").toLowerCase();

  if (s.includes("cancel")) {
    Alert.alert("Trip cancelled", "Your trip has been cancelled.");
    return;
  }

  if (s.includes("complete")) {
    router.replace({
      pathname: "/company-stack/berries-services/ride/complete" as any,
      params: {
        requestId: item.id,
        serviceType: "ride",
        providerId: item.accepted_provider_id || item.provider_id || "",
        customerId: item.customer_user_id || "",
        fare: String(item.estimated_fare || ""),
        currency: String(item.estimated_currency || item.currency || ""),
        returnTo: "/company-stack/berries-services/ride",
      },
    } as any);
    return;
  }

  router.replace({
    pathname: "/company-stack/berries-services/ride/request",
    params: {
      activeRequestId: item.id,
      openLiveTrip: "true",
    },
  } as any);
}

  if (loading) {
    return <BerriesLoadingScreen text="Loading trips..." />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color={TEXT} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>My Trips</Text>
          <Text style={styles.sub}>Your ride requests and history</Text>
        </View>

        <View style={styles.headerIcon}>
          <MaterialCommunityIcons name="map-marker-path" size={18} color={BLUE} />
        </View>
      </View>

      <FlatList
        data={trips}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadTrips();
            }}
          />
        }
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <MaterialCommunityIcons name="car-outline" size={38} color="#94a3b8" />
            <Text style={styles.emptyTitle}>No trips yet</Text>
            <Text style={styles.emptyText}>Your rides will appear here.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const live = canOpenLive(item.status);
          const color = statusColor(item.status);

          return (
            <Pressable
              style={styles.card}
              onPress={() => openTrip(item)}
             disabled={false}
            >
              <View style={styles.cardTop}>
                <View style={[styles.dot, { backgroundColor: color }]} />
                <Text style={[styles.status, { color }]}>{statusLabel(item.status)}</Text>

                <View style={{ flex: 1 }} />

                <Text style={styles.fare}>
                  {money(item.estimated_fare, item.estimated_currency || item.currency)}
                </Text>
              </View>

              <View style={styles.routeRow}>
                <MaterialCommunityIcons name="map-marker" size={14} color="#16a34a" />
                <Text style={styles.routeText} numberOfLines={1}>
                  {item.pickup_address || "Pickup"}
                </Text>
              </View>

              <View style={styles.routeRow}>
                <MaterialCommunityIcons name="flag-checkered" size={14} color={BLUE} />
                <Text style={styles.routeText} numberOfLines={1}>
                  {item.dropoff_address || "Destination"}
                </Text>
              </View>

              <View style={styles.bottomRow}>
                <Text style={styles.dateText}>
                  {item.created_at ? new Date(item.created_at).toLocaleString() : ""}
                </Text>

                {live ? (
                  <View style={styles.livePill}>
                    <Text style={styles.liveText}>Open live map</Text>
                    <MaterialCommunityIcons name="chevron-right" size={14} color={BLUE} />
                  </View>
                ) : (
                  <Text style={styles.closedText}>Closed</Text>
                )}
              </View>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },

  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },

  title: {
    fontSize: 16,
    fontWeight: "900",
    color: TEXT,
  },

  sub: {
    marginTop: 1,
    fontSize: 10,
    fontWeight: "700",
    color: MUTED,
  },

  headerIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },

  list: {
    padding: 12,
    paddingBottom: 40,
  },

  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginBottom: 10,
  },

  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 9,
  },

  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 7,
  },

  status: {
    fontSize: 10,
    fontWeight: "900",
  },

  fare: {
    fontSize: 10,
    fontWeight: "900",
    color: TEXT,
  },

  routeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 7,
    gap: 7,
  },

  routeText: {
    flex: 1,
    fontSize: 10,
    fontWeight: "700",
    color: TEXT,
  },

  bottomRow: {
    marginTop: 5,
    flexDirection: "row",
    alignItems: "center",
  },

  dateText: {
    flex: 1,
    fontSize: 9,
    fontWeight: "700",
    color: MUTED,
  },

  livePill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#eff6ff",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },

  liveText: {
    fontSize: 9,
    fontWeight: "900",
    color: BLUE,
  },

  closedText: {
    fontSize: 9,
    fontWeight: "800",
    color: MUTED,
  },

  empty: {
    alignItems: "center",
    paddingTop: 90,
  },

  emptyTitle: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: "900",
    color: TEXT,
  },

  emptyText: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: "700",
    color: MUTED,
  },
});