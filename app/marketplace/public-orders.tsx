import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

type PublicOrderRow = {
  id: string;
  user_id?: string | null;
  buyer_profile_id?: string | null;
  company_id?: string | null;
  product_id?: string | null;
  product_title?: string | null;
  quantity?: number | string | null;
  price_at_time?: number | string | null;
  subtotal?: number | string | null;
  delivery_fee?: number | string | null;
  pickup_fee?: number | string | null;
  total_amount?: number | string | null;
  currency?: string | null;
  order_status?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
  order_kind?: string | null;
  assigned_to?: string | null;
  order_number?: string | null;
  order_type?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type CompanyRow = {
  id: string;
  name: string;
  code?: string | null;
};

type BuyerProfileRow = {
  id: string;
  user_id?: string | null;
  display_name?: string | null;
};

type PublicOrderDisplayRow = {
  order: PublicOrderRow;
  company: CompanyRow | null;
};

function buildFallbackOrderNumber(id: string) {
  const clean = String(id || "").replace(/-/g, "").slice(0, 12);
  return `IND-${clean || "ORDER"}`;
}

function prettyStatus(value?: string | null) {
  return String(value || "pending").replace(/_/g, " ");
}

function formatMoney(value?: number | string | null, currency?: string | null) {
  const numeric = Number(value || 0);
  return `${currency || "SZL"} ${Number.isFinite(numeric) ? numeric.toFixed(2) : "0.00"}`;
}

function StatusText({
  label,
  value,
}: {
  label: string;
  value?: string | null;
}) {
  const safe = prettyStatus(value);

  return (
    <Text style={styles.statusText}>
      <Text style={styles.statusLabel}>{label}: </Text>
      {safe}
    </Text>
  );
}

export default function PublicOrdersScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [rows, setRows] = useState<PublicOrderDisplayRow[]>([]);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      const user = authData.user;

      if (authError || !user) {
        setErrorText("Please login first.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: buyerRow, error: buyerError } = await supabase
        .from("buyer_profiles")
        .select("id, user_id, display_name")
        .eq("user_id", user.id)
        .maybeSingle();

      if (buyerError) {
        setErrorText(buyerError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setBuyerProfile((buyerRow as BuyerProfileRow) || null);

      const { data: orderRows, error: orderError } = await supabase
        .from("public_orders")
        .select(
          "id, user_id, buyer_profile_id, company_id, product_id, product_title, quantity, price_at_time, subtotal, delivery_fee, pickup_fee, total_amount, currency, order_status, payment_status, payment_method, order_kind, assigned_to, order_number, order_type, created_by, created_at, updated_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (orderError) {
        setErrorText(orderError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeOrders = (orderRows as PublicOrderRow[]) ?? [];

      if (safeOrders.length === 0) {
        setRows([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const companyIds = [
        ...new Set(safeOrders.map((item) => item.company_id).filter(Boolean)),
      ] as string[];

      const companyMap = new Map<string, CompanyRow>();

      if (companyIds.length > 0) {
        const { data: companyRows, error: companyError } = await supabase
          .from("companies")
          .select("id, name, code")
          .in("id", companyIds);

        if (companyError) {
          setErrorText(companyError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        for (const company of (companyRows as CompanyRow[]) ?? []) {
          companyMap.set(company.id, company);
        }
      }

      setRows(
        safeOrders.map((order) => ({
          order,
          company: order.company_id ? companyMap.get(order.company_id) || null : null,
        }))
      );

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Something went wrong.");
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

  const totalOrders = useMemo(() => rows.length, [rows]);

  const totalAmount = useMemo(() => {
    return rows.reduce((sum, row) => {
      const explicitTotal = Number(row.order.total_amount || 0);
      if (explicitTotal > 0) return sum + explicitTotal;

      const qty = Number(row.order.quantity || 0);
      const price = Number(row.order.price_at_time || 0);
      return sum + qty * price;
    }, 0);
  }, [rows]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading orders...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.stickyTop}>
        <View style={styles.topRow}>
          <Pressable onPress={() => router.replace("/marketplace/company-market")}>
            <Text style={styles.backText}>‹</Text>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Orders</Text>
            <Text style={styles.subTitle}>
              {buyerProfile?.display_name || "Buyer"} · {totalOrders} order
              {totalOrders === 1 ? "" : "s"}
            </Text>
          </View>

          <Pressable onPress={() => router.replace("/marketplace/public-cart")}>
            <Text style={styles.cartText}>Cart</Text>
          </Pressable>
        </View>

        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>SZL {totalAmount.toFixed(2)}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {rows.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>No orders yet</Text>
            <Text style={styles.emptyText}>
              Your individual company-market orders will show here.
            </Text>
          </View>
        ) : (
          rows.map((row) => {
            const order = row.order;
            const quantity = Number(order.quantity || 0);
            const unitPrice = Number(order.price_at_time || 0);
            const total =
              Number(order.total_amount || 0) > 0
                ? Number(order.total_amount || 0)
                : quantity * unitPrice;

            return (
              <Pressable
                key={order.id}
                style={styles.orderRow}
                onPress={() =>
                  router.push({
                    pathname: "/marketplace/public-orders/[orderId]",
                    params: { orderId: order.id },
                  })
                }
              >
                <View style={styles.orderTopRow}>
                  <Text style={styles.orderNumber} numberOfLines={1}>
                    {order.order_number || buildFallbackOrderNumber(order.id)}
                  </Text>

                  <Text style={styles.orderKind}>{order.order_kind || "IND"}</Text>
                </View>

                <Text style={styles.productTitle} numberOfLines={1}>
                  {order.product_title || "Unnamed Product"}
                </Text>

                <Text style={styles.companyText} numberOfLines={1}>
                  {row.company?.name || "Unknown Company"}
                </Text>

                <View style={styles.detailLine} />

                <View style={styles.twoColumnRow}>
                  <Text style={styles.smallText}>Qty {quantity}</Text>
                  <Text style={styles.smallText}>
                    {formatMoney(unitPrice, order.currency)} each
                  </Text>
                </View>

                <View style={styles.twoColumnRow}>
                  <Text style={styles.totalText}>{formatMoney(total, order.currency)}</Text>
                  <Text style={styles.smallText}>{prettyStatus(order.order_type)}</Text>
                </View>

                <View style={styles.statusRow}>
                  <StatusText label="Order" value={order.order_status} />
                  <StatusText label="Pay" value={order.payment_status} />
                </View>

                <View style={styles.twoColumnRow}>
                  <Text style={styles.smallText}>
                    {order.payment_method ? prettyStatus(order.payment_method) : "payment"}
                  </Text>

                  <Text style={styles.openText}>Open ›</Text>
                </View>

                {!!order.created_at ? (
                  <Text style={styles.dateText}>
                    {new Date(order.created_at).toLocaleString()}
                  </Text>
                ) : null}
              </Pressable>
            );
          })
        )}

        {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#eef6ff",
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  stickyTop: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: "#eef6ff",
    borderBottomWidth: 1,
    borderBottomColor: "#dbeafe",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  backText: {
    fontSize: 34,
    fontWeight: "900",
    color: "#081534",
    marginRight: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: "900",
    color: "#081534",
  },
  subTitle: {
    color: "#64748b",
    fontWeight: "700",
    marginTop: 2,
  },
  cartText: {
    color: "#081534",
    fontWeight: "900",
  },
  totalRow: {
    marginTop: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#64748b",
  },
  totalValue: {
    fontSize: 22,
    fontWeight: "900",
    color: "#081534",
  },
  scrollContent: {
    paddingBottom: 36,
  },
  emptyWrap: {
    paddingHorizontal: 18,
    paddingTop: 28,
  },
  emptyTitle: {
    color: "#081534",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 6,
  },
  emptyText: {
    color: "#64748b",
    fontWeight: "700",
    lineHeight: 21,
  },
  orderRow: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#dbeafe",
  },
  orderTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  orderNumber: {
    flex: 1,
    color: "#081534",
    fontSize: 16,
    fontWeight: "900",
    marginRight: 10,
  },
  orderKind: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "900",
  },
  productTitle: {
    color: "#081534",
    fontSize: 15,
    fontWeight: "900",
    marginTop: 8,
  },
  companyText: {
    color: "#64748b",
    fontWeight: "700",
    marginTop: 4,
  },
  detailLine: {
    height: 1,
    backgroundColor: "#dbeafe",
    marginVertical: 12,
  },
  twoColumnRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  smallText: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 13,
    textTransform: "capitalize",
  },
  totalText: {
    color: "#081534",
    fontSize: 16,
    fontWeight: "900",
  },
  statusRow: {
    marginTop: 10,
    flexDirection: "row",
    gap: 14,
    flexWrap: "wrap",
  },
  statusText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  statusLabel: {
    color: "#081534",
    fontWeight: "900",
  },
  openText: {
    marginTop: 10,
    color: "#081534",
    fontWeight: "900",
  },
  dateText: {
    marginTop: 8,
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: "700",
  },
  errorText: {
    color: "#b91c1c",
    fontWeight: "800",
    marginHorizontal: 18,
    marginTop: 14,
  },
});