import AsyncStorage from "@react-native-async-storage/async-storage";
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

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const PRODUCT_IMAGES_BUCKET = "product-images";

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
type ShipmentRow = {
  id: string;
  tracking_code?: string | null;
  order_id?: string | null;
  delivery_status?: string | null;
  current_status?: string | null;
};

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

function buildFallbackOrderNumber(id: string) {
  const clean = String(id || "").replace(/-/g, "").slice(0, 12);
  return `IND-${clean || "ORDER"}`;
}

function getProductTitle(order?: PublicOrderRow | null, product?: WorkProductRow | null) {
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

const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "processing",
  "ready",
  "out_for_delivery",
  "completed",
  "cancelled",
] as const;

const PAYMENT_STATUSES = [
  "unpaid",
  "partial",
  "paid",
  "refunded",
] as const;

export default function PublicOrderDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ orderId?: string | string[] }>();

  const orderId = useMemo(() => {
    const raw = params.orderId;
    if (Array.isArray(raw)) return raw[0];
    return raw;
  }, [params.orderId]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingAction, setSavingAction] = useState(false);

  const [order, setOrder] = useState<PublicOrderRow | null>(null);
  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [product, setProduct] = useState<WorkProductRow | null>(null);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [members, setMembers] = useState<AssignableMember[]>([]);
  const [errorText, setErrorText] = useState("");

  const [productImages, setProductImages] = useState<ProductImageRow[]>([]);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [docsOpen, setDocsOpen] = useState(false);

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

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const { data: membershipRows, error: membershipError } = await supabase
        .from("company_members")
        .select("user_id, role, member_status, company_id")
        .eq("user_id", uid)
        .eq("member_status", "active");

      if (membershipError) {
        throw new Error(membershipError.message);
      }

      const safeMembershipRows = ((membershipRows as any[]) || []).filter(
        (row) => !!row.company_id
      );

      if (safeMembershipRows.length === 0) {
        throw new Error("No active company membership found.");
      }

      const activeMembership =
        safeMembershipRows.find((row) => row.company_id === savedCompanyId) ||
        safeMembershipRows[0];

      const activeCompanyId = String(activeMembership.company_id);

      if (!savedCompanyId || savedCompanyId !== activeCompanyId) {
        await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeCompanyId);
      }

      const { data: rawOrderRow, error: rawOrderError } = await supabase
        .from("public_orders")
        .select(
          "id, user_id, buyer_profile_id, company_id, product_id, product_title, quantity, price_at_time, currency, order_status, payment_status, assigned_to, order_number, order_type, delivery_address, pickup_note, customer_note, internal_note, created_by, created_at, updated_at"
        )
        .eq("id", orderId)
        .maybeSingle();

      if (rawOrderError) throw new Error(rawOrderError.message);
      if (!rawOrderRow) throw new Error("Public order not found.");

      let safeOrder = rawOrderRow as PublicOrderRow;

      let linkedProduct: WorkProductRow | null = null;

      if (safeOrder.product_id) {
        const { data: productRow, error: productError } = await supabase
          .from("work_products")
          .select(
            "id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, unit_name"
          )
          .eq("id", safeOrder.product_id)
          .maybeSingle();

        if (productError) throw new Error(productError.message);

        linkedProduct = (productRow as WorkProductRow) || null;
        setProduct(linkedProduct);

        const { data: imageRows, error: imageError } = await supabase
          .from("work_product_images")
          .select(
            "id, product_id, company_id, image_path, position, is_cover, created_at"
          )
          .eq("product_id", safeOrder.product_id)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true })
          .order("created_at", { ascending: true });

        if (imageError) throw new Error(imageError.message);

        const safeImages = ((imageRows as ProductImageRow[]) || []).filter(
          (img) => !!img.image_path
        );

        setProductImages(safeImages);
        setSelectedImageIndex(0);
      } else {
        setProduct(null);
        setProductImages([]);
        setSelectedImageIndex(0);
      }

      const resolvedOrderCompanyId =
        safeOrder.company_id || linkedProduct?.company_id || null;

      if (!resolvedOrderCompanyId) {
        throw new Error("This public order is missing company information.");
      }

      if (String(resolvedOrderCompanyId) !== activeCompanyId) {
        throw new Error("This order does not belong to the active company.");
      }

      if (!safeOrder.company_id && resolvedOrderCompanyId) {
        safeOrder = {
          ...safeOrder,
          company_id: resolvedOrderCompanyId,
        };
      }

      setOrder(safeOrder);

const { data: shipmentRows } = await supabase
  .from("shipments")
  .select("id, tracking_code, order_id, delivery_status, current_status")
  .or(
    `order_id.eq.${safeOrder.id},order_id.eq.${safeOrder.order_number || ""}`
  )
  .order("created_at", { ascending: false })
  .limit(1);

