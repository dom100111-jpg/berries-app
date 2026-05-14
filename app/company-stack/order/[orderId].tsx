import { supabase } from "../../../src/lib/supabase";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const PRODUCT_IMAGES_BUCKET = "product-images";

type WorkOrder = {
  id: string;
  company_id: string;
  client_id: string;
  cart_id?: string | null;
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
  delivery_address?: string | null;
  pickup_note?: string | null;
  customer_note?: string | null;
  internal_note?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type WorkOrderItem = {
  id: string;
  order_id: string;
  company_id: string;
  client_id: string;
  product_id?: string | null;
  product_name: string;
  quantity: number | string;
  unit_price: number | string;
  total_price: number | string;
  currency?: string | null;
  created_at?: string | null;
};

type ShipmentRow = {
  id: string;
  order_id?: string | null;
  tracking_code?: string | null;
  delivery_status?: string | null;
  current_status?: string | null;
};

type WorkClient = {
  id: string;
  display_name?: string | null;
  company_name?: string | null;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
};

type OrderStatusHistoryRow = {
  id: string;
  company_id: string;
  order_id: string;
  status: string;
  note?: string | null;
  changed_by?: string | null;
  created_at?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type CompanyMemberRow = {
  user_id: string;
  role?: string | null;
  member_status?: string | null;
};

type AssignableMember = {
  user_id: string;
  role?: string | null;
  full_name: string;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  company_id?: string | null;
  image_path?: string | null;
  position?: number | null;
  is_cover?: boolean | null;
  created_at?: string | null;
};

function getPublicImageUrl(path?: string | null, createdAt?: string | null) {
  if (!path) return "";

  const trimmed = String(path).trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const version = createdAt
      ? encodeURIComponent(createdAt)
      : encodeURIComponent(trimmed);
    return `${trimmed}${trimmed.includes("?") ? "&" : "?"}v=${version}`;
  }

  const cleanPath = trimmed.replace(/^\/+/, "");
  if (!cleanPath) return "";

  const { data } = supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .getPublicUrl(cleanPath);

  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = createdAt
    ? encodeURIComponent(createdAt)
    : encodeURIComponent(cleanPath);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function Card({
  title,
  children,
  right,
}: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function Badge({
  label,
  bg,
  color,
  border,
}: {
  label: string;
  bg: string;
  color: string;
  border: string;
}) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: border,
      }}
    >
      <Text
        style={{
          color,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

const ORDER_STATUSES: WorkOrder["status"][] = [
  "pending",
  "confirmed",
  "processing",
  "ready",
  "out_for_delivery",
  "completed",
  "cancelled",
];

const PAYMENT_STATUSES: WorkOrder["payment_status"][] = [
  "unpaid",
  "partial",
  "paid",
  "refunded",
];

export default function OrderDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    orderId?: string | string[];
    from?: string | string[];
  }>();

  const orderId = useMemo(() => {
    const raw = params.orderId;
    if (Array.isArray(raw)) return raw[0];
    return raw;
  }, [params.orderId]);

  const from = useMemo(() => {
    const raw = params.from;
    if (Array.isArray(raw)) return raw[0];
    return raw;
  }, [params.from]);

const goBackToCompanyOrders = useCallback(() => {
  if (from === "company-orders") {
    router.replace("/company-stack/order");
    return;
  }

  if (router.canGoBack()) {
    router.back();
    return;
  }

  router.replace("/company-stack/order");
}, [from, router]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const [documentsOpen, setDocumentsOpen] = useState(false);

  const [order, setOrder] = useState<WorkOrder | null>(null);
  const [client, setClient] = useState<WorkClient | null>(null);
  const [items, setItems] = useState<WorkOrderItem[]>([]);
  const [history, setHistory] = useState<OrderStatusHistoryRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>(
    {}
  );
  const [members, setMembers] = useState<AssignableMember[]>([]);
  const [productImageById, setProductImageById] = useState<
    Record<string, ProductImageRow>
  >({});
  const [currentUserId, setCurrentUserId] = useState("");
  const [errorText, setErrorText] = useState("");
  const [shipment, setShipment] = useState<ShipmentRow | null>(null);

  const loadData = useCallback(async () => {
    if (!orderId) {
      setErrorText("Missing order ID.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw new Error(authError.message);

      const uid = authData.user?.id;
      if (!uid) throw new Error("No logged in user found.");
      setCurrentUserId(uid);

      const { data: orderRow, error: orderError } = await supabase
        .from("work_orders")
        .select("*")
        .eq("id", orderId)
        .maybeSingle();

      if (orderError) throw new Error(orderError.message);
      if (!orderRow) throw new Error("Order not found.");

      const safeOrder = orderRow as WorkOrder;
      setOrder(safeOrder);

      const { data: shipmentRow } = await supabase
  .from("shipments")
  .select("id, order_id, tracking_code, delivery_status, current_status")
  .eq("order_id", safeOrder.id)
  .order("created_at", { ascending: false })
  .limit(1)
  .maybeSingle();

setShipment((shipmentRow as ShipmentRow) || null);

      const { data: clientRow, error: clientError } = await supabase
        .from("work_clients")
        .select("id, display_name, company_name, full_name, phone, email")
        .eq("id", safeOrder.client_id)
        .maybeSingle();

      if (clientError) throw new Error(clientError.message);
      setClient((clientRow as WorkClient) || null);

      const { data: itemRows, error: itemsError } = await supabase
        .from("work_order_items")
        .select("*")
        .eq("order_id", safeOrder.id)
        .order("created_at", { ascending: true });

      if (itemsError) throw new Error(itemsError.message);

      const safeItems = (itemRows as WorkOrderItem[]) || [];
      setItems(safeItems);

      const productIds = [
        ...new Set(
          safeItems.map((item) => item.product_id).filter(Boolean)
        ),
      ] as string[];

      if (productIds.length > 0) {
        const { data: imageRows, error: imageError } = await supabase
          .from("work_product_images")
          .select(
            "id, product_id, company_id, image_path, position, is_cover, created_at"
          )
          .in("product_id", productIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true })
          .order("created_at", { ascending: true });

        if (imageError) throw new Error(imageError.message);

        const imageMap: Record<string, ProductImageRow> = {};
        for (const row of (imageRows as ProductImageRow[]) || []) {
          if (!row.product_id || !row.image_path) continue;
          if (!imageMap[row.product_id]) {
            imageMap[row.product_id] = row;
          }
        }
        setProductImageById(imageMap);
      } else {
        setProductImageById({});
      }

      const { data: historyRows, error: historyError } = await supabase
        .from("work_order_status_history")
        .select("*")
        .eq("order_id", safeOrder.id)
        .order("created_at", { ascending: false });

      if (historyError) throw new Error(historyError.message);

      const safeHistory = (historyRows as OrderStatusHistoryRow[]) || [];
      setHistory(safeHistory);

      const { data: companyMemberRows, error: membersError } = await supabase
        .from("company_members")
        .select("user_id, role, member_status")
        .eq("company_id", safeOrder.company_id)
        .eq("member_status", "active");

      if (membersError) throw new Error(membersError.message);

      const safeCompanyMembers = (companyMemberRows as CompanyMemberRow[]) || [];

      const profileIds = [
        ...new Set(
          [
            safeOrder.assigned_to,
            safeOrder.created_by,
            ...safeHistory.map((row) => row.changed_by),
            ...safeCompanyMembers.map((row) => row.user_id),
          ].filter(Boolean)
        ),
      ] as string[];

      if (profileIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) || []) {
          map[row.id] = row;
        }
        setProfilesById(map);

        const assignable: AssignableMember[] = safeCompanyMembers.map((member) => ({
          user_id: member.user_id,
          role: member.role || null,
          full_name: map[member.user_id]?.full_name || "Unnamed",
        }));

        setMembers(assignable);
      } else {
        setProfilesById({});
        setMembers([]);
      }
    } catch (error: any) {
      console.log("load order detail error:", error?.message || error);
      setErrorText(error?.message || "Failed to load order.");
      setOrder(null);
      setClient(null);
      setItems([]);
      setHistory([]);
      setProfilesById({});
      setMembers([]);
      setProductImageById({});
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orderId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const addHistory = useCallback(
    async (status: string, note: string) => {
      if (!order) return;

      const { error } = await supabase.from("work_order_status_history").insert({
        company_id: order.company_id,
        order_id: order.id,
        status,
        note,
        changed_by: currentUserId || null,
      });

      if (error) throw new Error(error.message);
    },
    [order, currentUserId]
  );

  const assignHandler = useCallback(
    async (userId: string | null, fullName?: string) => {
      if (!order) return;

      try {
        setSavingAction(true);

        const { error } = await supabase
          .from("work_orders")
          .update({ assigned_to: userId })
          .eq("id", order.id);

        if (error) throw new Error(error.message);

        await addHistory(
          order.status,
          userId ? `Order assigned to ${fullName || "handler"}.` : "Order unassigned."
        );

        await loadData();
      } catch (error: any) {
        Alert.alert("Assign Error", error?.message || "Failed to assign handler.");
      } finally {
        setSavingAction(false);
      }
    },
    [order, addHistory, loadData]
  );

  const updateOrderStatus = useCallback(
    async (nextStatus: WorkOrder["status"]) => {
      if (!order) return;
      if (order.status === nextStatus) return;

      try {
        setSavingAction(true);

        const { error } = await supabase
          .from("work_orders")
          .update({ status: nextStatus })
          .eq("id", order.id);

        if (error) throw new Error(error.message);

        await addHistory(
          nextStatus,
          `Order status changed from ${order.status} to ${nextStatus}.`
        );

        await loadData();
      } catch (error: any) {
        Alert.alert("Status Error", error?.message || "Failed to update status.");
      } finally {
        setSavingAction(false);
      }
    },
    [order, addHistory, loadData]
  );

  const updatePaymentStatus = useCallback(
    async (nextPaymentStatus: WorkOrder["payment_status"]) => {
      if (!order) return;
      if (order.payment_status === nextPaymentStatus) return;

      try {
        setSavingAction(true);

        const { error } = await supabase
          .from("work_orders")
          .update({ payment_status: nextPaymentStatus })
          .eq("id", order.id);

        if (error) throw new Error(error.message);

        await addHistory(
          order.status,
          `Payment status changed from ${order.payment_status} to ${nextPaymentStatus}.`
        );

        await loadData();
      } catch (error: any) {
        Alert.alert(
          "Payment Error",
          error?.message || "Failed to update payment status."
        );
      } finally {
        setSavingAction(false);
      }
    },
    [order, addHistory, loadData]
  );

  const clientName =
    client?.display_name || client?.company_name || client?.full_name || "Client";

  const currency = order?.currency || items[0]?.currency || "SZL";
  const subtotal = Number(order?.subtotal || 0);
  const deliveryFee = Number(order?.delivery_fee || 0);
  const totalAmount = Number(order?.total_amount || 0);

  const createdByName = order?.created_by
    ? profilesById[order.created_by]?.full_name || "Unknown"
    : "Unknown";

  const assignedToName = order?.assigned_to
    ? profilesById[order.assigned_to]?.full_name || "Unknown"
    : "Unassigned";

  const statusTone =
    order?.status === "completed"
      ? { bg: "#ecfdf5", color: "#166534", border: "#86efac" }
      : order?.status === "cancelled"
      ? { bg: "#fef2f2", color: "#b91c1c", border: "#fca5a5" }
      : order?.status === "pending"
      ? { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" }
      : { bg: "#eef2ff", color: "#3730a3", border: "#c7d2fe" };

  const paymentTone =
    order?.payment_status === "paid"
      ? { bg: "#ecfdf5", color: "#166534", border: "#86efac" }
      : order?.payment_status === "refunded"
      ? { bg: "#fef2f2", color: "#b91c1c", border: "#fca5a5" }
      : order?.payment_status === "partial"
      ? { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" }
      : { bg: "#eef2ff", color: "#3730a3", border: "#c7d2fe" };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.container}>
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#081534" />
            <Text style={styles.loadingText}>Loading order...</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.container}>
          <View style={styles.centerBox}>
            <Text style={styles.emptyTitle}>Order not found</Text>
            {!!errorText ? <Text style={styles.emptyText}>{errorText}</Text> : null}
            <Pressable style={styles.primaryButton} onPress={goBackToCompanyOrders}>
              <Text style={styles.primaryButtonText}>Back to Orders</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          showsVerticalScrollIndicator={false}
        >
          <Pressable onPress={goBackToCompanyOrders} style={styles.backButton}>
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.heroCard}>
            <Text style={styles.heroTitle}>
              {order.order_number || `Order ${order.id.slice(0, 8)}`}
            </Text>
            <Text style={styles.heroSubtitle}>{clientName}</Text>

            <View style={styles.badgeRow}>
              <Badge
                label={order.status.replace(/_/g, " ")}
                bg={statusTone.bg}
                color={statusTone.color}
                border={statusTone.border}
              />
              <Badge
                label={order.payment_status}
                bg={paymentTone.bg}
                color={paymentTone.color}
                border={paymentTone.border}
              />
              <Badge
                label={order.order_type}
                bg="#eef2ff"
                color="#3730a3"
                border="#c7d2fe"
              />
            </View>
          </View>

         <View style={styles.actionRow}>

  {/* BACK */}
  <Pressable
    style={styles.actionButtonSecondary}
    onPress={goBackToCompanyOrders}
  >
    <Text style={styles.actionButtonSecondaryText}>All Orders</Text>
  </Pressable>

  {/* REFRESH */}
  <Pressable
    style={[
      styles.actionButton,
      savingAction && { backgroundColor: "#94a3b8" },
    ]}
    onPress={() => onRefresh()}
    disabled={savingAction}
  >
    {savingAction ? (
      <ActivityIndicator color="#fff" />
    ) : (
      <Text style={styles.actionButtonText}>Refresh</Text>
    )}
  </Pressable>
</View>
<Card title="Delivery">
  {shipment ? (
    <>
      <Text style={styles.infoText}>
        Tracking Code: {shipment.tracking_code || "-"}
      </Text>
      <Text style={styles.infoText}>
        Status: {shipment.delivery_status || shipment.current_status || "created"}
      </Text>

      <View style={styles.deliveryButtonRow}>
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
          style={styles.deliveryButtonDark}
        >
          <Text style={styles.deliveryButtonDarkText}>Track</Text>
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
          style={styles.deliveryButtonLight}
        >
          <Text style={styles.deliveryButtonLightText}>Chat</Text>
        </Pressable>

        <Pressable
          onPress={() =>
            router.push({
              pathname: "/company-stack/delivery-assign",
              params: {
                shipmentId: shipment.id,
                deliveryId: shipment.id,
              },
            })
          }
          style={styles.deliveryButtonLight}
        >
          <Text style={styles.deliveryButtonLightText}>Assign</Text>
        </Pressable>
      </View>
    </>
  ) : (
    <>
      <View style={styles.deliveryButtonRow}>
        <Pressable
          onPress={() =>
            router.push({
              pathname: "/company-stack/delivery-create",
              params: {
                orderId: order.id,
                source: "company_to_company",
              },
            })
          }
          style={styles.deliveryButtonDark}
        >
          <Text style={styles.deliveryButtonDarkText}>Create Delivery</Text>
        </Pressable>
      </View>

      <Text style={styles.deliveryHelpText}>
        Create delivery when this company order is ready.
      </Text>
    </>
  )}
</Card>

          <Card
            title="Documents"
            right={
              <Pressable
                onPress={() => setDocumentsOpen((prev) => !prev)}
                style={styles.dropdownToggle}
              >
                <Text style={styles.dropdownToggleText}>
                  {documentsOpen ? "▲" : "▼"}
                </Text>
              </Pressable>
            }
          >
            {documentsOpen ? (
              <View style={styles.docGrid}>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/print-order/[orderId]",
                      params: { orderId: order.id },
                    })
                  }
                  style={styles.docButton}
                >
                  <Text style={styles.docButtonText}>Printable Order</Text>
                </Pressable>

                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/invoice/[orderId]",
                      params: { orderId: order.id },
                    })
                  }
                  style={styles.docButton}
                >
                  <Text style={styles.docButtonText}>Invoice</Text>
                </Pressable>

                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/receipt/[orderId]",
                      params: { orderId: order.id },
                    })
                  }
                  style={styles.docButton}
                >
                  <Text style={styles.docButtonText}>Receipt</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.collapsedText}>
                Tap the arrow to open printable order, invoice, and receipt.
              </Text>
            )}
          </Card>

          <Card title="Order Information">
            <Text style={styles.infoText}>
              Order Number: {order.order_number || "-"}
            </Text>
            <Text style={styles.infoText}>Order Type: {order.order_type}</Text>
            <Text style={styles.infoText}>Created By: {createdByName}</Text>
            <Text style={styles.infoText}>Assigned To: {assignedToName}</Text>
            <Text style={styles.infoText}>
              Created At:{" "}
              {order.created_at ? new Date(order.created_at).toLocaleString() : "-"}
            </Text>
            <Text style={styles.infoText}>
              Updated At:{" "}
              {order.updated_at ? new Date(order.updated_at).toLocaleString() : "-"}
            </Text>
          </Card>

          <Card title="Assign Handler">
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Pressable
                onPress={() => assignHandler(null)}
                disabled={savingAction}
                style={[
                  styles.memberChip,
                  !order.assigned_to && styles.memberChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.memberChipText,
                    !order.assigned_to && styles.memberChipTextActive,
                  ]}
                >
                  Unassigned
                </Text>
              </Pressable>

              {members.map((member) => {
                const isActive = order.assigned_to === member.user_id;
                return (
                  <Pressable
                    key={member.user_id}
                    onPress={() => assignHandler(member.user_id, member.full_name)}
                    disabled={savingAction}
                    style={[
                      styles.memberChip,
                      isActive && styles.memberChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.memberChipText,
                        isActive && styles.memberChipTextActive,
                      ]}
                    >
                      {member.full_name}
                    </Text>
                    {!!member.role ? (
                      <Text
                        style={[
                          styles.memberChipRole,
                          isActive && styles.memberChipRoleActive,
                        ]}
                      >
                        {member.role}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Card>

          <Card title="Update Order Status">
            <View style={styles.statusGrid}>
              {ORDER_STATUSES.map((status) => {
                const isActive = order.status === status;
                return (
                  <Pressable
                    key={status}
                    onPress={() => updateOrderStatus(status)}
                    disabled={savingAction}
                    style={[
                      styles.statusButton,
                      isActive && styles.statusButtonActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusButtonText,
                        isActive && styles.statusButtonTextActive,
                      ]}
                    >
                      {status.replace(/_/g, " ")}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          <Card title="Update Payment Status">
            <View style={styles.statusGrid}>
              {PAYMENT_STATUSES.map((status) => {
                const isActive = order.payment_status === status;
                return (
                  <Pressable
                    key={status}
                    onPress={() => updatePaymentStatus(status)}
                    disabled={savingAction}
                    style={[
                      styles.statusButton,
                      isActive && styles.statusButtonActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusButtonText,
                        isActive && styles.statusButtonTextActive,
                      ]}
                    >
                      {status}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          <Card title="Client Information">
            <Text style={styles.infoText}>Client: {clientName}</Text>
            <Text style={styles.infoText}>Email: {client?.email || "-"}</Text>
            <Text style={styles.infoText}>Phone: {client?.phone || "-"}</Text>
          </Card>

          <Card
            title={order.order_type === "delivery" ? "Delivery Details" : "Pickup Details"}
          >
            {order.order_type === "delivery" ? (
              <Text style={styles.infoText}>
                Delivery Address: {order.delivery_address || "-"}
              </Text>
            ) : (
              <Text style={styles.infoText}>
                Pickup Note: {order.pickup_note || "-"}
              </Text>
            )}

            <Text style={styles.infoText}>
              Customer Note: {order.customer_note || "-"}
            </Text>
            <Text style={styles.infoText}>
              Internal Note: {order.internal_note || "-"}
            </Text>
          </Card>

          <Card title={`Order Items (${items.length})`}>
            {items.length === 0 ? (
              <Text style={styles.emptySmallText}>No order items found.</Text>
            ) : (
              items.map((item, index) => {
                const imageRow = item.product_id
                  ? productImageById[item.product_id]
                  : undefined;

                const imageUrl = getPublicImageUrl(
                  imageRow?.image_path,
                  imageRow?.created_at
                );

                return (
                  <View
                    key={item.id}
                    style={[
                      styles.orderItemCard,
                      index !== items.length - 1 && styles.orderItemCardWithBorder,
                    ]}
                  >
                    {imageUrl ? (
                      <Image
                        source={{ uri: imageUrl }}
                        style={styles.itemImage}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={styles.itemImagePlaceholder}>
                        <Text style={styles.itemImagePlaceholderText}>No Image</Text>
                      </View>
                    )}

                    <View style={styles.itemInfoWrap}>
                      <Text style={styles.itemTitle}>{item.product_name}</Text>

                      <Text style={styles.itemMeta}>
                        Quantity: {Number(item.quantity || 0)}
                      </Text>

                      <Text style={styles.itemMeta}>
                        Unit Price: {(item.currency || currency)}{" "}
                        {Number(item.unit_price || 0).toFixed(2)}
                      </Text>

                      <Text style={styles.itemTotal}>
                        Total: {(item.currency || currency)}{" "}
                        {Number(item.total_price || 0).toFixed(2)}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </Card>

          <Card title="Payment Summary">
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Subtotal</Text>
              <Text style={styles.totalValue}>
                {currency} {subtotal.toFixed(2)}
              </Text>
            </View>

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Delivery Fee</Text>
              <Text style={styles.totalValue}>
                {currency} {deliveryFee.toFixed(2)}
              </Text>
            </View>

            <View style={styles.totalRow}>
              <Text style={styles.finalTotalLabel}>Total</Text>
              <Text style={styles.finalTotalValue}>
                {currency} {totalAmount.toFixed(2)}
              </Text>
            </View>
          </Card>

          <Card title={`Status History (${history.length})`}>
            {history.length === 0 ? (
              <Text style={styles.emptySmallText}>No status history yet.</Text>
            ) : (
              history.map((row, index) => (
                <View
                  key={row.id}
                  style={{
                    paddingVertical: 12,
                    borderBottomWidth: index === history.length - 1 ? 0 : 1,
                    borderBottomColor: "#eef2f7",
                  }}
                >
                  <Text style={styles.historyStatus}>
                    {row.status.replace(/_/g, " ")}
                  </Text>
                  <Text style={styles.historyMeta}>
                    By:{" "}
                    {row.changed_by
                      ? profilesById[row.changed_by]?.full_name || "Unknown"
                      : "System"}
                  </Text>
                  <Text style={styles.historyMeta}>
                    Time:{" "}
                    {row.created_at
                      ? new Date(row.created_at).toLocaleString()
                      : "-"}
                  </Text>
                  <Text style={styles.historyNote}>Note: {row.note || "-"}</Text>
                </View>
              ))
            )}
          </Card>

          {!!errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f8fc",
  },
  container: {
    flex: 1,
    backgroundColor: "#f6f8fc",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 40,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 15,
    color: "#475569",
    fontWeight: "600",
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 15,
    color: "#64748b",
    textAlign: "center",
    marginBottom: 18,
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 14,
  },
  heroCard: {
    backgroundColor: "#081534",
    borderRadius: 24,
    padding: 20,
    marginBottom: 14,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 4,
  },
  heroSubtitle: {
    color: "#cbd5e1",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 12,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  actionButton: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  actionButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "800",
  },
  actionButtonSecondary: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  actionButtonSecondaryText: {
    color: "#081534",
    fontSize: 15,
    fontWeight: "800",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#081534",
    flex: 1,
  },
  dropdownToggle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  dropdownToggleText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
  },
  collapsedText: {
    fontSize: 14,
    color: "#64748b",
    lineHeight: 21,
  },
  docGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  docButton: {
    flexGrow: 1,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 14,
    alignItems: "center",
    minWidth: 110,
  },
  docButtonText: {
    color: "#081534",
    fontWeight: "800",
    textAlign: "center",
  },
  infoText: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 8,
    lineHeight: 21,
  },
  memberChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#fff",
    marginRight: 10,
    minWidth: 110,
  },
  memberChipActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  memberChipText: {
    color: "#111827",
    fontWeight: "800",
    textAlign: "center",
  },
  memberChipTextActive: {
    color: "#fff",
  },
  memberChipRole: {
    color: "#64748b",
    fontSize: 12,
    textAlign: "center",
    marginTop: 4,
    textTransform: "capitalize",
  },
  memberChipRoleActive: {
    color: "#cbd5e1",
  },
  statusGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  statusButton: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  statusButtonActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  statusButtonText: {
    color: "#111827",
    fontWeight: "800",
    textTransform: "capitalize",
  },
  statusButtonTextActive: {
    color: "#fff",
  },
  orderItemCard: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 12,
  },
  orderItemCardWithBorder: {
    borderBottomWidth: 1,
    borderBottomColor: "#eef2f7",
  },
  itemImage: {
    width: 92,
    height: 92,
    borderRadius: 16,
    backgroundColor: "#e5e7eb",
  },
  itemImagePlaceholder: {
    width: 92,
    height: 92,
    borderRadius: 16,
    backgroundColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  itemImagePlaceholderText: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 12,
    textAlign: "center",
  },
  itemInfoWrap: {
    flex: 1,
    justifyContent: "center",
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
  },
  itemMeta: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 4,
  },
  itemTotal: {
    fontSize: 15,
    fontWeight: "900",
    color: "#081534",
    marginTop: 4,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  totalLabel: {
    color: "#475569",
    fontWeight: "700",
  },
  totalValue: {
    color: "#111827",
    fontWeight: "800",
  },
  finalTotalLabel: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 16,
  },
  finalTotalValue: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 18,
  },
  historyStatus: {
    fontSize: 15,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
    textTransform: "capitalize",
  },
  historyMeta: {
    fontSize: 13,
    color: "#64748b",
    marginBottom: 4,
  },
  historyNote: {
    fontSize: 14,
    color: "#334155",
    marginTop: 4,
  },
  emptySmallText: {
    fontSize: 14,
    color: "#64748b",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 24,
    padding: 20,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 16,
    lineHeight: 22,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 22,
  },
  primaryButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "800",
  },
  deliveryButtonRow: {
  flexDirection: "row",
  flexWrap: "wrap",
  gap: 8,
},
deliveryButtonDark: {
  flex: 1,
  minWidth: 90,
  backgroundColor: "#081534",
  borderRadius: 14,
  paddingVertical: 12,
  alignItems: "center",
},
deliveryButtonDarkText: {
  color: "#ffffff",
  fontWeight: "900",
},
deliveryButtonLight: {
  flex: 1,
  minWidth: 90,
  backgroundColor: "#ffffff",
  borderWidth: 1,
  borderColor: "#cbd5e1",
  borderRadius: 14,
  paddingVertical: 12,
  alignItems: "center",
},
deliveryButtonLightText: {
  color: "#081534",
  fontWeight: "900",
},
deliveryHelpText: {
  color: "#64748b",
  fontSize: 12,
  lineHeight: 18,
  marginTop: 10,
  fontWeight: "700",
},
});