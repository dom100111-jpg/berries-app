import { supabase } from "../../../../src/lib/supabase";
import { Stack, router, useLocalSearchParams } from "expo-router";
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

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
  description?: string | null;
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

type CompanySupplierRow = {
  id: string;
  company_id: string;
  supplier_user_id?: string | null;
  supplier_profile_id?: string | null;
  relationship_status?: string | null;
  display_name?: string | null;
  business_name?: string | null;
  approved_at?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type InboundOrderRow = {
  id: string;
  company_id: string;
  supplier_user_id?: string | null;
  supplier_profile_id?: string | null;
  cart_id?: string | null;
  status?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
  order_total?: number | string | null;
  currency?: string | null;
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
};

type MarketplaceProductRow = {
  id: string;
  title?: string | null;
  description?: string | null;
  category?: string | null;
  image_path?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type ShipmentRow = {
  id: string;
  order_id?: string | null;
  tracking_code?: string | null;
  delivery_status?: string | null;
  current_status?: string | null;
};

type OrderDisplayRow = InboundOrderRow & {
  total_items: number;
  lines_count: number;
  first_product_title: string;
};

function money(value?: string | number | null, currency?: string | null) {
  const num = Number(value || 0);
  return `${currency || "SZL"} ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
}

function shortId(id?: string | null) {
  if (!id) return "—";
  return `#${id.slice(0, 8)}`;
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";

  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(
    d.getDate()
  ).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

function cleanStatus(value?: string | null) {
  return String(value || "pending").replace(/_/g, " ");
}

function safeText(value?: string | number | null) {
  if (value === null || value === undefined || String(value).trim() === "") return "—";
  return String(value);
}

function StatusBadge({ label }: { label: string }) {
  const safe = String(label || "pending").toLowerCase();

  const good = ["paid", "active", "approved", "delivered", "completed"].includes(safe);
  const bad = ["cancelled", "rejected", "failed"].includes(safe);
  const blue = ["confirmed", "processing", "ready", "out_for_delivery"].includes(safe);

  return (
    <View
      style={[
        styles.statusBadge,
        good && styles.statusGood,
        bad && styles.statusBad,
        blue && styles.statusBlue,
      ]}
    >
      <Text
        style={[
          styles.statusText,
          good && styles.statusTextGood,
          bad && styles.statusTextBad,
          blue && styles.statusTextBlue,
        ]}
      >
        {safe.replace(/_/g, " ")}
      </Text>
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  variant = "primary",
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.actionButton,
        variant === "primary" && styles.actionButtonPrimary,
        variant === "secondary" && styles.actionButtonSecondary,
        variant === "danger" && styles.actionButtonDanger,
        disabled && { opacity: 0.55 },
      ]}
    >
      <Text
        style={[
          styles.actionButtonText,
          variant === "primary" && styles.actionButtonTextPrimary,
          variant === "secondary" && styles.actionButtonTextSecondary,
          variant === "danger" && styles.actionButtonTextDanger,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function MiniToggle({
  title,
  open,
  onPress,
}: {
  title: string;
  open: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.miniToggle}>
      <Text style={styles.miniToggleText}>{title}</Text>
      <Text style={styles.miniDots}>{open ? "⌃" : "•••"}</Text>
    </Pressable>
  );
}

function InfoLine({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <View style={styles.infoLine}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{safeText(value)}</Text>
    </View>
  );
}

export default function SellerCompanyOrdersScreen() {
  const params = useLocalSearchParams<{ companyId?: string | string[] }>();
  const companyId = Array.isArray(params.companyId) ? params.companyId[0] : params.companyId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [supplierLink, setSupplierLink] = useState<CompanySupplierRow | null>(null);
  const [orders, setOrders] = useState<OrderDisplayRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [shipmentsByOrderId, setShipmentsByOrderId] = useState<Record<string, ShipmentRow>>({});

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");

  const [actionsOpenMap, setActionsOpenMap] = useState<Record<string, boolean>>({});
  const [detailsOpenMap, setDetailsOpenMap] = useState<Record<string, boolean>>({});
  const [sellerOpenMap, setSellerOpenMap] = useState<Record<string, boolean>>({});

  const toggleMap = (
    setter: React.Dispatch<React.SetStateAction<Record<string, boolean>>>,
    id: string
  ) => {
    setter((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const loadData = useCallback(async () => {
    if (!companyId) {
      setErrorText("Missing company id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) throw new Error("No logged in user found.");

      const [{ data: sellerRow, error: sellerError }, { data: companyRow, error: companyError }] =
        await Promise.all([
          supabase
            .from("seller_profiles")
            .select("id, user_id, display_name, store_name, phone, city, country, description")
            .eq("user_id", user.id)
            .maybeSingle(),

          supabase
            .from("companies")
            .select("id, name, code, description")
            .eq("id", companyId)
            .maybeSingle(),
        ]);

      if (sellerError) throw sellerError;
      if (companyError) throw companyError;

      setSellerProfile((sellerRow as SellerProfileRow) || null);
      setCompany((companyRow as CompanyRow) || null);

      if (!sellerRow) {
        setOrders([]);
        setSupplierLink(null);
        return;
      }

      const safeSeller = sellerRow as SellerProfileRow;

      const { data: supplierRow, error: supplierError } = await supabase
        .from("company_suppliers")
        .select(
          "id, company_id, supplier_user_id, supplier_profile_id, relationship_status, display_name, business_name, approved_at"
        )
        .eq("company_id", companyId)
        .eq("supplier_user_id", user.id)
        .maybeSingle();

      if (supplierError) throw supplierError;

      setSupplierLink((supplierRow as CompanySupplierRow) || null);

      const relationshipStatus = String(
        (supplierRow as CompanySupplierRow | null)?.relationship_status || ""
      ).toLowerCase();

      if (!["approved", "active"].includes(relationshipStatus)) {
        setOrders([]);
        return;
      }

      const { data: orderRows, error: orderError } = await supabase
        .from("inbound_orders")
        .select(
          "id, company_id, supplier_user_id, supplier_profile_id, cart_id, status, payment_status, payment_method, order_total, currency, created_by, created_at, updated_at"
        )
        .eq("company_id", companyId)
        .or(`supplier_user_id.eq.${user.id},supplier_profile_id.eq.${safeSeller.id}`)
        .order("created_at", { ascending: false });

      if (orderError) throw orderError;

      const safeOrders = (orderRows as InboundOrderRow[]) ?? [];

      if (safeOrders.length === 0) {
        setOrders([]);
        setProfilesById({});
        setShipmentsByOrderId({});
        return;
      }

      const orderIds = safeOrders.map((row) => row.id);
      const creatorIds = Array.from(
        new Set(safeOrders.map((row) => row.created_by).filter(Boolean))
      ) as string[];

      const [
        { data: itemRows, error: itemsError },
        { data: shipmentRows, error: shipmentError },
        { data: profileRows, error: profileError },
      ] = await Promise.all([
        supabase
          .from("inbound_order_items")
          .select("id, order_id, product_id, quantity, unit_price, line_total, created_at")
          .in("order_id", orderIds),

        supabase
          .from("shipments")
          .select("id, order_id, tracking_code, delivery_status, current_status")
          .in("order_id", orderIds),

        creatorIds.length > 0
          ? supabase.from("profiles").select("id, full_name").in("id", creatorIds)
          : Promise.resolve({ data: [], error: null } as any),
      ]);

      if (itemsError) throw itemsError;
      if (shipmentError) throw shipmentError;
      if (profileError) throw profileError;

      const profileMap: Record<string, ProfileRow> = {};
      for (const row of ((profileRows as ProfileRow[]) || [])) {
        profileMap[row.id] = row;
      }
      setProfilesById(profileMap);

      const shipmentMap: Record<string, ShipmentRow> = {};
      for (const row of ((shipmentRows as ShipmentRow[]) || [])) {
        if (row.order_id) shipmentMap[row.order_id] = row;
      }
      setShipmentsByOrderId(shipmentMap);

      const safeItems = (itemRows as InboundOrderItemRow[]) ?? [];

      const itemMap = new Map<string, InboundOrderItemRow[]>();
      for (const item of safeItems) {
        const existing = itemMap.get(item.order_id) || [];
        existing.push(item);
        itemMap.set(item.order_id, existing);
      }

      const productIds = Array.from(
        new Set(safeItems.map((item) => item.product_id).filter(Boolean))
      ) as string[];

      const productMap = new Map<string, MarketplaceProductRow>();

      if (productIds.length > 0) {
        const { data: productRows, error: productsError } = await supabase
          .from("marketplace_products")
          .select("id, title, description, category, image_path, updated_at, created_at")
          .in("id", productIds);

        if (productsError) throw productsError;

        for (const row of ((productRows as MarketplaceProductRow[]) ?? [])) {
          productMap.set(row.id, row);
        }
      }

      const displayRows: OrderDisplayRow[] = safeOrders.map((order) => {
        const orderItems = itemMap.get(order.id) || [];
        const totalItems = orderItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);

        const firstItem = orderItems[0];
        const firstProduct = firstItem?.product_id ? productMap.get(firstItem.product_id) : null;

        return {
          ...order,
          total_items: totalItems,
          lines_count: orderItems.length,
          first_product_title: firstProduct?.title || "Inbound Order",
        };
      });

      setOrders(displayRows);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load company orders.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [companyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const updateOrderStatus = useCallback(
    async (orderId: string, nextStatus: string) => {
      try {
        setSaving(true);

        const { error } = await supabase
          .from("inbound_orders")
          .update({
            status: nextStatus,
            updated_at: new Date().toISOString(),
          })
          .eq("id", orderId);

        if (error) throw error;

        await loadData();
      } catch (err: any) {
        Alert.alert("Update failed", err?.message || "Could not update order.");
      } finally {
        setSaving(false);
      }
    },
    [loadData]
  );

  const approved = ["approved", "active"].includes(
    String(supplierLink?.relationship_status || "").toLowerCase()
  );

  const filteredOrders = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return orders;

    return orders.filter((order) => {
      const createdByName = order.created_by ? profilesById[order.created_by]?.full_name : "";

      const haystack = [
        order.id,
        order.first_product_title,
        order.status,
        order.payment_status,
        order.payment_method,
        company?.name,
        createdByName,
        String(order.order_total || ""),
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [orders, searchText, company?.name, profilesById]);

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.bgCircleOne} />
          <View style={styles.bgCircleTwo} />

          <View style={styles.centerBox}>
            <ActivityIndicator color="#2563eb" />
            <Text style={styles.loadingText}>Loading company orders...</Text>
          </View>
        </SafeAreaView>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.bgCircleOne} />
        <View style={styles.bgCircleTwo} />

        <View style={styles.topBar}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/marketplace/individual-seller");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>‹</Text>
          </Pressable>

          <View style={styles.topTitleWrap}>
            <View style={styles.titleLine}>
              <Text style={styles.topMiniTitle}>Seller Company Orders</Text>
              {approved ? <StatusBadge label="active" /> : null}
            </View>

            <Text numberOfLines={1} style={styles.companyName}>
              {company?.name || "Company"}
            </Text>
          </View>

          <Pressable onPress={() => setSearchOpen((prev) => !prev)} style={styles.searchButton}>
            <Text style={styles.searchIcon}>{searchOpen ? "×" : "⌕"}</Text>
          </Pressable>
        </View>

        {searchOpen ? (
          <View style={styles.searchWrap}>
            <TextInput
              value={searchText}
              onChangeText={setSearchText}
              placeholder="Search order, status, person..."
              placeholderTextColor="#94a3b8"
              autoCapitalize="none"
              style={styles.searchInput}
            />
          </View>
        ) : null}

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {!approved ? (
            <View style={styles.lockBox}>
              <Text style={styles.lockTitle}>Orders locked</Text>
              <Text style={styles.lockText}>
                This company has not activated your supplier relationship yet.
              </Text>
            </View>
          ) : filteredOrders.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                {searchText.trim() ? "No orders match your search." : "No company orders yet."}
              </Text>
            </View>
          ) : (
            <View style={styles.orderList}>
              {filteredOrders.map((order, index) => {
                const orderStatus = String(order.status || "pending").toLowerCase();
                const badgeStatus = cleanStatus(order.payment_status || order.status);
                const currency = order.currency || "SZL";
                const shipment = shipmentsByOrderId[order.id];

                const createdByName = order.created_by
                  ? profilesById[order.created_by]?.full_name || "Unknown"
                  : "Unknown";

                const actionsOpen = !!actionsOpenMap[order.id];
                const detailsOpen = !!detailsOpenMap[order.id];
                const sellerOpen = !!sellerOpenMap[order.id];

                return (
                  <View
                    key={order.id}
                    style={[
                      styles.orderRow,
                      index === filteredOrders.length - 1 && styles.lastOrderRow,
                    ]}
                  >
                    <View style={styles.orderTopLine}>
                      <Text numberOfLines={1} style={styles.orderCompany}>
                        {company?.name || "Company"}
                      </Text>

                      <StatusBadge label={badgeStatus} />
                    </View>

                    <Text numberOfLines={1} style={styles.orderProduct}>
                      {order.first_product_title || "Inbound Order"}
                    </Text>

                    <View style={styles.orderMetaRow}>
                      <Text style={styles.orderMeta}>{shortId(order.id)}</Text>
                      <Text style={styles.orderDot}>•</Text>
                      <Text style={styles.orderMeta}>{order.lines_count} lines</Text>
                      <Text style={styles.orderDot}>•</Text>
                      <Text style={styles.orderMeta}>{order.total_items} items</Text>
                    </View>

                    <View style={styles.orderBottomLine}>
                      <View>
                        <Text style={styles.totalLabel}>Total</Text>
                        <Text style={styles.totalValue}>{money(order.order_total, currency)}</Text>
                      </View>

                      <View style={styles.rightSide}>
                        <Text style={styles.dateText}>{formatDate(order.created_at)}</Text>

                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname:
                                "/marketplace/individual-seller/inbound-order/[orderId]",
                              params: { orderId: order.id },
                            })
                          }
                          style={styles.openButton}
                        >
                          <Text style={styles.openButtonText}>Open</Text>
                        </Pressable>
                      </View>
                    </View>

                    <View style={styles.quickToggleRow}>
                      <MiniToggle
                        title="Actions"
                        open={actionsOpen}
                        onPress={() => toggleMap(setActionsOpenMap, order.id)}
                      />

                      <MiniToggle
                        title="Details"
                        open={detailsOpen}
                        onPress={() => toggleMap(setDetailsOpenMap, order.id)}
                      />

                      <MiniToggle
                        title="Seller"
                        open={sellerOpen}
                        onPress={() => toggleMap(setSellerOpenMap, order.id)}
                      />
                    </View>

                    {actionsOpen ? (
                      <>
                        <View style={styles.lineDivider} />

                        <View style={styles.actionRow}>
                          {orderStatus === "pending" ? (
                            <ActionButton
                              label="Confirm"
                              onPress={() => updateOrderStatus(order.id, "confirmed")}
                              disabled={saving}
                            />
                          ) : null}

                          {["confirmed"].includes(orderStatus) ? (
                            <ActionButton
                              label="Processing"
                              onPress={() => updateOrderStatus(order.id, "processing")}
                              disabled={saving}
                            />
                          ) : null}

                          {["confirmed", "processing"].includes(orderStatus) ? (
                            <ActionButton
                              label="Ready"
                              onPress={() => updateOrderStatus(order.id, "ready")}
                              disabled={saving}
                            />
                          ) : null}

                          {["ready"].includes(orderStatus) ? (
                            <ActionButton
                              label="Out"
                              onPress={() => updateOrderStatus(order.id, "out_for_delivery")}
                              disabled={saving}
                            />
                          ) : null}

                          {["ready", "out_for_delivery"].includes(orderStatus) ? (
                            <ActionButton
                              label="Done"
                              onPress={() => updateOrderStatus(order.id, "completed")}
                              disabled={saving}
                            />
                          ) : null}

                          {!shipment ? (
                            <ActionButton
                              label="Create Delivery"
                              onPress={() =>
                                router.push({
                                  pathname: "/company-stack/delivery-create",
                                  params: {
                                    orderId: order.id,
                                    source: "company_inbound",
                                  },
                                })
                              }
                              disabled={saving}
                            />
                          ) : (
                            <>
                              <ActionButton
                                label="Driver"
                                onPress={() =>
                                  router.push({
                                    pathname: "/company-stack/delivery-assign",
                                    params: {
                                      shipmentId: shipment.id,
                                      deliveryId: shipment.id,
                                    },
                                  })
                                }
                                disabled={saving}
                              />

                              <ActionButton
                                label="Track"
                                variant="secondary"
                                onPress={() =>
                                  router.push({
                                    pathname: "/company-stack/delivery-track",
                                    params: {
                                      shipmentId: shipment.id,
                                      deliveryId: shipment.id,
                                      orderId: order.id,
                                      trackingCode: shipment.tracking_code || "",
                                    },
                                  })
                                }
                              />

                              <ActionButton
                                label="Chat"
                                variant="secondary"
                                onPress={() =>
                                  router.push({
                                    pathname: "/company-stack/delivery-chat",
                                    params: {
                                      shipmentId: shipment.id,
                                      deliveryId: shipment.id,
                                    },
                                  })
                                }
                              />
                            </>
                          )}

                          {!["completed", "cancelled"].includes(orderStatus) ? (
                            <ActionButton
                              label="Cancel"
                              variant="danger"
                              onPress={() =>
                                Alert.alert(
                                  "Cancel order",
                                  "Are you sure you want to cancel this order?",
                                  [
                                    { text: "No" },
                                    {
                                      text: "Yes",
                                      style: "destructive",
                                      onPress: () => updateOrderStatus(order.id, "cancelled"),
                                    },
                                  ]
                                )
                              }
                              disabled={saving}
                            />
                          ) : null}
                        </View>
                      </>
                    ) : null}

                    {detailsOpen ? (
                      <View style={styles.detailPanel}>
                        <InfoLine label="Created by" value={createdByName} />
                        <InfoLine label="Company" value={company?.name || "—"} />
                        <InfoLine label="Code" value={company?.code || "—"} />
                        <InfoLine label="Status" value={cleanStatus(order.status)} />
                        <InfoLine label="Payment" value={cleanStatus(order.payment_status || "—")} />
                        <InfoLine label="Method" value={order.payment_method || "—"} />
                        <InfoLine label="Order ID" value={order.id} />
                        <InfoLine label="Created" value={formatDate(order.created_at)} />
                        <InfoLine label="Updated" value={formatDate(order.updated_at)} />
                      </View>
                    ) : null}

                    {sellerOpen ? (
                      <View style={styles.detailPanel}>
                        <InfoLine
                          label="Store"
                          value={sellerProfile?.store_name || sellerProfile?.display_name || "—"}
                        />
                        <InfoLine label="Phone" value={sellerProfile?.phone || "—"} />
                        <InfoLine
                          label="Location"
                          value={`${sellerProfile?.city || "—"}${
                            sellerProfile?.city && sellerProfile?.country ? ", " : ""
                          }${sellerProfile?.country || ""}`}
                        />
                        <InfoLine
                          label="Relation"
                          value={supplierLink?.relationship_status || "—"}
                        />
                        <InfoLine
                          label="Approved"
                          value={
                            supplierLink?.approved_at
                              ? formatDate(supplierLink.approved_at)
                              : "—"
                          }
                        />
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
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

  topBar: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: "rgba(238,247,255,0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.35)",
    flexDirection: "row",
    alignItems: "center",
    zIndex: 10,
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

  topTitleWrap: {
    flex: 1,
    paddingHorizontal: 10,
  },

  titleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  topMiniTitle: {
    color: "#0f172a",
    fontSize: 12,
    fontWeight: "900",
  },

  companyName: {
    marginTop: 2,
    color: "#2563eb",
    fontSize: 18,
    fontWeight: "900",
  },

  searchButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.70)",
    alignItems: "center",
    justifyContent: "center",
  },

  searchIcon: {
    color: "#0f172a",
    fontSize: 24,
    fontWeight: "900",
    marginTop: -2,
  },

  searchWrap: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#eef7ff",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.25)",
  },

  searchInput: {
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.70)",
    paddingHorizontal: 15,
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "700",
  },

  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 34,
  },

  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },

  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontSize: 13,
    fontWeight: "800",
  },

  orderList: {
    backgroundColor: "rgba(255,255,255,0.38)",
    borderRadius: 18,
    overflow: "hidden",
  },

  orderRow: {
    paddingVertical: 14,
    paddingHorizontal: 2,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.30)",
  },

  lastOrderRow: {
    borderBottomWidth: 0,
  },

  orderTopLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
  },

  orderCompany: {
    flex: 1,
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "900",
  },

  orderProduct: {
    paddingHorizontal: 8,
    marginTop: 5,
    color: "#475569",
    fontSize: 13,
    fontWeight: "800",
  },

  orderMetaRow: {
    paddingHorizontal: 8,
    marginTop: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },

  orderMeta: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
  },

  orderDot: {
    color: "#2563eb",
    fontSize: 11,
    fontWeight: "900",
  },

  orderBottomLine: {
    paddingHorizontal: 8,
    marginTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: 12,
  },

  totalLabel: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "800",
  },

  totalValue: {
    color: "#2563eb",
    fontSize: 15,
    fontWeight: "900",
    marginTop: 2,
  },

  rightSide: {
    alignItems: "flex-end",
    flex: 1,
  },

  dateText: {
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "700",
    marginBottom: 6,
  },

  openButton: {
    alignSelf: "flex-end",
    borderRadius: 14,
    paddingVertical: 7,
    paddingHorizontal: 13,
    backgroundColor: "#2563eb",
  },

  openButtonText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },

  quickToggleRow: {
    paddingHorizontal: 8,
    marginTop: 11,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },

  miniToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: "rgba(255,255,255,0.68)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.70)",
  },

  miniToggleText: {
    color: "#0f172a",
    fontSize: 10.5,
    fontWeight: "900",
  },

  miniDots: {
    color: "#2563eb",
    fontSize: 11,
    fontWeight: "900",
  },

  lineDivider: {
    height: 1,
    marginHorizontal: 8,
    marginTop: 12,
    marginBottom: 10,
    backgroundColor: "rgba(148,163,184,0.25)",
  },

  actionRow: {
    paddingHorizontal: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },

  actionButton: {
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderWidth: 1,
  },

  actionButtonPrimary: {
    backgroundColor: "#2563eb",
    borderColor: "#2563eb",
  },

  actionButtonSecondary: {
    backgroundColor: "rgba(255,255,255,0.75)",
    borderColor: "rgba(147,197,253,0.9)",
  },

  actionButtonDanger: {
    backgroundColor: "rgba(255,255,255,0.75)",
    borderColor: "#fecaca",
  },

  actionButtonText: {
    fontSize: 10.5,
    fontWeight: "900",
  },

  actionButtonTextPrimary: {
    color: "#ffffff",
  },

  actionButtonTextSecondary: {
    color: "#1d4ed8",
  },

  actionButtonTextDanger: {
    color: "#b91c1c",
  },

  detailPanel: {
    marginHorizontal: 8,
    marginTop: 10,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: "rgba(148,163,184,0.22)",
  },

  infoLine: {
    flexDirection: "row",
    paddingVertical: 5,
    gap: 10,
  },

  infoLabel: {
    width: 82,
    color: "#0369a1",
    fontSize: 11,
    fontWeight: "900",
  },

  infoValue: {
    flex: 1,
    color: "#475569",
    fontSize: 11,
    fontWeight: "700",
  },

  statusBadge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fcd34d",
  },

  statusText: {
    color: "#b45309",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "capitalize",
  },

  statusGood: {
    backgroundColor: "#ecfdf5",
    borderColor: "#86efac",
  },

  statusBad: {
    backgroundColor: "#fef2f2",
    borderColor: "#fca5a5",
  },

  statusBlue: {
    backgroundColor: "#eff6ff",
    borderColor: "#93c5fd",
  },

  statusTextGood: {
    color: "#166534",
  },

  statusTextBad: {
    color: "#b91c1c",
  },

  statusTextBlue: {
    color: "#1d4ed8",
  },

  lockBox: {
    marginTop: 8,
    borderRadius: 20,
    padding: 16,
    backgroundColor: "rgba(255,255,255,0.70)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.45)",
  },

  lockTitle: {
    color: "#0f172a",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 5,
  },

  lockText: {
    color: "#64748b",
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "700",
  },

  emptyBox: {
    paddingVertical: 42,
    alignItems: "center",
  },

  emptyText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "800",
  },

  errorBox: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 18,
    padding: 14,
  },

  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 5,
  },

  errorText: {
    color: "#7f1d1d",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
  },
});