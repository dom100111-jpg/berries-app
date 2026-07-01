// app/company-stack/berries-services/ride/admin/wallet.tsx
// BERRIES RIDE ADMIN WALLET / FINANCE MONITOR
// Admin sees operational finance monitoring only.
// Admin does NOT see driver wallet balances, driver transactions, or Berries owner/master wallet.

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
const BG = "#f8fafc";
const CARD = "#ffffff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#e2e8f0";

type AdminWalletRow = {
  id: string;
  country_code?: string | null;
  balance?: number | null;
  currency?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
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
  processed_by?: string | null;
  processed_at?: string | null;
  created_at?: string | null;
};

type DriverWalletAlertRow = {
  id: string;
  provider_id?: string | null;
  debt_balance?: number | null;
  currency?: string | null;
  is_blocked?: boolean | null;
  blocked_reason?: string | null;
  updated_at?: string | null;
};

type PaymentProofRow = {
  id: string;
  payment_id?: string | null;
  uploaded_by?: string | null;
  file_name?: string | null;
  file_type?: string | null;
  storage_bucket?: string | null;
  storage_path?: string | null;
  public_url?: string | null;
  created_at?: string | null;
};

function num(value: any) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function money(value: any, currency?: string | null) {
  return `${currency || "TWD"} ${Math.round(num(value)).toLocaleString()}`;
}

function cleanStatus(value?: string | null) {
  return String(value || "unknown").replace(/_/g, " ").toUpperCase();
}

function isPending(value?: string | null) {
  const safe = String(value || "").toLowerCase();
  return safe === "pending" || safe === "requested" || safe === "processing";
}

function isApproved(value?: string | null) {
  const safe = String(value || "").toLowerCase();
  return safe === "approved" || safe === "paid" || safe === "completed";
}

function isRejected(value?: string | null) {
  const safe = String(value || "").toLowerCase();
  return safe === "rejected" || safe === "declined" || safe === "cancelled";
}

function dateText(value?: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleDateString();
}

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

