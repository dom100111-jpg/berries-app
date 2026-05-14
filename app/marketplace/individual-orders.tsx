import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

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

function pillText(value?: string | null) {
  return String(value || "pending").replace(/_/g, " ");
}

function StatusPill({
  label,
  type = "order",
}: {
  label: string;
  type?: "order" | "payment" | "type";
}) {
  const safe = String(label || "").toLowerCase();

  const isGood =
    safe === "paid" ||
    safe === "delivered" ||
    safe === "completed" ||
    safe === "ready_for_pickup";

  const isBad = safe === "cancelled" || safe === "rejected" || safe === "failed";

  const bg = isGood
    ? "rgba(220,252,231,0.75)"
    : isBad
    ? "rgba(254,226,226,0.78)"
    : type === "payment"
    ? "rgba(238,242,255,0.78)"
    : "rgba(219,234,254,0.72)";

  const color = isGood
    ? "#166534"
    : isBad
    ? "#991b1b"
    : type === "payment"
    ? "#3730a3"
    : "#1d4ed8";

  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[styles.pillText, { color }]}>{pillText(label)}</Text>
    </View>
  );
}

export default function IndividualOrdersScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [search, setSearch] = useState("");

  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [orders, setOrders] = useState<MarketplaceOrderRow[]>([]);
  const [itemsByOrderId, setItemsByOrderId] = useState<
    Record<string, MarketplaceOrderItemRow[]>
  >({});
  const [productById, setProductById] = useState<
    Record<string, MarketplaceProductRow>
  >({});
  const [sellerById, setSellerById] = useState<Record<string, SellerProfileRow>>(
    {}
  );

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(authError.message);
        setBuyerProfile(null);
        setOrders([]);
        setItemsByOrderId({});
        setProductById({});
        setSellerById({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const user = authData.user;
      if (!user) {
        setErrorText("No logged in user found.");
        setBuyerProfile(null);
        setOrders([]);
        setItemsByOrderId({});
        setProductById({});
        setSellerById({});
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
        setOrders([]);
        setItemsByOrderId({});
        setProductById({});
        setSellerById({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!buyerRow) {
        setErrorText("Buyer profile not found. Please create your buyer profile first.");
        setBuyerProfile(null);
        setOrders([]);
        setItemsByOrderId({});
        setProductById({});
        setSellerById({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeBuyer = buyerRow as BuyerProfileRow;
      setBuyerProfile(safeBuyer);

      const { data: orderRows, error: orderError } = await supabase
        .from("marketplace_orders")
        .select(
          "id, seller_id, buyer_profile_id, user_id, product_id, product_title, quantity, price_at_time, currency, order_number, order_status, payment_status, order_type, source_type, buyer_note, seller_note, delivery_address, pickup_note, created_at, updated_at"
        )
        .eq("buyer_profile_id", safeBuyer.id)
        .order("created_at", { ascending: false });

      if (orderError) {
        setErrorText(orderError.message);
        setOrders([]);
        setItemsByOrderId({});
        setProductById({});
        setSellerById({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeOrders = (orderRows as MarketplaceOrderRow[]) ?? [];
      setOrders(safeOrders);

      if (safeOrders.length === 0) {
        setItemsByOrderId({});
        setProductById({});
        setSellerById({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const orderIds = safeOrders.map((order) => order.id);

      const { data: itemRows, error: itemError } = await supabase
        .from("marketplace_order_items")
        .select(
          "id, order_id, product_id, product_title, quantity, unit_price, total_price, currency, created_at"
        )
        .in("order_id", orderIds)
        .order("created_at", { ascending: true });

      if (itemError) {
        setErrorText(itemError.message);
        setItemsByOrderId({});
        setProductById({});
        setSellerById({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeItems = (itemRows as MarketplaceOrderItemRow[]) ?? [];
      const groupedItems: Record<string, MarketplaceOrderItemRow[]> = {};

      for (const item of safeItems) {
        if (!groupedItems[item.order_id]) groupedItems[item.order_id] = [];
        groupedItems[item.order_id].push(item);
      }

      for (const order of safeOrders) {
        if (!groupedItems[order.id] && (order.product_id || order.product_title)) {
          const qty = Number(order.quantity || 1);
          const unit = Number(order.price_at_time || 0);

          groupedItems[order.id] = [
            {
              id: `${order.id}-fallback`,
              order_id: order.id,
              product_id: order.product_id || null,
              product_title: order.product_title || "Product",
              quantity: qty,
              unit_price: unit,
              total_price: qty * unit,
              currency: order.currency || "SZL",
              created_at: order.created_at || null,
            },
          ];
        }
      }

      setItemsByOrderId(groupedItems);

      const productIds = [
        ...new Set(
          safeItems
            .map((item) => item.product_id)
            .filter((value): value is string => !!value)
            .concat(
              safeOrders
                .map((order) => order.product_id)
                .filter((value): value is string => !!value)
            )
        ),
      ];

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
          setSellerById({});
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const nextProductMap: Record<string, MarketplaceProductRow> = {};
        const sellerIds: string[] = [];

        for (const row of (productRows as MarketplaceProductRow[]) ?? []) {
          nextProductMap[row.id] = row;
          if (row.seller_id) sellerIds.push(row.seller_id);
        }

        setProductById(nextProductMap);

        const uniqueSellerIds = [
          ...new Set(
            sellerIds.concat(
              safeOrders
                .map((order) => order.seller_id)
                .filter((value): value is string => !!value)
            )
          ),
        ];

        if (uniqueSellerIds.length > 0) {
          const { data: sellerRows, error: sellerError } = await supabase
            .from("seller_profiles")
            .select("id, display_name, store_name, phone, country, city")
            .in("id", uniqueSellerIds);

          if (sellerError) {
            setErrorText(sellerError.message);
            setSellerById({});
            setLoading(false);
            setRefreshing(false);
            return;
          }

          const nextSellerMap: Record<string, SellerProfileRow> = {};
          for (const row of (sellerRows as SellerProfileRow[]) ?? []) {
            nextSellerMap[row.id] = row;
          }
          setSellerById(nextSellerMap);
        } else {
          setSellerById({});
        }
      } else {
        setProductById({});
        setSellerById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load orders.");
      setBuyerProfile(null);
      setOrders([]);
      setItemsByOrderId({});
      setProductById({});
      setSellerById({});
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const totalOrders = useMemo(() => orders.length, [orders]);

  const activeOrders = useMemo(() => {
    return orders.filter((order) => {
      const safe = String(order.order_status || "").toLowerCase();
      return safe !== "delivered" && safe !== "completed" && safe !== "cancelled";
    }).length;
  }, [orders]);

  const deliveredOrders = useMemo(() => {
    return orders.filter((order) => {
      const safe = String(order.order_status || "").toLowerCase();
      return safe === "delivered" || safe === "completed";
    }).length;
  }, [orders]);

  const getOrderDisplay = useCallback(
    (order: MarketplaceOrderRow) => {
      const orderItems = itemsByOrderId[order.id] || [];
      const firstItem = orderItems[0] || null;

      const topProduct = firstItem?.product_id
        ? productById[firstItem.product_id] || null
        : order.product_id
        ? productById[order.product_id] || null
        : null;

      const seller = order.seller_id
        ? sellerById[order.seller_id] || null
        : topProduct?.seller_id
        ? sellerById[topProduct.seller_id] || null
        : null;

      const imageUrl = getPublicImageUrl(
        topProduct?.image_path,
        topProduct?.updated_at || topProduct?.created_at || null
      );

      const itemCount =
        orderItems.length > 0
          ? orderItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0)
          : Number(order.quantity || 0);

      const total =
        orderItems.length > 0
          ? orderItems.reduce((sum, item) => sum + Number(item.total_price || 0), 0)
          : Number(order.price_at_time || 0) * Number(order.quantity || 0);

      const sellerName = seller?.store_name || seller?.display_name || "Seller";

      const productTitle = topProduct?.title || order.product_title || "Product";

      return {
        orderItems,
        topProduct,
        seller,
        imageUrl,
        itemCount,
        total,
        sellerName,
        productTitle,
      };
    },
    [itemsByOrderId, productById, sellerById]
  );

  const visibleOrders = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) {
      return orders.slice(0, 20);
    }

    return orders.filter((order) => {
      const display = getOrderDisplay(order);

      return (
        order.id.toLowerCase().includes(term) ||
        String(order.order_number || "").toLowerCase().includes(term) ||
        String(order.order_status || "").toLowerCase().includes(term) ||
        String(order.payment_status || "").toLowerCase().includes(term) ||
        String(order.order_type || "").toLowerCase().includes(term) ||
        display.productTitle.toLowerCase().includes(term) ||
        display.sellerName.toLowerCase().includes(term)
      );
    });
  }, [orders, search, getOrderDisplay]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading orders...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!buyerProfile) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Buyer Profile Needed</Text>
          <Text style={styles.emptyText}>
            Create your buyer profile first before viewing orders.
          </Text>

          {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          <Pressable
            onPress={() => router.push("/auth/buyer-profile")}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Open Buyer Profile</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.circleOne} />
      <View style={styles.circleTwo} />

      <View style={styles.fixedHeader}>
        <View style={styles.topRow}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/marketplace/individual-market");
            }}
            style={styles.backIconButton}
          >
            <Text style={styles.backIconText}>‹</Text>
          </Pressable>

          <Text style={styles.screenTitle}>My Orders</Text>

          <Pressable style={styles.searchIconButton}>
            <Text style={styles.searchIconText}>⌕</Text>
          </Pressable>
        </View>

        <View style={styles.statsLine}>
          <Text style={styles.statText}>{totalOrders} Orders</Text>
          <View style={styles.shortDivider} />
          <Text style={styles.statText}>{activeOrders} Active</Text>
          <View style={styles.shortDivider} />
          <Text style={styles.statText}>{deliveredOrders} Done</Text>
        </View>

        <View style={styles.searchWrap}>
          <Text style={styles.searchIconSmall}>⌕</Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search order, store, product..."
            placeholderTextColor="#7f94bd"
            style={styles.searchInput}
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {orders.length === 0 ? (
          <View style={styles.emptyFlat}>
            <Text style={styles.emptyTitle}>No orders yet</Text>
            <Text style={styles.emptyText}>Your placed orders will show here.</Text>

            <Pressable
              onPress={() => router.push("/marketplace/individual-market")}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Open Market</Text>
            </Pressable>
          </View>
        ) : visibleOrders.length === 0 ? (
          <View style={styles.emptyFlat}>
            <Text style={styles.emptyTitle}>No result</Text>
            <Text style={styles.emptyText}>Try another order number or store name.</Text>
          </View>
        ) : (
          <View style={styles.listWrap}>
            {visibleOrders.map((order) => {
              const display = getOrderDisplay(order);

              return (
                <Pressable
                  key={order.id}
                  style={styles.orderLine}
                  onPress={() =>
                    router.push({
                      pathname: "/marketplace/individual-order/[orderId]",
                      params: { orderId: order.id },
                    })
                  }
                >
                  <View style={styles.orderTopRow}>
                    {display.imageUrl ? (
                      <Image
                        source={{ uri: display.imageUrl }}
                        style={styles.orderImage}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={styles.orderImageFallback}>
                        <Text style={styles.orderImageFallbackText} numberOfLines={2}>
                          {display.productTitle}
                        </Text>
                      </View>
                    )}

                    <View style={styles.orderInfo}>
                      <View style={styles.orderTitleRow}>
                        <Text style={styles.orderNumber} numberOfLines={1}>
                          {order.order_number || `Order ${order.id.slice(0, 8)}`}
                        </Text>

                        <Text style={styles.openArrow}>›</Text>
                      </View>

                      <Text style={styles.orderTitle} numberOfLines={2}>
                        {display.productTitle}
                      </Text>

                      <Text style={styles.orderSeller} numberOfLines={1}>
                        {display.sellerName}
                      </Text>

                      <Text style={styles.orderTotal}>
                        {formatMoney(display.total, order.currency || "SZL")}
                      </Text>

                      <View style={styles.pillRow}>
                        <StatusPill label={order.order_status || "pending"} />
                        <StatusPill
                          label={order.payment_status || "unpaid"}
                          type="payment"
                        />
                        <StatusPill label={order.order_type || "pickup"} type="type" />
                      </View>

                      <View style={styles.orderBottomRow}>
                        <Text style={styles.orderMeta}>
                          {display.itemCount} item
                          {display.itemCount === 1 ? "" : "s"}
                        </Text>

                        <Text style={styles.dateText}>
                          {order.created_at
                            ? new Date(order.created_at).toLocaleDateString()
                            : "No date"}
                        </Text>
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {!search.trim() && orders.length > 20 ? (
          <Text style={styles.limitText}>
            Showing latest 20. Use search to find older orders.
          </Text>
        ) : null}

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
  circleOne: {
    position: "absolute",
    top: -80,
    right: -70,
    width: 210,
    height: 210,
    borderRadius: 999,
    backgroundColor: "rgba(147,197,253,0.32)",
  },
  circleTwo: {
    position: "absolute",
    top: 180,
    left: -90,
    width: 180,
    height: 180,
    borderRadius: 999,
    backgroundColor: "rgba(191,219,254,0.34)",
  },
  fixedHeader: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: "rgba(238,247,255,0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.24)",
    zIndex: 20,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.66)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
  },
  backIconText: {
    color: "#081534",
    fontSize: 32,
    fontWeight: "700",
    marginTop: -3,
  },
  screenTitle: {
    flex: 1,
    color: "#081534",
    fontSize: 22,
    fontWeight: "900",
  },
  searchIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.66)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
  },
  searchIconText: {
    color: "#081534",
    fontSize: 20,
    fontWeight: "900",
  },
  statsLine: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    marginLeft: 48,
    gap: 9,
  },
  statText: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "800",
  },
  shortDivider: {
    width: 1,
    height: 12,
    backgroundColor: "rgba(53,86,168,0.28)",
  },
  searchWrap: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.58)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.32)",
    borderRadius: 18,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  searchIconSmall: {
    color: "#3556a8",
    fontSize: 17,
    fontWeight: "900",
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: "#081534",
    fontSize: 14,
    fontWeight: "700",
    paddingVertical: 10,
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 12,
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
    fontWeight: "600",
  },
  listWrap: {
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  orderLine: {
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(53,86,168,0.18)",
  },
  orderTopRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
  },
  orderImage: {
    width: 78,
    height: 78,
    borderRadius: 18,
    backgroundColor: "#dbeafe",
  },
  orderImageFallback: {
    width: 78,
    height: 78,
    borderRadius: 18,
    backgroundColor: "rgba(219,234,254,0.92)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 7,
  },
  orderImageFallbackText: {
    color: "#3556a8",
    fontWeight: "900",
    fontSize: 11,
    textAlign: "center",
  },
  orderInfo: {
    flex: 1,
  },
  orderTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  orderNumber: {
    flex: 1,
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
  },
  openArrow: {
    color: "#081534",
    fontSize: 24,
    fontWeight: "900",
    marginTop: -4,
  },
  orderTitle: {
    color: "#081534",
    fontSize: 15,
    fontWeight: "900",
    marginTop: 3,
  },
  orderSeller: {
    color: "#526a9f",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 3,
  },
  orderTotal: {
    color: "#081534",
    fontSize: 14,
    fontWeight: "900",
    marginTop: 5,
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  pillText: {
    fontWeight: "900",
    fontSize: 10,
    textTransform: "capitalize",
  },
  orderBottomRow: {
    marginTop: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  orderMeta: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
  },
  dateText: {
    color: "#7f94bd",
    fontSize: 11,
    fontWeight: "800",
  },
  limitText: {
    color: "#526a9f",
    fontSize: 12,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 16,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
  emptyFlat: {
    paddingVertical: 48,
    paddingHorizontal: 18,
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
    fontWeight: "700",
  },
  errorBox: {
    marginTop: 14,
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