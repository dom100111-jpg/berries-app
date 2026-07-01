// app/company-stack/berries-services/ride/admin/customers.tsx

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

type RideRequest = {
  id: string;
  status: string | null;
  customer_id?: string | null;
  user_id?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  estimated_fare?: number | null;
  fare?: number | null;
  currency?: string | null;
  created_at?: string | null;
};

type CustomerReport = {
  customerId: string;
  totalRequests: number;
  cancelledRequests: number;
  activeRequests: number;
  completedRequests: number;
  problemScore: number;
  lastRequestAt: string | null;
};

const BLUE = "#0f67ff";
const BG = "#f7fbff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

function isCancelled(status?: string | null) {
  return ["cancelled", "canceled", "rejected"].includes(String(status || "").toLowerCase());
}

function isCompleted(status?: string | null) {
  return ["completed", "done", "finished"].includes(String(status || "").toLowerCase());
}

function isActive(status?: string | null) {
  return ["accepted", "assigned", "arrived", "picked_up", "in_progress", "to_dropoff"].includes(
    String(status || "").toLowerCase()
  );
}

function shortId(id: string) {
  return id.length > 10 ? `${id.slice(0, 8)}...` : id;
}

function formatDate(date?: string | null) {
  if (!date) return "No date";
  return new Date(date).toLocaleDateString();
}

export default function RideAdminCustomers() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requests, setRequests] = useState<RideRequest[]>([]);

  const loadCustomers = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("transport_requests")
        .select(
          "id,status,customer_id,user_id,pickup_address,dropoff_address,estimated_fare,fare,currency,created_at"
        )
        .order("created_at", { ascending: false })
        .limit(1000);

      if (error) throw error;

      setRequests((data || []) as RideRequest[]);
    } catch (e: any) {
      Alert.alert("Customers error", e?.message || "Failed to load ride customers.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const reports = useMemo(() => {
    const map: Record<string, CustomerReport> = {};

    requests.forEach((request) => {
      const customerId = String(request.customer_id || request.user_id || "");
      if (!customerId) return;

      if (!map[customerId]) {
        map[customerId] = {
          customerId,
          totalRequests: 0,
          cancelledRequests: 0,
          activeRequests: 0,
          completedRequests: 0,
          problemScore: 0,
          lastRequestAt: request.created_at || null,
        };
      }

      map[customerId].totalRequests += 1;

      if (isCancelled(request.status)) {
        map[customerId].cancelledRequests += 1;
        map[customerId].problemScore += 2;
      }

      if (isActive(request.status)) {
        map[customerId].activeRequests += 1;
      }

      if (isCompleted(request.status)) {
        map[customerId].completedRequests += 1;
      }

      const oldTime = map[customerId].lastRequestAt
        ? new Date(map[customerId].lastRequestAt).getTime()
        : 0;
      const newTime = request.created_at ? new Date(request.created_at).getTime() : 0;

      if (newTime > oldTime) {
        map[customerId].lastRequestAt = request.created_at || null;
      }
    });

    return Object.values(map)
      .filter((customer) => {
        return (
          customer.cancelledRequests > 0 ||
          customer.activeRequests > 0 ||
          customer.totalRequests >= 3 ||
          customer.problemScore > 0
        );
      })
      .sort((a, b) => b.problemScore + b.totalRequests - (a.problemScore + a.totalRequests));
  }, [requests]);

  const summary = useMemo(() => {
    return {
      monitoredCustomers: reports.length,
      cancelledCustomers: reports.filter((c) => c.cancelledRequests > 0).length,
      activeCustomers: reports.filter((c) => c.activeRequests > 0).length,
      heavyUsers: reports.filter((c) => c.totalRequests >= 3).length,
    };
  }, [reports]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadCustomers();
  }, [loadCustomers]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={BLUE} />
          <Text style={styles.loadingText}>Loading ride customers...</Text>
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
          <Text style={styles.title}>Ride Customers</Text>
          <Text style={styles.subtitle}>Only active, cancelled or problem ride customers</Text>
        </View>

        <Pressable style={styles.iconBtn} onPress={loadCustomers}>
          <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.grid}>
          <SummaryCard icon="account-search-outline" label="Monitored" value={summary.monitoredCustomers} />
          <SummaryCard icon="close-circle-outline" label="Cancelled" value={summary.cancelledCustomers} />
          <SummaryCard icon="car-clock" label="Active Now" value={summary.activeCustomers} />
          <SummaryCard icon="account-star-outline" label="Heavy Users" value={summary.heavyUsers} />
        </View>

        <View style={styles.noticeCard}>
          <MaterialCommunityIcons name="information-outline" size={17} color={BLUE} />
          <Text style={styles.noticeText}>
            This page does not show all Berries users. It only shows ride customers with activity
            that admins may need to review.
          </Text>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <MaterialCommunityIcons name="account-group-outline" size={17} color={BLUE} />
            <Text style={styles.sectionTitle}>Customers To Review</Text>
          </View>

          {reports.length === 0 ? (
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons name="check-circle-outline" size={24} color={BLUE} />
              <Text style={styles.emptyTitle}>No customers need review</Text>
              <Text style={styles.emptyText}>Cancelled, active and high activity customers will appear here.</Text>
            </View>
          ) : (
            reports.map((customer) => (
              <View key={customer.customerId} style={styles.customerCard}>
                <View style={styles.customerTop}>
                  <View style={styles.avatar}>
                    <MaterialCommunityIcons name="account-outline" size={18} color={BLUE} />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.customerName}>Customer {shortId(customer.customerId)}</Text>
                    <Text style={styles.customerSub}>Last request: {formatDate(customer.lastRequestAt)}</Text>
                  </View>

                  {customer.problemScore > 0 ? (
                    <View style={styles.warningBadge}>
                      <Text style={styles.warningText}>Review</Text>
                    </View>
                  ) : (
                    <View style={styles.normalBadge}>
                      <Text style={styles.normalText}>Active</Text>
                    </View>
                  )}
                </View>

                <View style={styles.statsRow}>
                  <SmallStat label="Requests" value={customer.totalRequests} />
                  <SmallStat label="Done" value={customer.completedRequests} />
                  <SmallStat label="Cancelled" value={customer.cancelledRequests} />
                  <SmallStat label="Active" value={customer.activeRequests} />
                </View>
              </View>
            ))
          )}
        </View>

        <View style={{ height: 28 }} />
      </ScrollView>
    </SafeAreaView>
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

