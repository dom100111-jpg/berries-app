import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";
import { createPayment, startCardPayment } from "../../src/lib/payments";

const PRODUCT_IMAGES_BUCKET = "product-images";

type PublicCartItemRow = {
  id: string;
  user_id: string;
  buyer_profile_id?: string | null;
  company_id?: string | null;
  product_id: string;
  quantity?: number | null;
  price_at_time?: number | string | null;
  currency?: string | null;
  source_type?: string | null;
  order_kind?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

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
};

type CompanyRow = {
  id: string;
  name: string;
  code?: string | null;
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

type BuyerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
};

type CartDisplayRow = {
  cart: PublicCartItemRow;
  product: WorkProductRow | null;
  company: CompanyRow | null;
};

function formatMoney(value?: number | string | null, currency?: string | null) {
  if (value === null || value === undefined) return "—";

  const numeric = Number(value);

  if (!Number.isFinite(numeric)) {
    return `${currency || "SZL"} ${String(value)}`;
  }

  return `${currency || "SZL"} ${numeric.toFixed(2)}`;
}

function getProductTitle(product?: WorkProductRow | null) {
  if (!product) return "Unnamed Product";

  return (
    product.product_name ||
    product.name ||
    product.title ||
    product.item_name ||
    "Unnamed Product"
  );
}

function buildPublicOrderNumber(index: number) {
  return `IND-${Date.now()}-${index + 1}-${Math.floor(Math.random() * 1000)}`;
}

function getProductImageUrl(path?: string | null, createdAt?: string | null) {
  if (!path) return "";

  const trimmed = String(path).trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }

  const cleanPath = trimmed.replace(/^\/+/, "");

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

