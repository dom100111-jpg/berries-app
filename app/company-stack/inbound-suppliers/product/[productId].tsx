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

function QuantityButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.qtyButton}>
      <Text style={styles.qtyButtonText}>{label}</Text>
    </Pressable>
  );
}

export default function InboundSupplierProductDetailScreen() {
  const params = useLocalSearchParams<{
    productId?: string | string[];
    supplierUserId?: string | string[];
    supplierProfileId?: string | string[];
    supplierName?: string | string[];
  }>();

  const productId = Array.isArray(params.productId) ? params.productId[0] : params.productId;
  const supplierUserIdParam = Array.isArray(params.supplierUserId)
    ? params.supplierUserId[0]
    : params.supplierUserId;
  const supplierProfileIdParam = Array.isArray(params.supplierProfileId)
    ? params.supplierProfileId[0]
    : params.supplierProfileId;
  const supplierNameParam = Array.isArray(params.supplierName)
    ? params.supplierName[0]
    : params.supplierName;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingCart, setSavingCart] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [companyId, setCompanyId] = useState("");
  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [quantity, setQuantity] = useState(1);

  const sellerTitle =
    sellerProfile?.store_name ||
    sellerProfile?.display_name ||
    supplierNameParam ||
    "Supplier";

  const totalPrice = useMemo(() => {
    const unit = Number(product?.price || 0);
    return unit * quantity;
  }, [product?.price, quantity]);

  const loadData = useCallback(async () => {
    if (!productId) {
      setErrorText("Missing product id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const storedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);
      setCompanyId(storedCompanyId || "");

      const { data: productRow, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, album_id, title, description, price, image_path, status, visibility, category, updated_at, created_at"
        )
        .eq("id", productId)
        .maybeSingle();

      if (productError) throw new Error(productError.message);

      const safeProduct = (productRow as ProductRow | null) || null;

      if (!safeProduct) {
        setProduct(null);
        setSellerProfile(null);
        setImageUrl("");
        setErrorText("Product not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (normalizeVisibility(safeProduct.visibility) !== "client") {
        setProduct(null);
        setSellerProfile(null);
        setImageUrl("");
        setErrorText("This product is not available in supplier catalog.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setProduct(safeProduct);

     let foundProfile: SellerProfileRow | null = null;

const cleanSupplierProfileId = String(supplierProfileIdParam || "").trim();
const cleanSupplierUserId = String(supplierUserIdParam || "").trim();

if (
  cleanSupplierProfileId &&
  cleanSupplierProfileId !== "undefined" &&
  cleanSupplierProfileId !== "null"
) {
  const { data, error } = await supabase
    .from("seller_profiles")
    .select("id, user_id, display_name, store_name, phone, city, country, description")
    .eq("id", cleanSupplierProfileId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  foundProfile = (data as SellerProfileRow | null) || null;
}

if (
  !foundProfile &&
  cleanSupplierUserId &&
  cleanSupplierUserId !== "undefined" &&
  cleanSupplierUserId !== "null"
) {
  const { data, error } = await supabase
    .from("seller_profiles")
    .select("id, user_id, display_name, store_name, phone, city, country, description")
    .or(`user_id.eq.${cleanSupplierUserId},id.eq.${cleanSupplierUserId}`)
    .maybeSingle();

  if (error) throw new Error(error.message);
  foundProfile = (data as SellerProfileRow | null) || null;
}

if (!foundProfile && safeProduct.seller_id) {
  const { data, error } = await supabase
    .from("seller_profiles")
    .select("id, user_id, display_name, store_name, phone, city, country, description")
    .or(`id.eq.${safeProduct.seller_id},user_id.eq.${safeProduct.seller_id}`)
    .maybeSingle();

  if (error) throw new Error(error.message);
  foundProfile = (data as SellerProfileRow | null) || null;
}

if (!foundProfile) {
  setProduct(null);
  setSellerProfile(null);
  setImageUrl("");
  setErrorText("Supplier profile not found.");
  setLoading(false);
  setRefreshing(false);
  return;
}

setSellerProfile(foundProfile);

      const { data: imageRows, error: imageError } = await supabase
        .from("marketplace_product_images")
        .select("id, product_id, image_path, is_cover, position, created_at")
        .eq("product_id", safeProduct.id)
        .order("is_cover", { ascending: false })
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });

      if (imageError) throw new Error(imageError.message);

      const firstImage = ((imageRows as ProductImageRow[]) || []).find((row) => !!row.image_path);

      if (firstImage?.image_path) {
        setImageUrl(resolveImageUrl(firstImage.image_path, firstImage.created_at || null));
      } else if (safeProduct.image_path) {
        setImageUrl(
          resolveImageUrl(
            safeProduct.image_path,
            safeProduct.updated_at || safeProduct.created_at || null
          )
        );
      } else {
        setImageUrl("");
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load product.");
      setProduct(null);
      setSellerProfile(null);
      setImageUrl("");
      setLoading(false);
      setRefreshing(false);
    }
  }, [productId, supplierUserIdParam, supplierProfileIdParam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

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

  const addToCart = useCallback(async () => {
    if (!product) {
      Alert.alert("Missing product", "This product is not loaded yet.");
      return;
    }

    if (!companyId) {
      Alert.alert("No active company", "Please open this from a company workspace.");
      return;
    }

    const supplierUserId = supplierUserIdParam || sellerProfile?.user_id || "";
    const supplierProfileId = supplierProfileIdParam || sellerProfile?.id || product.seller_id || "";

    if (!supplierUserId) {
      Alert.alert("Missing supplier", "Supplier user id is missing.");
      return;
    }

    try {
      setSavingCart(true);

      const cart = await ensureActiveCart(companyId, supplierUserId, supplierProfileId || null);

      const { data: existingItem, error: existingItemError } = await supabase
        .from("inbound_order_cart_items")
        .select("id, quantity")
        .eq("cart_id", cart.id)
        .eq("product_id", product.id)
        .maybeSingle();

      if (existingItemError) throw new Error(existingItemError.message);

      const unitPrice = Number(product.price || 0);

      if (existingItem) {
        const nextQuantity = Number(existingItem.quantity || 0) + quantity;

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
            quantity,
            unit_price: unitPrice,
          });

        if (insertItemError) throw new Error(insertItemError.message);
      }

      setSavingCart(false);

      Alert.alert("Added to cart", `${product.title || "Product"} added to cart.`, [
        { text: "Continue Shopping" },
        {
          text: "Open Cart",
          onPress: () => {
            router.push({
              pathname: "/company-stack/inbound-orders/cart/[cartId]",
              params: {
                cartId: cart.id,
                supplierUserId,
                supplierProfileId: supplierProfileId || "",
                supplierName: sellerTitle,
              },
            });
          },
        },
      ]);
    } catch (err: any) {
      setSavingCart(false);
      Alert.alert("Cart error", err?.message || "Could not add to cart.");
    }
  }, [
    companyId,
    ensureActiveCart,
    product,
    quantity,
    sellerProfile?.id,
    sellerProfile?.user_id,
    sellerTitle,
    supplierProfileIdParam,
    supplierUserIdParam,
  ]);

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
            <Text style={styles.errorText}>{errorText || "Product not found."}</Text>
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
          <Text style={styles.heroMini}>PRODUCT DETAIL</Text>
          <Text style={styles.heroTitle}>{product.title || "Untitled Product"}</Text>
          <Text style={styles.heroSub}>Supplier: {sellerTitle}</Text>
        </View>

        <View style={styles.sectionCard}>
          {imageUrl ? (
            <Image source={{ uri: imageUrl }} style={styles.productImage} resizeMode="cover" />
          ) : (
            <View style={styles.imageFallback}>
              <Text style={styles.imageFallbackText}>{product.title || "Product"}</Text>
            </View>
          )}
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Product Information</Text>
          <Text style={styles.infoLine}>Title: {product.title || "—"}</Text>
          <Text style={styles.infoLine}>Category: {product.category || "—"}</Text>
          <Text style={styles.infoLine}>
            Visibility: {normalizeVisibility(product.visibility) || "—"}
          </Text>
          <Text style={styles.infoLine}>Price: {getMoney(product.price)}</Text>
          <Text style={styles.infoLine}>
            Description: {product.description?.trim() ? product.description : "No description"}
          </Text>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Supplier Details</Text>
          <Text style={styles.infoLine}>Store: {sellerTitle}</Text>
          <Text style={styles.infoLine}>Phone: {sellerProfile?.phone || "—"}</Text>
          <Text style={styles.infoLine}>
            Location: {sellerProfile?.city || "—"}
            {sellerProfile?.city && sellerProfile?.country ? ", " : ""}
            {sellerProfile?.country || ""}
          </Text>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Order Quantity</Text>

          <View style={styles.qtyRow}>
            <QuantityButton
              label="-"
              onPress={() => setQuantity((prev) => Math.max(1, prev - 1))}
            />

            <View style={styles.qtyValueBox}>
              <Text style={styles.qtyValue}>{quantity}</Text>
            </View>

            <QuantityButton label="+" onPress={() => setQuantity((prev) => prev + 1)} />
          </View>

          <Text style={styles.totalText}>Total: {getMoney(totalPrice)}</Text>

          <Pressable
            onPress={addToCart}
            disabled={savingCart}
            style={[styles.primaryButton, savingCart && { opacity: 0.7 }]}
          >
            {savingCart ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>Add to Cart</Text>
            )}
          </Pressable>
        </View>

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

  sectionCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 14,
    marginBottom: 12,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 10,
  },

  productImage: {
    width: "100%",
    height: 280,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
  },
  imageFallback: {
    width: "100%",
    height: 280,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  imageFallbackText: {
    color: "#475569",
    fontWeight: "900",
    fontSize: 20,
    textAlign: "center",
  },

  infoLine: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 6,
    fontWeight: "600",
  },

  qtyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    marginBottom: 16,
  },
  qtyButton: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyButtonText: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    marginTop: -2,
  },
  qtyValueBox: {
    minWidth: 74,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  qtyValue: {
    color: "#111827",
    fontSize: 22,
    fontWeight: "900",
  },
  totalText: {
    color: "#081534",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 14,
    textAlign: "center",
  },

  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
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