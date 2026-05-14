import { router } from "expo-router";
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
import { supabase } from "../../../src/lib/supabase";

const PRODUCT_IMAGE_BUCKET = "marketplace-products"; // change only this if your real bucket name is different

type SellerProfile = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
};

type MarketplaceOrderRow = {
  id: string;
  seller_id: string;
  buyer_profile_id?: string | null;
  buyer_user_id?: string | null;
  order_number?: string | null;
  order_status?: string | null;
  payment_status?: string | null;
  source_type?: string | null;
  created_at?: string | null;
};

type MarketplaceOrderItemRow = {
  id: string;
  order_id: string;
  product_id?: string | null;
  quantity?: number | null;
};

type MarketplaceProductRow = {
  id: string;
  title?: string | null;
  image_path?: string | null;
};

type CompanySupplierRow = {
  id: string;
  company_id: string;
  relationship_status?: string | null;
};

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
};

type InboundOrderRow = {
  id: string;
  company_id: string;
  supplier_user_id?: string | null;
  supplier_profile_id?: string | null;
  status?: string | null;
  created_at?: string | null;
};

type OrderFilter =
  | "all"
  | "pending"
  | "processing"
  | "out_for_delivery"
  | "completed";

function SmallStat({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.smallStat}>
      <Text style={styles.smallStatValue}>{value}</Text>
      <Text style={styles.smallStatLabel}>{label}</Text>
    </View>
  );
}

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.filterChip, active && styles.filterChipActive]}
    >
      <Text
        style={[styles.filterChipText, active && styles.filterChipTextActive]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function getImageUrl(imagePath?: string | null) {
  if (!imagePath) return null;

  const safe = String(imagePath).trim();
  if (!safe) return null;

  if (safe.startsWith("http://") || safe.startsWith("https://")) {
    return safe;
  }

  const { data } = supabase.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(safe);
  return data?.publicUrl || null;
}

export default function IndividualSellerOrdersScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [profile, setProfile] = useState<SellerProfile | null>(null);
  const [orders, setOrders] = useState<MarketplaceOrderRow[]>([]);
  const [orderItems, setOrderItems] = useState<MarketplaceOrderItemRow[]>([]);
  const [productsById, setProductsById] = useState<Record<string, MarketplaceProductRow>>({});
  const [companySuppliers, setCompanySuppliers] = useState<CompanySupplierRow[]>([]);
  const [companiesById, setCompaniesById] = useState<Record<string, CompanyRow>>({});
  const [companyOrders, setCompanyOrders] = useState<InboundOrderRow[]>([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setErrorText(null);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const { data: sellerProfile, error: sellerError } = await supabase
        .from("seller_profiles")
        .select("id, user_id, display_name, store_name")
        .eq("user_id", user.id)
        .maybeSingle();

      if (sellerError) throw sellerError;

      if (!sellerProfile) {
        router.replace("/auth/seller-profile");
        return;
      }

      const safeProfile = sellerProfile as SellerProfile;
      setProfile(safeProfile);

      const [
        { data: marketplaceOrders, error: marketplaceOrdersError },
        { data: supplierRows, error: suppliersError },
        { data: inboundRows, error: inboundError },
      ] = await Promise.all([
        supabase
          .from("marketplace_orders")
          .select(
            "id, seller_id, buyer_profile_id, buyer_user_id, order_number, order_status, payment_status, source_type, created_at"
          )
          .eq("seller_id", safeProfile.id)
          .order("created_at", { ascending: false }),

        supabase
          .from("company_suppliers")
          .select("id, company_id, relationship_status")
          .eq("supplier_user_id", user.id),

        supabase
          .from("inbound_orders")
          .select("id, company_id, supplier_user_id, supplier_profile_id, status, created_at")
          .or(`supplier_user_id.eq.${user.id},supplier_profile_id.eq.${safeProfile.id}`)
          .order("created_at", { ascending: false }),
      ]);

      if (marketplaceOrdersError) throw marketplaceOrdersError;
      if (suppliersError) throw suppliersError;
      if (inboundError) throw inboundError;

      const safeOrders = ((marketplaceOrders as MarketplaceOrderRow[]) ?? []).filter(
        (row) => {
          const source = String(row.source_type || "").toLowerCase();
          return source.includes("individual") || source === "";
        }
      );

      const safeSuppliers = (supplierRows as CompanySupplierRow[]) ?? [];
      const safeInboundRows = (inboundRows as InboundOrderRow[]) ?? [];

      setOrders(safeOrders);
      setCompanySuppliers(safeSuppliers);
      setCompanyOrders(safeInboundRows);

      const orderIds = safeOrders.map((row) => row.id);

      if (orderIds.length > 0) {
        const { data: itemRows, error: itemError } = await supabase
          .from("marketplace_order_items")
          .select("id, order_id, product_id, quantity")
          .in("order_id", orderIds);

        if (itemError) throw itemError;

        const safeItems = (itemRows as MarketplaceOrderItemRow[]) ?? [];
        setOrderItems(safeItems);

        const productIds = Array.from(
          new Set(safeItems.map((item) => item.product_id).filter(Boolean))
        ) as string[];

        if (productIds.length > 0) {
          const { data: productRows, error: productError } = await supabase
            .from("marketplace_products")
            .select("id, title, image_path")
            .in("id", productIds);

          if (productError) throw productError;

          const map: Record<string, MarketplaceProductRow> = {};
          for (const row of (productRows as MarketplaceProductRow[]) ?? []) {
            map[row.id] = row;
          }
          setProductsById(map);
        } else {
          setProductsById({});
        }
      } else {
        setOrderItems([]);
        setProductsById({});
      }

      const companyIds = Array.from(
        new Set(safeSuppliers.map((row) => row.company_id).filter(Boolean))
      );

      if (companyIds.length > 0) {
        const { data: companyRows, error: companyError } = await supabase
          .from("companies")
          .select("id, name, code")
          .in("id", companyIds);

        if (companyError) throw companyError;

        const map: Record<string, CompanyRow> = {};
        for (const row of (companyRows as CompanyRow[]) ?? []) {
          map[row.id] = row;
        }
        setCompaniesById(map);
      } else {
        setCompaniesById({});
      }
    } catch (error: any) {
      console.error("load seller orders error:", error);
      setErrorText(error?.message || "Failed to load seller orders.");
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

  const filteredOrders = useMemo(() => {
    let result = [...orders];

    if (filter !== "all") {
      result = result.filter(
        (item) => String(item.order_status || "").toLowerCase() === filter
      );
    }

    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter((item) => {
        return (
          String(item.order_number || "").toLowerCase().includes(q) ||
          String(item.order_status || "").toLowerCase().includes(q) ||
          String(item.payment_status || "").toLowerCase().includes(q) ||
          String(item.source_type || "").toLowerCase().includes(q) ||
          String(item.buyer_profile_id || "").toLowerCase().includes(q) ||
          String(item.buyer_user_id || "").toLowerCase().includes(q)
        );
      });
    }

    return result;
  }, [orders, filter, search]);

  const counts = useMemo(() => {
    return {
      all: orders.length,
      pending: orders.filter(
        (o) => String(o.order_status || "").toLowerCase() === "pending"
      ).length,
      processing: orders.filter(
        (o) => String(o.order_status || "").toLowerCase() === "processing"
      ).length,
      out_for_delivery: orders.filter(
        (o) => String(o.order_status || "").toLowerCase() === "out_for_delivery"
      ).length,
      completed: orders.filter(
        (o) => String(o.order_status || "").toLowerCase() === "completed"
      ).length,
    };
  }, [orders]);

  const companyPendingCount = useMemo(() => {
    return companyOrders.filter((row) => {
      const status = String(row.status || "").toLowerCase();
      return [
        "pending",
        "confirmed",
        "processing",
        "ready",
        "out_for_delivery",
      ].includes(status);
    }).length;
  }, [companyOrders]);

  const approvedCompanies = useMemo(() => {
    return companySuppliers.filter((row) => {
      const status = String(row.relationship_status || "").toLowerCase();
      return status === "approved" || status === "active";
    });
  }, [companySuppliers]);

  const itemsByOrderId = useMemo(() => {
    const map: Record<string, MarketplaceOrderItemRow[]> = {};
    for (const item of orderItems) {
      if (!map[item.order_id]) map[item.order_id] = [];
      map[item.order_id].push(item);
    }
    return map;
  }, [orderItems]);

  const updateMarketplaceOrderStatus = useCallback(
    async (orderId: string, nextStatus: string) => {
      try {
        setSavingId(orderId);

        const { error } = await supabase
          .from("marketplace_orders")
          .update({ order_status: nextStatus })
          .eq("id", orderId);

        if (error) throw error;

        setOrders((current) =>
          current.map((item) =>
            item.id === orderId ? { ...item, order_status: nextStatus } : item
          )
        );
      } catch (error: any) {
        console.error("updateMarketplaceOrderStatus error:", error);
        Alert.alert(
          "Status update failed",
          error?.message || "Could not update order status."
        );
      } finally {
        setSavingId(null);
      }
    },
    []
  );

  const updateMarketplacePaymentStatus = useCallback(
    async (orderId: string, nextPaymentStatus: string) => {
      try {
        setSavingId(orderId);

        const { error } = await supabase
          .from("marketplace_orders")
          .update({ payment_status: nextPaymentStatus })
          .eq("id", orderId);

        if (error) throw error;

        setOrders((current) =>
          current.map((item) =>
            item.id === orderId
              ? { ...item, payment_status: nextPaymentStatus }
              : item
          )
        );
      } catch (error: any) {
        console.error("updateMarketplacePaymentStatus error:", error);
        Alert.alert(
          "Payment update failed",
          error?.message || "Could not update payment state."
        );
      } finally {
        setSavingId(null);
      }
    },
    []
  );

  const openCompanyOrders = useCallback((companyId?: string) => {
    if (!companyId) return;

    router.push({
      pathname: "/marketplace/individual-seller/company-orders/[companyId]",
      params: { companyId },
    });
  }, []);

  const formatStatus = (value?: string | null) => {
    const safe = String(value || "pending").trim().toLowerCase();
    if (safe === "out_for_delivery") return "Delivery";
    return safe.charAt(0).toUpperCase() + safe.slice(1);
  };

  const formatDate = (value?: string | null) => {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleDateString() + ", " + date.toLocaleTimeString();
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading seller orders...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.container}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topRow}>
            <Pressable
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace("/marketplace/individual-seller");
              }}
              style={styles.backButton}
            >
              <Text style={styles.backButtonText}>← Back</Text>
            </Pressable>
          </View>

          <View style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <Text style={styles.heroTitle}>
                {profile?.store_name || profile?.display_name || "Your Store"}
              </Text>

              <Pressable
                onPress={() => setMenuOpen((prev) => !prev)}
                style={styles.menuDotsButton}
              >
                <Text style={styles.menuDotsText}>⋯</Text>
              </Pressable>
            </View>

            {menuOpen ? (
              <View style={styles.heroStatsRow}>
                <SmallStat label="All" value={counts.all} />
                <SmallStat label="Pending" value={counts.pending} />
                <SmallStat label="Processing" value={counts.processing} />
                <SmallStat label="Delivery" value={counts.out_for_delivery} />
                <SmallStat label="Done" value={counts.completed} />
              </View>
            ) : null}
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Company Order Channels</Text>

            <View style={styles.companyListWrap}>
              {approvedCompanies.length === 0 ? (
                <Text style={styles.emptyText}>No approved companies yet.</Text>
              ) : (
                approvedCompanies.map((item) => {
                  const company = companiesById[item.company_id];
                  const name = company?.name || company?.code || "Company";

                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => openCompanyOrders(item.company_id)}
                      style={styles.companyCard}
                    >
                      <View>
                        <Text style={styles.companyCardTitle}>{name}</Text>
                        <Text style={styles.companyCardMeta}>
                          Pending: {companyPendingCount}
                        </Text>
                      </View>

                      <View style={styles.companyOpenPill}>
                        <Text style={styles.companyOpenPillText}>Open</Text>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>
          </View>

          <View style={styles.searchHeaderRow}>
            <Pressable
              onPress={() => setSearchOpen((prev) => !prev)}
              style={styles.searchIconOnlyButton}
            >
              <Text style={styles.searchIconOnlyText}>⌕</Text>
            </Pressable>
          </View>

          {searchOpen ? (
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search order, buyer, payment, source..."
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
            />
          ) : null}

          <View style={styles.filterRow}>
            <FilterChip
              label="All"
              active={filter === "all"}
              onPress={() => setFilter("all")}
            />
            <FilterChip
              label="Pending"
              active={filter === "pending"}
              onPress={() => setFilter("pending")}
            />
            <FilterChip
              label="Processing"
              active={filter === "processing"}
              onPress={() => setFilter("processing")}
            />
            <FilterChip
              label="Delivery"
              active={filter === "out_for_delivery"}
              onPress={() => setFilter("out_for_delivery")}
            />
            <FilterChip
              label="Done"
              active={filter === "completed"}
              onPress={() => setFilter("completed")}
            />
          </View>

          {errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}

          {filteredOrders.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No marketplace orders found</Text>
              <Text style={styles.emptyText}>
                When buyers place orders, they will appear here.
              </Text>
            </View>
          ) : (
            <View style={styles.orderListWrap}>
              {filteredOrders.map((order) => {
                const currentStatus = String(order.order_status || "pending").toLowerCase();
                const currentPayment = String(order.payment_status || "unpaid").toLowerCase();
                const isSaving = savingId === order.id;
                const items = itemsByOrderId[order.id] || [];
                const firstItem = items[0];
                const firstProduct =
                  firstItem?.product_id ? productsById[firstItem.product_id] : null;
                const firstProductTitle =
                  firstProduct?.title || "Ordered product";
                const imageUrl = getImageUrl(firstProduct?.image_path);

                return (
                  <Pressable
                    key={order.id}
                    onPress={() =>
                      router.push({
                    pathname: "/marketplace/individual-seller/order/[orderId]",
                    params: { orderId: order.id },
                    })
                  }
                    style={styles.orderCard}
                  >
                    <View style={styles.orderCardTop}>
                      <View style={styles.productPreviewWrap}>
                        {imageUrl ? (
                          <Image
                            source={{ uri: imageUrl }}
                            style={styles.productPreviewImage}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={styles.productPreviewBox}>
                            <Text style={styles.productPreviewText}>
                              {firstProductTitle.trim().charAt(0).toUpperCase() || "P"}
                            </Text>
                          </View>
                        )}

                        {items.length > 1 ? (
                          <View style={styles.itemsCountBadge}>
                            <Text style={styles.itemsCountBadgeText}>
                              {items.length}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.orderMainInfo}>
                        <View style={styles.orderTitleRow}>
                          <Text numberOfLines={1} style={styles.orderNumber}>
                            {order.order_number || "Order"}
                          </Text>

                          <View
                            style={[
                              styles.statusBadge,
                              currentStatus === "completed"
                                ? styles.statusBadgeDone
                                : currentStatus === "out_for_delivery"
                                ? styles.statusBadgeDelivery
                                : currentStatus === "processing"
                                ? styles.statusBadgeProcessing
                                : styles.statusBadgePending,
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusBadgeText,
                                currentStatus === "completed"
                                  ? styles.statusBadgeTextDone
                                  : currentStatus === "out_for_delivery"
                                  ? styles.statusBadgeTextDelivery
                                  : currentStatus === "processing"
                                  ? styles.statusBadgeTextProcessing
                                  : styles.statusBadgeTextPending,
                              ]}
                            >
                              {formatStatus(order.order_status)}
                            </Text>
                          </View>
                        </View>

                        <Text numberOfLines={1} style={styles.productTitle}>
                          {firstProductTitle}
                        </Text>

                        <Text style={styles.metaText}>
                          Buyer: {order.buyer_profile_id || "—"}
                        </Text>
                        <Text style={styles.metaText}>
                          Source: {order.source_type || "individual_public"}
                        </Text>

                        <View
                          style={[
                            styles.paymentBadge,
                            currentPayment === "paid"
                              ? styles.paymentBadgePaid
                              : styles.paymentBadgeUnpaid,
                          ]}
                        >
                          <Text
                            style={[
                              styles.paymentBadgeText,
                              currentPayment === "paid"
                                ? styles.paymentBadgeTextPaid
                                : styles.paymentBadgeTextUnpaid,
                            ]}
                          >
                            {currentPayment === "paid" ? "Paid" : "Unpaid"}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  backButton: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d6e4ff",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "900",
  },
  heroCard: {
    backgroundColor: "rgba(230, 240, 255, 0.65)",
    borderRadius: 24,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#bcd2ff",
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 20,
    fontWeight: "900",
    flex: 1,
  },
  menuDotsButton: {
    width: 40,
    height: 40,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  menuDotsText: {
    color: "#23408e",
    fontSize: 20,
    fontWeight: "900",
    marginTop: -4,
  },
  heroStatsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  sectionCard: {
    backgroundColor: "rgba(255,255,255,0.88)",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "900",
    marginBottom: 12,
  },
  smallStat: {
    minWidth: 72,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  smallStatValue: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 1,
  },
  smallStatLabel: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
  companyListWrap: {
    gap: 10,
  },
  companyCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 18,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  companyCardTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 4,
  },
  companyCardMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
  },
  companyOpenPill: {
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  companyOpenPillText: {
    color: "#23408e",
    fontWeight: "800",
    fontSize: 12,
  },
  searchHeaderRow: {
    alignItems: "flex-start",
    marginBottom: 10,
  },
  searchIconOnlyButton: {
    width: 40,
    height: 40,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  searchIconOnlyText: {
    color: "#23408e",
    fontSize: 16,
    fontWeight: "900",
  },
  searchInput: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: "#111827",
    fontWeight: "600",
    marginBottom: 12,
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 14,
  },
  filterChip: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  filterChipActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  filterChipText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 13,
  },
  filterChipTextActive: {
    color: "#ffffff",
  },
  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  errorTitle: {
    color: "#b91c1c",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 4,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 18,
    padding: 16,
  },
  emptyTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 6,
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    fontSize: 13,
    fontWeight: "600",
  },
  orderListWrap: {
    gap: 12,
  },
  orderCard: {
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 22,
    padding: 14,
  },
  orderCardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  productPreviewWrap: {
    position: "relative",
  },
  productPreviewBox: {
    width: 58,
    height: 58,
    borderRadius: 16,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  productPreviewImage: {
    width: 58,
    height: 58,
    borderRadius: 16,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  productPreviewText: {
    color: "#23408e",
    fontWeight: "900",
    fontSize: 20,
  },
  itemsCountBadge: {
    position: "absolute",
    right: -6,
    top: -6,
    minWidth: 22,
    height: 22,
    borderRadius: 999,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  itemsCountBadgeText: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 10,
  },
  orderMainInfo: {
    flex: 1,
  },
  orderTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 4,
  },
  orderNumber: {
    flex: 1,
    color: "#111827",
    fontWeight: "900",
    fontSize: 16,
  },
  productTitle: {
    color: "#23408e",
    fontWeight: "800",
    fontSize: 13,
    marginBottom: 6,
  },
  orderDate: {
    color: "#64748b",
    fontWeight: "600",
    fontSize: 12,
    marginBottom: 10,
  },
  statusBadge: {
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderWidth: 1,
  },
  statusBadgePending: {
    backgroundColor: "#fef3c7",
    borderColor: "#fde68a",
  },
  statusBadgeProcessing: {
    backgroundColor: "#dbeafe",
    borderColor: "#bfdbfe",
  },
  statusBadgeDelivery: {
    backgroundColor: "#ede9fe",
    borderColor: "#ddd6fe",
  },
  statusBadgeDone: {
    backgroundColor: "#dcfce7",
    borderColor: "#bbf7d0",
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "900",
  },
  statusBadgeTextPending: {
    color: "#92400e",
  },
  statusBadgeTextProcessing: {
    color: "#1d4ed8",
  },
  statusBadgeTextDelivery: {
    color: "#6d28d9",
  },
  statusBadgeTextDone: {
    color: "#166534",
  },
  metaText: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  paymentBadge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  paymentBadgePaid: {
    backgroundColor: "#ecfdf5",
    borderColor: "#86efac",
  },
  paymentBadgeUnpaid: {
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
  },
  paymentBadgeText: {
    fontSize: 11,
    fontWeight: "900",
  },
  paymentBadgeTextPaid: {
    color: "#166534",
  },
  paymentBadgeTextUnpaid: {
    color: "#b91c1c",
  },
  expandedWrap: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#dbe7ff",
  },
  productListWrap: {
    gap: 8,
    marginBottom: 12,
  },
  productRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    padding: 10,
  },
  productRowThumb: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  productRowImage: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  productRowThumbText: {
    color: "#23408e",
    fontWeight: "900",
    fontSize: 16,
  },
  productRowTitle: {
    color: "#111827",
    fontWeight: "800",
    fontSize: 13,
    marginBottom: 2,
  },
  productRowMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
  },
  actionSection: {
    marginTop: 2,
    marginBottom: 10,
  },
  actionTitle: {
    color: "#111827",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 8,
  },
  actionRowSmall: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  actionChipSmall: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  actionChipActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  actionChipTextSmall: {
    color: "#111827",
    fontWeight: "800",
    fontSize: 11,
  },
  actionChipTextActive: {
    color: "#ffffff",
  },
  paymentPaid: {
    backgroundColor: "#ecfdf5",
    borderColor: "#86efac",
  },
  paymentPaidText: {
    color: "#166534",
  },
  paymentUnpaid: {
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
  },
  paymentUnpaidText: {
    color: "#b91c1c",
  },
  savingText: {
    marginTop: 2,
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },
});