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

type WorkOrderItemRow = {
  id: string;
  order_id: string;
  company_id?: string | null;
  client_id?: string | null;
  product_id?: string | null;
  product_name?: string | null;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  total_price?: number | string | null;
  currency?: string | null;
  created_at?: string | null;
};

type CompanyRow = {
  id: string;
  name: string;
  code?: string | null;
  description?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type ShipmentRow = {
  id: string;
  order_id?: string | null;
  tracking_code?: string | null;
  delivery_status?: string | null;
  current_status?: string | null;
};

function getSessionKey(companyId: string) {
  return `${COMPANY_CLIENT_SESSION_KEY_PREFIX}${companyId}`;
}

function buildFallbackOrderNumber(prefix: string, id: string) {
  const clean = String(id || "").replace(/-/g, "").slice(0, 12);
  return `${prefix}-${clean || "ORDER"}`;
}

function formatMoney(value?: string | number | null, currency?: string | null) {
  const num = Number(value || 0);
  return `${currency || "SZL"} ${num.toFixed(2)}`;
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

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function LabelValue({
  label,
  value,
}: {
  label: string;
  value?: string | number | null;
}) {
  const safe =
    value === null || value === undefined || String(value).trim() === ""
      ? "—"
      : String(value);

  return (
    <Text style={styles.labelValue}>
      <Text style={styles.label}>{label}: </Text>
      {safe}
    </Text>
  );
}

export default function PrivateClientOrderDetailScreen() {
  const { orderId, companyId, from, clientId } = useLocalSearchParams<{
    orderId: string;
    companyId?: string;
    from?: string;
    clientId?: string;
  }>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [session, setSession] = useState<StoredCompanyClientSession | null>(null);
  const [order, setOrder] = useState<WorkOrderRow | null>(null);
  const [items, setItems] = useState<WorkOrderItemRow[]>([]);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [handler, setHandler] = useState<ProfileRow | null>(null);

  const [shipment, setShipment] = useState<ShipmentRow | null>(null);

  const loadData = useCallback(async () => {
    if (!orderId) {
      setErrorText("Missing order id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      let savedSession: StoredCompanyClientSession | null = null;

      if (companyId) {
        const rawSession = await AsyncStorage.getItem(getSessionKey(companyId));
        if (rawSession) {
          try {
            savedSession = JSON.parse(rawSession) as StoredCompanyClientSession;
          } catch {
            savedSession = null;
          }
        }
      }

      setSession(savedSession);

      const { data: orderRow, error: orderError } = await supabase
        .from("work_orders")
        .select(
          "id, company_id, client_id, assigned_to, order_number, order_type, status, payment_status, subtotal, delivery_fee, total_amount, currency, created_by, created_at, updated_at"
        )
        .eq("id", orderId)
        .maybeSingle();

      if (orderError) {
        setErrorText(orderError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!orderRow) {
        setErrorText("Order not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeOrder = orderRow as WorkOrderRow;
      setOrder(safeOrder);

      const { data: shipmentRow } = await supabase
  .from("shipments")
  .select("id, order_id, tracking_code, delivery_status, current_status")
  .eq("order_id", safeOrder.id)
  .order("created_at", { ascending: false })
  .limit(1)
  .maybeSingle();

setShipment((shipmentRow as ShipmentRow) || null);

      if (savedSession?.clientId && safeOrder.client_id !== savedSession.clientId) {
        setErrorText("This order does not belong to the current private client session.");
      }

      const { data: itemRows, error: itemsError } = await supabase
        .from("work_order_items")
        .select(
          "id, order_id, company_id, client_id, product_id, product_name, quantity, unit_price, total_price, currency, created_at"
        )
        .eq("order_id", safeOrder.id)
        .order("created_at", { ascending: true });

      if (itemsError) {
        setErrorText(itemsError.message);
        setItems([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setItems((itemRows as WorkOrderItemRow[]) || []);

      const { data: companyRow } = await supabase
        .from("companies")
        .select("id, name, code, description")
        .eq("id", safeOrder.company_id)
        .maybeSingle();

      setCompany((companyRow as CompanyRow) || null);

      if (safeOrder.assigned_to) {
        const { data: profileRow } = await supabase
          .from("profiles")
          .select("id, full_name")
          .eq("id", safeOrder.assigned_to)
          .maybeSingle();

        setHandler((profileRow as ProfileRow) || null);
      } else {
        setHandler(null);
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load order.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [orderId, companyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const handleBack = useCallback(() => {
    if (from === "company-checkout" && clientId) {
      router.replace({
        pathname: "/company-stack/checkout/[clientId]",
        params: { clientId },
      });
      return;
    }

    if (order?.company_id) {
      router.replace({
        pathname: "/marketplace/private-client-orders/[companyId]",
        params: { companyId: order.company_id },
      });
      return;
    }

    if (companyId) {
      router.replace({
        pathname: "/marketplace/private-client-orders/[companyId]",
        params: { companyId },
      });
      return;
    }

    router.back();
  }, [from, clientId, order?.company_id, companyId]);

  const orderNumber = useMemo(() => {
    if (!order) return "—";
    return order.order_number || buildFallbackOrderNumber("CO", order.id);
  }, [order]);

  const subtotalText = useMemo(() => {
    if (!order) return "—";
    return formatMoney(order.subtotal, order.currency);
  }, [order]);

  const deliveryText = useMemo(() => {
    if (!order) return "—";
    return formatMoney(order.delivery_fee, order.currency);
  }, [order]);

  const totalText = useMemo(() => {
    if (!order) return "—";
    return formatMoney(order.total_amount, order.currency);
  }, [order]);

  const totalUnits = useMemo(() => {
    return items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  }, [items]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading order...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Order not found</Text>
          {!!errorText && <Text style={styles.errorText}>{errorText}</Text>}

          <Pressable style={styles.backButton} onPress={handleBack}>
            <Text style={styles.backButtonText}>Go Back</Text>
          </Pressable>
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
        <Pressable onPress={handleBack} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <Text style={styles.pageTitle}>Order Detail</Text>
        <Text style={styles.pageSubtitle}>
          View status updates, item details, and company handling progress.
        </Text>

        <View style={styles.heroCard}>
          <Text style={styles.heroMiniTitle}>PRIVATE CLIENT ORDER</Text>
          <Text style={styles.heroTitle}>{orderNumber}</Text>

          <View style={styles.badgeRow}>
            <StatusBadge status={String(order.status || "pending")} />
            <PaymentBadge paymentStatus={String(order.payment_status || "unpaid")} />
          </View>
        </View>

        <Card title="Delivery">
  {shipment ? (
    <>
      <LabelValue label="Tracking Code" value={shipment.tracking_code || "—"} />
      <LabelValue
        label="Delivery Status"
        value={shipment.delivery_status || shipment.current_status || "created"}
      />

      <View style={styles.deliveryActionRow}>
        <Pressable
          onPress={() =>
            router.push({
              pathname: "/company-stack/delivery-track",
              params: {
                shipmentId: shipment.id,
                deliveryId: shipment.id,
                orderId: order.id,
                trackingCode: shipment.tracking_code || "",
              },
            })
          }
          style={styles.deliveryActionButton}
        >
          <Text style={styles.deliveryActionText}>Track</Text>
        </Pressable>

        <Pressable
          onPress={() =>
            router.push({
              pathname: "/company-stack/delivery-chat",
              params: {
                shipmentId: shipment.id,
                deliveryId: shipment.id,
              },
            })
          }
          style={styles.deliveryActionButtonLight}
        >
          <Text style={styles.deliveryActionTextDark}>Chat</Text>
        </Pressable>

        <Pressable
          onPress={() =>
            router.push({
              pathname: "/company-stack/delivery-proof",
              params: {
                shipmentId: shipment.id,
                deliveryId: shipment.id,
              },
            })
          }
          style={styles.deliveryActionButtonLight}
        >
          <Text style={styles.deliveryActionTextDark}>Confirm</Text>
        </Pressable>
      </View>
    </>
  ) : (
    <Text style={styles.emptyText}>
      Delivery has not been created by the selling company yet.
    </Text>
  )}
</Card>

        <Card title="Order Information">
          <LabelValue label="Order Number" value={orderNumber} />
          <LabelValue label="Order Type" value={order.order_type || "pickup"} />
          <LabelValue label="Status" value={order.status || "pending"} />
          <LabelValue
            label="Payment Status"
            value={order.payment_status || "unpaid"}
          />
          <LabelValue label="Items" value={items.length} />
          <LabelValue label="Total Units" value={totalUnits} />
          <LabelValue
            label="Created"
            value={
              order.created_at ? new Date(order.created_at).toLocaleString() : "—"
            }
          />
          <LabelValue
            label="Updated"
            value={
              order.updated_at ? new Date(order.updated_at).toLocaleString() : "—"
            }
          />
        </Card>

        <Card title="Company Handling">
          <LabelValue label="Company" value={company?.name || "—"} />
          <LabelValue label="Company Code" value={company?.code || "—"} />
          <LabelValue label="Handler" value={handler?.full_name || "Unassigned"} />
          <Text style={styles.sectionText}>
            {String(order.status || "pending").toLowerCase() === "pending"
              ? "Your order was received and is waiting for the company team to start processing."
              : String(order.status || "").toLowerCase() === "confirmed"
              ? "Your order was confirmed by the company."
              : String(order.status || "").toLowerCase() === "processing"
              ? "Your order is currently being prepared."
              : String(order.status || "").toLowerCase() === "ready"
              ? "Your order is ready."
              : String(order.status || "").toLowerCase() === "out_for_delivery"
              ? "Your order is on the way."
              : String(order.status || "").toLowerCase() === "completed"
              ? "Your order was completed successfully."
              : String(order.status || "").toLowerCase() === "cancelled"
              ? "This order was cancelled."
              : "The company is updating this order."}
          </Text>
        </Card>

        <Card title={`Order Items (${items.length})`}>
          {items.length === 0 ? (
            <Text style={styles.emptyText}>No order items found.</Text>
          ) : (
            items.map((item, index) => (
              <View
                key={item.id}
                style={[
                  styles.itemRow,
                  index === items.length - 1 && {
                    borderBottomWidth: 0,
                    paddingBottom: 0,
                  },
                ]}
              >
                <Text style={styles.itemTitle}>
                  {item.product_name || "Product"}
                </Text>

                <Text style={styles.itemMeta}>
                  Qty: {Number(item.quantity || 0)}
                </Text>

                <Text style={styles.itemMeta}>
                  Unit Price: {formatMoney(item.unit_price, item.currency || order.currency)}
                </Text>

                <Text style={styles.itemMeta}>
                  Total: {formatMoney(item.total_price, item.currency || order.currency)}
                </Text>
              </View>
            ))
          )}
        </Card>

        <Card title="Totals">
          <LabelValue label="Subtotal" value={subtotalText} />
          <LabelValue label="Delivery Fee" value={deliveryText} />
          <LabelValue label="Grand Total" value={totalText} />
        </Card>

        <Card title="Client Session">
          <LabelValue label="Client Name" value={session?.clientName || "—"} />
          <LabelValue label="Email" value={session?.email || "—"} />
          <LabelValue label="Client Type" value={session?.clientType || "—"} />
        </Card>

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
    color: "#6b7280",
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
    marginBottom: 10,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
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
  labelValue: {
    color: "#374151",
    marginBottom: 8,
    lineHeight: 22,
  },
  label: {
    color: "#111827",
    fontWeight: "800",
  },
  sectionText: {
    color: "#475569",
    lineHeight: 22,
    marginTop: 10,
  },
  itemRow: {
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eef2f7",
  },
  itemTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 16,
    marginBottom: 8,
  },
  itemMeta: {
    color: "#475569",
    fontSize: 14,
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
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
  deliveryActionRow: {
  flexDirection: "row",
  gap: 8,
  marginTop: 10,
},
deliveryActionButton: {
  flex: 1,
  backgroundColor: "#081534",
  borderRadius: 14,
  paddingVertical: 11,
  alignItems: "center",
},
deliveryActionButtonLight: {
  flex: 1,
  backgroundColor: "#ffffff",
  borderWidth: 1,
  borderColor: "#c9dcff",
  borderRadius: 14,
  paddingVertical: 11,
  alignItems: "center",
},
deliveryActionText: {
  color: "#ffffff",
  fontWeight: "900",
  fontSize: 12,
},
deliveryActionTextDark: {
  color: "#081534",
  fontWeight: "900",
  fontSize: 12,
},
});