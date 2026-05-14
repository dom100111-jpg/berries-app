import { supabase } from "../../../src/lib/supabase";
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

export default function ClientCartScreen() {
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
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string>("");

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

      if (existingCart) {
        return existingCart as WorkCart;
      }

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

  const loadCart = useCallback(async () => {
    if (!clientId) {
      setClient(null);
      setCart(null);
      setItems([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const { data: clientRow, error: clientError } = await supabase
        .from("work_clients")
        .select("id, company_id, display_name, company_name, full_name, client_type, status")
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
    } catch (error: any) {
      console.log("loadCart error:", error?.message || error);
      Alert.alert("Error", error?.message || "Failed to load cart.");
      setClient(null);
      setCart(null);
      setItems([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [clientId, ensureActiveCart]);

  useEffect(() => {
    loadCart();
  }, [loadCart]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadCart();
  }, [loadCart]);

  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + Number(item.total_price || 0), 0);
  }, [items]);

  const currency = useMemo(() => {
    return items[0]?.product?.currency || "SZL";
  }, [items]);

  const totalItemCount = useMemo(() => {
    return items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  }, [items]);

  const updateQuantity = useCallback(
    async (item: CartRow, nextQuantity: number) => {
      if (!cart) return;

      try {
        setBusyItemId(item.id);

        if (nextQuantity <= 0) {
          const { error: deleteError } = await supabase
            .from("work_cart_items")
            .delete()
            .eq("id", item.id);

          if (deleteError) throw deleteError;
        } else {
          const unitPrice = Number(item.unit_price || 0);
          const totalPrice = unitPrice * nextQuantity;

          const { error: updateError } = await supabase
            .from("work_cart_items")
            .update({
              quantity: nextQuantity,
              total_price: totalPrice,
            })
            .eq("id", item.id);

          if (updateError) throw updateError;
        }

        await loadCart();
      } catch (error: any) {
        Alert.alert("Cart Error", error?.message || "Failed to update cart item.");
      } finally {
        setBusyItemId("");
      }
    },
    [cart, loadCart]
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      try {
        setBusyItemId(itemId);

        const { error } = await supabase
          .from("work_cart_items")
          .delete()
          .eq("id", itemId);

        if (error) throw error;

        await loadCart();
      } catch (error: any) {
        Alert.alert("Remove Error", error?.message || "Failed to remove item.");
      } finally {
        setBusyItemId("");
      }
    },
    [loadCart]
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: "Cart",
          headerBackTitle: "Back",
        }}
      />

      <SafeAreaView style={styles.container}>
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#081534" />
            <Text style={styles.loadingText}>Loading cart...</Text>
          </View>
        ) : !client ? (
          <View style={styles.centerBox}>
            <Text style={styles.emptyTitle}>Cart not available</Text>
            <Text style={styles.emptyText}>
              We could not load this client cart.
            </Text>

            <Pressable style={styles.primaryButton} onPress={() => router.back()}>
              <Text style={styles.primaryButtonText}>Go Back</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
            }
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.heroCard}>
              <Text style={styles.heroTitle}>{clientName}</Text>
              <Text style={styles.heroSubtitle}>Shopping Cart</Text>
            </View>

            <View style={styles.actionRow}>
              <Pressable
                style={styles.actionButtonSecondary}
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/catalog/[clientId]",
                    params: { clientId: client.id },
                  })
                }
              >
                <Text style={styles.actionButtonSecondaryText}>Back to Catalog</Text>
              </Pressable>

              <Pressable
                style={styles.actionButton}
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/checkout/[clientId]",
                    params: { clientId: client.id },
                  })
                }
              >
                <Text style={styles.actionButtonText}>Checkout</Text>
              </Pressable>
            </View>

            <View style={styles.summaryCard}>
              <View>
                <Text style={styles.summaryTitle}>Cart Summary</Text>
                <Text style={styles.summaryMeta}>
                  {totalItemCount} item{totalItemCount === 1 ? "" : "s"}
                </Text>
              </View>

              <Text style={styles.summaryAmount}>
                {currency} {subtotal.toFixed(2)}
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Cart Items ({items.length})</Text>

              {items.length === 0 ? (
                <>
                  <Text style={styles.emptySmallText}>No items in cart yet.</Text>

                  <Pressable
                    style={styles.inlineButton}
                    onPress={() =>
                      router.push({
                        pathname: "/company-stack/catalog/[clientId]",
                        params: { clientId: client.id },
                      })
                    }
                  >
                    <Text style={styles.inlineButtonText}>Browse Products</Text>
                  </Pressable>
                </>
              ) : (
                items.map((item) => {
                  const productTitle = getProductTitle(item.product);
                  const itemCurrency = item.product?.currency || currency;
                  const quantity = Number(item.quantity || 0);
                  const unitPrice = Number(item.unit_price || 0);
                  const totalPrice = Number(item.total_price || 0);
                  const isBusy = busyItemId === item.id;

                  return (
                    <View key={item.id} style={styles.itemCard}>
                      <Text style={styles.itemTitle}>{productTitle}</Text>

                      {!!item.product?.category && (
                        <Text style={styles.itemMeta}>
                          Category: {item.product.category}
                        </Text>
                      )}

                      {!!item.product?.description && (
                        <Text style={styles.itemDescription} numberOfLines={2}>
                          {item.product.description}
                        </Text>
                      )}

                      <Text style={styles.itemMeta}>
                        Unit Price: {itemCurrency} {unitPrice.toFixed(2)}
                      </Text>

                      <Text style={styles.itemTotal}>
                        Total: {itemCurrency} {totalPrice.toFixed(2)}
                      </Text>

                      <View style={styles.qtyRow}>
                        <Text style={styles.qtyLabel}>Quantity</Text>

                        <View style={styles.qtyControls}>
                          <Pressable
                            style={styles.qtyButton}
                            onPress={() => updateQuantity(item, quantity - 1)}
                            disabled={isBusy}
                          >
                            <Text style={styles.qtyButtonText}>−</Text>
                          </Pressable>

                          <View style={styles.qtyValueBox}>
                            {isBusy ? (
                              <ActivityIndicator size="small" color="#081534" />
                            ) : (
                              <Text style={styles.qtyValueText}>{quantity}</Text>
                            )}
                          </View>

                          <Pressable
                            style={styles.qtyButton}
                            onPress={() => updateQuantity(item, quantity + 1)}
                            disabled={isBusy}
                          >
                            <Text style={styles.qtyButtonText}>+</Text>
                          </Pressable>
                        </View>
                      </View>

                      <View style={styles.itemActions}>
                        <Pressable
                          style={styles.secondaryButton}
                          onPress={() =>
                            router.push({
                              pathname: "/company-stack/product/[productId]",
                              params: { productId: item.product_id },
                            })
                          }
                        >
                          <Text style={styles.secondaryButtonText}>View Product</Text>
                        </Pressable>

                        <Pressable
                          style={styles.removeButton}
                          onPress={() => removeItem(item.id)}
                          disabled={isBusy}
                        >
                          <Text style={styles.removeButtonText}>Remove</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </View>

            {cart ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Cart Info</Text>
                <Text style={styles.infoText}>Cart ID: {cart.id}</Text>
                <Text style={styles.infoText}>Status: {cart.status}</Text>
              </View>
            ) : null}
          </ScrollView>
        )}
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f6f8fc",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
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
    padding: 20,
    marginBottom: 14,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 4,
  },
  heroSubtitle: {
    color: "#cbd5e1",
    fontSize: 14,
    fontWeight: "600",
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  actionButton: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  actionButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "800",
  },
  actionButtonSecondary: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  actionButtonSecondaryText: {
    color: "#081534",
    fontSize: 15,
    fontWeight: "800",
  },
  summaryCard: {
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  summaryTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 4,
  },
  summaryMeta: {
    color: "#64748b",
    fontWeight: "600",
  },
  summaryAmount: {
    fontSize: 20,
    fontWeight: "900",
    color: "#081534",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 14,
  },
  emptySmallText: {
    fontSize: 14,
    color: "#64748b",
    marginBottom: 12,
  },
  inlineButton: {
    alignSelf: "flex-start",
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  inlineButtonText: {
    color: "#fff",
    fontWeight: "800",
  },
  itemCard: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 18,
    padding: 14,
    marginBottom: 12,
  },
  itemTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  itemMeta: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 6,
  },
  itemDescription: {
    fontSize: 14,
    color: "#334155",
    lineHeight: 20,
    marginBottom: 8,
  },
  itemTotal: {
    fontSize: 16,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 10,
  },
  qtyRow: {
    marginTop: 2,
    marginBottom: 12,
  },
  qtyLabel: {
    fontSize: 14,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 8,
  },
  qtyControls: {
    flexDirection: "row",
    alignItems: "center",
  },
  qtyButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyButtonText: {
    color: "#fff",
    fontSize: 22,
    fontWeight: "900",
    lineHeight: 24,
  },
  qtyValueBox: {
    minWidth: 56,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 10,
    paddingHorizontal: 10,
  },
  qtyValueText: {
    fontSize: 16,
    fontWeight: "900",
    color: "#081534",
  },
  itemActions: {
    flexDirection: "row",
    gap: 10,
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  secondaryButtonText: {
    color: "#081534",
    fontWeight: "800",
  },
  removeButton: {
    flex: 1,
    backgroundColor: "#fee2e2",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#fecaca",
  },
  removeButtonText: {
    color: "#991b1b",
    fontWeight: "800",
  },
  infoText: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 6,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 22,
  },
  primaryButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "800",
  },
});