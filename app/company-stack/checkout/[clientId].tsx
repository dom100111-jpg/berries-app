import { supabase } from "../../../src/lib/supabase";
import { createPayment } from "../../../src/lib/payments";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type WorkClient = {
  id: string;
  company_id?: string | null;
  display_name?: string | null;
  company_name?: string | null;
  full_name?: string | null;
  client_type?: string | null;
  status?: string | null;
};

type WorkCart = {
  id: string;
  company_id: string;
  client_id: string;
  status: "active" | "checked_out" | "abandoned";
  created_at?: string | null;
  updated_at?: string | null;
};

type WorkCartItem = {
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

type WorkProduct = {
  id: string;
  name?: string | null;
  product_name?: string | null;
  title?: string | null;
  item_name?: string | null;
  category?: string | null;
  description?: string | null;
  currency?: string | null;
  price?: number | string | null;
  stock_quantity?: number | string | null;
  status?: string | null;
};

type RawCartRow = WorkCartItem & {
  product?: WorkProduct | WorkProduct[] | null;
};

type CartRow = WorkCartItem & {
  product?: WorkProduct | null;
};

function TransparentCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.transparentCard}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

export default function CheckoutScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ clientId?: string | string[] }>();

  const clientId = useMemo(() => {
    const raw = params.clientId;
    if (Array.isArray(raw)) return raw[0];
    return raw;
  }, [params.clientId]);

  const [client, setClient] = useState<WorkClient | null>(null);
  const [cart, setCart] = useState<WorkCart | null>(null);
  const [items, setItems] = useState<CartRow[]>([]);
  const [existingOrderId, setExistingOrderId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);

  const [orderType, setOrderType] = useState<"pickup" | "delivery">("pickup");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [pickupNote, setPickupNote] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("");

  const clientName =
    client?.display_name || client?.company_name || client?.full_name || "Client";

  const getProductTitle = useCallback((product?: WorkProduct | null) => {
    if (!product) return "Unnamed Product";
    return (
      product.product_name ||
      product.name ||
      product.title ||
      product.item_name ||
      "Unnamed Product"
    );
  }, []);

  const ensureActiveCart = useCallback(
    async (companyId: string, currentClientId: string) => {
      const { data: existingCart, error: existingCartError } = await supabase
        .from("work_carts")
        .select("id, company_id, client_id, status, created_at, updated_at")
        .eq("company_id", companyId)
        .eq("client_id", currentClientId)
        .eq("status", "active")
        .maybeSingle();

      if (existingCartError) throw existingCartError;

      if (existingCart) return existingCart as WorkCart;

      const { data: newCart, error: newCartError } = await supabase
        .from("work_carts")
        .insert({
          company_id: companyId,
          client_id: currentClientId,
          status: "active",
        })
        .select("id, company_id, client_id, status, created_at, updated_at")
        .single();

      if (newCartError) throw newCartError;
      return newCart as WorkCart;
    },
    []
  );

  const normalizeCartRows = (rows: RawCartRow[] | null | undefined): CartRow[] => {
    return (rows || []).map((row) => {
      let normalizedProduct: WorkProduct | null = null;

      if (Array.isArray(row.product)) {
        normalizedProduct = row.product[0] || null;
      } else if (row.product) {
        normalizedProduct = row.product;
      }

      return {
        ...row,
        product: normalizedProduct,
      };
    });
  };

  const loadCheckout = useCallback(async () => {
    if (!clientId) {
      setClient(null);
      setCart(null);
      setItems([]);
      setExistingOrderId(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const { data: clientRow, error: clientError } = await supabase
        .from("work_clients")
        .select(
          "id, company_id, display_name, company_name, full_name, client_type, status"
        )
        .eq("id", clientId)
        .maybeSingle();

      if (clientError) throw clientError;
      if (!clientRow) throw new Error("Client not found.");

      const safeClient = clientRow as WorkClient;
      setClient(safeClient);

      if (!safeClient.company_id) {
        throw new Error("Client company not found.");
      }

      const activeCart = await ensureActiveCart(safeClient.company_id, safeClient.id);
      setCart(activeCart);

      const { data: cartItemRows, error: cartItemsError } = await supabase
        .from("work_cart_items")
        .select(`
          id,
          cart_id,
          company_id,
          client_id,
          product_id,
          quantity,
          unit_price,
          total_price,
          note,
          created_at,
          updated_at,
          product:work_products (
            id,
            name,
            product_name,
            title,
            item_name,
            category,
            description,
            currency,
            price,
            stock_quantity,
            status
          )
        `)
        .eq("cart_id", activeCart.id)
        .order("created_at", { ascending: false });

      if (cartItemsError) throw cartItemsError;

      const normalizedRows = normalizeCartRows((cartItemRows as RawCartRow[]) || []);
      setItems(normalizedRows);

      const { data: latestOrder } = await supabase
        .from("work_orders")
        .select("id, order_type, delivery_address, pickup_note, customer_note, delivery_fee")
        .eq("client_id", safeClient.id)
        .eq("company_id", safeClient.company_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (latestOrder?.id) {
        setExistingOrderId(latestOrder.id);
        if (latestOrder.order_type === "delivery" || latestOrder.order_type === "pickup") {
          setOrderType(latestOrder.order_type);
        }
        setDeliveryAddress(latestOrder.delivery_address || "");
        setPickupNote(latestOrder.pickup_note || "");
        setCustomerNote(latestOrder.customer_note || "");
        setDeliveryFee(
          latestOrder.delivery_fee !== null && latestOrder.delivery_fee !== undefined
            ? String(latestOrder.delivery_fee)
            : ""
        );
      } else {
        setExistingOrderId(null);
      }
    } catch (error: any) {
      console.log("loadCheckout error:", error?.message || error);
      Alert.alert("Error", error?.message || "Failed to load checkout.");
      setClient(null);
      setCart(null);
      setItems([]);
      setExistingOrderId(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [clientId, ensureActiveCart]);

  useEffect(() => {
    loadCheckout();
  }, [loadCheckout]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadCheckout();
  }, [loadCheckout]);

  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + Number(item.total_price || 0), 0);
  }, [items]);

  const currency = useMemo(() => {
    return items[0]?.product?.currency || "SZL";
  }, [items]);

  const deliveryFeeNumber = useMemo(() => {
    const value = Number(deliveryFee || 0);
    return Number.isFinite(value) ? value : 0;
  }, [deliveryFee]);

  const totalAmount = useMemo(() => {
    return subtotal + (orderType === "delivery" ? deliveryFeeNumber : 0);
  }, [subtotal, orderType, deliveryFeeNumber]);

  const totalItemCount = useMemo(() => {
    return items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  }, [items]);

  const saveUpdates = useCallback(async () => {
    if (!existingOrderId) {
      Alert.alert("No order yet", "Place the order first before saving updates.");
      return;
    }

    try {
      setPlacingOrder(true);

      const payload =
        orderType === "delivery"
          ? {
              order_type: "delivery",
              delivery_address: deliveryAddress.trim() || null,
              pickup_note: null,
              customer_note: customerNote.trim() || null,
              delivery_fee: deliveryFeeNumber,
              updated_at: new Date().toISOString(),
            }
          : {
              order_type: "pickup",
              delivery_address: null,
              pickup_note: pickupNote.trim() || null,
              customer_note: customerNote.trim() || null,
              delivery_fee: 0,
              updated_at: new Date().toISOString(),
            };

      const { error } = await supabase
        .from("work_orders")
        .update(payload)
        .eq("id", existingOrderId);

      if (error) throw error;

      setPlacingOrder(false);
      Alert.alert("Saved", "Order updates saved successfully.");
    } catch (error: any) {
      setPlacingOrder(false);
      Alert.alert("Save Error", error?.message || "Failed to save updates.");
    }
  }, [
    existingOrderId,
    orderType,
    deliveryAddress,
    pickupNote,
    customerNote,
    deliveryFeeNumber,
  ]);

  const placeOrder = useCallback(async () => {
    if (!client || !client.company_id) {
      Alert.alert("Missing", "Client or company not found.");
      return;
    }

    if (!cart) {
      Alert.alert("Missing", "Cart not found.");
      return;
    }

    if (items.length === 0) {
      Alert.alert("Empty Cart", "Add items to cart before checkout.");
      return;
    }

    if (orderType === "delivery" && !deliveryAddress.trim()) {
      Alert.alert("Missing Address", "Please enter the delivery address.");
      return;
    }

    try {
      setPlacingOrder(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id;
      if (!uid) throw new Error("No logged in user found.");

      const orderNumber = `ORD-${Date.now()}`;

      const { data: orderRow, error: orderError } = await supabase
        .from("work_orders")
        .insert({
          company_id: client.company_id,
          client_id: client.id,
          cart_id: cart.id,
          order_number: orderNumber,
          order_type: orderType,
          status: "pending",
          payment_status: "unpaid",
          subtotal,
          delivery_fee: orderType === "delivery" ? deliveryFeeNumber : 0,
          total_amount: totalAmount,
          currency,
          delivery_address:
            orderType === "delivery" ? deliveryAddress.trim() || null : null,
          pickup_note: orderType === "pickup" ? pickupNote.trim() || null : null,
          customer_note: customerNote.trim() || null,
          created_by: uid,
        })
        .select("id")
        .single();

      if (orderError || !orderRow) {
        throw new Error(orderError?.message || "Could not create order.");
      }

      const orderItemsPayload = items.map((item) => ({
        order_id: orderRow.id,
        company_id: client.company_id!,
        client_id: client.id,
        product_id: item.product_id,
        product_name: getProductTitle(item.product),
        quantity: Number(item.quantity || 0),
        unit_price: Number(item.unit_price || 0),
        total_price: Number(item.total_price || 0),
        currency: item.product?.currency || currency,
      }));

      const { error: orderItemsError } = await supabase
        .from("work_order_items")
        .insert(orderItemsPayload);

      if (orderItemsError) {
        throw new Error(orderItemsError.message);
      }

      const { error: historyError } = await supabase
        .from("work_order_status_history")
        .insert({
          company_id: client.company_id,
          order_id: orderRow.id,
          status: "pending",
          note: "Order created during checkout.",
          changed_by: uid,
        });

      if (historyError) {
        throw new Error(historyError.message);
      }

      const { error: cartUpdateError } = await supabase
        .from("work_carts")
        .update({ status: "checked_out" })
        .eq("id", cart.id);

      if (cartUpdateError) {
        throw new Error(cartUpdateError.message);
      }
      const payment = await createPayment({
  company_id: client.company_id,

  payer_type: client.client_type === "company" ? "company" : "individual",
  payer_user_id: undefined,
  payer_company_id: undefined,

  receiver_type: "company",
  receiver_company_id: client.company_id,

  amount: totalAmount,
  currency,

  payment_purpose: "marketplace_order",
  payment_method: "card",

  reference_table: "work_orders",
  reference_id: orderRow.id,

  title: "Client Order Payment",
  description: `${clientName} order ${orderNumber}`,
});

await supabase
  .from("work_orders")
  .update({
    payment_status: "payment_created",
    updated_at: new Date().toISOString(),
  })
  .eq("id", orderRow.id);

      setExistingOrderId(orderRow.id);
      setPlacingOrder(false);

     Alert.alert("Success", "Order placed. Now complete payment.", [
  {
    text: "Pay Now",
    onPress: () =>
      router.replace({
        pathname: "/company-stack/payment/[paymentId]",
        params: {
          paymentId: payment.id,
        },
      }),
  },
]);
    } catch (error: any) {
      setPlacingOrder(false);
      Alert.alert("Checkout Error", error?.message || "Failed to place order.");
    }
  }, [
    client,
    cart,
    items,
    orderType,
    deliveryAddress,
    pickupNote,
    customerNote,
    subtotal,
    deliveryFeeNumber,
    totalAmount,
    currency,
    getProductTitle,
    router,
  ]);

  return (
    <>
      <Stack.Screen
        options={{
          title: "Checkout",
          headerBackTitle: "Back",
        }}
      />

      <SafeAreaView style={styles.container}>
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#081534" />
            <Text style={styles.loadingText}>Loading checkout...</Text>
          </View>
        ) : !client ? (
          <View style={styles.centerBox}>
            <Text style={styles.emptyTitle}>Checkout not available</Text>
            <Text style={styles.emptyText}>
              We could not load this checkout.
            </Text>

            <Pressable style={styles.topButton} onPress={() => router.back()}>
              <Text style={styles.topButtonText}>Go Back</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
            }
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.heroCard}>
              <Text style={styles.heroTitle}>{clientName}</Text>
              <Text style={styles.heroSubtitle}>
                {existingOrderId ? "Existing order" : "Checkout"}
              </Text>
            </View>

           <View style={styles.topActionsRow}>
  {existingOrderId ? (
    <Pressable
      style={styles.topButton}
      onPress={() =>
        router.push({
          pathname: "/marketplace/private-client-order/[orderId]",
          params: {
            orderId: existingOrderId,
            companyId: client.company_id!,
          },
        })
      }
    >
      <Text style={styles.topButtonText}>Details</Text>
    </Pressable>
  ) : (
    <Pressable
      style={styles.topButton}
      onPress={() =>
        router.push({
          pathname: "/marketplace/private-client-cart/[companyId]",
          params: { companyId: client.company_id! },
        })
      }
    >
      <Text style={styles.topButtonText}>Cart</Text>
    </Pressable>
  )}

  <Pressable
    style={styles.topButton}
    onPress={existingOrderId ? saveUpdates : placeOrder}
    disabled={placingOrder}
  >
    {placingOrder ? (
      <ActivityIndicator color="#081534" />
    ) : (
      <Text style={styles.topButtonText}>
        {existingOrderId ? "Save" : "Order"}
      </Text>
    )}
  </Pressable>
</View>

            <TransparentCard title="Order Type">
              <View style={styles.choiceRow}>
                <Pressable
                  style={[
                    styles.choiceButton,
                    orderType === "pickup" && styles.choiceButtonActive,
                  ]}
                  onPress={() => setOrderType("pickup")}
                >
                  <Text
                    style={[
                      styles.choiceButtonText,
                      orderType === "pickup" && styles.choiceButtonTextActive,
                    ]}
                  >
                    Pickup
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.choiceButton,
                    orderType === "delivery" && styles.choiceButtonActive,
                  ]}
                  onPress={() => setOrderType("delivery")}
                >
                  <Text
                    style={[
                      styles.choiceButtonText,
                      orderType === "delivery" && styles.choiceButtonTextActive,
                    ]}
                  >
                    Delivery
                  </Text>
                </Pressable>
              </View>
            </TransparentCard>

            {orderType === "delivery" ? (
              <TransparentCard title="Delivery">
                <TextInput
                  value={deliveryAddress}
                  onChangeText={setDeliveryAddress}
                  placeholder="Delivery address"
                  placeholderTextColor="#94a3b8"
                  multiline
                  style={styles.transparentTextArea}
                />

                <TextInput
                  value={deliveryFee}
                  onChangeText={setDeliveryFee}
                  placeholder="Delivery fee"
                  placeholderTextColor="#94a3b8"
                  keyboardType="decimal-pad"
                  style={styles.transparentInput}
                />
              </TransparentCard>
            ) : (
              <TransparentCard title="Pickup">
                <TextInput
                  value={pickupNote}
                  onChangeText={setPickupNote}
                  placeholder="Pickup note"
                  placeholderTextColor="#94a3b8"
                  multiline
                  style={styles.transparentTextArea}
                />
              </TransparentCard>
            )}

            <TransparentCard title="Customer Note">
              <TextInput
                value={customerNote}
                onChangeText={setCustomerNote}
                placeholder="Special instructions"
                placeholderTextColor="#94a3b8"
                multiline
                style={styles.transparentTextArea}
              />
            </TransparentCard>

            <TransparentCard title="Summary">
              <Text style={styles.summaryMeta}>
                {totalItemCount} item{totalItemCount === 1 ? "" : "s"}
              </Text>

              {items.map((item) => {
                const qty = Number(item.quantity || 0);
                const total = Number(item.total_price || 0);

                return (
                  <View key={item.id} style={styles.summaryItem}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.summaryItemTitle}>
                        {getProductTitle(item.product)}
                      </Text>
                      <Text style={styles.summaryItemMeta}>Qty: {qty}</Text>
                    </View>

                    <Text style={styles.summaryItemAmount}>
                      {currency} {total.toFixed(2)}
                    </Text>
                  </View>
                );
              })}

              <View style={styles.totalBlock}>
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Subtotal</Text>
                  <Text style={styles.totalValue}>
                    {currency} {subtotal.toFixed(2)}
                  </Text>
                </View>

                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Delivery</Text>
                  <Text style={styles.totalValue}>
                    {currency}{" "}
                    {(orderType === "delivery" ? deliveryFeeNumber : 0).toFixed(2)}
                  </Text>
                </View>

                <View style={styles.totalRow}>
                  <Text style={styles.finalTotalLabel}>Total</Text>
                  <Text style={styles.finalTotalValue}>
                    {currency} {totalAmount.toFixed(2)}
                  </Text>
                </View>
              </View>
            </TransparentCard>
          </ScrollView>
        )}
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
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
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 15,
    color: "#475569",
    fontWeight: "600",
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 15,
    color: "#64748b",
    textAlign: "center",
    marginBottom: 18,
  },

  heroCard: {
    backgroundColor: "#081534",
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 16,
    marginBottom: 14,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 23,
    fontWeight: "900",
    marginBottom: 2,
  },
  heroSubtitle: {
    color: "#dbeafe",
    fontSize: 13,
    fontWeight: "700",
  },

  topActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  topButton: {
    minWidth: 96,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  topButtonText: {
    color: "#081534",
    fontSize: 14,
    fontWeight: "800",
  },

  transparentCard: {
    backgroundColor: "transparent",
    borderRadius: 20,
    paddingVertical: 10,
    marginBottom: 10,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 10,
  },

  choiceRow: {
    flexDirection: "row",
    gap: 10,
  },
  choiceButton: {
    minWidth: 110,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "transparent",
    alignItems: "center",
  },
  choiceButtonActive: {
    borderColor: "#081534",
    backgroundColor: "transparent",
  },
  choiceButtonText: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 14,
  },
  choiceButtonTextActive: {
    color: "#081534",
  },

  transparentInput: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: "transparent",
    fontSize: 15,
    color: "#111827",
    marginTop: 10,
  },
  transparentTextArea: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: "transparent",
    fontSize: 15,
    color: "#111827",
    minHeight: 100,
    textAlignVertical: "top",
  },

  summaryMeta: {
    color: "#64748b",
    fontWeight: "600",
    marginBottom: 10,
    fontSize: 13,
  },
  summaryItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
  },
  summaryItemTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 2,
  },
  summaryItemMeta: {
    color: "#64748b",
    fontSize: 13,
  },
  summaryItemAmount: {
    fontWeight: "800",
    color: "#081534",
    fontSize: 14,
  },

  totalBlock: {
    marginTop: 10,
    paddingTop: 6,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  totalLabel: {
    color: "#475569",
    fontWeight: "700",
    fontSize: 14,
  },
  totalValue: {
    color: "#111827",
    fontWeight: "800",
    fontSize: 14,
  },
  finalTotalLabel: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 16,
  },
  finalTotalValue: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 17,
  },
});