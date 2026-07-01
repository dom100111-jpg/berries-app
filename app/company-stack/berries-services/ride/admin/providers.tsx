// app/company-stack/berries-services/ride/admin/providers.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";

type ProviderRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  status?: string | null;
  verification_status?: string | null;
  profile_photo_url?: string | null;
  avatar_url?: string | null;
  selfie_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type RequestRow = {
  id: string;
  status?: string | null;
  provider_id?: string | null;
  accepted_provider_id?: string | null;
  estimated_fare?: number | null;
  fare?: number | null;
  created_at?: string | null;
};

const BLUE = "#0f67ff";
const BG = "#f7fbff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

function isCompleted(status?: string | null) {
  return ["completed", "done", "finished"].includes(String(status || "").toLowerCase());
}

function isActive(status?: string | null) {
  return ["online", "active", "available", "approved"].includes(String(status || "").toLowerCase());
}

function isPending(status?: string | null) {
  return ["pending", "pending_verification", "review"].includes(String(status || "").toLowerCase());
}

function isSuspended(status?: string | null) {
  return ["suspended", "blocked", "disabled"].includes(String(status || "").toLowerCase());
}

function formatDate(date?: string | null) {
  if (!date) return "No date";
  return new Date(date).toLocaleDateString();
}

function getProviderName(provider: ProviderRow) {
  return provider.full_name || provider.name || "Unnamed Driver";
}

function getPhoto(provider: ProviderRow) {
  return provider.profile_photo_url || provider.avatar_url || provider.selfie_url || "";
}

