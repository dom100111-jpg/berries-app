import { supabase } from "../../../src/lib/supabase";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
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

const PRODUCT_IMAGES_BUCKET = "product-images";

type WorkClient = {
  id: string;
  company_id?: string | null;
  display_name?: string | null;
  company_name?: string | null;
  full_name?: string | null;
  client_type?: string | null;
  status?: string | null;
};

type WorkProduct = {
  id: string;
  company_id?: string | null;
  client_id?: string | null;
  product_type?: string | null;
  status?: string | null;
  name?: string | null;
  product_name?: string | null;
  title?: string | null;
  item_name?: string | null;
  sku?: string | null;
  category?: string | null;
  unit_name?: string | null;
  description?: string | null;
  price?: number | string | null;
  stock_quantity?: number | string | null;
  currency?: string | null;
  updated_at?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  image_path: string;
  position?: number | null;
  is_cover?: boolean | null;
};

type CoverImageMap = Record<string, string>;

type WorkCart = {
  id: string;
  company_id: string;
  client_id: string;
  status: "active" | "checked_out" | "abandoned";
};

type WorkCartItem = {
  id: string;
  cart_id: string;
  product_id: string;
  quantity: number | string;
};

export default function ClientCatalogScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ clientId?: string | string[] }>();

  const clientId = useMemo(() => {
    const raw = params.clientId;
    if (Array.isArray(raw)) return raw[0];
    return raw;
  }, [params.clientId]);

  const [client, setClient] = useState<WorkClient | null>(null);
  const [products, setProducts] = useState<WorkProduct[]>([]);
  const [coverImages, setCoverImages] = useState<CoverImageMap>({});
  const [cart, setCart] = useState<WorkCart | null>(null);
  const [cartItemsByProductId, setCartItemsByProductId] = useState<
    Record<string, WorkCartItem>
  >({});
  const [search, setSearch] = useState("");
  const [addingProductId, setAddingProductId] = useState<string>("");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const buildSignedImageUrl = useCallback(async (path: string) => {
    if (!path) return "";

    if (path.startsWith("http://") || path.startsWith("https://")) {
      return path;
    }

    const { data, error } = await supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .createSignedUrl(path, 60 * 60);

    if (error || !data?.signedUrl) {
      console.log("catalog signed url error:", error?.message || "No signed URL");
      return "";
    }

    return data.signedUrl;
  }, []);

  const getProductTitle = useCallback((item: WorkProduct) => {
    return (
      item.product_name ||
      item.name ||
      item.title ||
      item.item_name ||
      "Unnamed Product"
    );
  }, []);

  const ensureActiveCart = useCallback(
    async (companyId: string, currentClientId: string) => {
      const { data: existingCart, error: existingCartError } = await supabase
        .from("work_carts")
        .select("id, company_id, client_id, status")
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
        .select("id, company_id, client_id, status")
        .single();

      if (newCartError) throw newCartError;

      return newCart as WorkCart;
    },
    []
  );

  const loadCatalog = useCallback(async () => {
    if (!clientId) {
      setClient(null);
      setProducts([]);
      setCoverImages({});
      setCart(null);
      setCartItemsByProductId({});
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

      const { data: productRows, error: productError } = await supabase
        .from("work_products")
        .select("*")
        .eq("company_id", safeClient.company_id)
        .eq("status", "active")
        .order("updated_at", { ascending: false });

      if (productError) throw productError;

      const safeProducts = (productRows as WorkProduct[]) || [];
      setProducts(safeProducts);

      if (safeProducts.length > 0) {
        const productIds = safeProducts.map((p) => p.id);

        const { data: imageRows, error: imageError } = await supabase
          .from("work_product_images")
          .select("id, product_id, image_path, position, is_cover")
          .in("product_id", productIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true });

        if (imageError) throw imageError;

        const map: CoverImageMap = {};
        const rows = (imageRows as ProductImageRow[]) || [];

        for (const row of rows) {
          if (!map[row.product_id]) {
            const signedUrl = await buildSignedImageUrl(row.image_path);
            if (signedUrl) {
              map[row.product_id] = signedUrl;
            }
          }
        }

        setCoverImages(map);
      } else {
        setCoverImages({});
      }

      if (safeClient.company_id) {
        const activeCart = await ensureActiveCart(safeClient.company_id, safeClient.id);
        setCart(activeCart);

        const { data: cartItemRows, error: cartItemsError } = await supabase
          .from("work_cart_items")
          .select("id, cart_id, product_id, quantity")
          .eq("cart_id", activeCart.id);

        if (cartItemsError) throw cartItemsError;

        const itemMap: Record<string, WorkCartItem> = {};
        for (const item of (cartItemRows as WorkCartItem[]) || []) {
          itemMap[item.product_id] = item;
        }
        setCartItemsByProductId(itemMap);
      } else {
        setCart(null);
        setCartItemsByProductId({});
      }
    } catch (error: any) {
      console.log("loadCatalog error:", error?.message || error);
      Alert.alert("Error", error?.message || "Failed to load catalog.");
      setClient(null);
      setProducts([]);
      setCoverImages({});
      setCart(null);
      setCartItemsByProductId({});
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [buildSignedImageUrl, clientId, ensureActiveCart]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadCatalog();
  }, [loadCatalog]);

  const addToCart = useCallback(
    async (product: WorkProduct) => {
      if (!client || !client.company_id) {
        Alert.alert("Missing", "Client or company not found.");
        return;
      }

      try {
        setAddingProductId(product.id);

        const activeCart =
          cart || (await ensureActiveCart(client.company_id, client.id));
        if (!cart) setCart(activeCart);

        const existingItem = cartItemsByProductId[product.id];
        const unitPrice = Number(product.price || 0);

        if (existingItem) {
          const newQuantity = Number(existingItem.quantity || 0) + 1;
          const newTotal = newQuantity * unitPrice;

          const { error: updateError } = await supabase
            .from("work_cart_items")
            .update({
              quantity: newQuantity,
              total_price: newTotal,
            })
            .eq("id", existingItem.id);

          if (updateError) throw updateError;
        } else {
          const { error: insertError } = await supabase
            .from("work_cart_items")
            .insert({
              cart_id: activeCart.id,
              company_id: client.company_id,
              client_id: client.id,
              product_id: product.id,
              quantity: 1,
              unit_price: unitPrice,
              total_price: unitPrice,
            });

          if (insertError) throw insertError;
        }

        await loadCatalog();
        Alert.alert("Added", `${getProductTitle(product)} added to cart.`);
      } catch (error: any) {
        Alert.alert("Cart Error", error?.message || "Could not add to cart.");
      } finally {
        setAddingProductId("");
      }
    },
    [cart, cartItemsByProductId, client, ensureActiveCart, getProductTitle, loadCatalog]
  );

  const clientName =
    client?.display_name || client?.company_name || client?.full_name || "Client";

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return products;

    return products.filter((product) => {
      const title = getProductTitle(product).toLowerCase();
      const category = (product.category || "").toLowerCase();
      const description = (product.description || "").toLowerCase();
      const sku = (product.sku || "").toLowerCase();

      return (
        title.includes(term) ||
        category.includes(term) ||
        description.includes(term) ||
        sku.includes(term)
      );
    });
  }, [getProductTitle, products, search]);

  const cartCount = Object.values(cartItemsByProductId).reduce(
    (sum, item) => sum + Number(item.quantity || 0),
    0
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: "Catalog",
          headerBackTitle: "Back",
        }}
      />

      <View style={styles.container}>
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#081534" />
            <Text style={styles.loadingText}>Loading catalog...</Text>
          </View>
        ) : !client ? (
          <View style={styles.centerBox}>
            <Text style={styles.emptyTitle}>Catalog not available</Text>
            <Text style={styles.emptyText}>
              We could not find this client catalog.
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
            <Pressable
              onPress={() => {
                if (router.canGoBack()) router.back();
                else {
                  router.replace({
                    pathname: "/company-stack/client/[clientId]",
                    params: { clientId: client.id },
                  });
                }
              }}
              style={styles.backButton}
            >
              <Text style={styles.backButtonText}>← Back to Client</Text>
            </Pressable>

            <View style={styles.heroCard}>
              <Text style={styles.heroTitle}>{clientName}</Text>
              <Text style={styles.heroSubtitle}>Company Product Catalog</Text>
            </View>

            <View style={styles.card}>
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search products..."
                placeholderTextColor="#94a3b8"
                style={styles.searchInput}
              />
            </View>

            <View style={styles.cartBanner}>
              <View>
                <Text style={styles.cartBannerTitle}>Cart</Text>
                <Text style={styles.cartBannerText}>
                  {cartCount} item{cartCount === 1 ? "" : "s"} in cart
                </Text>
              </View>

              <View style={styles.cartBannerActions}>
                <Pressable
                  style={styles.cartButtonSecondary}
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/checkout/[clientId]",
                      params: { clientId: client.id },
                    })
                  }
                >
                  <Text style={styles.cartButtonSecondaryText}>Checkout</Text>
                </Pressable>

                <Pressable
                  style={styles.cartButton}
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/cart/[clientId]",
                      params: { clientId: client.id },
                    })
                  }
                >
                  <Text style={styles.cartButtonText}>Open Cart</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                Available Products ({filteredProducts.length})
              </Text>

              {filteredProducts.length === 0 ? (
                <Text style={styles.emptySmallText}>
                  No active products found for this company yet.
                </Text>
              ) : (
                filteredProducts.map((product) => {
                  const title = getProductTitle(product);
                  const cover = coverImages[product.id];
                  const currency = product.currency || "SZL";
                  const price = Number(product.price || 0);
                  const stock = Number(product.stock_quantity || 0);
                  const itemInCart = cartItemsByProductId[product.id];
                  const qtyInCart = itemInCart
                    ? Number(itemInCart.quantity || 0)
                    : 0;

                  return (
                    <View key={product.id} style={styles.productCard}>
                      {cover ? (
                        <Image
                          source={{ uri: cover }}
                          style={styles.productImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.productImagePlaceholder}>
                          <Text style={styles.productImagePlaceholderText}>
                            No Image
                          </Text>
                        </View>
                      )}

                      <View style={styles.productBody}>
                        <Text style={styles.productTitle}>{title}</Text>

                        {!!product.category && (
                          <Text style={styles.productMeta}>
                            Category: {product.category}
                          </Text>
                        )}

                        {!!product.description && (
                          <Text style={styles.productDescription} numberOfLines={2}>
                            {product.description}
                          </Text>
                        )}

                        <Text style={styles.productPrice}>
                          {currency} {price.toFixed(2)}
                        </Text>

                        <Text style={styles.productMeta}>
                          Stock: {Number.isFinite(stock) ? stock.toFixed(2) : "0.00"}
                        </Text>

                        {qtyInCart > 0 ? (
                          <Text style={styles.inCartText}>In cart: {qtyInCart}</Text>
                        ) : null}

                        <View style={styles.productActions}>
                          <Pressable
                            style={styles.secondaryButton}
                            onPress={() =>
                              router.push({
                                pathname: "/company-stack/product/[productId]",
                                params: { productId: product.id },
                              })
                            }
                          >
                            <Text style={styles.secondaryButtonText}>
                              View Product
                            </Text>
                          </Pressable>

                          <Pressable
                            style={styles.primaryMiniButton}
                            onPress={() => addToCart(product)}
                            disabled={addingProductId === product.id}
                          >
                            {addingProductId === product.id ? (
                              <ActivityIndicator color="#fff" />
                            ) : (
                              <Text style={styles.primaryMiniButtonText}>
                                Add to Cart
                              </Text>
                            )}
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </ScrollView>
        )}
      </View>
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
  backButton: {
    alignSelf: "flex-start",
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  backButtonText: {
    fontWeight: "800",
    color: "#111827",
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
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cartBanner: {
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cartBannerTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 4,
  },
  cartBannerText: {
    color: "#475569",
    fontWeight: "600",
    marginBottom: 12,
  },
  cartBannerActions: {
    flexDirection: "row",
    gap: 10,
  },
  cartButton: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  cartButtonText: {
    color: "#fff",
    fontWeight: "800",
  },
  cartButtonSecondary: {
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  cartButtonSecondaryText: {
    color: "#081534",
    fontWeight: "800",
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 14,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: "#fff",
    fontSize: 16,
    color: "#111827",
  },
  emptySmallText: {
    fontSize: 14,
    color: "#64748b",
  },
  productCard: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#fff",
    marginBottom: 14,
  },
  productImage: {
    width: "100%",
    height: 180,
    backgroundColor: "#e5e7eb",
  },
  productImagePlaceholder: {
    width: "100%",
    height: 180,
    backgroundColor: "#eef2f7",
    alignItems: "center",
    justifyContent: "center",
  },
  productImagePlaceholderText: {
    color: "#64748b",
    fontWeight: "700",
  },
  productBody: {
    padding: 14,
  },
  productTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  productMeta: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 6,
  },
  productDescription: {
    fontSize: 14,
    color: "#334155",
    lineHeight: 20,
    marginBottom: 8,
  },
  productPrice: {
    fontSize: 18,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 8,
  },
  inCartText: {
    color: "#166534",
    fontWeight: "800",
    marginBottom: 8,
  },
  productActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6,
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
  primaryMiniButton: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryMiniButtonText: {
    color: "#fff",
    fontWeight: "800",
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