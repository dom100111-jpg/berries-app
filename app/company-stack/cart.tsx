import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const PRODUCT_IMAGES_BUCKET = "product-images";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type CartRow = {
  id: string;
  company_id: string;
  product_id: string;
  created_by: string;
  quantity: number;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProductRow = {
  id: string;
  name?: string | null;
  product_name?: string | null;
  title?: string | null;
  item_name?: string | null;
  category?: string | null;
  status?: string | null;
  visibility?: string | null;
  price?: number | string | null;
  currency?: string | null;
  description?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  image_path: string;
  is_cover?: boolean | null;
  position?: number | null;
};

type CartItemView = {
  cart: CartRow;
  product: ProductRow | null;
  coverUrl: string;
};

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
    <View
      style={{
        backgroundColor: "rgba(255,255,255,0.82)",
        borderRadius: 24,
        padding: 18,
        borderWidth: 1,
        borderColor: "rgba(203,213,225,0.7)",
        marginBottom: 16,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 12,
        }}
      >
        <Text
          style={{
            flex: 1,
            fontSize: 18,
            fontWeight: "900",
            color: "#111827",
          }}
        >
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function sanitizePath(path?: string | null) {
  if (!path) return "";
  return String(path).trim().replace(/^\/+/, "");
}

function getProductImageUrl(path?: string | null) {
  const cleanPath = sanitizePath(path);
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    return cleanPath;
  }

  const { data } = supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .getPublicUrl(cleanPath);

  return data?.publicUrl || "";
}

function getProductTitle(product?: ProductRow | null) {
  if (!product) return "Unknown Product";

  return (
    product.product_name ||
    product.name ||
    product.title ||
    product.item_name ||
    "Untitled Product"
  );
}

function getSafePrice(product?: ProductRow | null) {
  const value = Number(product?.price || 0);
  return Number.isFinite(value) ? value : 0;
}

function getCurrency(product?: ProductRow | null) {
  return (product?.currency || "SZL").toUpperCase();
}

