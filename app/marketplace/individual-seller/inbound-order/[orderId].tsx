import { supabase } from "../../../../src/lib/supabase";
import { Stack, router, useLocalSearchParams } from "expo-router";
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

const PRODUCT_BUCKET = "marketplace-products";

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

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
  description?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type InboundOrderRow = {
  id: string;
  company_id: string;
  supplier_user_id: string;
  supplier_profile_id?: string | null;
  cart_id?: string | null;
  status?: string | null;
  order_total?: number | string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type InboundOrderItemRow = {
  id: string;
  order_id: string;
  product_id?: string | null;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  line_total?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProductRow = {
  id: string;
  title?: string | null;
  description?: string | null;
  category?: string | null;
  image_path?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  image_path?: string | null;
  is_cover?: boolean | null;
  position?: number | null;
  created_at?: string | null;
};

type DisplayItem = {
  id: string;
  productId: string;
  title: string;
  description: string;
  category: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  imageUrl: string;
};

function money(value?: number | string | null) {
  const num = Number(value || 0);
  return `SZL ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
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

function StatusBadge({ label }: { label: string }) {
  const safe = String(label || "pending").toLowerCase();

  const tone =
    safe === "delivered" || safe === "completed"
      ? { bg: "#dcfce7", text: "#166534", border: "#86efac" }
      : safe === "cancelled"
      ? { bg: "#fee2e2", text: "#b91c1c", border: "#fca5a5" }
      : safe === "ready"
      ? { bg: "#cffafe", text: "#155e75", border: "#67e8f9" }
      : safe === "confirmed" || safe === "processing"
      ? { bg: "#dbeafe", text: "#1d4ed8", border: "#93c5fd" }
      : { bg: "#fef3c7", text: "#b45309", border: "#fcd34d" };

  return (
    <View style={[styles.statusBadge, { backgroundColor: tone.bg, borderColor: tone.border }]}>
      <Text style={[styles.statusText, { color: tone.text }]}>{safe.replace(/_/g, " ")}</Text>
    </View>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <Text style={styles.sectionTitle}>{title}</Text>;
}

function InfoLine({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <View style={styles.infoLine}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

export default function IndividualSellerInboundOrderDetailScreen() {
  const params = useLocalSearchParams<{ orderId?: string | string[] }>();
  const orderId = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [createdByProfile, setCreatedByProfile] = useState<ProfileRow | null>(null);
  const [order, setOrder] = useState<InboundOrderRow | null>(null);
  const [items, setItems] = useState<DisplayItem[]>([]);

  const loadData = useCallback(async () => {
    if (!orderId) {
      setErrorText("Missing order id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw new Error(authError.message);

      const user = authData.user;
      if (!user) throw new Error("No logged in user found.");

      const { data: sellerRow, error: sellerError } = await supabase
        .from("seller_profiles")
        .select("id, user_id, display_name, store_name, phone, city, country, description")
        .eq("user_id", user.id)
        .maybeSingle();

      if (sellerError) throw new Error(sellerError.message);

      const safeSeller = (sellerRow as SellerProfileRow | null) || null;
      if (!safeSeller) throw new Error("No seller profile found.");

      setSellerProfile(safeSeller);

      const { data: orderRow, error: orderError } = await supabase
        .from("inbound_orders")
        .select("id, company_id, supplier_user_id, supplier_profile_id, cart_id, status, order_total, created_by, created_at, updated_at")
        .eq("id", orderId)
        .maybeSingle();

      if (orderError) throw new Error(orderError.message);

      const safeOrder = (orderRow as InboundOrderRow | null) || null;
      if (!safeOrder) throw new Error("Order not found.");

      const belongsToThisSeller =
        String(safeOrder.supplier_user_id || "") === String(user.id) ||
        String(safeOrder.supplier_profile_id || "") === String(safeSeller.id);

      if (!belongsToThisSeller) throw new Error("This order does not belong to your seller account.");

      setOrder(safeOrder);

      const [{ data: companyRow, error: companyError }, { data: creatorRow, error: creatorError }] =
        await Promise.all([
          supabase.from("companies").select("id, name, code, description").eq("id", safeOrder.company_id).maybeSingle(),
          safeOrder.created_by
            ? supabase.from("profiles").select("id, full_name").eq("id", safeOrder.created_by).maybeSingle()
            : Promise.resolve({ data: null, error: null } as any),
        ]);

      if (companyError) throw new Error(companyError.message);
      if (creatorError) throw new Error(creatorError.message);

      setCompany((companyRow as CompanyRow | null) || null);
      setCreatedByProfile((creatorRow as ProfileRow | null) || null);

      const { data: itemRows, error: itemsError } = await supabase
        .from("inbound_order_items")
        .select("id, order_id, product_id, quantity, unit_price, line_total, created_at, updated_at")
        .eq("order_id", safeOrder.id)
        .order("created_at", { ascending: true });

      if (itemsError) throw new Error(itemsError.message);

      const safeItemRows = (itemRows as InboundOrderItemRow[]) ?? [];

      if (safeItemRows.length === 0) {
        setItems([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const productIds = safeItemRows.map((item) => item.product_id).filter((value): value is string => !!value);

      let productMap = new Map<string, ProductRow>();
      let imageMap = new Map<string, ProductImageRow>();

      if (productIds.length > 0) {
        const [{ data: productRows, error: productsError }, { data: imageRows, error: imageError }] =
          await Promise.all([
            supabase
              .from("marketplace_products")
              .select("id, title, description, category, image_path, updated_at, created_at")
              .in("id", productIds),
            supabase
              .from("marketplace_product_images")
              .select("id, product_id, image_path, is_cover, position, created_at")
              .in("product_id", productIds)
              .order("is_cover", { ascending: false })
              .order("position", { ascending: true })
              .order("created_at", { ascending: true }),
          ]);

        if (productsError) throw new Error(productsError.message);
        if (imageError) throw new Error(imageError.message);

        for (const row of (productRows as ProductRow[]) ?? []) productMap.set(row.id, row);

        for (const row of (imageRows as ProductImageRow[]) ?? []) {
          if (!imageMap.has(row.product_id)) imageMap.set(row.product_id, row);
        }
      }

      const displayItems: DisplayItem[] = safeItemRows.map((item) => {
        const product = item.product_id ? productMap.get(item.product_id) : undefined;
        const imageRow = item.product_id ? imageMap.get(item.product_id) : undefined;

        const imageUrl = imageRow?.image_path
          ? resolveImageUrl(imageRow.image_path, imageRow.created_at || null)
          : resolveImageUrl(product?.image_path || "", product?.updated_at || product?.created_at || null);

        const quantity = Number(item.quantity || 0);
        const unitPrice = Number(item.unit_price || 0);
        const lineTotal =
          item.line_total !== null && item.line_total !== undefined
            ? Number(item.line_total || 0)
            : quantity * unitPrice;

        return {
          id: item.id,
          productId: item.product_id || "",
          title: product?.title || "Untitled Product",
          description: product?.description || "",
          category: product?.category || "",
          quantity,
          unitPrice,
          lineTotal,
          imageUrl,
        };
      });

      setItems(displayItems);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load inbound order.");
      setOrder(null);
      setItems([]);
      setLoading(false);
      setRefreshing(false);
    }
  }, [orderId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const totalItems = useMemo(() => items.reduce((sum, item) => sum + item.quantity, 0), [items]);

  const orderTotal = useMemo(() => {
    if (order?.order_total !== null && order?.order_total !== undefined) return Number(order.order_total || 0);
    return items.reduce((sum, item) => sum + item.lineTotal, 0);
  }, [items, order?.order_total]);

  const updateOrderStatus = useCallback(
    async (nextStatus: string) => {
      if (!order) return;
      if (String(order.status || "").toLowerCase() === nextStatus.toLowerCase()) return;

      try {
        setSaving(true);

        const { error } = await supabase
          .from("inbound_orders")
          .update({ status: nextStatus, updated_at: new Date().toISOString() })
          .eq("id", order.id);

        if (error) throw new Error(error.message);

        setSaving(false);
        await loadData();
      } catch (err: any) {
        setSaving(false);
        Alert.alert("Status update failed", err?.message || "Could not update order.");
      }
    },
    [loadData, order]
  );

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.bgCircleOne} />
          <View style={styles.bgCircleTwo} />
          <View style={styles.centerBox}>
            <ActivityIndicator color="#075985" />
            <Text style={styles.loadingText}>Loading inbound order...</Text>
          </View>
        </SafeAreaView>
      </>
    );
  }

  if (!order) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.bgCircleOne} />
          <View style={styles.bgCircleTwo} />

          <View style={styles.fixedHeader}>
            <Pressable onPress={() => router.back()} style={styles.iconBackButton}>
              <Text style={styles.iconBackText}>‹</Text>
            </Pressable>

            <View style={styles.headerCenter}>
              <Text style={styles.headerTitle}>Inbound Order</Text>
              <Text style={styles.headerSubtitle}>Order not found</Text>
            </View>

            <View style={styles.headerRightSpace} />
          </View>

          <View style={styles.container}>
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Order not found</Text>
              <Text style={styles.errorText}>{errorText || "Missing order."}</Text>

              <Pressable onPress={() => router.replace("/marketplace/individual-seller/orders")} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>Back to Seller Orders</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      </>
    );
  }

  const safeStatus = String(order.status || "pending").toLowerCase();
  const companyName = company?.name || "Company";
  const createdByName = createdByProfile?.full_name || "Unknown";
  const sellerName = sellerProfile?.store_name || sellerProfile?.display_name || "Seller";

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.bgCircleOne} />
        <View style={styles.bgCircleTwo} />

        <View style={styles.fixedHeader}>
          <Pressable onPress={() => router.back()} style={styles.iconBackButton}>
            <Text style={styles.iconBackText}>‹</Text>
          </Pressable>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Inbound Order</Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {companyName}
            </Text>
          </View>

          <View style={styles.headerActions}>
            {safeStatus === "pending" ? (
              <Pressable onPress={() => updateOrderStatus("confirmed")} disabled={saving} style={styles.topActionButton}>
                <Text style={styles.topActionText}>Confirm</Text>
              </Pressable>
            ) : null}

            {["confirmed", "processing"].includes(safeStatus) ? (
              <Pressable onPress={() => updateOrderStatus("ready")} disabled={saving} style={styles.topActionButton}>
                <Text style={styles.topActionText}>Ready</Text>
              </Pressable>
            ) : null}

            {safeStatus === "ready" ? (
              <Pressable onPress={() => updateOrderStatus("delivered")} disabled={saving} style={styles.topActionButton}>
                <Text style={styles.topActionText}>Done</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <View style={styles.topSummary}>
            <StatusBadge label={safeStatus} />
            <Text style={styles.bigTotal}>{money(orderTotal)}</Text>
            <Text style={styles.summarySmall}>
              {items.length} lines · {totalItems} items
            </Text>
          </View>

          {!["delivered", "completed", "cancelled"].includes(safeStatus) ? (
            <Pressable
              onPress={() =>
                Alert.alert("Cancel Order", "Are you sure you want to cancel this order?", [
                  { text: "No" },
                  { text: "Yes", style: "destructive", onPress: () => updateOrderStatus("cancelled") },
                ])
              }
              disabled={saving}
              style={styles.cancelPlainButton}
            >
              <Text style={styles.cancelPlainText}>Cancel order</Text>
            </Pressable>
          ) : null}

          <View style={styles.divider} />

          <SectionTitle title="Order Summary" />
          <InfoLine label="Order ID" value={order.id} />
          <InfoLine label="Company" value={companyName} />
          <InfoLine label="Company Code" value={company?.code || "—"} />
          <InfoLine label="Created By" value={createdByName} />
          <InfoLine label="Created" value={order.created_at ? new Date(order.created_at).toLocaleString() : "—"} />
          <InfoLine label="Updated" value={order.updated_at ? new Date(order.updated_at).toLocaleString() : "—"} />

          <View style={styles.divider} />

          <SectionTitle title="Supplier Details" />
          <InfoLine label="Store" value={sellerName} />
          <InfoLine label="Phone" value={sellerProfile?.phone || "—"} />
          <InfoLine
            label="Location"
            value={`${sellerProfile?.city || "—"}${sellerProfile?.city && sellerProfile?.country ? ", " : ""}${sellerProfile?.country || ""}`}
          />

          <View style={styles.divider} />

          <SectionTitle title={`Order Items (${items.length})`} />

          {items.length === 0 ? (
            <Text style={styles.emptyText}>No order items found for this inbound order.</Text>
          ) : (
            items.map((item, index) => (
              <View key={item.id} style={[styles.itemRow, index === items.length - 1 && { borderBottomWidth: 0 }]}>
                {item.imageUrl ? (
                  <Image source={{ uri: item.imageUrl }} style={styles.itemImage} resizeMode="cover" />
                ) : (
                  <View style={styles.itemImageFallback}>
                    <Text style={styles.itemImageFallbackText}>IMG</Text>
                  </View>
                )}

                <View style={styles.itemBody}>
                  <Text style={styles.itemTitle}>{item.title}</Text>
                  <Text style={styles.itemMeta}>{item.category || "No category"}</Text>
                  <Text style={styles.itemMeta} numberOfLines={2}>
                    {item.description?.trim() ? item.description : "No description"}
                  </Text>

                  <View style={styles.itemBottomLine}>
                    <Text style={styles.itemQty}>Qty {item.quantity}</Text>
                    <Text style={styles.itemTotal}>{money(item.lineTotal)}</Text>
                  </View>

                  <Text style={styles.itemUnit}>Unit: {money(item.unitPrice)}</Text>
                </View>
              </View>
            ))
          )}

          {!!errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#eaf7ff",
  },
  bgCircleOne: {
    position: "absolute",
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(125, 211, 252, 0.35)",
    top: -90,
    right: -90,
  },
  bgCircleTwo: {
    position: "absolute",
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: "rgba(186, 230, 253, 0.55)",
    bottom: 80,
    left: -120,
  },
  fixedHeader: {
    minHeight: 66,
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(14, 116, 144, 0.14)",
    backgroundColor: "rgba(234, 247, 255, 0.92)",
  },
  iconBackButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBackText: {
    fontSize: 36,
    lineHeight: 38,
    color: "#075985",
    fontWeight: "300",
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 8,
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: "#0f172a",
    letterSpacing: 0.2,
  },
  headerSubtitle: {
    marginTop: 2,
    fontSize: 11,
    color: "#0369a1",
    fontWeight: "700",
    maxWidth: 190,
  },
  headerRightSpace: {
    width: 42,
  },
  headerActions: {
    width: 82,
    alignItems: "flex-end",
  },
  topActionButton: {
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: "#075985",
    alignItems: "center",
    justifyContent: "center",
  },
  topActionText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "900",
  },
  container: {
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
    fontSize: 14,
    color: "#0369a1",
    fontWeight: "700",
  },
  topSummary: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 10,
  },
  bigTotal: {
    marginTop: 10,
    fontSize: 28,
    fontWeight: "900",
    color: "#0f172a",
  },
  summarySmall: {
    marginTop: 3,
    fontSize: 12,
    color: "#0369a1",
    fontWeight: "700",
  },
  statusBadge: {
    alignSelf: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusText: {
    fontWeight: "900",
    fontSize: 11,
    textTransform: "capitalize",
  },
  cancelPlainButton: {
    alignSelf: "center",
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  cancelPlainText: {
    color: "#b91c1c",
    fontSize: 12,
    fontWeight: "800",
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(14, 116, 144, 0.16)",
    marginVertical: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 10,
  },
  infoLine: {
    paddingVertical: 7,
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(14, 116, 144, 0.09)",
    gap: 12,
  },
  infoLabel: {
    width: 105,
    fontSize: 12,
    color: "#0369a1",
    fontWeight: "800",
  },
  infoValue: {
    flex: 1,
    fontSize: 12,
    color: "#334155",
    fontWeight: "600",
  },
  emptyText: {
    fontSize: 13,
    color: "#64748b",
    lineHeight: 20,
  },
  itemRow: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(14, 116, 144, 0.14)",
  },
  itemImage: {
    width: 72,
    height: 72,
    borderRadius: 14,
    backgroundColor: "#dbeafe",
  },
  itemImageFallback: {
    width: 72,
    height: 72,
    borderRadius: 14,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
  },
  itemImageFallbackText: {
    color: "#0369a1",
    fontWeight: "900",
    fontSize: 11,
  },
  itemBody: {
    flex: 1,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 3,
  },
  itemMeta: {
    fontSize: 12,
    color: "#64748b",
    marginBottom: 2,
  },
  itemBottomLine: {
    marginTop: 5,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  itemQty: {
    fontSize: 12,
    color: "#0369a1",
    fontWeight: "800",
  },
  itemTotal: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
  },
  itemUnit: {
    marginTop: 2,
    fontSize: 11,
    color: "#64748b",
    fontWeight: "700",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254, 242, 242, 0.9)",
    borderRadius: 18,
    padding: 16,
    marginTop: 14,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
    fontSize: 16,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 12,
  },
  primaryButton: {
    marginTop: 6,
    backgroundColor: "#075985",
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "900",
  },
});