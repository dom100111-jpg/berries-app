import { supabase } from "../.../../../../src/lib/supabase";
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
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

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

function CountPill({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.countPill}>
      <Text style={styles.countValue}>{value}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

function nameVariants(name?: string | null) {
  const raw = String(name || "").trim();
  if (!raw) return [];

  const variants = new Set<string>();
  variants.add(raw);
  variants.add(raw.replace(/’/g, "'"));
  variants.add(raw.replace(/'/g, "’"));
  variants.add(raw.replace(/['’]/g, ""));
  variants.add(raw.replace(/\s+/g, " "));
  return Array.from(variants).filter(Boolean);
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
  const [errorText, setErrorText] = useState("");

  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [productImageMap, setProductImageMap] = useState<Record<string, string>>({});

  const columns = useMemo(() => {
    if (width >= 1100) return 4;
    if (width >= 800) return 3;
    if (width >= 600) return 2;
    return 2;
  }, [width]);

  const gap = 10;
  const horizontalPadding = 16;

  const cardWidth = useMemo(() => {
    const usableWidth = width - horizontalPadding * 2;
    return (usableWidth - gap * (columns - 1)) / columns;
  }, [width, columns]);

  const findSellerProfile = useCallback(async () => {
    let foundProfile: SellerProfileRow | null = null;

    if (supplierProfileId) {
      const { data, error } = await supabase
        .from("seller_profiles")
        .select("id, user_id, display_name, store_name, phone, city, country, description")
        .eq("id", supplierProfileId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      foundProfile = (data as SellerProfileRow | null) || null;
    }

    if (!foundProfile && supplierUserId) {
      const { data, error } = await supabase
        .from("seller_profiles")
        .select("id, user_id, display_name, store_name, phone, city, country, description")
        .eq("user_id", supplierUserId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      foundProfile = (data as SellerProfileRow | null) || null;
    }

    if (!foundProfile && supplierNameParam) {
      for (const variant of nameVariants(supplierNameParam)) {
        const { data, error } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .or(`store_name.eq.${variant},display_name.eq.${variant}`)
          .limit(1)
          .maybeSingle();

        if (error) {
          throw new Error(error.message);
        }

        if (data) {
          foundProfile = data as SellerProfileRow;
          break;
        }
      }
    }

    return foundProfile;
  }, [supplierProfileId, supplierUserId, supplierNameParam]);

  const loadData = useCallback(async () => {
    if (!supplierUserId && !supplierProfileId && !supplierNameParam) {
      setErrorText("Missing supplier reference.");
      setSellerProfile(null);
      setAlbums([]);
      setProducts([]);
      setProductImageMap({});
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const foundProfile = await findSellerProfile();

      if (!foundProfile) {
        setSellerProfile(null);
        setAlbums([]);
        setProducts([]);
        setProductImageMap({});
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

      const safeAlbums = ((albumRows as AlbumRow[]) ?? []).filter((item) => {
        return normalizeVisibility(item.visibility) === "client";
      });

      const safeProducts = ((productRows as ProductRow[]) ?? []).filter((item) => {
        return normalizeVisibility(item.visibility) === "client";
      });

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
        const rows = (imageRows as ProductImageRow[]) ?? [];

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

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load supplier catalog.");
      setSellerProfile(null);
      setAlbums([]);
      setProducts([]);
      setProductImageMap({});
      setLoading(false);
      setRefreshing(false);
    }
  }, [supplierUserId, supplierProfileId, supplierNameParam, findSellerProfile]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const sellerTitle =
    sellerProfile?.store_name ||
    sellerProfile?.display_name ||
    supplierNameParam ||
    "Supplier Catalog";

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading supplier catalog...</Text>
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
          <Text style={styles.heroMini}>SUPPLIER CATALOG</Text>
          <Text style={styles.heroTitle}>{sellerTitle}</Text>
          <Text style={styles.heroSub}>
            Albums and products shown here are the supplier items your company can browse.
          </Text>
        </View>

        <View style={styles.countRow}>
          <CountPill label="Albums" value={albums.length} />
          <CountPill label="Products" value={products.length} />
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Albums</Text>
          </View>

          {albums.length === 0 ? (
            <Text style={styles.emptyText}>No albums yet.</Text>
          ) : (
            albums.map((album, index) => (
              <Pressable
                key={album.id}
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/inbound-suppliers/album/[albumId]",
                    params: {
                      albumId: album.id,
                      supplierUserId: supplierUserId || "",
                      supplierProfileId: sellerProfile?.id || "",
                      supplierName: sellerTitle,
                    },
                  })
                }
                style={[
                  styles.albumRow,
                  index === albums.length - 1 && { borderBottomWidth: 0 },
                ]}
              >
                <View style={styles.albumCircle}>
                  <Text style={styles.albumCircleText}>ALB</Text>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.albumTitle} numberOfLines={1}>
                    {album.title || "Untitled Album"}
                  </Text>
                  <Text style={styles.albumMeta} numberOfLines={1}>
                    client
                  </Text>
                </View>

                <Text style={styles.rowChevron}>›</Text>
              </Pressable>
            ))
          )}
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Products</Text>
          </View>

          {products.length === 0 ? (
            <Text style={styles.emptyText}>No products yet.</Text>
          ) : (
            <View style={styles.grid}>
              {products.map((product, index) => {
                const isLastInRow = (index + 1) % columns === 0;
                const imageUrl = productImageMap[product.id] || "";

                return (
                  <Pressable
                    key={product.id}
                    onPress={() =>
                      router.push({
                        pathname: "/company-stack/inbound-suppliers/product/[productId]",
                        params: {
                          productId: product.id,
                          supplierUserId: supplierUserId || "",
                          supplierProfileId: sellerProfile?.id || "",
                          supplierName: sellerTitle,
                        },
                      })
                    }
                    style={[
                      styles.productCard,
                      {
                        width: cardWidth,
                        marginRight: !isLastInRow ? gap : 0,
                        marginBottom: gap,
                      },
                    ]}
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
                );
              })}
            </View>
          )}
        </View>

        {!!sellerProfile ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Supplier Details</Text>
            <Text style={styles.detailLine}>Store: {sellerTitle}</Text>
            <Text style={styles.detailLine}>Phone: {sellerProfile.phone || "—"}</Text>
            <Text style={styles.detailLine}>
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
  heroMini: {
    color: "#cbd5e1",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 26,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroSub: {
    color: "#dbeafe",
    lineHeight: 21,
    fontSize: 14,
  },

  countRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
  },
  countPill: {
    minWidth: 88,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  countValue: {
    color: "#081534",
    fontSize: 22,
    fontWeight: "900",
    marginBottom: 2,
  },
  countLabel: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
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
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 20,
  },

  albumRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eef2f7",
  },
  albumCircle: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: "#eef2f7",
    alignItems: "center",
    justifyContent: "center",
  },
  albumCircleText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 13,
  },
  albumTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 3,
  },
  albumMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },
  rowChevron: {
    color: "#9ca3af",
    fontSize: 22,
    fontWeight: "800",
  },

  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  productCard: {
    height: 180,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#e5e7eb",
    position: "relative",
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

  detailLine: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 5,
    fontWeight: "600",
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