export default function CartScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string>("");
  const [checkoutBusy, setCheckoutBusy] = useState(false);

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [items, setItems] = useState<CartItemView[]>([]);
  const [errorText, setErrorText] = useState("");

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let membershipQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1);

      if (savedCompanyId) {
        membershipQuery = membershipQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRow, error: memberError } =
        await membershipQuery.maybeSingle();

      if (memberError || !memberRow) {
        setErrorText(
          memberError?.message || "No active company membership found."
        );
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembership = memberRow as CompanyMemberRow;
      setMembership(safeMembership);

      const { data: cartRows, error: cartError } = await supabase
        .from("work_cart_items")
        .select("id, company_id, product_id, created_by, quantity, created_at, updated_at")
        .eq("company_id", safeMembership.company_id)
        .eq("created_by", uid)
        .order("updated_at", { ascending: false });

      if (cartError) {
        setErrorText(`Cart error: ${cartError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeCartRows = (cartRows as CartRow[]) ?? [];

      if (safeCartRows.length === 0) {
        setItems([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const productIds = [...new Set(safeCartRows.map((item) => item.product_id))];

      const { data: productRows, error: productError } = await supabase
        .from("work_products")
        .select(
          "id, name, product_name, title, item_name, category, status, visibility, price, currency, description"
        )
        .in("id", productIds);

      if (productError) {
        setErrorText(`Products error: ${productError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const productsMap: Record<string, ProductRow> = {};
      for (const row of (productRows as ProductRow[]) ?? []) {
        productsMap[row.id] = row;
      }

      const { data: imageRows, error: imageError } = await supabase
        .from("work_product_images")
        .select("id, product_id, image_path, is_cover, position")
        .in("product_id", productIds)
        .order("is_cover", { ascending: false })
        .order("position", { ascending: true });

      if (imageError) {
        setErrorText(`Product images error: ${imageError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const firstCoverByProduct: Record<string, string> = {};
      for (const row of (imageRows as ProductImageRow[]) ?? []) {
        if (!firstCoverByProduct[row.product_id]) {
          firstCoverByProduct[row.product_id] = row.image_path;
        }
      }

      const finalItems: CartItemView[] = safeCartRows.map((cart) => {
        const product = productsMap[cart.product_id] || null;
        const imagePath = firstCoverByProduct[cart.product_id] || "";
        return {
          cart,
          product,
          coverUrl: getProductImageUrl(imagePath),
        };
      });

      setItems(finalItems);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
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

  const totalItems = useMemo(() => {
    return items.reduce((sum, item) => sum + Number(item.cart.quantity || 0), 0);
  }, [items]);

  const totalAmount = useMemo(() => {
    return items.reduce((sum, item) => {
      return sum + getSafePrice(item.product) * Number(item.cart.quantity || 0);
    }, 0);
  }, [items]);

  const summaryCurrency = useMemo(() => {
    if (items.length === 0) return "SZL";
    return getCurrency(items[0].product);
  }, [items]);

  const updateQuantity = async (cartId: string, nextQuantity: number) => {
    if (nextQuantity <= 0) {
      await removeItem(cartId);
      return;
    }

    try {
      setBusyId(cartId);

      const { error } = await supabase
        .from("work_cart_items")
        .update({
          quantity: nextQuantity,
          updated_at: new Date().toISOString(),
        })
        .eq("id", cartId);

      setBusyId("");

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      await loadData();
    } catch (err: any) {
      setBusyId("");
      Alert.alert("Error", err?.message || "Could not update quantity.");
    }
  };

  const removeItem = async (cartId: string) => {
    try {
      setBusyId(cartId);

      const { error } = await supabase
        .from("work_cart_items")
        .delete()
        .eq("id", cartId);

      setBusyId("");

      if (error) {
        Alert.alert("Remove failed", error.message);
        return;
      }

      await loadData();
    } catch (err: any) {
      setBusyId("");
      Alert.alert("Error", err?.message || "Could not remove cart item.");
    }
  };

  const confirmRemoveItem = (cartId: string, productName: string) => {
    Alert.alert(
      "Remove Item",
      `Remove "${productName}" from cart?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => removeItem(cartId),
        },
      ]
    );
  };

  const clearCart = async () => {
    if (!membership) return;

    try {
      setCheckoutBusy(true);

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        setCheckoutBusy(false);
        Alert.alert("No user", "No logged in user found.");
        return;
      }

      const { error } = await supabase
        .from("work_cart_items")
        .delete()
        .eq("company_id", membership.company_id)
        .eq("created_by", uid);

      setCheckoutBusy(false);

      if (error) {
        Alert.alert("Clear failed", error.message);
        return;
      }

      await loadData();
      Alert.alert("Cleared", "Cart cleared successfully.");
    } catch (err: any) {
      setCheckoutBusy(false);
      Alert.alert("Error", err?.message || "Could not clear cart.");
    }
  };

  const fakeCheckout = async () => {
    if (items.length === 0) {
      Alert.alert("Empty cart", "There are no items in the cart yet.");
      return;
    }

    Alert.alert(
      "Checkout",
      "Checkout button is ready. We can connect the next real order flow after this.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Place Demo Order",
          onPress: async () => {
            await clearCart();
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}
      >
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading cart...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 18,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/magazines");
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 16,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "rgba(255,255,255,0.9)",
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
        </Pressable>

        <Text
          style={{
            fontSize: 32,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          My Cart
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Review your selected products, change quantities, and continue to order.
        </Text>

        <Card title="Cart Summary">
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View
              style={{
                flex: 1,
                backgroundColor: "rgba(255,255,255,0.9)",
                borderRadius: 18,
                padding: 16,
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <Text
                style={{
                  color: "#081534",
                  fontSize: 28,
                  fontWeight: "900",
                  marginBottom: 4,
                }}
              >
                {items.length}
              </Text>
              <Text style={{ color: "#64748b", fontWeight: "700" }}>
                Lines
              </Text>
            </View>

            <View
              style={{
                flex: 1,
                backgroundColor: "rgba(255,255,255,0.9)",
                borderRadius: 18,
                padding: 16,
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <Text
                style={{
                  color: "#081534",
                  fontSize: 28,
                  fontWeight: "900",
                  marginBottom: 4,
                }}
              >
                {totalItems}
              </Text>
              <Text style={{ color: "#64748b", fontWeight: "700" }}>
                Quantity
              </Text>
            </View>
          </View>

          <View
            style={{
              marginTop: 12,
              backgroundColor: "#081534",
              borderRadius: 18,
              padding: 16,
            }}
          >
            <Text style={{ color: "#cbd5e1", fontWeight: "700", marginBottom: 4 }}>
              Total
            </Text>
            <Text style={{ color: "#fff", fontSize: 28, fontWeight: "900" }}>
              {summaryCurrency} {totalAmount.toFixed(2)}
            </Text>
          </View>
        </Card>

        <Card title={`Cart Items (${items.length})`}>
          {items.length === 0 ? (
            <View
              style={{
                backgroundColor: "#f8fafc",
                borderWidth: 1,
                borderColor: "#e2e8f0",
                borderRadius: 18,
                padding: 18,
              }}
            >
              <Text
                style={{
                  color: "#111827",
                  fontWeight: "900",
                  fontSize: 17,
                  marginBottom: 8,
                }}
              >
                Your cart is empty
              </Text>
              <Text style={{ color: "#64748b", lineHeight: 21, marginBottom: 14 }}>
                When products get an add-to-cart button from the magazine reader or
                product detail, they will appear here.
              </Text>

              <Pressable
                onPress={() => router.replace("/company-stack/magazines")}
                style={{
                  alignSelf: "flex-start",
                  backgroundColor: "#081534",
                  borderRadius: 14,
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "800" }}>
                  Open Magazines
                </Text>
              </Pressable>
            </View>
          ) : (
            items.map((item, index) => {
              const title = getProductTitle(item.product);
              const price = getSafePrice(item.product);
              const quantity = Number(item.cart.quantity || 0);
              const lineTotal = price * quantity;
              const busy = busyId === item.cart.id;

              return (
                <View
                  key={item.cart.id}
                  style={{
                    paddingBottom: 16,
                    marginBottom: 16,
                    borderBottomWidth: index === items.length - 1 ? 0 : 1,
                    borderBottomColor: "#eef2f7",
                  }}
                >
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    {item.coverUrl ? (
                      <Image
                        source={{ uri: item.coverUrl }}
                        style={{
                          width: 96,
                          height: 96,
                          borderRadius: 16,
                          backgroundColor: "#e5e7eb",
                        }}
                        resizeMode="cover"
                      />
                    ) : (
                      <View
                        style={{
                          width: 96,
                          height: 96,
                          borderRadius: 16,
                          backgroundColor: "#eef2f7",
                          alignItems: "center",
                          justifyContent: "center",
                          paddingHorizontal: 8,
                        }}
                      >
                        <Text
                          style={{
                            color: "#64748b",
                            fontSize: 12,
                            fontWeight: "800",
                            textAlign: "center",
                          }}
                        >
                          No Image
                        </Text>
                      </View>
                    )}

                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          color: "#111827",
                          fontSize: 17,
                          fontWeight: "900",
                          marginBottom: 6,
                        }}
                      >
                        {title}
                      </Text>

                      {!!item.product?.category && (
                        <Text style={{ color: "#64748b", marginBottom: 4 }}>
                          Category: {item.product.category}
                        </Text>
                      )}

                      <Text style={{ color: "#374151", marginBottom: 4 }}>
                        Price: {getCurrency(item.product)} {price.toFixed(2)}
                      </Text>

                      <Text style={{ color: "#374151", marginBottom: 8 }}>
                        Line Total: {getCurrency(item.product)} {lineTotal.toFixed(2)}
                      </Text>

                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                          marginBottom: 10,
                        }}
                      >
                        <Pressable
                          onPress={() => updateQuantity(item.cart.id, quantity - 1)}
                          disabled={busy}
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 12,
                            backgroundColor: "#fff",
                            borderWidth: 1,
                            borderColor: "#cbd5e1",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Text
                            style={{
                              color: "#081534",
                              fontWeight: "900",
                              fontSize: 20,
                            }}
                          >
                            −
                          </Text>
                        </Pressable>

                        <View
                          style={{
                            minWidth: 50,
                            alignItems: "center",
                            justifyContent: "center",
                            borderRadius: 12,
                            backgroundColor: "#f8fafc",
                            borderWidth: 1,
                            borderColor: "#e2e8f0",
                            paddingVertical: 9,
                            paddingHorizontal: 12,
                          }}
                        >
                          {busy ? (
                            <ActivityIndicator size="small" color="#081534" />
                          ) : (
                            <Text
                              style={{
                                color: "#111827",
                                fontWeight: "900",
                                fontSize: 15,
                              }}
                            >
                              {quantity}
                            </Text>
                          )}
                        </View>

                        <Pressable
                          onPress={() => updateQuantity(item.cart.id, quantity + 1)}
                          disabled={busy}
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 12,
                            backgroundColor: "#081534",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Text
                            style={{
                              color: "#fff",
                              fontWeight: "900",
                              fontSize: 20,
                            }}
                          >
                            +
                          </Text>
                        </Pressable>
                      </View>

                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: "/company-stack/product/[productId]",
                              params: { productId: item.cart.product_id },
                            })
                          }
                          style={{
                            backgroundColor: "#081534",
                            borderRadius: 12,
                            paddingVertical: 10,
                            paddingHorizontal: 14,
                          }}
                        >
                          <Text style={{ color: "#fff", fontWeight: "800" }}>
                            View Product
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => confirmRemoveItem(item.cart.id, title)}
                          style={{
                            backgroundColor: "#fff",
                            borderRadius: 12,
                            paddingVertical: 10,
                            paddingHorizontal: 14,
                            borderWidth: 1,
                            borderColor: "#fecaca",
                          }}
                        >
                          <Text style={{ color: "#b91c1c", fontWeight: "800" }}>
                            Remove
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </Card>

        {items.length > 0 ? (
          <Card title="Actions">
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                onPress={clearCart}
                disabled={checkoutBusy}
                style={{
                  flex: 1,
                  backgroundColor: "#fff",
                  borderRadius: 16,
                  paddingVertical: 14,
                  alignItems: "center",
                  borderWidth: 1,
                  borderColor: "#fecaca",
                }}
              >
                <Text style={{ color: "#b91c1c", fontWeight: "800" }}>
                  Clear Cart
                </Text>
              </Pressable>

              <Pressable
                onPress={fakeCheckout}
                disabled={checkoutBusy}
                style={{
                  flex: 1,
                  backgroundColor: checkoutBusy ? "#94a3b8" : "#081534",
                  borderRadius: 16,
                  paddingVertical: 14,
                  alignItems: "center",
                }}
              >
                {checkoutBusy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontWeight: "800" }}>
                    Checkout
                  </Text>
                )}
              </Pressable>
            </View>
          </Card>
        ) : null}

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "rgba(254,242,242,0.92)",
              borderRadius: 24,
              padding: 20,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
              {errorText}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}