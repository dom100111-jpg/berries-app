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
import { supabase } from "../../../src/lib/supabase";

const PRODUCT_BUCKET = "marketplace-products";

type ProductRow = {
  id: string;
  seller_id: string;
  album_id?: string | null;
  title?: string | null;
  description?: string | null;
  price?: number | null;
  image_path?: string | null;
  status?: string | null;
  category?: string | null;
  condition_label?: string | null;
  stock_quantity?: number | null;
  country?: string | null;
  city?: string | null;
  phone?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type SellerProfileRow = {
  id: string;
  user_id?: string | null;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  description?: string | null;
};

type BuyerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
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

  const raw = String(path).trim();
  if (!raw) return "";

  if (raw.startsWith("http://") || raw.startsWith("https://")) {
    const version = updatedAt
      ? encodeURIComponent(updatedAt)
      : encodeURIComponent(raw);

    return `${raw}${raw.includes("?") ? "&" : "?"}v=${version}`;
  }

  const cleanPath = raw.replace(/^\/+/, "");
  if (!cleanPath) return "";

  const { data } = supabase.storage.from(PRODUCT_BUCKET).getPublicUrl(cleanPath);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(cleanPath);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function formatPrice(value?: number | null) {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return "0.00";
  return num.toFixed(2);
}

async function ensureBuyerProfile(userId: string) {
  const { data: buyerRow, error: buyerError } = await supabase
    .from("buyer_profiles")
    .select("id, user_id, display_name, phone, country, city")
    .eq("user_id", userId)
    .maybeSingle();

  if (buyerError) {
    throw new Error(buyerError.message);
  }

  return (buyerRow as BuyerProfileRow | null) || null;
}

export default function IndividualPublicProductDetailScreen() {
  const params = useLocalSearchParams<{ productId?: string | string[] }>();
  const productId = Array.isArray(params.productId) ? params.productId[0] : params.productId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [product, setProduct] = useState<ProductRow | null>(null);
  const [seller, setSeller] = useState<SellerProfileRow | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [activeImage, setActiveImage] = useState(0);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      if (!productId || typeof productId !== "string") {
        setErrorText("Missing product id.");
        setProduct(null);
        setSeller(null);
        setImages([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: productRow, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, album_id, title, description, price, image_path, status, category, condition_label, stock_quantity, country, city, phone, created_at, updated_at"
        )
        .eq("id", productId)
        .eq("status", "active")
        .maybeSingle();

      if (productError) {
        throw new Error(productError.message);
      }

      if (!productRow) {
        throw new Error("Product not found.");
      }

      const safeProduct = productRow as ProductRow;
      setProduct(safeProduct);

      const [{ data: sellerRow, error: sellerError }, { data: imageRows, error: imageError }] =
        await Promise.all([
          supabase
            .from("seller_profiles")
            .select("id, user_id, display_name, store_name, phone, country, city, description")
            .eq("id", safeProduct.seller_id)
            .maybeSingle(),

          supabase
            .from("marketplace_product_images")
            .select("id, product_id, image_path, is_cover, position, created_at")
            .eq("product_id", safeProduct.id)
            .order("is_cover", { ascending: false })
            .order("position", { ascending: true })
            .order("created_at", { ascending: true }),
        ]);

      if (sellerError) {
        throw new Error(sellerError.message);
      }

      setSeller((sellerRow as SellerProfileRow | null) || null);

      if (imageError) {
        throw new Error(imageError.message);
      }

      const safeRows = (imageRows as ProductImageRow[]) ?? [];
      const urls = safeRows
        .map((row) =>
          resolveImageUrl(
            row.image_path,
            safeProduct.updated_at || safeProduct.created_at || row.created_at || null
          )
        )
        .filter(Boolean);

      if (urls.length > 0) {
        setImages(urls);
        setActiveImage(0);
      } else {
        const fallback = resolveImageUrl(
          safeProduct.image_path,
          safeProduct.updated_at || safeProduct.created_at || null
        );
        setImages(fallback ? [fallback] : []);
        setActiveImage(0);
      }
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load product.");
      setProduct(null);
      setSeller(null);
      setImages([]);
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

  const sellerName = useMemo(() => {
    return seller?.store_name || seller?.display_name || "Seller";
  }, [seller]);

  const mainImage = images[activeImage] || "";

  const addOrUpdateCart = useCallback(
    async (goToCheckout: boolean) => {
      if (!product) return;

      try {
        setActionLoading(true);

        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw new Error(authError.message);

        const user = authData.user;
        if (!user) {
          Alert.alert("Login required", "Please log in first.");
          return;
        }

        const buyerProfile = await ensureBuyerProfile(user.id);

        if (!buyerProfile) {
          Alert.alert(
            "Buyer profile needed",
            "Create your buyer profile first before buying products.",
            [
              {
                text: "Open Buyer Profile",
                onPress: () => router.push("/auth/buyer-profile"),
              },
              { text: "Cancel", style: "cancel" },
            ]
          );
          return;
        }

        const { data: existingCartRow, error: existingCartError } = await supabase
          .from("public_cart_items")
          .select("id, quantity")
          .eq("user_id", user.id)
          .eq("product_id", product.id)
          .maybeSingle();

        if (existingCartError) {
          throw new Error(existingCartError.message);
        }

        if (existingCartRow) {
          const nextQuantity = Number(existingCartRow.quantity || 1) + 1;

          const { error: updateError } = await supabase
            .from("public_cart_items")
            .update({
              quantity: nextQuantity,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existingCartRow.id);

          if (updateError) {
            throw new Error(updateError.message);
          }
        } else {
          const insertPayload: Record<string, any> = {
            user_id: user.id,
            buyer_profile_id: buyerProfile.id,
            company_id: null,
            product_id: product.id,
            quantity: 1,
            price_at_time: Number(product.price || 0),
            currency: "SZL",
            source_type: "individual_public",
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };

          const { error: insertError } = await supabase
            .from("public_cart_items")
            .insert(insertPayload);

          if (insertError) {
            throw new Error(insertError.message);
          }
        }

        if (goToCheckout) {
          router.push("/marketplace/individual-checkout");
          return;
        }

        Alert.alert("Added to Cart", "This product was added to your cart.", [
          {
            text: "Open Cart",
            onPress: () => router.push("/marketplace/individual-cart"),
          },
          { text: "Stay Here", style: "cancel" },
        ]);
      } catch (err: any) {
        Alert.alert("Error", err?.message || "Could not add product to cart.");
      } finally {
        setActionLoading(false);
      }
    },
    [product]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading product...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!product) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Product not found</Text>
          <Text style={styles.emptyText}>{errorText || "Product not found."}</Text>

          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/marketplace/individual-market");
            }}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Back to Market</Text>
          </Pressable>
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
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/marketplace/individual-market");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.imageCard}>
          {mainImage ? (
            <Image source={{ uri: mainImage }} style={styles.mainImage} resizeMode="cover" />
          ) : (
            <View style={styles.imageFallback}>
              <Text style={styles.imageFallbackText}>{product.title || "Product"}</Text>
            </View>
          )}
        </View>

        {images.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbRow}
          >
            {images.map((uri, index) => (
              <Pressable
                key={`${uri}-${index}`}
                onPress={() => setActiveImage(index)}
                style={[styles.thumbWrap, activeImage === index && styles.thumbWrapActive]}
              >
                <Image source={{ uri }} style={styles.thumbImage} resizeMode="cover" />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        <View style={styles.infoCard}>
          <View style={styles.topRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{product.title || "Untitled Product"}</Text>
              <Text style={styles.sellerName}>{sellerName}</Text>
            </View>

            <View style={styles.tag}>
              <Text style={styles.tagText}>Individual</Text>
            </View>
          </View>

          <Text style={styles.price}>SZL {formatPrice(product.price)}</Text>

          {!!product.description ? <Text style={styles.description}>{product.description}</Text> : null}

          <View style={styles.metaCard}>
            {!!product.category ? (
              <Text style={styles.metaLine}>Category: {product.category}</Text>
            ) : null}

            <Text style={styles.metaLine}>Condition: {product.condition_label || "—"}</Text>
            <Text style={styles.metaLine}>Stock: {product.stock_quantity ?? 0}</Text>
            <Text style={styles.metaLine}>
              Location: {product.city || "—"}
              {product.city && product.country ? ", " : ""}
              {product.country || ""}
            </Text>
          </View>
        </View>

        <View style={styles.actionsCard}>
          <Pressable
            style={[styles.primaryAction, actionLoading && { opacity: 0.7 }]}
            onPress={() => addOrUpdateCart(false)}
            disabled={actionLoading}
          >
            <Text style={styles.primaryActionText}>
              {actionLoading ? "Please wait..." : "Add to Cart"}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.secondaryAction, actionLoading && { opacity: 0.7 }]}
            onPress={() => addOrUpdateCart(true)}
            disabled={actionLoading}
          >
            <Text style={styles.secondaryActionText}>Order Now</Text>
          </Pressable>
        </View>

        <View style={styles.sellerCard}>
          <Text style={styles.sectionTitle}>Seller</Text>
          <Text style={styles.metaLine}>Store: {sellerName}</Text>

          {!!seller?.phone ? <Text style={styles.metaLine}>Phone: {seller.phone}</Text> : null}
          {!!seller?.description ? (
            <Text style={styles.metaLine}>About: {seller.description}</Text>
          ) : null}
        </View>

        {!!errorText && errorText !== "Product not found." ? (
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
    backgroundColor: "#f3f4f6",
  },
  container: {
    padding: 16,
    paddingBottom: 28,
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
  },
  emptyTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  emptyText: {
    color: "#7f1d1d",
    marginBottom: 18,
    textAlign: "center",
  },
  backButton: {
    alignSelf: "flex-start",
    marginBottom: 14,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  imageCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 12,
  },
  mainImage: {
    width: "100%",
    height: 320,
    backgroundColor: "#e5e7eb",
  },
  imageFallback: {
    height: 320,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eef2f7",
    paddingHorizontal: 16,
  },
  imageFallbackText: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 20,
    textAlign: "center",
  },
  thumbRow: {
    paddingBottom: 10,
  },
  thumbWrap: {
    width: 76,
    height: 76,
    borderRadius: 14,
    overflow: "hidden",
    marginRight: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    backgroundColor: "#fff",
  },
  thumbWrapActive: {
    borderColor: "#081534",
    borderWidth: 2,
  },
  thumbImage: {
    width: "100%",
    height: "100%",
  },
  infoCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 16,
    marginBottom: 12,
  },
  topRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    marginBottom: 10,
  },
  title: {
    fontSize: 28,
    fontWeight: "900",
    color: "#111827",
  },
  sellerName: {
    marginTop: 4,
    color: "#64748b",
    fontWeight: "700",
    fontSize: 16,
  },
  tag: {
    backgroundColor: "rgba(236,252,203,0.95)",
    borderWidth: 1,
    borderColor: "#bef264",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  tagText: {
    color: "#4d7c0f",
    fontWeight: "800",
  },
  price: {
    fontSize: 24,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 10,
  },
  description: {
    color: "#475569",
    lineHeight: 22,
    marginBottom: 14,
  },
  metaCard: {
    backgroundColor: "#f8fafc",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  metaLine: {
    color: "#475569",
    marginBottom: 6,
    lineHeight: 20,
  },
  actionsCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 16,
    marginBottom: 12,
    gap: 10,
  },
  primaryAction: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryActionText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
  secondaryAction: {
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  secondaryActionText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 15,
  },
  sellerCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 10,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
  },
  errorBox: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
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
  },
});