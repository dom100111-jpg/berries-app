import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { createPayment, startCardPayment } from "../../src/lib/payments";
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

type BuyerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  city?: string | null;
};

type SellerProfileRow = {
  id: string;
  user_id?: string | null;
  display_name?: string | null;
  store_name?: string | null;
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

function Field({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#7c8aa5"
      style={styles.input}
    />
  );
}

function ChoiceText({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={8}>
      <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{label}</Text>
    </Pressable>
  );
}

export default function IndividualCheckoutScreen() {
  const orderLockRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [buyerProfile, setBuyerProfile] = useState<BuyerProfileRow | null>(null);
  const [cartItems, setCartItems] = useState<CartItemRow[]>([]);
  const [productMap, setProductMap] = useState<Record<string, ProductRow>>({});
  const [sellerMap, setSellerMap] = useState<Record<string, SellerProfileRow>>({});

  const [paymentType, setPaymentType] = useState<"card" | "cash">("cash");
  const [deliveryType, setDeliveryType] = useState<"pickup" | "delivery">("pickup");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [pickupNote, setPickupNote] = useState("");
  const [buyerNote, setBuyerNote] = useState("");

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw new Error(authError.message);

      const user = authData.user;
      if (!user) throw new Error("No logged in user found.");

      const { data: buyerRow, error: buyerError } = await supabase
        .from("buyer_profiles")
        .select("id, user_id, display_name, phone, email, country, city")
        .eq("user_id", user.id)
        .maybeSingle();

      if (buyerError) throw new Error(buyerError.message);

      if (!buyerRow) {
        setBuyerProfile(null);
        setCartItems([]);
        setProductMap({});
        setSellerMap({});
        setErrorText("Buyer profile not found. Please create your buyer profile first.");
        return;
      }

      const safeBuyer = buyerRow as BuyerProfileRow;
      setBuyerProfile(safeBuyer);

      if (!deliveryAddress) {
        const seedAddress = [safeBuyer.city, safeBuyer.country].filter(Boolean).join(", ");
        if (seedAddress) setDeliveryAddress(seedAddress);
      }

      const { data: cartRows, error: cartError } = await supabase
        .from("public_cart_items")
        .select(
          "id, user_id, buyer_profile_id, company_id, product_id, quantity, price_at_time, currency, source_type, created_at, updated_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (cartError) throw new Error(cartError.message);

      const safeCart = (cartRows as CartItemRow[]) ?? [];
      setCartItems(safeCart);

      const productIds = [...new Set(safeCart.map((item) => item.product_id).filter(Boolean))];

      if (productIds.length === 0) {
        setProductMap({});
        setSellerMap({});
        return;
      }

      const { data: productRows, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, album_id, title, description, price, image_path, status, category, condition_label, stock_quantity, country, city, phone, created_at, updated_at"
        )
        .in("id", productIds);

      if (productError) throw new Error(productError.message);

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
          .select("id, user_id, display_name, store_name, phone, country, city")
          .in("id", uniqueSellerIds);

        if (sellerError) throw new Error(sellerError.message);

        const nextSellerMap: Record<string, SellerProfileRow> = {};
        for (const row of (sellerRows as SellerProfileRow[]) ?? []) {
          nextSellerMap[row.id] = row;
        }
        setSellerMap(nextSellerMap);
      } else {
        setSellerMap({});
      }
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load checkout.");
      setBuyerProfile(null);
      setCartItems([]);
      setProductMap({});
      setSellerMap({});
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [deliveryAddress]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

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

  const groupedBySeller = useMemo(() => {
    const map: Record<string, CartItemRow[]> = {};

    for (const item of cartItems) {
      const product = productMap[item.product_id];
      const sellerId = product?.seller_id || "unknown";
      if (!map[sellerId]) map[sellerId] = [];
      map[sellerId].push(item);
    }

    return map;
  }, [cartItems, productMap]);

  const placeOrder = async () => {
    if (orderLockRef.current || placingOrder) return;

    if (!buyerProfile) {
      Alert.alert("Buyer profile", "Create your buyer profile first.");
      return;
    }

    if (cartItems.length === 0) {
      Alert.alert("Cart empty", "Your cart is empty.");
      return;
    }

    if (deliveryType === "delivery" && !deliveryAddress.trim()) {
      Alert.alert("Delivery address", "Please enter a delivery address.");
      return;
    }

    orderLockRef.current = true;
    setPlacingOrder(true);

    try {
      const createdOrderIds: string[] = [];
      let firstCheckoutUrl = "";

      for (const groupedSellerKey of Object.keys(groupedBySeller)) {
        const sellerItems = groupedBySeller[groupedSellerKey] || [];
        if (sellerItems.length === 0) continue;

        const firstItem = sellerItems[0];
        const firstProduct = productMap[firstItem.product_id];
        const realSellerId = firstProduct?.seller_id || null;

        if (!realSellerId) {
          throw new Error(`Missing seller_id for product ${firstItem.product_id}.`);
        }

        const seller = sellerMap[realSellerId] || null;

        const sellerTotal = sellerItems.reduce((sum, item) => {
          const product = productMap[item.product_id];
          const unit = Number(item.price_at_time ?? product?.price ?? 0);
          return sum + getSafeQty(item.quantity) * (Number.isFinite(unit) ? unit : 0);
        }, 0);

        const totalQuantity = sellerItems.reduce(
          (sum, item) => sum + getSafeQty(item.quantity),
          0
        );

        const currency = firstItem.currency || "SZL";
        const orderNumber = `IND-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

        const cashNote =
          paymentType === "cash"
            ? deliveryType === "delivery"
              ? "Cash on delivery"
              : "Cash on pickup"
            : "";

        const finalBuyerNote = [buyerNote.trim(), cashNote].filter(Boolean).join("\n");

        const { data: createdOrder, error: orderError } = await supabase
          .from("marketplace_orders")
          .insert({
            seller_id: realSellerId,
            buyer_profile_id: buyerProfile.id,
            buyer_user_id: buyerProfile.user_id,
            user_id: buyerProfile.user_id,
            product_id: firstItem.product_id,
            product_title: firstProduct?.title || "Product",
            quantity: totalQuantity,
            price_at_time: sellerTotal,
            total_amount: sellerTotal,
            currency,
            order_number: orderNumber,
            order_status: "pending",
            payment_status: paymentType === "cash" ? "unpaid" : "pending",
            order_type: deliveryType,
            source_type: "individual_public",
            buyer_note: finalBuyerNote || null,
            seller_note: null,
            delivery_address:
              deliveryType === "delivery" ? deliveryAddress.trim() || null : null,
            pickup_note: deliveryType === "pickup" ? pickupNote.trim() || null : null,
            created_by: buyerProfile.user_id,
            assigned_to: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .select("id")
          .single();

        if (orderError || !createdOrder) {
          throw new Error(orderError?.message || "Could not create order.");
        }

        createdOrderIds.push(createdOrder.id);

        for (const item of sellerItems) {
          const product = productMap[item.product_id];
          const qty = getSafeQty(item.quantity);
          const unitPrice = Number(item.price_at_time ?? product?.price ?? 0);
          const totalPrice = qty * (Number.isFinite(unitPrice) ? unitPrice : 0);

          const { error: itemError } = await supabase
            .from("marketplace_order_items")
            .insert({
              order_id: createdOrder.id,
              product_id: item.product_id,
              product_title: product?.title || "Product",
              quantity: qty,
              unit_price: unitPrice,
              total_price: totalPrice,
              currency: item.currency || currency,
              created_at: new Date().toISOString(),
            });

          if (itemError) throw new Error(itemError.message);
        }

        if (paymentType === "card") {
          const payment = await createPayment({
            payer_type: "individual",
            payer_user_id: buyerProfile.user_id,
            receiver_type: "individual",
            receiver_user_id: seller?.user_id || null,
            amount: sellerTotal,
            currency,
            payment_purpose: "marketplace_order",
            reference_table: "marketplace_orders",
            reference_id: createdOrder.id,
            payment_method: "card",
            title: `Marketplace Order ${orderNumber}`,
            description: firstProduct?.title || "Individual marketplace order",
          });

          const session = await startCardPayment(payment.id);
          if (!firstCheckoutUrl && session?.checkout_url) {
            firstCheckoutUrl = session.checkout_url;
          }
        }
      }

      const cartIds = cartItems.map((item) => item.id);

      if (cartIds.length > 0) {
        const { error: deleteError } = await supabase
          .from("public_cart_items")
          .delete()
          .in("id", cartIds);

        if (deleteError) throw new Error(deleteError.message);
      }

      if (paymentType === "card") {
        if (!firstCheckoutUrl) {
          throw new Error("Could not open Stripe checkout.");
        }

        Alert.alert("Card payment", "Stripe checkout will open now.", [
          {
            text: "Continue",
            onPress: () => Linking.openURL(firstCheckoutUrl),
          },
        ]);

        return;
      }

      Alert.alert("Order placed", "Cash order created. Payment note: cash on delivery.", [
        {
          text: "Open Orders",
          onPress: () => router.replace("/marketplace/individual-orders"),
        },
      ]);
    } catch (err: any) {
      Alert.alert("Checkout failed", err?.message || "Could not place order.");
    } finally {
      orderLockRef.current = false;
      setPlacingOrder(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.bgCircleOne} />
        <View style={styles.bgCircleTwo} />
        <View style={styles.centerBox}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading checkout...</Text>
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
          <Text style={styles.emptyTitle}>Buyer Profile Needed</Text>
          {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          <Pressable
            onPress={() => router.push("/auth/buyer-profile")}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Open Buyer Profile</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircleOne} />
      <View style={styles.bgCircleTwo} />

      <View style={styles.stickyTop}>
        <View style={styles.headerLine}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/marketplace/individual-cart");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>‹</Text>
          </Pressable>

          <Text style={styles.topTitle}>Checkout</Text>

          <View style={styles.headerRightSpace} />
        </View>

        <View style={styles.topStatsLine}>
          <Text style={styles.topStatText}>{totalItems} items</Text>
          <View style={styles.shortLine} />
          <Text style={styles.topStatText}>{cartItems.length} lines</Text>
          <View style={styles.shortLine} />
          <Text style={styles.topStatTotal}>SZL {subtotal.toFixed(2)}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {cartItems.length === 0 ? (
          <View style={styles.flatSection}>
            <Text style={styles.emptyTitle}>Your cart is empty</Text>

            <Pressable
              onPress={() => router.push("/marketplace/individual-market")}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Open Market</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.flatSection}>
              <Text style={styles.sectionTitle}>Buyer</Text>
              <Text style={styles.infoMain}>{buyerProfile.display_name || "Buyer"}</Text>
              {!!buyerProfile.phone ? <Text style={styles.infoSub}>{buyerProfile.phone}</Text> : null}
            </View>

            <View style={styles.flatSection}>
              <View style={styles.choiceLine}>
                <ChoiceText
                  label="Cash"
                  active={paymentType === "cash"}
                  onPress={() => setPaymentType("cash")}
                />
                <Text style={styles.slash}>/</Text>
                <ChoiceText
                  label="Card"
                  active={paymentType === "card"}
                  onPress={() => setPaymentType("card")}
                />

                <View style={styles.midLine} />

                <ChoiceText
                  label="Pickup"
                  active={deliveryType === "pickup"}
                  onPress={() => setDeliveryType("pickup")}
                />
                <Text style={styles.slash}>/</Text>
                <ChoiceText
                  label="Delivery"
                  active={deliveryType === "delivery"}
                  onPress={() => setDeliveryType("delivery")}
                />
              </View>

              {deliveryType === "delivery" ? (
                <Field
                  value={deliveryAddress}
                  onChangeText={setDeliveryAddress}
                  placeholder="Delivery address"
                />
              ) : (
                <Field value={pickupNote} onChangeText={setPickupNote} placeholder="Pickup note" />
              )}

              <Field value={buyerNote} onChangeText={setBuyerNote} placeholder="Note for seller" />
            </View>

            <View style={styles.flatSection}>
              <Text style={styles.sectionTitle}>Order Items</Text>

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
                    style={[
                      styles.itemRow,
                      index === cartItems.length - 1 && { borderBottomWidth: 0 },
                    ]}
                  >
                    {imageUrl ? (
                      <Image source={{ uri: imageUrl }} style={styles.itemImage} />
                    ) : (
                      <View style={styles.itemImageFallback}>
                        <Text style={styles.itemImageFallbackText}>IMG</Text>
                      </View>
                    )}

                    <View style={styles.itemInfo}>
                      <Text style={styles.itemTitle} numberOfLines={2}>
                        {product?.title || "Product"}
                      </Text>
                      <Text style={styles.itemMeta} numberOfLines={1}>
                        {seller?.store_name || seller?.display_name || "Seller"}
                      </Text>
                      <Text style={styles.itemMeta}>
                        {qty} × {formatMoney(unitPrice, item.currency || "SZL")}
                      </Text>
                      <Text style={styles.itemTotal}>
                        {formatMoney(lineTotal, item.currency || "SZL")}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>

            <View style={styles.totalPlain}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.finalTotal}>SZL {subtotal.toFixed(2)}</Text>
            </View>

            <Pressable
              style={[styles.placeButton, placingOrder && { opacity: 0.7 }]}
              onPress={placeOrder}
              disabled={placingOrder}
            >
              {placingOrder ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.placeButtonText}>
                  {paymentType === "card" ? "Pay with Card" : "Place Cash Order"}
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => router.push("/marketplace/individual-cart")}
              style={styles.textBackButton}
            >
              <Text style={styles.textBackButtonText}>Back to cart</Text>
            </Pressable>
          </>
        )}

        {!!errorText ? (
          <View style={styles.errorBox}>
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
  stickyTop: {
    backgroundColor: "rgba(238,247,255,0.96)",
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 9,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.25)",
    zIndex: 20,
  },
  headerLine: {
    flexDirection: "row",
    alignItems: "center",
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
  topTitle: {
    flex: 1,
    textAlign: "center",
    color: "#081534",
    fontSize: 16,
    fontWeight: "900",
  },
  headerRightSpace: {
    width: 38,
  },
  topStatsLine: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  topStatText: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
  },
  topStatTotal: {
    color: "#2563eb",
    fontSize: 12,
    fontWeight: "900",
  },
  shortLine: {
    width: 1,
    height: 13,
    backgroundColor: "rgba(37,99,235,0.35)",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 38,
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
  flatSection: {
    marginBottom: 18,
  },
  sectionTitle: {
    color: "#081534",
    fontSize: 13,
    fontWeight: "900",
    marginBottom: 7,
  },
  infoMain: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
  },
  infoSub: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  choiceLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 7,
    marginBottom: 10,
  },
  choiceText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "900",
  },
  choiceTextActive: {
    color: "#2563eb",
    textDecorationLine: "underline",
  },
  slash: {
    color: "#94a3b8",
    fontSize: 13,
    fontWeight: "900",
  },
  midLine: {
    width: 1,
    height: 17,
    backgroundColor: "rgba(37,99,235,0.35)",
    marginHorizontal: 4,
  },
  input: {
    height: 38,
    backgroundColor: "rgba(255,255,255,0.58)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingHorizontal: 14,
    color: "#111827",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
  },
  itemRow: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.25)",
  },
  itemImage: {
    width: 74,
    height: 74,
    borderRadius: 15,
    backgroundColor: "#dbeafe",
  },
  itemImageFallback: {
    width: 74,
    height: 74,
    borderRadius: 15,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
  },
  itemImageFallbackText: {
    color: "#3556a8",
    fontWeight: "900",
    fontSize: 11,
  },
  itemInfo: {
    flex: 1,
    justifyContent: "center",
  },
  itemTitle: {
    color: "#081534",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 4,
  },
  itemMeta: {
    color: "#526484",
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 3,
  },
  itemTotal: {
    color: "#2563eb",
    fontSize: 13,
    fontWeight: "900",
    marginTop: 2,
  },
  totalPlain: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(147,197,253,0.25)",
    marginBottom: 8,
  },
  totalLabel: {
    color: "#526484",
    fontWeight: "900",
  },
  finalTotal: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 18,
  },
  placeButton: {
    backgroundColor: "#2563eb",
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  placeButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 14,
  },
  textBackButton: {
    alignItems: "center",
    paddingVertical: 16,
  },
  textBackButtonText: {
    color: "#2563eb",
    fontWeight: "900",
    fontSize: 13,
  },
  primaryButton: {
    backgroundColor: "#2563eb",
    borderRadius: 999,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 14,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 10,
    textAlign: "center",
  },
  errorBox: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.92)",
    borderRadius: 18,
    padding: 14,
  },
  errorText: {
    color: "#7f1d1d",
    lineHeight: 20,
    fontWeight: "700",
  },
});