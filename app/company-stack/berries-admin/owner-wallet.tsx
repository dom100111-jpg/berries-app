// app/company-stack/berries-admin/owner-wallet.tsx
// BERRIES GLOBAL OWNER WALLET
// Owner-only master wallet for the whole Berries platform.
// Reads new automatic owner wallet tables, wallet ledger, city admin applications,
// lifetime commissions, admin commissions, and country currency settings.
// This is NOT Ride Admin and NOT Driver Wallet.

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
import { safeInsertAuditLog } from "../../../src/lib/auditLogger";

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

type OwnerWalletBalanceRow = {
  id: string;
  wallet_type?: string | null;
  currency?: string | null;
  balance?: number | null;
  total_in?: number | null;
  total_out?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type OwnerWalletLedgerRow = {
  id: string;
  wallet_type?: string | null;
  source_type?: string | null;
  source_id?: string | null;
  provider_id?: string | null;
  user_id?: string | null;
  service_type?: string | null;
  country_code?: string | null;
  city?: string | null;
  currency?: string | null;
  amount?: number | null;
  direction?: string | null;
  status?: string | null;
  payment_method?: string | null;
  payment_reference?: string | null;
  notes?: string | null;
  created_at?: string | null;
};

type CityAdminApplicationRow = {
  id: string;
  provider_id?: string | null;
  city?: string | null;
  country_code?: string | null;
  status?: string | null;
  created_at?: string | null;
};

type LifetimeCommissionRow = {
  id: string;
  admin_id?: string | null;
  country?: string | null;
  city?: string | null;
  stars?: number | null;
  commission_percent?: number | null;
  status?: string | null;
  active?: boolean | null;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at?: string | null;
};

type AdminCommissionRow = {
  id: string;
  admin_id?: string | null;
  service_type?: string | null;
  amount?: number | null;
  currency?: string | null;
  status?: string | null;
  created_at?: string | null;
};

function n(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function status(value?: string | null) {
  return String(value || "unknown").toLowerCase();
}

function dateMs(value?: string | null) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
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

function cleanTitle(value?: string | null) {
  return String(value || "unknown")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

function money(value: any, currencyCode?: string | null, symbol?: string | null) {
  const amount = Math.round(n(value)).toLocaleString();
  if (symbol) return `${symbol} ${amount}`;
  return `${currencyCode || "USD"} ${amount}`;
}

function countryCurrency(countries: CountryRow[], countryCode?: string | null) {
  const found = countries.find(
    (item) => String(item.country_code || "").toUpperCase() === String(countryCode || "").toUpperCase()
  );

  return {
    code: found?.currency_code || "USD",
    symbol: found?.currency_symbol || "$",
    countryName: found?.country_name || countryCode || "Global",
  };
}


async function writeOwnerWalletAudit(action: string, details?: Record<string, any>) {
  try {
    const { data: authData } = await supabase.auth.getUser();
    const user = authData.user;

    await safeInsertAuditLog({
      actor_id: user?.id || null,
      action,
      area: "owner_wallet",
      target_table: "berries_owner_wallet_ledger",
      details: details || {},
      created_at: new Date().toISOString(),
    });
  } catch {
    // Audit logging must never break the owner wallet screen.
  }
}

export default function BerriesGlobalOwnerWallet() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [wallets, setWallets] = useState<OwnerWalletBalanceRow[]>([]);
  const [transactions, setTransactions] = useState<OwnerWalletLedgerRow[]>([]);
  const [adminApplications, setAdminApplications] = useState<CityAdminApplicationRow[]>([]);
  const [lifetimeCommissions, setLifetimeCommissions] = useState<LifetimeCommissionRow[]>([]);
  const [adminCommissions, setAdminCommissions] = useState<AdminCommissionRow[]>([]);
  const [activeTab, setActiveTab] = useState<"overview" | "services" | "countries" | "commissions">(
    "overview"
  );

  const loadData = useCallback(async () => {
    try {
      const [
        countriesResult,
        walletResult,
        transactionResult,
        applicationResult,
        lifetimeResult,
        adminCommissionResult,
      ] = await Promise.all([
        supabase
          .from("berries_countries")
          .select("*")
          .order("country_name", { ascending: true }),

        supabase
          .from("berries_owner_wallet_balances")
          .select("*")
          .order("updated_at", { ascending: false }),

        supabase
          .from("berries_owner_wallet_ledger")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(600),

        supabase
          .from("berries_admin_applications")
          .select("id,provider_id,city,country_code,status,created_at")
          .order("created_at", { ascending: false })
          .limit(300),

        supabase
          .from("berries_lifetime_commissions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(300),

        supabase
          .from("berries_admin_commissions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(300),
      ]);

      if (countriesResult.error) throw countriesResult.error;
      if (walletResult.error) throw walletResult.error;
      if (transactionResult.error) throw transactionResult.error;
      if (applicationResult.error) throw applicationResult.error;
      if (lifetimeResult.error) throw lifetimeResult.error;
      if (adminCommissionResult.error) throw adminCommissionResult.error;

      setCountries((countriesResult.data || []) as CountryRow[]);
      setWallets((walletResult.data || []) as OwnerWalletBalanceRow[]);
      setTransactions((transactionResult.data || []) as OwnerWalletLedgerRow[]);
      setAdminApplications((applicationResult.data || []) as CityAdminApplicationRow[]);
      setLifetimeCommissions((lifetimeResult.data || []) as LifetimeCommissionRow[]);
      setAdminCommissions((adminCommissionResult.data || []) as AdminCommissionRow[]);

      writeOwnerWalletAudit("owner_wallet_viewed", {
        balances: (walletResult.data || []).length,
        ledger_rows: (transactionResult.data || []).length,
      });
    } catch (error: any) {
      Alert.alert("Owner Wallet", error?.message || "Could not load Berries owner wallet.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const walletChannel = supabase.channel("berries-global-owner-wallet-balances");
    walletChannel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "berries_owner_wallet_balances" },
      () => loadData()
    );
    walletChannel.subscribe();

    const ledgerChannel = supabase.channel("berries-global-owner-wallet-ledger");
    ledgerChannel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "berries_owner_wallet_ledger" },
      () => loadData()
    );
    ledgerChannel.subscribe();

    const commissionChannel = supabase.channel("berries-global-owner-commissions");
    commissionChannel.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "berries_lifetime_commissions" },
      () => loadData()
    );
    commissionChannel.subscribe();

    return () => {
      supabase.removeChannel(walletChannel);
      supabase.removeChannel(ledgerChannel);
      supabase.removeChannel(commissionChannel);
    };
  }, [loadData]);

  const globalCurrency = wallets[0]?.currency || transactions[0]?.currency || "USD";
  const globalSymbol =
    countries.find((c) => c.currency_code === globalCurrency)?.currency_symbol ||
    (globalCurrency === "USD" ? "$" : "");

  const totals = useMemo(() => {
    const walletTotal = wallets.reduce((sum, item) => sum + n(item.balance), 0);
    const walletLifetime = wallets.reduce((sum, item) => sum + n(item.total_in), 0);

    const incomingTransactions = transactions.filter(
      (item) => String(item.direction || "in").toLowerCase() === "in" && status(item.status) !== "cancelled"
    );

    const serviceRevenue = incomingTransactions.reduce((sum, item) => sum + n(item.amount), 0);
    const today = incomingTransactions
      .filter((item) => dateMs(item.created_at) >= todayStartMs())
      .reduce((sum, item) => sum + n(item.amount), 0);
    const month = incomingTransactions
      .filter((item) => dateMs(item.created_at) >= monthStartMs())
      .reduce((sum, item) => sum + n(item.amount), 0);

    const pendingCityAdmins = adminApplications.filter((item) => status(item.status) === "pending").length;
    const approvedCityAdmins = adminApplications.filter((item) => status(item.status) === "approved").length;

    const pendingLifetime = lifetimeCommissions.filter((item) => status(item.status) === "pending").length;
    const activeLifetime = lifetimeCommissions.filter(
      (item) => status(item.status) === "approved" || item.active === true
    ).length;

    const pendingAdminCommissions = adminCommissions
      .filter((item) => status(item.status) === "pending")
      .reduce((sum, item) => sum + n(item.amount), 0);

    const paidAdminCommissions = adminCommissions
      .filter((item) => status(item.status) === "paid" || status(item.status) === "approved")
      .reduce((sum, item) => sum + n(item.amount), 0);

    const providerDebtPayments = incomingTransactions
      .filter((item) => String(item.source_type || "") === "provider_debt_payment")
      .reduce((sum, item) => sum + n(item.amount), 0);

    return {
      walletTotal,
      walletLifetime,
      serviceRevenue,
      today,
      month,
      providerDebtPayments,
      pendingCityAdmins,
      approvedCityAdmins,
      pendingLifetime,
      activeLifetime,
      pendingAdminCommissions,
      paidAdminCommissions,
    };
  }, [adminApplications, adminCommissions, lifetimeCommissions, transactions, wallets]);

  const serviceRows = useMemo(() => {
    const map = new Map<string, number>();

    transactions
      .filter((item) => String(item.direction || "in").toLowerCase() === "in" && status(item.status) !== "cancelled")
      .forEach((item) => {
        const service = String(item.service_type || item.source_type || "platform").toLowerCase();
        map.set(service, (map.get(service) || 0) + n(item.amount));
      });

    return Array.from(map.entries())
      .map(([service, amount]) => ({ service, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [transactions]);

  const countryRows = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();

    adminApplications.forEach((item) => {
      const code = String(item.country_code || "GLOBAL").toUpperCase();
      const current = map.get(code) || { amount: 0, count: 0 };
      current.count += 1;
      map.set(code, current);
    });

    lifetimeCommissions.forEach((item) => {
      const code = String(item.country || "GLOBAL").toUpperCase();
      const current = map.get(code) || { amount: 0, count: 0 };
      current.count += 1;
      map.set(code, current);
    });

    return Array.from(map.entries()).map(([countryCode, data]) => {
      const currency = countryCurrency(countries, countryCode);
      return {
        countryCode,
        countryName: currency.countryName,
        count: data.count,
      };
    });
  }, [adminApplications, countries, lifetimeCommissions]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Opening Berries owner wallet...</Text>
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
          <Text style={styles.title}>Owner Wallet</Text>
          <Text style={styles.subtitle}>Global Berries master wallet</Text>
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
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View>
              <Text style={styles.heroLabel}>Global Master Balance</Text>
              <Text style={styles.heroAmount}>
                {money(totals.walletTotal || totals.serviceRevenue, globalCurrency, globalSymbol)}
              </Text>
            </View>

            <View style={styles.ownerPill}>
              <Icon name="shield-crown" size={15} color="#ffffff" />
              <Text style={styles.ownerPillText}>OWNER</Text>
            </View>
          </View>

          <View style={styles.heroDivider} />

          <View style={styles.heroGrid}>
            <View>
              <Text style={styles.heroSmallLabel}>Today</Text>
              <Text style={styles.heroSmallValue}>{money(totals.today, globalCurrency, globalSymbol)}</Text>
            </View>

            <View>
              <Text style={styles.heroSmallLabel}>This Month</Text>
              <Text style={styles.heroSmallValue}>{money(totals.month, globalCurrency, globalSymbol)}</Text>
            </View>

            <View>
              <Text style={styles.heroSmallLabel}>Lifetime</Text>
              <Text style={styles.heroSmallValue}>
                {money(totals.walletLifetime || totals.serviceRevenue, globalCurrency, globalSymbol)}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.infoBox}>
          <Icon name="earth" size={18} color={BLUE} />
          <Text style={styles.infoText}>
            Owner wallet reads berries_owner_wallet_balances and berries_owner_wallet_ledger. Currency still comes from the ledger/country settings.
          </Text>
        </View>

        <View style={styles.grid}>
          <StatCard
            icon="cash-plus"
            label="Platform Revenue"
            value={money(totals.serviceRevenue, globalCurrency, globalSymbol)}
            color={GREEN}
          />
          <StatCard
            icon="account-star"
            label="Pending City Admins"
            value={`${totals.pendingCityAdmins}`}
            color={AMBER}
          />
          <StatCard
            icon="medal-outline"
            label="Lifetime Requests"
            value={`${totals.pendingLifetime}`}
            color={AMBER}
          />
          <StatCard
            icon="account-cash"
            label="Pending Commissions"
            value={money(totals.pendingAdminCommissions, globalCurrency, globalSymbol)}
            color={BLUE}
          />
        </View>

        <View style={styles.tabs}>
          <TabButton title="Overview" active={activeTab === "overview"} onPress={() => setActiveTab("overview")} />
          <TabButton title="Services" active={activeTab === "services"} onPress={() => setActiveTab("services")} />
          <TabButton title="Countries" active={activeTab === "countries"} onPress={() => setActiveTab("countries")} />
          <TabButton title="Commissions" active={activeTab === "commissions"} onPress={() => setActiveTab("commissions")} />
        </View>

        {activeTab === "overview" ? (
          <View style={styles.section}>
            <SectionTitle icon="view-dashboard-outline" title="Owner Summary" />
            <SummaryRow label="Total platform revenue" value={money(totals.serviceRevenue, globalCurrency, globalSymbol)} />
            <SummaryRow label="Provider debt payments received" value={money(totals.providerDebtPayments, globalCurrency, globalSymbol)} />
            <SummaryRow label="Approved city admins" value={`${totals.approvedCityAdmins}`} />
            <SummaryRow label="Pending city admin applications" value={`${totals.pendingCityAdmins}`} danger={totals.pendingCityAdmins > 0} />
            <SummaryRow label="Active lifetime commissions" value={`${totals.activeLifetime}`} />
            <SummaryRow label="Pending lifetime commission requests" value={`${totals.pendingLifetime}`} danger={totals.pendingLifetime > 0} />
            <SummaryRow label="Paid admin commissions" value={money(totals.paidAdminCommissions, globalCurrency, globalSymbol)} />

            <View style={styles.recentLedgerBox}>
              <Text style={styles.recentLedgerTitle}>Latest owner wallet entries</Text>
              {transactions.slice(0, 6).map((item) => (
                <View key={item.id} style={styles.ledgerRow}>
                  <View style={[styles.ledgerDot, { backgroundColor: String(item.direction || "in") === "in" ? GREEN : RED }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.ledgerTitle}>{cleanTitle(item.source_type || item.service_type)}</Text>
                    <Text style={styles.ledgerSub}>
                      {cleanTitle(item.payment_method)} • {item.payment_reference || shortId(item.source_id)}
                    </Text>
                  </View>
                  <Text style={styles.ledgerAmount}>
                    {String(item.direction || "in") === "in" ? "+" : "-"}{money(item.amount, item.currency || globalCurrency, globalSymbol)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {activeTab === "services" ? (
          <View style={styles.section}>
            <SectionTitle icon="apps" title="Owner Wallet Ledger By Service" />
            {serviceRows.length === 0 ? (
              <Empty text="No owner wallet ledger transactions yet." />
            ) : (
              serviceRows.map((item) => (
                <View key={item.service} style={styles.listItem}>
                  <View style={styles.listIconGreen}>
                    <Icon name="briefcase-outline" size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{cleanTitle(item.service)}</Text>
                    <Text style={styles.listSub}>Berries owner wallet revenue</Text>
                  </View>
                  <Text style={styles.amountText}>{money(item.amount, globalCurrency, globalSymbol)}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "countries" ? (
          <View style={styles.section}>
            <SectionTitle icon="earth" title="Countries And Currency" />
            {countries.length === 0 ? (
              <Empty text="No country currency records yet." />
            ) : (
              countries.map((item) => (
                <View key={item.id} style={styles.listItem}>
                  <View style={styles.listIconBlue}>
                    <Icon name="flag-outline" size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{item.country_name || item.country_code}</Text>
                    <Text style={styles.listSub}>
                      {item.country_code} • {item.currency_code}
                    </Text>
                  </View>
                  <Text style={styles.amountText}>{item.currency_symbol || item.currency_code}</Text>
                </View>
              ))
            )}

            {countryRows.length ? (
              <View style={styles.countryNote}>
                <Text style={styles.countryNoteText}>
                  Active country activity detected from admin applications and commissions.
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {activeTab === "commissions" ? (
          <View style={styles.section}>
            <SectionTitle icon="medal-outline" title="Lifetime And Admin Commissions" />
            <SummaryRow label="Pending lifetime approvals" value={`${totals.pendingLifetime}`} danger={totals.pendingLifetime > 0} />
            <SummaryRow label="Active lifetime commissions" value={`${totals.activeLifetime}`} />
            <SummaryRow label="Pending admin commission amount" value={money(totals.pendingAdminCommissions, globalCurrency, globalSymbol)} danger={totals.pendingAdminCommissions > 0} />
            <SummaryRow label="Paid admin commission amount" value={money(totals.paidAdminCommissions, globalCurrency, globalSymbol)} />

            <View style={styles.actions}>
              <Pressable
                style={styles.actionBtn}
                onPress={() => router.push("/company-stack/berries-admin/lifetime-commission-requests" as any)}
              >
                <Icon name="medal" size={16} color="#ffffff" />
                <Text style={styles.actionText}>Review Lifetime Requests</Text>
              </Pressable>

              <Pressable
                style={[styles.actionBtn, { backgroundColor: BLUE }]}
                onPress={() => router.push("/company-stack/berries-admin/city-admin-applications" as any)}
              >
                <Icon name="account-star" size={16} color="#ffffff" />
                <Text style={styles.actionText}>Review City Admins</Text>
              </Pressable>
            </View>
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

function TabButton({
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

function SummaryRow({
  label,
  value,
  danger,
}: {
  label: string;
  value: string;
  danger?: boolean;
}) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={[styles.summaryValue, danger && { color: RED }]}>{value}</Text>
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
  scroll: { flex: 1 },
  content: { padding: 12, paddingBottom: 34 },
  heroCard: {
    backgroundColor: DARK,
    borderRadius: 24,
    padding: 16,
  },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  heroLabel: { color: "#cbd5e1", fontSize: 10, fontWeight: "900" },
  heroAmount: { color: "#ffffff", fontSize: 29, fontWeight: "900", marginTop: 4 },
  ownerPill: {
    backgroundColor: GREEN,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 6,
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
  },
  ownerPillText: { color: "#ffffff", fontSize: 8, fontWeight: "900" },
  heroDivider: { height: 1, backgroundColor: "rgba(255,255,255,0.14)", marginVertical: 14 },
  heroGrid: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  heroSmallLabel: { color: "#94a3b8", fontSize: 9, fontWeight: "900" },
  heroSmallValue: { color: "#ffffff", fontSize: 12, fontWeight: "900", marginTop: 3 },
  infoBox: {
    marginTop: 11,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    borderRadius: 18,
    padding: 11,
    flexDirection: "row",
    gap: 8,
  },
  infoText: { flex: 1, color: "#1e3a8a", fontSize: 10, fontWeight: "800", lineHeight: 15 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 11 },
  statCard: {
    width: "48.8%",
    backgroundColor: CARD,
    borderRadius: 18,
    padding: 11,
    borderWidth: 1,
    borderColor: BORDER,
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
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    marginTop: 12,
    padding: 12,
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
  listIconGreen: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
  listIconBlue: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  listTitle: { color: DARK, fontSize: 11, fontWeight: "900" },
  listSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  amountText: { color: DARK, fontSize: 11, fontWeight: "900" },
  emptyBox: { alignItems: "center", paddingVertical: 28 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8 },
  countryNote: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 10,
    marginTop: 10,
  },
  countryNoteText: { color: MUTED, fontSize: 10, fontWeight: "800" },

  recentLedgerBox: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 10,
  },
  recentLedgerTitle: {
    color: DARK,
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 4,
  },
  ledgerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#f8fafc",
  },
  ledgerDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  ledgerTitle: {
    color: DARK,
    fontSize: 10,
    fontWeight: "900",
  },
  ledgerSub: {
    color: MUTED,
    fontSize: 8,
    fontWeight: "800",
    marginTop: 2,
  },
  ledgerAmount: {
    color: DARK,
    fontSize: 10,
    fontWeight: "900",
    textAlign: "right",
  },

  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  actionBtn: {
    flex: 1,
    backgroundColor: GREEN,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  actionText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
});