const shipmentRow = shipmentRows && shipmentRows.length > 0 ? shipmentRows[0] : null;

setShipment((shipmentRow as ShipmentRow) || null);

      if (safeOrder.buyer_profile_id) {
        const { data: buyerRow, error: buyerError } = await supabase
          .from("buyer_profiles")
          .select("id, user_id, display_name")
          .eq("id", safeOrder.buyer_profile_id)
          .maybeSingle();

        if (buyerError) throw new Error(buyerError.message);
        setBuyerProfile((buyerRow as BuyerProfileRow) || null);
      } else {
        setBuyerProfile(null);
      }

      const { data: companyMemberRows, error: membersError } = await supabase
        .from("company_members")
        .select("user_id, role, member_status")
        .eq("company_id", activeCompanyId)
        .eq("member_status", "active");

      if (membersError) throw new Error(membersError.message);

      const safeCompanyMembers = (companyMemberRows as CompanyMemberRow[]) || [];

      const profileIds = [
        ...new Set(
          [
            safeOrder.assigned_to,
            safeOrder.created_by,
            ...safeCompanyMembers.map((row) => row.user_id),
          ].filter(Boolean)
        ),
      ] as string[];

      if (profileIds.length > 0) {
        const { data: profileRows, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        if (profilesError) throw new Error(profilesError.message);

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
      console.log("load public order detail error:", error?.message || error);
      setErrorText(error?.message || "Failed to load public order.");
      setOrder(null);
      setBuyerProfile(null);
      setProduct(null);
      setProfilesById({});
      setMembers([]);
      setProductImages([]);
      setSelectedImageIndex(0);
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

  const assignHandler = useCallback(
    async (userId: string | null) => {
      if (!order) return;

      try {
        setSavingAction(true);

        const { error } = await supabase
          .from("public_orders")
          .update({
            assigned_to: userId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", order.id);

        if (error) throw new Error(error.message);

        await loadData();
      } catch (error: any) {
        Alert.alert("Assign Error", error?.message || "Failed to assign handler.");
      } finally {
        setSavingAction(false);
      }
    },
    [order, loadData]
  );

  const updateOrderStatus = useCallback(
    async (nextStatus: string) => {
      if (!order) return;
      if ((order.order_status || "pending") === nextStatus) return;

      try {
        setSavingAction(true);

        const { error } = await supabase
          .from("public_orders")
          .update({
            order_status: nextStatus,
            updated_at: new Date().toISOString(),
          })
          .eq("id", order.id);

        if (error) throw new Error(error.message);

        await loadData();
      } catch (error: any) {
        Alert.alert("Status Error", error?.message || "Failed to update status.");
      } finally {
        setSavingAction(false);
      }
    },
    [order, loadData]
  );

  const updatePaymentStatus = useCallback(
    async (nextPaymentStatus: string) => {
      if (!order) return;
      if ((order.payment_status || "unpaid") === nextPaymentStatus) return;

      try {
        setSavingAction(true);

        const { error } = await supabase
          .from("public_orders")
          .update({
            payment_status: nextPaymentStatus,
            updated_at: new Date().toISOString(),
          })
          .eq("id", order.id);

        if (error) throw new Error(error.message);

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
    [order, loadData]
  );

  const buyerName = buyerProfile?.display_name || "Public Buyer";
  const currency = order?.currency || product?.currency || "SZL";
  const quantity = Number(order?.quantity || 0);
  const unitPrice = Number(order?.price_at_time || 0);
  const totalAmount = quantity * unitPrice;

  const createdByName = order?.created_by
    ? profilesById[order.created_by]?.full_name || "Unknown"
    : "Unknown";

  const assignedToName = order?.assigned_to
    ? profilesById[order.assigned_to]?.full_name || "Unknown"
    : "Unassigned";

  const safeOrderStatus = String(order?.order_status || "pending");
  const safePaymentStatus = String(order?.payment_status || "unpaid");

  const statusTone =
    safeOrderStatus === "completed"
      ? { bg: "#ecfdf5", color: "#166534", border: "#86efac" }
      : safeOrderStatus === "cancelled"
      ? { bg: "#fef2f2", color: "#b91c1c", border: "#fca5a5" }
      : safeOrderStatus === "pending"
      ? { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" }
      : { bg: "#eef2ff", color: "#3730a3", border: "#c7d2fe" };

  const paymentTone =
    safePaymentStatus === "paid"
      ? { bg: "#ecfdf5", color: "#166534", border: "#86efac" }
      : safePaymentStatus === "refunded"
      ? { bg: "#fef2f2", color: "#b91c1c", border: "#fca5a5" }
      : safePaymentStatus === "partial"
      ? { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" }
      : { bg: "#eef2ff", color: "#3730a3", border: "#c7d2fe" };

  const selectedImageUrl = useMemo(() => {
    if (!productImages.length) return "";
    return getPublicImageUrl(
      productImages[selectedImageIndex]?.image_path,
      productImages[selectedImageIndex]?.created_at
    );
  }, [productImages, selectedImageIndex]);

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ title: "Public Order" }} />
        <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#081534" />
            <Text style={styles.loadingText}>Loading public order...</Text>
          </View>
        </SafeAreaView>
      </>
    );
  }

  if (!order) {
    return (
      <>
        <Stack.Screen options={{ title: "Public Order" }} />
        <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
          <View style={styles.centerBox}>
            <Text style={styles.emptyTitle}>Public order not found</Text>
            {!!errorText ? <Text style={styles.emptyText}>{errorText}</Text> : null}
            <Pressable style={styles.primaryButton} onPress={() => router.back()}>
              <Text style={styles.primaryButtonText}>Go Back</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: "Public Order Detail",
          headerBackTitle: "Back",
        }}
      />

      <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.heroCard}>
            <Text style={styles.heroTitle} numberOfLines={2}>
              {order.order_number || buildFallbackOrderNumber(order.id)}
            </Text>
            <Text style={styles.heroSubtitle}>{buyerName}</Text>

            <View style={styles.badgeRow}>
              <Badge
                label={safeOrderStatus.replace(/_/g, " ")}
                bg={statusTone.bg}
                color={statusTone.color}
                border={statusTone.border}
              />
              <Badge
                label={safePaymentStatus.replace(/_/g, " ")}
                bg={paymentTone.bg}
                color={paymentTone.color}
                border={paymentTone.border}
              />
              <Badge
                label="individual"
                bg="#ecfeff"
                color="#155e75"
                border="#a5f3fc"
              />
            </View>
          </View>

          <View style={styles.actionRow}>
            <Pressable
              style={styles.actionButtonSecondary}
              onPress={() =>
                router.push({
                  pathname: "/company-stack/public-print-order/[orderId]",
                  params: { orderId: order.id },
                })
              }
            >
              <Text style={styles.actionButtonSecondaryText}>Print Order</Text>
            </Pressable>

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

          {order.order_type === "delivery" ? (
  <Card title="Delivery">
    {shipment?.id ? (
      <>
        <Text style={styles.infoText}>
          Tracking Code: {shipment.tracking_code || "-"}
        </Text>
        <Text style={styles.infoText}>
          Status: {shipment.delivery_status || shipment.current_status || "pending"}
        </Text>

        <View style={styles.actionRow}>
          <Pressable
            style={styles.actionButton}
            onPress={() =>
              router.push({
                pathname: "/company-stack/delivery-track",
                params: {
                  shipmentId: shipment.id,
                  deliveryId: shipment.id,
                  orderId: order.id,
                },
              })
            }
          >
            <Text style={styles.actionButtonText}>Track Delivery</Text>
          </Pressable>

          <Pressable
            style={styles.actionButtonSecondary}
            onPress={() =>
              router.push({
                pathname: "/company-stack/delivery-chat",
                params: {
                  shipmentId: shipment.id,
                  deliveryId: shipment.id,
                },
              })
            }
          >
            <Text style={styles.actionButtonSecondaryText}>Delivery Chat</Text>
          </Pressable>
        </View>
      </>
    ) : (
      <>
        <Text style={styles.infoText}>
          No delivery has been created for this public order yet.
        </Text>

        <Pressable
          style={styles.actionButton}
          onPress={() =>
            router.push({
              pathname: "/company-stack/delivery-create",
              params: {
                orderId: order.id,
                source: "public_order",
                companyId: order.company_id || "",
              },
            })
          }
        >
          <Text style={styles.actionButtonText}>Create Delivery</Text>
        </Pressable>
      </>
    )}
  </Card>
) : (
  <Card title="Pickup">
    <Text style={styles.infoText}>
      This order is marked for pickup. No delivery tracking is needed.
    </Text>
    <Text style={styles.infoText}>
      Pickup Note: {order.pickup_note || "-"}
    </Text>
  </Card>
)}

          <Card
            title="Documents"
            right={
              <Pressable
                onPress={() => setDocsOpen((prev) => !prev)}
                style={styles.collapseToggle}
              >
                <Text style={styles.collapseToggleText}>
                  {docsOpen ? "▲" : "▼"}
                </Text>
              </Pressable>
            }
          >
            {docsOpen ? (
              <View style={styles.docGrid}>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/public-print-order/[orderId]",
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
                      pathname: "/company-stack/public-invoice/[orderId]",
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
                      pathname: "/company-stack/public-receipt/[orderId]",
                      params: { orderId: order.id },
                    })
                  }
                  style={styles.docButton}
                >
                  <Text style={styles.docButtonText}>Receipt</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.collapsedHint}>Tap to open order documents</Text>
            )}
          </Card>

          <Card title="Product Pictures">
            {selectedImageUrl ? (
              <>
                <Image
                  source={{ uri: selectedImageUrl }}
                  style={styles.mainProductImage}
                  resizeMode="cover"
                />

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.thumbnailRow}
                >
                  {productImages.map((item, index) => {
                    const thumbUrl = getPublicImageUrl(
                      item.image_path,
                      item.created_at
                    );
                    const active = index === selectedImageIndex;

                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => setSelectedImageIndex(index)}
                        style={[
                          styles.thumbnailWrap,
                          active && styles.thumbnailWrapActive,
                        ]}
                      >
                        {thumbUrl ? (
                          <Image
                            source={{ uri: thumbUrl }}
                            style={styles.thumbnailImage}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={styles.thumbnailPlaceholder}>
                            <Text style={styles.thumbnailPlaceholderText}>IMG</Text>
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </>
            ) : (
              <View style={styles.imagePlaceholder}>
                <Text style={styles.imagePlaceholderText}>No product images</Text>
              </View>
            )}
          </Card>

          <Card title="Order Information">
            <Text style={styles.infoText}>
              Order Number: {order.order_number || buildFallbackOrderNumber(order.id)}
            </Text>
            <Text style={styles.infoText}>
              Order Type: {order.order_type || "pickup"}
            </Text>
            <Text style={styles.infoText}>Buyer Type: individual</Text>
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
                    onPress={() => assignHandler(member.user_id)}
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
                const isActive = safeOrderStatus === status;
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
                const isActive = safePaymentStatus === status;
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

          <Card title="Buyer Information">
            <Text style={styles.infoText}>Buyer: {buyerName}</Text>
            <Text style={styles.infoText}>
              Buyer Profile ID: {order.buyer_profile_id || "-"}
            </Text>
            <Text style={styles.infoText}>User ID: {order.user_id || "-"}</Text>
          </Card>

          <Card title="Order Delivery / Pickup">
            <Text style={styles.infoText}>
              Delivery Address: {order.delivery_address || "-"}
            </Text>
            <Text style={styles.infoText}>
              Pickup Note: {order.pickup_note || "-"}
            </Text>
            <Text style={styles.infoText}>
              Customer Note: {order.customer_note || "-"}
            </Text>
            <Text style={styles.infoText}>
              Internal Note: {order.internal_note || "-"}
            </Text>
          </Card>

          <Card title="Order Item">
            <Text style={styles.itemTitle}>{getProductTitle(order, product)}</Text>
            <Text style={styles.itemMeta}>
              Category: {product?.category || "-"}
            </Text>
            <Text style={styles.itemMeta}>
              Unit: {product?.unit_name || "-"}
            </Text>
            <Text style={styles.itemMeta}>Quantity: {quantity}</Text>
            <Text style={styles.itemMeta}>
              Unit Price: {currency} {unitPrice.toFixed(2)}
            </Text>
            <Text style={styles.itemTotal}>
              Total: {currency} {totalAmount.toFixed(2)}
            </Text>
          </Card>

          <Card title="Payment Summary">
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Subtotal</Text>
              <Text style={styles.totalValue}>
                {currency} {totalAmount.toFixed(2)}
              </Text>
            </View>

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Delivery Fee</Text>
              <Text style={styles.totalValue}>
                {currency} 0.00
              </Text>
            </View>

            <View style={styles.totalRow}>
              <Text style={styles.finalTotalLabel}>Total</Text>
              <Text style={styles.finalTotalValue}>
                {currency} {totalAmount.toFixed(2)}
              </Text>
            </View>
          </Card>

          {!!errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f6f8fc",
  },
  scrollContent: {
    padding: 16,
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
  collapseToggle: {
    width: 32,
    height: 32,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  collapseToggleText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
  },
  collapsedHint: {
    color: "#64748b",
    fontSize: 14,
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
  mainProductImage: {
    width: "100%",
    height: 260,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
    marginBottom: 12,
  },
  imagePlaceholder: {
    width: "100%",
    height: 220,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  imagePlaceholderText: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 16,
  },
  thumbnailRow: {
    paddingTop: 2,
    paddingBottom: 4,
  },
  thumbnailWrap: {
    width: 84,
    height: 84,
    borderRadius: 14,
    overflow: "hidden",
    marginRight: 10,
    borderWidth: 2,
    borderColor: "#e5e7eb",
    backgroundColor: "#fff",
  },
  thumbnailWrapActive: {
    borderColor: "#081534",
  },
  thumbnailImage: {
    width: "100%",
    height: "100%",
    backgroundColor: "#e5e7eb",
  },
  thumbnailPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e5e7eb",
  },
  thumbnailPlaceholderText: {
    color: "#64748b",
    fontWeight: "800",
  },
  infoText: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 8,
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
});