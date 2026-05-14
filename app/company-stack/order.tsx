import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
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

type WorkOrderRow = {
  id: string;
  company_id: string;
  client_id: string;
  assigned_to?: string | null;
  order_number?: string | null;
  order_type?: "pickup" | "delivery" | string | null;
  status?:
    | "pending"
    | "confirmed"
    | "processing"
    | "ready"
    | "out_for_delivery"
    | "completed"
    | "cancelled"
    | string
    | null;
  payment_status?: "unpaid" | "partial" | "paid" | "refunded" | string | null;
  subtotal?: number | string | null;
  delivery_fee?: number | string | null;
  total_amount?: number | string | null;
  currency?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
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
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ClientRow = {
  id: string;
  display_name?: string | null;
  company_name?: string | null;
  full_name?: string | null;
  client_type?: "individual" | "company" | null;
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
};

type IncomingOrderRow = {
  id: string;
  source: "individual" | "company";
  company_id: string;
  source_row_id: string;

  buyer_id?: string | null;
  buyer_name: string;
  buyer_type_label: string;

  assigned_to?: string | null;
  order_number?: string | null;
  order_type?: string | null;
  status: string;
  payment_status: string;
  total_amount: number;
  currency: string;
  created_at?: string | null;
  updated_at?: string | null;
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

function StatusBadge({ status }: { status: string }) {
  const safe = String(status || "pending").toLowerCase();

  const tone =
    safe === "completed"
      ? { bg: "#ecfdf5", text: "#166534", border: "#86efac" }
      : safe === "cancelled"
      ? { bg: "#fef2f2", text: "#b91c1c", border: "#fca5a5" }
      : safe === "pending"
      ? { bg: "#fffbeb", text: "#b45309", border: "#fcd34d" }
      : { bg: "#eef2ff", text: "#3730a3", border: "#c7d2fe" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: tone.bg,
        borderWidth: 1,
        borderColor: tone.border,
      }}
    >
      <Text
        style={{
          color: tone.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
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
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: tone.bg,
        borderWidth: 1,
        borderColor: tone.border,
      }}
    >
      <Text
        style={{
          color: tone.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {safe.replace(/_/g, " ")}
      </Text>
    </View>
  );
}

function BuyerTypeBadge({ type }: { type: "individual" | "company" }) {
  const tone =
    type === "company"
      ? { bg: "#eef2ff", text: "#3730a3", border: "#c7d2fe" }
      : { bg: "#ecfeff", text: "#155e75", border: "#a5f3fc" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: tone.bg,
        borderWidth: 1,
        borderColor: tone.border,
      }}
    >
      <Text
        style={{
          color: tone.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {type}
      </Text>
    </View>
  );
}

function buildFallbackOrderNumber(prefix: string, id: string) {
  const clean = String(id || "").replace(/-/g, "").slice(0, 12);
  return `${prefix}-${clean || "ORDER"}`;
}

export default function CompanyOrdersScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [incomingOrders, setIncomingOrders] = useState<IncomingOrderRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>(
    {}
  );
  const [search, setSearch] = useState("");
  const [buyerTypeFilter, setBuyerTypeFilter] = useState<
    "all" | "individual" | "company"
  >("all");
  const [statusFilter, setStatusFilter] = useState<"all" | string>("all");
  const [errorText, setErrorText] = useState("");

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const { data: membershipRows, error: membershipsError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active");

      if (membershipsError) {
        setErrorText(membershipsError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const activeMemberships = (membershipRows as CompanyMemberRow[]) ?? [];

      if (activeMemberships.length === 0) {
        setErrorText("No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembership =
        activeMemberships.find((row) => row.company_id === savedCompanyId) ||
        activeMemberships[0];

      setMembership(safeMembership);

      const companyId = safeMembership.company_id;

      if (!savedCompanyId || savedCompanyId !== companyId) {
        await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, companyId);
      }

      const { data: workOrderRows, error: workOrdersError } = await supabase
        .from("work_orders")
        .select(
          "id, company_id, client_id, assigned_to, order_number, order_type, status, payment_status, subtotal, delivery_fee, total_amount, currency, created_by, created_at, updated_at"
        )
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });

      if (workOrdersError) {
        setErrorText(`Company client orders error: ${workOrdersError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: publicOrderRowsByCompany, error: publicOrdersByCompanyError } =
        await supabase
          .from("public_orders")
          .select(
            "id, user_id, buyer_profile_id, company_id, product_id, product_title, quantity, price_at_time, currency, order_status, payment_status, assigned_to, order_number, order_type, created_by, created_at, updated_at"
          )
          .eq("company_id", companyId)
          .order("created_at", { ascending: false });

      if (publicOrdersByCompanyError) {
        setErrorText(`Public orders error: ${publicOrdersByCompanyError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: publicOrderRowsMissingCompany, error: publicOrdersMissingError } =
        await supabase
          .from("public_orders")
          .select(
            "id, user_id, buyer_profile_id, company_id, product_id, product_title, quantity, price_at_time, currency, order_status, payment_status, assigned_to, order_number, order_type, created_by, created_at, updated_at"
          )
          .is("company_id", null)
          .order("created_at", { ascending: false });

      if (publicOrdersMissingError) {
        setErrorText(`Public missing-company orders error: ${publicOrdersMissingError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeWorkOrders = (workOrderRows as WorkOrderRow[]) ?? [];
      const directPublicOrders = (publicOrderRowsByCompany as PublicOrderRow[]) ?? [];
      const unresolvedPublicOrders =
        (publicOrderRowsMissingCompany as PublicOrderRow[]) ?? [];

      
      const unresolvedProductIds = [
        ...new Set(unresolvedPublicOrders.map((o) => o.product_id).filter(Boolean)),
      ] as string[];

      const productCompanyById: Record<string, string> = {};

      if (unresolvedProductIds.length > 0) {
        const { data: productRows, error: productsError } = await supabase
          .from("work_products")
          .select("id, company_id")
          .in("id", unresolvedProductIds);

        if (productsError) {
          setErrorText(`Order products error: ${productsError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        for (const row of (productRows as WorkProductRow[]) ?? []) {
          if (row.id && row.company_id) {
            productCompanyById[row.id] = row.company_id;
          }
        }
      }

      const rescuedPublicOrders = unresolvedPublicOrders
        .map((order) => {
          const resolvedCompanyId =
            order.product_id ? productCompanyById[order.product_id] || null : null;

          return {
            ...order,
            company_id: resolvedCompanyId,
          };
        })
        .filter((order) => order.company_id === companyId);

      const publicOrdersMap = new Map<string, PublicOrderRow>();
      for (const order of [...directPublicOrders, ...rescuedPublicOrders]) {
        publicOrdersMap.set(order.id, order);
      }

      const safePublicOrders = Array.from(publicOrdersMap.values()).sort((a, b) => {
        const aTime = new Date(a.created_at || 0).getTime();
        const bTime = new Date(b.created_at || 0).getTime();
        return bTime - aTime;
      });

      const clientIds = [
        ...new Set(safeWorkOrders.map((o) => o.client_id).filter(Boolean)),
      ] as string[];

      const buyerProfileIds = [
        ...new Set(safePublicOrders.map((o) => o.buyer_profile_id).filter(Boolean)),
      ] as string[];

      const profileIds = [
        ...new Set(
          [
            ...safeWorkOrders.flatMap((o) => [o.assigned_to, o.created_by]),
            ...safePublicOrders.flatMap((o) => [o.assigned_to, o.created_by]),
          ].filter(Boolean)
        ),
      ] as string[];

      const clientsById: Record<string, ClientRow> = {};
      const buyersById: Record<string, BuyerProfileRow> = {};

      if (clientIds.length > 0) {
        const { data: clientRows, error: clientsError } = await supabase
          .from("work_clients")
          .select("id, display_name, company_name, full_name, client_type")
          .in("id", clientIds);

        if (clientsError) {
          setErrorText(`Clients error: ${clientsError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        for (const row of (clientRows as ClientRow[]) ?? []) {
          clientsById[row.id] = row;
        }
      }

      if (buyerProfileIds.length > 0) {
        const { data: buyerRows, error: buyersError } = await supabase
          .from("buyer_profiles")
          .select("id, user_id, display_name")
          .in("id", buyerProfileIds);

        if (buyersError) {
          setErrorText(`Buyers error: ${buyersError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        for (const row of (buyerRows as BuyerProfileRow[]) ?? []) {
          buyersById[row.id] = row;
        }
      }

      if (profileIds.length > 0) {
        const { data: profileRows, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        if (profilesError) {
          setErrorText(`Profiles error: ${profilesError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) ?? []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      const workOrderIds = safeWorkOrders.map((order) => order.id).filter(Boolean);

const paymentStatusByOrderId: Record<string, string> = {};

if (workOrderIds.length > 0) {
  const { data: paymentRows, error: paymentsError } = await supabase
    .from("payments")
    .select("reference_id, payment_status")
    .eq("reference_table", "work_orders")
    .in("reference_id", workOrderIds);

  if (paymentsError) {
    setErrorText(`Payments sync error: ${paymentsError.message}`);
    setLoading(false);
    setRefreshing(false);
    return;
  }

  for (const payment of paymentRows || []) {
    if (payment.reference_id && payment.payment_status) {
      paymentStatusByOrderId[payment.reference_id] = payment.payment_status;
    }
  }
}

      const companyIncoming: IncomingOrderRow[] = safeWorkOrders.map((order) => {
        const client = clientsById[order.client_id];
        const buyerName =
          client?.display_name ||
          client?.company_name ||
          client?.full_name ||
          "Unknown Company Client";

        return {
          id: `company-${order.id}`,
          source: "company",
          company_id: order.company_id,
          source_row_id: order.id,
          buyer_id: order.client_id,
          buyer_name: buyerName,
          buyer_type_label: "Company",
          assigned_to: order.assigned_to || null,
          order_number:
            order.order_number || buildFallbackOrderNumber("CL", order.id),
          order_type: order.order_type || "pickup",
          status: String(order.status || "pending"),
          payment_status: String(
  paymentStatusByOrderId[order.id] || order.payment_status || "unpaid"
),
          total_amount: Number(order.total_amount || 0),
          currency: order.currency || "SZL",
          created_at: order.created_at || null,
          updated_at: order.updated_at || null,
        };
      });

      const individualIncoming: IncomingOrderRow[] = safePublicOrders.map((order) => {
        const buyer =
          (order.buyer_profile_id && buyersById[order.buyer_profile_id]) || null;

        const lineTotal =
          Number(order.price_at_time || 0) * Number(order.quantity || 0);

        return {
          id: `individual-${order.id}`,
          source: "individual",
          company_id: String(order.company_id || companyId),
          source_row_id: order.id,
          buyer_id: order.buyer_profile_id || order.user_id || null,
          buyer_name: buyer?.display_name || "Public Buyer",
          buyer_type_label: "Individual",
          assigned_to: order.assigned_to || null,
          order_number:
            order.order_number || buildFallbackOrderNumber("IND", order.id),
          order_type: order.order_type || "pickup",
          status: String(order.order_status || "pending"),
          payment_status: String(order.payment_status || "unpaid"
),
          total_amount: lineTotal,
          currency: order.currency || "SZL",
          created_at: order.created_at || null,
          updated_at: order.updated_at || null,
        };
      });

      const merged = [...individualIncoming, ...companyIncoming].sort((a, b) => {
        const aTime = new Date(a.created_at || 0).getTime();
        const bTime = new Date(b.created_at || 0).getTime();
        return bTime - aTime;
      });

      setIncomingOrders(merged);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();

    return incomingOrders.filter((order) => {
      if (buyerTypeFilter !== "all" && order.source !== buyerTypeFilter) {
        return false;
      }

      if (statusFilter !== "all" && order.status !== statusFilter) {
        return false;
      }

      const handlerName =
        (order.assigned_to && profilesById[order.assigned_to]?.full_name) || "";

      if (!term) return true;

      return (
        (order.order_number || "").toLowerCase().includes(term) ||
        order.buyer_name.toLowerCase().includes(term) ||
        order.source.toLowerCase().includes(term) ||
        order.buyer_type_label.toLowerCase().includes(term) ||
        order.status.toLowerCase().includes(term) ||
        order.payment_status.toLowerCase().includes(term) ||
        String(order.order_type || "").toLowerCase().includes(term) ||
        handlerName.toLowerCase().includes(term)
      );
    });
  }, [incomingOrders, search, buyerTypeFilter, statusFilter, profilesById]);

  const individualCount = incomingOrders.filter(
    (item) => item.source === "individual"
  ).length;

  const companyCount = incomingOrders.filter(
    (item) => item.source === "company"
  ).length;

  const openOrder = (order: IncomingOrderRow) => {
    if (order.source === "company") {
      router.push({
        pathname: "/company-stack/order/[orderId]",
        params: {
          clientId: order.buyer_id,
          orderId: order.source_row_id,
          from: "company-orders",
        },
      });
      return;
    }

    router.push({
      pathname: "/company-stack/public-order/[orderId]",
      params: { orderId: order.source_row_id },
    });
  };

  const openPrint = (order: IncomingOrderRow) => {
    if (order.source === "company") {
      router.push({
        pathname: "/company-stack/print-order/[orderId]",
        params: { orderId: order.source_row_id },
      });
      return;
    }

    router.push({
      pathname: "/company-stack/public-print-order/[orderId]",
      params: { orderId: order.source_row_id },
    });
  };

  const openInvoice = (order: IncomingOrderRow) => {
    if (order.source === "company") {
      router.push({
        pathname: "/company-stack/invoice/[orderId]",
        params: { orderId: order.source_row_id },
      });
      return;
    }

    router.push({
      pathname: "/company-stack/public-invoice/[orderId]",
      params: { orderId: order.source_row_id },
    });
  };

  const openReceipt = (order: IncomingOrderRow) => {
    if (order.source === "company") {
      router.push({
        pathname: "/company-stack/receipt/[orderId]",
        params: { orderId: order.source_row_id },
      });
      return;
    }

    router.push({
      pathname: "/company-stack/public-receipt/[orderId]",
      params: { orderId: order.source_row_id },
    });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company/company");
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 16,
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

        <Text
          style={{
            fontSize: 34,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Client Orders
        </Text>

        <Text
          style={{
            fontSize: 16,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Incoming orders from people and companies buying from you.
        </Text>

        {!!membership && (
          <Card title="Active Company">
            <Text style={{ color: "#374151", lineHeight: 22 }}>
              Company ID: {membership.company_id}
            </Text>
            <Text style={{ color: "#6b7280", marginTop: 6 }}>
              This inbox shows orders for the currently active company.
            </Text>
          </Card>
        )}

        <Card title="Incoming Order Workspace">
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by order number, client, buyer type, handler..."
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <Text
            style={{
              fontSize: 12,
              fontWeight: "800",
              color: "#475569",
              marginBottom: 8,
              letterSpacing: 0.7,
            }}
          >
            BUYER TYPE
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 8 }}
          >
            {[
              { value: "all", label: `All (${incomingOrders.length})` },
              { value: "individual", label: `Individual (${individualCount})` },
              { value: "company", label: `Company (${companyCount})` },
            ].map((item) => {
              const active = buyerTypeFilter === item.value;
              return (
                <Pressable
                  key={item.value}
                  onPress={() =>
                    setBuyerTypeFilter(item.value as "all" | "individual" | "company")
                  }
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: active ? "#081534" : "#d1d5db",
                    backgroundColor: active ? "#081534" : "#fff",
                    marginRight: 10,
                  }}
                >
                  <Text
                    style={{
                      color: active ? "#fff" : "#111827",
                      fontWeight: "800",
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text
            style={{
              fontSize: 12,
              fontWeight: "800",
              color: "#475569",
              marginBottom: 8,
              letterSpacing: 0.7,
            }}
          >
            STATUS
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 4 }}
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
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: active ? "#081534" : "#d1d5db",
                    backgroundColor: active ? "#081534" : "#fff",
                    marginRight: 10,
                  }}
                >
                  <Text
                    style={{
                      color: active ? "#fff" : "#111827",
                      fontWeight: "800",
                      textTransform: "capitalize",
                    }}
                  >
                    {item.replace(/_/g, " ")}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Card>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading incoming orders...
            </Text>
          </View>
        ) : (
          <>
            <Card title={`Incoming Orders (${filteredOrders.length})`}>
              {filteredOrders.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No incoming orders found.
                </Text>
              ) : (
  <>
  {filteredOrders.map((order, index) => {
    return (
      <View
        key={order.id}
        style={{
          paddingVertical: 14,
          borderBottomWidth: index === filteredOrders.length - 1 ? 0 : 1,
          borderBottomColor: "#eef2f7",
        }}
      >
        <Pressable onPress={() => openOrder(order)}>
          <Text
            style={{
              fontSize: 17,
              fontWeight: "800",
              color: "#111827",
              marginBottom: 8,
            }}
          >
            {order.order_number}
          </Text>

          <Text
            numberOfLines={1}
            style={{
              color: "#374151",
              marginBottom: 4,
            }}
          >
            Buyer: {order.buyer_name}
          </Text>

          <Text
            style={{
              color: "#081534",
              fontWeight: "900",
              fontSize: 13,
            }}
          >
            Open Order →
          </Text>
        </Pressable>
      </View>
    );
  })}
</>
              )}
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
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}