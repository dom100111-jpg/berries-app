import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const COMPANY_CLIENT_SESSION_KEY_PREFIX =
  "berries_marketplace_company_client_session_";

type StoredCompanyClientSession = {
  clientId: string;
  companyId: string;
  email: string;
  clientName: string;
  clientType: string;
  loggedInAt: string;
};

type WorkOrderRow = {
  id: string;
  company_id: string;
  client_id: string;
  assigned_to?: string | null;
  order_number?: string | null;
  order_type?: string | null;
  status?: string | null;
  payment_status?: string | null;
  subtotal?: number | string | null;
  delivery_fee?: number | string | null;
  total_amount?: number | string | null;
  currency?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function getSessionKey(companyId: string) {
  return `${COMPANY_CLIENT_SESSION_KEY_PREFIX}${companyId}`;
}

function buildFallbackOrderNumber(prefix: string, id: string) {
  const clean = String(id || "").replace(/-/g, "").slice(0, 12);
  return `${prefix}-${clean || "ORDER"}`;
}

function StatusBadge({ status }: { status: string }) {
  const safe = String(status || "pending").toLowerCase();

  const tone =
    safe === "completed"
      ? { bg: "#ecfdf5", text: "#166534", border: "#86efac" }
      : safe === "cancelled"
      ? { bg: "#fef2f2", text: "#b91c1c", border: "#fca5a5" }
      : safe === "pending"
      ? { bg: "#fffbeb", text: "#b45309", border: "#fcd34d" }
      : safe === "confirmed"
      ? { bg: "#eef2ff", text: "#3730a3", border: "#c7d2fe" }
      : safe === "processing"
      ? { bg: "#eff6ff", text: "#1d4ed8", border: "#93c5fd" }
      : safe === "ready"
      ? { bg: "#ecfeff", text: "#155e75", border: "#67e8f9" }
      : safe === "out_for_delivery"
      ? { bg: "#faf5ff", text: "#7e22ce", border: "#d8b4fe" }
      : { bg: "#f8fafc", text: "#334155", border: "#cbd5e1" };

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: tone.bg,
          borderColor: tone.border,
        },
      ]}
    >
      <Text style={[styles.badgeText, { color: tone.text }]}>
        {safe.replace(/_/g, " ")}
      </Text>
    </View>
  );
}

function PaymentBadge({ paymentStatus }: { paymentStatus: string }) {
  const safe = String(paymentStatus || "unpaid").toLowerCase();

  const tone =
    safe === "paid"
      ? { bg: "#ecfdf5", text: "#166534", border: "#86efac" }
      : safe === "refunded"
      ? { bg: "#fef2f2", text: "#b91c1c", border: "#fca5a5" }
      : safe === "partial"
      ? { bg: "#fffbeb", text: "#b45309", border: "#fcd34d" }
      : { bg: "#eef2ff", text: "#3730a3", border: "#c7d2fe" };

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: tone.bg,
          borderColor: tone.border,
        },
      ]}
    >
      <Text style={[styles.badgeText, { color: tone.text }]}>
        {safe.replace(/_/g, " ")}
      </Text>
    </View>
  );
}

