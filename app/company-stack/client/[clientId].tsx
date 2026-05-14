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
  company_id: string;
  created_by?: string | null;
  assigned_to?: string | null;
  client_type?: string | null;
  status?: string | null;
  full_name?: string | null;
  company_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  alt_phone?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
  website?: string | null;
  contact_person?: string | null;
  job_title?: string | null;
  source?: string | null;
  notes?: string | null;
  tags?: string[] | string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type WorkProduct = {
  id: string;
  company_id?: string | null;
  client_id?: string | null;
  status?: string | null;
  product_type?: string | null;
  product_name?: string | null;
  name?: string | null;
  title?: string | null;
  item_name?: string | null;
  sku?: string | null;
  category?: string | null;
  unit_name?: string | null;
  description?: string | null;
  notes?: string | null;
  amount?: number | string | null;
  price?: number | string | null;
  total_amount?: number | string | null;
  stock_quantity?: number | string | null;
  currency?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  [key: string]: any;
};

export default function ClientDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ clientId?: string | string[] }>();

  const clientId = useMemo(() => {
    const raw = params.clientId;
    if (Array.isArray(raw)) return raw[0];
    return raw;
  }, [params.clientId]);

  const [client, setClient] = useState<WorkClient | null>(null);
  const [products, setProducts] = useState<WorkProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [productsLoading, setProductsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadClient = useCallback(async () => {
    if (!clientId) {
      setClient(null);
      return;
    }

    const { data, error } = await supabase
      .from("work_clients")
      .select("*")
      .eq("id", clientId)
      .single();

    if (error) throw error;
    setClient((data as WorkClient) || null);
  }, [clientId]);

  const loadProducts = useCallback(async () => {
    if (!clientId) {
      setProducts([]);
      return;
    }

    setProductsLoading(true);
    try {
      const { data, error } = await supabase
        .from("work_products")
        .select("*")
        .eq("client_id", clientId)
        .order("updated_at", { ascending: false });

      if (error) throw error;
      setProducts((data as WorkProduct[]) || []);
    } catch (error: any) {
      console.log("loadProducts error:", error?.message || error);
      setProducts([]);
    } finally {
      setProductsLoading(false);
    }
  }, [clientId]);

  const loadAll = useCallback(async () => {
    if (!clientId) {
      setClient(null);
      setProducts([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setLoading(true);
      await loadClient();
      await loadProducts();
    } catch (error: any) {
      console.log("loadAll error:", error?.message || error);
      Alert.alert("Error", error?.message || "Failed to load client.");
      setClient(null);
      setProducts([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [clientId, loadClient, loadProducts]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadAll();
  }, [loadAll]);

  const titleName =
    client?.display_name ||
    client?.company_name ||
    client?.full_name ||
    "Unnamed Client";

  const subtitleText =
    client?.client_type === "company"
      ? "Company Client"
      : client?.client_type === "individual"
      ? "Individual Client"
      : "Client Profile";

  const contactPerson = client?.contact_person || "-";
  const jobTitle = client?.job_title || "-";
  const email = client?.email || "-";
  const phone = client?.phone || "-";
  const altPhone = client?.alt_phone || "-";
  const status = client?.status || "active";
  const address = client?.address || "-";
  const city = client?.city || "-";
  const country = client?.country || "-";
  const website = client?.website || "-";
  const source = client?.source || "-";
  const notes = client?.notes || "-";
  const assignedTo = client?.assigned_to || "-";
  const companyId = client?.company_id || "-";
  const createdBy = client?.created_by || "-";

  const createdAt = client?.created_at
    ? new Date(client.created_at).toLocaleString()
    : "-";

  const updatedAt = client?.updated_at
    ? new Date(client.updated_at).toLocaleString()
    : "-";

  const formattedTags = Array.isArray(client?.tags)
    ? client?.tags.join(", ")
    : client?.tags || "-";

  const renderRow = (label: string, value: string | null | undefined) => (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>
        {value && String(value).trim() ? String(value) : "-"}
      </Text>
    </View>
  );

  const getProductTitle = (product: WorkProduct) =>
    product.product_name ||
    product.name ||
    product.title ||
    product.item_name ||
    "Untitled Product";

  const getProductAmount = (product: WorkProduct) =>
    product.total_amount ?? product.amount ?? product.price ?? null;

  const getProductStock = (product: WorkProduct) =>
    product.stock_quantity ?? null;

  const openProduct = (product: WorkProduct) => {
    router.push({
      pathname: "/company-stack/product/[productId]",
      params: { productId: product.id },
    });
  };

  const openCatalog = () => {
    if (!client?.id) return;
    router.push({
      pathname: "/company-stack/catalog/[clientId]",
      params: { clientId: client.id },
    });
  };

  const openCart = () => {
    if (!client?.id) return;
    router.push({
      pathname: "/company-stack/cart/[clientId]",
      params: { clientId: client.id },
    });
  };

  const openCheckout = () => {
    if (!client?.id) return;
    router.push({
      pathname: "/company-stack/checkout/[clientId]",
      params: { clientId: client.id },
    });
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: "Client Details",
          headerBackTitle: "Back",
        }}
      />

      <SafeAreaView style={styles.container}>
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#081534" />
            <Text style={styles.loadingText}>Loading client...</Text>
          </View>
        ) : !client ? (
          <View style={styles.centerBox}>
            <Text style={styles.emptyTitle}>Client not found</Text>
            <Text style={styles.emptyText}>
              We could not find this client record.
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
              <Text style={styles.heroTitle}>{titleName}</Text>
              <Text style={styles.heroSubtitle}>{subtitleText}</Text>

              <View
                style={[
                  styles.statusPill,
                  status?.toLowerCase() === "inactive" ||
                  status?.toLowerCase() === "archived" ||
                  status?.toLowerCase() === "blocked"
                    ? styles.statusInactive
                    : styles.statusActive,
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    status?.toLowerCase() === "inactive" ||
                    status?.toLowerCase() === "archived" ||
                    status?.toLowerCase() === "blocked"
                      ? styles.statusTextInactive
                      : styles.statusTextActive,
                  ]}
                >
                  {String(status).toUpperCase()}
                </Text>
              </View>
            </View>

            <View style={styles.actionRow}>
              <Pressable
                style={styles.actionButton}
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/product-create",
                    params: { clientId: client.id },
                  })
                }
              >
                <Text style={styles.actionButtonText}>Create Product</Text>
              </Pressable>

              <Pressable
                style={styles.actionButtonSecondary}
                onPress={() => router.back()}
              >
                <Text style={styles.actionButtonSecondaryText}>Back</Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Client Commerce</Text>

              <View style={styles.commerceGrid}>
                <Pressable style={styles.commerceButton} onPress={openCatalog}>
                  <Text style={styles.commerceButtonText}>Open Catalog</Text>
                </Pressable>

                <Pressable style={styles.commerceButton} onPress={openCart}>
                  <Text style={styles.commerceButtonText}>Open Cart</Text>
                </Pressable>

                <Pressable style={styles.commerceButton} onPress={openCheckout}>
                  <Text style={styles.commerceButtonText}>Open Checkout</Text>
                </Pressable>
              </View>

              <Text style={styles.commerceHint}>
                Use Catalog to browse products, Cart to review selected items, and Checkout to create the order.
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Identity</Text>
              {renderRow("Display Name", client.display_name)}
              {renderRow("Company Name", client.company_name)}
              {renderRow("Full Name", client.full_name)}
              {renderRow("Client Type", client.client_type)}
              {renderRow("Status", status)}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Contact Information</Text>
              {renderRow("Contact Person", contactPerson)}
              {renderRow("Job Title", jobTitle)}
              {renderRow("Email", email)}
              {renderRow("Phone", phone)}
              {renderRow("Alt Phone", altPhone)}
              {renderRow("Website", website)}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Location</Text>
              {renderRow("Address", address)}
              {renderRow("City", city)}
              {renderRow("Country", country)}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Work Info</Text>
              {renderRow("Assigned To", assignedTo)}
              {renderRow("Source", source)}
              {renderRow("Tags", formattedTags)}
            </View>

            <View style={styles.card}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.cardTitle}>Client Products ({products.length})</Text>

                <Pressable
                  style={styles.smallTopButton}
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/product-create",
                      params: { clientId: client.id },
                    })
                  }
                >
                  <Text style={styles.smallTopButtonText}>+ Add</Text>
                </Pressable>
              </View>

              {productsLoading ? (
                <View style={styles.productsLoadingBox}>
                  <ActivityIndicator color="#081534" />
                  <Text style={styles.productsLoadingText}>Loading products...</Text>
                </View>
              ) : products.length === 0 ? (
                <>
                  <Text style={styles.emptySmallText}>
                    No products linked to this client yet.
                  </Text>

                  <View style={styles.emptyProductActions}>
                    <Pressable
                      style={styles.inlineCreateButton}
                      onPress={() =>
                        router.push({
                          pathname: "/company-stack/product-create",
                          params: { clientId: client.id },
                        })
                      }
                    >
                      <Text style={styles.inlineCreateButtonText}>
                        + Add First Product
                      </Text>
                    </Pressable>

                    <Pressable
                      style={styles.inlineCatalogButton}
                      onPress={openCatalog}
                    >
                      <Text style={styles.inlineCatalogButtonText}>
                        Open Catalog
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                products.map((product, index) => {
                  const amount = getProductAmount(product);
                  const stock = getProductStock(product);

                  return (
                    <View
                      key={product.id}
                      style={[
                        styles.productItem,
                        index === products.length - 1 && styles.productItemLast,
                      ]}
                    >
                      <Pressable onPress={() => openProduct(product)}>
                        <Text style={styles.productTitle}>
                          {getProductTitle(product)}
                        </Text>

                        {!!product.status && (
                          <Text style={styles.productMeta}>
                            Status: {String(product.status)}
                          </Text>
                        )}

                        {!!product.product_type && (
                          <Text style={styles.productMeta}>
                            Type: {String(product.product_type)}
                          </Text>
                        )}

                        {!!product.sku && (
                          <Text style={styles.productMeta}>
                            SKU: {String(product.sku)}
                          </Text>
                        )}

                        {!!product.category && (
                          <Text style={styles.productMeta}>
                            Category: {String(product.category)}
                          </Text>
                        )}

                        {amount !== null && amount !== undefined && amount !== "" && (
                          <Text style={styles.productMeta}>
                            Amount: {String(amount)}{" "}
                            {product.currency ? String(product.currency) : ""}
                          </Text>
                        )}

                        {stock !== null && stock !== undefined && stock !== "" && (
                          <Text style={styles.productMeta}>
                            Stock: {String(stock)}
                          </Text>
                        )}

                        {!!product.description && (
                          <Text style={styles.productMeta} numberOfLines={2}>
                            {String(product.description)}
                          </Text>
                        )}

                        <Text style={styles.openProductText}>Open Product →</Text>
                      </Pressable>

                      <View style={styles.productActionRow}>
                        <Pressable
                          style={styles.productActionButton}
                          onPress={() => openProduct(product)}
                        >
                          <Text style={styles.productActionButtonText}>
                            View
                          </Text>
                        </Pressable>

                        <Pressable
                          style={styles.productActionButtonSecondary}
                          onPress={openCatalog}
                        >
                          <Text style={styles.productActionButtonSecondaryText}>
                            Order
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Notes</Text>
              <Text style={styles.notesText}>
                {notes && String(notes).trim() ? String(notes) : "-"}
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>System Info</Text>
              {renderRow("Client ID", client.id)}
              {renderRow("Company ID", companyId)}
              {renderRow("Created By", createdBy)}
              {renderRow("Created At", createdAt)}
              {renderRow("Updated At", updatedAt)}
            </View>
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
    marginBottom: 6,
  },
  heroSubtitle: {
    color: "#cbd5e1",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 14,
  },
  statusPill: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  statusActive: {
    backgroundColor: "#dcfce7",
  },
  statusInactive: {
    backgroundColor: "#fee2e2",
  },
  statusText: {
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  statusTextActive: {
    color: "#166534",
  },
  statusTextInactive: {
    color: "#991b1b",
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
  commerceGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 12,
  },
  commerceButton: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  commerceButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 14,
  },
  commerceHint: {
    fontSize: 13,
    color: "#64748b",
    lineHeight: 20,
  },
  row: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#eef2f7",
  },
  rowLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#64748b",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  rowValue: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0f172a",
  },
  notesText: {
    fontSize: 15,
    lineHeight: 22,
    color: "#334155",
    fontWeight: "600",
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
  productsLoadingBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
  },
  productsLoadingText: {
    marginTop: 8,
    color: "#64748b",
    fontWeight: "600",
  },
  emptySmallText: {
    fontSize: 14,
    color: "#64748b",
    marginBottom: 12,
  },
  emptyProductActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  inlineCreateButton: {
    alignSelf: "flex-start",
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  inlineCreateButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 14,
  },
  inlineCatalogButton: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  inlineCatalogButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 14,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  smallTopButton: {
    backgroundColor: "#081534",
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  smallTopButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 13,
  },
  productItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eef2f7",
  },
  productItemLast: {
    borderBottomWidth: 0,
  },
  productTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 6,
  },
  productMeta: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 4,
  },
  openProductText: {
    marginTop: 6,
    color: "#081534",
    fontWeight: "800",
  },
  productActionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 10,
  },
  productActionButton: {
    backgroundColor: "#081534",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  productActionButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 13,
  },
  productActionButtonSecondary: {
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  productActionButtonSecondaryText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 13,
  },
});