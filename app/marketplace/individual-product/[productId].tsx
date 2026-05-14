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
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const PRODUCT_IMAGES_BUCKET = "product-images";
const COMPANY_CLIENT_SESSION_KEY_PREFIX =
  "berries_marketplace_company_client_session_";

type WorkProductRow = {
  id: string;
  company_id?: string | null;
  name?: string | null;
  product_name?: string | null;
  title?: string | null;
  item_name?: string | null;
  description?: string | null;
  category?: string | null;
  price?: number | string | null;
  currency?: string | null;
  stock_quantity?: number | string | null;
  status?: string | null;
  visibility?: string | null;
  created_at?: string | null;
};

type CompanyRow = {
  id: string;
  name: string;
  description?: string | null;
  code?: string | null;
};

type BuyerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  company_id?: string | null;
  image_path?: string | null;
  position?: number | null;
  is_cover?: boolean | null;
  created_at?: string | null;
};

type StoredCompanyClientSession = {
  clientId: string;
  companyId: string;
  buyerUserId: string;
  email: string;
  clientName: string;
  clientType: string;
  loggedInAt: string;
};

type WorkCartRow = {
  id: string;
  company_id: string;
  client_id: string;
  status: "active" | "checked_out" | "abandoned";
  created_at?: string | null;
  updated_at?: string | null;
};

function getSessionKey(userId: string, companyId: string) {
  return `${COMPANY_CLIENT_SESSION_KEY_PREFIX}${userId}_${companyId}`;
}

function getPublicImageUrl(path?: string | null, createdAt?: string | null) {
  if (!path) return "";

  const trimmed = String(path).trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const version = createdAt
      ? encodeURIComponent(createdAt)
      : encodeURIComponent(trimmed);
    return `${trimmed}${trimmed.includes("?") ? "&" : "?"}v=${version}`;
  }

  const cleanPath = trimmed.replace(/^\/+/, "");
  if (!cleanPath) return "";

  const { data } = supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .getPublicUrl(cleanPath);

  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = createdAt
    ? encodeURIComponent(createdAt)
    : encodeURIComponent(cleanPath);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function InfoLine({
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
    <View style={styles.infoLine}>
      <View style={styles.verticalLine} />
      <View style={{ flex: 1 }}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue} numberOfLines={3}>
          {safe}
        </Text>
      </View>
    </View>
  );
}

