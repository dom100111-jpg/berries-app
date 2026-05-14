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
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const MARKETPLACE_BUCKET = "marketplace-products";

type MarketplaceProductRow = {
  id: string;
  seller_id: string;
  title: string;
  description?: string | null;
  price?: number | string | null;
  image_path?: string | null;
  status?: string | null;
  visibility?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  image_path?: string | null;
  is_cover?: boolean | null;
  position?: number | null;
  created_at?: string | null;
};

type SellerProfileRow = {
  id: string;
  display_name?: string | null;
  store_name?: string | null;
  country?: string | null;
  city?: string | null;
};

type BuyerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
};

type SellerMap = Record<string, SellerProfileRow>;

function resolveProductImageUrl(path?: string | null, updatedAt?: string | null) {
  if (!path) return "";

  const trimmed = String(path).trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const version = updatedAt
      ? encodeURIComponent(updatedAt)
      : encodeURIComponent(trimmed);

    return `${trimmed}${trimmed.includes("?") ? "&" : "?"}v=${version}`;
  }

  const clean = trimmed.replace(/^\/+/, "");
  if (!clean) return "";

  const { data } = supabase.storage.from(MARKETPLACE_BUCKET).getPublicUrl(clean);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(clean);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function formatPrice(value?: number | string | null) {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return "0.00";
  return num.toFixed(2);
}

