import { supabase } from "../../../../src/lib/supabase";
import { useLocalSearchParams, router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const MARKETPLACE_BUCKET = "marketplace-products";

type MarketplaceOrderRow = {
  id: string;
  seller_id?: string | null;
  buyer_profile_id?: string | null;
  buyer_user_id?: string | null;
  user_id?: string | null;
  product_id?: string | null;
  product_title?: string | null;
  quantity?: number | string | null;
  price_at_time?: number | string | null;
  total_amount?: number | string | null;
  currency?: string | null;
  order_number?: string | null;
  status?: string | null;
  order_status?: string | null;
  payment_status?: string | null;
  order_type?: string | null;
  source_type?: string | null;
  buyer_note?: string | null;
  seller_note?: string | null;
  delivery_address?: string | null;
  pickup_note?: string | null;
  assigned_to?: string | null;
  created_by?: string | null;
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

type SellerProfileRow = {
  id: string;
  user_id?: string | null;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  description?: string | null;
};

type BuyerProfileRow = {
  id: string;
  user_id?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  city?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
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

  const { data } = supabase.storage
    .from(MARKETPLACE_BUCKET)
    .getPublicUrl(cleanPath);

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

function safeQty(value?: number | string | null) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return numeric;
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

function Pill({
  label,
  tone = "default",
}: {
  label: string;
  tone?: "default" | "status" | "payment" | "buyer";
}) {
  const palette =
    tone === "status"
      ? { bg: "#f3e8ff", border: "#ddd6fe", text: "#6d28d9" }
      : tone === "payment"
      ? { bg: "#eef4ff", border: "#c7d2fe", text: "#3730a3" }
      : tone === "buyer"
      ? { bg: "#ecfeff", border: "#a5f3fc", text: "#155e75" }
      : { bg: "#ffffff", border: "#c9dcff", text: "#334155" };

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
      ]}
    >
      <Text style={[styles.pillText, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

function InvoiceRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string | number;
  strong?: boolean;
}) {
  return (
    <View style={styles.invoiceRow}>
      <Text style={[styles.invoiceLabel, strong && styles.invoiceStrong]}>
        {label}
      </Text>
      <Text style={[styles.invoiceValue, strong && styles.invoiceStrong]}>
        {value}
      </Text>
    </View>
  );
}

export default function IndividualSellerOrderDetailScreen() {
  const params = useLocalSearchParams<{
    orderId?: string | string[];
  }>();

  const orderId = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [order, setOrder] = useState<MarketplaceOrderRow | null>(null);
  const [items, setItems] = useState<MarketplaceOrderItemRow[]>([]);
  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [productById, setProductById] = useState<Record<string, MarketplaceProductRow>>({});
  const [documentsOpen, setDocumentsOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!orderId) {
      setErrorText("Missing order id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData } = await supabase.auth.getUser();
      const currentUser = authData.user;

      const { data: orderRow, error: orderError } = await supabase
        .from("marketplace_orders")
        .select("*")
        .eq("id", orderId)
        .maybeSingle();

      if (orderError) throw new Error(orderError.message);
      if (!orderRow) throw new Error("Order not found.");

      const safeOrder = orderRow as MarketplaceOrderRow;
      setOrder(safeOrder);

      if (safeOrder.seller_id) {
        const { data: sellerRow } = await supabase
          .from("seller_profiles")
          .select(
            "id, user_id, display_name, store_name, phone, email, country, city, address, description"
          )
          .eq("id", safeOrder.seller_id)
          .maybeSingle();

        const nextSeller = (sellerRow as SellerProfileRow) || null;
        setSellerProfile(nextSeller);

        if (
          currentUser &&
          nextSeller?.user_id &&
          nextSeller.user_id !== currentUser.id
        ) {
          setErrorText("This order does not belong to your seller account.");
        }
      } else {
        setSellerProfile(null);
      }

      const buyerProfileId = safeOrder.buyer_profile_id || null;
      if (buyerProfileId) {
        const { data: buyerRow } = await supabase
          .from("buyer_profiles")
          .select("id, user_id, display_name, phone, email, country, city")
          .eq("id", buyerProfileId)
          .maybeSingle();

        setBuyerProfile((buyerRow as BuyerProfileRow) || null);
      } else {
        setBuyerProfile(null);
      }

      const profileIds = [
        ...new Set(
          [
            safeOrder.user_id,
            safeOrder.buyer_user_id,
            safeOrder.created_by,
            safeOrder.assigned_to,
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
      } else {
        setProfilesById({});
      }

      let safeItems: MarketplaceOrderItemRow[] = [];

      const { data: itemRows, error: itemError } = await supabase
        .from("marketplace_order_items")
        .select("*")
        .eq("order_id", safeOrder.id)
        .order("created_at", { ascending: true });

      if (!itemError && itemRows && itemRows.length > 0) {
        safeItems = itemRows as MarketplaceOrderItemRow[];
      } else if (safeOrder.product_id || safeOrder.product_title) {
        const quantity = Number(safeOrder.quantity || 1);
        const unitPrice = Number(
          safeOrder.price_at_time ?? safeOrder.total_amount ?? 0
        );

        safeItems = [
          {
            id: `${safeOrder.id}-fallback`,
            order_id: safeOrder.id,
            product_id: safeOrder.product_id || null,
            product_title: safeOrder.product_title || "Product",
            quantity,
            unit_price: unitPrice,
            total_price: Number(safeOrder.total_amount || quantity * unitPrice),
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
        ),
      ];

      if (productIds.length > 0) {
        const { data: productRows } = await supabase
          .from("marketplace_products")
          .select(
            "id, seller_id, title, description, price, image_path, status, category, condition_label, stock_quantity, country, city, phone, created_at, updated_at"
          )
          .in("id", productIds);

        const map: Record<string, MarketplaceProductRow> = {};
        for (const row of (productRows as MarketplaceProductRow[]) || []) {
          map[row.id] = row;
        }
        setProductById(map);
      } else {
        setProductById({});
      }
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load order.");
      setOrder(null);
      setItems([]);
      setSellerProfile(null);
      setBuyerProfile(null);
      setProfilesById({});
      setProductById({});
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

  const currentOrderStatus = useMemo(() => {
    return String(order?.order_status || order?.status || "pending");
  }, [order?.order_status, order?.status]);

  const totalItems = useMemo(() => {
    return items.reduce((sum, item) => sum + safeQty(item.quantity), 0);
  }, [items]);

  const totalAmount = useMemo(() => {
    if (items.length > 0) {
      return items.reduce((sum, item) => sum + Number(item.total_price || 0), 0);
    }

    if (order?.total_amount !== null && order?.total_amount !== undefined) {
      return Number(order.total_amount || 0);
    }

    return Number(order?.price_at_time || 0) * Number(order?.quantity || 0);
  }, [items, order?.total_amount, order?.price_at_time, order?.quantity]);

  const buyerName = useMemo(() => {
    if (buyerProfile?.display_name) return buyerProfile.display_name;

    const buyerUserId = order?.buyer_user_id || order?.user_id || null;
    if (buyerUserId && profilesById[buyerUserId]?.full_name) {
      return profilesById[buyerUserId].full_name || "Buyer";
    }

    return "Buyer";
  }, [buyerProfile?.display_name, order?.buyer_user_id, order?.user_id, profilesById]);

  const createdByName = useMemo(() => {
    if (order?.created_by && profilesById[order.created_by]?.full_name) {
      return profilesById[order.created_by].full_name || "Unknown";
    }
    return buyerName;
  }, [order?.created_by, profilesById, buyerName]);

  const topProduct = useMemo(() => {
    const firstItem = items[0];
    if (!firstItem?.product_id) return null;
    return productById[firstItem.product_id] || null;
  }, [items, productById]);

  const topImageUrl = useMemo(() => {
    return getPublicImageUrl(
      topProduct?.image_path,
      topProduct?.updated_at || topProduct?.created_at || null
    );
  }, [topProduct?.image_path, topProduct?.updated_at, topProduct?.created_at]);

  const invoiceNumber = useMemo(() => {
    const base = order?.order_number || order?.id || "INV";
    return `INV-${String(base).replace(/\s+/g, "").slice(0, 18)}`;
  }, [order?.order_number, order?.id]);

  const shareInvoice = async () => {
    try {
      await Share.share({
        message:
          `Invoice: ${invoiceNumber}\n` +
          `Order: ${order?.order_number || "-"}\n` +
          `Buyer: ${buyerName}\n` +
          `Items: ${totalItems}\n` +
          `Total: ${formatMoney(totalAmount, order?.currency)}\n` +
          `Payment: ${String(order?.payment_status || "unpaid")}`,
      });
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not share invoice.");
    }
  };

  const printInvoice = () => {
    Alert.alert(
      "Invoice ready",
      "Invoice UI is ready. Next step is wiring real PDF export / print."
    );
  };

  const updateOrderStatus = async (
  nextStatus:
    | "pending"
    | "processing"
    | "out_for_delivery"
    | "completed"
    | "cancelled"
) => {
    if (!order) return;

    try {
      setUpdatingStatus(true);

      const payload: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };

      if ("order_status" in order) payload.order_status = nextStatus;
      if ("status" in order) payload.status = nextStatus;

      const { error } = await supabase
        .from("marketplace_orders")
        .update(payload)
        .eq("id", order.id);

      if (error) throw new Error(error.message);

      await loadData();
      Alert.alert("Updated", `Order moved to ${nextStatus}.`);
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update order.");
    } finally {
      setUpdatingStatus(false);
    }
  };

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
          <Text style={styles.emptyTitle}>Order not found</Text>
          {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          <Pressable style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backButtonText}>← Back</Text>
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
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroOrderNumber}>
            {order.order_number || `Order ${order.id.slice(0, 8)}`}
          </Text>
          <Text style={styles.heroBuyerName}>{buyerName}</Text>

          <View style={styles.heroPills}>
            <Pill
              label={currentOrderStatus.replace(/_/g, " ")}
              tone="status"
            />
            <Pill
              label={String(order.payment_status || "unpaid").replace(/_/g, " ")}
              tone="payment"
            />
            <Pill label="Buyer" tone="buyer" />
          </View>
        </View>

        <View style={styles.actionRow}>
          <Pressable
            style={styles.actionButtonSecondary}
            onPress={() => router.push("/marketplace/individual-seller/orders")}
          >
            <Text style={styles.actionButtonSecondaryText}>All Orders</Text>
          </Pressable>

          <Pressable style={styles.actionButton} onPress={onRefresh}>
            <Text style={styles.actionButtonText}>Refresh</Text>
          </Pressable>
        </View>

        <Card title="Status Actions">
          <View style={styles.statusActionWrap}>
            {currentOrderStatus !== "pending" ? (
              <Pressable
                style={styles.statusButton}
                disabled={updatingStatus}
                onPress={() => updateOrderStatus("pending")}
              >
                <Text style={styles.statusButtonText}>Pending</Text>
              </Pressable>
            ) : null}

            {currentOrderStatus !== "processing" ? (
              <Pressable
                style={styles.statusButton}
                disabled={updatingStatus}
                onPress={() => updateOrderStatus("processing")}
              >
                <Text style={styles.statusButtonText}>Processing</Text>
              </Pressable>
            ) : null}
            {currentOrderStatus !== "out_for_delivery" ? (
  <Pressable
    style={styles.statusButton}
    disabled={updatingStatus}
    onPress={() => updateOrderStatus("out_for_delivery")}
  >
    <Text style={styles.statusButtonText}>Out For Delivery</Text>
  </Pressable>
) : null}

            {currentOrderStatus !== "completed" ? (
              <Pressable
                style={styles.statusButton}
                disabled={updatingStatus}
                onPress={() => updateOrderStatus("completed")}
              >
                <Text style={styles.statusButtonText}>Completed</Text>
              </Pressable>
            ) : null}

            {currentOrderStatus !== "cancelled" ? (
              <Pressable
                style={styles.cancelStatusButton}
                disabled={updatingStatus}
                onPress={() => updateOrderStatus("cancelled")}
              >
                <Text style={styles.cancelStatusButtonText}>Cancelled</Text>
              </Pressable>
            ) : null}
          </View>
        </Card>

        <Card title="Delivery">
  <View style={styles.deliveryActionWrap}>
    <Pressable
      style={styles.deliveryPrimaryButton}
      onPress={() =>
        router.push({
          pathname: "/company-stack/delivery-create",
          params: {
            sourceType: "marketplace_order",
            orderId: order.id,
            sellerId: order.seller_id || "",
            buyerProfileId: order.buyer_profile_id || "",
          },
        })
      }
    >
      <Text style={styles.deliveryPrimaryButtonText}>
        Create / Assign Delivery
      </Text>
    </Pressable>

    <Pressable
      style={styles.deliverySecondaryButton}
      onPress={() =>
        router.push({
          pathname: "/company-stack/delivery-track",
          params: {
            sourceType: "marketplace_order",
            orderId: order.id,
          },
        })
      }
    >
      <Text style={styles.deliverySecondaryButtonText}>Track Delivery</Text>
    </Pressable>

    <Pressable
      style={styles.deliverySecondaryButton}
      onPress={() =>
        router.push({
          pathname: "/company-stack/delivery-handover",
          params: {
            sourceType: "marketplace_order",
            orderId: order.id,
          },
        })
      }
    >
      <Text style={styles.deliverySecondaryButtonText}>Handover Package</Text>
    </Pressable>
  </View>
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
          {!documentsOpen ? (
            <Text style={styles.closedText}>Tap to open order documents</Text>
          ) : (
            <View style={styles.docGrid}>
              <Pressable style={styles.docButton} onPress={printInvoice}>
                <Text style={styles.docButtonText}>Print Invoice</Text>
              </Pressable>

              <Pressable style={styles.docButton} onPress={shareInvoice}>
                <Text style={styles.docButtonText}>Share Invoice</Text>
              </Pressable>

              <Pressable style={styles.docButton}>
                <Text style={styles.docButtonText}>Receipt</Text>
              </Pressable>
            </View>
          )}
        </Card>

        <Card title="Invoice">
          <View style={styles.invoiceBox}>
            <Text style={styles.invoiceTitle}>Sales Invoice</Text>
            <Text style={styles.invoiceNo}>{invoiceNumber}</Text>

            <InvoiceRow
              label="Store"
              value={sellerProfile?.store_name || sellerProfile?.display_name || "-"}
            />
            <InvoiceRow label="Buyer" value={buyerName} />
            <InvoiceRow label="Order" value={order.order_number || "-"} />
            <InvoiceRow
              label="Payment"
              value={String(order.payment_status || "unpaid")}
            />
            <InvoiceRow label="Items" value={totalItems} />
            <InvoiceRow
              label="Total"
              value={formatMoney(totalAmount, order.currency)}
              strong
            />
          </View>
        </Card>

        <Card title="Order Preview">
          {topImageUrl ? (
            <Image
              source={{ uri: topImageUrl }}
              style={styles.previewImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.imageFallback}>
              <Text style={styles.imageFallbackText}>
                {topProduct?.title || order.product_title || "Product"}
              </Text>
            </View>
          )}

          <Text style={styles.previewTitle}>
            {topProduct?.title || order.product_title || "Product"}
          </Text>

          {!!topProduct?.category ? (
            <Text style={styles.previewMeta}>{topProduct.category}</Text>
          ) : null}
        </Card>

        <Card title="Order Information">
          <Text style={styles.infoText}>Order Number: {order.order_number || "-"}</Text>
          <Text style={styles.infoText}>Order Type: {order.order_type || "pickup"}</Text>
          <Text style={styles.infoText}>Source: {order.source_type || "individual-public"}</Text>
          <Text style={styles.infoText}>Created By: {createdByName}</Text>
          <Text style={styles.infoText}>
            Created At: {order.created_at ? new Date(order.created_at).toLocaleString() : "-"}
          </Text>
          <Text style={styles.infoText}>
            Updated At: {order.updated_at ? new Date(order.updated_at).toLocaleString() : "-"}
          </Text>
        </Card>

        <Card title={`Items (${items.length || 1})`}>
          {items.length === 0 ? (
            <Text style={styles.closedText}>No order items found.</Text>
          ) : (
            items.map((item, index) => {
              const product = item.product_id ? productById[item.product_id] || null : null;
              const imageUrl = getPublicImageUrl(
                product?.image_path,
                product?.updated_at || product?.created_at || null
              );

              return (
                <View
                  key={item.id}
                  style={[
                    styles.itemRow,
                    index === items.length - 1 ? { borderBottomWidth: 0 } : null,
                  ]}
                >
                  <View style={styles.itemTopRow}>
                    {imageUrl ? (
                      <Image
                        source={{ uri: imageUrl }}
                        style={styles.itemThumb}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={styles.itemThumbFallback}>
                        <Text style={styles.itemThumbFallbackText}>IMG</Text>
                      </View>
                    )}

                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>
                        {item.product_title || product?.title || "Product"}
                      </Text>
                      <Text style={styles.itemMeta}>
                        Qty: {safeQty(item.quantity)}
                      </Text>
                      <Text style={styles.itemMeta}>
                        Unit: {formatMoney(item.unit_price, item.currency || order.currency)}
                      </Text>
                      <Text style={styles.itemTotal}>
                        Total: {formatMoney(item.total_price, item.currency || order.currency)}
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </Card>

        <Card title="Buyer Information">
          <Text style={styles.infoText}>Buyer: {buyerName}</Text>
          <Text style={styles.infoText}>Email: {buyerProfile?.email || "-"}</Text>
          <Text style={styles.infoText}>Phone: {buyerProfile?.phone || "-"}</Text>
          <Text style={styles.infoText}>
            Location: {[buyerProfile?.city, buyerProfile?.country].filter(Boolean).join(", ") || "-"}
          </Text>
        </Card>

        <Card title="Seller Information">
          <Text style={styles.infoText}>
            Seller: {sellerProfile?.store_name || sellerProfile?.display_name || "-"}
          </Text>
          <Text style={styles.infoText}>Email: {sellerProfile?.email || "-"}</Text>
          <Text style={styles.infoText}>Phone: {sellerProfile?.phone || "-"}</Text>
          <Text style={styles.infoText}>Address: {sellerProfile?.address || "-"}</Text>
          <Text style={styles.infoText}>
            Location: {[sellerProfile?.city, sellerProfile?.country].filter(Boolean).join(", ") || "-"}
          </Text>
        </Card>

        <Card title={String(order.order_type || "pickup") === "delivery" ? "Delivery Details" : "Pickup Details"}>
          {String(order.order_type || "pickup") === "delivery" ? (
            <Text style={styles.infoText}>
              Delivery Address: {order.delivery_address || "-"}
            </Text>
          ) : (
            <Text style={styles.infoText}>Pickup Note: {order.pickup_note || "-"}</Text>
          )}

          <Text style={styles.infoText}>Buyer Note: {order.buyer_note || "-"}</Text>
          <Text style={styles.infoText}>Seller Note: {order.seller_note || "-"}</Text>
        </Card>

        <Card title="Payment Summary">
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Items</Text>
            <Text style={styles.totalValue}>{totalItems}</Text>
          </View>

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.finalTotalValue}>
              {formatMoney(totalAmount, order.currency)}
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
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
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
    marginBottom: 16,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  heroCard: {
    backgroundColor: "rgba(230,240,255,0.72)",
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroOrderNumber: {
    color: "#081534",
    fontSize: 25,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroBuyerName: {
    color: "#23408e",
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 12,
  },
  heroPills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
  pillText: {
    fontWeight: "800",
    fontSize: 12,
    textTransform: "capitalize",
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
    fontWeight: "800",
    fontSize: 15,
  },
  actionButtonSecondary: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  actionButtonSecondaryText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 15,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: "#c9dcff",
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 12,
  },
  cardTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    flex: 1,
  },
  dropdownToggle: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  dropdownToggleText: {
    color: "#64748b",
    fontWeight: "900",
    fontSize: 14,
  },
  closedText: {
    color: "#64748b",
    fontSize: 14,
    lineHeight: 21,
  },
  docGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  docButton: {
    flexGrow: 1,
    minWidth: 120,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingVertical: 13,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  docButtonText: {
    color: "#081534",
    fontWeight: "800",
    textAlign: "center",
  },
  invoiceBox: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 18,
    padding: 14,
  },
  invoiceTitle: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 18,
    marginBottom: 4,
  },
  invoiceNo: {
    color: "#64748b",
    fontWeight: "700",
    fontSize: 13,
    marginBottom: 12,
  },
  invoiceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 8,
  },
  invoiceLabel: {
    color: "#475569",
    fontSize: 14,
  },
  invoiceValue: {
    color: "#111827",
    fontSize: 14,
    textAlign: "right",
    flexShrink: 1,
  },
  invoiceStrong: {
    fontWeight: "900",
    color: "#081534",
  },
  previewImage: {
    width: "100%",
    height: 220,
    borderRadius: 18,
    marginBottom: 12,
    backgroundColor: "#e5e7eb",
  },
  imageFallback: {
    width: "100%",
    height: 220,
    borderRadius: 18,
    marginBottom: 12,
    backgroundColor: "#e9eef5",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  imageFallbackText: {
    color: "#64748b",
    fontWeight: "900",
    fontSize: 18,
    textAlign: "center",
  },
  previewTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 4,
  },
  previewMeta: {
    color: "#64748b",
    fontWeight: "700",
  },
  infoText: {
    color: "#475569",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 6,
  },
  itemRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eef2ff",
  },
  itemTopRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
  },
  itemThumb: {
    width: 78,
    height: 78,
    borderRadius: 14,
    backgroundColor: "#e5e7eb",
  },
  itemThumbFallback: {
    width: 78,
    height: 78,
    borderRadius: 14,
    backgroundColor: "#e9eef5",
    alignItems: "center",
    justifyContent: "center",
  },
  itemThumbFallbackText: {
    color: "#64748b",
    fontWeight: "900",
  },
  itemTitle: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 6,
  },
  itemMeta: {
    color: "#475569",
    fontSize: 14,
    marginBottom: 3,
  },
  itemTotal: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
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
  finalTotalValue: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 18,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 22,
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
  statusActionWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  statusButton: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  statusButtonText: {
    color: "#081534",
    fontWeight: "800",
  },
  cancelStatusButton: {
    backgroundColor: "#fee2e2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  cancelStatusButtonText: {
    color: "#991b1b",
    fontWeight: "800",
  },
  deliveryActionWrap: {
  gap: 10,
},

deliveryPrimaryButton: {
  backgroundColor: "#081534",
  borderRadius: 16,
  paddingVertical: 14,
  paddingHorizontal: 14,
  alignItems: "center",
  justifyContent: "center",
},

deliveryPrimaryButtonText: {
  color: "#ffffff",
  fontWeight: "900",
  fontSize: 14,
},

deliverySecondaryButton: {
  backgroundColor: "#ffffff",
  borderWidth: 1,
  borderColor: "#c9dcff",
  borderRadius: 16,
  paddingVertical: 14,
  paddingHorizontal: 14,
  alignItems: "center",
  justifyContent: "center",
},

deliverySecondaryButtonText: {
  color: "#081534",
  fontWeight: "900",
  fontSize: 14,
},
});