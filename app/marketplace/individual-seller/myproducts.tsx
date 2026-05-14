import { router } from "expo-router";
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
import { supabase } from "../../../src/lib/supabase";

const MARKETPLACE_BUCKET = "marketplace-products";

type SellerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  description?: string | null;
};

type MarketplaceProductRow = {
  id: string;
  seller_id: string;
  album_id?: string | null;
  title?: string | null;
  description?: string | null;
  price?: number | null;
  image_path?: string | null;
  status?: string | null;
  visibility?: string | null;
  category?: string | null;
  condition_label?: string | null;
  stock_quantity?: number | null;
  country?: string | null;
  city?: string | null;
  phone?: string | null;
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

type VisibilityValue = "public" | "internal" | "client";

function normalizeVisibility(value?: string | null): VisibilityValue {
  const safe = String(value || "").trim().toLowerCase();
  if (safe === "public") return "public";
  if (safe === "internal") return "internal";
  if (safe === "client" || safe === "private_client") return "client";
  return "public";
}

function resolveProductImageUrl(path?: string | null, updatedAt?: string | null) {
  if (!path) return "";

  const cleanPath = String(path).trim().replace(/^\/+/, "");
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    const version = updatedAt
      ? encodeURIComponent(updatedAt)
      : encodeURIComponent(cleanPath);
    return `${cleanPath}${cleanPath.includes("?") ? "&" : "?"}v=${version}`;
  }

  const { data } = supabase.storage.from(MARKETPLACE_BUCKET).getPublicUrl(cleanPath);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(cleanPath);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function getProductTitle(product?: MarketplaceProductRow | null) {
  return product?.title?.trim() || "Untitled Product";
}

function formatPrice(value?: number | null) {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return "0.00";
  return num.toFixed(2);
}

function StatusPill({ label }: { label: string }) {
  const safe = String(label || "draft").toLowerCase();

  const tone =
    safe === "active"
      ? { bg: "rgba(220,252,231,0.95)", border: "#86efac", text: "#166534" }
      : safe === "sold"
      ? { bg: "rgba(254,226,226,0.95)", border: "#fca5a5", text: "#991b1b" }
      : { bg: "rgba(254,243,199,0.96)", border: "#fcd34d", text: "#92400e" };

  return (
    <View
      style={[
        styles.statusPill,
        {
          backgroundColor: tone.bg,
          borderColor: tone.border,
        },
      ]}
    >
      <Text style={[styles.statusPillText, { color: tone.text }]}>{safe}</Text>
    </View>
  );
}

function VisibilityPill({ value }: { value: VisibilityValue }) {
  const tone =
    value === "public"
      ? { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" }
      : value === "internal"
      ? { bg: "#f8fafc", border: "#cbd5e1", text: "#475569" }
      : { bg: "#ecfdf5", border: "#86efac", text: "#166534" };

  return (
    <View
      style={[
        styles.statusPill,
        {
          backgroundColor: tone.bg,
          borderColor: tone.border,
        },
      ]}
    >
      <Text style={[styles.statusPillText, { color: tone.text }]}>
        {value === "client" ? "client" : value}
      </Text>
    </View>
  );
}

function SummaryChip({
  value,
  label,
  width,
}: {
  value: string | number;
  label: string;
  width: number;
}) {
  return (
    <View style={[styles.summaryChip, { width }]}>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

export default function IndividualSellerMyProductsScreen() {
  const { width } = useWindowDimensions();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [products, setProducts] = useState<MarketplaceProductRow[]>([]);
  const [productImageMap, setProductImageMap] = useState<Record<string, string>>({});

  const pagePadding = 14;
  const gap = 10;
  const usableWidth = width - pagePadding * 2;

  const columns = useMemo(() => {
    if (width >= 1180) return 4;
    if (width >= 900) return 3;
    if (width >= 760) return 2;
    return 1;
  }, [width]);

  const cardWidth = useMemo(() => {
    if (columns === 1) return usableWidth;
    return (usableWidth - gap * (columns - 1)) / columns;
  }, [columns, usableWidth]);

  const summaryWidth = useMemo(() => {
    if (width >= 980) return (usableWidth - gap * 5) / 6;
    if (width >= 760) return (usableWidth - gap * 2) / 3;
    return (usableWidth - gap) / 2;
  }, [width, usableWidth]);

  const imageHeight = useMemo(() => {
    if (width >= 1180) return 120;
    if (width >= 760) return 130;
    return 145;
  }, [width]);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setSellerProfile(null);
        setProducts([]);
        setProductImageMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const user = authData.user;
      if (!user) {
        setErrorText("No logged in user found.");
        setSellerProfile(null);
        setProducts([]);
        setProductImageMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: sellerRow, error: sellerError } = await supabase
        .from("seller_profiles")
        .select(
          "id, user_id, display_name, store_name, phone, country, city, description"
        )
        .eq("user_id", user.id)
        .maybeSingle();

      if (sellerError) {
        setErrorText(sellerError.message);
        setSellerProfile(null);
        setProducts([]);
        setProductImageMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!sellerRow) {
        setErrorText("No seller profile found. Please create your seller profile first.");
        setSellerProfile(null);
        setProducts([]);
        setProductImageMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeSeller = sellerRow as SellerProfileRow;
      setSellerProfile(safeSeller);

      const { data: productRows, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, album_id, title, description, price, image_path, status, visibility, category, condition_label, stock_quantity, country, city, phone, created_at, updated_at"
        )
        .eq("seller_id", safeSeller.id)
        .order("created_at", { ascending: false });

      if (productError) {
        setErrorText(productError.message);
        setProducts([]);
        setProductImageMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeProducts = (productRows as MarketplaceProductRow[]) ?? [];
      setProducts(safeProducts);

      if (safeProducts.length === 0) {
        setProductImageMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const productIds = safeProducts.map((p) => p.id);

      const { data: imageRows, error: imageError } = await supabase
        .from("marketplace_product_images")
        .select("id, product_id, image_path, is_cover, position, created_at")
        .in("product_id", productIds)
        .order("is_cover", { ascending: false })
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });

      if (imageError) {
        setErrorText(imageError.message);
        setProductImageMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeImageRows = (imageRows as ProductImageRow[]) ?? [];
      const firstImageByProductId: Record<string, string> = {};

      for (const row of safeImageRows) {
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
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load products.");
      setSellerProfile(null);
      setProducts([]);
      setProductImageMap({});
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

  const summary = useMemo(() => {
    const all = products.length;
    const active = products.filter((p) => (p.status || "draft") === "active").length;
    const draft = products.filter((p) => (p.status || "draft") === "draft").length;
    const sold = products.filter((p) => (p.status || "draft") === "sold").length;
    const publicCount = products.filter((p) => normalizeVisibility(p.visibility) === "public").length;
    const internalCount = products.filter((p) => normalizeVisibility(p.visibility) === "internal").length;
    const clientCount = products.filter((p) => normalizeVisibility(p.visibility) === "client").length;

    return { all, active, draft, sold, publicCount, internalCount, clientCount };
  }, [products]);

  const setProductStatus = async (
    productId: string,
    nextStatus: "active" | "draft" | "sold"
  ) => {
    try {
      setWorking(true);

      const { error } = await supabase
        .from("marketplace_products")
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", productId);

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      await loadData();
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update product.");
    } finally {
      setWorking(false);
    }
  };

  const setProductVisibility = async (
    productId: string,
    nextVisibility: VisibilityValue
  ) => {
    try {
      setWorking(true);

      const { error } = await supabase
        .from("marketplace_products")
        .update({
          visibility: nextVisibility,
          updated_at: new Date().toISOString(),
        })
        .eq("id", productId);

      if (error) {
        Alert.alert("Visibility update failed", error.message);
        return;
      }

      await loadData();
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update visibility.");
    } finally {
      setWorking(false);
    }
  };

  const deleteProduct = async (product: MarketplaceProductRow) => {
    Alert.alert(
      "Delete Product",
      `Are you sure you want to delete "${getProductTitle(product)}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              setWorking(true);

              const { error } = await supabase
                .from("marketplace_products")
                .delete()
                .eq("id", product.id);

              if (error) {
                Alert.alert("Delete failed", error.message);
                return;
              }

              await loadData();
            } catch (err: any) {
              Alert.alert("Error", err?.message || "Could not delete product.");
            } finally {
              setWorking(false);
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading your products...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!sellerProfile) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Seller Profile Needed</Text>
          <Text style={styles.emptyText}>
            Create your seller profile first before managing your products.
          </Text>

          {!!errorText ? <Text style={styles.inlineError}>{errorText}</Text> : null}

          <Pressable
            onPress={() => router.push("/auth/seller-profile")}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Open Seller Profile</Text>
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
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/marketplace/individual-seller");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.topBar}>
          <Text style={styles.pageTitle}>My Products</Text>

          <Pressable
            onPress={() => router.push("/marketplace/individual-seller/create-product")}
            style={styles.smallPrimaryButton}
          >
            <Text style={styles.smallPrimaryButtonText}>+ Post</Text>
          </Pressable>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroMiniTitle}>STORE</Text>
              <Text style={styles.heroTitle} numberOfLines={1}>
                {sellerProfile.store_name ||
                  sellerProfile.display_name ||
                  "Seller Store"}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.summaryRow}>
          <SummaryChip value={summary.all} label="All" width={summaryWidth} />
          <SummaryChip value={summary.publicCount} label="Public" width={summaryWidth} />
          <SummaryChip value={summary.internalCount} label="Internal" width={summaryWidth} />
          <SummaryChip value={summary.clientCount} label="Client" width={summaryWidth} />
          <SummaryChip value={summary.active} label="Active" width={summaryWidth} />
          <SummaryChip value={summary.draft} label="Draft" width={summaryWidth} />
        </View>

        <Text style={styles.sectionTitle}>My Listings ({products.length})</Text>

        {products.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyCardText}>You have not posted any products yet.</Text>

            <Pressable
              onPress={() => router.push("/marketplace/individual-seller/create-product")}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Post First Product</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.grid}>
            {products.map((product, index) => {
              const imageUrl = productImageMap[product.id] || "";
              const isLastInRow = (index + 1) % columns === 0;
              const visibility = normalizeVisibility(product.visibility);

              return (
                <View
                  key={product.id}
                  style={[
                    styles.productCard,
                    {
                      width: cardWidth,
                      marginRight: columns > 1 && !isLastInRow ? gap : 0,
                      marginBottom: gap,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: "/marketplace/individual-seller/product/[productId]",
                        params: { productId: product.id },
                      })
                    }
                    style={[styles.imageWrap, { height: imageHeight }]}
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
                          {getProductTitle(product)}
                        </Text>
                      </View>
                    )}
                  </Pressable>

                  <View style={styles.productBody}>
                    <View style={styles.pillsRow}>
                      <StatusPill label={product.status || "draft"} />
                      <VisibilityPill value={visibility} />
                    </View>

                    <Text style={styles.productTitle} numberOfLines={1}>
                      {getProductTitle(product)}
                    </Text>

                    {!!product.category ? (
                      <Text style={styles.productMeta} numberOfLines={1}>
                        {product.category}
                      </Text>
                    ) : null}

                    <Text style={styles.productPrice}>SZL {formatPrice(product.price)}</Text>

                    {!!product.description ? (
                      <Text style={styles.productDescription} numberOfLines={1}>
                        {product.description}
                      </Text>
                    ) : null}

                    <Text style={styles.productMeta} numberOfLines={1}>
                      Condition: {product.condition_label || "—"}
                    </Text>

                    <Text style={styles.productMeta}>Stock: {product.stock_quantity ?? 0}</Text>

                    <Text style={styles.productMeta} numberOfLines={1}>
                      {product.city || "City"}
                      {product.city && product.country ? ", " : ""}
                      {product.country || "Country"}
                    </Text>

                    <Text
                      style={product.album_id ? styles.albumTag : styles.albumTagMuted}
                      numberOfLines={1}
                    >
                      {product.album_id ? "Saved to album" : "No album yet"}
                    </Text>

                    <View style={styles.compactActions}>
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/marketplace/individual-seller/product/[productId]",
                            params: { productId: product.id },
                          })
                        }
                        style={styles.actionChip}
                      >
                        <Text style={styles.actionChipText}>Open</Text>
                      </Pressable>

                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/marketplace/individual-seller/create-product",
                            params: { productId: product.id, mode: "edit" },
                          })
                        }
                        style={styles.actionChip}
                      >
                        <Text style={styles.actionChipText}>Edit</Text>
                      </Pressable>

                      {(product.status || "draft") !== "active" ? (
                        <Pressable
                          onPress={() => setProductStatus(product.id, "active")}
                          disabled={working}
                          style={styles.actionChip}
                        >
                          <Text style={styles.actionChipText}>Active</Text>
                        </Pressable>
                      ) : null}

                      {(product.status || "draft") !== "draft" ? (
                        <Pressable
                          onPress={() => setProductStatus(product.id, "draft")}
                          disabled={working}
                          style={styles.actionChip}
                        >
                          <Text style={styles.actionChipText}>Draft</Text>
                        </Pressable>
                      ) : null}

                      {(product.status || "draft") !== "sold" ? (
                        <Pressable
                          onPress={() => setProductStatus(product.id, "sold")}
                          disabled={working}
                          style={styles.actionChip}
                        >
                          <Text style={styles.actionChipText}>Sold</Text>
                        </Pressable>
                      ) : null}
                    </View>

                    <View style={styles.visibilityRow}>
                      <Pressable
                        onPress={() => setProductVisibility(product.id, "public")}
                        disabled={working || visibility === "public"}
                        style={[
                          styles.visibilityButton,
                          visibility === "public" && styles.visibilityButtonActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.visibilityButtonText,
                            visibility === "public" && styles.visibilityButtonTextActive,
                          ]}
                        >
                          Public
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => setProductVisibility(product.id, "internal")}
                        disabled={working || visibility === "internal"}
                        style={[
                          styles.visibilityButton,
                          visibility === "internal" && styles.visibilityButtonActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.visibilityButtonText,
                            visibility === "internal" && styles.visibilityButtonTextActive,
                          ]}
                        >
                          Internal
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => setProductVisibility(product.id, "client")}
                        disabled={working || visibility === "client"}
                        style={[
                          styles.visibilityButton,
                          visibility === "client" && styles.visibilityButtonActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.visibilityButtonText,
                            visibility === "client" && styles.visibilityButtonTextActive,
                          ]}
                        >
                          Client
                        </Text>
                      </Pressable>
                    </View>

                    <Pressable
                      onPress={() => deleteProduct(product)}
                      disabled={working}
                      style={styles.deleteButton}
                    >
                      <Text style={styles.deleteButtonText}>Delete</Text>
                    </Pressable>
                  </View>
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
    backgroundColor: "rgba(243,244,246,0.82)",
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 14,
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
    backgroundColor: "rgba(255,255,255,0.76)",
    borderWidth: 1,
    borderColor: "rgba(229,231,235,0.92)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
    fontSize: 13,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 10,
  },
  pageTitle: {
    flex: 1,
    fontSize: 25,
    fontWeight: "900",
    color: "#0f172a",
  },
  heroCard: {
    backgroundColor: "rgba(8,21,52,0.96)",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  heroRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 4,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "900",
  },
  summaryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
    marginBottom: 14,
  },
  summaryChip: {
    backgroundColor: "rgba(255,255,255,0.76)",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(219,227,238,0.95)",
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryValue: {
    fontSize: 18,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 2,
  },
  summaryLabel: {
    fontSize: 11,
    color: "#64748b",
    fontWeight: "700",
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 10,
  },
  smallPrimaryButton: {
    backgroundColor: "#081534",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  smallPrimaryButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 12,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
    textAlign: "center",
  },
  emptyText: {
    color: "#6b7280",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 18,
  },
  inlineError: {
    color: "#991b1b",
    textAlign: "center",
    marginBottom: 18,
  },
  emptyCard: {
    backgroundColor: "rgba(255,255,255,0.76)",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(229,231,235,0.92)",
  },
  emptyCardText: {
    color: "#64748b",
    lineHeight: 20,
    marginBottom: 12,
  },
  primaryButton: {
    alignSelf: "flex-start",
    backgroundColor: "#081534",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 13,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  productCard: {
    backgroundColor: "rgba(255,255,255,0.78)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(229,231,235,0.92)",
    overflow: "hidden",
  },
  imageWrap: {
    width: "100%",
    backgroundColor: "#e5e7eb",
  },
  productImage: {
    width: "100%",
    height: "100%",
  },
  imageFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eef2f7",
    paddingHorizontal: 12,
  },
  imageFallbackText: {
    color: "#64748b",
    fontWeight: "900",
    textAlign: "center",
    fontSize: 13,
  },
  productBody: {
    padding: 10,
  },
  pillsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 8,
  },
  productTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
  },
  productMeta: {
    color: "#475569",
    fontSize: 12,
    marginBottom: 3,
    lineHeight: 17,
  },
  productPrice: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
    marginBottom: 4,
  },
  productDescription: {
    color: "#64748b",
    lineHeight: 17,
    marginBottom: 4,
    fontSize: 12,
  },
  albumTag: {
    marginTop: 2,
    color: "#166534",
    fontWeight: "800",
    fontSize: 11,
  },
  albumTagMuted: {
    marginTop: 2,
    color: "#64748b",
    fontWeight: "700",
    fontSize: 11,
  },
  compactActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  actionChip: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  actionChipText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 11,
  },
  visibilityRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  visibilityButton: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#fff",
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  visibilityButtonActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  visibilityButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 11,
  },
  visibilityButtonTextActive: {
    color: "#fff",
  },
  deleteButton: {
    marginTop: 8,
    backgroundColor: "rgba(254,226,226,0.92)",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  deleteButtonText: {
    color: "#991b1b",
    fontWeight: "800",
    fontSize: 12,
  },
  statusPill: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.92)",
    borderRadius: 18,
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
    lineHeight: 20,
  },
});