export default function PrivateClientOrdersScreen() {
  const { companyId } = useLocalSearchParams<{ companyId: string }>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [session, setSession] = useState<StoredCompanyClientSession | null>(null);
  const [orders, setOrders] = useState<WorkOrderRow[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | string>("all");

  const loadData = useCallback(async () => {
    if (!companyId) {
      setErrorText("Missing company id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const rawSession = await AsyncStorage.getItem(getSessionKey(companyId));

      if (!rawSession) {
        setErrorText(
          "No private client session found for this company. Please enter the private company space again."
        );
        setSession(null);
        setOrders([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      let parsedSession: StoredCompanyClientSession | null = null;

      try {
        parsedSession = JSON.parse(rawSession) as StoredCompanyClientSession;
      } catch {
        parsedSession = null;
      }

      if (
        !parsedSession ||
        !parsedSession.clientId ||
        parsedSession.companyId !== companyId
      ) {
        setErrorText(
          "Private client session is invalid for this company. Please log in again through the private space."
        );
        setSession(null);
        setOrders([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setSession(parsedSession);

      const { data, error } = await supabase
        .from("work_orders")
        .select(
          "id, company_id, client_id, assigned_to, order_number, order_type, status, payment_status, subtotal, delivery_fee, total_amount, currency, created_by, created_at, updated_at"
        )
        .eq("company_id", companyId)
        .eq("client_id", parsedSession.clientId)
        .order("created_at", { ascending: false });

      if (error) {
        setErrorText(error.message);
        setOrders([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const orderRows = (data as WorkOrderRow[]) || [];

const orderIds = orderRows.map((o) => o.id).filter(Boolean);

if (orderIds.length > 0) {
  const { data: paymentRows } = await supabase
    .from("payments")
    .select("id, reference_id, payment_status")
    .eq("reference_table", "work_orders")
    .in("reference_id", orderIds);

  const paymentByOrderId: Record<string, string> = {};

  (paymentRows || []).forEach((payment: any) => {
    if (payment.reference_id && payment.payment_status) {
      paymentByOrderId[payment.reference_id] = payment.payment_status;
    }
  });

  const syncedOrders = orderRows.map((order) => {
    const realPaymentStatus = paymentByOrderId[order.id];

    return {
      ...order,
      payment_status:
        realPaymentStatus === "paid"
          ? "paid"
          : order.payment_status || realPaymentStatus || "unpaid",
    };
  });

  setOrders(syncedOrders);
} else {
  setOrders([]);
}
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load private client orders.");
      setOrders([]);
      setLoading(false);
      setRefreshing(false);
    }
  }, [companyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();

    return orders.filter((order) => {
      const safeStatus = String(order.status || "pending").toLowerCase();
      const safePayment = String(order.payment_status || "unpaid").toLowerCase();
      const safeOrderType = String(order.order_type || "pickup").toLowerCase();
      const safeOrderNumber = String(
        order.order_number || buildFallbackOrderNumber("CO", order.id)
      ).toLowerCase();

      if (statusFilter !== "all" && safeStatus !== statusFilter) {
        return false;
      }

      if (!term) return true;

      return (
        safeOrderNumber.includes(term) ||
        safeStatus.includes(term) ||
        safePayment.includes(term) ||
        safeOrderType.includes(term)
      );
    });
  }, [orders, search, statusFilter]);

  const totalOrders = orders.length;
  const pendingCount = orders.filter(
    (item) => String(item.status || "pending").toLowerCase() === "pending"
  ).length;
  const completedCount = orders.filter(
    (item) => String(item.status || "").toLowerCase() === "completed"
  ).length;

  const openOrder = (orderId: string) => {
    router.push({
      pathname: "/marketplace/private-client-order/[orderId]",
      params: { orderId, companyId },
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading your orders...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (companyId) {
              router.replace({
                pathname: "/marketplace/company-private-space/[companyId]",
                params: { companyId },
              });
            } else {
              router.back();
            }
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <Text style={styles.pageTitle}>My Company Orders</Text>
        <Text style={styles.pageSubtitle}>
          Track your private client orders, status updates, and order history.
        </Text>

        <View style={styles.heroCard}>
          <Text style={styles.heroMiniTitle}>PRIVATE CLIENT</Text>
          <Text style={styles.heroTitle}>
            {session?.clientName || "Private Client"}
          </Text>
          <Text style={styles.heroText}>
            {session?.email || "No email"}
          </Text>

          <View style={styles.heroStatsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{totalOrders}</Text>
              <Text style={styles.statLabel}>Orders</Text>
            </View>

            <View style={styles.statBox}>
              <Text style={styles.statValue}>{pendingCount}</Text>
              <Text style={styles.statLabel}>Pending</Text>
            </View>

            <View style={styles.statBox}>
              <Text style={styles.statValue}>{completedCount}</Text>
              <Text style={styles.statLabel}>Completed</Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Order Workspace</Text>

          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by order number or status..."
            placeholderTextColor="#9ca3af"
            style={styles.searchInput}
          />

          <Text style={styles.filterLabel}>STATUS</Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 2 }}
          >
            {(
              [
                "all",
                "pending",
                "confirmed",
                "processing",
                "ready",
                "out_for_delivery",
                "completed",
                "cancelled",
              ] as const
            ).map((item) => {
              const active = statusFilter === item;

              return (
                <Pressable
                  key={item}
                  onPress={() => setStatusFilter(item)}
                  style={[
                    styles.filterChip,
                    active && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {item.replace(/_/g, " ")}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Orders ({filteredOrders.length})</Text>

          {filteredOrders.length === 0 ? (
            <Text style={styles.emptyText}>No private client orders found yet.</Text>
          ) : (
            filteredOrders.map((order, index) => {
              const orderNumber =
                order.order_number || buildFallbackOrderNumber("CO", order.id);
              const status = String(order.status || "pending");
              const paymentStatus = String(order.payment_status || "unpaid");
              const orderType = String(order.order_type || "pickup");
              const totalAmount = Number(order.total_amount || 0);
              const currency = order.currency || "SZL";

              return (
                <View
                  key={order.id}
                  style={[
                    styles.orderRow,
                    index === filteredOrders.length - 1 && {
                      borderBottomWidth: 0,
                      paddingBottom: 2,
                    },
                  ]}
                >
                  <Pressable onPress={() => openOrder(order.id)}>
                    <Text style={styles.orderNumber}>{orderNumber}</Text>

                    <View style={styles.badgeRow}>
                      <StatusBadge status={status} />
                      <PaymentBadge paymentStatus={paymentStatus} />
                    </View>


                    <Text style={styles.openText}>Open Order →</Text>
                  </Pressable>
                </View>
              );
            })
          )}
        </View>

        {!!errorText && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 30,
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "600",
  },
  backButton: {
    alignSelf: "flex-start",
    marginBottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  backButtonText: {
    fontWeight: "800",
    color: "#111827",
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 6,
  },
  pageSubtitle: {
    color: "#6b7280",
    lineHeight: 22,
    marginBottom: 16,
    fontSize: 15,
  },
  heroCard: {
    backgroundColor: "#081534",
    borderRadius: 24,
    padding: 16,
    marginBottom: 14,
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroText: {
    color: "#dbeafe",
    fontSize: 14,
    marginBottom: 14,
  },
  heroStatsRow: {
    flexDirection: "row",
    gap: 10,
  },
  statBox: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 4,
  },
  statLabel: {
    color: "#dbeafe",
    fontSize: 12,
    fontWeight: "700",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 14,
  },
  cardTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 18,
    marginBottom: 12,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: "#fff",
    fontSize: 15,
    color: "#111827",
    marginBottom: 12,
  },
  filterLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#475569",
    marginBottom: 8,
    letterSpacing: 0.7,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#fff",
    marginRight: 10,
  },
  filterChipActive: {
    borderColor: "#081534",
    backgroundColor: "#081534",
  },
  filterChipText: {
    color: "#111827",
    fontWeight: "800",
    textTransform: "capitalize",
  },
  filterChipTextActive: {
    color: "#fff",
  },
 orderRow: {
  paddingVertical: 9,
  borderBottomWidth: 1,
  borderBottomColor: "#eef2f7",
},
 orderNumber: {
  fontSize: 15,
  fontWeight: "900",
  color: "#111827",
  marginBottom: 6,
},
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 8,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {
    fontWeight: "800",
    fontSize: 12,
    textTransform: "capitalize",
  },
  orderMeta: {
    color: "#374151",
    marginBottom: 4,
    fontSize: 14,
  },
  orderDate: {
    color: "#6b7280",
    marginBottom: 8,
    fontSize: 12,
  },
  openText: {
    marginTop: 2,
    color: "#081534",
    fontWeight: "800",
  },
  emptyText: {
    color: "#6b7280",
    fontSize: 15,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 20,
    padding: 16,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    lineHeight: 21,
  },
});