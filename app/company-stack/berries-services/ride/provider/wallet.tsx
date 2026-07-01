// app/company-stack/berries-services/ride/provider/wallet.tsx
// BERRIES RIDE DRIVER WALLET
// Driver sees ONLY driver money: balance, earnings, payout requests, and cash debt.
// Driver does NOT see Berries owner income, admin income, platform split, or commission breakdown.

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

import { supabase } from "../../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const BG = "#f7fbff";
const CARD = "#ffffff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type ProviderProfileRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
  service_area?: string | null;
};

type DriverWalletRow = {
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

type WalletTransactionRow = {
  id: string;
  request_id?: string | null;
  provider_id?: string | null;
  payment_method?: string | null;
  gross_fare?: number | null;
  driver_amount?: number | null;
  currency?: string | null;
  transaction_type?: string | null;
  note?: string | null;
  created_at?: string | null;
};

type PayoutRequestRow = {
  id: string;
  provider_id?: string | null;
  amount?: number | null;
  currency?: string | null;
  status?: string | null;
  bank_name?: string | null;
  account_name?: string | null;
  account_number?: string | null;
  processed_at?: string | null;
  created_at?: string | null;
};

function toNumber(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function money(value: any, currency?: string | null) {
  return `${currency || "TWD"} ${Math.round(toNumber(value)).toLocaleString()}`;
}

function displayName(provider?: ProviderProfileRow | null) {
  return provider?.display_name || provider?.full_name || "Driver";
}

function formatDate(value?: string | null) {
  if (!value) return "No date";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "No date";
  return d.toLocaleDateString();
}

function cleanStatus(value?: string | null) {
  return String(value || "unknown").replace(/_/g, " ").toUpperCase();
}

function isPendingStatus(value?: string | null) {
  const safe = String(value || "").toLowerCase();
  return safe === "pending" || safe === "requested" || safe === "processing";
}

function isApprovedStatus(value?: string | null) {
  const safe = String(value || "").toLowerCase();
  return safe === "approved" || safe === "paid" || safe === "completed";
}

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

export default function RideProviderWallet() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [provider, setProvider] = useState<ProviderProfileRow | null>(null);
  const [wallet, setWallet] = useState<DriverWalletRow | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionRow[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequestRow[]>([]);
  const [activeTab, setActiveTab] = useState<"earnings" | "payouts" | "debt">(
    "earnings"
  );

  const loadData = useCallback(async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const userId = authData.user?.id;
      if (!userId) {
        router.replace("/auth/login" as any);
        return;
      }

      const { data: providerData, error: providerError } = await supabase
        .from("transport_provider_profiles")
        .select(
          "id,user_id,full_name,display_name,phone,email,verification_status,can_receive_jobs,service_area"
        )
        .eq("user_id", userId)
        .maybeSingle();

      if (providerError) throw providerError;

      const nextProvider = providerData as ProviderProfileRow | null;
      setProvider(nextProvider);

      if (!nextProvider?.id) {
        setWallet(null);
        setTransactions([]);
        setPayouts([]);
        return;
      }

      const [walletResult, transactionResult, payoutResult] = await Promise.all([
        supabase
          .from("transport_driver_wallets")
          .select("*")
          .eq("provider_id", nextProvider.id)
          .maybeSingle(),
        supabase
          .from("transport_wallet_transactions")
          .select(
            "id,request_id,provider_id,payment_method,gross_fare,driver_amount,currency,transaction_type,note,created_at"
          )
          .eq("provider_id", nextProvider.id)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("transport_payout_requests")
          .select("*")
          .eq("provider_id", nextProvider.id)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

      if (walletResult.error) throw walletResult.error;
      if (transactionResult.error) throw transactionResult.error;
      if (payoutResult.error) throw payoutResult.error;

      setWallet((walletResult.data || null) as DriverWalletRow | null);
      setTransactions((transactionResult.data || []) as WalletTransactionRow[]);
      setPayouts((payoutResult.data || []) as PayoutRequestRow[]);
    } catch (error: any) {
      Alert.alert("Driver Wallet", error?.message || "Could not load driver wallet.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const walletChannel = supabase
      .channel("berries-driver-wallet-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_driver_wallets" },
        () => loadData()
      )
      .subscribe();

    const transactionChannel = supabase
      .channel("berries-driver-wallet-transactions-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_wallet_transactions" },
        () => loadData()
      )
      .subscribe();

    const payoutChannel = supabase
      .channel("berries-driver-payouts-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_payout_requests" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(walletChannel);
      supabase.removeChannel(transactionChannel);
      supabase.removeChannel(payoutChannel);
    };
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const currency = wallet?.currency || transactions[0]?.currency || payouts[0]?.currency || "TWD";

  const totals = useMemo(() => {
    const availableBalance = toNumber(wallet?.balance);
    const debtBalance = toNumber(wallet?.debt_balance);

    const lifetimeEarnings = transactions.reduce(
      (sum, item) => sum + toNumber(item.driver_amount),
      0
    );

    const pendingPayouts = payouts
      .filter((item) => isPendingStatus(item.status))
      .reduce((sum, item) => sum + toNumber(item.amount), 0);

    const paidPayouts = payouts
      .filter((item) => isApprovedStatus(item.status))
      .reduce((sum, item) => sum + toNumber(item.amount), 0);

    return {
      availableBalance,
      debtBalance,
      lifetimeEarnings,
      pendingPayouts,
      paidPayouts,
    };
  }, [payouts, transactions, wallet]);

  const isBlocked = !!wallet?.is_blocked;
  const hasDebt = totals.debtBalance > 0;

  const requestWithdrawal = useCallback(() => {
    if (!provider?.id) return;

    if (isBlocked) {
      Alert.alert(
        "Account blocked",
        wallet?.blocked_reason || "Please clear your Berries cash debt before requesting withdrawals."
      );
      return;
    }

    if (totals.availableBalance <= 0) {
      Alert.alert("No available balance", "You do not have money available to withdraw yet.");
      return;
    }

    router.push("/company-stack/berries-services/ride/provider/payout" as any);
  }, [isBlocked, provider?.id, totals.availableBalance, wallet?.blocked_reason]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading driver wallet...</Text>
      </SafeAreaView>
    );
  }

  if (!provider) {
    return (
      <SafeAreaView style={styles.safe}>
        <Header title="Driver Wallet" subtitle="Driver profile needed" />
        <View style={styles.emptyPage}>
          <Icon name="wallet-outline" size={34} color={BLUE} />
          <Text style={styles.emptyTitle}>No driver profile</Text>
          <Text style={styles.emptyText}>Register as a Berries Ride driver before using the wallet.</Text>
          <Pressable
            style={styles.primaryBtn}
            onPress={() =>
              router.push("/company-stack/berries-services/ride/provider/register" as any)
            }
          >
            <Text style={styles.primaryText}>Register driver</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <Header title="Driver Wallet" subtitle={displayName(provider)} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {isBlocked ? (
          <View style={styles.blockedCard}>
            <Icon name="account-lock" size={21} color="#ffffff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.blockedTitle}>Driver access blocked</Text>
              <Text style={styles.blockedText}>
                {wallet?.blocked_reason || "Outstanding Berries cash debt. Please pay to continue."}
              </Text>
            </View>
          </View>
        ) : hasDebt ? (
          <View style={styles.debtCard}>
            <Icon name="alert-circle" size={20} color="#ffffff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.debtTitle}>Cash debt owed to Berries</Text>
              <Text style={styles.debtText}>
                You received cash from customers. Please clear this amount before 30 days.
              </Text>
            </View>
            <Text style={styles.debtAmount}>{money(totals.debtBalance, currency)}</Text>
          </View>
        ) : null}

        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>Available Balance</Text>
          <Text style={styles.balanceAmount}>{money(totals.availableBalance, currency)}</Text>
          <Text style={styles.balanceSub}>Your driver money only</Text>

          <Pressable style={styles.withdrawBtn} onPress={requestWithdrawal}>
            <Icon name="bank-transfer-out" size={17} color="#ffffff" />
            <Text style={styles.withdrawText}>Request Withdrawal</Text>
          </Pressable>
        </View>

        <View style={styles.grid}>
          <Summary icon="cash-check" label="Lifetime Earnings" value={money(totals.lifetimeEarnings, currency)} />
          <Summary icon="clock-outline" label="Pending Payout" value={money(totals.pendingPayouts, currency)} />
          <Summary icon="bank-check" label="Paid Out" value={money(totals.paidPayouts, currency)} />
          <Summary
            icon="alert-circle"
            label="Cash Debt"
            value={money(totals.debtBalance, currency)}
            danger={totals.debtBalance > 0}
          />
        </View>

        <View style={styles.privacyCard}>
          <Icon name="shield-check-outline" size={17} color={BLUE} />
          <Text style={styles.privacyText}>
            This wallet shows only your earnings and your Berries cash debt. Platform and admin money are hidden from driver wallets.
          </Text>
        </View>

        <View style={styles.tabs}>
          <TabButton
            title="Earnings"
            active={activeTab === "earnings"}
            onPress={() => setActiveTab("earnings")}
          />
          <TabButton
            title="Payouts"
            active={activeTab === "payouts"}
            onPress={() => setActiveTab("payouts")}
          />
          <TabButton
            title="Debt"
            active={activeTab === "debt"}
            onPress={() => setActiveTab("debt")}
          />
        </View>

        {activeTab === "earnings" ? (
          <View style={styles.section}>
            <SectionTitle icon="history" title="Ride Earnings" />
            {transactions.length === 0 ? (
              <Empty text="No ride earnings yet." />
            ) : (
              transactions.map((item) => (
                <View key={item.id} style={styles.listItem}>
                  <View style={styles.listIconGreen}>
                    <Icon name="car-check" size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{cleanStatus(item.transaction_type || "ride earning")}</Text>
                    <Text style={styles.listSub}>
                      Trip {shortId(item.request_id)} • {formatDate(item.created_at)}
                    </Text>
                  </View>
                  <Text style={styles.amountText}>{money(item.driver_amount, item.currency || currency)}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "payouts" ? (
          <View style={styles.section}>
            <SectionTitle icon="bank-transfer" title="Withdrawal Requests" />
            {payouts.length === 0 ? (
              <Empty text="No withdrawal requests yet." />
            ) : (
              payouts.map((item) => (
                <View key={item.id} style={styles.listItem}>
                  <View
                    style={[
                      styles.listIconBlue,
                      isPendingStatus(item.status) && styles.listIconAmber,
                      isApprovedStatus(item.status) && styles.listIconGreen,
                    ]}
                  >
                    <Icon
                      name={
                        isPendingStatus(item.status)
                          ? "clock-outline"
                          : isApprovedStatus(item.status)
                          ? "check"
                          : "bank-transfer-out"
                      }
                      size={17}
                      color="#ffffff"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{cleanStatus(item.status)}</Text>
                    <Text style={styles.listSub}>
                      {item.bank_name || "Bank"} • {formatDate(item.created_at)}
                    </Text>
                  </View>
                  <Text style={styles.amountText}>{money(item.amount, item.currency || currency)}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "debt" ? (
          <View style={styles.section}>
            <SectionTitle icon="cash-remove" title="Cash Debt" />
            <View style={styles.debtSummaryBox}>
              <Text style={styles.debtSummaryLabel}>Amount owed to Berries</Text>
              <Text style={[styles.debtSummaryAmount, totals.debtBalance > 0 && { color: RED }]}>
                {money(totals.debtBalance, currency)}
              </Text>
              <Text style={styles.debtSummaryText}>
                Cash debt happens when a customer pays you in cash. You keep the cash, then pay Berries the platform amount later.
              </Text>
            </View>

            {isBlocked ? (
              <View style={styles.warningBox}>
                <Icon name="alert-octagon" size={18} color={RED} />
                <Text style={styles.warningText}>
                  Your driver access is blocked until the outstanding debt is cleared.
                </Text>
              </View>
            ) : hasDebt ? (
              <View style={styles.warningBox}>
                <Icon name="calendar-alert" size={18} color={AMBER} />
                <Text style={styles.warningText}>
                  Please clear cash debt before 30 days to avoid driver account suspension.
                </Text>
              </View>
            ) : (
              <View style={styles.successBox}>
                <Icon name="check-circle" size={18} color={GREEN} />
                <Text style={styles.successText}>No cash debt right now.</Text>
              </View>
            )}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Header({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.header}>
      <Pressable style={styles.backBtn} onPress={() => router.back()}>
        <Icon name="chevron-left" size={22} color={TEXT} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle}>{title}</Text>
        <Text style={styles.headerSub}>{subtitle}</Text>
      </View>
      <View style={styles.headerIcon}>
        <Icon name="wallet" size={18} color="#ffffff" />
      </View>
    </View>
  );
}

function Summary({
  icon,
  label,
  value,
  danger,
}: {
  icon: string;
  label: string;
  value: string | number;
  danger?: boolean;
}) {
  return (
    <View style={styles.summaryCard}>
      <View style={[styles.summaryIcon, danger && { backgroundColor: RED }]}>
        <Icon name={icon} size={17} color="#ffffff" />
      </View>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={[styles.summaryValue, danger && { color: RED }]}>{value}</Text>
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

function Empty({ text }: { text: string }) {
  return (
    <View style={styles.emptyBox}>
      <Icon name="inbox-outline" size={24} color={MUTED} />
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
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: TEXT, fontSize: 17, fontWeight: "900" },
  headerSub: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  content: { padding: 12, paddingBottom: 32 },
  emptyPage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  emptyTitle: { color: TEXT, fontSize: 16, fontWeight: "900", marginTop: 12 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "700", marginTop: 5, textAlign: "center" },
  primaryBtn: {
    marginTop: 18,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  primaryText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  blockedCard: {
    backgroundColor: RED,
    borderRadius: 20,
    padding: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  blockedTitle: { color: "#ffffff", fontSize: 13, fontWeight: "900" },
  blockedText: { color: "#fee2e2", fontSize: 10, fontWeight: "800", marginTop: 2 },
  debtCard: {
    backgroundColor: AMBER,
    borderRadius: 20,
    padding: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  debtTitle: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  debtText: { color: "#fffbeb", fontSize: 9, fontWeight: "800", marginTop: 2 },
  debtAmount: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  balanceCard: {
    backgroundColor: TEXT,
    borderRadius: 24,
    padding: 17,
    marginBottom: 10,
  },
  balanceLabel: { color: "#bfdbfe", fontSize: 10, fontWeight: "900" },
  balanceAmount: { color: "#ffffff", fontSize: 31, fontWeight: "900", marginTop: 4 },
  balanceSub: { color: "#cbd5e1", fontSize: 10, fontWeight: "800", marginTop: 3 },
  withdrawBtn: {
    marginTop: 14,
    backgroundColor: GREEN,
    borderRadius: 999,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  withdrawText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  summaryCard: {
    width: "48.8%",
    backgroundColor: CARD,
    borderRadius: 18,
    padding: 11,
    borderWidth: 1,
    borderColor: BORDER,
  },
  summaryIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  summaryLabel: { color: MUTED, fontSize: 9, fontWeight: "900" },
  summaryValue: { color: TEXT, fontSize: 13, fontWeight: "900", marginTop: 4 },
  privacyCard: {
    backgroundColor: "#eff6ff",
    borderColor: BORDER,
    borderWidth: 1,
    borderRadius: 18,
    padding: 11,
    flexDirection: "row",
    gap: 8,
    marginTop: 11,
  },
  privacyText: { flex: 1, color: "#1e3a8a", fontSize: 10, fontWeight: "800", lineHeight: 15 },
  tabs: {
    backgroundColor: "#dbeafe",
    borderRadius: 999,
    padding: 3,
    marginTop: 12,
    flexDirection: "row",
  },
  tab: { flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: BLUE },
  tabText: { color: BLUE, fontSize: 10, fontWeight: "900" },
  tabTextActive: { color: "#ffffff" },
  section: {
    backgroundColor: CARD,
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    marginTop: 12,
  },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  sectionTitle: { color: TEXT, fontSize: 13, fontWeight: "900" },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderTopWidth: 1,
    borderTopColor: "#eff6ff",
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
  listIconAmber: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: AMBER,
    alignItems: "center",
    justifyContent: "center",
  },
  listTitle: { color: TEXT, fontSize: 11, fontWeight: "900" },
  listSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  amountText: { color: TEXT, fontSize: 11, fontWeight: "900" },
  emptyBox: { alignItems: "center", paddingVertical: 28 },
  debtSummaryBox: {
    backgroundColor: BG,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  debtSummaryLabel: { color: MUTED, fontSize: 10, fontWeight: "900" },
  debtSummaryAmount: { color: TEXT, fontSize: 24, fontWeight: "900", marginTop: 4 },
  debtSummaryText: { color: MUTED, fontSize: 10, lineHeight: 15, fontWeight: "800", marginTop: 8 },
  warningBox: {
    marginTop: 10,
    backgroundColor: "#fff7ed",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#fed7aa",
    padding: 10,
    flexDirection: "row",
    gap: 8,
  },
  warningText: { flex: 1, color: "#92400e", fontSize: 10, fontWeight: "800", lineHeight: 15 },
  successBox: {
    marginTop: 10,
    backgroundColor: "#f0fdf4",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#bbf7d0",
    padding: 10,
    flexDirection: "row",
    gap: 8,
  },
  successText: { flex: 1, color: "#166534", fontSize: 10, fontWeight: "900" },
});
