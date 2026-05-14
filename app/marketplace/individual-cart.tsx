// app/marketplace/individual-cart.tsx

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
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const PRODUCT_BUCKET = "marketplace-products";

type CartItemRow = {
  id: string;
  user_id: string;
  buyer_profile_id?: string | null;
  company_id?: string | null;
  product_id: string;
  quantity?: number | string | null;
  price_at_time?: number | string | null;
  currency?: string | null;
  source_type?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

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

function getPublicImageUrl(path?: string | null, updatedAt?: string | null) {
  if (!path) return "";

  const trimmed = String(path).trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const version = updatedAt ? encodeURIComponent(updatedAt) : encodeURIComponent(trimmed);
    return `${trimmed}${trimmed.includes("?") ? "&" : "?"}v=${version}`;
  }

  const cleanPath = trimmed.replace(/^\/+/, "");
  if (!cleanPath) return "";

  const { data } = supabase.storage.from(PRODUCT_BUCKET).getPublicUrl(cleanPath);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt ? encodeURIComponent(updatedAt) : encodeURIComponent(cleanPath);
  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function formatMoney(value?: number | string | null, currency?: string | null) {
  const numeric = Number(value || 0);
  return `${currency || "SZL"} ${Number.isFinite(numeric) ? numeric.toFixed(2) : "0.00"}`;
}

function getSafeQty(value?: number | string | null) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric) || numeric < 1) return 1;
  return Math.floor(numeric);
}

