// app/company-stack/berries-admin/global-revenue.tsx
// BERRIES ADMIN - GLOBAL REVENUE
// Owner-only global revenue dashboard.
// Multi-currency: reads currency from berries_countries by country_code.
// No currency is hardcoded to only TW / SZ / ZA / US.
// Add any country to berries_countries and the screen will display it automatically.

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

type OwnerWalletRow = {
  id: string;
  total_balance?: number | null;
  today_revenue?: number | null;
  month_revenue?: number | null;
  lifetime_revenue?: number | null;
  currency?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function n(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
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
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function monthStartMs() {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function currencyForCountry(countries: CountryRow[], countryCode?: string | null) {
  const country = countries.find((c) => key(c.country_code) === key(countryCode));

  return {
    countryName: country?.country_name || countryCode || "Unknown Country",
    countryCode: country?.country_code || countryCode || "UNKNOWN",
    currencyCode: country?.currency_code || "UNKNOWN",
    currencySymbol: country?.currency_symbol || "",
  };
}

function money(value: any, currencyCode?: string | null, currencySymbol?: string | null) {
  const amount = Math.round(n(value)).toLocaleString();
  if (currencySymbol) return `${currencySymbol} ${amount}`;
  return `${currencyCode || "UNKNOWN"} ${amount}`;
}

export default function GlobalRevenueScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [transactions, setTransactions] = useState<ServiceTransactionRow[]>([]);
  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [wallets, setWallets] = useState<OwnerWalletRow[]>([]);
  const [activeTab, setActiveTab] = useState<"overview" | "countries" | "services" | "currencies">(
    "overview"
  );

  const loadData = useCallback(async () => {
    try {
      const [txResult, countriesResult, walletResult] = await Promise.all([
        supabase
          .from("berries_service_wallet_transactions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(1000),

        supabase
          .from("berries_countries")
          .select("*")
          .order("country_name", { ascending: true }),

        supabase
          .from("berries_owner_wallet")
          .select("*")
          .order("updated_at", { ascending: false }),
      ]);

      if (txResult.error) throw txResult.error;
      if (countriesResult.error) throw countriesResult.error;
      if (walletResult.error) throw walletResult.error;

      setTransactions((txResult.data || []) as ServiceTransactionRow[]);
      setCountries((countriesResult.data || []) as CountryRow[]);
      setWallets((walletResult.data || []) as OwnerWalletRow[]);
    } catch (error: any) {
      Alert.alert("Global Revenue", error?.message || "Could not load global revenue.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const txChannel = supabase
      .channel("berries-global-revenue-transactions")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_service_wallet_transactions" },
        () => loadData()
      )
      .subscribe();

    const countriesChannel = supabase
      .channel("berries-global-revenue-countries")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_countries" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(txChannel);
      supabase.removeChannel(countriesChannel);
    };
  }, [loadData]);

  const summary = useMemo(() => {
    const todayStart = todayStartMs();
    const monthStart = monthStartMs();

    const total = transactions.reduce((sum, item) => sum + n(item.amount), 0);
    const today = transactions
      .filter((item) => dateMs(item.created_at) >= todayStart)
      .reduce((sum, item) => sum + n(item.amount), 0);
    const month = transactions
      .filter((item) => dateMs(item.created_at) >= monthStart)
      .reduce((sum, item) => sum + n(item.amount), 0);

    const globalWalletBalance = wallets.reduce((sum, item) => sum + n(item.total_balance), 0);

    return {
      total,
      today,
      month,
      globalWalletBalance,
      transactionCount: transactions.length,
      countryCount: countries.length,
    };
  }, [countries.length, transactions, wallets]);

  const countryRows = useMemo(() => {
    const map = new Map<
      string,
      {
        countryCode: string;
        countryName: string;
        currencyCode: string;
        currencySymbol: string;
        amount: number;
        count: number;
      }
    >();

    transactions.forEach((item) => {
      const countryCode = key(item.country_code || "GLOBAL");
      const currency = currencyForCountry(countries, countryCode);

      const current =
        map.get(countryCode) || {
          countryCode,
          countryName: currency.countryName,
          currencyCode: item.currency_code || currency.currencyCode,
          currencySymbol: currency.currencySymbol,
          amount: 0,
          count: 0,
        };

      current.amount += n(item.amount);
      current.count += 1;

      map.set(countryCode, current);
    });

    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }, [countries, transactions]);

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

  const currencyRows = useMemo(() => {
    const map = new Map<string, { currencyCode: string; currencySymbol: string; amount: number; count: number }>();

    transactions.forEach((item) => {
      const countryCurrency = currencyForCountry(countries, item.country_code);
      const currencyCode = key(item.currency_code || countryCurrency.currencyCode || "UNKNOWN");
      const currencySymbol = countryCurrency.currencySymbol;

      const current = map.get(currencyCode) || {
        currencyCode,
        currencySymbol,
        amount: 0,
        count: 0,
      };

      current.amount += n(item.amount);
      current.count += 1;
      map.set(currencyCode, current);
    });

    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }, [countries, transactions]);

  const displayCurrency = countries[0] || null;

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading global revenue...</Text>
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
          <Text style={styles.title}>Global Revenue</Text>
          <Text style={styles.subtitle}>Multi-country, multi-currency Berries revenue</Text>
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
            <Text style={styles.heroLabel}>Global Revenue Total</Text>
            <Text style={styles.heroAmount}>
              {money(summary.total, "GLOBAL", "")}
            </Text>
          </View>

          <View style={styles.heroBadge}>
            <Icon name="earth" size={15} color="#ffffff" />
            <Text style={styles.heroBadgeText}>GLOBAL</Text>
          </View>
        </View>

        <View style={styles.notice}>
          <Icon name="information-outline" size={18} color={BLUE} />
          <Text style={styles.noticeText}>
            This screen is built for unlimited currencies. Add countries and currencies in berries_countries. Revenue transactions should include country_code and optional currency_code.
          </Text>
        </View>

        <View style={styles.grid}>
          <StatCard icon="calendar-today" label="Today" value={money(summary.today, "GLOBAL", "")} color={GREEN} />
          <StatCard icon="calendar-month" label="This Month" value={money(summary.month, "GLOBAL", "")} color={BLUE} />
          <StatCard icon="receipt" label="Transactions" value={`${summary.transactionCount}`} color={AMBER} />
          <StatCard icon="flag-outline" label="Countries" value={`${summary.countryCount}`} color={DARK} />
        </View>

        <View style={styles.tabs}>
          <Tab title="Overview" active={activeTab === "overview"} onPress={() => setActiveTab("overview")} />
          <Tab title="Countries" active={activeTab === "countries"} onPress={() => setActiveTab("countries")} />
          <Tab title="Services" active={activeTab === "services"} onPress={() => setActiveTab("services")} />
          <Tab title="Currencies" active={activeTab === "currencies"} onPress={() => setActiveTab("currencies")} />
        </View>

        {activeTab === "overview" ? (
          <View style={styles.section}>
            <SectionTitle icon="view-dashboard-outline" title="Revenue Overview" />
            <SummaryRow label="Total revenue records" value={`${summary.transactionCount}`} />
            <SummaryRow label="Countries configured" value={`${summary.countryCount}`} />
            <SummaryRow label="Services with revenue" value={`${serviceRows.length}`} />
            <SummaryRow label="Currencies detected" value={`${currencyRows.length}`} />
            <SummaryRow label="Owner wallet balance" value={money(summary.globalWalletBalance, "GLOBAL", "")} />
          </View>
        ) : null}

        {activeTab === "countries" ? (
          <View style={styles.section}>
            <SectionTitle icon="flag-outline" title="Revenue By Country" />
            {countryRows.length === 0 ? (
              <Empty text="No country revenue yet. Add country_code to service wallet transactions." />
            ) : (
              countryRows.map((item) => (
                <View key={item.countryCode} style={styles.listItem}>
                  <View style={styles.iconBlue}>
                    <Icon name="flag" size={17} color="#ffffff" />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{item.countryName}</Text>
                    <Text style={styles.listSub}>
                      {item.countryCode} • {item.currencyCode} • {item.count} transaction(s)
                    </Text>
                  </View>

                  <Text style={styles.amountText}>
                    {money(item.amount, item.currencyCode, item.currencySymbol)}
                  </Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "services" ? (
          <View style={styles.section}>
            <SectionTitle icon="apps" title="Revenue By Service" />
            {serviceRows.length === 0 ? (
              <Empty text="No service revenue yet." />
            ) : (
              serviceRows.map((item) => (
                <View key={item.service} style={styles.listItem}>
                  <View style={styles.iconGreen}>
                    <Icon name="briefcase-outline" size={17} color="#ffffff" />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{cleanTitle(item.service)}</Text>
                    <Text style={styles.listSub}>{item.count} transaction(s)</Text>
                  </View>

                  <Text style={styles.amountText}>{money(item.amount, "GLOBAL", "")}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "currencies" ? (
          <View style={styles.section}>
            <SectionTitle icon="cash-multiple" title="Revenue By Currency" />
            {currencyRows.length === 0 ? (
              <Empty text="No currency revenue yet." />
            ) : (
              currencyRows.map((item) => (
                <View key={item.currencyCode} style={styles.listItem}>
                  <View style={styles.iconAmber}>
                    <Icon name="cash" size={17} color="#ffffff" />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{item.currencyCode}</Text>
                    <Text style={styles.listSub}>{item.count} transaction(s)</Text>
                  </View>

                  <Text style={styles.amountText}>
                    {money(item.amount, item.currencyCode, item.currencySymbol)}
                  </Text>
                </View>
              ))
            )}
          </View>
        ) : null}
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
    alignItems: "flex-start",
    justifyContent: "space-between",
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
  notice: {
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    borderRadius: 18,
    padding: 11,
    flexDirection: "row",
    gap: 8,
    marginTop: 11,
  },
  noticeText: { flex: 1, color: "#1e3a8a", fontSize: 10, fontWeight: "800", lineHeight: 15 },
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
  emptyBox: { alignItems: "center", paddingVertical: 28 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8, textAlign: "center" },
});