export default function PublicCartScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [rows, setRows] = useState<CartDisplayRow[]>([]);
  const [userId, setUserId] = useState<string | null>(null);

  const [productImageById, setProductImageById] = useState<
    Record<string, ProductImageRow>
  >({});

  const [paymentMethod, setPaymentMethod] = useState<"card" | "cash">("card");
  const [orderType, setOrderType] = useState<"pickup" | "delivery">("pickup");

  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [pickupNote, setPickupNote] = useState("");

  const deliveryFee = useMemo(() => {
    if (orderType === "delivery") return 0;
    return 0;
  }, [orderType]);

  const subtotal = useMemo(() => {
    return rows.reduce((sum, row) => {
      const qty = Number(row.cart.quantity || 0);
      const price = Number(row.cart.price_at_time || 0);
      return sum + qty * price;
    }, 0);
  }, [rows]);

  const totalAmount = useMemo(() => {
    return subtotal + deliveryFee;
  }, [subtotal, deliveryFee]);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        setErrorText("Please login first.");
        setLoading(false);
        return;
      }

      setUserId(user.id);

      const { data: cartRows, error: cartError } = await supabase
        .from("public_cart_items")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (cartError) {
        setErrorText(cartError.message);
        setLoading(false);
        return;
      }

      const safeCartRows = (cartRows as PublicCartItemRow[]) ?? [];

      if (safeCartRows.length === 0) {
        setRows([]);
        setLoading(false);
        return;
      }

      const productIds = [
        ...new Set(safeCartRows.map((item) => item.product_id).filter(Boolean)),
      ];

      const { data: productRows } = await supabase
        .from("work_products")
        .select("*")
        .in("id", productIds);

      const productMap = new Map<string, WorkProductRow>();

      for (const item of (productRows as WorkProductRow[]) ?? []) {
        productMap.set(item.id, item);
      }

      const { data: imageRows } = await supabase
        .from("work_product_images")
        .select("*")
        .in("product_id", productIds)
        .order("is_cover", { ascending: false });

      const imageMap: Record<string, ProductImageRow> = {};

      for (const img of (imageRows as ProductImageRow[]) ?? []) {
        if (!img.product_id || !img.image_path) continue;
        if (!imageMap[img.product_id]) imageMap[img.product_id] = img;
      }

      setProductImageById(imageMap);

      const companyIds = [
        ...new Set(
          safeCartRows
            .map(
              (cart) =>
                cart.company_id ||
                productMap.get(cart.product_id)?.company_id ||
                null
            )
            .filter(Boolean)
        ),
      ];

      const companyMap = new Map<string, CompanyRow>();

      if (companyIds.length > 0) {
        const { data: companies } = await supabase
          .from("companies")
          .select("id, name, code")
          .in("id", companyIds);

        for (const item of (companies as CompanyRow[]) ?? []) {
          companyMap.set(item.id, item);
        }
      }

      const displayRows: CartDisplayRow[] = safeCartRows.map((cart) => {
        const product = productMap.get(cart.product_id) || null;
        const companyId = cart.company_id || product?.company_id || null;

        return {
          cart,
          product,
          company: companyId ? companyMap.get(companyId) || null : null,
        };
      });

      setRows(displayRows);
    } catch (err: any) {
      setErrorText(err?.message || "Something went wrong.");
    } finally {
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

  const updateQuantity = async (cartId: string, nextQuantity: number) => {
    if (nextQuantity <= 0) {
      await removeItem(cartId);
      return;
    }

    try {
      setActionLoading(true);

      const { error } = await supabase
        .from("public_cart_items")
        .update({
          quantity: nextQuantity,
          updated_at: new Date().toISOString(),
        })
        .eq("id", cartId);

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      await loadData();
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update quantity.");
    } finally {
      setActionLoading(false);
    }
  };

  const removeItem = async (cartId: string) => {
    try {
      setActionLoading(true);

      const { error } = await supabase
        .from("public_cart_items")
        .delete()
        .eq("id", cartId);

      if (error) {
        Alert.alert("Remove failed", error.message);
        return;
      }

      await loadData();
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not remove item.");
    } finally {
      setActionLoading(false);
    }
  };

  const placeOrder = async (method: "cash" | "card") => {
    if (!userId) {
      Alert.alert("Login required");
      return;
    }

    if (rows.length === 0) {
      Alert.alert("Cart empty");
      return;
    }

    if (method === "card" && rows.length > 1) {
      Alert.alert(
        "One card payment at a time",
        "For card payment, please pay one cart item at a time for now. Cash can still place multiple orders."
      );
      return;
    }

    if (orderType === "delivery" && !deliveryAddress.trim()) {
      Alert.alert("Please enter delivery address");
      return;
    }

    try {
      setActionLoading(true);

      const { data: buyerRow } = await supabase
        .from("buyer_profiles")
        .select("id, user_id, display_name")
        .eq("user_id", userId)
        .maybeSingle();

      if (!buyerRow) {
        Alert.alert("Create buyer profile first");
        return;
      }

      const buyer = buyerRow as BuyerProfileRow;
      const now = new Date().toISOString();

      for (let index = 0; index < rows.length; index++) {
        const row = rows[index];

        const quantity = Number(row.cart.quantity || 1);
        const unitPrice = Number(row.cart.price_at_time || row.product?.price || 0);
        const subtotalAmount = quantity * unitPrice;
        const total = subtotalAmount + deliveryFee;
        const companyId = row.cart.company_id || row.product?.company_id || null;
        const currency = row.cart.currency || row.product?.currency || "SZL";

        if (!companyId) throw new Error("Missing company ID.");

        const orderNumber = buildPublicOrderNumber(index);

        const { data: insertedOrder, error: orderError } = await supabase
          .from("public_orders")
          .insert({
            user_id: userId,
            buyer_profile_id: buyer.id,
            company_id: companyId,
            product_id: row.cart.product_id,
            product_title: getProductTitle(row.product),
            quantity,
            price_at_time: unitPrice,
            subtotal: subtotalAmount,
            delivery_fee: orderType === "delivery" ? deliveryFee : 0,
            pickup_fee: 0,
            total_amount: total,
            currency,
            order_status: method === "card" ? "pending_payment" : "pending_cash",
            payment_status: method === "card" ? "processing" : "cash_pending",
            payment_method: method,
            source_type: "company_public",
            order_kind: "IND",
            order_number: orderNumber,
            order_type: orderType,
            delivery_address:
              orderType === "delivery" ? deliveryAddress.trim() : null,
            pickup_note: orderType === "pickup" ? pickupNote.trim() : null,
            created_by: userId,
            created_at: now,
            updated_at: now,
          })
          .select()
          .single();

        if (orderError) throw orderError;

        if (method === "card") {
          const payment = await createPayment({
            company_id: companyId,
            payer_type: "individual",
            payer_user_id: userId,
            receiver_type: "company",
            receiver_company_id: companyId,
            amount: total,
            currency,
            payment_purpose: "marketplace_order",
            reference_table: "public_orders",
            reference_id: insertedOrder.id,
            payment_method: "card",
            title: getProductTitle(row.product),
            description: "Company marketplace public product payment",
          });

          const checkout = await startCardPayment(payment.id);

          if (!checkout?.checkout_url) {
            throw new Error("Stripe checkout link was not created.");
          }

          await supabase.from("public_cart_items").delete().eq("id", row.cart.id);
          setRows([]);

          await Linking.openURL(checkout.checkout_url);
          return;
        }
      }

      if (method === "cash") {
        const cartIds = rows.map((row) => row.cart.id);
        await supabase.from("public_cart_items").delete().in("id", cartIds);
        setRows([]);

        Alert.alert("Success", "Cash order placed successfully.", [
          {
            text: "Orders",
            onPress: () => router.replace("/marketplace/public-orders"),
          },
        ]);
      }
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not complete payment.");
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={{ flex: 1 }}>
            <View style={styles.stickyTop}>
              <View style={styles.topRow}>
                <Pressable
                  onPress={() => router.replace("/marketplace/company-market")}
                >
                  <Text style={styles.backText}>‹</Text>
                </Pressable>

                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>Buyer Cart</Text>

                  <Text style={styles.subTitle}>
                    {rows.length} item{rows.length === 1 ? "" : "s"}
                  </Text>
                </View>

                <Pressable onPress={() => router.push("/marketplace/public-orders")}>
                  <Text style={styles.orderText}>Orders</Text>
                </Pressable>
              </View>

              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>SZL {totalAmount.toFixed(2)}</Text>
              </View>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
              }
              contentContainerStyle={{ paddingBottom: 180 }}
            >
              {rows.map((row) => {
                const title = getProductTitle(row.product);
                const quantity = Number(row.cart.quantity || 1);
                const image = productImageById[row.cart.product_id];
                const imageUrl = getProductImageUrl(
                  image?.image_path,
                  image?.created_at
                );

                return (
                  <View key={row.cart.id} style={styles.itemRow}>
                    {imageUrl ? (
                      <Image source={{ uri: imageUrl }} style={styles.productImage} />
                    ) : (
                      <View style={styles.productImage} />
                    )}

                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.productTitle}>
                        {title}
                      </Text>

                      <Text style={styles.companyText}>
                        {row.company?.name || "Company"}
                      </Text>

                      <Text style={styles.priceText}>
                        {formatMoney(
                          Number(row.cart.price_at_time || 0) * quantity,
                          row.cart.currency
                        )}
                      </Text>

                      <View style={styles.quantityRow}>
                        <Pressable
                          onPress={() => updateQuantity(row.cart.id, quantity - 1)}
                        >
                          <Text style={styles.qtyBtn}>−</Text>
                        </Pressable>

                        <Text style={styles.qtyText}>{quantity}</Text>

                        <Pressable
                          onPress={() => updateQuantity(row.cart.id, quantity + 1)}
                        >
                          <Text style={styles.qtyBtn}>+</Text>
                        </Pressable>

                        <Pressable
                          onPress={() => removeItem(row.cart.id)}
                          style={{ marginLeft: 18 }}
                        >
                          <Text style={styles.removeText}>Remove</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                );
              })}

              <View style={styles.line} />

              <View style={styles.choiceRow}>
                <View style={styles.choiceGroup}>
                  <Pressable onPress={() => setPaymentMethod("card")}>
                    <Text
                      style={[
                        styles.choiceText,
                        paymentMethod === "card" && styles.choiceTextActive,
                      ]}
                    >
                      Card
                    </Text>
                  </Pressable>

                  <Text style={styles.slash}>/</Text>

                  <Pressable onPress={() => setPaymentMethod("cash")}>
                    <Text
                      style={[
                        styles.choiceText,
                        paymentMethod === "cash" && styles.choiceTextActive,
                      ]}
                    >
                      Cash
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.verticalLine} />

                <View style={styles.choiceGroup}>
                  <Pressable onPress={() => setOrderType("pickup")}>
                    <Text
                      style={[
                        styles.choiceText,
                        orderType === "pickup" && styles.choiceTextActive,
                      ]}
                    >
                      Pickup
                    </Text>
                  </Pressable>

                  <Text style={styles.slash}>/</Text>

                  <Pressable onPress={() => setOrderType("delivery")}>
                    <Text
                      style={[
                        styles.choiceText,
                        orderType === "delivery" && styles.choiceTextActive,
                      ]}
                    >
                      Delivery
                    </Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.line} />

              {orderType === "delivery" ? (
                <TextInput
                  value={deliveryAddress}
                  onChangeText={setDeliveryAddress}
                  placeholder="Delivery address"
                  placeholderTextColor="#94a3b8"
                  multiline
                  style={styles.textInput}
                />
              ) : (
                <TextInput
                  value={pickupNote}
                  onChangeText={setPickupNote}
                  placeholder="Pickup note"
                  placeholderTextColor="#94a3b8"
                  style={styles.textInput}
                />
              )}

              <View style={styles.line} />

              <View style={{ paddingHorizontal: 18 }}>
                <Pressable
                  style={styles.placeButton}
                  onPress={() => placeOrder(paymentMethod)}
                  disabled={actionLoading}
                >
                  {actionLoading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.placeButtonText}>
                      {paymentMethod === "card"
                        ? "Continue to Card Payment"
                        : "Place Cash Order"}
                    </Text>
                  )}
                </Pressable>
              </View>

              {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
            </ScrollView>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#eef6ff",
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stickyTop: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: "#eef6ff",
    borderBottomWidth: 1,
    borderBottomColor: "#dbeafe",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  backText: {
    fontSize: 34,
    fontWeight: "900",
    color: "#081534",
    marginRight: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: "900",
    color: "#081534",
  },
  subTitle: {
    color: "#64748b",
    fontWeight: "700",
    marginTop: 2,
  },
  orderText: {
    color: "#081534",
    fontWeight: "900",
  },
  totalRow: {
    marginTop: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#64748b",
  },
  totalValue: {
    fontSize: 22,
    fontWeight: "900",
    color: "#081534",
  },
  itemRow: {
    flexDirection: "row",
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#dbeafe",
  },
  productImage: {
    width: 90,
    height: 90,
    borderRadius: 18,
    backgroundColor: "#dbeafe",
    marginRight: 14,
  },
  productTitle: {
    color: "#081534",
    fontSize: 16,
    fontWeight: "900",
  },
  companyText: {
    color: "#64748b",
    marginTop: 4,
    fontWeight: "700",
  },
  priceText: {
    color: "#081534",
    marginTop: 6,
    fontWeight: "900",
    fontSize: 15,
  },
  quantityRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
  },
  qtyBtn: {
    fontSize: 26,
    fontWeight: "900",
    color: "#081534",
    paddingHorizontal: 12,
  },
  qtyText: {
    fontSize: 15,
    fontWeight: "900",
    color: "#081534",
  },
  removeText: {
    color: "#dc2626",
    fontWeight: "800",
  },
  line: {
    height: 1,
    backgroundColor: "#dbeafe",
    marginVertical: 18,
    marginHorizontal: 18,
  },
  choiceRow: {
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  choiceGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  choiceText: {
    color: "#94a3b8",
    fontWeight: "900",
    fontSize: 15,
  },
  choiceTextActive: {
    color: "#081534",
  },
  slash: {
    color: "#cbd5e1",
    fontWeight: "900",
    fontSize: 16,
  },
  verticalLine: {
    width: 1,
    height: 22,
    backgroundColor: "#cbd5e1",
  },
  textInput: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    color: "#081534",
    fontWeight: "700",
    fontSize: 15,
    minHeight: 70,
  },
  placeButton: {
    marginHorizontal: 18,
    marginTop: 10,
    backgroundColor: "#081534",
    borderRadius: 20,
    paddingVertical: 16,
    alignItems: "center",
  },
  placeButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
  errorText: {
    color: "#b91c1c",
    fontWeight: "800",
    marginHorizontal: 18,
    marginTop: 14,
  },
});