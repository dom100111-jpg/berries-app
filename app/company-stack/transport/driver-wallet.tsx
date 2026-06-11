// app/company-stack/transport/driver-wallet.tsx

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

type ProviderProfileRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  provider_type?: string | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
  service_area?: string | null;
};

type DriverWalletRow = {
  id: string;
  provider_id: string;
  balance: number | string;
};

type TransportRequestRow = {
  id: string;
  accepted_provider_id?: string | null;
  status?: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
  estimated_fare?: number | string | null;
  estimated_currency?: string | null;
  currency?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  completed_at?: string | null;
  created_at?: string | null;
};

type TransportPaymentRow = {
  id: string;
  request_id?: string | null;
  total_amount?: number | string | null;
  driver_amount?: number | string | null;
  admin_amount?: number | string | null;
  owner_amount?: number | string | null;
  currency?: string | null;
  payment_status?: string | null;
  created_at?: string | null;
};

function toNumber(value: any) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function money(value: any, currency?: string | null) {
  return `${currency || ""} ${toNumber(value).toFixed(2)}`;
}

function formatDate(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DriverWalletScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [provider, setProvider] = useState<ProviderProfileRow | null>(null);
  const [wallet, setWallet] = useState<DriverWalletRow | null>(null);
  const [requests, setRequests] = useState<TransportRequestRow[]>([]);
  const [payments, setPayments] = useState<TransportPaymentRow[]>([]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const userId = authData.user?.id;
      if (!userId) {
        router.replace("/auth/login");
        return;
      }

      const { data: providerData, error: providerError } = await supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();

      if (providerError) throw providerError;

      const nextProvider = providerData as ProviderProfileRow | null;
      setProvider(nextProvider);

      if (!nextProvider?.id) {
        setWallet(null);
        setRequests([]);
        setPayments([]);
        return;
      }

      const { data: walletData, error: walletError } = await supabase
        .from("transport_driver_wallets")
        .select("*")
        .eq("provider_id", nextProvider.id)
        .maybeSingle();

      if (walletError) throw walletError;

      setWallet((walletData as DriverWalletRow) || null);

      const { data: requestData, error: requestError } = await supabase
        .from("transport_requests")
        .select("*")
        .eq("accepted_provider_id", nextProvider.id)
        .order("created_at", { ascending: false })
        .limit(50);

      if (requestError) throw requestError;

      const nextRequests = (requestData || []) as TransportRequestRow[];
      setRequests(nextRequests);

      const requestIds = nextRequests.map((item) => item.id);

      if (requestIds.length > 0) {
        const { data: paymentData, error: paymentError } = await supabase
          .from("transport_payments")
          .select("*")
          .in("request_id", requestIds)
          .order("created_at", { ascending: false })
          .limit(50);

        if (paymentError) throw paymentError;

        setPayments((paymentData || []) as TransportPaymentRow[]);
      } else {
        setPayments([]);
      }
    } catch (error: any) {
      Alert.alert("Wallet error", error?.message || "Could not load driver wallet.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const currency = useMemo(() => {
    return (
      payments.find((item) => item.currency)?.currency ||
      requests.find((item) => item.currency)?.currency ||
      requests.find((item) => item.estimated_currency)?.estimated_currency ||
      ""
    );
  }, [payments, requests]);

  const completedRequests = useMemo(() => {
    return requests.filter((item) => item.status === "completed");
  }, [requests]);

  const cardPaidTotal = useMemo(() => {
    return payments
      .filter((item) => item.payment_status === "paid")
      .reduce((sum, item) => sum + toNumber(item.driver_amount), 0);
  }, [payments]);

  const cashTrips = useMemo(() => {
    return requests.filter(
      (item) =>
        item.payment_method === "cash" &&
        (item.status === "completed" || item.payment_status === "cash_collected")
    );
  }, [requests]);

  const cashCollectedTotal = useMemo(() => {
    return cashTrips.reduce((sum, item) => sum + toNumber(item.estimated_fare), 0);
  }, [cashTrips]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#3556a8" />
        <Text style={styles.loadingText}>Loading driver wallet...</Text>
      </SafeAreaView>
    );
  }

  if (!provider) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={styles.backArrow}>‹</Text>
          </Pressable>

          <Text style={styles.headerTitle}>Driver Wallet</Text>
          <Text style={styles.emptyText}>
            You do not have a transport provider profile yet.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircle1} />
      <View style={styles.bgCircle2} />

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={styles.backArrow}>‹</Text>
          </Pressable>

          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>Driver Wallet</Text>
            <Text style={styles.headerSub}>
              {provider.full_name || "Transport provider"}
            </Text>
          </View>
        </View>

        <View style={styles.statusCard}>
          <Text style={styles.statusTitle}>
            {provider.verification_status === "approved"
              ? "Approved driver"
              : "Not approved yet"}
          </Text>
          <Text style={styles.statusText}>
            Jobs: {provider.can_receive_jobs ? "Allowed" : "Blocked"}
          </Text>
        </View>

        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>Available balance</Text>
          <Text style={styles.balanceAmount}>
            {money(wallet?.balance || 0, currency)}
          </Text>
          <Text style={styles.balanceSub}>
            This is the driver wallet balance after Berries payment splits.
          </Text>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Card paid</Text>
            <Text style={styles.summaryValue}>{money(cardPaidTotal, currency)}</Text>
          </View>

          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Cash trips</Text>
            <Text style={styles.summaryValue}>
              {money(cashCollectedTotal, currency)}
            </Text>
          </View>

          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Completed</Text>
            <Text style={styles.summaryValue}>{completedRequests.length}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Cash settlement note</Text>

        <View style={styles.noteCard}>
          <Text style={styles.noteText}>
            If a customer pays cash, the app records the expected fare. The
            driver keeps their driver portion, then settles the Berries/admin
            portion according to the country payment rules.
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Recent driver payments</Text>

        {payments.length === 0 ? (
          <Text style={styles.emptyText}>No payment records yet.</Text>
        ) : (
          payments.map((payment) => (
            <View key={payment.id} style={styles.paymentCard}>
              <View style={styles.paymentTop}>
                <Text style={styles.paymentAmount}>
                  {money(payment.driver_amount, payment.currency)}
                </Text>

                <View style={styles.statusPill}>
                  <Text style={styles.statusPillText}>
                    {payment.payment_status || "pending"}
                  </Text>
                </View>
              </View>

              <Text style={styles.paymentSub}>
                Total fare: {money(payment.total_amount, payment.currency)}
              </Text>

              <Text style={styles.paymentSub}>
                Admin: {money(payment.admin_amount, payment.currency)} • Berries:{" "}
                {money(payment.owner_amount, payment.currency)}
              </Text>

              <Text style={styles.dateText}>{formatDate(payment.created_at)}</Text>
            </View>
          ))
        )}

        <Text style={styles.sectionTitle}>Recent accepted rides</Text>

        {requests.length === 0 ? (
          <Text style={styles.emptyText}>No accepted rides yet.</Text>
        ) : (
          requests.map((request) => (
            <View key={request.id} style={styles.rideCard}>
              <View style={styles.paymentTop}>
                <Text style={styles.rideTitle}>
                  {money(
                    request.estimated_fare,
                    request.currency || request.estimated_currency
                  )}
                </Text>

                <View style={styles.statusPill}>
                  <Text style={styles.statusPillText}>
                    {request.status || "open"}
                  </Text>
                </View>
              </View>

              <Text style={styles.rideText}>
                Pickup: {request.pickup_address || "Not added"}
              </Text>

              <Text style={styles.rideText}>
                Drop-off: {request.dropoff_address || "Not added"}
              </Text>

              <Text style={styles.paymentSub}>
                Payment: {request.payment_method || "not selected"} •{" "}
                {request.payment_status || "pending"}
              </Text>

              <Text style={styles.dateText}>{formatDate(request.created_at)}</Text>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },

  center: {
    flex: 1,
    backgroundColor: "#f7fbff",
    alignItems: "center",
    justifyContent: "center",
  },

  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
  },

  bgCircle1: {
    position: "absolute",
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(191,219,254,0.26)",
    top: -70,
    right: -80,
  },

  bgCircle2: {
    position: "absolute",
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "rgba(147,197,253,0.16)",
    bottom: 90,
    left: -80,
  },

  container: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 42,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },

  backArrow: {
    fontSize: 24,
    color: "#1e293b",
    fontWeight: "400",
    marginRight: 12,
  },

  headerText: {
    flex: 1,
  },

  headerTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
  },

  headerSub: {
    marginTop: 2,
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
  },

  statusCard: {
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    padding: 12,
    marginBottom: 12,
  },

  statusTitle: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
  },

  statusText: {
    marginTop: 4,
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
  },

  balanceCard: {
    borderRadius: 24,
    backgroundColor: "#3556a8",
    padding: 18,
    marginBottom: 14,
  },

  balanceLabel: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase",
  },

  balanceAmount: {
    marginTop: 8,
    color: "#ffffff",
    fontSize: 30,
    fontWeight: "900",
  },

  balanceSub: {
    marginTop: 8,
    color: "rgba(255,255,255,0.82)",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
  },

  summaryRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 18,
  },

  summaryCard: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    padding: 12,
  },

  summaryLabel: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
  },

  summaryValue: {
    marginTop: 6,
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
  },

  sectionTitle: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
    marginTop: 18,
    marginBottom: 8,
  },

  noteCard: {
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.3)",
    padding: 12,
  },

  noteText: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
  },

  paymentCard: {
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.3)",
    padding: 12,
    marginBottom: 8,
  },

  paymentTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  paymentAmount: {
    color: "#166534",
    fontSize: 15,
    fontWeight: "900",
  },

  paymentSub: {
    marginTop: 5,
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 16,
  },

  statusPill: {
    backgroundColor: "#e0edff",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },

  statusPillText: {
    color: "#3556a8",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
  },

  dateText: {
    marginTop: 6,
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "700",
  },

  rideCard: {
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.3)",
    padding: 12,
    marginBottom: 8,
  },

  rideTitle: {
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "900",
  },

  rideText: {
    marginTop: 5,
    color: "#475569",
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 16,
  },

  emptyText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
    paddingVertical: 10,
  },
});