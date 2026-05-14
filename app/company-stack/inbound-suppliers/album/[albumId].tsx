import AsyncStorage from "@react-native-async-storage/async-storage";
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
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const PRODUCT_BUCKET = "marketplace-products";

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

type AlbumRow = {
  id: string;
  seller_id: string;
  title?: string | null;
  description?: string | null;
  visibility?: string | null;
  status?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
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

type CartRow = {
  id: string;
  company_id: string;
  supplier_user_id: string;
  supplier_profile_id?: string | null;
  status: string;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type CartItemRow = {
  id: string;
  cart_id: string;
  product_id: string;
  quantity?: number | null;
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

function normalizeVisibility(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  if (safe === "private_client") return "client";
  if (safe === "client") return "client";
  if (safe === "public") return "public";
  if (safe === "internal") return "internal";
  return safe;
}

function getMoney(value?: number | string | null) {
  const num = Number(value || 0);
  return `SZL ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
}

export default function InboundSupplierAlbumScreen() {
  const params = useLocalSearchParams<{
    albumId?: string | string[];
    supplierUserId?: string | string[];
    supplierProfileId?: string | string[];
    supplierName?: string | string[];
  }>();

  const albumId = Array.isArray(params.albumId) ? params.albumId[0] : params.albumId;
  const supplierUserIdParam = Array.isArray(params.supplierUserId)
    ? params.supplierUserId[0]
    : params.supplierUserId;
  const supplierProfileIdParam = Array.isArray(params.supplierProfileId)
    ? params.supplierProfileId[0]
    : params.supplierProfileId;
  const supplierNameParam = Array.isArray(params.supplierName)
    ? params.supplierName[0]
    : params.supplierName;

  const { width } = useWindowDimensions();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingCartId, setSavingCartId] = useState("");
  const [errorText, setErrorText] = useState("");

  const [companyId, setCompanyId] = useState("");
  const [album, setAlbum] = useState<AlbumRow | null>(null);
  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [productImageMap, setProductImageMap] = useState<Record<string, string>>({});
  const [activeCart, setActiveCart] = useState<CartRow | null>(null);
  const [cartCount, setCartCount] = useState(0);

  const columns = useMemo(() => {
    if (width >= 1100) return 5;
    if (width >= 900) return 4;
    if (width >= 650) return 3;
    return 2;
  }, [width]);

  const gap = 10;
  const horizontalPadding = 16;

  const cardWidth = useMemo(() => {
    const usableWidth = width - horizontalPadding * 2 - 28;
    return (usableWidth - gap * (columns - 1)) / columns;
  }, [width, columns]);

  const sellerTitle =
    sellerProfile?.store_name ||
    sellerProfile?.display_name ||
    supplierNameParam ||
    "Supplier";

  const ensureActiveCart = useCallback(
    async (
      companyIdValue: string,
      supplierUserIdValue: string,
      supplierProfileIdValue?: string | null
    ) => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw new Error(authError.message);

      const uid = authData.user?.id || null;

      const { data: existingCart, error: existingCartError } = await supabase
        .from("inbound_order_carts")
        .select(
          "id, company_id, supplier_user_id, supplier_profile_id, status, created_by, created_at, updated_at"
        )
        .eq("company_id", companyIdValue)
        .eq("supplier_user_id", supplierUserIdValue)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingCartError) throw new Error(existingCartError.message);

      if (existingCart) {
        return existingCart as CartRow;
      }

      const { data: insertedCart, error: insertCartError } = await supabase
        .from("inbound_order_carts")
        .insert({
          company_id: companyIdValue,
          supplier_user_id: supplierUserIdValue,
          supplier_profile_id: supplierProfileIdValue || null,
          status: "active",
          created_by: uid,
        })
        .select(
          "id, company_id, supplier_user_id, supplier_profile_id, status, created_by, created_at, updated_at"
        )
        .single();

      if (insertCartError) throw new Error(insertCartError.message);

      return insertedCart as CartRow;
    },
    []
  );

  const loadCartInfo = useCallback(
    async (companyIdValue: string, supplierUserIdValue: string) => {
      if (!companyIdValue || !supplierUserIdValue) {
        setActiveCart(null);
        setCartCount(0);
        return;
      }

      const { data: cartRow, error: cartError } = await supabase
        .from("inbound_order_carts")
        .select(
          "id, company_id, supplier_user_id, supplier_profile_id, status, created_by, created_at, updated_at"
        )
        .eq("company_id", companyIdValue)
        .eq("supplier_user_id", supplierUserIdValue)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (cartError) throw new Error(cartError.message);

      if (!cartRow) {
        setActiveCart(null);
        setCartCount(0);
        return;
      }

      setActiveCart(cartRow as CartRow);

      const { data: itemRows, error: itemError } = await supabase
        .from("inbound_order_cart_items")
        .select("id, cart_id, product_id, quantity")
        .eq("cart_id", cartRow.id);

      if (itemError) throw new Error(itemError.message);

      const count = ((itemRows as CartItemRow[]) || []).reduce((sum, item) => {
        return sum + Number(item.quantity || 0);
      }, 0);

      setCartCount(count);
    },
    []
  );

  const loadData = useCallback(async () => {
    if (!albumId) {
      setErrorText("Missing album id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const storedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);
      setCompanyId(storedCompanyId || "");

      const { data: albumRow, error: albumError } = await supabase
        .from("marketplace_albums")
        .select("id, seller_id, title, description, visibility, status, updated_at, created_at")
        .eq("id", albumId)
        .maybeSingle();

      if (albumError) throw new Error(albumError.message);

      const safeAlbum = (albumRow as AlbumRow | null) || null;

      if (!safeAlbum) {
        setAlbum(null);
        setProducts([]);
        setSellerProfile(null);
        setProductImageMap({});
        setErrorText("Album not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (normalizeVisibility(safeAlbum.visibility) !== "client") {
        setAlbum(null);
        setProducts([]);
        setSellerProfile(null);
        setProductImageMap({});
        setErrorText("This album is not available in supplier catalog.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setAlbum(safeAlbum);

      let foundProfile: SellerProfileRow | null = null;

      if (supplierProfileIdParam) {
        const { data, error } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .eq("id", supplierProfileIdParam)
          .maybeSingle();

        if (error) throw new Error(error.message);
        foundProfile = (data as SellerProfileRow | null) || null;
      }

      if (!foundProfile && supplierUserIdParam) {
        const { data, error } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .eq("user_id", supplierUserIdParam)
          .maybeSingle();

        if (error) throw new Error(error.message);
        foundProfile = (data as SellerProfileRow | null) || null;
      }

      if (!foundProfile && safeAlbum.seller_id) {
        const { data, error } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .eq("id", safeAlbum.seller_id)
          .maybeSingle();

        if (error) throw new Error(error.message);
        foundProfile = (data as SellerProfileRow | null) || null;
      }

      setSellerProfile(foundProfile || null);

      const { data: productRows, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, album_id, title, description, price, image_path, status, visibility, category, updated_at, created_at"
        )
        .eq("album_id", safeAlbum.id)
        .in("visibility", ["client", "private_client"])
        .in("status", ["active", "published"])
        .order("updated_at", { ascending: false });

      if (productError) throw new Error(productError.message);

      const safeProducts = ((productRows as ProductRow[]) || []).filter(
        (item) => normalizeVisibility(item.visibility) === "client"
      );

      setProducts(safeProducts);

      const productIds = safeProducts.map((item) => item.id).filter(Boolean);

      if (productIds.length > 0) {
        const { data: imageRows, error: imageError } = await supabase
          .from("marketplace_product_images")
          .select("id, product_id, image_path, is_cover, position, created_at")
          .in("product_id", productIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true })
          .order("created_at", { ascending: true });

        if (imageError) throw new Error(imageError.message);

        const imageMap: Record<string, string> = {};
        const rows = (imageRows as ProductImageRow[]) || [];

        for (const row of rows) {
          if (!row.product_id || !row.image_path) continue;
          if (!imageMap[row.product_id]) {
            imageMap[row.product_id] = resolveImageUrl(row.image_path, row.created_at || null);
          }
        }

        for (const product of safeProducts) {
          if (!imageMap[product.id] && product.image_path) {
            imageMap[product.id] = resolveImageUrl(
              product.image_path,
              product.updated_at || product.created_at || null
            );
          }
        }

        setProductImageMap(imageMap);
      } else {
        setProductImageMap({});
      }

      if (storedCompanyId && (foundProfile?.user_id || supplierUserIdParam)) {
        await loadCartInfo(storedCompanyId, foundProfile?.user_id || supplierUserIdParam || "");
      } else {
        setActiveCart(null);
        setCartCount(0);
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load album.");
      setAlbum(null);
      setProducts([]);
      setSellerProfile(null);
      setProductImageMap({});
      setActiveCart(null);
      setCartCount(0);
      setLoading(false);
      setRefreshing(false);
    }
  }, [albumId, supplierProfileIdParam, supplierUserIdParam, loadCartInfo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const openCart = useCallback(async () => {
    const supplierUid = sellerProfile?.user_id || supplierUserIdParam || "";
    const supplierPid = sellerProfile?.id || supplierProfileIdParam || "";

    if (!companyId) {
      Alert.alert("No active company", "Please open this from a company workspace.");
      return;
    }

    if (!supplierUid) {
      Alert.alert("Missing supplier", "Supplier information is missing.");
      return;
    }

    try {
      const cart = await ensureActiveCart(companyId, supplierUid, supplierPid || null);

      router.push({
        pathname: "/company-stack/inbound-orders/cart/[cartId]",
        params: {
          cartId: cart.id,
          supplierUserId: supplierUid,
          supplierProfileId: supplierPid || "",
          supplierName: sellerTitle,
        },
      });
    } catch (err: any) {
      Alert.alert("Cart error", err?.message || "Could not open cart.");
    }
  }, [
    companyId,
    ensureActiveCart,
    sellerProfile?.id,
    sellerProfile?.user_id,
    sellerTitle,
    supplierProfileIdParam,
    supplierUserIdParam,
  ]);

  const addToCartQuick = useCallback(
    async (product: ProductRow) => {
      if (!companyId) {
        Alert.alert("No active company", "Please open this from a company workspace.");
        return;
      }

      const supplierUid = sellerProfile?.user_id || supplierUserIdParam || "";
      const supplierPid = sellerProfile?.id || supplierProfileIdParam || product.seller_id || "";

      if (!supplierUid) {
        Alert.alert("Missing supplier", "Supplier information is missing.");
        return;
      }

      try {
        setSavingCartId(product.id);

        const cart = await ensureActiveCart(companyId, supplierUid, supplierPid || null);

        const { data: existingItem, error: existingItemError } = await supabase
          .from("inbound_order_cart_items")
          .select("id, quantity")
          .eq("cart_id", cart.id)
          .eq("product_id", product.id)
          .maybeSingle();

        if (existingItemError) throw new Error(existingItemError.message);

        const unitPrice = Number(product.price || 0);

        if (existingItem) {
          const nextQuantity = Number(existingItem.quantity || 0) + 1;

          const { error: updateItemError } = await supabase
            .from("inbound_order_cart_items")
            .update({
              quantity: nextQuantity,
              unit_price: unitPrice,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existingItem.id);

          if (updateItemError) throw new Error(updateItemError.message);
        } else {
          const { error: insertItemError } = await supabase
            .from("inbound_order_cart_items")
            .insert({
              cart_id: cart.id,
              product_id: product.id,
              quantity: 1,
              unit_price: unitPrice,
            });

          if (insertItemError) throw new Error(insertItemError.message);
        }

        await loadCartInfo(companyId, supplierUid);
        setSavingCartId("");
      } catch (err: any) {
        setSavingCartId("");
        Alert.alert("Cart error", err?.message || "Could not add to cart.");
      }
    },
    [
      companyId,
      ensureActiveCart,
      loadCartInfo,
      sellerProfile?.id,
      sellerProfile?.user_id,
      supplierProfileIdParam,
      supplierUserIdParam,
    ]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading album...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!album) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/inbound-suppliers");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText || "Album not found."}</Text>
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
            else router.replace("/company-stack/inbound-suppliers");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroMini}>ALBUM</Text>
              <Text style={styles.heroTitle}>{album.title || "Untitled Album"}</Text>
              <Text style={styles.heroSub}>{sellerTitle}</Text>
            </View>

            <Pressable onPress={openCart} style={styles.heroCartButton}>
              <Text style={styles.heroCartIcon}>🛒</Text>
              {!!cartCount ? (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{cartCount}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Album Details</Text>
          <Text style={styles.infoLine}>Album: {album.title || "—"}</Text>
          <Text style={styles.infoLine}>Supplier: {sellerTitle}</Text>
          <Text style={styles.infoLine}>
            Description: {album.description?.trim() ? album.description : "No description"}
          </Text>
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Products ({products.length})</Text>
          </View>

          {products.length === 0 ? (
            <Text style={styles.emptyText}>No products inside this album yet.</Text>
          ) : (
            <View style={styles.grid}>
              {products.map((product, index) => {
                const isLastInRow = (index + 1) % columns === 0;
                const imageUrl = productImageMap[product.id] || "";

                return (
                  <View
                    key={product.id}
                    style={[
                      styles.productCardWrap,
                      {
                        width: cardWidth,
                        marginRight: !isLastInRow ? gap : 0,
                        marginBottom: gap,
                      },
                    ]}
                  >
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: "/company-stack/inbound-suppliers/product/[productId]",
                          params: {
                            productId: product.id,
                            supplierUserId: sellerProfile?.user_id || supplierUserIdParam || "",
                            supplierProfileId: sellerProfile?.id || supplierProfileIdParam || "",
                            supplierName: sellerTitle,
                          },
                        })
                      }
                      style={styles.productCard}
                    >
                      {imageUrl ? (
                        <Image source={{ uri: imageUrl }} style={styles.productImage} resizeMode="cover" />
                      ) : (
                        <View style={styles.imageFallback}>
                          <Text style={styles.imageFallbackText} numberOfLines={2}>
                            {product.title || "Product"}
                          </Text>
                        </View>
                      )}

                      <View style={styles.productOverlay}>
                        <Text style={styles.productTitle} numberOfLines={1}>
                          {product.title || "Untitled Product"}
                        </Text>
                        <Text style={styles.productSub} numberOfLines={1}>
                          {sellerTitle}
                        </Text>
                        <Text style={styles.productPrice}>{getMoney(product.price)}</Text>
                      </View>
                    </Pressable>

                    <Pressable
                      onPress={() => addToCartQuick(product)}
                      disabled={savingCartId === product.id}
                      style={styles.plusButton}
                    >
                      {savingCartId === product.id ? (
                        <ActivityIndicator size="small" color="#081534" />
                      ) : (
                        <Text style={styles.plusButtonText}>+</Text>
                      )}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {!!sellerProfile ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Supplier Details</Text>
            <Text style={styles.infoLine}>Store: {sellerTitle}</Text>
            <Text style={styles.infoLine}>Phone: {sellerProfile.phone || "—"}</Text>
            <Text style={styles.infoLine}>
              Location: {sellerProfile.city || "—"}
              {sellerProfile.city && sellerProfile.country ? ", " : ""}
              {sellerProfile.country || ""}
            </Text>
          </View>
        ) : null}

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
    borderColor: "#e5e7eb",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },

  heroCard: {
    backgroundColor: "#081534",
    borderRadius: 24,
    padding: 16,
    marginBottom: 12,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  heroMini: {
    color: "#cbd5e1",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroSub: {
    color: "#dbeafe",
    fontSize: 14,
    fontWeight: "700",
  },
  heroCartButton: {
    position: "relative",
    paddingTop: 2,
    paddingHorizontal: 4,
  },
  heroCartIcon: {
    fontSize: 22,
    color: "#fff",
  },
  cartBadge: {
    position: "absolute",
    top: -6,
    right: -6,
    minWidth: 16,
    height: 16,
    borderRadius: 999,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  cartBadgeText: {
    color: "#081534",
    fontSize: 10,
    fontWeight: "900",
  },

  sectionCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 14,
    marginBottom: 12,
  },
  sectionHeader: {
    marginBottom: 10,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 10,
  },
  infoLine: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 6,
    fontWeight: "600",
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 20,
  },

  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  productCardWrap: {
    position: "relative",
  },
  productCard: {
    height: 190,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#e5e7eb",
    position: "relative",
  },
  plusButton: {
    position: "absolute",
    top: 4,
    right: 6,
    zIndex: 20,
    paddingHorizontal: 4,
    paddingVertical: 0,
  },
  plusButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 34,
    lineHeight: 34,
  },
  productImage: {
    width: "100%",
    height: "100%",
  },
  imageFallback: {
    flex: 1,
    backgroundColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  imageFallbackText: {
    color: "#475569",
    fontWeight: "900",
    textAlign: "center",
  },
  productOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: "rgba(8,21,52,0.58)",
  },
  productTitle: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 14,
    marginBottom: 2,
  },
  productSub: {
    color: "rgba(255,255,255,0.86)",
    fontWeight: "700",
    fontSize: 11,
    marginBottom: 2,
  },
  productPrice: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 13,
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
});