function SmallStat({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.smallStat}>
      <Text style={styles.smallValue}>{value}</Text>
      <Text style={styles.smallLabel}>{label}</Text>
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
  noticeCard: {
    marginTop: 12,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: "row",
    gap: 9,
  },
  noticeText: {
    flex: 1,
    fontSize: 10,
    lineHeight: 15,
    color: MUTED,
    fontWeight: "700",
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
    marginBottom: 10,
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
  customerCard: {
    marginTop: 9,
    borderRadius: 15,
    padding: 11,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#e5efff",
  },
  customerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },
  customerName: {
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
  },
  customerSub: {
    marginTop: 2,
    fontSize: 9,
    fontWeight: "700",
    color: MUTED,
  },
  warningBadge: {
    backgroundColor: "#fff7ed",
    borderColor: "#fed7aa",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  warningText: {
    fontSize: 9,
    fontWeight: "900",
    color: "#c2410c",
  },
  normalBadge: {
    backgroundColor: "#eff6ff",
    borderColor: "#bfdbfe",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  normalText: {
    fontSize: 9,
    fontWeight: "900",
    color: BLUE,
  },
  statsRow: {
    flexDirection: "row",
    gap: 6,
    marginTop: 10,
  },
  smallStat: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e5efff",
  },
  smallValue: {
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
  },
  smallLabel: {
    marginTop: 2,
    fontSize: 8,
    fontWeight: "700",
    color: MUTED,
  },
});