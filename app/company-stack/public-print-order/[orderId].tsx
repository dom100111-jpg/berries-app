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
  name?: string | null;
  company_name?: string | null;
  code?: string | null;
  description?: string | null;
};

type PublicOrderRow = {
  id: string;
  user_id?: string | null;
  buyer_profile_id?: string | null;
  company_id?: string | null;
  product_id?: string | null;
  product_title?: string | null;
  quantity?: number | string | null;
  price_at_time?: number | string | null;
  currency?: string | null;
  order_status?: string | null;
  payment_status?: string | null;
  assigned_to?: string | null;
  order_number?: string | null;
  order_type?: string | null;
  delivery_address?: string | null;
  pickup_note?: string | null;
  customer_note?: string | null;
  internal_note?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type BuyerProfileRow = {
  id: string;
  user_id?: string | null;
  display_name?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type WorkProductRow = {
  id: string;
  company_id?: string | null;
  name?: string | null;
  product_name?: string | null;
  title?: string | null;
  item_name?: string | null;
  description?: string | null;
  category?: string | null;
  price?: number | string | null;
  currency?: string | null;
  stock_quantity?: number | string | null;
  status?: string | null;
  visibility?: string | null;
  unit_name?: string | null;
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

function buildFallbackOrderNumber(id: string) {
  const clean = String(id || "").replace(/-/g, "").slice(0, 12);
  return `IND-${clean || "ORDER"}`;
}

function getProductTitle(product?: WorkProductRow | null, order?: PublicOrderRow | null) {
  if (order?.product_title && String(order.product_title).trim() !== "") {
    return String(order.product_title);
  }

  if (!product) return "Unnamed Product";

  return (
    product.product_name ||
    product.name ||
    product.title ||
    product.item_name ||
    "Unnamed Product"
  );
}

export default function PublicPrintOrderScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();

  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [order, setOrder] = useState<PublicOrderRow | null>(null);
  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [handler, setHandler] = useState<ProfileRow | null>(null);
  const [creator, setCreator] = useState<ProfileRow | null>(null);
  const [product, setProduct] = useState<WorkProductRow | null>(null);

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
        .select("id, name, company_name, code, description")
        .eq("id", safeMembership.company_id)
        .maybeSingle();

      setCompany((companyRow as CompanyRow) || null);

      const { data: orderRow, error: orderError } = await supabase
        .from("public_orders")
        .select(
          "id, user_id, buyer_profile_id, company_id, product_id, product_title, quantity, price_at_time, currency, order_status, payment_status, assigned_to, order_number, order_type, delivery_address, pickup_note, customer_note, internal_note, created_by, created_at, updated_at"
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
        setErrorText("Public order not found.");
        setLoading(false);
        return;
      }

      const safeOrder = orderRow as PublicOrderRow;
      setOrder(safeOrder);

      if (safeOrder.buyer_profile_id) {
        const { data: buyerRow } = await supabase
          .from("buyer_profiles")
          .select("id, user_id, display_name")
          .eq("id", safeOrder.buyer_profile_id)
          .maybeSingle();

        setBuyerProfile((buyerRow as BuyerProfileRow) || null);
      } else {
        setBuyerProfile(null);
      }

      if (safeOrder.product_id) {
        const { data: productRow } = await supabase
          .from("work_products")
          .select(
            "id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, unit_name"
          )
          .eq("id", safeOrder.product_id)
          .maybeSingle();

        setProduct((productRow as WorkProductRow) || null);
      } else {
        setProduct(null);
      }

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

        setHandler(safeOrder.assigned_to ? map[safeOrder.assigned_to] || null : null);
        setCreator(safeOrder.created_by ? map[safeOrder.created_by] || null : null);
      } else {
        setHandler(null);
        setCreator(null);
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
  const buyerName = buyerProfile?.display_name || "Public Buyer";

  const quantity = Number(order?.quantity || 0);
  const unitPrice = Number(order?.price_at_time || 0);
  const totalValue = quantity * unitPrice;
  const currency = order?.currency || product?.currency || "SZL";

  const orderDate = useMemo(() => {
    if (!order?.created_at) return "—";
    try {
      return new Date(order.created_at).toLocaleString();
    } catch {
      return order.created_at;
    }
  }, [order?.created_at]);

  if (loading) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "#f3f4f6" }}
      >
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading printable public order...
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
            Public order not found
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
                  pathname: "/company-stack/public-order/[orderId]",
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
              backgroundColor: "#081534",
              borderWidth: 1,
              borderColor: "#081534",
            }}
          >
            <Text style={{ fontWeight: "800", color: "#fff" }}>Print</Text>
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
          Printable Public Order
        </Text>

        <Text
          style={{
            fontSize: 16,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Public buyer order summary for viewing, sharing, and printing.
        </Text>

        <Card title="Company">
          <LabelValue label="Company" value={companyName} />
          <LabelValue label="Code" value={company?.code} />
          <LabelValue label="Description" value={company?.description} />
        </Card>

        <Card title="Order Summary">
          <LabelValue
            label="Order Number"
            value={order.order_number || buildFallbackOrderNumber(order.id)}
          />
          <LabelValue label="Buyer Type" value="individual" />
          <LabelValue label="Order Type" value={order.order_type || "pickup"} />
          <LabelValue
            label="Order Status"
            value={String(order.order_status || "pending").replace(/_/g, " ")}
          />
          <LabelValue
            label="Payment Status"
            value={String(order.payment_status || "unpaid").replace(/_/g, " ")}
          />
          <LabelValue label="Date" value={orderDate} />
          <LabelValue label="Created By" value={creator?.full_name || "Unknown"} />
          <LabelValue label="Handler" value={handler?.full_name || "Unassigned"} />
        </Card>

        <Card title="Buyer">
          <LabelValue label="Buyer" value={buyerName} />
          <LabelValue label="Buyer Profile ID" value={order.buyer_profile_id} />
          <LabelValue label="User ID" value={order.user_id} />
        </Card>

        <Card title="Product">
          <LabelValue label="Product" value={getProductTitle(product, order)} />
          <LabelValue label="Category" value={product?.category} />
          <LabelValue label="Unit" value={product?.unit_name} />
          <LabelValue label="Stock" value={product?.stock_quantity} />
          <LabelValue label="Status" value={product?.status} />
          <LabelValue label="Visibility" value={product?.visibility} />
          <LabelValue label="Description" value={product?.description} />
        </Card>

        <Card title="Delivery / Pickup">
          <LabelValue label="Order Type" value={order.order_type || "pickup"} />
          <LabelValue label="Delivery Address" value={order.delivery_address} />
          <LabelValue label="Pickup Note" value={order.pickup_note} />
          <LabelValue label="Customer Note" value={order.customer_note} />
          <LabelValue label="Internal Note" value={order.internal_note} />
        </Card>

        <Card title="Order Item">
          <View
            style={{
              paddingVertical: 12,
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
              {getProductTitle(product, order)}
            </Text>

            <Text style={{ color: "#374151", marginBottom: 4 }}>
              Quantity: {quantity}
            </Text>

            <Text style={{ color: "#374151", marginBottom: 4 }}>
              Unit: {product?.unit_name || "—"}
            </Text>

            <Text style={{ color: "#374151", marginBottom: 4 }}>
              Unit Price: {currency} {unitPrice.toFixed(2)}
            </Text>

            <Text style={{ color: "#374151", marginBottom: 4 }}>
              Line Total: {currency} {totalValue.toFixed(2)}
            </Text>
          </View>
        </Card>

        <Card title="Amounts">
          <LabelValue label="Subtotal" value={`${currency} ${totalValue.toFixed(2)}`} />
          <LabelValue label="Delivery Fee" value={`${currency} ${Number(0).toFixed(2)}`} />

          <Text
            style={{
              color: "#111827",
              fontWeight: "900",
              fontSize: 18,
              marginTop: 8,
            }}
          >
            Total: {currency} {totalValue.toFixed(2)}
          </Text>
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