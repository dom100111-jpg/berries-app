// app/company-stack/berries-services/ride/owner-wallet.tsx
// BERRIES RIDE OWNER WALLET
// Owner-only master wallet for Berries Ride.
// Shows platform money, driver cash debts, pending payouts, and ride revenue.
// Admins and drivers should not use this screen.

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

import { supabase } from "../../../../src/lib/supabase";

const GREEN = "#16a34a";
const DARK = "#0f172a";
const MUTED = "#64748b";
const LIGHT = "#f8fafc";
const LINE = "#e2e8f0";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const BLUE = "#2563eb";

type OwnerWallet = {
  id: string;
  owner_user_id?: string | null;
  balance?: number | null;
  currency?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type DriverWallet = {
  id: string;
  provider_id?: string | null;
  balance?: number | null;
  debt_balance?: number | null;
  currency?: string | null;
  is_blocked?: boolean | null;
  blocked_reason?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type TransportPayment = {
  id: string;
  request_id?: string | null;
  customer_user_id?: string | null;
  total_amount?: number | null;
  driver_amount?: number | null;
  admin_amount?: number | null;
  owner_amount?: number | null;
  currency?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
  created_at?: string | null;
};

type WalletTransaction = {
  id: string;
  request_id?: string | null;
  provider_id?: string | null;
  payment_method?: string | null;
  gross_fare?: number | null;
  platform_percent?: number | null;
  platform_amount?: number | null;
  driver_amount?: number | null;
  currency?: string | null;
  transaction_type?: string | null;
  note?: string | null;
  created_at?: string | null;
};

type PayoutRequest = {
  id: string;
  provider_id?: string | null;
  amount?: number | null;
  currency?: string | null;
  status?: string | null;
  bank_name?: string | null;
  account_name?: string | null;
  account_number?: string | null;
  processed_by?: string | null;
  processed_at?: string | null;
  created_at?: string | null;
};

function n(value?: number | null) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function money(value?: number | null, currency = "TWD") {
  return `${currency} ${Math.round(n(value)).toLocaleString()}`;
}

function todayStart() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function monthStart() {
  const date = new Date();
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function timeOf(value?: string | null) {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
}

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 10 ? `${value.slice(0, 10)}...` : value;
}

function cleanStatus(value?: string | null) {
  return String(value || "unknown").replace(/_/g, " ").toUpperCase();
}

function isPendingStatus(value?: string | null) {
  const safe = String(value || "").toLowerCase();
  return safe === "pending" || safe === "requested" || safe === "processing";
}

export default function BerriesRideOwnerWallet() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [wallets, setWallets] = useState<OwnerWallet[]>([]);
  const [driverWallets, setDriverWallets] = useState<DriverWallet[]>([]);
  const [payments, setPayments] = useState<TransportPayment[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [activeTab, setActiveTab] = useState<"overview" | "debts" | "payouts" | "transactions">(
    "overview"
  );

  const loadData = useCallback(async () => {
    try {
      const [
        ownerWalletResult,
        driverWalletResult,
        paymentsResult,
        transactionResult,
        payoutResult,
      ] = await Promise.all([
        supabase
          .from("transport_owner_wallets")
          .select("*")
          .order("updated_at", { ascending: false }),
        supabase
          .from("transport_driver_wallets")
          .select("*")
          .order("updated_at", { ascending: false })
          .limit(500),
        supabase
          .from("transport_payments")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("transport_wallet_transactions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("transport_payout_requests")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(300),
      ]);

      if (ownerWalletResult.error) throw ownerWalletResult.error;
      if (driverWalletResult.error) throw driverWalletResult.error;
      if (paymentsResult.error) throw paymentsResult.error;
      if (transactionResult.error) throw transactionResult.error;
      if (payoutResult.error) throw payoutResult.error;

      setWallets((ownerWalletResult.data || []) as OwnerWallet[]);
      setDriverWallets((driverWalletResult.data || []) as DriverWallet[]);
      setPayments((paymentsResult.data || []) as TransportPayment[]);
      setTransactions((transactionResult.data || []) as WalletTransaction[]);
      setPayouts((payoutResult.data || []) as PayoutRequest[]);
    } catch (error: any) {
      Alert.alert("Berries Wallet", error?.message || "Could not load owner wallet.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const ownerChannel = supabase
      .channel("berries-owner-wallet-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_owner_wallets" },
        () => loadData()
      )
      .subscribe();

    const paymentChannel = supabase
      .channel("berries-owner-payments-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_payments" },
        () => loadData()
      )
      .subscribe();

    const debtChannel = supabase
      .channel("berries-driver-debts-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_driver_wallets" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ownerChannel);
      supabase.removeChannel(paymentChannel);
      supabase.removeChannel(debtChannel);
    };
  }, [loadData]);

  const currency = wallets[0]?.currency || payments[0]?.currency || "TWD";

  const totals = useMemo(() => {
    const ownerBalance = wallets.reduce((sum, item) => sum + n(item.balance), 0);

    const platformRevenue = payments.reduce((sum, item) => sum + n(item.owner_amount), 0);
    const adminRevenue = payments.reduce((sum, item) => sum + n(item.admin_amount), 0);
    const driverRevenue = payments.reduce((sum, item) => sum + n(item.driver_amount), 0);
    const grossRevenue = payments.reduce((sum, item) => sum + n(item.total_amount), 0);

    const nowToday = todayStart();
    const nowMonth = monthStart();

    const todayRevenue = payments
      .filter((item) => timeOf(item.created_at) >= nowToday)
      .reduce((sum, item) => sum + n(item.owner_amount), 0);

    const monthRevenue = payments
      .filter((item) => timeOf(item.created_at) >= nowMonth)
      .reduce((sum, item) => sum + n(item.owner_amount), 0);

    const cashDebt = driverWallets.reduce((sum, item) => sum + n(item.debt_balance), 0);
    const blockedDrivers = driverWallets.filter((item) => item.is_blocked).length;

    const pendingPayouts = payouts
      .filter((item) => isPendingStatus(item.status))
      .reduce((sum, item) => sum + n(item.amount), 0);

    const pendingPayoutCount = payouts.filter((item) => isPendingStatus(item.status)).length;

    return {
      ownerBalance,
      platformRevenue,
      adminRevenue,
      driverRevenue,
      grossRevenue,
      todayRevenue,
      monthRevenue,
      cashDebt,
      blockedDrivers,
      pendingPayouts,
      pendingPayoutCount,
    };
  }, [driverWallets, payments, payouts, wallets]);

  const debtRows = useMemo(
    () =>
      driverWallets
        .filter((item) => n(item.debt_balance) > 0 || item.is_blocked)
        .sort((a, b) => n(b.debt_balance) - n(a.debt_balance)),
    [driverWallets]
  );

  const pendingPayoutRows = useMemo(
    () => payouts.filter((item) => isPendingStatus(item.status)),
    [payouts]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={GREEN} />
        <Text style={styles.loadingText}>Opening Berries owner wallet...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.iconBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Berries Master Wallet</Text>
          <Text style={styles.subtitle}>Owner-only ride finance control</Text>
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
      >
        <View style={styles.ownerCard}>
          <View style={styles.ownerTop}>
            <View>
              <Text style={styles.ownerLabel}>Master Balance</Text>
              <Text style={styles.ownerAmount}>{money(totals.ownerBalance, currency)}</Text>
            </View>
            <View style={styles.ownerBadge}>
              <Icon name="shield-crown" size={16} color="#ffffff" />
              <Text style={styles.ownerBadgeText}>OWNER</Text>
            </View>
          </View>

          <View style={styles.ownerLine} />

          <View style={styles.ownerGrid}>
            <View>
              <Text style={styles.smallLabel}>Today</Text>
              <Text style={styles.smallValue}>{money(totals.todayRevenue, currency)}</Text>
            </View>
            <View>
              <Text style={styles.smallLabel}>This Month</Text>
              <Text style={styles.smallValue}>{money(totals.monthRevenue, currency)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.grid}>
          <StatCard
            icon="cash-plus"
            label="Platform Revenue"
            value={money(totals.platformRevenue, currency)}
            color={GREEN}
          />
          <StatCard
            icon="cash-multiple"
            label="Gross Ride Revenue"
            value={money(totals.grossRevenue, currency)}
            color={BLUE}
          />
          <StatCard
            icon="account-cash"
            label="Driver Earnings"
            value={money(totals.driverRevenue, currency)}
            color={DARK}
          />
          <StatCard
            icon="account-tie"
            label="Admin Revenue"
            value={money(totals.adminRevenue, currency)}
            color={AMBER}
          />
          <StatCard
            icon="alert-circle"
            label="Cash Debt Owed"
            value={money(totals.cashDebt, currency)}
            color={RED}
          />
          <StatCard
            icon="account-cancel"
            label="Blocked Drivers"
            value={`${totals.blockedDrivers}`}
            color={RED}
          />
        </View>

        <View style={styles.warningBox}>
          <Icon name="information" size={18} color={BROWN} />
          <Text style={styles.warningText}>
            Cash rides: driver keeps the customer cash, then owes Berries the platform
            amount. If unpaid after 30 days, driver access must be blocked.
          </Text>
        </View>

        <View style={styles.tabs}>
          <TabButton
            title="Overview"
            active={activeTab === "overview"}
            onPress={() => setActiveTab("overview")}
          />
          <TabButton
            title="Debts"
            active={activeTab === "debts"}
            onPress={() => setActiveTab("debts")}
          />
          <TabButton
            title="Payouts"
            active={activeTab === "payouts"}
            onPress={() => setActiveTab("payouts")}
          />
          <TabButton
            title="History"
            active={activeTab === "transactions"}
            onPress={() => setActiveTab("transactions")}
          />
        </View>

        {activeTab === "overview" ? (
          <View style={styles.section}>
            <SectionTitle icon="chart-line" title="Ride Financial Summary" />
            <SummaryRow label="Total Platform Income" value={money(totals.platformRevenue, currency)} />
            <SummaryRow label="Total Driver Earnings" value={money(totals.driverRevenue, currency)} />
            <SummaryRow label="Total Admin Revenue" value={money(totals.adminRevenue, currency)} />
            <SummaryRow label="Cash Debt Still Owed" value={money(totals.cashDebt, currency)} danger />
            <SummaryRow
              label="Pending Payout Requests"
              value={`${totals.pendingPayoutCount} • ${money(totals.pendingPayouts, currency)}`}
            />
          </View>
        ) : null}

        {activeTab === "debts" ? (
          <View style={styles.section}>
            <SectionTitle icon="alert-octagon" title="Driver Cash Debts" />
            {debtRows.length === 0 ? (
              <Empty text="No driver debt right now." />
            ) : (
              debtRows.map((item) => (
                <View key={item.id} style={styles.listItem}>
                  <View style={styles.listIconRed}>
                    <Icon
                      name={item.is_blocked ? "account-lock" : "cash-remove"}
                      size={17}
                      color="#ffffff"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>Driver {shortId(item.provider_id)}</Text>
                    <Text style={styles.listSub}>
                      {item.is_blocked ? "BLOCKED" : "ACTIVE"} •{" "}
                      {item.blocked_reason || "Platform debt"}
                    </Text>
                  </View>
                  <Text style={styles.amountDanger}>{money(item.debt_balance, item.currency || currency)}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "payouts" ? (
          <View style={styles.section}>
            <SectionTitle icon="bank-transfer-out" title="Pending Driver Payouts" />
            {pendingPayoutRows.length === 0 ? (
              <Empty text="No pending payouts." />
            ) : (
              pendingPayoutRows.map((item) => (
                <View key={item.id} style={styles.listItem}>
                  <View style={styles.listIconAmber}>
                    <Icon name="clock-outline" size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>Driver {shortId(item.provider_id)}</Text>
                    <Text style={styles.listSub}>
                      {cleanStatus(item.status)} • {item.bank_name || "Bank not saved"}
                    </Text>
                  </View>
                  <Text style={styles.amountText}>{money(item.amount, item.currency || currency)}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "transactions" ? (
          <View style={styles.section}>
            <SectionTitle icon="history" title="Owner Transaction History" />
            {transactions.length === 0 ? (
              <Empty text="No transactions yet." />
            ) : (
              transactions.slice(0, 80).map((item) => (
                <View key={item.id} style={styles.listItem}>
                  <View style={styles.listIconGreen}>
                    <Icon name="receipt" size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>
                      {cleanStatus(item.transaction_type)} • {item.payment_method || "payment"}
                    </Text>
                    <Text style={styles.listSub}>
                      Trip {shortId(item.request_id)} • Driver {shortId(item.provider_id)}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={styles.amountText}>
                      {money(item.platform_amount, item.currency || currency)}
                    </Text>
                    <Text style={styles.percentText}>{n(item.platform_percent)}%</Text>
                  </View>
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
  icon: any;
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

function SectionTitle({ icon, title }: { icon: any; title: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Icon name={icon} size={18} color={GREEN} />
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
      <Icon name="inbox-outline" size={24} color={MUTED} />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const BROWN = "#7c4a21";

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: LIGHT },
  center: {
    flex: 1,
    backgroundColor: LIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: { marginTop: 8, color: MUTED, fontSize: 11, fontWeight: "800" },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: LINE,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  scroll: { flex: 1 },
  content: { padding: 12, paddingBottom: 30 },
  ownerCard: {
    backgroundColor: DARK,
    borderRadius: 24,
    padding: 16,
    marginBottom: 12,
  },
  ownerTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  ownerLabel: { color: "#cbd5e1", fontSize: 10, fontWeight: "900" },
  ownerAmount: { color: "#ffffff", fontSize: 29, fontWeight: "900", marginTop: 4 },
  ownerBadge: {
    backgroundColor: GREEN,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 6,
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
  },
  ownerBadgeText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  ownerLine: { height: 1, backgroundColor: "rgba(255,255,255,0.14)", marginVertical: 14 },
  ownerGrid: { flexDirection: "row", justifyContent: "space-between" },
  smallLabel: { color: "#94a3b8", fontSize: 9, fontWeight: "800" },
  smallValue: { color: "#ffffff", fontSize: 13, fontWeight: "900", marginTop: 3 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  statCard: {
    width: "48.8%",
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 11,
    borderWidth: 1,
    borderColor: LINE,
  },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 9,
  },
  statLabel: { color: MUTED, fontSize: 9, fontWeight: "900" },
  statValue: { color: DARK, fontSize: 13, fontWeight: "900", marginTop: 4 },
  warningBox: {
    backgroundColor: "#fff7ed",
    borderColor: "#fed7aa",
    borderWidth: 1,
    borderRadius: 18,
    padding: 11,
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
  },
  warningText: { flex: 1, color: BROWN, fontSize: 10, lineHeight: 15, fontWeight: "800" },
  tabs: {
    backgroundColor: "#e2e8f0",
    borderRadius: 999,
    padding: 3,
    marginTop: 13,
    flexDirection: "row",
  },
  tab: { flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: DARK },
  tabText: { color: MUTED, fontSize: 9, fontWeight: "900" },
  tabTextActive: { color: "#ffffff" },
  section: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    marginTop: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: LINE,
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
  summaryLabel: { color: MUTED, fontSize: 10, fontWeight: "800" },
  summaryValue: { color: DARK, fontSize: 10, fontWeight: "900", textAlign: "right" },
  emptyBox: { alignItems: "center", paddingVertical: 28 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8 },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  listIconRed: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: RED,
    alignItems: "center",
    justifyContent: "center",
  },
  listIconAmber: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: AMBER,
    alignItems: "center",
    justifyContent: "center",
  },
  listIconGreen: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
  listTitle: { color: DARK, fontSize: 11, fontWeight: "900" },
  listSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  amountText: { color: DARK, fontSize: 11, fontWeight: "900" },
  amountDanger: { color: RED, fontSize: 11, fontWeight: "900" },
  percentText: { color: MUTED, fontSize: 8, fontWeight: "900", marginTop: 2 },
});