export default function IndividualProductDetailScreen() {
  const params = useLocalSearchParams<{
    productId?: string | string[];
    companyId?: string | string[];
    access?: string | string[];
    from?: string | string[];
  }>();

  const productId = Array.isArray(params.productId)
    ? params.productId[0]
    : params.productId;

  const companyIdParam = Array.isArray(params.companyId)
    ? params.companyId[0]
    : params.companyId;

  const accessParam = Array.isArray(params.access)
    ? params.access[0]
    : params.access;

  const from = Array.isArray(params.from) ? params.from[0] : params.from;

  const requestedClientAccess = accessParam === "client";
  const isCompanySellerView = from === "company-public-products";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [product, setProduct] = useState<WorkProductRow | null>(null);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [privateClientSession, setPrivateClientSession] =
    useState<StoredCompanyClientSession | null>(null);
  const [productImages, setProductImages] = useState<ProductImageRow[]>([]);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  const effectiveCompanyId = useMemo(() => {
    return product?.company_id || companyIdParam || null;
  }, [product?.company_id, companyIdParam]);

  const isClientAccess = useMemo(() => {
    if (isCompanySellerView) return false;

    return Boolean(
      requestedClientAccess &&
        privateClientSession?.clientId &&
        privateClientSession?.companyId &&
        privateClientSession?.buyerUserId &&
        currentUserId &&
        privateClientSession.buyerUserId === currentUserId &&
        privateClientSession.companyId === effectiveCompanyId
    );
  }, [
    isCompanySellerView,
    requestedClientAccess,
    privateClientSession,
    currentUserId,
    effectiveCompanyId,
  ]);

  const loadBuyerProfile = useCallback(async () => {
    const { data: authData } = await supabase.auth.getUser();
    const user = authData.user || null;

    setCurrentUserId(user?.id || null);

    if (!user) {
      setBuyerProfile(null);
      return;
    }

    const { data: buyerRow } = await supabase
      .from("buyer_profiles")
      .select("id, user_id, display_name")
      .eq("user_id", user.id)
      .maybeSingle();

    setBuyerProfile((buyerRow as BuyerProfileRow) || null);
  }, []);

  const loadProduct = useCallback(async () => {
    if (!productId) {
      throw new Error("Missing product id.");
    }

    let productQuery = supabase
      .from("work_products")
      .select(
        "id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, created_at"
      )
      .eq("id", productId);

    if (isCompanySellerView) {
      productQuery = productQuery.eq("visibility", "public");
    } else if (requestedClientAccess) {
      productQuery = productQuery.in("visibility", ["client", "public"]);
    } else {
      productQuery = productQuery.eq("visibility", "public");
    }

    const { data: productRow, error: productError } =
      await productQuery.maybeSingle();

    if (productError) throw new Error(productError.message);

    if (!productRow) {
      throw new Error(
        requestedClientAccess ? "Client product not found." : "Product not found."
      );
    }

    return productRow as WorkProductRow;
  }, [productId, isCompanySellerView, requestedClientAccess]);

  const loadClientSession = useCallback(
    async (companyIdValue: string | null) => {
      if (!companyIdValue || isCompanySellerView) {
        setPrivateClientSession(null);
        return;
      }

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id || null;

      setCurrentUserId(uid);

      if (!uid) {
        setPrivateClientSession(null);
        return;
      }

      const sessionKey = getSessionKey(uid, companyIdValue);
      const rawSession = await AsyncStorage.getItem(sessionKey);

      if (!rawSession) {
        setPrivateClientSession(null);
        return;
      }

      try {
        const parsed = JSON.parse(rawSession) as StoredCompanyClientSession;

        if (
          parsed?.clientId &&
          parsed?.companyId === companyIdValue &&
          parsed?.buyerUserId === uid
        ) {
          setPrivateClientSession(parsed);
        } else {
          await AsyncStorage.removeItem(sessionKey);
          setPrivateClientSession(null);
        }
      } catch {
        await AsyncStorage.removeItem(sessionKey);
        setPrivateClientSession(null);
      }
    },
    [isCompanySellerView]
  );

  const loadCompany = useCallback(async (companyIdValue: string | null) => {
    if (!companyIdValue) {
      setCompany(null);
      return;
    }

    const { data: companyRow, error: companyError } = await supabase
      .from("companies")
      .select("id, name, description, code")
      .eq("id", companyIdValue)
      .maybeSingle();

    if (companyError) throw new Error(companyError.message);

    setCompany((companyRow as CompanyRow) || null);
  }, []);

  const loadImages = useCallback(async (productIdValue: string) => {
    const { data: imageRows, error: imageError } = await supabase
      .from("work_product_images")
      .select(
        "id, product_id, company_id, image_path, position, is_cover, created_at"
      )
      .eq("product_id", productIdValue)
      .order("is_cover", { ascending: false })
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });

    if (imageError) throw new Error(imageError.message);

    const safeImages = ((imageRows as ProductImageRow[]) ?? []).filter(
      (img) => !!img.image_path
    );

    setProductImages(safeImages);
    setSelectedImageIndex(0);
  }, []);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      if (!productId) {
        setProduct(null);
        setCompany(null);
        setPrivateClientSession(null);
        setProductImages([]);
        setLoading(false);
        setRefreshing(false);
        setErrorText("Missing product id.");
        return;
      }

      if (!isCompanySellerView) {
        await loadBuyerProfile();
      } else {
        setBuyerProfile(null);
      }

      const safeProduct = await loadProduct();
      setProduct(safeProduct);

      const resolvedCompanyId = safeProduct.company_id || companyIdParam || null;

      await loadCompany(resolvedCompanyId);
      await loadClientSession(resolvedCompanyId);
      await loadImages(safeProduct.id);
    } catch (err: any) {
      setErrorText(err?.message || "Unknown error.");
      setProduct(null);
      setCompany(null);
      setPrivateClientSession(null);
      setProductImages([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    productId,
    companyIdParam,
    isCompanySellerView,
    loadBuyerProfile,
    loadProduct,
    loadCompany,
    loadClientSession,
    loadImages,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const productTitle = useMemo(() => {
    if (!product) return "Product";

    return (
      product.product_name ||
      product.name ||
      product.title ||
      product.item_name ||
      "Product"
    );
  }, [product]);

  const priceText = useMemo(() => {
    if (!product) return "—";
    if (product.price === null || product.price === undefined) return "—";
    return `${product.currency || "SZL"} ${Number(product.price || 0).toFixed(2)}`;
  }, [product]);

  const stockText = useMemo(() => {
    if (!product) return "—";
    if (
      product.stock_quantity === null ||
      product.stock_quantity === undefined
    ) {
      return "—";
    }
    return String(Number(product.stock_quantity || 0));
  }, [product]);

  const selectedImageUrl = useMemo(() => {
    if (!productImages.length) return "";
    return getPublicImageUrl(
      productImages[selectedImageIndex]?.image_path,
      productImages[selectedImageIndex]?.created_at
    );
  }, [productImages, selectedImageIndex]);

  const addToPublicCart = async () => {
    if (!product) return;

    const { data: authData, error: authError } = await supabase.auth.getUser();
    const user = authData.user;

    if (authError || !user) {
      Alert.alert("Login required", "Please log in first.");
      return;
    }

    const { data: buyerRow } = await supabase
      .from("buyer_profiles")
      .select("id, user_id, display_name")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!buyerRow) {
      Alert.alert(
        "Buyer profile required",
        "Please create your buyer profile first.",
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
  .eq("work_product_id", product.id)
  .maybeSingle();

    if (existingCartError) {
      Alert.alert("Cart error", existingCartError.message);
      return;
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
        Alert.alert("Update failed", updateError.message);
        return;
      }
    } else {
      const { error: insertError } = await supabase
        .from("public_cart_items")
        .insert({
  user_id: user.id,
  buyer_profile_id: (buyerRow as BuyerProfileRow).id,
  company_id: product.company_id || companyIdParam || null,
  product_id: null,
  work_product_id: product.id,
  quantity: 1,
          price_at_time:
            product.price === null || product.price === undefined
              ? 0
              : Number(product.price || 0),
          currency: product.currency || "SZL",
          source_type: "company_public",
          order_kind: "IND",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

      if (insertError) {
        Alert.alert("Create failed", insertError.message);
        return;
      }
    }

    Alert.alert("Added", "Added to individual cart.", [
      {
        text: "Open Cart",
        onPress: () => router.push("/marketplace/public-cart"),
      },
      { text: "OK" },
    ]);
  };

  const ensurePrivateWorkCart = async (
    companyIdValue: string,
    clientIdValue: string
  ) => {
    const { data: existingCart, error: existingCartError } = await supabase
      .from("work_carts")
      .select("id, company_id, client_id, status, created_at, updated_at")
      .eq("company_id", companyIdValue)
      .eq("client_id", clientIdValue)
      .eq("status", "active")
      .maybeSingle();

    if (existingCartError) throw new Error(existingCartError.message);

    if (existingCart) return existingCart as WorkCartRow;

    const { data: newCart, error: newCartError } = await supabase
      .from("work_carts")
      .insert({
        company_id: companyIdValue,
        client_id: clientIdValue,
        status: "active",
      })
      .select("id, company_id, client_id, status, created_at, updated_at")
      .single();

    if (newCartError || !newCart) {
      throw new Error(newCartError?.message || "Could not create client cart.");
    }

    return newCart as WorkCartRow;
  };

  const addToPrivateClientCart = async () => {
    if (!product) return;

    const resolvedCompanyId = product.company_id || companyIdParam || null;

    if (!resolvedCompanyId) {
      Alert.alert("Error", "Missing company for this product.");
      return;
    }

    const { data: authData } = await supabase.auth.getUser();
    const uid = authData.user?.id || null;

    if (!uid) {
      Alert.alert("Login required", "Please log in to Berries first.");
      return;
    }

    if (
      !privateClientSession?.clientId ||
      privateClientSession.companyId !== resolvedCompanyId ||
      privateClientSession.buyerUserId !== uid
    ) {
      Alert.alert(
        "Private access required",
        "Please enter this company private space again."
      );
      return;
    }

    const workCart = await ensurePrivateWorkCart(
      resolvedCompanyId,
      privateClientSession.clientId
    );

    const { data: existingCartItem, error: existingCartItemError } =
      await supabase
        .from("work_cart_items")
        .select(
          "id, cart_id, company_id, client_id, product_id, quantity, unit_price, total_price"
        )
        .eq("cart_id", workCart.id)
        .eq("product_id", product.id)
        .maybeSingle();

    if (existingCartItemError) {
      Alert.alert("Cart error", existingCartItemError.message);
      return;
    }

    const unitPrice =
      product.price === null || product.price === undefined
        ? 0
        : Number(product.price || 0);

    if (existingCartItem) {
      const nextQuantity = Number(existingCartItem.quantity || 1) + 1;

      const { error: updateError } = await supabase
        .from("work_cart_items")
        .update({
          quantity: nextQuantity,
          unit_price: unitPrice,
          total_price: nextQuantity * unitPrice,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingCartItem.id);

      if (updateError) {
        Alert.alert("Update failed", updateError.message);
        return;
      }
    } else {
      const { error: insertError } = await supabase
        .from("work_cart_items")
        .insert({
          cart_id: workCart.id,
          company_id: resolvedCompanyId,
          client_id: privateClientSession.clientId,
          product_id: product.id,
          quantity: 1,
          unit_price: unitPrice,
          total_price: unitPrice,
          note: null,
          order_kind: "CL",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

      if (insertError) {
        Alert.alert("Create failed", insertError.message);
        return;
      }
    }

    Alert.alert("Added", "Added to client cart.", [
      {
        text: "Open Client Cart",
        onPress: () =>
          router.push({
            pathname: "/marketplace/private-client-cart/[companyId]",
            params: { companyId: resolvedCompanyId },
          }),
      },
      { text: "OK" },
    ]);
  };

  const handleAddToCart = async () => {
    if (!product || isCompanySellerView) return;

    try {
      setActionLoading(true);

      if (isClientAccess) {
        await addToPrivateClientCart();
      } else {
        await addToPublicCart();
      }
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Something went wrong.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleBuyNow = async () => {
    if (isCompanySellerView) return;
    await handleAddToCart();
  };

  const modeTitle = isCompanySellerView ? "Seller" : isClientAccess ? "Client" : "Individual";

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
          {!!errorText && <Text style={styles.errorText}>{errorText}</Text>}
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
        <View style={styles.topHeader}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <Text style={styles.topMode}>{modeTitle}</Text>
        </View>

        <Text style={styles.pageTitle}>Product</Text>

        <View style={styles.shortLine} />

        {selectedImageUrl ? (
          <Image
            source={{ uri: selectedImageUrl }}
            style={styles.mainProductImage}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Text style={styles.imagePlaceholderText}>No image</Text>
          </View>
        )}

        {productImages.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbnailRow}
          >
            {productImages.map((item, index) => {
              const thumbUrl = getPublicImageUrl(item.image_path, item.created_at);
              const active = index === selectedImageIndex;

              return (
                <Pressable
                  key={item.id}
                  onPress={() => setSelectedImageIndex(index)}
                  style={[
                    styles.thumbnailWrap,
                    active && styles.thumbnailWrapActive,
                  ]}
                >
                  {thumbUrl ? (
                    <Image
                      source={{ uri: thumbUrl }}
                      style={styles.thumbnailImage}
                      resizeMode="cover"
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <View style={styles.titleSection}>
          <Text style={styles.productTitle}>{productTitle}</Text>
          <Text style={styles.priceText}>{priceText}</Text>
          <Text style={styles.companyText}>{company?.name || "Company product"}</Text>
        </View>

        {!isCompanySellerView ? (
          <View style={styles.actionsRow}>
            <Pressable
              style={[styles.primaryAction, actionLoading && { opacity: 0.7 }]}
              onPress={handleBuyNow}
              disabled={actionLoading}
            >
              <Text style={styles.primaryActionText}>
                {actionLoading
                  ? "Please wait..."
                  : isClientAccess
                  ? "Buy in Client Cart"
                  : "Buy Now"}
              </Text>
            </Pressable>

            <Pressable
              style={[styles.secondaryAction, actionLoading && { opacity: 0.7 }]}
              onPress={handleAddToCart}
              disabled={actionLoading}
            >
              <Text style={styles.secondaryActionText}>
                {isClientAccess ? "Add to Client Cart" : "Add to Cart"}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Details</Text>
          <InfoLine label="Category" value={product.category || "—"} />
          <InfoLine label="Stock" value={stockText} />
          <InfoLine label="Visibility" value={product.visibility || "—"} />
          <InfoLine label="Status" value={product.status || "active"} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Access</Text>

          {!isCompanySellerView ? (
            <>
              <InfoLine
                label="Buyer"
                value={buyerProfile?.display_name || "Individual buyer"}
              />
              <InfoLine
                label="Private Client"
                value={
                  isClientAccess
                    ? privateClientSession?.clientName || "Client"
                    : "No"
                }
              />
              <Text style={styles.noteText}>
                {isClientAccess
                  ? "This product will be added as a CL client cart item."
                  : "This product will be added as an IND individual cart item."}
              </Text>
            </>
          ) : (
            <Text style={styles.noteText}>Seller view. Buyer actions are hidden.</Text>
          )}
        </View>

        {product.description ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>About</Text>
            <Text style={styles.descriptionText}>{product.description}</Text>
          </View>
        ) : null}

        {!!errorText && <Text style={styles.errorText}>{errorText}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "rgba(234,246,255,0.86)",
  },
  scrollContent: {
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
    fontWeight: "700",
  },
  topHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  backButton: {
    paddingVertical: 8,
    paddingHorizontal: 2,
  },
  backButtonText: {
    color: "#0f172a",
    fontWeight: "900",
    fontSize: 14,
  },
  topMode: {
    color: "#64748b",
    fontWeight: "900",
    fontSize: 13,
  },
  pageTitle: {
    color: "#081534",
    fontSize: 32,
    fontWeight: "900",
    marginBottom: 8,
  },
  shortLine: {
    width: 42,
    height: 3,
    borderRadius: 99,
    backgroundColor: "rgba(8,21,52,0.22)",
    marginBottom: 14,
  },
  mainProductImage: {
    width: "100%",
    height: 330,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.42)",
    marginBottom: 12,
  },
  imagePlaceholder: {
    width: "100%",
    height: 330,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.42)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  imagePlaceholderText: {
    color: "#64748b",
    fontWeight: "900",
  },
  thumbnailRow: {
    gap: 10,
    paddingBottom: 10,
  },
  thumbnailWrap: {
    width: 70,
    height: 70,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.42)",
    borderWidth: 2,
    borderColor: "transparent",
  },
  thumbnailWrapActive: {
    borderColor: "#081534",
  },
  thumbnailImage: {
    width: "100%",
    height: "100%",
  },
  titleSection: {
    marginTop: 6,
    marginBottom: 18,
  },
  productTitle: {
    color: "#0f172a",
    fontSize: 25,
    lineHeight: 31,
    fontWeight: "900",
    marginBottom: 6,
  },
  priceText: {
    color: "#081534",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 4,
  },
  companyText: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 13,
  },
  actionsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 22,
  },
  primaryAction: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: "center",
  },
  primaryActionText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 14,
  },
  secondaryAction: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.46)",
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: "center",
  },
  secondaryActionText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
  },
  section: {
    marginBottom: 22,
  },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 21,
    fontWeight: "900",
    marginBottom: 12,
  },
  infoLine: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    marginBottom: 12,
  },
  verticalLine: {
    width: 3,
    minHeight: 38,
    borderRadius: 99,
    backgroundColor: "rgba(8,21,52,0.22)",
    marginTop: 3,
  },
  infoLabel: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 12,
  },
  infoValue: {
    color: "#0f172a",
    fontWeight: "900",
    fontSize: 15,
    lineHeight: 21,
    marginTop: 2,
  },
  noteText: {
    color: "#475569",
    fontWeight: "700",
    lineHeight: 21,
  },
  descriptionText: {
    color: "#475569",
    lineHeight: 22,
    fontWeight: "700",
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  errorText: {
    color: "#b91c1c",
    fontWeight: "700",
    lineHeight: 21,
    textAlign: "center",
    marginTop: 10,
  },
});