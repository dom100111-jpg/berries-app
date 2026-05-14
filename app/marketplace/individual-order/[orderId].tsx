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

const PRODUCT_BUCKET = "marketplace-products";

type BuyerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
};

type MarketplaceOrderRow = {
  id: string;
  seller_id?: string | null;
  buyer_profile_id?: string | null;
  user_id?: string | null;
  product_id?: string | null;
  product_title?: string | null;
  quantity?: number | string | null;
  price_at_time?: number | string | null;
  currency?: string | null;
  order_number?: string | null;
  order_status?: string | null;
  payment_status?: string | null;
  order_type?: string | null;
  source_type?: string | null;
  buyer_note?: string | null;
  seller_note?: string | null;
  delivery_address?: string | null;
  pickup_note?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type MarketplaceOrderItemRow = {
  id: string;
  order_id: string;
  product_id?: string | null;
  product_title?: string | null;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  total_price?: number | string | null;
  currency?: string | null;
  created_at?: string | null;
};

type MarketplaceProductRow = {
  id: string;
  seller_id?: string | null;
  title?: string | null;
  description?: string | null;
  price?: number | string | null;
  image_path?: string | null;
  status?: string | null;
  category?: string | null;
  condition_label?: string | null;
  stock_quantity?: number | string | null;
  country?: string | null;
  city?: string | null;
  phone?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type SellerProfileRow = {
  id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  description?: string | null;
};

type ShipmentRow = {
  id: string;
  tracking_code?: string | null;
  order_id?: string | null;
  delivery_status?: string | null;
  current_status?: string | null;
  assigned_to_user_id?: string | null;
  assigned_driver_id?: string | null;
  current_handler_user_id?: string | null;
};

function getPublicImageUrl(path?: string | null, updatedAt?: string | null) {
  if (!path) return "";

  const trimmed = String(path).trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const version = updatedAt
      ? encodeURIComponent(updatedAt)
      : encodeURIComponent(trimmed);
    return `${trimmed}${trimmed.includes("?") ? "&" : "?"}v=${version}`;
  }

  const cleanPath = trimmed.replace(/^\/+/, "");
  if (!cleanPath) return "";

  const { data } = supabase.storage.from(PRODUCT_BUCKET).getPublicUrl(cleanPath);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(cleanPath);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function formatMoney(value?: number | string | null, currency?: string | null) {
  const numeric = Number(value || 0);
  return `${currency || "SZL"} ${
    Number.isFinite(numeric) ? numeric.toFixed(2) : "0.00"
  }`;
}

function getStatusTone(status?: string | null) {
  const safe = String(status || "pending").toLowerCase();

  if (safe === "paid" || safe === "delivered" || safe === "completed") {
    return {
      bg: "rgba(220,252,231,0.92)",
      border: "#86efac",
      text: "#166534",
    };
  }

  if (safe === "cancelled" || safe === "rejected") {
    return {
      bg: "rgba(254,226,226,0.92)",
      border: "#fca5a5",
      text: "#991b1b",
    };
  }

  if (
    safe === "processing" ||
    safe === "approved" ||
    safe === "ready" ||
    safe === "ready_for_pickup" ||
    safe === "out_for_delivery" ||
    safe === "confirmed"
  ) {
    return {
      bg: "rgba(219,234,254,0.92)",
      border: "#93c5fd",
      text: "#1d4ed8",
    };
  }

  return {
    bg: "rgba(238,242,255,0.92)",
    border: "#c7d2fe",
    text: "#3730a3",
  };
}

function StatusPill({
  label,
  type = "order",
}: {
  label: string;
  type?: "order" | "payment";
}) {
  const tone = getStatusTone(label);

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: tone.bg,
          borderColor: tone.border,
        },
      ]}
    >
      <Text style={[styles.pillText, { color: tone.text }]}>
        {String(label || "").replace(/_/g, " ")}
      </Text>
    </View>
  );
}

function InfoRow({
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
    <Text style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}: </Text>
      {safe}
    </Text>
  );
}

