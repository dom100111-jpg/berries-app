import AsyncStorage from "@react-native-async-storage/async-storage";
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
import { supabase } from "../../../../src/lib/supabase";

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

export default function SupplierCatalogScreen() {
  const params = useLocalSearchParams<{
    supplierUserId?: string | string[];
    supplierProfileId?: string | string[];
    supplierName?: string | string[];
  }>();

  const supplierUserId = Array.isArray(params.supplierUserId)
    ? params.supplierUserId[0]
    : params.supplierUserId;

  const supplierProfileId = Array.isArray(params.supplierProfileId)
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
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [companyId, setCompanyId] = useState("");
  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [productImageMap, setProductImageMap] = useState<Record<string, string>>({});
  const [cartCount, setCartCount] = useState(0);

  const productColumns = useMemo(() => {
    if (width >= 1000) return 6;
    if (width >= 760) return 5;
    if (width >= 520) return 4;
    return 3;
  }, [width]);

  const albumColumns = useMemo(() => {
    if (width >= 760) return 5;
    return 4;
  }, [width]);

  const productGap = 8;
  const albumGap = 8;
  const horizontalPadding = 14;

  const productWidth = useMemo(() => {
    const usable = width - horizontalPadding * 2;
    return (usable - productGap * (productColumns - 1)) / productColumns;
  }, [width, productColumns]);

  const albumWidth = useMemo(() => {
    const usable = width - horizontalPadding * 2;
    return (usable - albumGap * (albumColumns - 1)) / albumColumns;
  }, [width, albumColumns]);

  const sellerTitle =
    sellerProfile?.store_name ||
    sellerProfile?.display_name ||
    supplierNameParam ||
    "Clothing";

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
      if (existingCart) return existingCart as CartRow;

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

  const loadCartInfo = useCallback(async (companyIdValue: string, supplierUserIdValue: string) => {
    if (!companyIdValue || !supplierUserIdValue) {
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
      setCartCount(0);
      return;
    }

    const { data: itemRows, error: itemError } = await supabase
      .from("inbound_order_cart_items")
      .select("id, cart_id, product_id, quantity")
      .eq("cart_id", cartRow.id);

    if (itemError) throw new Error(itemError.message);

    const count = ((itemRows as CartItemRow[]) || []).reduce((sum, item) => {
      return sum + Number(item.quantity || 0);
    }, 0);

    setCartCount(count);
  }, []);

// Paste the same file you sent, but replace ONLY your current loadData function with this one:

const loadData = useCallback(async () => {
  const cleanSupplierProfileId = String(supplierProfileId || "").trim();
  const cleanSupplierUserId = String(supplierUserId || "").trim();
  const cleanSupplierName = String(supplierNameParam || "").trim().toLowerCase();

  const isReal = (value: string) =>
    !!value && value !== "undefined" && value !== "null";

  try {
    setErrorText("");

    const storedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);
    const activeCompanyId = storedCompanyId || "";
    setCompanyId(activeCompanyId);

    let foundProfile: SellerProfileRow | null = null;

    if (isReal(cleanSupplierProfileId)) {
      const { data, error } = await supabase
        .from("seller_profiles")
        .select("id, user_id, display_name, store_name, phone, city, country, description")
        .eq("id", cleanSupplierProfileId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      foundProfile = (data as SellerProfileRow | null) || null;
    }

    if (!foundProfile && isReal(cleanSupplierUserId)) {
      const { data, error } = await supabase
        .from("seller_profiles")
        .select("id, user_id, display_name, store_name, phone, city, country, description")
        .eq("user_id", cleanSupplierUserId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      foundProfile = (data as SellerProfileRow | null) || null;
    }

    if (!foundProfile && activeCompanyId) {
      const { data: applicationRows, error: applicationError } = await supabase
        .from("company_supplier_applications")
        .select(
          "applicant_user_id, supplier_user_id, supplier_profile_id, seller_profile_id, business_name, display_name"
        )
        .eq("company_id", activeCompanyId)
        .order("created_at", { ascending: false });

      if (applicationError) throw new Error(applicationError.message);

      const match = ((applicationRows as any[]) || []).find((row) => {
        const rowSellerProfileId = String(row.seller_profile_id || "");
        const rowSupplierProfileId = String(row.supplier_profile_id || "");
        const rowSupplierUserId = String(row.supplier_user_id || "");
        const rowApplicantUserId = String(row.applicant_user_id || "");
        const rowName = String(row.business_name || row.display_name || "").trim().toLowerCase();

        return (
          rowSellerProfileId === cleanSupplierProfileId ||
          rowSupplierProfileId === cleanSupplierProfileId ||
          rowSupplierUserId === cleanSupplierUserId ||
          rowApplicantUserId === cleanSupplierUserId ||
          (!!cleanSupplierName && rowName === cleanSupplierName)
        );
      });

      const profileIdToFind = match?.seller_profile_id || match?.supplier_profile_id || null;
      const userIdToFind = match?.supplier_user_id || match?.applicant_user_id || null;

      if (profileIdToFind) {
        const { data, error } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .eq("id", profileIdToFind)
          .maybeSingle();

        if (error) throw new Error(error.message);
        foundProfile = (data as SellerProfileRow | null) || null;
      }

      if (!foundProfile && userIdToFind) {
        const { data, error } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .eq("user_id", userIdToFind)
          .maybeSingle();

        if (error) throw new Error(error.message);
        foundProfile = (data as SellerProfileRow | null) || null;
      }
    }

    if (!foundProfile) {
      setSellerProfile(null);
      setAlbums([]);
      setProducts([]);
      setProductImageMap({});
      setCartCount(0);
      setErrorText("Supplier profile not found.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setSellerProfile(foundProfile);

    const [{ data: albumRows, error: albumError }, { data: productRows, error: productError }] =
      await Promise.all([
        supabase
          .from("marketplace_albums")
          .select("id, seller_id, title, description, visibility, status, updated_at, created_at")
          .eq("seller_id", foundProfile.id)
          .in("visibility", ["client", "private_client"])
          .in("status", ["active", "published"])
          .order("updated_at", { ascending: false }),

        supabase
          .from("marketplace_products")
          .select(
            "id, seller_id, album_id, title, description, price, image_path, status, visibility, category, updated_at, created_at"
          )
          .eq("seller_id", foundProfile.id)
          .in("visibility", ["client", "private_client"])
          .in("status", ["active", "published"])
          .order("updated_at", { ascending: false }),
      ]);

    if (albumError) throw new Error(albumError.message);
    if (productError) throw new Error(productError.message);

    const safeAlbums = ((albumRows as AlbumRow[]) ?? []).filter(
      (item) => normalizeVisibility(item.visibility) === "client"
    );

    const safeProducts = ((productRows as ProductRow[]) ?? []).filter(
      (item) => normalizeVisibility(item.visibility) === "client"
    );

    setAlbums(safeAlbums);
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

      for (const row of (imageRows as ProductImageRow[]) ?? []) {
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

    if (activeCompanyId && foundProfile.user_id) {
      await loadCartInfo(activeCompanyId, foundProfile.user_id);
    } else {
      setCartCount(0);
    }

    setLoading(false);
    setRefreshing(false);
  } catch (err: any) {
    setErrorText(err?.message || "Failed to load supplier catalog.");
    setSellerProfile(null);
    setAlbums([]);
    setProducts([]);
    setProductImageMap({});
    setCartCount(0);
    setLoading(false);
    setRefreshing(false);
  }
}, [supplierUserId, supplierProfileId, supplierNameParam, loadCartInfo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const openCart = useCallback(async () => {
    const supplierUid = sellerProfile?.user_id || supplierUserId || "";
    const supplierPid = sellerProfile?.id || supplierProfileId || "";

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
    supplierProfileId,
    supplierUserId,
  ]);

  const addToCartQuick = useCallback(
    async (product: ProductRow) => {
      if (!companyId) {
        Alert.alert("No active company", "Please open this from a company workspace.");
        return;
      }

      const supplierUid = sellerProfile?.user_id || supplierUserId || "";
      const supplierPid = sellerProfile?.id || supplierProfileId || product.seller_id || "";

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
      supplierProfileId,
      supplierUserId,
    ]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading supplier catalog...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/inbound-suppliers");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <Text style={styles.topTitle}>Supplier Catalog</Text>

        <View style={styles.topRightSpace} />
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.softCircleOne} />
        <View style={styles.softCircleTwo} />

        <View style={styles.supplierLine}>
          <View style={{ flex: 1 }}>
            <Text style={styles.supplierName} numberOfLines={1}>
              {sellerTitle || "Clothing"}
            </Text>
            <Text style={styles.supplierSub} numberOfLines={1}>
              In-stock inbound supplier
            </Text>
          </View>

          <View style={styles.actionsRow}>
            <Pressable onPress={openCart} style={styles.iconAction}>
              <Text style={styles.iconText}>🛒</Text>
              {!!cartCount ? (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{cartCount}</Text>
                </View>
              ) : null}
            </Pressable>

            <Pressable
              onPress={() => router.push("/company-stack/inbound-orders")}
              style={styles.iconAction}
            >
              <Text style={styles.iconText}>📦</Text>
            </Pressable>
          </View>
        </View>

        <Pressable
          onPress={() => setDetailsOpen((prev) => !prev)}
          style={styles.detailsToggle}
        >
          <Text style={styles.detailsToggleText}>
            {detailsOpen ? "Hide supplier detail" : "Tap to view supplier detail"}
          </Text>
          <Text style={styles.detailsChevron}>{detailsOpen ? "⌃" : "⌄"}</Text>
        </Pressable>

        {detailsOpen && sellerProfile ? (
          <View style={styles.detailsBox}>
            <Text style={styles.detailLine}>Store: {sellerTitle}</Text>
            <Text style={styles.detailLine}>Phone: {sellerProfile.phone || "—"}</Text>
            <Text style={styles.detailLine}>
              Location: {sellerProfile.city || "—"}
              {sellerProfile.city && sellerProfile.country ? ", " : ""}
              {sellerProfile.country || ""}
            </Text>
          </View>
        ) : null}

        <View style={styles.divider} />

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Albums</Text>
          <Text style={styles.sectionCount}>{albums.length}</Text>
        </View>

        {albums.length === 0 ? (
          <Text style={styles.emptyText}>No albums yet.</Text>
        ) : (
          <View style={styles.albumGrid}>
            {albums.map((album, index) => {
              const isLastInRow = (index + 1) % albumColumns === 0;

              return (
                <Pressable
                  key={album.id}
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/inbound-suppliers/album/[albumId]",
                      params: {
                        albumId: album.id,
                        supplierUserId: sellerProfile?.user_id || supplierUserId || "",
                        supplierProfileId: sellerProfile?.id || supplierProfileId || "",
                        supplierName: sellerTitle,
                      },
                    })
                  }
                  style={[
                    styles.albumItem,
                    {
                      width: albumWidth,
                      marginRight: !isLastInRow ? albumGap : 0,
                      marginBottom: albumGap,
                    },
                  ]}
                >
                  <View style={styles.albumCircle}>
                    <Text style={styles.albumCircleText}>●</Text>
                  </View>
                  <Text style={styles.albumTitle} numberOfLines={2}>
                    {album.title || "Album"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={styles.divider} />

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Products</Text>
          <Text style={styles.sectionCount}>{products.length}</Text>
        </View>

        {products.length === 0 ? (
          <Text style={styles.emptyText}>No products yet.</Text>
        ) : (
          <View style={styles.grid}>
            {products.map((product, index) => {
              const isLastInRow = (index + 1) % productColumns === 0;
              const imageUrl = productImageMap[product.id] || "";

              return (
                <View
                  key={product.id}
                  style={[
                    styles.productWrap,
                    {
                      width: productWidth,
                      marginRight: !isLastInRow ? productGap : 0,
                      marginBottom: productGap + 10,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: "/company-stack/inbound-suppliers/product/[productId]",
                        params: {
                          productId: product.id,
                          supplierUserId: sellerProfile?.user_id || supplierUserId || "",
                          supplierProfileId: sellerProfile?.id || supplierProfileId || "",
                          supplierName: sellerTitle,
                        },
                      })
                    }
                    style={styles.productItem}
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

                    <Pressable
                      onPress={() => addToCartQuick(product)}
                      disabled={savingCartId === product.id}
                      style={styles.addButton}
                    >
                      {savingCartId === product.id ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <Text style={styles.addButtonText}>＋</Text>
                      )}
                    </Pressable>
                  </Pressable>

                  <Text style={styles.productTitle} numberOfLines={2}>
                    {product.title || "Untitled Product"}
                  </Text>
                  <Text style={styles.productPrice}>{getMoney(product.price)}</Text>
                </View>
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
    backgroundColor: "#eef7ff",
  },
  topBar: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#eef7ff",
  },
  topTitle: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.2,
    textAlign: "center",
  },
  topRightSpace: {
    width: 38,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: {
    color: "#0f172a",
    fontSize: 30,
    fontWeight: "700",
    marginTop: -3,
  },
  container: {
    paddingHorizontal: 14,
    paddingTop: 8,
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
  softCircleOne: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "rgba(147,197,253,0.35)",
    top: -35,
    right: -55,
  },
  softCircleTwo: {
    position: "absolute",
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "rgba(59,130,246,0.13)",
    top: 90,
    left: -45,
  },
  supplierLine: {
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
  supplierName: {
    color: "#0f172a",
    fontSize: 23,
    fontWeight: "900",
  },
  supplierSub: {
    marginTop: 2,
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginLeft: 10,
  },
  iconAction: {
    position: "relative",
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.8)",
    alignItems: "center",
    justifyContent: "center",
  },
  iconText: {
    fontSize: 18,
  },
  cartBadge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: "#2563eb",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  cartBadgeText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
  },
  detailsToggle: {
    marginTop: 2,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.55)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  detailsToggleText: {
    color: "#2563eb",
    fontSize: 12,
    fontWeight: "900",
  },
  detailsChevron: {
    color: "#2563eb",
    fontSize: 18,
    fontWeight: "900",
  },
  detailsBox: {
    paddingTop: 8,
    paddingBottom: 4,
  },
  detailLine: {
    color: "#334155",
    fontSize: 12,
    lineHeight: 19,
    fontWeight: "700",
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(148,163,184,0.35)",
    marginVertical: 14,
  },
  sectionHeader: {
    marginBottom: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.2,
  },
  sectionCount: {
    color: "#2563eb",
    fontSize: 12,
    fontWeight: "900",
  },
  emptyText: {
    color: "#64748b",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
  },
  albumGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  albumItem: {
    alignItems: "center",
    justifyContent: "flex-start",
  },
  albumCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(191,219,254,0.8)",
    borderWidth: 1,
    borderColor: "rgba(37,99,235,0.18)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 5,
  },
  albumCircleText: {
    color: "#2563eb",
    fontSize: 22,
    fontWeight: "900",
  },
  albumTitle: {
    color: "#0f172a",
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: "800",
    textAlign: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  productWrap: {
    position: "relative",
  },
  productItem: {
    width: "100%",
    aspectRatio: 0.9,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "rgba(226,232,240,0.9)",
    position: "relative",
  },
  productImage: {
    width: "100%",
    height: "100%",
  },
  imageFallback: {
    flex: 1,
    backgroundColor: "rgba(219,234,254,0.85)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  imageFallbackText: {
    color: "#334155",
    fontSize: 10,
    fontWeight: "900",
    textAlign: "center",
  },
  addButton: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(37,99,235,0.92)",
    alignItems: "center",
    justifyContent: "center",
  },
  addButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
    marginTop: -1,
  },
  productTitle: {
    marginTop: 5,
    color: "#0f172a",
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: "800",
  },
  productPrice: {
    marginTop: 2,
    color: "#2563eb",
    fontSize: 10.5,
    fontWeight: "900",
  },
  errorBox: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 16,
    padding: 12,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 5,
  },
  errorText: {
    color: "#7f1d1d",
    lineHeight: 19,
    fontSize: 12,
  },
});