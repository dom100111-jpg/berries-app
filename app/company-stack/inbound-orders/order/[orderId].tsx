import { supabase } from "../../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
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

const PRODUCT_BUCKET = "marketplace-products";

type InboundOrderRow = {
  id: string;
  company_id: string;
  supplier_user_id: string;
  supplier_profile_id?: string | null;
  cart_id?: string | null;
  status:
    | "pending"
    | "confirmed"
    | "processing"
    | "ready"
    | "out_for_delivery"
    | "completed"
    | "cancelled";
  order_total?: number | string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type InboundOrderItemRow = {
  id: string;
  order_id: string;
  product_id: string;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  line_total?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type SellerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  city?: string | null;
  country?: string | null;
  description?: string | null;
};

type ProductRow = {
  id: string;
  seller_id: string;
  album_id?: string | null;
  title?: string | null;
  description?: string | null;
  price?: number | string | null;
  image_path?: string | null;
  status?: string | null;
  visibility?: string | null;
  category?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  image_path?: string | null;
  is_cover?: boolean | null;
  position?: number | null;
  created_at?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type DisplayItem = {
  orderItemId: string;
  productId: string;
  title: string;
  description: string;
  category: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  imageUrl: string;
};

type ShipmentRow = {
  id: string;
  tracking_code?: string | null;
  order_id?: string | null;
  delivery_status?: string | null;
  current_status?: string | null;
};

function resolveImageUrl(path?: string | null, updatedAt?: string | null) {
  if (!path) return "";

  const cleanPath = String(path).trim();
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    const version = updatedAt
      ? encodeURIComponent(updatedAt)
      : encodeURIComponent(cleanPath);

    return `${cleanPath}${cleanPath.includes("?") ? "&" : "?"}v=${version}`;
  }

  const normalized = cleanPath.replace(/^\/+/, "");
  if (!normalized) return "";

  const { data } = supabase.storage.from(PRODUCT_BUCKET).getPublicUrl(normalized);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(normalized);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function getMoney(value?: number | string | null) {
  const num = Number(value || 0);
  return `SZL ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
}

function mapBuyerFacingStatus(status: InboundOrderRow["status"]) {
  switch (status) {
    case "pending":
      return "Pending";
    case "confirmed":
      return "Confirmed";
    case "processing":
      return "Processing";
    case "ready":
      return "Ready";
    case "out_for_delivery":
      return "On the way";
    case "completed":
      return "Received";
    case "cancelled":
      return "Cancelled";
    default:
      return "Pending";
  }
}

function getStatusTone(status: InboundOrderRow["status"]) {
  if (status === "completed") {
    return { bg: "#dcfce7", text: "#166534", border: "#86efac" };
  }

  if (status === "cancelled") {
    return { bg: "#fef2f2", text: "#b91c1c", border: "#fca5a5" };
  }

  if (status === "pending") {
    return { bg: "#fef3c7", text: "#92400e", border: "#fde68a" };
  }

  if (status === "confirmed") {
    return { bg: "#e0f2fe", text: "#075985", border: "#bae6fd" };
  }

  if (status === "processing") {
    return { bg: "#dbeafe", text: "#1d4ed8", border: "#bfdbfe" };
  }

  if (status === "ready") {
    return { bg: "#ede9fe", text: "#6d28d9", border: "#ddd6fe" };
  }

  if (status === "out_for_delivery") {
    return { bg: "#eef2ff", text: "#3730a3", border: "#c7d2fe" };
  }

  return { bg: "#f8fafc", text: "#334155", border: "#cbd5e1" };
}

function StatusBadge({ status }: { status: InboundOrderRow["status"] }) {
  const tone = getStatusTone(status);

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
        {mapBuyerFacingStatus(status)}
      </Text>
    </View>
  );
}

function ReadOnlyStatusPill({
  status,
  active,
}: {
  status: InboundOrderRow["status"];
  active: boolean;
}) {
  const tone = getStatusTone(status);

  return (
    <View
      style={[
        styles.statusPill,
        active
          ? {
              backgroundColor: tone.bg,
              borderColor: tone.border,
            }
          : styles.statusPillInactive,
      ]}
    >
      <Text
        style={[
          styles.statusPillText,
          active
            ? { color: tone.text }
            : styles.statusPillTextInactive,
        ]}
      >
        {mapBuyerFacingStatus(status)}
      </Text>
    </View>
  );
}

export default function InboundOrderDetailScreen() {
  const params = useLocalSearchParams<{ orderId?: string | string[] }>();
  const orderId = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [order, setOrder] = useState<InboundOrderRow | null>(null);
  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [createdByProfile, setCreatedByProfile] = useState<ProfileRow | null>(null);
  const [items, setItems] = useState<DisplayItem[]>([]);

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

      const { data: orderRow, error: orderError } = await supabase
        .from("inbound_orders")
        .select(
          "id, company_id, supplier_user_id, supplier_profile_id, cart_id, status, order_total, created_by, created_at, updated_at"
        )
        .eq("id", orderId)
        .maybeSingle();

      if (orderError) throw new Error(orderError.message);

      const safeOrder = (orderRow as InboundOrderRow | null) || null;

      if (!safeOrder) {
        setOrder(null);
        setSellerProfile(null);
        setCreatedByProfile(null);
        setItems([]);
        setErrorText("Order not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setOrder(safeOrder);

      const { data: shipmentRow } = await supabase
  .from("shipments")
  .select("id, tracking_code, order_id, delivery_status, current_status")
  .eq("order_id", safeOrder.id)
  .order("created_at", { ascending: false })
  .limit(1)
  .maybeSingle();

setShipment((shipmentRow as ShipmentRow) || null);

      let foundSellerProfile: SellerProfileRow | null = null;

      if (safeOrder.supplier_profile_id) {
        const { data, error } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .eq("id", safeOrder.supplier_profile_id)
          .maybeSingle();

        if (error) throw new Error(error.message);
        foundSellerProfile = (data as SellerProfileRow | null) || null;
      }

      if (!foundSellerProfile && safeOrder.supplier_user_id) {
        const { data, error } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .eq("user_id", safeOrder.supplier_user_id)
          .maybeSingle();

        if (error) throw new Error(error.message);
        foundSellerProfile = (data as SellerProfileRow | null) || null;
      }

      setSellerProfile(foundSellerProfile || null);

      if (safeOrder.created_by) {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name")
          .eq("id", safeOrder.created_by)
          .maybeSingle();

        if (error) throw new Error(error.message);
        setCreatedByProfile((data as ProfileRow | null) || null);
      } else {
        setCreatedByProfile(null);
      }

      const { data: itemRows, error: itemsError } = await supabase
        .from("inbound_order_items")
        .select("id, order_id, product_id, quantity, unit_price, line_total, created_at, updated_at")
        .eq("order_id", safeOrder.id)
        .order("created_at", { ascending: true });

      if (itemsError) throw new Error(itemsError.message);

      const safeItems = (itemRows as InboundOrderItemRow[]) ?? [];

      if (safeItems.length === 0) {
        setItems([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const productIds = safeItems.map((item) => item.product_id).filter(Boolean);

      const { data: productRows, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, album_id, title, description, price, image_path, status, visibility, category, updated_at, created_at"
        )
        .in("id", productIds);

      if (productError) throw new Error(productError.message);

      const productMap = new Map<string, ProductRow>();
      for (const row of ((productRows as ProductRow[]) ?? [])) {
        productMap.set(row.id, row);
      }

      const { data: imageRows, error: imageError } = await supabase
        .from("marketplace_product_images")
        .select("id, product_id, image_path, is_cover, position, created_at")
        .in("product_id", productIds)
        .order("is_cover", { ascending: false })
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });

      if (imageError) throw new Error(imageError.message);

      const imageMap = new Map<string, ProductImageRow>();
      for (const row of ((imageRows as ProductImageRow[]) ?? [])) {
        if (!imageMap.has(row.product_id)) {
          imageMap.set(row.product_id, row);
        }
      }

      const displayItems: DisplayItem[] = safeItems.map((item) => {
        const product = productMap.get(item.product_id);
        const firstImage = imageMap.get(item.product_id);

        const quantity = Number(item.quantity || 0);
        const unitPrice = Number(item.unit_price || product?.price || 0);
        const lineTotal = Number(item.line_total || quantity * unitPrice);

        const imageUrl = firstImage?.image_path
          ? resolveImageUrl(firstImage.image_path, firstImage.created_at || null)
          : resolveImageUrl(
              product?.image_path || "",
              product?.updated_at || product?.created_at || null
            );

        return {
          orderItemId: item.id,
          productId: item.product_id,
          title: product?.title || "Untitled Product",
          description: product?.description || "",
          category: product?.category || "",
          quantity,
          unitPrice,
          lineTotal,
          imageUrl,
        };
      });

      setItems(displayItems);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load inbound order.");
      setOrder(null);
      setSellerProfile(null);
      setCreatedByProfile(null);
      setItems([]);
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

  const supplierTitle =
    sellerProfile?.store_name ||
    sellerProfile?.display_name ||
    "Unknown Supplier";

  const totalItems = useMemo(() => {
    return items.reduce((sum, item) => sum + item.quantity, 0);
  }, [items]);

  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + item.lineTotal, 0);
  }, [items]);

  const currentStepIndex = useMemo(() => {
    if (!order) return -1;

    const steps: InboundOrderRow["status"][] = [
      "pending",
      "confirmed",
      "processing",
      "ready",
      "out_for_delivery",
      "completed",
    ];

    return steps.indexOf(order.status);
  }, [order]);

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
        <View style={styles.container}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/inbound-orders");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>Order not found</Text>
            <Text style={styles.emptyText}>{errorText || "Could not find this order."}</Text>

            <Pressable
              onPress={() => router.replace("/company-stack/inbound-orders")}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Back to Inbound Orders</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/inbound-orders");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>INBOUND ORDER</Text>
          <Text style={styles.heroTitle}>Order {order.id.slice(0, 8)}</Text>
          <Text style={styles.heroSub}>Supplier: {supplierTitle}</Text>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Order Status</Text>
          <StatusBadge status={order.status} />

          <View style={styles.statusRow}>
            {(
              [
                "pending",
                "confirmed",
                "processing",
                "ready",
                "out_for_delivery",
                "completed",
                "cancelled",
              ] as const
            ).map((item, index) => {
              const active =
                order.status === item ||
                (currentStepIndex >= 0 &&
                  item !== "cancelled" &&
                  index <= currentStepIndex &&
                  !["cancelled"].includes(order.status));

              return (
                <ReadOnlyStatusPill
                  key={item}
                  status={item}
                  active={active}
                />
              );
            })}
          </View>

          <Text style={styles.statusHelpText}>
            This progress is updated by the supplier. Your company can only view it here.
          </Text>
        </View>
 <View style={{ flexDirection: "row", gap: 8, marginTop: 10, marginBottom: 12 }}>
  <Pressable
    onPress={() => {
      if (!shipment?.id) {
        Alert.alert("No delivery yet", "The seller has not created delivery for this order yet.");
        return;
      }

      router.push({
        pathname: "/company-stack/delivery-track",
        params: {
          shipmentId: shipment.id,
          deliveryId: shipment.id,
          trackingCode: shipment.tracking_code || "",
          orderId: order.id,
        },
      });
    }}
    style={{
      flex: 1,
      backgroundColor: "#ffffff",
      borderWidth: 1,
      borderColor: "#081534",
      borderRadius: 14,
      paddingVertical: 11,
      alignItems: "center",
      opacity: shipment?.id ? 1 : 0.45,
    }}
  >
    <Text style={{ color: "#081534", fontWeight: "900", fontSize: 12 }}>
      📍 Track
    </Text>
  </Pressable>

  <Pressable
    onPress={() => {
      if (!shipment?.id) {
        Alert.alert("No chat yet", "Delivery chat will open after the seller assigns a driver.");
        return;
      }

      router.push({
        pathname: "/company-stack/delivery-chat",
        params: {
          shipmentId: shipment.id,
          deliveryId: shipment.id,
          orderId: order.id,
        },
      });
    }}
    style={{
      flex: 1,
      backgroundColor: "#ffffff",
      borderWidth: 1,
      borderColor: "#081534",
      borderRadius: 14,
      paddingVertical: 11,
      alignItems: "center",
      opacity: shipment?.id ? 1 : 0.45,
    }}
  >
    <Text style={{ color: "#081534", fontWeight: "900", fontSize: 12 }}>
      💬 Chat
    </Text>
  </Pressable>

  <Pressable
    onPress={() => {
      if (!shipment?.id) {
        Alert.alert("No delivery yet", "There is no delivery proof to confirm yet.");
        return;
      }

      router.push({
        pathname: "/company-stack/delivery-proof",
        params: {
          shipmentId: shipment.id,
          deliveryId: shipment.id,
          orderId: order.id,
        },
      });
    }}
    style={{
      flex: 1,
      backgroundColor: "#dcfce7",
      borderWidth: 1,
      borderColor: "#86efac",
      borderRadius: 14,
      paddingVertical: 11,
      alignItems: "center",
      opacity: shipment?.id ? 1 : 0.45,
    }}
  >
    <Text style={{ color: "#166534", fontWeight: "900", fontSize: 12 }}>
      ✅ Confirm
    </Text>
  </Pressable>
</View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Order Summary</Text>
          <Text style={styles.infoLine}>Supplier: {supplierTitle}</Text>
          <Text style={styles.infoLine}>Created By: {createdByProfile?.full_name || "Unknown"}</Text>
          <Text style={styles.infoLine}>Total Items: {totalItems}</Text>
          <Text style={styles.infoLine}>
            Order Total: {getMoney(order.order_total || subtotal)}
          </Text>
          <Text style={styles.infoLine}>
            Created: {order.created_at ? new Date(order.created_at).toLocaleString() : "—"}
          </Text>
          <Text style={styles.infoLine}>
            Updated: {order.updated_at ? new Date(order.updated_at).toLocaleString() : "—"}
          </Text>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Supplier Details</Text>
          <Text style={styles.infoLine}>Store: {supplierTitle}</Text>
          <Text style={styles.infoLine}>Phone: {sellerProfile?.phone || "—"}</Text>
          <Text style={styles.infoLine}>
            Location: {sellerProfile?.city || "—"}
            {sellerProfile?.city && sellerProfile?.country ? ", " : ""}
            {sellerProfile?.country || ""}
          </Text>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Order Items ({items.length})</Text>

          {items.length === 0 ? (
            <Text style={styles.emptyText}>No order items found.</Text>
          ) : (
            items.map((item, index) => (
              <View
                key={item.orderItemId}
                style={[
                  styles.itemRow,
                  index === items.length - 1 && { borderBottomWidth: 0 },
                ]}
              >
                {item.imageUrl ? (
                  <Image source={{ uri: item.imageUrl }} style={styles.itemImage} resizeMode="cover" />
                ) : (
                  <View style={styles.itemFallback}>
                    <Text style={styles.itemFallbackText}>IMG</Text>
                  </View>
                )}

                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{item.title}</Text>
                  <Text style={styles.itemMeta}>{item.category || "No category"}</Text>
                  <Text style={styles.itemMeta}>Quantity: {item.quantity}</Text>
                  <Text style={styles.itemMeta}>Unit: {getMoney(item.unitPrice)}</Text>
                  <Text style={styles.itemTotal}>Line Total: {getMoney(item.lineTotal)}</Text>
                </View>
              </View>
            ))
          )}
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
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
    fontWeight: "600",
  },

  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },

  heroCard: {
    backgroundColor: "rgba(230,240,255,0.72)",
    borderRadius: 24,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 26,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroSub: {
    color: "#23408e",
    lineHeight: 21,
    fontSize: 14,
    fontWeight: "700",
  },

  sectionCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 14,
    marginBottom: 12,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 10,
  },

  statusRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  statusPillInactive: {
    backgroundColor: "#ffffff",
    borderColor: "#dbe7ff",
  },
  statusPillText: {
    fontWeight: "800",
    textTransform: "capitalize",
    fontSize: 12,
  },
  statusPillTextInactive: {
    color: "#64748b",
  },
  statusHelpText: {
    marginTop: 12,
    color: "#64748b",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },

  infoLine: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 6,
    fontWeight: "600",
  },

  itemRow: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eef2ff",
  },
  itemImage: {
    width: 92,
    height: 92,
    borderRadius: 16,
    backgroundColor: "#e5e7eb",
  },
  itemFallback: {
    width: 92,
    height: 92,
    borderRadius: 16,
    backgroundColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  itemFallbackText: {
    color: "#475569",
    fontWeight: "900",
  },
  itemTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 16,
    marginBottom: 4,
  },
  itemMeta: {
    color: "#64748b",
    fontSize: 13,
    marginBottom: 3,
    fontWeight: "600",
  },
  itemTotal: {
    color: "#081534",
    fontSize: 14,
    marginTop: 4,
    fontWeight: "900",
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
    lineHeight: 20,
  },

  emptyWrap: {
    backgroundColor: "#fff",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 24,
  },
  emptyTitle: {
    color: "#111827",
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 8,
  },
  emptyText: {
    color: "#6b7280",
    fontSize: 16,
    lineHeight: 22,
    marginBottom: 16,
  },

  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
  },
});