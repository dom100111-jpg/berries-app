// app/company-stack/berries-admin/system-health.tsx
// BERRIES ADMIN - SYSTEM HEALTH
// Owner-only system health monitor.
// Tracks database tables, live activity, requests, wallets, debt blocks,
// realtime freshness, countries, admins, commissions and platform settings.

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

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

import { supabase } from "../../../src/lib/supabase";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

type HealthResult = {
  key: string;
  title: string;
  table: string;
  status: "healthy" | "warning" | "danger";
  count: number;
  message: string;
  lastUpdated?: string | null;
};

function statusColor(status: HealthResult["status"]) {
  if (status === "healthy") return GREEN;
  if (status === "warning") return AMBER;
  return RED;
}

function statusIcon(status: HealthResult["status"]) {
  if (status === "healthy") return "check-circle";
  if (status === "warning") return "alert-circle";
  return "close-circle";
}

function timeAgo(value?: string | null) {
  if (!value) return "No recent update";
  const t = new Date(value).getTime();
  if (!Number.isFinite(t)) return "No recent update";

  const diff = Math.max(0, Date.now() - t);
  const sec = Math.round(diff / 1000);

  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.round(hr / 24)}d ago`;
}

function isFresh(value?: string | null, minutes = 5) {
  if (!value) return false;
  const t = new Date(value).getTime();
  if (!Number.isFinite(t)) return false;
  return Date.now() - t <= minutes * 60 * 1000;
}

async function countTable(table: string, select = "id") {
  const { count, error } = await supabase
    .from(table)
    .select(select, { count: "exact", head: true });

  if (error) throw error;
  return count || 0;
}

async function getRecent(table: string, orderColumn = "created_at") {
  const { data, error } = await supabase
    .from(table)
    .select("*")
    .order(orderColumn, { ascending: false })
    .limit(1);

  if (error) throw error;
  return data?.[0] || null;
}

export default function SystemHealthScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [checks, setChecks] = useState<HealthResult[]>([]);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "tables" | "realtime" | "finance">(
    "overview"
  );

  const loadHealth = useCallback(async () => {
    const next: HealthResult[] = [];

    async function pushCheck(
      key: string,
      title: string,
      table: string,
      options?: {
        recentColumn?: string;
        warningWhenZero?: boolean;
        freshMinutes?: number;
        customMessage?: (count: number, recent: any) => string;
      }
    ) {
      try {
        const count = await countTable(table);
        let recent: any = null;

        try {
          recent = await getRecent(table, options?.recentColumn || "created_at");
        } catch {}

        const last =
          recent?.updated_at ||
          recent?.created_at ||
          recent?.last_seen_at ||
          null;

        let status: HealthResult["status"] = "healthy";

        if (options?.warningWhenZero && count === 0) {
          status = "warning";
        }

        if (options?.freshMinutes && count > 0 && !isFresh(last, options.freshMinutes)) {
          status = "warning";
        }

        next.push({
          key,
          title,
          table,
          status,
          count,
          lastUpdated: last,
          message:
            options?.customMessage?.(count, recent) ||
            (count > 0
              ? `${count.toLocaleString()} record(s), latest ${timeAgo(last)}`
              : "No records yet"),
        });
      } catch (error: any) {
        next.push({
          key,
          title,
          table,
          status: "danger",
          count: 0,
          message: error?.message || "Table check failed",
        });
      }
    }

    try {
      await Promise.all([
        pushCheck("countries", "Countries / Currency Detector", "berries_countries", {
          warningWhenZero: true,
        }),

        pushCheck("owner_wallet", "Owner Wallet", "berries_owner_wallet", {
          warningWhenZero: true,
          recentColumn: "updated_at",
        }),

        pushCheck("service_transactions", "Service Wallet Transactions", "berries_service_wallet_transactions", {
          warningWhenZero: true,
        }),

        pushCheck("admin_applications", "City Admin Applications", "berries_admin_applications", {
          warningWhenZero: false,
        }),

        pushCheck("admin_ranks", "Admin Ranks", "berries_admin_ranks", {
          warningWhenZero: false,
          recentColumn: "updated_at",
        }),

        pushCheck("driver_ranks", "Driver Ranks", "berries_driver_ranks", {
          warningWhenZero: false,
          recentColumn: "updated_at",
        }),

        pushCheck("lifetime_commissions", "Lifetime Commissions", "berries_lifetime_commissions", {
          warningWhenZero: false,
        }),

        pushCheck("admin_commissions", "Admin Commissions", "berries_admin_commissions", {
          warningWhenZero: false,
        }),

        pushCheck("audit_logs", "Audit Logs", "berries_audit_logs", {
          warningWhenZero: true,
        }),

        pushCheck("owner_users", "Owner Users", "berries_owner_users", {
          warningWhenZero: true,
          recentColumn: "updated_at",
        }),

        pushCheck("platform_settings", "Platform Settings", "berries_platform_settings", {
          warningWhenZero: true,
        }),

        pushCheck("global_live_monitor", "Global Live Monitor", "berries_global_live_monitor", {
          warningWhenZero: false,
          recentColumn: "updated_at",
          freshMinutes: 5,
        }),

        pushCheck("ride_requests", "Ride Requests", "berries_ride_requests", {
          warningWhenZero: false,
          recentColumn: "updated_at",
        }),

        pushCheck("live_locations", "Live Locations", "transport_live_locations", {
          warningWhenZero: false,
          recentColumn: "updated_at",
          freshMinutes: 5,
        }),

        pushCheck("driver_wallets", "Driver Wallets", "transport_driver_wallets", {
          warningWhenZero: false,
          recentColumn: "updated_at",
        }),

        pushCheck("payout_requests", "Payout Requests", "transport_payout_requests", {
          warningWhenZero: false,
        }),
      ]);

      setChecks(next);
      setLastChecked(new Date());
    } catch (error: any) {
      Alert.alert("System Health", error?.message || "Could not load system health.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
    const interval = setInterval(loadHealth, 30000);
    return () => clearInterval(interval);
  }, [loadHealth]);

  const stats = useMemo(() => {
    return {
      total: checks.length,
      healthy: checks.filter((item) => item.status === "healthy").length,
      warning: checks.filter((item) => item.status === "warning").length,
      danger: checks.filter((item) => item.status === "danger").length,
    };
  }, [checks]);

  const filtered = useMemo(() => {
    if (activeTab === "overview") return checks;
    if (activeTab === "realtime") {
      return checks.filter((item) =>
        ["global_live_monitor", "live_locations", "ride_requests"].includes(item.key)
      );
    }
    if (activeTab === "finance") {
      return checks.filter((item) =>
        [
          "owner_wallet",
          "service_transactions",
          "driver_wallets",
          "payout_requests",
          "admin_commissions",
          "lifetime_commissions",
        ].includes(item.key)
      );
    }
    return checks.filter(
      (item) =>
        !["global_live_monitor", "live_locations", "ride_requests"].includes(item.key)
    );
  }, [activeTab, checks]);

  const systemStatus =
    stats.danger > 0 ? "danger" : stats.warning > 0 ? "warning" : "healthy";

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Checking system health...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>System Health</Text>
          <Text style={styles.subtitle}>Realtime platform diagnostics</Text>
        </View>

        <Pressable
          style={styles.refreshBtn}
          onPress={() => {
            setRefreshing(true);
            loadHealth();
          }}
        >
          <Icon name="refresh" size={18} color="#ffffff" />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadHealth} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.hero, { borderColor: statusColor(systemStatus) }]}>
          <View style={[styles.heroIcon, { backgroundColor: statusColor(systemStatus) }]}>
            <Icon name={statusIcon(systemStatus)} size={28} color="#ffffff" />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>
              {systemStatus === "healthy"
                ? "System Healthy"
                : systemStatus === "warning"
                  ? "System Needs Attention"
                  : "System Errors Found"}
            </Text>
            <Text style={styles.heroText}>
              Last checked {lastChecked ? lastChecked.toLocaleTimeString() : "now"}. Auto-refreshes every 30 seconds.
            </Text>
          </View>
        </View>

        <View style={styles.grid}>
          <StatCard icon="server" label="Checks" value={`${stats.total}`} color={DARK} />
          <StatCard icon="check-circle" label="Healthy" value={`${stats.healthy}`} color={GREEN} />
          <StatCard icon="alert-circle" label="Warnings" value={`${stats.warning}`} color={AMBER} />
          <StatCard icon="close-circle" label="Errors" value={`${stats.danger}`} color={RED} />
        </View>

        <View style={styles.tabs}>
          <Tab title="All" active={activeTab === "overview"} onPress={() => setActiveTab("overview")} />
          <Tab title="Tables" active={activeTab === "tables"} onPress={() => setActiveTab("tables")} />
          <Tab title="Live" active={activeTab === "realtime"} onPress={() => setActiveTab("realtime")} />
          <Tab title="Finance" active={activeTab === "finance"} onPress={() => setActiveTab("finance")} />
        </View>

        <View style={styles.section}>
          <View style={styles.sectionTitleRow}>
            <Icon name="heart-pulse" size={18} color={BLUE} />
            <Text style={styles.sectionTitle}>Health Checks</Text>
          </View>

          {filtered.map((item) => (
            <View key={item.key} style={styles.checkRow}>
              <View style={[styles.statusIcon, { backgroundColor: statusColor(item.status) }]}>
                <Icon name={statusIcon(item.status)} size={16} color="#ffffff" />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.checkTitle}>{item.title}</Text>
                <Text style={styles.checkSub}>{item.table}</Text>
                <Text style={styles.checkMessage}>{item.message}</Text>
              </View>

              <View style={styles.countBox}>
                <Text style={styles.countValue}>{item.count.toLocaleString()}</Text>
                <Text style={styles.countLabel}>rows</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          <Pressable
            style={styles.actionBtn}
            onPress={() => router.push("/company-stack/berries-admin/global-live-monitor" as any)}
          >
            <Icon name="radar" size={16} color="#ffffff" />
            <Text style={styles.actionText}>Live Monitor</Text>
          </Pressable>

          <Pressable
            style={[styles.actionBtn, { backgroundColor: DARK }]}
            onPress={() => router.push("/company-stack/berries-admin/audit-logs" as any)}
          >
            <Icon name="clipboard-text-clock-outline" size={16} color="#ffffff" />
            <Text style={styles.actionText}>Audit Logs</Text>
          </Pressable>
        </View>

        <View style={styles.noteBox}>
          <Icon name="information-outline" size={18} color={BLUE} />
          <Text style={styles.noteText}>
            If a table shows danger, it usually means the table does not exist yet or RLS blocks the owner from reading it.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: string;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: color }]}>
        <Icon name={icon} size={17} color="#ffffff" />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Tab({
  title,
  active,
  onPress,
}: {
  title: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.tab, active && styles.tabActive]} onPress={onPress}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{title}</Text>
    </Pressable>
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
  loadingText: { color: MUTED, marginTop: 8, fontSize: 11, fontWeight: "800" },
  header: {
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  content: { padding: 12, paddingBottom: 36 },
  hero: {
    backgroundColor: CARD,
    borderWidth: 2,
    borderRadius: 24,
    padding: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: { color: DARK, fontSize: 17, fontWeight: "900" },
  heroText: { color: MUTED, fontSize: 10, fontWeight: "800", lineHeight: 15, marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 11 },
  statCard: {
    width: "48.8%",
    backgroundColor: CARD,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 11,
  },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  statValue: { color: DARK, fontSize: 17, fontWeight: "900" },
  statLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginTop: 2 },
  tabs: {
    backgroundColor: "#e2e8f0",
    borderRadius: 999,
    padding: 3,
    flexDirection: "row",
    marginTop: 12,
  },
  tab: { flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: DARK },
  tabText: { color: MUTED, fontSize: 10, fontWeight: "900" },
  tabTextActive: { color: "#ffffff" },
  section: {
    backgroundColor: CARD,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginTop: 12,
  },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  sectionTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 11,
  },
  statusIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  checkTitle: { color: DARK, fontSize: 11, fontWeight: "900" },
  checkSub: { color: MUTED, fontSize: 8, fontWeight: "900", marginTop: 1 },
  checkMessage: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 3 },
  countBox: {
    minWidth: 54,
    alignItems: "flex-end",
  },
  countValue: { color: DARK, fontSize: 12, fontWeight: "900" },
  countLabel: { color: MUTED, fontSize: 8, fontWeight: "900", marginTop: 1 },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  actionBtn: {
    flex: 1,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  actionText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  noteBox: {
    marginTop: 12,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    borderRadius: 18,
    padding: 11,
    flexDirection: "row",
    gap: 8,
  },
  noteText: { flex: 1, color: "#1e3a8a", fontSize: 10, fontWeight: "800", lineHeight: 15 },
});