export default function IndividualOrderDetailScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string | string[] }>();
  const safeOrderId = Array.isArray(orderId) ? orderId[0] : orderId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [order, setOrder] = useState<MarketplaceOrderRow | null>(null);
  const [items, setItems] = useState<MarketplaceOrderItemRow[]>([]);
  const [productById, setProductById] = useState<Record<string, MarketplaceProductRow>>({});
  const [seller, setSeller] = useState<SellerProfileRow | null>(null);
  const [shipment, setShipment] = useState<ShipmentRow | null>(null);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      if (!safeOrderId) {
        setErrorText("Missing order id.");
        setBuyerProfile(null);
        setOrder(null);
        setItems([]);
        setProductById({});
        setSeller(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(authError.message);
        setBuyerProfile(null);
        setOrder(null);
        setItems([]);
        setProductById({});
        setSeller(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const user = authData.user;
      if (!user) {
        setErrorText("No logged in user found.");
        setBuyerProfile(null);
        setOrder(null);
        setItems([]);
        setProductById({});
        setSeller(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: buyerRow, error: buyerError } = await supabase
        .from("buyer_profiles")
        .select("id, user_id, display_name, phone, country, city")
        .eq("user_id", user.id)
        .maybeSingle();

      if (buyerError) {
        setErrorText(buyerError.message);
        setBuyerProfile(null);
        setOrder(null);
        setItems([]);
        setProductById({});
        setSeller(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!buyerRow) {
        setErrorText("Buyer profile not found.");
        setBuyerProfile(null);
        setOrder(null);
        setItems([]);
        setProductById({});
        setSeller(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeBuyer = buyerRow as BuyerProfileRow;
      setBuyerProfile(safeBuyer);

      const { data: orderRow, error: orderError } = await supabase
        .from("marketplace_orders")
        .select(
          "id, seller_id, buyer_profile_id, user_id, product_id, product_title, quantity, price_at_time, currency, order_number, order_status, payment_status, order_type, source_type, buyer_note, seller_note, delivery_address, pickup_note, created_at, updated_at"
        )
        .eq("id", safeOrderId)
        .eq("buyer_profile_id", safeBuyer.id)
        .maybeSingle();

      if (orderError) {
        setErrorText(orderError.message);
        setOrder(null);
        setItems([]);
        setProductById({});
        setSeller(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!orderRow) {
        setErrorText("Order not found.");
        setOrder(null);
        setItems([]);
        setProductById({});
        setSeller(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeOrder = orderRow as MarketplaceOrderRow;
      setOrder(safeOrder);

      const { data: itemRows, error: itemError } = await supabase
        .from("marketplace_order_items")
        .select(
          "id, order_id, product_id, product_title, quantity, unit_price, total_price, currency, created_at"
        )
        .eq("order_id", safeOrder.id)
        .order("created_at", { ascending: true });

      if (itemError) {
        setErrorText(itemError.message);
        setItems([]);
        setProductById({});
        setSeller(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      let safeItems = (itemRows as MarketplaceOrderItemRow[]) ?? [];

      if (safeItems.length === 0 && (safeOrder.product_id || safeOrder.product_title)) {
        const qty = Number(safeOrder.quantity || 1);
        const unit = Number(safeOrder.price_at_time || 0);

        safeItems = [
          {
            id: `${safeOrder.id}-fallback`,
            order_id: safeOrder.id,
            product_id: safeOrder.product_id || null,
            product_title: safeOrder.product_title || "Product",
            quantity: qty,
            unit_price: unit,
            total_price: qty * unit,
            currency: safeOrder.currency || "SZL",
            created_at: safeOrder.created_at || null,
          },
        ];
      }

      setItems(safeItems);

      const productIds = [
        ...new Set(
          safeItems
            .map((item) => item.product_id)
            .filter((value): value is string => !!value)
            .concat(safeOrder.product_id ? [safeOrder.product_id] : [])
        ),
      ];

      const nextProductMap: Record<string, MarketplaceProductRow> = {};

      if (productIds.length > 0) {
        const { data: productRows, error: productError } = await supabase
          .from("marketplace_products")
          .select(
            "id, seller_id, title, description, price, image_path, status, category, condition_label, stock_quantity, country, city, phone, created_at, updated_at"
          )
          .in("id", productIds);

        if (productError) {
          setErrorText(productError.message);
          setProductById({});
          setSeller(null);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        for (const row of (productRows as MarketplaceProductRow[]) ?? []) {
          nextProductMap[row.id] = row;
        }
      }

      setProductById(nextProductMap);

      const sellerId =
        safeOrder.seller_id ||
        (safeOrder.product_id ? nextProductMap[safeOrder.product_id]?.seller_id : null) ||
        (safeItems[0]?.product_id
          ? nextProductMap[safeItems[0].product_id || ""]?.seller_id
          : null) ||
        null;

      if (sellerId) {
        const { data: sellerRow, error: sellerError } = await supabase
          .from("seller_profiles")
          .select("id, display_name, store_name, phone, country, city, description")
          .eq("id", sellerId)
          .maybeSingle();

        if (sellerError) {
          setErrorText(sellerError.message);
          setSeller(null);
        } else {
          setSeller((sellerRow as SellerProfileRow) || null);
        }
      } else {
        setSeller(null);
      }

      const { data: shipmentRow, error: shipmentError } = await supabase
        .from("shipments")
        .select(
          "id, tracking_code, order_id, delivery_status, current_status, assigned_to_user_id, assigned_driver_id, current_handler_user_id"
        )
        .eq("order_id", safeOrder.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (shipmentError) {
        setShipment(null);
      } else {
        setShipment((shipmentRow as ShipmentRow) ?? null);
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load order.");
      setBuyerProfile(null);
      setOrder(null);
      setItems([]);
      setProductById({});
      setSeller(null);
      setLoading(false);
      setRefreshing(false);
    }
  }, [safeOrderId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const totalItems = useMemo(() => {
    return items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  }, [items]);

  const totalAmount = useMemo(() => {
    if (items.length > 0) {
      return items.reduce((sum, item) => sum + Number(item.total_price || 0), 0);
    }
    return Number(order?.price_at_time || 0) * Number(order?.quantity || 0);
  }, [items, order]);

  const sellerName = useMemo(() => {
    return seller?.store_name || seller?.display_name || "Seller";
  }, [seller]);

  const sellerLocation = useMemo(() => {
    return `${seller?.city || "—"}${seller?.city && seller?.country ? ", " : ""}${
      seller?.country || ""
    }`;
  }, [seller]);

  const buyerLocation = useMemo(() => {
    return `${buyerProfile?.city || "—"}${
      buyerProfile?.city && buyerProfile?.country ? ", " : ""
    }${buyerProfile?.country || ""}`;
  }, [buyerProfile]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.bgCircleOne} />
        <View style={styles.bgCircleTwo} />
        <View style={styles.centerBox}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading order...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!buyerProfile || !order) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.bgCircleOne} />
        <View style={styles.bgCircleTwo} />
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Order not found</Text>
          <Text style={styles.emptyText}>{errorText || "Order not found."}</Text>

          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/marketplace/individual-orders");
            }}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Back to Orders</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const deliveryType = String(order.order_type || "pickup").toLowerCase();
  const statusLabel =
    shipment?.delivery_status ||
    shipment?.current_status ||
    order.order_status ||
    "pending";

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircleOne} />
      <View style={styles.bgCircleTwo} />

      <View style={styles.topBar}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/marketplace/individual-orders");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <View style={styles.topTitleWrap}>
          <Text style={styles.topMini}>Individual Order</Text>
          <Text style={styles.topTitle}>Order Detail</Text>
        </View>

        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.statusLine}>
          <StatusPill label={statusLabel} />
          <StatusPill label={order.payment_status || "unpaid"} type="payment" />
          <StatusPill label={order.order_type || "pickup"} />
        </View>

        {deliveryType === "delivery" ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/company-stack/delivery-track",
                params: {
                  shipmentId: shipment?.id || "",
                  trackingCode: shipment?.tracking_code || "",
                  orderId: order.id,
                },
              })
            }
            style={styles.trackButton}
          >
            <Text style={styles.trackButtonText}>
              {shipment?.tracking_code ? "Track Delivery" : "Waiting for Delivery"}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Order</Text>
          <InfoRow label="Order Number" value={order.order_number || order.id} />
          <InfoRow label="Tracking" value={shipment?.tracking_code || "Waiting for seller"} />
          <InfoRow label="Created" value={order.created_at ? new Date(order.created_at).toLocaleString() : "—"} />
          <InfoRow label="Updated" value={order.updated_at ? new Date(order.updated_at).toLocaleString() : "—"} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Buyer</Text>
          <InfoRow label="Name" value={buyerProfile.display_name || "Buyer"} />
          <InfoRow label="Phone" value={buyerProfile.phone || "—"} />
          <InfoRow label="Location" value={buyerLocation} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery / Pickup</Text>
          <InfoRow label="Type" value={order.order_type || "pickup"} />

          {deliveryType === "delivery" ? (
            <>
              <InfoRow label="Deliver To" value={order.delivery_address || "—"} />
              <InfoRow label="Buyer Phone" value={buyerProfile.phone || "—"} />
              <InfoRow label="Seller Store" value={sellerName} />
              <InfoRow label="Seller Phone" value={seller?.phone || "—"} />
              <InfoRow label="Seller Location" value={sellerLocation} />
            </>
          ) : (
            <>
              <InfoRow label="Pickup From" value={sellerName} />
              <InfoRow label="Pickup Phone" value={seller?.phone || "—"} />
              <InfoRow label="Pickup Location" value={sellerLocation} />
              <InfoRow label="Pickup Note" value={order.pickup_note || "—"} />
            </>
          )}

          <InfoRow label="Buyer Note" value={order.buyer_note || "—"} />
          <InfoRow label="Seller Note" value={order.seller_note || "—"} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Seller</Text>
          <InfoRow label="Store" value={sellerName} />
          <InfoRow label="Phone" value={seller?.phone || "—"} />
          <InfoRow label="Location" value={sellerLocation} />
          <InfoRow label="About" value={seller?.description || "—"} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Order Items ({items.length})</Text>

          {items.length === 0 ? (
            <Text style={styles.emptyInline}>No items found for this order.</Text>
          ) : (
            items.map((item, index) => {
              const product = item.product_id ? productById[item.product_id] : null;
              const imageUrl = getPublicImageUrl(
                product?.image_path,
                product?.updated_at || product?.created_at || null
              );

              return (
                <View
                  key={item.id}
                  style={[
                    styles.itemRow,
                    index === items.length - 1 && { borderBottomWidth: 0 },
                  ]}
                >
                  {imageUrl ? (
                    <Image source={{ uri: imageUrl }} style={styles.itemImage} resizeMode="cover" />
                  ) : (
                    <View style={styles.itemImageFallback}>
                      <Text style={styles.itemImageFallbackText}>IMG</Text>
                    </View>
                  )}

                  <View style={styles.itemInfo}>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {product?.title || item.product_title || "Product"}
                    </Text>

                    {!!product?.category ? (
                      <Text style={styles.itemMeta}>{product.category}</Text>
                    ) : null}

                    <Text style={styles.itemMeta}>
                      {Number(item.quantity || 0)} ×{" "}
                      {formatMoney(item.unit_price, item.currency || order.currency)}
                    </Text>

                    <Text style={styles.itemTotal}>
                      {formatMoney(item.total_price, item.currency || order.currency)}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>

        <View style={styles.paymentLine}>
          <Text style={styles.totalLabel}>Payment Summary</Text>
          <Text style={styles.finalTotal}>{formatMoney(totalAmount, order.currency || "SZL")}</Text>
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Notice</Text>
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
    backgroundColor: "#eef7ff",
  },
  bgCircleOne: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "rgba(125, 211, 252, 0.32)",
    top: -90,
    right: -80,
  },
  bgCircleTwo: {
    position: "absolute",
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(186, 230, 253, 0.55)",
    bottom: 90,
    left: -120,
  },
  topBar: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: "rgba(238,247,255,0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.35)",
    flexDirection: "row",
    alignItems: "center",
    zIndex: 20,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.70)",
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: {
    color: "#0f172a",
    fontSize: 30,
    fontWeight: "800",
    marginTop: -3,
  },
  topTitleWrap: {
    flex: 1,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  topMini: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
  },
  topTitle: {
    color: "#081534",
    fontSize: 17,
    fontWeight: "900",
    marginTop: 1,
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 34,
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
  statusLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginBottom: 14,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
  },
  pillText: {
    fontWeight: "900",
    fontSize: 11,
    textTransform: "capitalize",
  },
  trackButton: {
    backgroundColor: "#2563eb",
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 16,
  },
  trackButtonText: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 13,
  },
  section: {
    marginBottom: 18,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.22)",
    paddingBottom: 12,
  },
  sectionTitle: {
    color: "#081534",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 8,
  },
  infoRow: {
    color: "#475569",
    marginBottom: 6,
    lineHeight: 20,
    fontSize: 13,
    fontWeight: "700",
  },
  infoLabel: {
    color: "#111827",
    fontWeight: "900",
  },
  emptyInline: {
    color: "#64748b",
    lineHeight: 22,
    fontWeight: "700",
  },
  itemRow: {
    flexDirection: "row",
    gap: 11,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.25)",
  },
  itemImage: {
    width: 76,
    height: 76,
    borderRadius: 15,
    backgroundColor: "#dbeafe",
  },
  itemImageFallback: {
    width: 76,
    height: 76,
    borderRadius: 15,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
  },
  itemImageFallbackText: {
    color: "#3556a8",
    fontWeight: "900",
    fontSize: 11,
  },
  itemInfo: {
    flex: 1,
    justifyContent: "center",
  },
  itemTitle: {
    color: "#081534",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 4,
  },
  itemMeta: {
    color: "#526484",
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 3,
  },
  itemTotal: {
    color: "#2563eb",
    fontSize: 13,
    fontWeight: "900",
    marginTop: 2,
  },
  paymentLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 4,
    marginBottom: 12,
  },
  totalLabel: {
    color: "#526484",
    fontWeight: "900",
    fontSize: 13,
  },
  finalTotal: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 18,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 8,
    textAlign: "center",
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 22,
    marginBottom: 14,
    textAlign: "center",
  },
  primaryButton: {
    backgroundColor: "#2563eb",
    borderRadius: 999,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 14,
  },
  errorBox: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.92)",
    borderRadius: 18,
    padding: 14,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 4,
  },
  errorText: {
    color: "#7f1d1d",
    lineHeight: 20,
    textAlign: "center",
  },
});