export default function IndividualCartScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");

  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [cartItems, setCartItems] = useState<CartItemRow[]>([]);
  const [productMap, setProductMap] = useState<Record<string, ProductRow>>({});
  const [sellerMap, setSellerMap] = useState<Record<string, SellerProfileRow>>({});

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(authError.message);
        setBuyerProfile(null);
        setCartItems([]);
        setProductMap({});
        setSellerMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const user = authData.user;
      if (!user) {
        setErrorText("No logged in user found.");
        setBuyerProfile(null);
        setCartItems([]);
        setProductMap({});
        setSellerMap({});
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
        setCartItems([]);
        setProductMap({});
        setSellerMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!buyerRow) {
        setErrorText("Buyer profile not found. Please create your buyer profile first.");
        setBuyerProfile(null);
        setCartItems([]);
        setProductMap({});
        setSellerMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeBuyer = buyerRow as BuyerProfileRow;
      setBuyerProfile(safeBuyer);

      const { data: cartRows, error: cartError } = await supabase
        .from("public_cart_items")
        .select(
          "id, user_id, buyer_profile_id, company_id, product_id, quantity, price_at_time, currency, source_type, created_at, updated_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (cartError) {
        setErrorText(cartError.message);
        setCartItems([]);
        setProductMap({});
        setSellerMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeCart = (cartRows as CartItemRow[]) ?? [];
      setCartItems(safeCart);

      const productIds = [
        ...new Set(safeCart.map((item) => item.product_id).filter(Boolean)),
      ] as string[];

      if (productIds.length === 0) {
        setProductMap({});
        setSellerMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: productRows, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, album_id, title, description, price, image_path, status, category, condition_label, stock_quantity, country, city, phone, created_at, updated_at"
        )
        .in("id", productIds);

      if (productError) {
        setErrorText(productError.message);
        setProductMap({});
        setSellerMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const nextProductMap: Record<string, ProductRow> = {};
      const sellerIds: string[] = [];

      for (const row of (productRows as ProductRow[]) ?? []) {
        nextProductMap[row.id] = row;
        if (row.seller_id) sellerIds.push(row.seller_id);
      }

      setProductMap(nextProductMap);

      const uniqueSellerIds = [...new Set(sellerIds)];

      if (uniqueSellerIds.length > 0) {
        const { data: sellerRows, error: sellerError } = await supabase
          .from("seller_profiles")
          .select("id, display_name, store_name, phone, country, city, description")
          .in("id", uniqueSellerIds);

        if (sellerError) {
          setErrorText(sellerError.message);
          setSellerMap({});
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const nextSellerMap: Record<string, SellerProfileRow> = {};
        for (const row of (sellerRows as SellerProfileRow[]) ?? []) {
          nextSellerMap[row.id] = row;
        }
        setSellerMap(nextSellerMap);
      } else {
        setSellerMap({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load cart.");
      setBuyerProfile(null);
      setCartItems([]);
      setProductMap({});
      setSellerMap({});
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

  const updateQuantity = async (item: CartItemRow, nextQty: number) => {
    try {
      setWorkingId(item.id);

      if (nextQty <= 0) {
        const { error } = await supabase.from("public_cart_items").delete().eq("id", item.id);

        if (error) {
          Alert.alert("Remove failed", error.message);
          return;
        }

        await loadData();
        return;
      }

      const { error } = await supabase
        .from("public_cart_items")
        .update({
          quantity: nextQty,
          updated_at: new Date().toISOString(),
        })
        .eq("id", item.id);

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      await loadData();
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update quantity.");
    } finally {
      setWorkingId(null);
    }
  };

  const removeItem = async (item: CartItemRow) => {
    Alert.alert("Remove item", "Remove this item from cart?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            setWorkingId(item.id);

            const { error } = await supabase.from("public_cart_items").delete().eq("id", item.id);

            if (error) {
              Alert.alert("Remove failed", error.message);
              return;
            }

            await loadData();
          } catch (err: any) {
            Alert.alert("Error", err?.message || "Could not remove item.");
          } finally {
            setWorkingId(null);
          }
        },
      },
    ]);
  };

  const clearCart = async () => {
    if (cartItems.length === 0 || !buyerProfile?.user_id) return;

    Alert.alert("Clear cart", "Remove all items from your cart?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: async () => {
          try {
            setWorkingId("all");

            const { error } = await supabase
              .from("public_cart_items")
              .delete()
              .eq("user_id", buyerProfile.user_id);

            if (error) {
              Alert.alert("Clear failed", error.message);
              return;
            }

            await loadData();
          } catch (err: any) {
            Alert.alert("Error", err?.message || "Could not clear cart.");
          } finally {
            setWorkingId(null);
          }
        },
      },
    ]);
  };

  const totalItems = useMemo(() => {
    return cartItems.reduce((sum, item) => sum + getSafeQty(item.quantity), 0);
  }, [cartItems]);

  const subtotal = useMemo(() => {
    return cartItems.reduce((sum, item) => {
      const product = productMap[item.product_id];
      const unit = Number(item.price_at_time ?? product?.price ?? 0);
      return sum + getSafeQty(item.quantity) * (Number.isFinite(unit) ? unit : 0);
    }, 0);
  }, [cartItems, productMap]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.bgCircleOne} />
        <View style={styles.bgCircleTwo} />

        <View style={styles.centerBox}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading cart...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!buyerProfile) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.bgCircleOne} />
        <View style={styles.bgCircleTwo} />

        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Buyer profile needed</Text>
          <Text style={styles.emptyText}>Create your buyer profile first.</Text>

          {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          <Pressable onPress={() => router.push("/auth/buyer-profile")} style={styles.mainButton}>
            <Text style={styles.mainButtonText}>Open Profile</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircleOne} />
      <View style={styles.bgCircleTwo} />

      <View style={styles.topBar}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/marketplace/individual-market");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <View style={styles.topTitleWrap}>
          <Text style={styles.topMini}>Cart</Text>
          <Text numberOfLines={1} style={styles.topName}>
            {buyerProfile.display_name || "Buyer"}
          </Text>
        </View>

        {cartItems.length > 0 ? (
          <Pressable onPress={clearCart} disabled={workingId === "all"} style={styles.clearTopButton}>
            <Text style={styles.clearTopText}>{workingId === "all" ? "..." : "Clear"}</Text>
          </Pressable>
        ) : (
          <View style={{ width: 50 }} />
        )}
      </View>

      <View style={styles.stickyCheckout}>
        <View>
          <Text style={styles.totalSmall}>
            {totalItems} items · {cartItems.length} lines
          </Text>
          <Text style={styles.totalBig}>SZL {subtotal.toFixed(2)}</Text>
        </View>

        <View style={styles.checkoutRow}>
          <Pressable style={styles.ordersButton} onPress={() => router.push("/marketplace/individual-orders")}>
            <Text style={styles.ordersButtonText}>Orders</Text>
          </Pressable>

          <Pressable
            style={[styles.checkoutButton, cartItems.length === 0 && { opacity: 0.5 }]}
            disabled={cartItems.length === 0}
            onPress={() => router.push("/marketplace/individual-checkout")}
          >
            <Text style={styles.checkoutButtonText}>Checkout</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {cartItems.length === 0 ? (
          <View style={styles.emptyPlain}>
            <Text style={styles.emptyTitle}>Cart is empty</Text>
            <Text style={styles.emptyText}>Add products from the market.</Text>

            <Pressable onPress={() => router.push("/marketplace/individual-market")} style={styles.mainButton}>
              <Text style={styles.mainButtonText}>Open Market</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.listWrap}>
            {cartItems.map((item, index) => {
              const product = productMap[item.product_id] || null;
              const seller = product?.seller_id ? sellerMap[product.seller_id] || null : null;

              const qty = getSafeQty(item.quantity);
              const unitPrice = Number(item.price_at_time ?? product?.price ?? 0);
              const lineTotal = qty * (Number.isFinite(unitPrice) ? unitPrice : 0);
              const imageUrl = getPublicImageUrl(
                product?.image_path,
                product?.updated_at || product?.created_at || null
              );

              return (
                <View
                  key={item.id}
                  style={[styles.itemRow, index === cartItems.length - 1 && styles.lastItemRow]}
                >
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: "/marketplace/individual-market-product/[productId]",
                        params: { productId: item.product_id },
                      })
                    }
                    style={styles.itemTop}
                  >
                    {imageUrl ? (
                      <Image source={{ uri: imageUrl }} style={styles.itemImage} resizeMode="cover" />
                    ) : (
                      <View style={styles.itemImageFallback}>
                        <Text style={styles.itemImageFallbackText}>IMG</Text>
                      </View>
                    )}

                    <View style={styles.itemInfo}>
                      <Text style={styles.itemTitle} numberOfLines={2}>
                        {product?.title || "Product"}
                      </Text>

                      <Text style={styles.itemSeller} numberOfLines={1}>
                        {seller?.store_name || seller?.display_name || "Seller"}
                      </Text>

                      <View style={styles.itemMetaRow}>
                        <Text style={styles.itemMeta}>{product?.category || "Item"}</Text>
                        <Text style={styles.itemDot}>•</Text>
                        <Text style={styles.itemMeta}>
                          {formatMoney(unitPrice, item.currency || "SZL")}
                        </Text>
                      </View>

                      <Text style={styles.lineTotal}>
                        {formatMoney(lineTotal, item.currency || "SZL")}
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.controlsRow}>
                    <View style={styles.qtyControl}>
                      <Pressable
                        onPress={() => updateQuantity(item, qty - 1)}
                        disabled={workingId === item.id}
                        style={styles.qtyButton}
                      >
                        <Text style={styles.qtyButtonText}>−</Text>
                      </Pressable>

                      <Text style={styles.qtyText}>{qty}</Text>

                      <Pressable
                        onPress={() => updateQuantity(item, qty + 1)}
                        disabled={workingId === item.id}
                        style={styles.qtyButton}
                      >
                        <Text style={styles.qtyButtonText}>＋</Text>
                      </Pressable>
                    </View>

                    <Pressable
                      onPress={() => removeItem(item)}
                      disabled={workingId === item.id}
                      style={styles.removeButton}
                    >
                      <Text style={styles.removeButtonText}>Remove</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}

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
  bgCircleOne: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "rgba(125, 211, 252, 0.32)",
    top: -90,
    right: -80,
  },
  bgCircleTwo: {
    position: "absolute",
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(186, 230, 253, 0.55)",
    bottom: 90,
    left: -120,
  },
  topBar: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: "rgba(238,247,255,0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.35)",
    flexDirection: "row",
    alignItems: "center",
    zIndex: 20,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.70)",
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: {
    color: "#0f172a",
    fontSize: 30,
    fontWeight: "800",
    marginTop: -3,
  },
  topTitleWrap: {
    flex: 1,
    paddingHorizontal: 10,
  },
  topMini: {
    color: "#0f172a",
    fontSize: 12,
    fontWeight: "900",
  },
  topName: {
    marginTop: 2,
    color: "#2563eb",
    fontSize: 17,
    fontWeight: "900",
  },
  clearTopButton: {
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: "rgba(255,255,255,0.78)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.70)",
  },
  clearTopText: {
    color: "#b91c1c",
    fontSize: 11,
    fontWeight: "900",
  },
  stickyCheckout: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: "rgba(238,247,255,0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.30)",
    zIndex: 15,
  },
  totalSmall: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
  },
  totalBig: {
    marginTop: 2,
    color: "#0f172a",
    fontSize: 18,
    fontWeight: "900",
  },
  checkoutRow: {
    marginTop: 9,
    flexDirection: "row",
    gap: 8,
  },
  ordersButton: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.78)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.70)",
  },
  ordersButtonText: {
    color: "#1d4ed8",
    fontSize: 12,
    fontWeight: "900",
  },
  checkoutButton: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#2563eb",
  },
  checkoutButtonText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },
  container: {
    paddingHorizontal: 14,
    paddingTop: 10,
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
    fontSize: 13,
    fontWeight: "800",
  },
  emptyPlain: {
    paddingVertical: 42,
    alignItems: "center",
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 6,
    textAlign: "center",
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 20,
    marginBottom: 14,
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
  },
  mainButton: {
    minWidth: 150,
    backgroundColor: "#2563eb",
    borderRadius: 999,
    paddingVertical: 11,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  mainButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 13,
  },
  listWrap: {
    backgroundColor: "rgba(255,255,255,0.38)",
    borderRadius: 18,
    overflow: "hidden",
  },
  itemRow: {
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.30)",
  },
  lastItemRow: {
    borderBottomWidth: 0,
  },
  itemTop: {
    flexDirection: "row",
    gap: 11,
  },
  itemImage: {
    width: 78,
    height: 78,
    borderRadius: 15,
    backgroundColor: "#dbeafe",
  },
  itemImageFallback: {
    width: 78,
    height: 78,
    borderRadius: 15,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
  },
  itemImageFallbackText: {
    color: "#0369a1",
    fontWeight: "900",
    fontSize: 10,
  },
  itemInfo: {
    flex: 1,
    justifyContent: "center",
  },
  itemTitle: {
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 3,
  },
  itemSeller: {
    color: "#0369a1",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 4,
  },
  itemMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 5,
  },
  itemMeta: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
  },
  itemDot: {
    color: "#2563eb",
    fontSize: 10,
    fontWeight: "900",
  },
  lineTotal: {
    marginTop: 4,
    color: "#2563eb",
    fontSize: 13,
    fontWeight: "900",
  },
  controlsRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  qtyControl: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.78)",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.70)",
    overflow: "hidden",
  },
  qtyButton: {
    minWidth: 38,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyButtonText: {
    color: "#2563eb",
    fontSize: 16,
    fontWeight: "900",
  },
  qtyText: {
    minWidth: 34,
    textAlign: "center",
    color: "#0f172a",
    fontWeight: "900",
    fontSize: 13,
  },
  removeButton: {
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: "rgba(255,255,255,0.75)",
    borderWidth: 1,
    borderColor: "#fecaca",
  },
  removeButtonText: {
    color: "#991b1b",
    fontWeight: "900",
    fontSize: 11,
  },
  errorBox: {
    marginTop: 12,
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
    fontSize: 12,
    fontWeight: "700",
  },
});