// app/company-stack/berries-services/ride/admin/reports.tsx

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
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

import { supabase } from "../../../../../src/lib/supabase";

type RequestRow = {
  id: string;
  status: string | null;
  provider_id?: string | null;
  accepted_provider_id?: string | null;
  customer_id?: string | null;
  user_id?: string | null;
  estimated_fare?: number | null;
  fare?: number | null;
  currency?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProviderRow = {
  id: string;
  full_name?: string | null;
  name?: string | null;
  phone?: string | null;
  status?: string | null;
  verification_status?: string | null;
  created_at?: string | null;
};

type TopDriver = {
  id: string;
  name: string;
  trips: number;
  revenue: number;
};

const BLUE = "#0f67ff";
const BG = "#f4f8ff";
const TEXT = "#0f172a";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

function money(value: number, currency = "TWD") {
  return `${currency} ${Math.round(value).toLocaleString()}`;
}

function isCompleted(status?: string | null) {
  return ["completed", "done", "finished"].includes(String(status || "").toLowerCase());
}

function isCancelled(status?: string | null) {
  return ["cancelled", "canceled", "rejected"].includes(String(status || "").toLowerCase());
}

function isActiveTrip(status?: string | null) {
  return ["accepted", "assigned", "arrived", "picked_up", "in_progress", "to_dropoff"].includes(
    String(status || "").toLowerCase()
  );
}

function getFare(row: RequestRow) {
  return Number(row.estimated_fare || row.fare || 0);
}

function sameDay(date?: string | null) {
  if (!date) return false;
  const d = new Date(date);
  const n = new Date();
  return d.toDateString() === n.toDateString();
}

function withinDays(date: string | null | undefined, days: number) {
  if (!date) return false;
  const now = Date.now();
  const time = new Date(date).getTime();
  return now - time <= days * 24 * 60 * 60 * 1000;
}

export default function BerriesRideAdminReports() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [currency, setCurrency] = useState("TWD");

  const loadReports = useCallback(async () => {
    try {
      const [{ data: reqData, error: reqError }, { data: proData, error: proError }] =
        await Promise.all([
          supabase
            .from("transport_requests")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(1000),
          supabase
            .from("transport_provider_profiles")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(1000),
        ]);

      if (reqError) throw reqError;
      if (proError) throw proError;

      const cleanRequests = (reqData || []) as RequestRow[];
      setRequests(cleanRequests);
      setProviders((proData || []) as ProviderRow[]);

      const firstCurrency = cleanRequests.find((r) => r.currency)?.currency;
      if (firstCurrency) setCurrency(firstCurrency);
    } catch (e: any) {
      Alert.alert("Reports error", e?.message || "Failed to load admin reports.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const report = useMemo(() => {
    const completed = requests.filter((r) => isCompleted(r.status));
    const cancelled = requests.filter((r) => isCancelled(r.status));
    const activeTrips = requests.filter((r) => isActiveTrip(r.status));

    const customers = new Set(
      requests
        .map((r) => r.customer_id || r.user_id)
        .filter(Boolean)
        .map(String)
    );

    const activeDrivers = new Set(
      activeTrips
        .map((r) => r.accepted_provider_id || r.provider_id)
        .filter(Boolean)
        .map(String)
    );

    const totalRevenue = completed.reduce((sum, r) => sum + getFare(r), 0);

    const daily = completed.filter((r) => sameDay(r.created_at));
    const weekly = completed.filter((r) => withinDays(r.created_at, 7));
    const monthly = completed.filter((r) => withinDays(r.created_at, 30));

    const driverEarnings = totalRevenue * 0.8;
    const adminEarnings = totalRevenue * 0.1;
    const berriesEarnings = totalRevenue * 0.1;

    const driverMap: Record<string, TopDriver> = {};
    completed.forEach((r) => {
      const id = String(r.accepted_provider_id || r.provider_id || "");
      if (!id) return;
      if (!driverMap[id]) {
        const profile = providers.find((p) => String(p.id) === id);
        driverMap[id] = {
          id,
          name: profile?.full_name || profile?.name || "Driver",
          trips: 0,
          revenue: 0,
        };
      }
      driverMap[id].trips += 1;
      driverMap[id].revenue += getFare(r);
    });

    const topDrivers = Object.values(driverMap)
      .sort((a, b) => b.trips - a.trips)
      .slice(0, 5);

    const suspendedDrivers = providers.filter((p) =>
      ["suspended", "blocked", "disabled"].includes(String(p.status || "").toLowerCase())
    );

    const pendingVerification = providers.filter((p) =>
      ["pending", "pending_verification", "review"].includes(
        String(p.verification_status || p.status || "").toLowerCase()
      )
    );

    const customerMap: Record<string, number> = {};
    requests.forEach((r) => {
      const id = String(r.customer_id || r.user_id || "");
      if (!id) return;
      customerMap[id] = (customerMap[id] || 0) + 1;
    });

    const mostActiveCustomers = Object.entries(customerMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      totalRequests: requests.length,
      completedTrips: completed.length,
      cancelledTrips: cancelled.length,
      activeDrivers: activeDrivers.size,
      activeCustomers: customers.size,
      totalRevenue,
      daily,
      weekly,
      monthly,
      driverEarnings,
      adminEarnings,
      berriesEarnings,
      topDrivers,
      suspendedDrivers,
      pendingVerification,
      mostActiveCustomers,
      cancelledRequests: cancelled.slice(0, 5),
    };
  }, [requests, providers]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadReports();
  }, [loadReports]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={BLUE} />
          <Text style={styles.loadingText}>Loading reports...</Text>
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
          <Text style={styles.title}>Ride Reports</Text>
          <Text style={styles.subtitle}>Admin analytics and summaries</Text>
        </View>

        <Pressable style={styles.iconBtn} onPress={loadReports}>
          <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.grid}>
          <SummaryCard icon="clipboard-text-outline" label="Total Requests" value={report.totalRequests} />
          <SummaryCard icon="check-circle-outline" label="Completed Trips" value={report.completedTrips} />
          <SummaryCard icon="close-circle-outline" label="Cancelled Trips" value={report.cancelledTrips} />
          <SummaryCard icon="car-connected" label="Active Drivers" value={report.activeDrivers} />
          <SummaryCard icon="account-group-outline" label="Active Customers" value={report.activeCustomers} />
          <SummaryCard
            icon="cash-multiple"
            label="Total Revenue"
            value={money(report.totalRevenue, currency)}
          />
        </View>

        <Section title="Trip Reports" icon="map-marker-path">
          <MiniRow label="Daily completed trips" value={report.daily.length} />
          <MiniRow label="Weekly completed trips" value={report.weekly.length} />
          <MiniRow label="Monthly completed trips" value={report.monthly.length} />
        </Section>

        <Section title="Revenue Reports" icon="chart-line">
          <MiniRow label="Driver earnings" value={money(report.driverEarnings, currency)} />
          <MiniRow label="Admin earnings" value={money(report.adminEarnings, currency)} />
          <MiniRow label="Berries earnings" value={money(report.berriesEarnings, currency)} />
        </Section>

        <Section title="Driver Reports" icon="account-tie-hat-outline">
          <MiniRow label="Top drivers" value={report.topDrivers.length} />
          <MiniRow label="Suspended drivers" value={report.suspendedDrivers.length} />
          <MiniRow label="Pending verification" value={report.pendingVerification.length} />

          {report.topDrivers.map((d) => (
            <ListCard
              key={d.id}
              icon="steering"
              title={d.name}
              sub={`${d.trips} completed trips`}
              right={money(d.revenue, currency)}
            />
          ))}
        </Section>

        <Section title="Customer Reports" icon="account-multiple-outline">
          <MiniRow label="Most active customers" value={report.mostActiveCustomers.length} />
          <MiniRow label="Cancelled requests" value={report.cancelledRequests.length} />

          {report.mostActiveCustomers.map(([id, count]) => (
            <ListCard
              key={id}
              icon="account-outline"
              title={`Customer ${id.slice(0, 8)}`}
              sub="Total ride requests"
              right={count}
            />
          ))}
        </Section>

        <View style={styles.footerSpace} />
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

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionIcon}>
          <MaterialCommunityIcons name={icon} size={16} color={BLUE} />
        </View>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function MiniRow({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.miniRow}>
      <Text style={styles.miniLabel}>{label}</Text>
      <Text style={styles.miniValue}>{value}</Text>
    </View>
  );
}

function ListCard({
  icon,
  title,
  sub,
  right,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  sub: string;
  right: string | number;
}) {
  return (
    <View style={styles.listCard}>
      <View style={styles.listIcon}>
        <MaterialCommunityIcons name={icon} size={15} color={BLUE} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.listTitle}>{title}</Text>
        <Text style={styles.listSub}>{sub}</Text>
      </View>
      <Text style={styles.listRight}>{right}</Text>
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
    marginBottom: 10,
    gap: 8,
  },
  sectionIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
  },
  miniRow: {
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: "#eef4ff",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  miniLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: MUTED,
  },
  miniValue: {
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
  },
  listCard: {
    marginTop: 8,
    padding: 10,
    borderRadius: 14,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#e5efff",
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  listIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  listTitle: {
    fontSize: 11,
    fontWeight: "900",
    color: TEXT,
  },
  listSub: {
    marginTop: 1,
    fontSize: 9,
    fontWeight: "700",
    color: MUTED,
  },
  listRight: {
    fontSize: 11,
    fontWeight: "900",
    color: BLUE,
  },
  footerSpace: {
    height: 30,
  },
});