export default function IndividualMarketplaceScreen() {
  const { width } = useWindowDimensions();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [products, setProducts] = useState<MarketplaceProductRow[]>([]);
  const [sellerMap, setSellerMap] = useState<SellerMap>({});
  const [productImageMap, setProductImageMap] = useState<Record<string, string>>({});
  const [cartCount, setCartCount] = useState(0);
  const [orderCount, setOrderCount] = useState(0);
  const [activeOrderCount, setActiveOrderCount] = useState(0);
  const [historyCount, setHistoryCount] = useState(0);

  const pagePadding = 16;
  const gridGap = 10;
  const usableWidth = width - pagePadding * 2;

  const columns = useMemo(() => {
    if (width >= 1100) return 4;
    if (width >= 760) return 3;
    return 2;
  }, [width]);

  const cardWidth = useMemo(() => {
    return (usableWidth - gridGap * (columns - 1)) / columns;
  }, [usableWidth, columns]);

  const imageHeight = useMemo(() => {
    if (width >= 1100) return 150;
    if (width >= 760) return 140;
    return 132;
  }, [width]);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      const user = authData.user;

      if (authError) {
        setErrorText(authError.message);
      }

      if (user) {
        const [{ data: buyerRow, error: buyerError }, { data: cartRows, error: cartError }] =
          await Promise.all([
            supabase
              .from("buyer_profiles")
              .select("id, user_id, display_name, phone, country, city")
              .eq("user_id", user.id)
              .maybeSingle(),
            supabase
              .from("public_cart_items")
              .select("id")
              .eq("user_id", user.id),
          ]);

        if (buyerError) {
          setErrorText((prev) => prev || buyerError.message);
          setBuyerProfile(null);
          setOrderCount(0);
          setActiveOrderCount(0);
          setHistoryCount(0);
        } else {
          const safeBuyer = (buyerRow as BuyerProfileRow | null) || null;
          setBuyerProfile(safeBuyer);

          if (safeBuyer) {
            const { data: orderRows, error: orderError } = await supabase
              .from("marketplace_orders")
              .select("id, order_status")
              .eq("buyer_profile_id", safeBuyer.id);

            if (orderError) {
              setErrorText((prev) => prev || orderError.message);
              setOrderCount(0);
              setActiveOrderCount(0);
              setHistoryCount(0);
            } else {
              const safeOrders =
                (orderRows as { id: string; order_status?: string | null }[]) ?? [];

              const active = safeOrders.filter((row) => {
                const status = String(row.order_status || "").toLowerCase();
                return !["delivered", "completed", "cancelled", "rejected"].includes(
                  status
                );
              }).length;

              const history = safeOrders.filter((row) => {
                const status = String(row.order_status || "").toLowerCase();
                return ["delivered", "completed", "cancelled", "rejected"].includes(
                  status
                );
              }).length;

              setOrderCount(safeOrders.length);
              setActiveOrderCount(active);
              setHistoryCount(history);
            }
          } else {
            setOrderCount(0);
            setActiveOrderCount(0);
            setHistoryCount(0);
          }
        }

        if (cartError) {
          setErrorText((prev) => prev || cartError.message);
          setCartCount(0);
        } else {
          setCartCount((cartRows ?? []).length);
        }
      } else {
        setBuyerProfile(null);
        setCartCount(0);
        setOrderCount(0);
        setActiveOrderCount(0);
        setHistoryCount(0);
      }

      const { data: productRows, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, title, description, price, image_path, status, visibility, created_at, updated_at"
        )
        .eq("visibility", "public")
        .in("status", ["active", "published"])
        .order("created_at", { ascending: false });

      if (productError) {
        setErrorText((prev) => prev || productError.message);
        setProducts([]);
        setSellerMap({});
        setProductImageMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeProducts = (productRows as MarketplaceProductRow[]) ?? [];
      setProducts(safeProducts);

      const sellerIds = [...new Set(safeProducts.map((item) => item.seller_id).filter(Boolean))];
      const productIds = safeProducts.map((item) => item.id).filter(Boolean);

      if (sellerIds.length > 0) {
        const { data: sellerRows, error: sellerError } = await supabase
          .from("seller_profiles")
          .select("id, display_name, store_name, country, city")
          .in("id", sellerIds);

        if (sellerError) {
          setErrorText((prev) => prev || sellerError.message);
          setSellerMap({});
        } else {
          const nextMap: SellerMap = {};
          for (const row of (sellerRows as SellerProfileRow[]) ?? []) {
            nextMap[row.id] = row;
          }
          setSellerMap(nextMap);
        }
      } else {
        setSellerMap({});
      }

      if (productIds.length > 0) {
        const { data: imageRows, error: imageError } = await supabase
          .from("marketplace_product_images")
          .select("id, product_id, image_path, is_cover, position, created_at")
          .in("product_id", productIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true })
          .order("created_at", { ascending: true });

        if (imageError) {
          setErrorText((prev) => prev || imageError.message);
          setProductImageMap({});
        } else {
          const firstImageByProductId: Record<string, string> = {};

          for (const row of (imageRows as ProductImageRow[]) ?? []) {
            if (!row.product_id || !row.image_path) continue;
            if (!firstImageByProductId[row.product_id]) {
              firstImageByProductId[row.product_id] = row.image_path;
            }
          }

          const resolvedMap: Record<string, string> = {};

          for (const product of safeProducts) {
            const coverPath = firstImageByProductId[product.id] || product.image_path || "";

            resolvedMap[product.id] = resolveProductImageUrl(
              coverPath,
              product.updated_at || product.created_at || null
            );
          }

          setProductImageMap(resolvedMap);
        }
      } else {
        setProductImageMap({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Unknown error.");
      setBuyerProfile(null);
      setProducts([]);
      setSellerMap({});
      setProductImageMap({});
      setCartCount(0);
      setOrderCount(0);
      setActiveOrderCount(0);
      setHistoryCount(0);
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

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return products;

    return products.filter((item) => {
      const seller = sellerMap[item.seller_id];
      const sellerName = seller?.store_name || seller?.display_name || "";
      const location = [seller?.city, seller?.country].filter(Boolean).join(" ");

      return (
        (item.title || "").toLowerCase().includes(term) ||
        (item.description || "").toLowerCase().includes(term) ||
        sellerName.toLowerCase().includes(term) ||
        location.toLowerCase().includes(term)
      );
    });
  }, [products, sellerMap, search]);

  const activeSellerCount = useMemo(() => {
    return Object.keys(sellerMap).length;
  }, [sellerMap]);

  const activeProductCount = useMemo(() => {
    return products.length;
  }, [products]);

  const buyerName = useMemo(() => {
    return buyerProfile?.display_name?.trim() || "Guest Buyer";
  }, [buyerProfile]);

  const quickItems = [
    {
      key: "cart",
      icon: "🛒",
      label: "Cart",
      count: cartCount,
      onPress: () => router.push("/marketplace/individual-cart"),
    },
    {
      key: "orders",
      icon: "📦",
      label: "Orders",
      count: orderCount,
      onPress: () => router.push("/marketplace/individual-orders"),
    },
    {
      key: "active",
      icon: "⏳",
      label: "Active",
      count: activeOrderCount,
      onPress: () => router.push("/marketplace/individual-orders"),
    },
    {
      key: "history",
      icon: "🕘",
      label: "History",
      count: historyCount,
      onPress: () => router.push("/marketplace/individual-orders"),
    },
  ];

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
        <View style={styles.topRow}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/marketplace");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <Pressable
            style={styles.searchIconButton}
            onPress={() => setSearchOpen((prev) => !prev)}
          >
            <Text style={styles.searchIconText}>⌕</Text>
          </Pressable>
        </View>

        <Text style={styles.pageTitle}>Individual Marketplace</Text>

        <View style={styles.heroBox}>
          <Text style={styles.heroMiniTitle}>INDIVIDUAL BUYER HOME</Text>
          <Text style={styles.heroTitle}>Hi, {buyerName}</Text>

          <View style={styles.heroIconsRow}>
            {quickItems.map((item) => (
              <Pressable
                key={item.key}
                onPress={item.onPress}
                style={styles.heroIconItem}
              >
                <View style={styles.heroIconTop}>
                  <Text style={styles.heroIconEmoji}>{item.icon}</Text>
                  {item.count > 0 ? (
                    <View style={styles.notificationDot}>
                      <Text style={styles.notificationDotText}>
                        {item.count > 99 ? "99+" : item.count}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={styles.heroIconLabel}>{item.label}</Text>
                <Text style={styles.heroIconCount}>{item.count}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryCircle}>
            <Text style={styles.summaryValue}>{activeSellerCount}</Text>
            <Text style={styles.summaryLabel}>Sellers</Text>
          </View>

          <View style={styles.summaryCircle}>
            <Text style={styles.summaryValue}>{activeProductCount}</Text>
            <Text style={styles.summaryLabel}>Products</Text>
          </View>

          <View style={styles.summaryCircle}>
            <Text style={styles.summaryValue}>B</Text>
            <Text style={styles.summaryLabel}>Berries</Text>
          </View>
        </View>

        <View style={styles.actionStrip}>
          <Pressable
            style={styles.actionPill}
            onPress={() => router.push("/marketplace/individual-cart")}
          >
            <Text style={styles.actionPillText}>Open Cart</Text>
          </Pressable>

          <Pressable
            style={styles.actionPill}
            onPress={() => router.push("/marketplace/individual-orders")}
          >
            <Text style={styles.actionPillText}>My Orders</Text>
          </Pressable>
        </View>

        {searchOpen ? (
          <View style={styles.searchWrap}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search title, seller, city..."
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
              autoFocus
            />
          </View>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Public Products</Text>
          <Text style={styles.sectionMeta}>{filteredProducts.length}</Text>
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#081534" />
            <Text style={styles.loadingText}>Loading market...</Text>
          </View>
        ) : filteredProducts.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No public products yet</Text>
            <Text style={styles.emptyText}>
              Nothing is available in the public market right now.
            </Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {filteredProducts.map((item, index) => {
              const seller = sellerMap[item.seller_id];
              const sellerName =
                seller?.store_name || seller?.display_name || "Independent Seller";
              const imageUrl = productImageMap[item.id] || "";
              const isLastInRow = (index + 1) % columns === 0;

              return (
                <Pressable
                  key={item.id}
                  onPress={() =>
                    router.push({
                      pathname: "/marketplace/individual-market-product/[productId]",
                      params: { productId: item.id },
                    })
                  }
                  style={[
                    styles.productTile,
                    {
                      width: cardWidth,
                      height: imageHeight,
                      marginRight: columns > 1 && !isLastInRow ? gridGap : 0,
                      marginBottom: gridGap,
                    },
                  ]}
                >
                  {imageUrl ? (
                    <Image
                      source={{ uri: imageUrl }}
                      style={styles.productImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.imageFallback}>
                      <Text style={styles.imageFallbackText} numberOfLines={2}>
                        {item.title || "Product"}
                      </Text>
                    </View>
                  )}

                  <View style={styles.overlay} />

                  <View style={styles.overlayTextWrap}>
                    <Text style={styles.overlayTitle} numberOfLines={1}>
                      {item.title || "Untitled Product"}
                    </Text>

                    <Text style={styles.overlaySeller} numberOfLines={1}>
                      {sellerName}
                    </Text>

                    <Text style={styles.overlayPrice} numberOfLines={1}>
                      SZL {formatPrice(item.price)}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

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
    backgroundColor: "#f3f4f6",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  searchIconButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  searchIconText: {
    color: "#111827",
    fontSize: 20,
    fontWeight: "900",
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 14,
  },
  heroBox: {
    backgroundColor: "rgba(8,21,52,0.72)",
    borderRadius: 24,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1.5,
    borderColor: "#93c5fd",
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 14,
  },
  heroIconsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  heroIconItem: {
    flex: 1,
    alignItems: "center",
  },
  heroIconTop: {
    position: "relative",
    marginBottom: 6,
    minHeight: 28,
    justifyContent: "center",
    alignItems: "center",
  },
  heroIconEmoji: {
    fontSize: 20,
  },
  heroIconLabel: {
    color: "#dbeafe",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 2,
    textAlign: "center",
  },
  heroIconCount: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
    textAlign: "center",
  },
  notificationDot: {
    position: "absolute",
    top: -6,
    right: -16,
    minWidth: 18,
    height: 18,
    borderRadius: 999,
    backgroundColor: "#ef4444",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: "#fff",
  },
  notificationDotText: {
    color: "#fff",
    fontSize: 9,
    fontWeight: "900",
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
  },
  summaryCircle: {
    width: 86,
    height: 86,
    borderRadius: 999,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  summaryValue: {
    fontSize: 20,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 2,
  },
  summaryLabel: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "700",
    textAlign: "center",
  },
  actionStrip: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  actionPill: {
    flex: 1,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  actionPillText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 14,
  },
  searchWrap: {
    marginBottom: 14,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: "#fff",
    fontSize: 16,
    color: "#111827",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
  },
  sectionMeta: {
    minWidth: 34,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    color: "#081534",
    textAlign: "center",
    fontWeight: "900",
    overflow: "hidden",
  },
  loadingBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 40,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "600",
  },
  emptyBox: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 20,
    padding: 18,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 21,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  productTile: {
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#dbe2ea",
    position: "relative",
  },
  productImage: {
    width: "100%",
    height: "100%",
  },
  imageFallback: {
    flex: 1,
    backgroundColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  imageFallbackText: {
    color: "#334155",
    fontWeight: "900",
    textAlign: "center",
    fontSize: 13,
  },
  overlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    top: 0,
    backgroundColor: "rgba(15,23,42,0.22)",
  },
  overlayTextWrap: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 10,
  },
  overlayTitle: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 2,
  },
  overlaySeller: {
    color: "rgba(255,255,255,0.94)",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 2,
  },
  overlayPrice: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "900",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 20,
    padding: 16,
    marginTop: 12,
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