export default function RideAdminProviders() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);

  const loadProviders = useCallback(async () => {
    try {
      const [{ data: providerData, error: providerError }, { data: requestData, error: requestError }] =
        await Promise.all([
          supabase
            .from("transport_provider_profiles")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(1000),
          supabase
            .from("transport_requests")
            .select("id,status,provider_id,accepted_provider_id,estimated_fare,fare,created_at")
            .order("created_at", { ascending: false })
            .limit(1000),
        ]);

      if (providerError) throw providerError;
      if (requestError) throw requestError;

      setProviders((providerData || []) as ProviderRow[]);
      setRequests((requestData || []) as RequestRow[]);
    } catch (e: any) {
      Alert.alert("Providers error", e?.message || "Failed to load ride providers.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  const driverStats = useMemo(() => {
    const map: Record<string, { trips: number; revenue: number }> = {};

    requests.forEach((request) => {
      const providerId = String(request.accepted_provider_id || request.provider_id || "");
      if (!providerId) return;

      if (!map[providerId]) {
        map[providerId] = { trips: 0, revenue: 0 };
      }

      if (isCompleted(request.status)) {
        map[providerId].trips += 1;
        map[providerId].revenue += Number(request.estimated_fare || request.fare || 0);
      }
    });

    return map;
  }, [requests]);

  const summary = useMemo(() => {
    return {
      total: providers.length,
      active: providers.filter((p) => isActive(p.status)).length,
      pending: providers.filter((p) => isPending(p.verification_status || p.status)).length,
      suspended: providers.filter((p) => isSuspended(p.status)).length,
    };
  }, [providers]);

  const sortedProviders = useMemo(() => {
    return [...providers].sort((a, b) => {
      const aPending = isPending(a.verification_status || a.status) ? 1 : 0;
      const bPending = isPending(b.verification_status || b.status) ? 1 : 0;
      return bPending - aPending;
    });
  }, [providers]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadProviders();
  }, [loadProviders]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={BLUE} />
          <Text style={styles.loadingText}>Loading providers...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color={TEXT} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Ride Providers</Text>
          <Text style={styles.subtitle}>Drivers, activity, verification and status</Text>
        </View>

        <Pressable style={styles.iconBtn} onPress={loadProviders}>
          <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.grid}>
          <SummaryCard icon="account-tie-outline" label="Drivers" value={summary.total} />
          <SummaryCard icon="car-connected" label="Active" value={summary.active} />
          <SummaryCard icon="clock-check-outline" label="Pending" value={summary.pending} />
          <SummaryCard icon="account-cancel-outline" label="Suspended" value={summary.suspended} />
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <MaterialCommunityIcons name="steering" size={17} color={BLUE} />
            <Text style={styles.sectionTitle}>Driver List</Text>
          </View>

          {sortedProviders.length === 0 ? (
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons name="account-off-outline" size={24} color={BLUE} />
              <Text style={styles.emptyTitle}>No providers yet</Text>
              <Text style={styles.emptyText}>Drivers will appear here after registration.</Text>
            </View>
          ) : (
            sortedProviders.map((provider) => {
              const stats = driverStats[provider.id] || { trips: 0, revenue: 0 };
              return <ProviderCard key={provider.id} provider={provider} trips={stats.trips} />;
            })
          )}
        </View>

        <View style={{ height: 28 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function ProviderCard({ provider, trips }: { provider: ProviderRow; trips: number }) {
  const photo = getPhoto(provider);
  const verification = provider.verification_status || provider.status || "pending";
  const pending = isPending(verification);
  const suspended = isSuspended(provider.status);

  return (
    <View style={styles.providerCard}>
      {photo ? (
        <Image source={{ uri: photo }} style={styles.avatarImage} />
      ) : (
        <View style={styles.avatarIcon}>
          <MaterialCommunityIcons name="account-tie-outline" size={20} color={BLUE} />
        </View>
      )}

      <View style={styles.providerMiddle}>
        <Text style={styles.providerName} numberOfLines={1}>
          {getProviderName(provider)}
        </Text>

        <Text style={styles.providerSub} numberOfLines={1}>
          {provider.phone || provider.email || "No contact saved"}
        </Text>

        <View style={styles.miniLine}>
          <MaterialCommunityIcons name="calendar-clock" size={11} color={MUTED} />
          <Text style={styles.miniText}>Joined {formatDate(provider.created_at)}</Text>
        </View>
      </View>

      <View style={styles.rightBox}>
        <View style={suspended ? styles.badgeDanger : pending ? styles.badgeWarn : styles.badgeOk}>
          <Text style={suspended ? styles.badgeDangerText : pending ? styles.badgeWarnText : styles.badgeOkText}>
            {suspended ? "Suspended" : pending ? "Pending" : "Active"}
          </Text>
        </View>

        <Text style={styles.tripText}>{trips} trips</Text>
      </View>
    </View>
  );
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.summaryCard}>
      <View style={styles.summaryIcon}>
        <MaterialCommunityIcons name={icon} size={17} color={BLUE} />
      </View>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: "700",
    color: MUTED,
  },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },
  title: {
    fontSize: 15,
    fontWeight: "900",
    color: TEXT,
  },
  subtitle: {
    marginTop: 1,
    fontSize: 10,
    fontWeight: "700",
    color: MUTED,
  },
  content: {
    padding: 12,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  summaryCard: {
    width: "48%",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  summaryIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
    marginBottom: 8,
  },
  summaryValue: {
    fontSize: 15,
    fontWeight: "900",
    color: TEXT,
  },
  summaryLabel: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: "700",
    color: MUTED,
  },
  section: {
    marginTop: 12,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
  },
  emptyBox: {
    alignItems: "center",
    paddingVertical: 24,
  },
  emptyTitle: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
  },
  emptyText: {
    marginTop: 4,
    fontSize: 10,
    color: MUTED,
    fontWeight: "700",
    textAlign: "center",
  },
  providerCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#eef4ff",
  },
  avatarImage: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#eff6ff",
  },
  avatarIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: BORDER,
  },
  providerMiddle: {
    flex: 1,
  },
  providerName: {
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
  },
  providerSub: {
    marginTop: 2,
    fontSize: 9.5,
    fontWeight: "700",
    color: MUTED,
  },
  miniLine: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  miniText: {
    fontSize: 8.5,
    fontWeight: "700",
    color: MUTED,
  },
  rightBox: {
    alignItems: "flex-end",
    gap: 5,
  },
  badgeOk: {
    backgroundColor: "#eff6ff",
    borderColor: "#bfdbfe",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeOkText: {
    fontSize: 8.5,
    fontWeight: "900",
    color: BLUE,
  },
  badgeWarn: {
    backgroundColor: "#fff7ed",
    borderColor: "#fed7aa",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeWarnText: {
    fontSize: 8.5,
    fontWeight: "900",
    color: "#c2410c",
  },
  badgeDanger: {
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeDangerText: {
    fontSize: 8.5,
    fontWeight: "900",
    color: "#b91c1c",
  },
  tripText: {
    fontSize: 9,
    fontWeight: "800",
    color: MUTED,
  },
});