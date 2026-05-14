import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type CompanyRow = {
  id: string;
  company_name?: string | null;
  name?: string | null;
  code?: string | null;
  description?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
};

type WorkOrderRow = {
  id: string;
  company_id: string;
  client_id: string;
  assigned_to?: string | null;
  order_number?: string | null;
  order_type: "pickup" | "delivery";
  status:
    | "pending"
    | "confirmed"
    | "processing"
    | "ready"
    | "out_for_delivery"
    | "completed"
    | "cancelled";
  payment_status: "unpaid" | "partial" | "paid" | "refunded";
  subtotal: number | string;
  delivery_fee: number | string;
  total_amount: number | string;
  currency?: string | null;
  customer_note?: string | null;
  pickup_note?: string | null;
  delivery_address?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type WorkOrderItemRow = {
  id: string;
  order_id: string;
  product_id: string;
  quantity: number | string;
  unit_price: number | string;
  total_price: number | string;
};

type WorkProductRow = {
  id: string;
  name: string;
  product_type?: string | null;
  unit_name?: string | null;
};

type ClientRow = {
  id: string;
  display_name?: string | null;
  company_name?: string | null;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
  contact_person?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "#fff",
        borderRadius: 24,
        padding: 20,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 16,
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#111827",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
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
  const safeValue =
    value === null || value === undefined || String(value).trim() === ""
      ? "—"
      : String(value);

  return (
    <Text style={{ color: "#374151", marginBottom: 6, lineHeight: 22 }}>
      <Text style={{ fontWeight: "800", color: "#111827" }}>{label}: </Text>
      {safeValue}
    </Text>
  );
}

export default function ReceiptScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();

  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [order, setOrder] = useState<WorkOrderRow | null>(null);
  const [client, setClient] = useState<ClientRow | null>(null);
  const [handler, setHandler] = useState<ProfileRow | null>(null);
  const [creator, setCreator] = useState<ProfileRow | null>(null);
  const [items, setItems] = useState<WorkOrderItemRow[]>([]);
  const [productsById, setProductsById] = useState<Record<string, WorkProductRow>>(
    {}
  );

  const loadData = async () => {
    if (!orderId) {
      setErrorText("Missing order id.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        setLoading(false);
        return;
      }

      const uid = authData.user.id;
      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let membershipQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1);

      if (savedCompanyId) {
        membershipQuery = membershipQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRow, error: memberError } =
        await membershipQuery.maybeSingle();

      if (memberError || !memberRow) {
        setErrorText(memberError?.message || "No active company membership found.");
        setLoading(false);
        return;
      }

      const safeMembership = memberRow as CompanyMemberRow;

      const { data: companyRow } = await supabase
        .from("companies")
        .select(
          "id, company_name, name, code, description, email, phone, address, city, country"
        )
        .eq("id", safeMembership.company_id)
        .maybeSingle();

      setCompany((companyRow as CompanyRow) || null);

      const { data: orderRow, error: orderError } = await supabase
        .from("work_orders")
        .select(
          "id, company_id, client_id, assigned_to, order_number, order_type, status, payment_status, subtotal, delivery_fee, total_amount, currency, customer_note, pickup_note, delivery_address, created_by, created_at, updated_at"
        )
        .eq("id", orderId)
        .eq("company_id", safeMembership.company_id)
        .maybeSingle();

      if (orderError) {
        setErrorText(orderError.message);
        setLoading(false);
        return;
      }

      if (!orderRow) {
        setErrorText("Order not found.");
        setLoading(false);
        return;
      }

      const safeOrder = orderRow as WorkOrderRow;
      setOrder(safeOrder);

      const { data: clientRow } = await supabase
        .from("work_clients")
        .select(
          "id, display_name, company_name, full_name, phone, email, address, city, country, contact_person"
        )
        .eq("id", safeOrder.client_id)
        .maybeSingle();

      setClient((clientRow as ClientRow) || null);

      const profileIds = [safeOrder.assigned_to, safeOrder.created_by].filter(
        Boolean
      ) as string[];

      if (profileIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) ?? []) {
          map[row.id] = row;
        }

        setHandler(
          safeOrder.assigned_to ? map[safeOrder.assigned_to] || null : null
        );
        setCreator(safeOrder.created_by ? map[safeOrder.created_by] || null : null);
      } else {
        setHandler(null);
        setCreator(null);
      }

      const { data: itemRows, error: itemError } = await supabase
        .from("work_order_items")
        .select("id, order_id, product_id, quantity, unit_price, total_price")
        .eq("order_id", safeOrder.id)
        .order("id", { ascending: true });

      if (itemError) {
        setErrorText(itemError.message);
        setLoading(false);
        return;
      }

      const safeItems = (itemRows as WorkOrderItemRow[]) ?? [];
      setItems(safeItems);

      const productIds = [
        ...new Set(safeItems.map((item) => item.product_id).filter(Boolean)),
      ] as string[];

      if (productIds.length > 0) {
        const { data: productRows } = await supabase
          .from("work_products")
          .select("id, name, product_type, unit_name")
          .in("id", productIds);

        const productMap: Record<string, WorkProductRow> = {};
        for (const row of (productRows as WorkProductRow[]) ?? []) {
          productMap[row.id] = row;
        }
        setProductsById(productMap);
      } else {
        setProductsById({});
      }

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [orderId]);

  const companyName = company?.company_name || company?.name || "Company";

  const clientName =
    client?.display_name ||
    client?.company_name ||
    client?.full_name ||
    "Unknown Client";

  const subtotalValue = Number(order?.subtotal || 0);
  const deliveryFeeValue = Number(order?.delivery_fee || 0);
  const totalValue = Number(order?.total_amount || 0);
  const currency = order?.currency || "SZL";

  const receiptDate = useMemo(() => {
    if (!order?.updated_at && !order?.created_at) return "—";
    try {
      return new Date(order?.updated_at || order?.created_at || "").toLocaleString();
    } catch {
      return order?.updated_at || order?.created_at || "—";
    }
  }, [order?.updated_at, order?.created_at]);

  const receiptNumber = useMemo(() => {
    if (!order) return "—";
    return `RCT-${order.order_number || order.id.slice(0, 8).toUpperCase()}`;
  }, [order]);

  const paymentLabel = useMemo(() => {
    if (!order) return "Payment not set";
    if (order.payment_status === "paid") return "Paid";
    if (order.payment_status === "partial") return "Partially Paid";
    if (order.payment_status === "refunded") return "Refunded";
    return "Unpaid";
  }, [order]);

  if (loading) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "#f3f4f6" }}
      >
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading receipt...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "#f3f4f6" }}
      >
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Text
            style={{
              fontSize: 20,
              fontWeight: "900",
              color: "#111827",
              marginBottom: 10,
            }}
          >
            Receipt not found
          </Text>

          {!!errorText && (
            <Text style={{ color: "#7f1d1d", textAlign: "center", marginBottom: 16 }}>
              {errorText}
            </Text>
          )}

          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/order");
            }}
            style={{
              backgroundColor: "#081534",
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderRadius: 14,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900" }}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: "#f3f4f6" }}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 20,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 16,
            gap: 12,
          }}
        >
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else {
                router.replace({
                  pathname: "/company-stack/order/[orderId]",
                  params: { orderId: order.id },
                });
              }
            }}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 14,
              backgroundColor: "#fff",
              borderWidth: 1,
              borderColor: "#e5e7eb",
            }}
          >
            <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
          </Pressable>

          <View
            style={{
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 14,
              backgroundColor:
                order.payment_status === "paid"
                  ? "#16a34a"
                  : order.payment_status === "partial"
                  ? "#d97706"
                  : order.payment_status === "refunded"
                  ? "#dc2626"
                  : "#64748b",
            }}
          >
            <Text style={{ fontWeight: "800", color: "#fff" }}>{paymentLabel}</Text>
          </View>
        </View>

        <Text
          style={{
            fontSize: 34,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Receipt
        </Text>

        <Text
          style={{
            fontSize: 16,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Payment receipt for the selected order.
        </Text>

        <Card title="Receipt Header">
          <LabelValue label="Receipt Number" value={receiptNumber} />
          <LabelValue label="Order Number" value={order.order_number || order.id.slice(0, 8)} />
          <LabelValue label="Receipt Date" value={receiptDate} />
          <LabelValue label="Payment Status" value={paymentLabel} />
          <LabelValue label="Order Status" value={order.status.replace(/_/g, " ")} />
        </Card>

        <Card title="Received By">
          <LabelValue label="Company" value={companyName} />
          <LabelValue label="Phone" value={company?.phone} />
          <LabelValue label="Email" value={company?.email} />
          <LabelValue label="Address" value={company?.address} />
          <LabelValue label="City" value={company?.city} />
          <LabelValue label="Country" value={company?.country} />
        </Card>

        <Card title="Received From">
          <LabelValue label="Client" value={clientName} />
          <LabelValue label="Contact Person" value={client?.contact_person} />
          <LabelValue label="Phone" value={client?.phone} />
          <LabelValue label="Email" value={client?.email} />
          <LabelValue
            label="Address"
            value={
              order.order_type === "delivery"
                ? order.delivery_address || client?.address
                : client?.address
            }
          />
          <LabelValue label="City" value={client?.city} />
          <LabelValue label="Country" value={client?.country} />
        </Card>

        <Card title={`Receipt Items (${items.length})`}>
          {items.length === 0 ? (
            <Text style={{ color: "#6b7280" }}>No receipt items found.</Text>
          ) : (
            items.map((item, index) => {
              const product = productsById[item.product_id];
              const qty = Number(item.quantity || 0);
              const unitPrice = Number(item.unit_price || 0);
              const totalPrice = Number(item.total_price || 0);

              return (
                <View
                  key={item.id}
                  style={{
                    paddingVertical: 12,
                    borderBottomWidth: index === items.length - 1 ? 0 : 1,
                    borderBottomColor: "#eef2f7",
                  }}
                >
                  <Text
                    style={{
                      color: "#111827",
                      fontWeight: "800",
                      fontSize: 16,
                      marginBottom: 6,
                    }}
                  >
                    {product?.name || "Unknown Product"}
                  </Text>

                  <Text style={{ color: "#374151", marginBottom: 4 }}>
                    Quantity: {qty}
                  </Text>

                  <Text style={{ color: "#374151", marginBottom: 4 }}>
                    Unit: {product?.unit_name || "—"}
                  </Text>

                  <Text style={{ color: "#374151", marginBottom: 4 }}>
                    Unit Price: {currency} {unitPrice.toFixed(2)}
                  </Text>

                  <Text style={{ color: "#374151", marginBottom: 4 }}>
                    Line Total: {currency} {totalPrice.toFixed(2)}
                  </Text>
                </View>
              );
            })
          )}
        </Card>

        <Card title="Payment Summary">
          <LabelValue label="Subtotal" value={`${currency} ${subtotalValue.toFixed(2)}`} />
          <LabelValue label="Delivery Fee" value={`${currency} ${deliveryFeeValue.toFixed(2)}`} />

          <Text
            style={{
              color: "#111827",
              fontWeight: "900",
              fontSize: 18,
              marginTop: 8,
            }}
          >
            Amount Received: {currency} {totalValue.toFixed(2)}
          </Text>
        </Card>

        <Card title="Receipt Notes">
          <LabelValue label="Order Type" value={order.order_type} />
          <LabelValue label="Handler" value={handler?.full_name || "Unassigned"} />
          <LabelValue label="Created By" value={creator?.full_name || "Unknown"} />
          <LabelValue label="Order Note" value={order.customer_note} />
          <LabelValue label="Pickup Note" value={order.pickup_note} />
        </Card>

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 24,
              padding: 20,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
              {errorText}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}