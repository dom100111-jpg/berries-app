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
import { supabase } from "../../../../src/lib/supabase";

const MARKETPLACE_BUCKET = "marketplace-products";

type MarketplaceProductRow = {
  id: string;
  seller_id: string;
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
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  description?: string | null;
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
  tone?: "default" | "active" | "sold" | "draft";
}) {
  const toneStyle =
    tone === "active"
      ? { bg: "#dcfce7", border: "#86efac", text: "#166534" }
      : tone === "sold"
      ? { bg: "#fee2e2", border: "#fca5a5", text: "#991b1b" }
      : tone === "draft"
      ? { bg: "#fef3c7", border: "#fcd34d", text: "#92400e" }
      : { bg: "#eef2ff", border: "#c7d2fe", text: "#3730a3" };

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: toneStyle.bg,
          borderColor: toneStyle.border,
        },
      ]}
    >
      <Text style={[styles.pillText, { color: toneStyle.text }]}>{label}</Text>
    </View>
  );
}

function Row({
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
    <Text style={styles.rowText}>
      <Text style={styles.rowLabel}>{label}: </Text>
      {safe}
    </Text>
  );
}

export default function IndividualSellerProductDetailScreen() {
  const params = useLocalSearchParams<{ productId?: string | string[] }>();

  const productId = Array.isArray(params.productId)
    ? params.productId[0]
    : params.productId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [product, setProduct] = useState<MarketplaceProductRow | null>(null);
  const [seller, setSeller] = useState<SellerProfileRow | null>(null);

  const loadData = useCallback(async () => {
    if (!productId) {
      setErrorText("Missing product id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: productRow, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, title, description, price, image_path, status, category, condition_label, stock_quantity, country, city, phone, created_at, updated_at"
        )
        .eq("id", productId)
        .maybeSingle();

      if (productError) {
        throw new Error(productError.message);
      }

      if (!productRow) {
        throw new Error("Product not found.");
      }

      const safeProduct = productRow as MarketplaceProductRow;
      setProduct(safeProduct);

      const { data: sellerRow, error: sellerError } = await supabase
        .from("seller_profiles")
        .select(
          "id, user_id, display_name, store_name, phone, country, city, description"
        )
        .eq("id", safeProduct.seller_id)
        .maybeSingle();

      if (sellerError) {
        throw new Error(sellerError.message);
      }

      setSeller((sellerRow as SellerProfileRow) || null);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load product.");
      setProduct(null);
      setSeller(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [productId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const imageUrl = useMemo(() => {
    return getPublicImageUrl(product?.image_path, product?.updated_at);
  }, [product?.image_path, product?.updated_at]);

  const productTitle = useMemo(() => {
    return product?.title?.trim() || "Untitled Product";
  }, [product?.title]);

  const sellerName = useMemo(() => {
    return (
      seller?.store_name ||
      seller?.display_name ||
      "Seller Store"
    );
  }, [seller?.store_name, seller?.display_name]);

  const priceText = useMemo(() => {
    const num = Number(product?.price || 0);
    if (!Number.isFinite(num)) return "0.00";
    return num.toFixed(2);
  }, [product?.price]);

  const stockText = useMemo(() => {
    return String(Number(product?.stock_quantity || 0));
  }, [product?.stock_quantity]);

  const statusTone = useMemo(() => {
    const safe = String(product?.status || "draft").toLowerCase();
    if (safe === "active") return "active";
    if (safe === "sold") return "sold";
    return "draft";
  }, [product?.status]);

  const changeStatus = async (nextStatus: "active" | "draft" | "sold") => {
    if (!product) return;

    try {
      setActionLoading(true);

      const { error } = await supabase
        .from("marketplace_products")
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", product.id);

      if (error) {
        throw new Error(error.message);
      }

      await loadData();
      Alert.alert("Updated", `Product moved to ${nextStatus}.`);
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update product.");
    } finally {
      setActionLoading(false);
    }
  };

  const deleteProduct = async () => {
    if (!product) return;

    Alert.alert(
      "Delete Product",
      `Are you sure you want to delete "${productTitle}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              setActionLoading(true);

              const { error } = await supabase
                .from("marketplace_products")
                .delete()
                .eq("id", product.id);

              if (error) {
                throw new Error(error.message);
              }

              Alert.alert("Deleted", "Product removed successfully.");
              router.replace("/marketplace/individual-seller/myproducts");
            } catch (err: any) {
              Alert.alert("Error", err?.message || "Could not delete product.");
            } finally {
              setActionLoading(false);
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
          <Text style={styles.loadingText}>Loading product...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!product) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Product not found</Text>
          {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          <Pressable
            onPress={() => router.back()}
            style={styles.primaryButton}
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
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <Text style={styles.pageTitle}>My Product</Text>
        <Text style={styles.pageSubtitle}>
          Seller view for your marketplace listing.
        </Text>

        <View style={styles.heroBox}>
          <Text style={styles.heroMiniTitle}>INDIVIDUAL SELLER PRODUCT</Text>
          <Text style={styles.heroTitle}>{productTitle}</Text>
          <Text style={styles.heroText}>
            {sellerName}
          </Text>

          <View style={styles.heroBadgeRow}>
            <Pill label={String(product.status || "draft")} tone={statusTone as any} />
            {!!product.category ? <Pill label={String(product.category)} /> : null}
          </View>
        </View>

        <Card title="Product Image">
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.mainImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.imagePlaceholder}>
              <Text style={styles.imagePlaceholderText}>No product image</Text>
            </View>
          )}
        </Card>

        <Card
          title="Actions"
          right={
            <Pressable
              onPress={loadData}
              disabled={actionLoading}
              style={styles.smallAction}
            >
              <Text style={styles.smallActionText}>Refresh</Text>
            </Pressable>
          }
        >
          <View style={styles.actionColumn}>
            <Pressable
              style={[styles.primaryButton, actionLoading && { opacity: 0.7 }]}
              disabled={actionLoading}
              onPress={() =>
                router.push({
                  pathname: "/marketplace/individual-seller/create-product",
                  params: { productId: product.id, mode: "edit" },
                })
              }
            >
              <Text style={styles.primaryButtonText}>Edit Product</Text>
            </Pressable>

            <View style={styles.statusButtonRow}>
              {String(product.status || "draft") !== "active" ? (
                <Pressable
                  style={styles.secondaryButton}
                  disabled={actionLoading}
                  onPress={() => changeStatus("active")}
                >
                  <Text style={styles.secondaryButtonText}>Mark Active</Text>
                </Pressable>
              ) : null}

              {String(product.status || "draft") !== "draft" ? (
                <Pressable
                  style={styles.secondaryButton}
                  disabled={actionLoading}
                  onPress={() => changeStatus("draft")}
                >
                  <Text style={styles.secondaryButtonText}>Move to Draft</Text>
                </Pressable>
              ) : null}

              {String(product.status || "draft") !== "sold" ? (
                <Pressable
                  style={styles.secondaryButton}
                  disabled={actionLoading}
                  onPress={() => changeStatus("sold")}
                >
                  <Text style={styles.secondaryButtonText}>Mark Sold</Text>
                </Pressable>
              ) : null}
            </View>

            <Pressable
              style={styles.deleteButton}
              disabled={actionLoading}
              onPress={deleteProduct}
            >
              <Text style={styles.deleteButtonText}>Delete Product</Text>
            </Pressable>
          </View>
        </Card>

        <Card title="Product Information">
          <Row label="Title" value={product.title || "—"} />
          <Row label="Price" value={`SZL ${priceText}`} />
          <Row label="Category" value={product.category || "—"} />
          <Row label="Condition" value={product.condition_label || "—"} />
          <Row label="Stock" value={stockText} />
          <Row label="Status" value={product.status || "draft"} />
          <Row
            label="Created"
            value={
              product.created_at
                ? new Date(product.created_at).toLocaleString()
                : "—"
            }
          />
          <Row
            label="Updated"
            value={
              product.updated_at
                ? new Date(product.updated_at).toLocaleString()
                : "—"
            }
          />

          <Text style={styles.descriptionText}>
            {product.description || "No description yet."}
          </Text>
        </Card>

        <Card title="Seller Trust Information">
          <Row label="Seller" value={sellerName} />
          <Row label="Phone" value={seller?.phone || product.phone || "—"} />
          <Row label="City" value={seller?.city || product.city || "—"} />
          <Row label="Country" value={seller?.country || product.country || "—"} />

          <Text style={styles.descriptionText}>
            {seller?.description || "No seller description yet."}
          </Text>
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
  pageTitle: {
    fontSize: 32,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 6,
  },
  pageSubtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: "#6b7280",
    marginBottom: 18,
  },
  heroBox: {
    backgroundColor: "#081534",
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
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    flex: 1,
  },
  pill: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
  pillText: {
    fontWeight: "900",
    fontSize: 12,
    textTransform: "capitalize",
  },
  mainImage: {
    width: "100%",
    height: 280,
    borderRadius: 20,
    backgroundColor: "#e5e7eb",
  },
  imagePlaceholder: {
    width: "100%",
    height: 280,
    borderRadius: 20,
    backgroundColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  imagePlaceholderText: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 16,
  },
  actionColumn: {
    gap: 10,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
  secondaryButton: {
    backgroundColor: "rgba(255,255,255,0.7)",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  secondaryButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 14,
  },
  deleteButton: {
    backgroundColor: "rgba(254,226,226,0.82)",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#fecaca",
  },
  deleteButtonText: {
    color: "#991b1b",
    fontWeight: "900",
    fontSize: 14,
  },
  smallAction: {
    backgroundColor: "rgba(255,255,255,0.7)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  smallActionText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 13,
  },
  statusButtonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  rowText: {
    color: "#475569",
    marginBottom: 8,
    lineHeight: 22,
  },
  rowLabel: {
    color: "#111827",
    fontWeight: "800",
  },
  descriptionText: {
    color: "#475569",
    lineHeight: 22,
    marginTop: 10,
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