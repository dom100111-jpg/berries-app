// app/company-stack/berries-services/ride/provider/trips.tsx
// BERRIES RIDE PROVIDER TRIPS LIST

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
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

import { supabase } from "../../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BG = "#f7fbff";
const BORDER = "#dbeafe";

type RideRequestRow = {
  id: string;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  vehicle_type?: string | null;
  estimated_distance_km?: number | null;
  estimated_duration_min?: number | null;
  estimated_fare?: number | null;
  currency?: string | null;
  status?: string | null;
  provider_id?: string | null;
  driver_id?: string | null;
  accepted_provider_id?: string | null;
  accepted_vehicle_id?: string | null;
  accepted_at?: string | null;
  arrived_at?: string | null;
  picked_up_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProviderRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
};

function normalizeStatus(status?: string | null) {
  return String(status || "open").toLowerCase();
}

function isActiveTrip(status?: string | null) {
  const s = normalizeStatus(status);
  return ["accepted", "assigned", "arrived", "picked_up", "in_progress", "to_dropoff"].includes(s);
}

function isCompletedTrip(status?: string | null) {
  return normalizeStatus(status) === "completed";
}

function isCancelledTrip(status?: string | null) {
  return normalizeStatus(status).includes("cancel");
}

function statusLabel(status?: string | null) {
  return normalizeStatus(status).replace(/_/g, " ").toUpperCase();
}

function shortAddress(value?: string | null) {
  if (!value) return "Address not saved";
  return value.split(",")[0]?.trim() || value;
}

function money(value?: number | null, currency?: string | null) {
  const amount = Number(value || 0);
  return `${currency || "TWD"} ${Math.round(amount).toLocaleString()}`;
}

function formatDate(value?: string | null) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleString();
}

