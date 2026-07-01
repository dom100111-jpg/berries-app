// app/company-stack/berries-admin/global-reports.tsx
// BERRIES ADMIN - GLOBAL REPORTS
// Owner-only global reports center for all Berries services.
// Reports include services, countries, admin applications, lifetime commissions,
// revenue activity, and operational alerts.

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

type CountryRow = {
  id: string;
  country_name?: string | null;
  country_code?: string | null;
  currency_code?: string | null;
  currency_symbol?: string | null;
};

type ServiceTransactionRow = {
  id: string;
  service_type?: string | null;
  amount?: number | null;
  transaction_type?: string | null;
  reference_id?: string | null;
  country_code?: string | null;
  currency_code?: string | null;
  created_at?: string | null;
};

type AdminApplicationRow = {
  id: string;
  provider_id?: string | null;
  city?: string | null;
  country_code?: string | null;
  status?: string | null;
  created_at?: string | null;
};

type AdminRankRow = {
  id: string;
  admin_user_id?: string | null;
  city?: string | null;
  country_code?: string | null;
  total_cars?: number | null;
  star_level?: number | null;
  eligible_for_lifetime_commission?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type LifetimeCommissionRow = {
  id: string;
  admin_id?: string | null;
  admin_user_id?: string | null;
  country?: string | null;
  country_code?: string | null;
  city?: string | null;
  status?: string | null;
  active?: boolean | null;
  commission_percent?: number | null;
  created_at?: string | null;
};

function n(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function status(value?: string | null) {
  return String(value || "unknown").toLowerCase();
}

function key(value?: string | null) {
  return String(value || "").trim().toUpperCase();
}

function cleanTitle(value?: string | null) {
  return String(value || "unknown")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function dateMs(value?: string | null) {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
}

function todayStartMs() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function monthStartMs() {
  const date = new Date();
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function money(value: any, currencyCode = "GLOBAL", symbol = "") {
  const amount = Math.round(n(value)).toLocaleString();
  if (symbol) return `${symbol} ${amount}`;
  return `${currencyCode} ${amount}`;
}

export default function GlobalReportsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [transactions, setTransactions] = useState<ServiceTransactionRow[]>([]);
  const [applications, setApplications] = useState<AdminApplicationRow[]>([]);
  const [adminRanks, setAdminRanks] = useState<AdminRankRow[]>([]);
  const [commissions, setCommissions] = useState<LifetimeCommissionRow[]>([]);
  const [activeTab, setActiveTab] = useState<"summary" | "services" | "countries" | "admins">(
    "summary"
  );

  const loadData = useCallback(async () => {
    try {
      const [countryResult, txResult, appResult, rankResult, commissionResult] =
        await Promise.all([
          supabase
            .from("berries_countries")
            .select("*")
            .order("country_name", { ascending: true }),

          supabase
            .from("berries_service_wallet_transactions")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(1000),

          supabase
            .from("berries_admin_applications")
            .select("id,provider_id,city,country_code,status,created_at")
            .order("created_at", { ascending: false })
            .limit(500),

          supabase
            .from("berries_admin_ranks")
            .select("*")
            .order("updated_at", { ascending: false })
            .limit(500),

          supabase
            .from("berries_lifetime_commissions")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(500),
        ]);

      if (countryResult.error) throw countryResult.error;
      if (txResult.error) throw txResult.error;
      if (appResult.error) throw appResult.error;
      if (rankResult.error) throw rankResult.error;
      if (commissionResult.error) throw commissionResult.error;

      setCountries((countryResult.data || []) as CountryRow[]);
      setTransactions((txResult.data || []) as ServiceTransactionRow[]);
      setApplications((appResult.data || []) as AdminApplicationRow[]);
      setAdminRanks((rankResult.data || []) as AdminRankRow[]);
      setCommissions((commissionResult.data || []) as LifetimeCommissionRow[]);
    } catch (error: any) {
      Alert.alert("Global Reports", error?.message || "Could not load global reports.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const reportsChannel = supabase
      .channel("berries-global-reports-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_service_wallet_transactions" },
        () => loadData()
      )
      .subscribe();

    const applicationsChannel = supabase
      .channel("berries-global-report-applications-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_admin_applications" },
        () => loadData()
      )
      .subscribe();

    const ranksChannel = supabase
      .channel("berries-global-report-ranks-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_admin_ranks" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(reportsChannel);
      supabase.removeChannel(applicationsChannel);
      supabase.removeChannel(ranksChannel);
    };
  }, [loadData]);

  const totals = useMemo(() => {
    const today = todayStartMs();
    const month = monthStartMs();

    const totalRevenue = transactions.reduce((sum, item) => sum + n(item.amount), 0);
    const todayRevenue = transactions
      .filter((item) => dateMs(item.created_at) >= today)
      .reduce((sum, item) => sum + n(item.amount), 0);
    const monthRevenue = transactions
      .filter((item) => dateMs(item.created_at) >= month)
      .reduce((sum, item) => sum + n(item.amount), 0);

    const pendingApplications = applications.filter((item) => status(item.status) === "pending").length;
    const approvedApplications = applications.filter((item) => status(item.status) === "approved").length;

    const pendingCommissions = commissions.filter((item) => status(item.status) === "pending").length;
    const activeCommissions = commissions.filter(
      (item) => status(item.status) === "approved" || item.active === true
    ).length;

    const fiveStarAdmins = adminRanks.filter((item) => Number(item.star_level || 0) >= 5).length;
    const totalCars = adminRanks.reduce((sum, item) => sum + n(item.total_cars), 0);

    return {
      totalRevenue,
      todayRevenue,
      monthRevenue,
      pendingApplications,
      approvedApplications,
      pendingCommissions,
      activeCommissions,
      fiveStarAdmins,
      totalCars,
      countries: countries.length,
      admins: adminRanks.length,
      services: new Set(transactions.map((item) => String(item.service_type || "unknown"))).size,
      transactions: transactions.length,
    };
  }, [adminRanks, applications, commissions, countries.length, transactions]);

  const serviceRows = useMemo(() => {
    const map = new Map<string, { service: string; amount: number; count: number }>();

    transactions.forEach((item) => {
      const service = String(item.service_type || "unknown").toLowerCase();
      const current = map.get(service) || { service, amount: 0, count: 0 };
      current.amount += n(item.amount);
      current.count += 1;
      map.set(service, current);
    });

    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }, [transactions]);

  const countryRows = useMemo(() => {
    return countries.map((country) => {
      const code = key(country.country_code);

      const countryApplications = applications.filter((item) => key(item.country_code) === code);
      const countryAdmins = adminRanks.filter((item) => key(item.country_code) === code);
      const countryCommissions = commissions.filter(
        (item) => key(item.country_code || item.country) === code
      );

      return {
        country,
        applications: countryApplications.length,
        pendingApplications: countryApplications.filter((item) => status(item.status) === "pending").length,
        admins: countryAdmins.length,
        totalCars: countryAdmins.reduce((sum, item) => sum + n(item.total_cars), 0),
        activeCommissions: countryCommissions.filter(
          (item) => status(item.status) === "approved" || item.active === true
        ).length,
      };
    });
  }, [adminRanks, applications, commissions, countries]);

  const adminRows = useMemo(
    () =>
      adminRanks
        .map((admin) => ({
          ...admin,
          starLevel: Number(admin.star_level || 0),
          cars: Number(admin.total_cars || 0),
        }))
        .sort((a, b) => b.starLevel - a.starLevel || b.cars - a.cars),
    [adminRanks]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading global reports...</Text>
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
          <Text style={styles.title}>Global Reports</Text>
          <Text style={styles.subtitle}>Worldwide Berries owner reports</Text>
        </View>

        <Pressable
          style={styles.refreshBtn}
          onPress={() => {
            setRefreshing(true);
            loadData();
          }}
        >
          <Icon name="refresh" size={18} color="#ffffff" />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View>
            <Text style={styles.heroLabel}>Global Platform Report</Text>
            <Text style={styles.heroAmount}>{money(totals.totalRevenue)}</Text>
          </View>

          <View style={styles.heroBadge}>
            <Icon name="file-chart-outline" size={15} color="#ffffff" />
            <Text style={styles.heroBadgeText}>REPORTS</Text>
          </View>
        </View>

        <View style={styles.grid}>
          <StatCard icon="cash-multiple" label="Today Revenue" value={money(totals.todayRevenue)} color={GREEN} />
          <StatCard icon="calendar-month" label="Month Revenue" value={money(totals.monthRevenue)} color={BLUE} />
          <StatCard icon="account-star" label="Pending Admins" value={`${totals.pendingApplications}`} color={AMBER} />
          <StatCard icon="medal-outline" label="Commission Requests" value={`${totals.pendingCommissions}`} color={RED} />
        </View>

        <View style={styles.tabs}>
          <Tab title="Summary" active={activeTab === "summary"} onPress={() => setActiveTab("summary")} />
          <Tab title="Services" active={activeTab === "services"} onPress={() => setActiveTab("services")} />
          <Tab title="Countries" active={activeTab === "countries"} onPress={() => setActiveTab("countries")} />
          <Tab title="Admins" active={activeTab === "admins"} onPress={() => setActiveTab("admins")} />
        </View>

        {activeTab === "summary" ? (
          <View style={styles.section}>
            <SectionTitle icon="view-dashboard-outline" title="Global Summary" />
            <SummaryRow label="Configured countries" value={`${totals.countries}`} />
            <SummaryRow label="Active service types" value={`${totals.services}`} />
            <SummaryRow label="Total transactions" value={`${totals.transactions}`} />
            <SummaryRow label="City admins approved" value={`${totals.approvedApplications}`} />
            <SummaryRow label="Active lifetime commissions" value={`${totals.activeCommissions}`} />
            <SummaryRow label="Five-star admins" value={`${totals.fiveStarAdmins}`} />
            <SummaryRow label="Cars under admins" value={`${totals.totalCars.toLocaleString()}`} />
          </View>
        ) : null}

        {activeTab === "services" ? (
          <View style={styles.section}>
            <SectionTitle icon="apps" title="Service Reports" />
            {serviceRows.length === 0 ? (
              <Empty text="No service reports yet." />
            ) : (
              serviceRows.map((item) => (
                <View key={item.service} style={styles.listItem}>
                  <View style={styles.iconBlue}>
                    <Icon name="briefcase-outline" size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{cleanTitle(item.service)}</Text>
                    <Text style={styles.listSub}>{item.count} transaction(s)</Text>
                  </View>
                  <Text style={styles.amountText}>{money(item.amount)}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "countries" ? (
          <View style={styles.section}>
            <SectionTitle icon="earth" title="Country Reports" />
            {countryRows.length === 0 ? (
              <Empty text="No country reports yet." />
            ) : (
              countryRows.map((item) => (
                <View key={item.country.id} style={styles.listItem}>
                  <View style={styles.iconGreen}>
                    <Icon name="flag-outline" size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{item.country.country_name || item.country.country_code}</Text>
                    <Text style={styles.listSub}>
                      {item.country.country_code} • {item.country.currency_code} • {item.admins} admin(s)
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={styles.amountText}>{item.totalCars.toLocaleString()}</Text>
                    <Text style={styles.miniText}>cars</Text>
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "admins" ? (
          <View style={styles.section}>
            <SectionTitle icon="account-tie" title="Admin Reports" />
            {adminRows.length === 0 ? (
              <Empty text="No admin reports yet." />
            ) : (
              adminRows.map((item) => (
                <View key={item.id} style={styles.listItem}>
                  <View style={styles.iconAmber}>
                    <Icon name="account-star" size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{item.city || "City Admin"}</Text>
                    <Text style={styles.listSub}>
                      {item.country_code || "Country"} • {item.cars.toLocaleString()} cars
                    </Text>
                  </View>
                  <Text style={styles.stars}>
                    {"★".repeat(Math.max(0, Math.min(5, item.starLevel)))}
                    {"☆".repeat(5 - Math.max(0, Math.min(5, item.starLevel)))}
                  </Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        <View style={styles.actions}>
          <Pressable
            style={styles.actionBtn}
            onPress={() => router.push("/company-stack/berries-admin/global-revenue" as any)}
          >
            <Icon name="chart-line" size={16} color="#ffffff" />
            <Text style={styles.actionText}>Revenue</Text>
          </Pressable>

          <Pressable
            style={[styles.actionBtn, { backgroundColor: DARK }]}
            onPress={() => router.push("/company-stack/berries-admin/audit-logs" as any)}
          >
            <Icon name="clipboard-text-clock-outline" size={16} color="#ffffff" />
            <Text style={styles.actionText}>Audit Logs</Text>
          </Pressable>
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
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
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

function SectionTitle({ icon, title }: { icon: string; title: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Icon name={icon} size={18} color={BLUE} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View style={styles.emptyBox}>
      <Icon name="inbox-outline" size={25} color={MUTED} />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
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
  loadingText: { marginTop: 8, color: MUTED, fontSize: 11, fontWeight: "800" },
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
    backgroundColor: DARK,
    borderRadius: 24,
    padding: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  heroLabel: { color: "#cbd5e1", fontSize: 10, fontWeight: "900" },
  heroAmount: { color: "#ffffff", fontSize: 28, fontWeight: "900", marginTop: 4 },
  heroBadge: {
    backgroundColor: GREEN,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 6,
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
  },
  heroBadgeText: { color: "#ffffff", fontSize: 8, fontWeight: "900" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 11 },
  statCard: {
    width: "48.8%",
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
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
  statLabel: { color: MUTED, fontSize: 9, fontWeight: "900" },
  statValue: { color: DARK, fontSize: 12, fontWeight: "900", marginTop: 4 },
  tabs: {
    backgroundColor: "#e2e8f0",
    borderRadius: 999,
    padding: 3,
    flexDirection: "row",
    marginTop: 12,
  },
  tab: { flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: DARK },
  tabText: { color: MUTED, fontSize: 8, fontWeight: "900" },
  tabTextActive: { color: "#ffffff" },
  section: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 20,
    padding: 12,
    marginTop: 12,
  },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  sectionTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  summaryRow: {
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  summaryLabel: { color: MUTED, fontSize: 10, fontWeight: "800", flex: 1 },
  summaryValue: { color: DARK, fontSize: 10, fontWeight: "900", textAlign: "right" },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 10,
  },
  iconBlue: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  iconGreen: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
  iconAmber: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: AMBER,
    alignItems: "center",
    justifyContent: "center",
  },
  listTitle: { color: DARK, fontSize: 11, fontWeight: "900" },
  listSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  amountText: { color: DARK, fontSize: 11, fontWeight: "900" },
  miniText: { color: MUTED, fontSize: 8, fontWeight: "900", marginTop: 1 },
  stars: { color: AMBER, fontSize: 12, fontWeight: "900" },
  emptyBox: { alignItems: "center", paddingVertical: 28 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8, textAlign: "center" },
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
});
