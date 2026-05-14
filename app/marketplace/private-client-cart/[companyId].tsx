import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../../src/lib/supabase";
import { createPayment } from "../../../src/lib/payments";
import { useLocalSearchParams, router } from "expo-router";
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

const COMPANY_CLIENT_SESSION_KEY_PREFIX =
  "berries_marketplace_company_client_session_";
const PRODUCT_IMAGES_BUCKET = "product-images";

type WorkCart = {
  id: string;
  company_id: string;
  client_id: string;
  status: "active" | "checked_out" | "abandoned";
  created_at?: string | null;
  updated_at?: string | null;
};

type CartRow = {
  id: string;
  cart_id: string;
  company_id: string;
  client_id: string;
  product_id: string;
  quantity: number | string;
  unit_price: number | string;
  total_price: number | string;
  note?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type Product = {
  id: string;
  name?: string | null;
  product_name?: string | null;
  title?: string | null;
  item_name?: string | null;
  stock_quantity?: number | string | null;
  status?: string | null;
  category?: string | null;
  price?: number | string | null;
  currency?: string | null;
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
  email: string;
  clientName: string;
  clientType: string;
  loggedInAt: string;
};

function getSessionKey(companyId: string) {
  return `${COMPANY_CLIENT_SESSION_KEY_PREFIX}${companyId}`;
}

function getProductTitle(product?: Product | null) {
  if (!product) return "Product";
  return (
    product.product_name ||
    product.name ||
    product.title ||
    product.item_name ||
    "Product"
  );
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
    <View style={styles.transparentCard}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export default function PrivateClientCartScreen() {
  const params = useLocalSearchParams<{ companyId?: string | string[] }>();
  const companyId = Array.isArray(params.companyId)
    ? params.companyId[0]
    : params.companyId;

  const { width } = useWindowDimensions();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [cart, setCart] = useState<WorkCart | null>(null);
  const [rows, setRows] = useState<CartRow[]>([]);
  const [products, setProducts] = useState<Record<string, Product>>({});
  const [productImagesById, setProductImagesById] = useState<
    Record<string, ProductImageRow>
  >({});
  const [privateClientSession, setPrivateClientSession] =
    useState<StoredCompanyClientSession | null>(null);
  const [errorText, setErrorText] = useState("");
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [clientOpen, setClientOpen] = useState(false);

 const [orderType, setOrderType] = useState<"pickup" | "delivery">("pickup");
const [paymentChoice, setPaymentChoice] = useState<"card" | "cash">("card");

const deliveryFee = orderType === "delivery" ? 0 : 0;

  const columnCount = useMemo(() => {
    if (width >= 1100) return 4;
    if (width >= 760) return 3;
    return 2;
  }, [width]);

  const gap = 12;

  const itemWidth = useMemo(() => {
    const horizontalPadding = 32;
    const usable = width - horizontalPadding;
    const totalGap = gap * (columnCount - 1);
    return (usable - totalGap) / columnCount;
  }, [width, columnCount]);

  const imageHeight = useMemo(() => {
    if (width >= 1100) return 82;
    if (width >= 760) return 92;
    return 96;
  }, [width]);

  const ensureActiveCart = useCallback(
    async (companyIdValue: string, clientIdValue: string) => {
      const { data: existingCart, error: existingCartError } = await supabase
        .from("work_carts")
        .select("id, company_id, client_id, status, created_at, updated_at")
        .eq("company_id", companyIdValue)
        .eq("client_id", clientIdValue)
        .eq("status", "active")
        .maybeSingle();

      if (existingCartError) {
        throw new Error(existingCartError.message);
      }

      if (existingCart) {
        return existingCart as WorkCart;
      }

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
        throw new Error(newCartError?.message || "Could not create work cart.");
      }

      return newCart as WorkCart;
    },
    []
  );

  const loadData = useCallback(async () => {
    if (!companyId) {
      setErrorText("Missing company id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const rawSession = await AsyncStorage.getItem(getSessionKey(companyId));

      if (!rawSession) {
        setErrorText(
          "No private client session found for this company. Please enter the private company space again."
        );
        setCart(null);
        setRows([]);
        setProducts({});
        setProductImagesById({});
        setPrivateClientSession(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      let parsedSession: StoredCompanyClientSession | null = null;

      try {
        parsedSession = JSON.parse(rawSession) as StoredCompanyClientSession;
      } catch {
        parsedSession = null;
      }

      if (
        !parsedSession ||
        !parsedSession.clientId ||
        parsedSession.companyId !== companyId
      ) {
        setErrorText(
          "Private client session is invalid for this company. Please log in again through the private space."
        );
        setCart(null);
        setRows([]);
        setProducts({});
        setProductImagesById({});
        setPrivateClientSession(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setPrivateClientSession(parsedSession);

      const activeCart = await ensureActiveCart(companyId, parsedSession.clientId);
      setCart(activeCart);

      const { data, error } = await supabase
        .from("work_cart_items")
        .select(
          "id, cart_id, company_id, client_id, product_id, quantity, unit_price, total_price, note, created_at, updated_at"
        )
        .eq("cart_id", activeCart.id)
        .order("created_at", { ascending: false });

      if (error) {
        setErrorText(error.message);
        setRows([]);
        setProducts({});
        setProductImagesById({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const cartRows = (data as CartRow[]) || [];
      setRows(cartRows);

      const productIds = [
        ...new Set(cartRows.map((r) => r.product_id).filter(Boolean)),
      ];

      if (productIds.length > 0) {
        const [productResponse, imageResponse] = await Promise.all([
          supabase
            .from("work_products")
            .select(
              "id, name, product_name, title, item_name, stock_quantity, status, category, price, currency"
            )
            .in("id", productIds),

          supabase
            .from("work_product_images")
            .select(
              "id, product_id, company_id, image_path, position, is_cover, created_at"
            )
            .in("product_id", productIds)
            .order("is_cover", { ascending: false })
            .order("position", { ascending: true })
            .order("created_at", { ascending: true }),
        ]);

        if (productResponse.error) {
          setErrorText(productResponse.error.message);
          setProducts({});
          setProductImagesById({});
          setLoading(false);
          setRefreshing(false);
          return;
        }

        if (imageResponse.error) {
          setErrorText(imageResponse.error.message);
          setProducts({});
          setProductImagesById({});
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const productMap: Record<string, Product> = {};
        (productResponse.data || []).forEach((p: any) => {
          productMap[p.id] = p;
        });
        setProducts(productMap);

        const imageMap: Record<string, ProductImageRow> = {};
        (imageResponse.data as ProductImageRow[] | null | undefined)?.forEach(
          (img) => {
            if (!img.product_id || !img.image_path) return;
            if (!imageMap[img.product_id]) {
              imageMap[img.product_id] = img;
            }
          }
        );
        setProductImagesById(imageMap);
      } else {
        setProducts({});
        setProductImagesById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (e: any) {
      setErrorText(e?.message || "Failed to load private cart.");
      setCart(null);
      setRows([]);
      setProducts({});
      setProductImagesById({});
      setLoading(false);
      setRefreshing(false);
    }
  }, [companyId, ensureActiveCart]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const totalAmount = useMemo(() => {
    return rows.reduce((sum, row) => {
      return sum + Number(row.total_price || 0);
    }, 0);
  }, [rows]);

  const totalItems = useMemo(() => {
    return rows.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
  }, [rows]);

  const updateQuantity = async (cartItemId: string, nextQuantity: number) => {
    const targetRow = rows.find((row) => row.id === cartItemId);

    if (!targetRow) {
      Alert.alert("Missing item", "Cart item not found.");
      return;
    }

    if (nextQuantity <= 0) {
      await removeItem(cartItemId);
      return;
    }

    try {
      setActionLoading(true);

      const unitPrice = Number(targetRow.unit_price || 0);
      const nextTotal = nextQuantity * unitPrice;

      const { error } = await supabase
        .from("work_cart_items")
        .update({
          quantity: nextQuantity,
          total_price: nextTotal,
          updated_at: new Date().toISOString(),
        })
        .eq("id", cartItemId);

      if (error) {
        setActionLoading(false);
        Alert.alert("Update failed", error.message);
        return;
      }

      setActionLoading(false);
      await loadData();
    } catch (e: any) {
      setActionLoading(false);
      Alert.alert("Error", e?.message || "Could not update quantity.");
    }
  };

  const removeItem = async (cartItemId: string) => {
    try {
      setActionLoading(true);

      const { error } = await supabase
        .from("work_cart_items")
        .delete()
        .eq("id", cartItemId);

      if (error) {
        setActionLoading(false);
        Alert.alert("Remove failed", error.message);
        return;
      }

      setActionLoading(false);
      await loadData();
    } catch (e: any) {
      setActionLoading(false);
      Alert.alert("Error", e?.message || "Could not remove item.");
    }
  };

  const placeOrder = async () => {
    if (!companyId) {
      Alert.alert("Missing company", "No company was found.");
      return;
    }

    if (!privateClientSession?.clientId) {
      Alert.alert(
        "Private client required",
        "No private client session was found for this company."
      );
      return;
    }

    if (!cart) {
      Alert.alert("Missing cart", "No active cart found.");
      return;
    }

    if (rows.length === 0) {
      Alert.alert("Empty", "No items in cart.");
      return;
    }

    try {
      setActionLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id;
      if (!uid) throw new Error("No logged in user found.");

      const subtotal = rows.reduce(
        (sum, row) => sum + Number(row.total_price || 0),
        0
      );

      const orderNumber = `CL-${Date.now()}`;

      const { data: createdOrder, error: orderError } = await supabase
        .from("work_orders")
        .insert({
          company_id: companyId,
          client_id: privateClientSession.clientId,
          cart_id: cart.id,
          order_number: orderNumber,
          order_type: orderType,
          status: "pending",
          payment_status: "unpaid",
          subtotal,
          delivery_fee: deliveryFee,
          total_amount: subtotal,
          currency: products[rows[0]?.product_id]?.currency || "SZL",
          created_by: uid,
          pickup_note: null,
          customer_note: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select("id")
        .single();

      if (orderError || !createdOrder) {
        setActionLoading(false);
        Alert.alert(
          "Order failed",
          orderError?.message || "Could not create order."
        );
        return;
      }

      for (const row of rows) {
        const product = products[row.product_id];
        const productName = getProductTitle(product);

        const { error: itemError } = await supabase
          .from("work_order_items")
          .insert({
            order_id: createdOrder.id,
            company_id: row.company_id,
            client_id: row.client_id,
            product_id: row.product_id,
            product_name: productName,
            quantity: Number(row.quantity || 0),
            unit_price: Number(row.unit_price || 0),
            total_price: Number(row.total_price || 0),
            currency: product?.currency || "SZL",
            created_at: new Date().toISOString(),
          });

        if (itemError) {
          setActionLoading(false);
          Alert.alert("Order item failed", itemError.message);
          return;
        }
      }

      const { error: historyError } = await supabase
        .from("work_order_status_history")
        .insert({
          company_id: companyId,
          order_id: createdOrder.id,
          status: "pending",
          note: "Order created from private client cart.",
          changed_by: uid,
        });

      if (historyError) {
        setActionLoading(false);
        Alert.alert("History failed", historyError.message);
        return;
      }

      const { error: cartUpdateError } = await supabase
        .from("work_carts")
        .update({
          status: "checked_out",
          updated_at: new Date().toISOString(),
        })
        .eq("id", cart.id);

      if (cartUpdateError) {
        setActionLoading(false);
        Alert.alert("Cart update failed", cartUpdateError.message);
        return;
      }
      const paymentCurrency = products[rows[0]?.product_id]?.currency || "SZL";
const paymentFinalTotal = subtotal + deliveryFee;

const { data: createdPayment, error: paymentError } = await supabase
  .from("payments")
  .insert({
    company_id: companyId,

    payer_type:
      privateClientSession.clientType === "company" ? "company" : "individual",
    payer_user_id: uid,

    receiver_type: "company",
    receiver_company_id: companyId,

    amount: paymentFinalTotal,
    currency: paymentCurrency,

    payment_status: "pending",
    payment_purpose: "marketplace_order",
    payment_method: paymentChoice,

    reference_table: "work_orders",
    reference_id: createdOrder.id,

    title: "Marketplace Order Payment",
    description: `${privateClientSession.clientName} order ${orderNumber}`,

    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  })
  .select("id")
  .single();

if (paymentError || !createdPayment?.id) {
  setActionLoading(false);
  Alert.alert(
    "Payment failed",
    paymentError?.message || "Order was created but payment was not created."
  );
  return;
}

await supabase
  .from("work_orders")
  .update({
    payment_status: "payment_created",
    updated_at: new Date().toISOString(),
  })
  .eq("id", createdOrder.id);

      setActionLoading(false);

   if (paymentChoice === "card") {
  Alert.alert("Success", "Order placed. Now complete payment.", [
    {
      text: "Pay Now",
      onPress: () =>
        router.replace({
          pathname: "/company-stack/payment/[paymentId]",
          params: { paymentId: createdPayment.id },
        }),
    },
  ]);
} else {
  Alert.alert("Success", "Order placed as cash payment.", [
    {
      text: "Open Payment",
      onPress: () =>
        router.replace({
          pathname: "/company-stack/payment/[paymentId]",
          params: { paymentId: createdPayment.id },
        }),
    },
  ]);
}
    } catch (e: any) {
      setActionLoading(false);
      Alert.alert("Error", e?.message || "Could not place company order.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading cart...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (companyId) {
              router.replace({
                pathname: "/marketplace/company-private-space/[companyId]",
                params: { companyId },
              });
            } else {
              router.back();
            }
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <Text style={styles.pageTitle}>Private Client Cart</Text>
        <Text style={styles.pageSubtitle}>
          Review company private-space items before placing the company order.
        </Text>

        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroMiniTitle}>PRIVATE CLIENT</Text>
              <Text style={styles.heroTitle}>
                {privateClientSession?.clientName || "Private Client"}
              </Text>
            </View>

            <Pressable
              onPress={() => setClientOpen((prev) => !prev)}
              style={styles.transparentToggle}
            >
              <Text style={styles.transparentToggleText}>
                {clientOpen ? "▲" : "▼"}
              </Text>
            </Pressable>
          </View>

          {clientOpen ? (
            <View style={styles.heroExpandArea}>
              <Text style={styles.heroInfoText}>
                {privateClientSession?.email || "No email"}
              </Text>
              <Text style={styles.heroInfoText}>
                Type: {privateClientSession?.clientType || "company"}
              </Text>
              <Text style={styles.heroInfoText}>
                Logged in:{" "}
                {privateClientSession?.loggedInAt
                  ? new Date(privateClientSession.loggedInAt).toLocaleString()
                  : "—"}
              </Text>
            </View>
          ) : null}
        </View>

        <Card
          title="Cart Summary"
          right={
            <Pressable
              onPress={() => setSummaryOpen((prev) => !prev)}
              style={styles.transparentToggleSmall}
            >
              <Text style={styles.transparentToggleSmallText}>
                {summaryOpen ? "▲" : "▼"}
              </Text>
            </Pressable>
          }
        >
          {summaryOpen ? (
            <View>
              <Text style={styles.summaryText}>Items: {totalItems}</Text>
              <Text style={styles.summaryText}>
                Total: {(products[rows[0]?.product_id]?.currency || "SZL")}{" "}
                {totalAmount.toFixed(2)}
              </Text>
            </View>
          ) : (
            <Text style={styles.summaryClosedText}>
              Tap to view cart summary
            </Text>
          )}
        </Card>

        <View style={styles.itemsHeader}>
          <Text style={styles.itemsHeaderTitle}>Items ({rows.length})</Text>
        </View>

        {rows.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyText}>No items in private client cart.</Text>
          </View>
        ) : (
          <View style={[styles.grid, { gap }]}>
            {rows.map((row) => {
              const product = products[row.product_id];
              const productName = getProductTitle(product);
              const lineTotal = Number(row.total_price || 0);
              const image = productImagesById[row.product_id];
              const imageUrl = getPublicImageUrl(
                image?.image_path,
                image?.created_at
              );

              return (
                <View
                  key={row.id}
                  style={[
                    styles.itemCard,
                    {
                      width: itemWidth,
                    },
                  ]}
                >
                  <Pressable
                    style={[styles.imageWrap, { height: imageHeight }]}
                    onPress={() =>
                      router.push({
                        pathname: "/marketplace/individual-product/[productId]",
                        params: {
                          productId: row.product_id,
                          companyId,
                          access: "client",
                        },
                      })
                    }
                  >
                    {imageUrl ? (
                      <Image
                        source={{ uri: imageUrl }}
                        style={styles.itemImage}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={styles.imageFallback}>
                        <Text style={styles.imageFallbackText} numberOfLines={2}>
                          {productName}
                        </Text>
                      </View>
                    )}
                  </Pressable>

                  <View style={styles.itemBodyOverlay}>
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {productName}
                    </Text>

                    <Text style={styles.itemMeta}>Qty: {row.quantity}</Text>
                    <Text style={styles.itemMeta}>
                      Unit: {product?.currency || "SZL"}{" "}
                      {Number(row.unit_price || 0).toFixed(2)}
                    </Text>
                    <Text style={styles.itemTotal}>
                      Total: {product?.currency || "SZL"} {lineTotal.toFixed(2)}
                    </Text>
                  </View>

                  <View style={styles.itemActionRow}>
                    <Pressable
                      onPress={() =>
                        updateQuantity(row.id, Number(row.quantity || 0) - 1)
                      }
                      disabled={actionLoading}
                      style={styles.qtyButton}
                    >
                      <Text style={styles.qtyButtonText}>−</Text>
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        updateQuantity(row.id, Number(row.quantity || 0) + 1)
                      }
                      disabled={actionLoading}
                      style={styles.qtyButton}
                    >
                      <Text style={styles.qtyButtonText}>+</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => removeItem(row.id)}
                      disabled={actionLoading}
                      style={styles.removeIconButton}
                    >
                      <Text style={styles.removeIconText}>✕</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
<View style={{ marginTop: 12, marginBottom: 12 }}>
  <Text style={{ color: "#111827", fontWeight: "900", fontSize: 18, marginBottom: 10 }}>
    Order Method
  </Text>

  <View style={{ flexDirection: "row", gap: 10 }}>
    <Pressable
      onPress={() => setOrderType("pickup")}
      style={{
        flex: 1,
        borderRadius: 16,
        paddingVertical: 14,
        alignItems: "center",
        backgroundColor: orderType === "pickup" ? "#081534" : "transparent",
        borderWidth: 1.5,
        borderColor: "#081534",
      }}
    >
      <Text
        style={{
          color: orderType === "pickup" ? "#fff" : "#081534",
          fontWeight: "900",
        }}
      >
        Pickup
      </Text>
    </Pressable>

    <Pressable
      onPress={() => setOrderType("delivery")}
      style={{
        flex: 1,
        borderRadius: 16,
        paddingVertical: 14,
        alignItems: "center",
        backgroundColor: orderType === "delivery" ? "#081534" : "transparent",
        borderWidth: 1.5,
        borderColor: "#081534",
      }}
    >
      <Text
        style={{
          color: orderType === "delivery" ? "#fff" : "#081534",
          fontWeight: "900",
        }}
      >
        Delivery
      </Text>
    </Pressable>
  </View>

  <Text style={{ color: "#64748b", marginTop: 8, fontWeight: "700", lineHeight: 20 }}>
    Pickup means your company will collect the order. Delivery means the selling company can create a delivery and assign a driver.
  </Text>
<View style={{ marginTop: 12, marginBottom: 12 }}>
  <Text style={{ color: "#111827", fontWeight: "900", fontSize: 18, marginBottom: 10 }}>
    Payment Method
  </Text>

  <View style={{ flexDirection: "row", gap: 10 }}>
    <Pressable
      onPress={() => setPaymentChoice("card")}
      style={{
        flex: 1,
        borderRadius: 16,
        paddingVertical: 14,
        alignItems: "center",
        backgroundColor: paymentChoice === "card" ? "#081534" : "transparent",
        borderWidth: 1.5,
        borderColor: "#081534",
      }}
    >
      <Text
        style={{
          color: paymentChoice === "card" ? "#fff" : "#081534",
          fontWeight: "900",
        }}
      >
        Pay by Card
      </Text>
    </Pressable>

    <Pressable
      onPress={() => setPaymentChoice("cash")}
      style={{
        flex: 1,
        borderRadius: 16,
        paddingVertical: 14,
        alignItems: "center",
        backgroundColor: paymentChoice === "cash" ? "#081534" : "transparent",
        borderWidth: 1.5,
        borderColor: "#081534",
      }}
    >
      <Text
        style={{
          color: paymentChoice === "cash" ? "#fff" : "#081534",
          fontWeight: "900",
        }}
      >
        Pay Cash
      </Text>
    </Pressable>
  </View>

  <Text style={{ color: "#64748b", marginTop: 8, fontWeight: "700", lineHeight: 20 }}>
    Card opens Stripe. Cash means payment will be collected later by the selling company.
  </Text>
</View>

</View>
        <View style={styles.placeOrderWrap}>
          <Pressable
            onPress={placeOrder}
            disabled={actionLoading || rows.length === 0}
            style={[
              styles.placeOrderPill,
              (actionLoading || rows.length === 0) && { opacity: 0.55 },
            ]}
          >
            <Text style={styles.placeOrderPillText}>
              {actionLoading ? "Please wait..." : "Place Order"}
            </Text>
          </Pressable>
        </View>

        {!!errorText && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 30,
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#6b7280",
    fontWeight: "600",
  },
  backButton: {
    alignSelf: "flex-start",
    marginBottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.7)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  backButtonText: {
    fontWeight: "800",
    color: "#111827",
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 6,
  },
  pageSubtitle: {
    color: "#6b7280",
    lineHeight: 22,
    marginBottom: 16,
    fontSize: 15,
  },
  heroCard: {
    backgroundColor: "#081534",
    borderRadius: 24,
    padding: 16,
    marginBottom: 14,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
  },
  heroExpandArea: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.15)",
  },
  heroInfoText: {
    color: "#dbeafe",
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 6,
  },
  transparentToggle: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "transparent",
  },
  transparentToggleText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 14,
  },
  transparentToggleSmall: {
    paddingHorizontal: 4,
    paddingVertical: 4,
    backgroundColor: "transparent",
  },
  transparentToggleSmallText: {
    color: "#64748b",
    fontWeight: "900",
    fontSize: 12,
  },
  transparentCard: {
    backgroundColor: "transparent",
    borderRadius: 20,
    paddingVertical: 10,
    marginBottom: 8,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 8,
  },
  cardTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 18,
    flex: 1,
  },
  summaryText: {
    color: "#475569",
    marginBottom: 6,
    fontSize: 15,
  },
  summaryClosedText: {
    color: "#64748b",
    fontSize: 14,
  },
  itemsHeader: {
    marginTop: 4,
    marginBottom: 12,
  },
  itemsHeaderTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 18,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  itemCard: {
    backgroundColor: "transparent",
    borderRadius: 16,
    overflow: "hidden",
  },
  imageWrap: {
    width: "100%",
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#e8edf5",
  },
  itemImage: {
    width: "100%",
    height: "100%",
  },
  imageFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    backgroundColor: "#e9eef5",
  },
  imageFallbackText: {
    color: "#64748b",
    fontWeight: "900",
    textAlign: "center",
    fontSize: 13,
  },
  itemBodyOverlay: {
    paddingTop: 8,
    paddingBottom: 8,
  },
  itemTitle: {
    fontWeight: "900",
    fontSize: 15,
    color: "#111827",
    marginBottom: 6,
  },
  itemMeta: {
    color: "#475569",
    fontSize: 13,
    marginBottom: 2,
  },
  itemTotal: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
    marginTop: 4,
  },
  itemActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  qtyButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
  },
  removeIconButton: {
    marginLeft: "auto",
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#f5c2c7",
    alignItems: "center",
    justifyContent: "center",
  },
  removeIconText: {
    color: "#b91c1c",
    fontWeight: "900",
    fontSize: 14,
  },
  placeOrderWrap: {
    alignItems: "center",
    marginTop: 8,
    marginBottom: 18,
  },
  placeOrderPill: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: "#081534",
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  placeOrderPillText: {
    color: "#081534",
    textAlign: "center",
    fontWeight: "900",
    fontSize: 15,
  },
  emptyWrap: {
    paddingVertical: 10,
    marginBottom: 10,
  },
  emptyText: {
    color: "#6b7280",
    fontSize: 15,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.92)",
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
    lineHeight: 21,
  },
});