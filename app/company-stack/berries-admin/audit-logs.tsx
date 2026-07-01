// app/company-stack/berries-admin/audit-logs.tsx
// BERRIES ADMIN - AUDIT LOGS
// Owner-only audit trail.
// Tracks approvals, rejections, wallet actions, debt blocks,
// admin promotions, lifetime commissions and system actions.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const Icon = MaterialCommunityIcons as any;

type AuditLog = {
  id: string;
  action_type?: string | null;
  actor_id?: string | null;
  actor_role?: string | null;
  target_id?: string | null;
  target_type?: string | null;
  notes?: string | null;
  created_at?: string | null;
};

export default function AuditLogsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [logs, setLogs] = useState<AuditLog[]>([]);

  const loadLogs = useCallback(async () => {
    try {
      const { data } = await supabase
        .from("berries_audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1000);

      setLogs(data || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();

    const channel = supabase
      .channel("berries-audit-live")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "berries_audit_logs",
        },
        () => loadLogs()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadLogs]);

  const stats = useMemo(() => {
    return {
      total: logs.length,
      approvals: logs.filter(
        (x) => String(x.action_type).includes("approve")
      ).length,

      rejections: logs.filter(
        (x) => String(x.action_type).includes("reject")
      ).length,

      wallets: logs.filter(
        (x) => String(x.action_type).includes("wallet")
      ).length,
    };
  }, [logs]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Icon name="chevron-left" size={24} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Audit Logs</Text>
          <Text style={styles.subtitle}>
            Owner activity monitoring
          </Text>
        </View>

        <Pressable
          onPress={() => {
            setRefreshing(true);
            loadLogs();
          }}
        >
          <Icon name="refresh" size={22} />
        </Pressable>
      </View>

      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={loadLogs}
          />
        }
      >
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>
            Audit Center
          </Text>

          <Text style={styles.heroText}>
            Every approval, rejection, payout,
            debt action and promotion is recorded.
          </Text>
        </View>

        <View style={styles.statsRow}>
          <StatCard
            icon="clipboard-text-outline"
            label="Logs"
            value={String(stats.total)}
          />

          <StatCard
            icon="check-circle-outline"
            label="Approvals"
            value={String(stats.approvals)}
          />
        </View>

        <View style={styles.statsRow}>
          <StatCard
            icon="close-circle-outline"
            label="Rejections"
            value={String(stats.rejections)}
          />

          <StatCard
            icon="wallet-outline"
            label="Wallet"
            value={String(stats.wallets)}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            Recent Activity
          </Text>

          {logs.length === 0 ? (
            <View style={styles.empty}>
              <Icon
                name="clipboard-text-outline"
                size={30}
                color="#64748b"
              />
              <Text style={styles.emptyText}>
                No audit logs found.
              </Text>
            </View>
          ) : (
            logs.map((log) => (
              <View
                key={log.id}
                style={styles.logRow}
              >
                <View style={styles.iconWrap}>
                  <Icon
                    name="history"
                    size={16}
                    color="#fff"
                  />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.action}>
                    {log.action_type || "Unknown Action"}
                  </Text>

                  <Text style={styles.meta}>
                    {log.actor_role || "system"}
                    {" • "}
                    {log.target_type || "target"}
                  </Text>

                  {!!log.notes && (
                    <Text style={styles.notes}>
                      {log.notes}
                    </Text>
                  )}
                </View>

                <Text style={styles.date}>
                  {log.created_at
                    ? new Date(
                        log.created_at
                      ).toLocaleDateString()
                    : "-"}
                </Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: string;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.statCard}>
      <Icon
        name={icon}
        size={20}
        color="#0f67ff"
      />
      <Text style={styles.statValue}>
        {value}
      </Text>
      <Text style={styles.statLabel}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },

  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 12,
  },

  title: {
    fontSize: 18,
    fontWeight: "900",
  },

  subtitle: {
    fontSize: 11,
    color: "#64748b",
  },

  hero: {
    backgroundColor: "#111827",
    margin: 12,
    borderRadius: 18,
    padding: 16,
  },

  heroTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "900",
  },

  heroText: {
    color: "#cbd5e1",
    marginTop: 6,
    fontSize: 11,
  },

  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginHorizontal: 12,
    marginBottom: 10,
  },

  statCard: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 12,
    alignItems: "center",
  },

  statValue: {
    fontSize: 18,
    fontWeight: "900",
    marginTop: 6,
  },

  statLabel: {
    fontSize: 10,
    color: "#64748b",
  },

  card: {
    backgroundColor: "#fff",
    margin: 12,
    borderRadius: 18,
    padding: 12,
  },

  sectionTitle: {
    fontWeight: "900",
    marginBottom: 12,
  },

  empty: {
    alignItems: "center",
    paddingVertical: 40,
  },

  emptyText: {
    marginTop: 8,
    color: "#64748b",
  },

  logRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderColor: "#f1f5f9",
  },

  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#0f67ff",
    justifyContent: "center",
    alignItems: "center",
  },

  action: {
    fontWeight: "900",
    fontSize: 12,
  },

  meta: {
    fontSize: 10,
    color: "#64748b",
    marginTop: 2,
  },

  notes: {
    fontSize: 10,
    marginTop: 4,
  },

  date: {
    fontSize: 9,
    color: "#64748b",
  },
});
