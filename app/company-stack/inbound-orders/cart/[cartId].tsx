// app/company-stack/.../cart/[cartId].tsx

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
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  createPayment,
  processWalletPayment,
  startCardPayment,
} from "../../../../src/lib/payments";
import * as WebBrowser from "expo-web-browser";
import { supabase } from "../../../../src/lib/supabase";

const PRODUCT_BUCKET = "marketplace-products";

type CartRow = {
  id: string;
  company_id: string;
  supplier_user_id: string;
  supplier_profile_id?: string | null;
  status?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type CartItemRow = {
  id: string;
  cart_id: string;
  product_id: string;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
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
  currency?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  image_path?: string | null;
  is_cover?: boolean | null;
  position?: number | null;
  created_at?: string | null;
};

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

type CartDisplayItem = {
  cartItemId: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  currency: string;
  productTitle: string;
  productDescription: string;
  productCategory: string;
  imageUrl: string;
};

type PaymentMethod = "card" | "cash" | "wallet";
type FulfillmentType = "delivery" | "pickup";

function normalizeCurrency(value?: string | null) {
  const v = String(value || "").trim().toUpperCase();
  if (v === "US") return "USD";
  return v || "USD";
}

function resolveImageUrl(path?: string | null, updatedAt?: string | null) {
  if (!path) return "";

  const cleanPath = String(path).trim();
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    const version = updatedAt ? encodeURIComponent(updatedAt) : encodeURIComponent(cleanPath);
    return `${cleanPath}${cleanPath.includes("?") ? "&" : "?"}v=${version}`;
  }

  const normalized = cleanPath.replace(/^\/+/, "");
  if (!normalized) return "";

  const { data } = supabase.storage.from(PRODUCT_BUCKET).getPublicUrl(normalized);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt ? encodeURIComponent(updatedAt) : encodeURIComponent(normalized);
  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function getMoney(value?: number | string | null, currency?: string | null) {
  const num = Number(value || 0);
  const code = normalizeCurrency(currency || "USD");
  return `${code} ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
}

export default function InboundOrderCartScreen() {
  const params = useLocalSearchParams<{
    cartId?: string | string[];
    supplierUserId?: string | string[];
    supplierProfileId?: string | string[];
    supplierName?: string | string[];
  }>();

  const cartId = Array.isArray(params.cartId) ? params.cartId[0] : params.cartId;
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
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [cart, setCart] = useState<CartRow | null>(null);
  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [items, setItems] = useState<CartDisplayItem[]>([]);
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>({});

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("card");
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>("delivery");

  const [deliveryName, setDeliveryName] = useState("Company Delivery");
  const [deliveryPhone, setDeliveryPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryCity, setDeliveryCity] = useState("");
  const [deliveryCountry, setDeliveryCountry] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");

  const supplierTitle =
    sellerProfile?.store_name ||
    sellerProfile?.display_name ||
    supplierNameParam ||
    "Supplier Cart";

  const orderCurrency = normalizeCurrency(items[0]?.currency || "USD");

  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + item.lineTotal, 0);
  }, [items]);

  const totalItems = useMemo(() => {
    return items.reduce((sum, item) => sum + item.quantity, 0);
  }, [items]);

  const loadData = useCallback(async () => {
    if (!cartId) {
      setErrorText("Missing cart id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: cartRow, error: cartError } = await supabase
        .from("inbound_order_carts")
        .select("id, company_id, supplier_user_id, supplier_profile_id, status, created_by, created_at, updated_at")
        .eq("id", cartId)
        .maybeSingle();

      if (cartError) throw new Error(cartError.message);

      const safeCart = (cartRow as CartRow | null) || null;

      if (!safeCart) {
        setCart(null);
        setItems([]);
        setSellerProfile(null);
        setErrorText("Cart not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCart(safeCart);

      let foundSellerProfile: SellerProfileRow | null = null;

      const sellerProfileIdToUse = supplierProfileIdParam || safeCart.supplier_profile_id || null;
      const supplierUserIdToUse = supplierUserIdParam || safeCart.supplier_user_id || "";

      if (sellerProfileIdToUse) {
        const { data, error } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .eq("id", sellerProfileIdToUse)
          .maybeSingle();

        if (error) throw new Error(error.message);
        foundSellerProfile = (data as SellerProfileRow | null) || null;
      }

      if (!foundSellerProfile && supplierUserIdToUse) {
        const { data, error } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .eq("user_id", supplierUserIdToUse)
          .maybeSingle();

        if (error) throw new Error(error.message);
        foundSellerProfile = (data as SellerProfileRow | null) || null;
      }

      setSellerProfile(foundSellerProfile);

      const { data: cartItemRows, error: cartItemsError } = await supabase
        .from("inbound_order_cart_items")
        .select("id, cart_id, product_id, quantity, unit_price, created_at, updated_at")
        .eq("cart_id", cartId)
        .order("created_at", { ascending: true });

      if (cartItemsError) throw new Error(cartItemsError.message);

      const safeCartItems = (cartItemRows as CartItemRow[]) ?? [];

      if (safeCartItems.length === 0) {
        setItems([]);
        setQuantityDrafts({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const productIds = safeCartItems.map((item) => item.product_id).filter(Boolean);

      const { data: productRows, error: productsError } = await supabase
        .from("marketplace_products")
        .select("id, seller_id, album_id, title, description, price, currency, image_path, status, visibility, category, updated_at, created_at")
        .in("id", productIds);

      if (productsError) throw new Error(productsError.message);

      const productMap = new Map<string, ProductRow>();
      for (const row of (productRows as ProductRow[]) ?? []) {
        productMap.set(row.id, row);
      }

      const { data: imageRows, error: imageError } = await supabase
        .from("marketplace_product_images")
        .select("id, product_id, image_path, is_cover, position, created_at")
        .in("product_id", productIds)
        .order("is_cover", { ascending: false })
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });

      if (imageError) throw new Error(imageError.message);

      const imageMap = new Map<string, ProductImageRow>();
      for (const row of (imageRows as ProductImageRow[]) ?? []) {
        if (!imageMap.has(row.product_id)) imageMap.set(row.product_id, row);
      }

      const displayItems: CartDisplayItem[] = safeCartItems.map((item) => {
        const product = productMap.get(item.product_id);
        const quantity = Number(item.quantity || 0);
        const unitPrice = Number(item.unit_price || product?.price || 0);
        const firstImage = imageMap.get(item.product_id);

        const imageUrl = firstImage?.image_path
          ? resolveImageUrl(firstImage.image_path, firstImage.created_at || null)
          : resolveImageUrl(product?.image_path || "", product?.updated_at || product?.created_at || null);

        return {
          cartItemId: item.id,
          productId: item.product_id,
          quantity,
          unitPrice,
          lineTotal: quantity * unitPrice,
          productTitle: product?.title || "Untitled Product",
          productDescription: product?.description || "",
          productCategory: product?.category || "",
          imageUrl,
          currency: normalizeCurrency(product?.currency || "USD"),
        };
      });

      const nextDrafts: Record<string, string> = {};
      for (const item of displayItems) nextDrafts[item.cartItemId] = String(item.quantity);

      setItems(displayItems);
      setQuantityDrafts(nextDrafts);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load cart.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [cartId, supplierProfileIdParam, supplierUserIdParam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const removeItem = useCallback(
    async (cartItemId: string) => {
      try {
        setSaving(true);

        const { error } = await supabase
          .from("inbound_order_cart_items")
          .delete()
          .eq("id", cartItemId);

        if (error) throw new Error(error.message);

        await loadData();
      } catch (err: any) {
        Alert.alert("Remove failed", err?.message || "Could not remove product.");
      } finally {
        setSaving(false);
      }
    },
    [loadData]
  );

  const updateQuantity = useCallback(
    async (cartItemId: string, nextQuantity: number) => {
      if (nextQuantity <= 0) {
        await removeItem(cartItemId);
        return;
      }

      try {
        setSaving(true);

        const { error } = await supabase
          .from("inbound_order_cart_items")
          .update({
            quantity: nextQuantity,
            updated_at: new Date().toISOString(),
          })
          .eq("id", cartItemId);

        if (error) throw new Error(error.message);

        await loadData();
      } catch (err: any) {
        Alert.alert("Update failed", err?.message || "Could not update quantity.");
      } finally {
        setSaving(false);
      }
    },
    [loadData, removeItem]
  );

  const commitQuantityDraft = useCallback(
    async (cartItemId: string, fallbackQuantity: number) => {
      const raw = quantityDrafts[cartItemId] || "";
      const cleaned = raw.replace(/[^0-9]/g, "");
      const nextQuantity = Number(cleaned || fallbackQuantity || 1);
      if (!Number.isFinite(nextQuantity)) return;
      await updateQuantity(cartItemId, nextQuantity);
    },
    [quantityDrafts, updateQuantity]
  );

  const createOrder = useCallback(async () => {
    if (!cart) {
      Alert.alert("Missing cart", "Cart not found.");
      return;
    }

    if (items.length === 0) {
      Alert.alert("Empty cart", "Add products first.");
      return;
    }

    if (fulfillmentType === "delivery" && !deliveryAddress.trim()) {
      Alert.alert("Delivery address needed", "Please enter where this company order must be delivered.");
      return;
    }

    try {
      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw new Error(authError.message);

      const uid = authData.user?.id || null;
      if (!uid) throw new Error("No logged in user found.");

      const orderStatus =
        paymentMethod === "wallet"
          ? "pending_wallet_payment"
          : paymentMethod === "cash"
          ? "pending_cash"
          : "pending_card_payment";

      const { data: orderRow, error: orderError } = await supabase
        .from("inbound_orders")
        .insert({
          company_id: cart.company_id,
          supplier_user_id: cart.supplier_user_id,
          supplier_profile_id: cart.supplier_profile_id || sellerProfile?.id || null,
          cart_id: cart.id,
          status: orderStatus,
          payment_status: "pending",
          order_total: subtotal,
          currency: orderCurrency,
          created_by: uid,
          payment_method: paymentMethod,
          fulfillment_type: fulfillmentType,
          delivery_name: fulfillmentType === "delivery" ? deliveryName.trim() || "Company Delivery" : null,
          delivery_phone: fulfillmentType === "delivery" ? deliveryPhone.trim() || null : null,
          delivery_address: fulfillmentType === "delivery" ? deliveryAddress.trim() : null,
          delivery_city: fulfillmentType === "delivery" ? deliveryCity.trim() || null : null,
          delivery_country: fulfillmentType === "delivery" ? deliveryCountry.trim() || null : null,
          delivery_note: deliveryNote.trim() || null,
        })
        .select("id")
        .single();

      if (orderError) throw new Error(orderError.message);

      for (const item of items) {
        const { error: itemError } = await supabase.from("inbound_order_items").insert({
          order_id: orderRow.id,
          product_id: item.productId,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          line_total: item.lineTotal,
          currency: item.currency,
        });

        if (itemError) throw new Error(itemError.message);
      }

      const payment = await createPayment({
        company_id: cart.company_id,

        payer_type: "company",
        payer_company_id: cart.company_id,
        payer_user_id: uid,

        receiver_type: "individual",
        receiver_user_id: cart.supplier_user_id,
        receiver_company_id: null,
        receiver_payment_account_id: cart.supplier_profile_id || sellerProfile?.id || null,

        amount: subtotal,
        currency: orderCurrency,

        payment_purpose: "supplier_order",
        reference_table: "inbound_orders",
        reference_id: orderRow.id,

        payment_method: paymentMethod,

        title: `Supplier order - ${supplierTitle}`,
        description: `Inbound supplier order from company to ${supplierTitle}`,
      });

      await supabase
        .from("inbound_orders")
        .update({
          payment_id: payment.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", orderRow.id);

      await supabase
        .from("inbound_order_carts")
        .update({
          status: "submitted",
          updated_at: new Date().toISOString(),
        })
        .eq("id", cart.id);

      if (paymentMethod === "wallet") {
  const payResult = await processWalletPayment(payment.id);

  if (!payResult?.success) {
    throw new Error(payResult?.error || "Wallet payment failed.");
  }
}

if (paymentMethod === "card") {
  const cardResult = await startCardPayment(payment.id);

  if (!cardResult?.checkout_url) {
    throw new Error("Could not start card payment.");
  }

  await WebBrowser.openBrowserAsync(cardResult.checkout_url);

  Alert.alert(
    "Card payment started",
    "Complete the payment in Stripe.",
    [
      {
        text: "OK",
        onPress: () =>
          router.replace("/company-stack/inbound-orders"),
      },
    ]
  );

  return;
}

const message =
  paymentMethod === "wallet"
    ? "Payment successful."
    : paymentMethod === "cash"
    ? "Order created. Cash payment is pending."
    : "Card payment started.";

Alert.alert("Order created", message, [
        {
          text: "OK",
          onPress: () => router.replace("/company-stack/inbound-orders"),
        },
      ]);
    } catch (err: any) {
      Alert.alert("Order failed", err?.message || "Could not create order.");
    } finally {
      setSaving(false);
    }
  }, [
    cart,
    sellerProfile,
    items,
    subtotal,
    orderCurrency,
    paymentMethod,
    fulfillmentType,
    deliveryName,
    deliveryPhone,
    deliveryAddress,
    deliveryCity,
    deliveryCountry,
    deliveryNote,
    supplierTitle,
  ]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading cart...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const paymentLabel =
    paymentMethod === "wallet" ? "Wallet selected" : paymentMethod === "cash" ? "Cash selected" : "Card selected";

  const buttonLabel =
    paymentMethod === "wallet"
      ? "Pay With Wallet"
      : paymentMethod === "cash"
      ? "Create Cash Payment"
      : "Create Card Payment";

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/inbound-orders");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <Text style={styles.topTitle}>Supplier Cart</Text>
        <View style={styles.topRightSpace} />
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.softCircleOne} />
        <View style={styles.softCircleTwo} />

        <View style={styles.headerLine}>
          <Text style={styles.supplierName} numberOfLines={1}>{supplierTitle}</Text>

          <View style={styles.statsLine}>
            <Text style={styles.statText}>{items.length} lines</Text>
            <Text style={styles.statDot}>•</Text>
            <Text style={styles.statText}>{totalItems} items</Text>
          </View>
        </View>

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>Cart Items</Text>

        {items.length === 0 ? (
          <Text style={styles.emptyText}>No products in this cart yet.</Text>
        ) : (
          items.map((item, index) => (
            <View
              key={item.cartItemId}
              style={[styles.itemRow, index === items.length - 1 && { borderBottomWidth: 0 }]}
            >
              {item.imageUrl ? (
                <Image source={{ uri: item.imageUrl }} style={styles.itemImage} resizeMode="cover" />
              ) : (
                <View style={styles.itemFallback}>
                  <Text style={styles.itemFallbackText}>IMG</Text>
                </View>
              )}

              <View style={styles.itemContent}>
                <Text style={styles.itemTitle} numberOfLines={2}>{item.productTitle}</Text>
                <Text style={styles.itemMeta} numberOfLines={1}>{item.productCategory || "No category"}</Text>

                <View style={styles.priceLine}>
                  <Text style={styles.itemMeta}>Unit {getMoney(item.unitPrice, item.currency)}</Text>
                  <Text style={styles.itemTotal}>{getMoney(item.lineTotal, item.currency)}</Text>
                </View>

                <View style={styles.qtyRow}>
                  <Pressable
                    onPress={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                    style={styles.qtyButton}
                    disabled={saving}
                  >
                    <Text style={styles.qtyButtonText}>−</Text>
                  </Pressable>

                  <TextInput
                    value={quantityDrafts[item.cartItemId] ?? String(item.quantity)}
                    onChangeText={(text) => {
                      const cleaned = text.replace(/[^0-9]/g, "");
                      setQuantityDrafts((prev) => ({ ...prev, [item.cartItemId]: cleaned }));
                    }}
                    onBlur={() => commitQuantityDraft(item.cartItemId, item.quantity)}
                    keyboardType="number-pad"
                    selectTextOnFocus
                    style={styles.qtyInput}
                  />

                  <Pressable
                    onPress={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                    style={styles.qtyButton}
                    disabled={saving}
                  >
                    <Text style={styles.qtyButtonText}>＋</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => removeItem(item.cartItemId)}
                    style={styles.removeButton}
                    disabled={saving}
                  >
                    <Text style={styles.removeButtonText}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ))
        )}

        <View style={styles.divider} />

        <View style={styles.inlineChoiceRow}>
          <View style={styles.inlineSide}>
            <Pressable onPress={() => setPaymentMethod("card")}>
              <Text style={[styles.inlineChoiceText, paymentMethod === "card" && styles.inlineChoiceActive]}>
                Card
              </Text>
            </Pressable>

            <Text style={styles.slashText}>/</Text>

            <Pressable onPress={() => setPaymentMethod("cash")}>
              <Text style={[styles.inlineChoiceText, paymentMethod === "cash" && styles.inlineChoiceActive]}>
                Cash
              </Text>
            </Pressable>

            <Text style={styles.slashText}>/</Text>

            <Pressable onPress={() => setPaymentMethod("wallet")}>
              <Text style={[styles.inlineChoiceText, paymentMethod === "wallet" && styles.inlineChoiceActive]}>
                Wallet
              </Text>
            </Pressable>
          </View>

          <View style={styles.verticalDivider} />

          <View style={styles.inlineSide}>
            <Pressable onPress={() => setFulfillmentType("delivery")}>
              <Text style={[styles.inlineChoiceText, fulfillmentType === "delivery" && styles.inlineChoiceActive]}>
                Delivery
              </Text>
            </Pressable>

            <Text style={styles.slashText}>/</Text>

            <Pressable onPress={() => setFulfillmentType("pickup")}>
              <Text style={[styles.inlineChoiceText, fulfillmentType === "pickup" && styles.inlineChoiceActive]}>
                Pickup
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.activeStatusRow}>
          <Text style={styles.activeStatusText}>Payment: {paymentLabel}</Text>
          <Text style={styles.activeStatusDot}>•</Text>
          <Text style={styles.activeStatusText}>
            Receive: {fulfillmentType === "delivery" ? "Delivery active" : "Pickup active"}
          </Text>
        </View>

        {fulfillmentType === "delivery" ? (
          <View style={styles.formArea}>
            <TextInput value={deliveryName} onChangeText={setDeliveryName} placeholder="Receiver name" placeholderTextColor="#94a3b8" style={styles.input} />
            <TextInput value={deliveryPhone} onChangeText={setDeliveryPhone} placeholder="Receiver phone" placeholderTextColor="#94a3b8" keyboardType="phone-pad" style={styles.input} />
            <TextInput value={deliveryAddress} onChangeText={setDeliveryAddress} placeholder="Delivery address" placeholderTextColor="#94a3b8" multiline style={[styles.input, styles.tallInput]} />
            <TextInput value={deliveryCity} onChangeText={setDeliveryCity} placeholder="City" placeholderTextColor="#94a3b8" style={styles.input} />
            <TextInput value={deliveryCountry} onChangeText={setDeliveryCountry} placeholder="Country" placeholderTextColor="#94a3b8" style={styles.input} />
          </View>
        ) : (
          <Text style={styles.pickupHint}>Pickup selected. No delivery address is needed.</Text>
        )}

        <TextInput
          value={deliveryNote}
          onChangeText={setDeliveryNote}
          placeholder="Order note"
          placeholderTextColor="#94a3b8"
          multiline
          style={[styles.input, styles.noteInput]}
        />

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>Summary</Text>

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Supplier</Text>
          <Text style={styles.summaryValue} numberOfLines={1}>{supplierTitle}</Text>
        </View>

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Total items</Text>
          <Text style={styles.summaryValue}>{totalItems}</Text>
        </View>

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Subtotal</Text>
          <Text style={styles.summaryTotal}>{getMoney(subtotal, orderCurrency)}</Text>
        </View>

        <Pressable
          onPress={createOrder}
          disabled={saving || items.length === 0}
          style={[styles.primaryButton, (saving || items.length === 0) && { opacity: 0.65 }]}
        >
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>{buttonLabel}</Text>}
        </Pressable>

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
  safeArea: { flex: 1, backgroundColor: "#eef7ff" },
  topBar: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#eef7ff",
  },
  topTitle: { color: "#0f172a", fontSize: 13, fontWeight: "900", textAlign: "center" },
  topRightSpace: { width: 38 },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: { color: "#0f172a", fontSize: 30, fontWeight: "700", marginTop: -3 },
  container: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 34 },
  centerBox: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  loadingText: { marginTop: 10, color: "#64748b", fontWeight: "700" },
  softCircleOne: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "rgba(147,197,253,0.34)",
    top: -38,
    right: -55,
  },
  softCircleTwo: {
    position: "absolute",
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "rgba(59,130,246,0.13)",
    top: 95,
    left: -48,
  },
  headerLine: { paddingTop: 8, paddingBottom: 8 },
  supplierName: { color: "#0f172a", fontSize: 23, fontWeight: "900" },
  statsLine: { marginTop: 4, flexDirection: "row", alignItems: "center", gap: 7 },
  statText: { color: "#64748b", fontSize: 12, fontWeight: "800" },
  statDot: { color: "#2563eb", fontWeight: "900" },
  divider: { height: 1, backgroundColor: "rgba(148,163,184,0.35)", marginVertical: 14 },
  sectionTitle: { color: "#0f172a", fontSize: 13, fontWeight: "900", marginBottom: 10 },
  emptyText: { color: "#64748b", lineHeight: 20, fontSize: 12, fontWeight: "700" },
  itemRow: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.25)",
  },
  itemImage: { width: 72, height: 72, borderRadius: 14, backgroundColor: "#dbeafe" },
  itemFallback: {
    width: 72,
    height: 72,
    borderRadius: 14,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
  },
  itemFallbackText: { color: "#2563eb", fontWeight: "900" },
  itemContent: { flex: 1 },
  itemTitle: {
    color: "#0f172a",
    fontWeight: "900",
    fontSize: 14,
    lineHeight: 18,
    marginBottom: 3,
  },
  itemMeta: { color: "#64748b", fontSize: 12, marginBottom: 3, fontWeight: "700" },
  priceLine: { flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "center" },
  itemTotal: { color: "#2563eb", fontSize: 13, marginBottom: 3, fontWeight: "900" },
  qtyRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7, marginTop: 6 },
  qtyButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#2563eb",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyButtonText: { color: "#ffffff", fontSize: 16, fontWeight: "900" },
  qtyInput: {
    minWidth: 54,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(37,99,235,0.35)",
    backgroundColor: "rgba(255,255,255,0.95)",
    textAlign: "center",
    color: "#0f172a",
    fontWeight: "900",
    paddingHorizontal: 8,
    paddingVertical: 0,
  },
  removeButton: {
    height: 30,
    borderRadius: 15,
    paddingHorizontal: 12,
    backgroundColor: "rgba(254,226,226,0.85)",
    alignItems: "center",
    justifyContent: "center",
  },
  removeButtonText: { color: "#b91c1c", fontWeight: "900", fontSize: 12 },
  inlineChoiceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 4,
  },
  inlineSide: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  inlineChoiceText: { color: "#64748b", fontSize: 14, fontWeight: "900" },
  inlineChoiceActive: { color: "#2563eb" },
  slashText: { color: "#94a3b8", fontSize: 15, fontWeight: "900" },
  verticalDivider: { width: 1, height: 26, borderRadius: 1, backgroundColor: "rgba(37,99,235,0.35)" },
  activeStatusRow: {
    marginTop: 8,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    flexWrap: "wrap",
  },
  activeStatusText: { color: "#64748b", fontSize: 11, fontWeight: "800" },
  activeStatusDot: { color: "#2563eb", fontSize: 11, fontWeight: "900" },
  formArea: { marginTop: 12 },
  input: {
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.75)",
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 11,
    color: "#0f172a",
    fontWeight: "700",
    marginBottom: 10,
  },
  tallInput: { minHeight: 70, textAlignVertical: "top" },
  noteInput: { marginTop: 12, minHeight: 62, textAlignVertical: "top" },
  pickupHint: { marginTop: 12, color: "#64748b", fontSize: 12, lineHeight: 18, fontWeight: "700" },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 8 },
  summaryLabel: { color: "#64748b", fontSize: 13, fontWeight: "800" },
  summaryValue: { flex: 1, textAlign: "right", color: "#0f172a", fontSize: 13, fontWeight: "900" },
  summaryTotal: { color: "#2563eb", fontSize: 16, fontWeight: "900" },
  primaryButton: {
    marginTop: 14,
    backgroundColor: "#2563eb",
    borderRadius: 22,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#2563eb",
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  primaryButtonText: { color: "#ffffff", fontWeight: "900", fontSize: 15 },
  errorBox: { marginTop: 16, borderWidth: 1, borderColor: "#fecaca", backgroundColor: "#fef2f2", borderRadius: 18, padding: 14 },
  errorTitle: { color: "#b91c1c", fontWeight: "900", marginBottom: 5 },
  errorText: { color: "#7f1d1d", lineHeight: 20, fontSize: 12 },
});