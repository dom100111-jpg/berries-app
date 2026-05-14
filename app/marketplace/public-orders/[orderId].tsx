import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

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

type CompanyRow = {
  id: string;
  name: string;
  code?: string | null;
  description?: string | null;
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

type ProductImageRow = {
  id: string;
  product_id: string;
  company_id?: string | null;
  image_path?: string | null;
  position?: number | null;
  is_cover?: boolean | null;
  created_at?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type ShipmentRow = {
  id: string;
  tracking_code?: string | null;
  order_id?: string | null;
  delivery_status?: string | null;
  current_status?: string | null;
};

function sanitizePath(path?: string | null) {
  if (!path) return "";
  return String(path).trim().replace(/^\/+/, "");
}

function getPublicImageUrl(path?: string | null, createdAt?: string | null) {
  const cleanPath = sanitizePath(path);
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    const version = createdAt
      ? encodeURIComponent(createdAt)
      : encodeURIComponent(cleanPath);
    return `${cleanPath}${cleanPath.includes("?") ? "&" : "?"}v=${version}`;
  }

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

function formatMoney(value?: number | string | null, currency?: string | null) {
  const num = Number(value || 0);
  return `${currency || "SZL"} ${num.toFixed(2)}`;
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
      style={[
        styles.badge,
        {
          backgroundColor: bg,
          borderColor: border,
        },
      ]}
    >
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

function getStatusTone(status?: string | null) {
  const safe = String(status || "pending").toLowerCase();

  if (safe === "completed") {
    return { bg: "#ecfdf5", color: "#166534", border: "#86efac" };
  }

  if (safe === "cancelled") {
    return { bg: "#fef2f2", color: "#b91c1c", border: "#fca5a5" };
  }

  if (safe === "pending") {
    return { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" };
  }

  return { bg: "#eef2ff", color: "#3730a3", border: "#c7d2fe" };
}

function getPaymentTone(status?: string | null) {
  const safe = String(status || "unpaid").toLowerCase();

  if (safe === "paid") {
    return { bg: "#ecfdf5", color: "#166534", border: "#86efac" };
  }

  if (safe === "refunded") {
    return { bg: "#fef2f2", color: "#b91c1c", border: "#fca5a5" };
  }

  if (safe === "partial") {
    return { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" };
  }

  return { bg: "#eef2ff", color: "#3730a3", border: "#c7d2fe" };
}

export default function MarketplacePublicOrderDetailScreen() {
  const params = useLocalSearchParams<{
    orderId?: string | string[];
  }>();

  const orderId = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [order, setOrder] = useState<PublicOrderRow | null>(null);
  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [product, setProduct] = useState<WorkProductRow | null>(null);
  const [productImages, setProductImages] = useState<ProductImageRow[]>([]);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [assignedProfile, setAssignedProfile] = useState<ProfileRow | null>(null);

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
      const user = authData.user;

      if (authError || !user) {
        setErrorText("You must be logged in to open this order.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: buyerRow } = await supabase
        .from("buyer_profiles")
        .select("id, user_id, display_name")
        .eq("user_id", user.id)
        .maybeSingle();

      const safeBuyerProfile = (buyerRow as BuyerProfileRow) || null;
      setBuyerProfile(safeBuyerProfile);

      let orderQuery = supabase
        .from("public_orders")
        .select(
          "id, user_id, buyer_profile_id, company_id, product_id, product_title, quantity, price_at_time, currency, order_status, payment_status, assigned_to, order_number, order_type, delivery_address, pickup_note, customer_note, internal_note, created_by, created_at, updated_at"
        )
        .eq("id", orderId);

      if (safeBuyerProfile?.id) {
        orderQuery = orderQuery.or(
          `user_id.eq.${user.id},buyer_profile_id.eq.${safeBuyerProfile.id}`
        );
      } else {
        orderQuery = orderQuery.eq("user_id", user.id);
      }

      const { data: orderRow, error: orderError } = await orderQuery.maybeSingle();

      if (orderError) {
        setErrorText(orderError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!orderRow) {
        setErrorText("Public order not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeOrder = orderRow as PublicOrderRow;
      setOrder(safeOrder);

      const { data: shipmentRow } = await supabase
  .from("shipments")
  .select("id, tracking_code, order_id, delivery_status, current_status")
  .eq("order_id", safeOrder.id)
  .order("created_at", { ascending: false })
  .limit(1)
  .maybeSingle();

setShipment((shipmentRow as ShipmentRow) || null);

      if (safeOrder.company_id) {
        const { data: companyRow } = await supabase
          .from("companies")
          .select("id, name, code, description")
          .eq("id", safeOrder.company_id)
          .maybeSingle();

        setCompany((companyRow as CompanyRow) || null);
      } else {
        setCompany(null);
      }

      if (safeOrder.product_id) {
        const { data: productRow } = await supabase
          .from("work_products")
          .select(
            "id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, unit_name"
          )
          .eq("id", safeOrder.product_id)
          .maybeSingle();

        const safeProduct = (productRow as WorkProductRow) || null;
        setProduct(safeProduct);

        const { data: imageRows } = await supabase
          .from("work_product_images")
          .select(
            "id, product_id, company_id, image_path, position, is_cover, created_at"
          )
          .eq("product_id", safeOrder.product_id)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true })
          .order("created_at", { ascending: true });

        const safeImages = ((imageRows as ProductImageRow[]) ?? []).filter(
          (img) => !!img.image_path
        );

        setProductImages(safeImages);
        setSelectedImageIndex(0);
      } else {
        setProduct(null);
        setProductImages([]);
        setSelectedImageIndex(0);
      }

      if (safeOrder.assigned_to) {
        const { data: profileRow } = await supabase
          .from("profiles")
          .select("id, full_name")
          .eq("id", safeOrder.assigned_to)
          .maybeSingle();

        setAssignedProfile((profileRow as ProfileRow) || null);
      } else {
        setAssignedProfile(null);
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load public order.");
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

  const productTitle = useMemo(() => getProductTitle(order, product), [order, product]);

  const quantity = useMemo(() => Number(order?.quantity || 0), [order?.quantity]);
  const unitPrice = useMemo(() => Number(order?.price_at_time || 0), [order?.price_at_time]);
  const totalAmount = useMemo(() => quantity * unitPrice, [quantity, unitPrice]);

  const selectedImageUrl = useMemo(() => {
    if (!productImages.length) return "";
    return getPublicImageUrl(
      productImages[selectedImageIndex]?.image_path,
      productImages[selectedImageIndex]?.created_at
    );
  }, [productImages, selectedImageIndex]);

  const orderStatusTone = useMemo(
    () => getStatusTone(order?.order_status),
    [order?.order_status]
  );

  const paymentTone = useMemo(
    () => getPaymentTone(order?.payment_status),
    [order?.payment_status]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading order...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Public order not found</Text>
          {!!errorText && <Text style={styles.emptyText}>{errorText}</Text>}

          <Pressable
            style={styles.primaryButton}
            onPress={() => router.replace("/marketplace/public-orders")}
          >
            <Text style={styles.primaryButtonText}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Pressable
          onPress={() => router.replace("/marketplace/public-orders")}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroBox}>
          <Text style={styles.heroMiniTitle}>PUBLIC ORDER DETAIL</Text>
          <Text style={styles.heroTitle}>
            {order.order_number || buildFallbackOrderNumber(order.id)}
          </Text>
          <Text style={styles.heroText}>
            {company?.name || "Company"} • {buyerProfile?.display_name || "Public Buyer"}
          </Text>

          <View style={styles.heroBadgeRow}>
            <Badge
              label={String(order.order_status || "pending").replace(/_/g, " ")}
              bg={orderStatusTone.bg}
              color={orderStatusTone.color}
              border={orderStatusTone.border}
            />
            <Badge
              label={String(order.payment_status || "unpaid").replace(/_/g, " ")}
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

        <Card title="Product Pictures">
          {selectedImageUrl ? (
            <Image
              source={{ uri: selectedImageUrl }}
              style={styles.mainImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.imagePlaceholder}>
              <Text style={styles.imagePlaceholderText}>No product image</Text>
            </View>
          )}

          {productImages.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbnailRow}
            >
              {productImages.map((item, index) => {
                const thumbUrl = getPublicImageUrl(item.image_path, item.created_at);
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
          ) : (
            <Text style={styles.mutedText}>No uploaded pictures for this product.</Text>
          )}
        </Card>

        <Card title="Order Item">
          <Text style={styles.itemTitle}>{productTitle}</Text>
          <Text style={styles.infoText}>Category: {product?.category || "-"}</Text>
          <Text style={styles.infoText}>Unit: {product?.unit_name || "-"}</Text>
          <Text style={styles.infoText}>Quantity: {quantity}</Text>
          <Text style={styles.infoText}>
            Unit Price: {formatMoney(unitPrice, order.currency || product?.currency)}
          </Text>
          <Text style={styles.itemTotal}>
            Total: {formatMoney(totalAmount, order.currency || product?.currency)}
          </Text>
        </Card>

        <Card title="Order Information">
          <Text style={styles.infoText}>
            Order Number: {order.order_number || buildFallbackOrderNumber(order.id)}
          </Text>
          <Text style={styles.infoText}>
            Order Type: {order.order_type || "pickup"}
          </Text>

{order.order_type === "delivery" ? (
  <>
    <Text style={styles.infoText}>
      Delivery Status:{" "}
      {shipment?.delivery_status ||
        shipment?.current_status ||
        "Waiting for company to create delivery"}
    </Text>

    {shipment?.id ? (
      <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
        <Pressable
          onPress={() =>
            router.push({
              pathname: "/company-stack/delivery-track",
              params: {
                shipmentId: shipment.id,
                deliveryId: shipment.id,
                trackingCode: shipment.tracking_code || "",
                orderId: order.id,
              },
            })
          }
          style={{
            flex: 1,
            backgroundColor: "#081534",
            borderRadius: 14,
            paddingVertical: 12,
            alignItems: "center",
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "900" }}>Track</Text>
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
          style={{
            flex: 1,
            backgroundColor: "#ffffff",
            borderWidth: 1,
            borderColor: "#081534",
            borderRadius: 14,
            paddingVertical: 12,
            alignItems: "center",
          }}
        >
          <Text style={{ color: "#081534", fontWeight: "900" }}>Chat</Text>
        </Pressable>
      </View>
    ) : null}
  </>
) : null}

          <Text style={styles.infoText}>
            Status: {String(order.order_status || "pending").replace(/_/g, " ")}
          </Text>
          <Text style={styles.infoText}>
            Payment: {String(order.payment_status || "unpaid").replace(/_/g, " ")}
          </Text>
          <Text style={styles.infoText}>
            Handler: {assignedProfile?.full_name || "Unassigned"}
          </Text>
          <Text style={styles.infoText}>
            Placed: {order.created_at ? new Date(order.created_at).toLocaleString() : "-"}
          </Text>
          <Text style={styles.infoText}>
            Updated: {order.updated_at ? new Date(order.updated_at).toLocaleString() : "-"}
          </Text>
        </Card>

        <Card title="Company">
          <Text style={styles.infoText}>Company: {company?.name || "-"}</Text>
          <Text style={styles.infoText}>Code: {company?.code || "-"}</Text>
          <Text style={styles.infoText}>
            Description: {company?.description || "-"}
          </Text>
        </Card>

        <Card title="Delivery / Pickup">
          <Text style={styles.infoText}>
            Delivery Address: {order.delivery_address || "-"}
          </Text>
          <Text style={styles.infoText}>Pickup Note: {order.pickup_note || "-"}</Text>
          <Text style={styles.infoText}>
            Customer Note: {order.customer_note || "-"}
          </Text>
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
    backgroundColor: "rgba(243,244,246,0.82)",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 30,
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
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  heroBox: {
    backgroundColor: "rgba(8,21,52,0.94)",
    borderRadius: 28,
    padding: 20,
    marginBottom: 16,
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroText: {
    color: "#dbeafe",
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 12,
  },
  heroBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.78)",
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 14,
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
  mainImage: {
    width: "100%",
    height: 300,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
    marginBottom: 12,
  },
  imagePlaceholder: {
    width: "100%",
    height: 300,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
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
    width: 86,
    height: 86,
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
  itemTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  itemTotal: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 16,
    marginTop: 6,
  },
  infoText: {
    color: "#475569",
    marginBottom: 8,
    lineHeight: 21,
  },
  mutedText: {
    color: "#64748b",
    lineHeight: 21,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    textAlign: "center",
    marginBottom: 16,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 22,
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 15,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.92)",
    borderRadius: 24,
    padding: 18,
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