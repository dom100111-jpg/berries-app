// app/company-stack/berries-services/ride/admin/payouts.tsx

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

type PayoutRow = {
  id: string;
  provider_id?: string | null;
  driver_id?: string | null;
  amount?: number | null;
  currency?: string | null;
  status?: string | null;
  payout_method?: string | null;
  method?: string | null;
  reference?: string | null;
  note?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProviderRow = {
  id: string;
  full_name?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
};

type RequestRow = {
  id: string;
  status?: string | null;
  provider_id?: string | null;
  accepted_provider_id?: string | null;
  estimated_fare?: number | null;
  fare?: number | null;
  currency?: string | null;
};

const BLUE = "#0f67ff";
const BG = "#f7fbff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

function money(value?: number | null, currency = "TWD") {
  return `${currency} ${Math.round(Number(value || 0)).toLocaleString()}`;
}

function formatDate(date?: string | null) {
  if (!date) return "No date";
  return new Date(date).toLocaleDateString();
}

function isCompletedTrip(status?: string | null) {
  return ["completed", "done", "finished"].includes(String(status || "").toLowerCase());
}

function isPending(status?: string | null) {
  return ["pending", "requested", "processing", "review"].includes(
    String(status || "pending").toLowerCase()
  );
}

function isPaid(status?: string | null) {
  return ["paid", "completed", "released", "success"].includes(String(status || "").toLowerCase());
}

function isFailed(status?: string | null) {
  return ["failed", "rejected", "cancelled", "canceled"].includes(String(status || "").toLowerCase());
}

function cleanStatus(status?: string | null) {
  const value = String(status || "pending").replace(/_/g, " ");
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function driverName(provider?: ProviderRow) {
  return provider?.full_name || provider?.name || "Driver";
}

function getProviderId(row: PayoutRow) {
  return String(row.provider_id || row.driver_id || "");
}

export default function RideAdminPayouts() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [missingTable, setMissingTable] = useState(false);

  const loadPayouts = useCallback(async () => {
    try {
      setMissingTable(false);

      const [payoutResult, providerResult, requestResult] = await Promise.all([
        supabase.from("transport_payouts_requests").select("*").order("created_at", { ascending: false }).limit(500),
        supabase.from("transport_provider_profiles").select("id,full_name,phone,email").limit(1000),
        supabase
          .from("transport_requests")
          .select("id,status,provider_id,accepted_provider_id,estimated_fare,fare,currency")
          .limit(1000),
      ]);

      if (providerResult.error) throw providerResult.error;
      if (requestResult.error) throw requestResult.error;

      if (payoutResult.error) {
        setMissingTable(true);
        setPayouts([]);
      } else {
        setPayouts((payoutResult.data || []) as PayoutRow[]);
      }

      setProviders((providerResult.data || []) as ProviderRow[]);
      setRequests((requestResult.data || []) as RequestRow[]);
    } catch (e: any) {
      Alert.alert("Payouts error", e?.message || "Failed to load ride payouts.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadPayouts();
  }, [loadPayouts]);

  const providerMap = useMemo(() => {
    const map: Record<string, ProviderRow> = {};
    providers.forEach((p) => {
      map[String(p.id)] = p;
    });
    return map;
  }, [providers]);

  const currency = useMemo(() => {
    return payouts.find((p) => p.currency)?.currency || requests.find((r) => r.currency)?.currency || "TWD";
  }, [payouts, requests]);

  const estimatedDriverBalances = useMemo(() => {
    const map: Record<string, number> = {};

    requests.forEach((request) => {
      if (!isCompletedTrip(request.status)) return;

      const providerId = String(request.accepted_provider_id || request.provider_id || "");
      if (!providerId) return;

      const fare = Number(request.estimated_fare || request.fare || 0);
      const driverShare = fare * 0.8;

      map[providerId] = (map[providerId] || 0) + driverShare;
    });

    payouts.forEach((payout) => {
      if (!isPaid(payout.status)) return;

      const providerId = getProviderId(payout);
      if (!providerId) return;

      map[providerId] = (map[providerId] || 0) - Number(payout.amount || 0);
    });

    return map;
  }, [requests, payouts]);

  const pendingBalanceDrivers = useMemo(() => {
    return Object.entries(estimatedDriverBalances)
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20);
  }, [estimatedDriverBalances]);

  const summary = useMemo(() => {
    const pendingAmount = payouts
      .filter((p) => isPending(p.status))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const paidAmount = payouts
      .filter((p) => isPaid(p.status))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    return {
      total: payouts.length,
      pending: payouts.filter((p) => isPending(p.status)).length,
      paid: payouts.filter((p) => isPaid(p.status)).length,
      failed: payouts.filter((p) => isFailed(p.status)).length,
      pendingAmount,
      paidAmount,
    };
  }, [payouts]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadPayouts();
  }, [loadPayouts]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={BLUE} />
          <Text style={styles.loadingText}>Loading payouts...</Text>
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
          <Text style={styles.title}>Ride Payouts</Text>
          <Text style={styles.subtitle}>Driver payout requests and balances</Text>
        </View>

        <Pressable style={styles.iconBtn} onPress={loadPayouts}>
          <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.grid}>
          <SummaryCard icon="cash-multiple" label="Payouts" value={summary.total} />
          <SummaryCard icon="clock-outline" label="Pending" value={summary.pending} />
          <SummaryCard icon="check-circle-outline" label="Paid" value={summary.paid} />
          <SummaryCard icon="close-circle-outline" label="Failed" value={summary.failed} />
        </View>

        <View style={styles.moneyGrid}>
          <MoneyCard label="Pending Amount" value={money(summary.pendingAmount, currency)} icon="cash-clock" />
          <MoneyCard label="Paid Amount" value={money(summary.paidAmount, currency)} icon="cash-check" />
        </View>

        {missingTable ? (
          <View style={styles.noticeCard}>
            <MaterialCommunityIcons name="database-alert-outline" size={18} color={BLUE} />
            <Text style={styles.noticeText}>
              The table transport_payouts_requests is not created yet. This page is ready, but payout records
              will show after the backend table is added.
            </Text>
          </View>
        ) : null}

        <View style={styles.noticeCard}>
          <MaterialCommunityIcons name="information-outline" size={18} color={BLUE} />
          <Text style={styles.noticeText}>
            Driver payout balance is estimated from completed rides using 80% driver earnings, then
            paid payouts are subtracted.
          </Text>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <MaterialCommunityIcons name="wallet-outline" size={16} color={BLUE} />
            </View>
            <Text style={styles.sectionTitle}>Drivers With Balance</Text>
          </View>

          {pendingBalanceDrivers.length === 0 ? (
            <EmptyText text="No driver balances found." />
          ) : (
            pendingBalanceDrivers.map(([providerId, amount]) => (
              <BalanceCard
                key={providerId}
                provider={providerMap[providerId]}
                amount={amount}
                currency={currency}
              />
            ))
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <MaterialCommunityIcons name="cash-sync" size={16} color={BLUE} />
            </View>
            <Text style={styles.sectionTitle}>Payout Records</Text>
          </View>

          {payouts.length === 0 ? (
            <EmptyText text="No payout records yet." />
          ) : (
            payouts.map((payout) => (
              <PayoutCard
                key={payout.id}
                payout={payout}
                provider={providerMap[getProviderId(payout)]}
              />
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

function MoneyCard({
  icon,
  label,
  value,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.moneyCard}>
      <MaterialCommunityIcons name={icon} size={17} color={BLUE} />
      <View style={{ flex: 1 }}>
        <Text style={styles.moneyLabel}>{label}</Text>
        <Text style={styles.moneyValue}>{value}</Text>
      </View>
    </View>
  );
}

function EmptyText({ text }: { text: string }) {
  return (
    <View style={styles.emptyBox}>
      <MaterialCommunityIcons name="check-circle-outline" size={22} color={BLUE} />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

function BalanceCard({
  provider,
  amount,
  currency,
}: {
  provider?: ProviderRow;
  amount: number;
  currency: string;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.avatar}>
        <MaterialCommunityIcons name="account-tie-outline" size={18} color={BLUE} />
      </View>

      <View style={{ flex: 1 }}>
        <Text style={styles.cardTitle}>{driverName(provider)}</Text>
        <Text style={styles.cardSub}>{provider?.phone || provider?.email || "No contact saved"}</Text>
      </View>

      <View style={styles.amountBox}>
        <Text style={styles.amountText}>{money(amount, currency)}</Text>
        <Text style={styles.amountSub}>Balance</Text>
      </View>
    </View>
  );
}

function PayoutCard({ payout, provider }: { payout: PayoutRow; provider?: ProviderRow }) {
  const status = payout.status || "pending";

  return (
    <View style={styles.payoutCard}>
      <View style={styles.payoutTop}>
        <View style={styles.avatar}>
          <MaterialCommunityIcons name="cash-fast" size={18} color={BLUE} />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{driverName(provider)}</Text>
          <Text style={styles.cardSub}>
            {payout.payout_method || payout.method || "Payout method not saved"} •{" "}
            {formatDate(payout.created_at)}
          </Text>
        </View>

        <View style={isPaid(status) ? styles.paidBadge : isFailed(status) ? styles.failedBadge : styles.pendingBadge}>
          <Text style={isPaid(status) ? styles.paidText : isFailed(status) ? styles.failedText : styles.pendingText}>
            {cleanStatus(status)}
          </Text>
        </View>
      </View>

      <View style={styles.detailRow}>
        <SmallInfo label="Amount" value={money(payout.amount, payout.currency || "TWD")} />
        <SmallInfo label="Reference" value={payout.reference || "Not saved"} />
      </View>

      {payout.note ? <Text style={styles.noteText}>{payout.note}</Text> : null}
    </View>
  );
}

function SmallInfo({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.smallInfo}>
      <Text style={styles.smallLabel}>{label}</Text>
      <Text style={styles.smallValue} numberOfLines={1}>
        {value}
      </Text>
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
  moneyGrid: {
    marginTop: 12,
    gap: 10,
  },
  moneyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  moneyLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: MUTED,
  },
  moneyValue: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: "900",
    color: TEXT,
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
    gap: 8,
    marginBottom: 10,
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
  emptyBox: {
    alignItems: "center",
    paddingVertical: 18,
  },
  emptyText: {
    marginTop: 6,
    fontSize: 10,
    color: MUTED,
    fontWeight: "700",
    textAlign: "center",
  },
  card: {
    marginTop: 8,
    borderRadius: 15,
    padding: 10,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#e5efff",
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  payoutCard: {
    marginTop: 9,
    borderRadius: 15,
    padding: 11,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#e5efff",
  },
  payoutTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardTitle: {
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
  },
  cardSub: {
    marginTop: 2,
    fontSize: 9,
    fontWeight: "700",
    color: MUTED,
  },
  amountBox: {
    alignItems: "flex-end",
  },
  amountText: {
    fontSize: 11,
    fontWeight: "900",
    color: BLUE,
  },
  amountSub: {
    marginTop: 2,
    fontSize: 8,
    fontWeight: "700",
    color: MUTED,
  },
  pendingBadge: {
    backgroundColor: "#fff7ed",
    borderColor: "#fed7aa",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pendingText: {
    fontSize: 9,
    fontWeight: "900",
    color: "#c2410c",
  },
  paidBadge: {
    backgroundColor: "#eff6ff",
    borderColor: "#bfdbfe",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  paidText: {
    fontSize: 9,
    fontWeight: "900",
    color: BLUE,
  },
  failedBadge: {
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  failedText: {
    fontSize: 9,
    fontWeight: "900",
    color: "#b91c1c",
  },
  detailRow: {
    marginTop: 10,
    flexDirection: "row",
    gap: 6,
  },
  smallInfo: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: "#e5efff",
  },
  smallLabel: {
    fontSize: 8,
    fontWeight: "700",
    color: MUTED,
  },
  smallValue: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: "900",
    color: TEXT,
  },
  noteText: {
    marginTop: 8,
    fontSize: 10,
    lineHeight: 15,
    color: MUTED,
    fontWeight: "700",
  },
});