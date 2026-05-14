import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type InboundOrderStatus =
  | "pending"
  | "confirmed"
  | "processing"
  | "ready"
  | "out_for_delivery"
  | "completed"
  | "cancelled"
  | "paid";

type InboundOrderRow = {
  id: string;
  company_id: string;
  supplier_user_id: string;
  supplier_profile_id?: string | null;
  cart_id?: string | null;
  status: InboundOrderStatus;
  order_total?: number | string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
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

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type FilterStatus = "all" | InboundOrderStatus;

function StatusText({ status }: { status: string }) {
  const safe = String(status || "pending").toLowerCase();

  const color =
    safe === "completed" || safe === "paid"
      ? "#16a34a"
      : safe === "cancelled"
      ? "#dc2626"
      : safe === "pending"
      ? "#d97706"
      : "#2563eb";

  return (
    <Text style={[styles.statusText, { color }]}>
      {safe.replace(/_/g, " ")}
    </Text>
  );
}

function FilterText({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.filterItem}>
      <Text style={[styles.filterText, active && styles.filterTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function InboundOrdersScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [orders, setOrders] = useState<InboundOrderRow[]>([]);
  const [sellerProfilesByUserId, setSellerProfilesByUserId] = useState<
    Record<string, SellerProfileRow>
  >({});
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>(
    {}
  );

  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("all");
  const [errorText, setErrorText] = useState("");

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let membershipQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1);

      if (savedCompanyId) {
        membershipQuery = membershipQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRow, error: memberError } =
        await membershipQuery.maybeSingle();

      if (memberError || !memberRow) {
        setErrorText(memberError?.message || "No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembership = memberRow as CompanyMemberRow;
      setMembership(safeMembership);

      const { data: orderRows, error: ordersError } = await supabase
        .from("inbound_orders")
        .select(
          "id, company_id, supplier_user_id, supplier_profile_id, cart_id, status, order_total, created_by, created_at, updated_at"
        )
        .eq("company_id", safeMembership.company_id)
        .order("created_at", { ascending: false });

      if (ordersError) {
        setErrorText(`Inbound orders error: ${ordersError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeOrders = (orderRows as InboundOrderRow[]) ?? [];
      setOrders(safeOrders);

      const supplierUserIds = [
        ...new Set(safeOrders.map((o) => o.supplier_user_id).filter(Boolean)),
      ] as string[];

      const profileIds = [
        ...new Set(safeOrders.map((o) => o.created_by).filter(Boolean)),
      ] as string[];

      if (supplierUserIds.length > 0) {
        const { data: sellerRows, error: sellerError } = await supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .in("user_id", supplierUserIds);

        if (sellerError) {
          setErrorText(`Seller profiles error: ${sellerError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const map: Record<string, SellerProfileRow> = {};
        for (const row of (sellerRows as SellerProfileRow[]) ?? []) {
          map[row.user_id] = row;
        }
        setSellerProfilesByUserId(map);
      } else {
        setSellerProfilesByUserId({});
      }

      if (profileIds.length > 0) {
        const { data: profileRows, error: profileError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        if (profileError) {
          setErrorText(`Profiles error: ${profileError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) ?? []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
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
    const term = search.trim().toLowerCase();

    return orders.filter((order) => {
      if (statusFilter !== "all" && order.status !== statusFilter) return false;

      const supplierName =
        sellerProfilesByUserId[order.supplier_user_id]?.store_name ||
        sellerProfilesByUserId[order.supplier_user_id]?.display_name ||
        "Unknown Supplier";

      const createdByName =
        (order.created_by && profilesById[order.created_by]?.full_name) || "";

      if (!term) return true;

      return (
        order.id.toLowerCase().includes(term) ||
        String(order.status || "").toLowerCase().includes(term) ||
        supplierName.toLowerCase().includes(term) ||
        createdByName.toLowerCase().includes(term)
      );
    });
  }, [orders, search, statusFilter, sellerProfilesByUserId, profilesById]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.bgCircleOne} />
        <View style={styles.bgCircleTwo} />

        <View style={styles.topBar}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company/company");
            }}
            style={styles.iconButton}
          >
            <Text style={styles.backIcon}>‹</Text>
          </Pressable>

          <Text style={styles.topTitle}>Orders</Text>

          <Pressable
            onPress={() => setSearchOpen((prev) => !prev)}
            style={styles.iconButton}
          >
            <Text style={styles.searchIcon}>⌕</Text>
          </Pressable>
        </View>

        {searchOpen ? (
          <View style={styles.searchWrap}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search supplier or status..."
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
            />
          </View>
        ) : null}

        <View style={styles.filterWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.filterRow}>
              <FilterText
                label="All"
                active={statusFilter === "all"}
                onPress={() => setStatusFilter("all")}
              />
              <Text style={styles.filterDivider}>|</Text>
              <FilterText
                label="Pending"
                active={statusFilter === "pending"}
                onPress={() => setStatusFilter("pending")}
              />
              <Text style={styles.filterDivider}>|</Text>
              <FilterText
                label="Confirmed"
                active={statusFilter === "confirmed"}
                onPress={() => setStatusFilter("confirmed")}
              />
              <Text style={styles.filterDivider}>|</Text>
              <FilterText
                label="Processing"
                active={statusFilter === "processing"}
                onPress={() => setStatusFilter("processing")}
              />
              <Text style={styles.filterDivider}>|</Text>
              <FilterText
                label="Ready"
                active={statusFilter === "ready"}
                onPress={() => setStatusFilter("ready")}
              />
              <Text style={styles.filterDivider}>|</Text>
              <FilterText
                label="Out"
                active={statusFilter === "out_for_delivery"}
                onPress={() => setStatusFilter("out_for_delivery")}
              />
              <Text style={styles.filterDivider}>|</Text>
              <FilterText
                label="Completed"
                active={statusFilter === "completed"}
                onPress={() => setStatusFilter("completed")}
              />
              <Text style={styles.filterDivider}>|</Text>
              <FilterText
                label="Cancelled"
                active={statusFilter === "cancelled"}
                onPress={() => setStatusFilter("cancelled")}
              />
            </View>
          </ScrollView>
        </View>

        <ScrollView
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color="#2563eb" />
              <Text style={styles.loadingText}>Loading orders...</Text>
            </View>
          ) : filteredOrders.length === 0 ? (
            <Text style={styles.emptyText}>No inbound orders found.</Text>
          ) : (
            filteredOrders.map((order, index) => {
              const supplierName =
                sellerProfilesByUserId[order.supplier_user_id]?.store_name ||
                sellerProfilesByUserId[order.supplier_user_id]?.display_name ||
                "Unknown Supplier";

              const createdByName =
                (order.created_by && profilesById[order.created_by]?.full_name) ||
                "Unknown";

              return (
                <Pressable
                  key={order.id}
                  onPress={() =>
                    router.push(`/company-stack/inbound-orders/order/${order.id}`)
                  }
                  style={[
                    styles.orderRow,
                    index === filteredOrders.length - 1 && { borderBottomWidth: 0 },
                  ]}
                >
                  <View style={styles.orderTop}>
                    <Text style={styles.orderTitle}>Order {order.id.slice(0, 8)}</Text>
                    <StatusText status={order.status} />
                  </View>

                  <Text style={styles.orderInfo}>Supplier: {supplierName}</Text>
                  <Text style={styles.orderInfo}>
                    Total: SZL {Number(order.order_total || 0).toFixed(2)}
                  </Text>
                  <Text style={styles.orderInfo}>Created By: {createdByName}</Text>

                  {!!order.created_at ? (
                    <Text style={styles.orderDate}>
                      Created: {new Date(order.created_at).toLocaleString()}
                    </Text>
                  ) : null}

                  <Text style={styles.openText}>Open Order →</Text>
                </Pressable>
              );
            })
          )}

          {!!errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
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
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: "rgba(147,197,253,0.34)",
    top: 20,
    right: -65,
  },
  bgCircleTwo: {
    position: "absolute",
    width: 125,
    height: 125,
    borderRadius: 63,
    backgroundColor: "rgba(59,130,246,0.13)",
    top: 135,
    left: -48,
  },
  topBar: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(238,247,255,0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.25)",
    zIndex: 20,
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.78)",
  },
  backIcon: {
    color: "#0f172a",
    fontSize: 30,
    fontWeight: "800",
    marginTop: -4,
  },
  searchIcon: {
    color: "#0f172a",
    fontSize: 20,
    fontWeight: "900",
  },
  topTitle: {
    color: "#0f172a",
    fontSize: 12,
    fontWeight: "900",
    textAlign: "center",
  },
  searchWrap: {
    paddingHorizontal: 14,
    paddingTop: 8,
    backgroundColor: "rgba(238,247,255,0.96)",
  },
  searchInput: {
    height: 40,
    borderRadius: 18,
    paddingHorizontal: 14,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.65)",
    color: "#0f172a",
    fontWeight: "700",
  },
  filterWrap: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "rgba(238,247,255,0.92)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.18)",
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 18,
  },
  filterItem: {
    paddingVertical: 4,
    paddingHorizontal: 3,
  },
  filterText: {
    color: "#475569",
    fontSize: 11,
    fontWeight: "900",
  },
  filterTextActive: {
    color: "#2563eb",
  },
  filterDivider: {
    color: "#cbd5e1",
    fontSize: 11,
    fontWeight: "900",
    marginHorizontal: 10,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 40,
  },
  centerBox: {
    minHeight: 280,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 8,
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },
  emptyText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    paddingVertical: 18,
  },
  orderRow: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(100,116,139,0.16)",
  },
  orderTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 7,
  },
  orderTitle: {
    flex: 1,
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "900",
  },
  statusText: {
    fontSize: 10,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  orderInfo: {
    marginTop: 3,
    color: "#334155",
    fontSize: 11,
    fontWeight: "700",
  },
  orderDate: {
    marginTop: 4,
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "700",
  },
  openText: {
    marginTop: 8,
    color: "#2563eb",
    fontSize: 12,
    fontWeight: "900",
  },
  errorBox: {
    marginTop: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: "#fecaca",
  },
  errorText: {
    color: "#b91c1c",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
  },
});