export default function BerriesRideAdminWallet() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [adminWallets, setAdminWallets] = useState<AdminWalletRow[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequestRow[]>([]);
  const [driverAlerts, setDriverAlerts] = useState<DriverWalletAlertRow[]>([]);
  const [paymentProofs, setPaymentProofs] = useState<PaymentProofRow[]>([]);
  const [activeTab, setActiveTab] = useState<"overview" | "payouts" | "alerts" | "proofs">(
    "overview"
  );

  const loadData = useCallback(async () => {
    try {
      const [adminWalletResult, payoutResult, driverAlertResult, proofResult] =
        await Promise.all([
          supabase
            .from("transport_admin_wallets")
            .select("id,country_code,balance,currency,created_at,updated_at")
            .order("updated_at", { ascending: false }),
          supabase
            .from("transport_payout_requests")
            .select(
              "id,provider_id,amount,currency,status,bank_name,account_name,account_number,processed_by,processed_at,created_at"
            )
            .order("created_at", { ascending: false })
            .limit(300),
          supabase
            .from("transport_driver_wallets")
            .select("id,provider_id,debt_balance,currency,is_blocked,blocked_reason,updated_at")
            .or("debt_balance.gt.0,is_blocked.eq.true")
            .order("updated_at", { ascending: false })
            .limit(300),
          supabase
            .from("payment_proofs")
            .select(
              "id,payment_id,uploaded_by,file_name,file_type,storage_bucket,storage_path,public_url,created_at"
            )
            .order("created_at", { ascending: false })
            .limit(100),
        ]);

      if (adminWalletResult.error) throw adminWalletResult.error;
      if (payoutResult.error) throw payoutResult.error;
      if (driverAlertResult.error) throw driverAlertResult.error;
      if (proofResult.error) {
        // payment_proofs may exist but RLS can block it; keep wallet usable.
        setPaymentProofs([]);
      } else {
        setPaymentProofs((proofResult.data || []) as PaymentProofRow[]);
      }

      setAdminWallets((adminWalletResult.data || []) as AdminWalletRow[]);
      setPayouts((payoutResult.data || []) as PayoutRequestRow[]);
      setDriverAlerts((driverAlertResult.data || []) as DriverWalletAlertRow[]);
    } catch (error: any) {
      Alert.alert("Admin Wallet", error?.message || "Could not load admin finance monitor.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const payoutChannel = supabase
      .channel("berries-admin-payout-monitor")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_payout_requests" },
        () => loadData()
      )
      .subscribe();

    const adminWalletChannel = supabase
      .channel("berries-admin-wallet-monitor")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_admin_wallets" },
        () => loadData()
      )
      .subscribe();

    const debtChannel = supabase
      .channel("berries-admin-debt-alert-monitor")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_driver_wallets" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(payoutChannel);
      supabase.removeChannel(adminWalletChannel);
      supabase.removeChannel(debtChannel);
    };
  }, [loadData]);

  const currency =
    adminWallets[0]?.currency || payouts[0]?.currency || driverAlerts[0]?.currency || "TWD";

  const totals = useMemo(() => {
    const adminOperationalBalance = adminWallets.reduce(
      (sum, item) => sum + num(item.balance),
      0
    );

    const pendingPayoutRows = payouts.filter((item) => isPending(item.status));
    const approvedPayoutRows = payouts.filter((item) => isApproved(item.status));
    const rejectedPayoutRows = payouts.filter((item) => isRejected(item.status));

    const pendingPayoutAmount = pendingPayoutRows.reduce(
      (sum, item) => sum + num(item.amount),
      0
    );

    const approvedPayoutAmount = approvedPayoutRows.reduce(
      (sum, item) => sum + num(item.amount),
      0
    );

    const debtAlertCount = driverAlerts.filter((item) => num(item.debt_balance) > 0).length;
    const blockedDriverCount = driverAlerts.filter((item) => item.is_blocked).length;

    return {
      adminOperationalBalance,
      pendingPayoutRows,
      approvedPayoutRows,
      rejectedPayoutRows,
      pendingPayoutAmount,
      approvedPayoutAmount,
      debtAlertCount,
      blockedDriverCount,
    };
  }, [adminWallets, driverAlerts, payouts]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const approvePayout = useCallback(
    async (item: PayoutRequestRow) => {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const userId = authData.user?.id || null;

        const { error } = await supabase
          .from("transport_payout_requests")
          .update({
            status: "approved",
            processed_by: userId,
            processed_at: new Date().toISOString(),
          })
          .eq("id", item.id);

        if (error) throw error;

        Alert.alert("Payout approved", "The payout request has been approved.");
        loadData();
      } catch (error: any) {
        Alert.alert("Approve payout", error?.message || "Could not approve payout.");
      }
    },
    [loadData]
  );

  const rejectPayout = useCallback(
    async (item: PayoutRequestRow) => {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const userId = authData.user?.id || null;

        const { error } = await supabase
          .from("transport_payout_requests")
          .update({
            status: "rejected",
            processed_by: userId,
            processed_at: new Date().toISOString(),
          })
          .eq("id", item.id);

        if (error) throw error;

        Alert.alert("Payout rejected", "The payout request has been rejected.");
        loadData();
      } catch (error: any) {
        Alert.alert("Reject payout", error?.message || "Could not reject payout.");
      }
    },
    [loadData]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading admin finance monitor...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={TEXT} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Admin Finance Monitor</Text>
          <Text style={styles.headerSub}>Operational wallet control only</Text>
        </View>
        <Pressable style={styles.refreshBtn} onPress={onRefresh}>
          <Icon name="refresh" size={18} color="#ffffff" />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.noticeCard}>
          <Icon name="shield-check-outline" size={19} color={BLUE} />
          <Text style={styles.noticeText}>
            Admin monitors payouts, debt alerts, and payment proof queues. Driver balances,
            driver transactions, and the Berries owner wallet are hidden.
          </Text>
        </View>

        <View style={styles.grid}>
          <StatCard
            icon="bank-transfer-out"
            label="Pending Payouts"
            value={`${totals.pendingPayoutRows.length}`}
            sub={money(totals.pendingPayoutAmount, currency)}
            color={AMBER}
          />
          <StatCard
            icon="check-decagram"
            label="Approved Payouts"
            value={`${totals.approvedPayoutRows.length}`}
            sub={money(totals.approvedPayoutAmount, currency)}
            color={GREEN}
          />
          <StatCard
            icon="cash-remove"
            label="Debt Alerts"
            value={`${totals.debtAlertCount}`}
            sub="Action required"
            color={RED}
          />
          <StatCard
            icon="account-lock"
            label="Blocked Drivers"
            value={`${totals.blockedDriverCount}`}
            sub="Access disabled"
            color={RED}
          />
        </View>

        <View style={styles.tabs}>
          <TabButton
            title="Overview"
            active={activeTab === "overview"}
            onPress={() => setActiveTab("overview")}
          />
          <TabButton
            title="Payouts"
            active={activeTab === "payouts"}
            onPress={() => setActiveTab("payouts")}
          />
          <TabButton
            title="Alerts"
            active={activeTab === "alerts"}
            onPress={() => setActiveTab("alerts")}
          />
          <TabButton
            title="Proofs"
            active={activeTab === "proofs"}
            onPress={() => setActiveTab("proofs")}
          />
        </View>

        {activeTab === "overview" ? (
          <View style={styles.section}>
            <SectionTitle icon="view-dashboard-outline" title="Admin Monitoring Summary" />
            <SummaryRow label="Pending payout requests" value={`${totals.pendingPayoutRows.length}`} />
            <SummaryRow label="Payouts approved" value={`${totals.approvedPayoutRows.length}`} />
            <SummaryRow label="Payouts rejected" value={`${totals.rejectedPayoutRows.length}`} />
            <SummaryRow label="Debt alerts" value={`${totals.debtAlertCount}`} danger={totals.debtAlertCount > 0} />
            <SummaryRow label="Blocked drivers" value={`${totals.blockedDriverCount}`} danger={totals.blockedDriverCount > 0} />
            <View style={styles.privateBox}>
              <Icon name="lock-outline" size={18} color={MUTED} />
              <Text style={styles.privateText}>
                Owner/master wallet revenue is intentionally not shown here.
              </Text>
            </View>
          </View>
        ) : null}

        {activeTab === "payouts" ? (
          <View style={styles.section}>
            <SectionTitle icon="bank-transfer" title="Pending Payout Approval Queue" />
            {totals.pendingPayoutRows.length === 0 ? (
              <Empty text="No pending payout requests." />
            ) : (
              totals.pendingPayoutRows.map((item) => (
                <View key={item.id} style={styles.payoutCard}>
                  <View style={styles.payoutTop}>
                    <View>
                      <Text style={styles.listTitle}>Provider {shortId(item.provider_id)}</Text>
                      <Text style={styles.listSub}>
                        {item.bank_name || "Bank not saved"} • {dateText(item.created_at)}
                      </Text>
                    </View>
                    <Text style={styles.amountText}>{money(item.amount, item.currency || currency)}</Text>
                  </View>

                  <Text style={styles.bankLine}>
                    Account: {item.account_name || "Not saved"} • {item.account_number || "No number"}
                  </Text>

                  <View style={styles.actionRow}>
                    <Pressable style={styles.approveBtn} onPress={() => approvePayout(item)}>
                      <Icon name="check" size={15} color="#ffffff" />
                      <Text style={styles.actionText}>Approve</Text>
                    </Pressable>
                    <Pressable style={styles.rejectBtn} onPress={() => rejectPayout(item)}>
                      <Icon name="close" size={15} color="#ffffff" />
                      <Text style={styles.actionText}>Reject</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "alerts" ? (
          <View style={styles.section}>
            <SectionTitle icon="alert-octagon" title="Driver Debt / Block Alerts" />
            {driverAlerts.length === 0 ? (
              <Empty text="No debt or block alerts." />
            ) : (
              driverAlerts.map((item) => (
                <View key={item.id} style={styles.listItem}>
                  <View style={item.is_blocked ? styles.iconRed : styles.iconAmber}>
                    <Icon name={item.is_blocked ? "account-lock" : "cash-remove"} size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>Provider {shortId(item.provider_id)}</Text>
                    <Text style={styles.listSub}>
                      {item.is_blocked ? "BLOCKED" : "DEBT ALERT"} •{" "}
                      {item.blocked_reason || "Outstanding cash debt"}
                    </Text>
                  </View>
                  <Text style={styles.alertAmount}>{money(item.debt_balance, item.currency || currency)}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "proofs" ? (
          <View style={styles.section}>
            <SectionTitle icon="file-document-check-outline" title="Payment Proof Review Queue" />
            {paymentProofs.length === 0 ? (
              <Empty text="No payment proofs to review." />
            ) : (
              paymentProofs.map((item) => (
                <View key={item.id} style={styles.listItem}>
                  <View style={styles.iconBlue}>
                    <Icon name="file-eye" size={17} color="#ffffff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{item.file_name || "Payment proof"}</Text>
                    <Text style={styles.listSub}>
                      Payment {shortId(item.payment_id)} • {dateText(item.created_at)}
                    </Text>
                  </View>
                  <Text style={styles.reviewText}>Review</Text>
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
  sub,
  color,
}: {
  icon: string;
  label: string;
  value: string;
  sub: string;
  color: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: color }]}>
        <Icon name={icon} size={17} color="#ffffff" />
      </View>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statSub}>{sub}</Text>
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
  headerTitle: { color: TEXT, fontSize: 17, fontWeight: "900" },
  headerSub: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  content: { padding: 12, paddingBottom: 32 },
  noticeCard: {
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    borderRadius: 18,
    padding: 12,
    flexDirection: "row",
    gap: 9,
    marginBottom: 10,
  },
  noticeText: { flex: 1, color: "#1e3a8a", fontSize: 10, fontWeight: "800", lineHeight: 15 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
  statValue: { color: TEXT, fontSize: 18, fontWeight: "900", marginTop: 3 },
  statSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  tabs: {
    backgroundColor: "#e2e8f0",
    borderRadius: 999,
    padding: 3,
    marginTop: 12,
    flexDirection: "row",
  },
  tab: { flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: TEXT },
  tabText: { color: MUTED, fontSize: 9, fontWeight: "900" },
  tabTextActive: { color: "#ffffff" },
  section: {
    backgroundColor: CARD,
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    marginTop: 12,
  },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  sectionTitle: { color: TEXT, fontSize: 13, fontWeight: "900" },
  summaryRow: {
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  summaryLabel: { color: MUTED, fontSize: 10, fontWeight: "800" },
  summaryValue: { color: TEXT, fontSize: 10, fontWeight: "900", textAlign: "right" },
  privateBox: {
    marginTop: 10,
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 10,
    flexDirection: "row",
    gap: 8,
  },
  privateText: { flex: 1, color: MUTED, fontSize: 10, fontWeight: "800" },
  payoutCard: {
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 12,
  },
  payoutTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  bankLine: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 6 },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  approveBtn: {
    flex: 1,
    backgroundColor: GREEN,
    borderRadius: 999,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  rejectBtn: {
    flex: 1,
    backgroundColor: RED,
    borderRadius: 999,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  actionText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 10,
  },
  iconRed: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: RED,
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
  iconBlue: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  listTitle: { color: TEXT, fontSize: 11, fontWeight: "900" },
  listSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  amountText: { color: TEXT, fontSize: 11, fontWeight: "900" },
  alertAmount: { color: RED, fontSize: 11, fontWeight: "900" },
  reviewText: { color: BLUE, fontSize: 10, fontWeight: "900" },
  emptyBox: { alignItems: "center", paddingVertical: 28 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8 },
});