export default function BerriesProviderTripsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [provider, setProvider] = useState<ProviderRow | null>(null);
  const [trips, setTrips] = useState<RideRequestRow[]>([]);
  const [tab, setTab] = useState<"active" | "history">("active");

  const activeTrips = useMemo(
    () => trips.filter((item) => isActiveTrip(item.status)),
    [trips]
  );

  const historyTrips = useMemo(
    () => trips.filter((item) => isCompletedTrip(item.status) || isCancelledTrip(item.status)),
    [trips]
  );

  const loadTrips = useCallback(async () => {
    try {
      const { data: auth } = await supabase.auth.getUser();
      const userId = auth.user?.id;

      if (!userId) {
        router.replace("/auth/login");
        return;
      }

      const { data: providerRow, error: providerError } = await supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();

      if (providerError) throw providerError;

      if (!providerRow) {
        setProvider(null);
        setTrips([]);
        return;
      }

      const currentProvider = providerRow as ProviderRow;
      setProvider(currentProvider);

      const { data, error } = await supabase
        .from("berries_ride_requests")
        .select("*")
        .or(
          `provider_id.eq.${currentProvider.id},driver_id.eq.${currentProvider.id},accepted_provider_id.eq.${currentProvider.id}`
        )
        .order("updated_at", { ascending: false });

      if (error) throw error;

      setTrips((data || []) as RideRequestRow[]);
    } catch (error: any) {
      Alert.alert("Trips Error", error?.message || "Could not load provider trips.");
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function start() {
      setLoading(true);
      await loadTrips();
      if (mounted) setLoading(false);
    }

    start();

    return () => {
      mounted = false;
    };
  }, [loadTrips]);

  useEffect(() => {
    if (!provider?.id) return;

    const channel = supabase
      .channel(`berries-provider-trips-${provider.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "berries_ride_requests",
        },
        (payload) => {
          const next = payload.new as RideRequestRow | null;
          const old = payload.old as RideRequestRow | null;
          const row = next || old;

          if (!row?.id) return;

          const belongsToProvider =
            row.provider_id === provider.id ||
            row.driver_id === provider.id ||
            row.accepted_provider_id === provider.id;

          setTrips((prev) => {
            const exists = prev.some((item) => item.id === row.id);

            if (!belongsToProvider) {
              return prev.filter((item) => item.id !== row.id);
            }

            if (payload.eventType === "DELETE") {
              return prev.filter((item) => item.id !== row.id);
            }

            if (exists && next) {
              return prev.map((item) => (item.id === next.id ? next : item));
            }

            if (next) {
              return [next, ...prev];
            }

            return prev;
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [provider?.id]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadTrips();
    setRefreshing(false);
  }, [loadTrips]);

  function openTrip(item: RideRequestRow) {
    if (!item.id) {
      Alert.alert("Trip Error", "Missing ride request ID.");
      return;
    }

    if (isCompletedTrip(item.status)) {
      router.push({
        pathname: "/company-stack/berries-services/ride/complete" as any,
        params: {
          requestId: item.id,
          serviceType: "ride",
          providerId: item.accepted_provider_id || item.provider_id || item.driver_id || "",
          fare: String(item.estimated_fare || ""),
          currency: String(item.currency || ""),
          returnTo: "/company-stack/berries-services/ride/provider/trips",
        },
      } as any);
      return;
    }

    router.push(`/company-stack/berries-services/ride/trip/${item.id}` as any);
  }

  function renderTrip(item: RideRequestRow) {
    const active = isActiveTrip(item.status);
    const completed = isCompletedTrip(item.status);
    const cancelled = isCancelledTrip(item.status);

    return (
      <Pressable key={item.id} style={styles.tripCard} onPress={() => openTrip(item)}>
        <View style={styles.tripTop}>
          <View style={styles.tripIcon}>
            <MaterialCommunityIcons
              name={active ? "navigation-variant" : completed ? "check-circle" : "close-circle"}
              size={18}
              color={active ? BLUE : completed ? "#16a34a" : "#ef4444"}
            />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.tripTitle} numberOfLines={1}>
              {shortAddress(item.pickup_address)} → {shortAddress(item.dropoff_address)}
            </Text>
            <Text style={styles.tripSub} numberOfLines={1}>
              {formatDate(item.updated_at || item.created_at)}
            </Text>
          </View>

          <View style={styles.statusPill}>
            <Text style={styles.statusText}>{statusLabel(item.status)}</Text>
          </View>
        </View>

        <View style={styles.line} />

        <View style={styles.addressRow}>
          <MaterialCommunityIcons name="map-marker" size={15} color="#16a34a" />
          <Text style={styles.addressText} numberOfLines={1}>
            {item.pickup_address || "Pickup"}
          </Text>
        </View>

        <View style={styles.addressRow}>
          <MaterialCommunityIcons name="flag-checkered" size={15} color="#111827" />
          <Text style={styles.addressText} numberOfLines={1}>
            {item.dropoff_address || "Drop-off"}
          </Text>
        </View>

        <View style={styles.metaRow}>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>Fare</Text>
            <Text style={styles.metaValue}>{money(item.estimated_fare, item.currency)}</Text>
          </View>

          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>Vehicle</Text>
            <Text style={styles.metaValue} numberOfLines={1}>
              {item.vehicle_type || "Ride"}
            </Text>
          </View>

          <View style={styles.openBtn}>
            <Text style={styles.openText}>{active ? "Open" : "View"}</Text>
          </View>
        </View>
      </Pressable>
    );
  }

  const visibleTrips = tab === "active" ? activeTrips : historyTrips;

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading provider trips...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Provider Trips</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {provider?.display_name || provider?.full_name || "Driver"} • {trips.length} trips
          </Text>
        </View>

        <Pressable style={styles.refreshBtn} onPress={onRefresh}>
          <MaterialCommunityIcons name="refresh" size={19} color={BLUE} />
        </Pressable>
      </View>

      <View style={styles.tabs}>
        <Pressable
          style={[styles.tabBtn, tab === "active" && styles.tabActive]}
          onPress={() => setTab("active")}
        >
          <MaterialCommunityIcons
            name="navigation-variant"
            size={15}
            color={tab === "active" ? "#ffffff" : BLUE}
          />
          <Text style={[styles.tabText, tab === "active" && styles.tabTextActive]}>
            Active {activeTrips.length}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabBtn, tab === "history" && styles.tabActive]}
          onPress={() => setTab("history")}
        >
          <MaterialCommunityIcons
            name="history"
            size={15}
            color={tab === "history" ? "#ffffff" : BLUE}
          />
          <Text style={[styles.tabText, tab === "history" && styles.tabTextActive]}>
            History {historyTrips.length}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BLUE} />}
      >
        {!provider ? (
          <View style={styles.emptyBox}>
            <MaterialCommunityIcons name="account-alert-outline" size={34} color={MUTED} />
            <Text style={styles.emptyTitle}>No provider profile</Text>
            <Text style={styles.emptySub}>Please finish driver registration first.</Text>
          </View>
        ) : visibleTrips.length === 0 ? (
          <View style={styles.emptyBox}>
            <MaterialCommunityIcons
              name={tab === "active" ? "car-clock" : "history"}
              size={34}
              color={MUTED}
            />
            <Text style={styles.emptyTitle}>
              {tab === "active" ? "No active trips" : "No trip history"}
            </Text>
            <Text style={styles.emptySub}>
              {tab === "active"
                ? "Accepted rides will appear here."
                : "Completed and cancelled rides will appear here."}
            </Text>
          </View>
        ) : (
          visibleTrips.map(renderTrip)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: {
    flex: 1,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: "800",
    color: MUTED,
  },

  header: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 17, fontWeight: "900", color: TEXT },
  subtitle: { marginTop: 2, fontSize: 10, fontWeight: "700", color: MUTED },

  tabs: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
  },
  tabBtn: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#eff6ff",
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  tabActive: {
    backgroundColor: BLUE,
    borderColor: BLUE,
  },
  tabText: {
    fontSize: 11,
    fontWeight: "900",
    color: BLUE,
  },
  tabTextActive: {
    color: "#ffffff",
  },

  list: { flex: 1 },
  listContent: {
    padding: 12,
    paddingBottom: 28,
  },

  tripCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginBottom: 10,
  },
  tripTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  tripIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  tripTitle: {
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
  },
  tripSub: {
    marginTop: 2,
    fontSize: 9,
    fontWeight: "700",
    color: MUTED,
  },
  statusPill: {
    borderRadius: 999,
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  statusText: {
    fontSize: 8,
    fontWeight: "900",
    color: TEXT,
  },
  line: {
    height: 1,
    backgroundColor: "#e5e7eb",
    marginVertical: 9,
  },
  addressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 6,
  },
  addressText: {
    flex: 1,
    fontSize: 10,
    fontWeight: "800",
    color: "#334155",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 5,
  },
  metaBox: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    padding: 8,
  },
  metaLabel: {
    fontSize: 8,
    fontWeight: "900",
    color: MUTED,
  },
  metaValue: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: "900",
    color: TEXT,
  },
  openBtn: {
    borderRadius: 999,
    backgroundColor: BLUE,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  openText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
  },

  emptyBox: {
    marginTop: 60,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  emptyTitle: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: "900",
    color: TEXT,
  },
  emptySub: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: "700",
    color: MUTED,
    textAlign: "center",
  },
});