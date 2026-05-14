import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type ProductStatus = "active" | "inactive" | "out_of_stock" | "archived";
type ProductVisibility = "internal" | "client" | "public";

type ProductRow = {
  id: string;
  company_id: string;
  created_by: string;
  product_type: "item" | "service";
  status: ProductStatus;
  visibility?: ProductVisibility | null;
  name: string;
  sku: string | null;
  category: string | null;
  unit_name: string | null;
  description: string | null;
  price: number | string;
  cost: number | string;
  stock_quantity: number | string;
  reorder_level: number | string;
  currency: string | null;
  barcode: string | null;
  location_note: string | null;
  created_at: string;
  updated_at: string;
};

type FilterValue =
  | "all"
  | "active"
  | "inactive"
  | "out_of_stock"
  | "archived"
  | "internal"
  | "client"
  | "public";

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "rgba(255,255,255,0.72)",
        borderRadius: 24,
        padding: 18,
        borderWidth: 1,
        borderColor: "rgba(203,213,225,0.55)",
        marginBottom: 14,
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#111827",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function StatusBadge({ status }: { status: ProductStatus }) {
  const tone =
    status === "active"
      ? { bg: "#ecfdf5", text: "#166534", border: "#86efac" }
      : status === "inactive"
      ? { bg: "#fffbeb", text: "#b45309", border: "#fcd34d" }
      : status === "archived"
      ? { bg: "#f3f4f6", text: "#374151", border: "#d1d5db" }
      : { bg: "#fef2f2", text: "#b91c1c", border: "#fca5a5" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: tone.bg,
        borderWidth: 1,
        borderColor: tone.border,
      }}
    >
      <Text
        style={{
          color: tone.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {status.replace(/_/g, " ")}
      </Text>
    </View>
  );
}

function TypeBadge({ type }: { type: ProductRow["product_type"] }) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: "#eef2ff",
        borderWidth: 1,
        borderColor: "#c7d2fe",
      }}
    >
      <Text
        style={{
          color: "#3730a3",
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {type}
      </Text>
    </View>
  );
}

function VisibilityBadge({
  visibility,
}: {
  visibility?: ProductVisibility | null;
}) {
  const tone =
    visibility === "public"
      ? { bg: "#dcfce7", text: "#166534", border: "#86efac" }
      : visibility === "client"
      ? { bg: "#eef2ff", text: "#3730a3", border: "#c7d2fe" }
      : { bg: "#f1f5f9", text: "#334155", border: "#cbd5e1" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: tone.bg,
        borderWidth: 1,
        borderColor: tone.border,
      }}
    >
      <Text
        style={{
          color: tone.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {visibility || "internal"}
      </Text>
    </View>
  );
}

function FilterChip({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 999,
        backgroundColor: active ? "#081534" : "rgba(255,255,255,0.72)",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#d1d5db",
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color: active ? "#fff" : "#111827",
          fontWeight: "800",
          fontSize: 12,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function ProductsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [search, setSearch] = useState("");
  const [errorText, setErrorText] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<FilterValue>("all");

  const loadData = async () => {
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

      const { data: productRows, error: productError } = await supabase
        .from("work_products")
        .select(
          "id, company_id, created_by, product_type, status, visibility, name, sku, category, unit_name, description, price, cost, stock_quantity, reorder_level, currency, barcode, location_note, created_at, updated_at"
        )
        .eq("company_id", safeMembership.company_id)
        .order("updated_at", { ascending: false });

      if (productError) {
        setErrorText(`Products error: ${productError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setProducts((productRows as ProductRow[]) ?? []);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();

    let list = [...products];

    if (term) {
      list = list.filter((product) => {
        return (
          (product.name || "").toLowerCase().includes(term) ||
          (product.sku || "").toLowerCase().includes(term) ||
          (product.category || "").toLowerCase().includes(term) ||
          (product.barcode || "").toLowerCase().includes(term) ||
          (product.description || "").toLowerCase().includes(term) ||
          (product.visibility || "").toLowerCase().includes(term) ||
          (product.status || "").toLowerCase().includes(term)
        );
      });
    }

    if (selectedFilter === "all") return list;
    if (
      selectedFilter === "active" ||
      selectedFilter === "inactive" ||
      selectedFilter === "out_of_stock" ||
      selectedFilter === "archived"
    ) {
      return list.filter((product) => product.status === selectedFilter);
    }

    if (
      selectedFilter === "internal" ||
      selectedFilter === "client" ||
      selectedFilter === "public"
    ) {
      return list.filter(
        (product) => (product.visibility || "internal") === selectedFilter
      );
    }

    return list;
  }, [products, search, selectedFilter]);

  const role = (membership?.role || "").toLowerCase();
  const canCreateProduct = [
    "ceo",
    "director",
    "admin",
    "owner",
    "manager",
    "hr",
    "staff",
  ].includes(role);

  const lowStockCount = products.filter(
    (p) =>
      p.product_type === "item" &&
      p.status !== "archived" &&
      Number(p.stock_quantity || 0) <= Number(p.reorder_level || 0)
  ).length;

  const publicCount = products.filter((p) => (p.visibility || "internal") === "public").length;
  const clientCount = products.filter((p) => (p.visibility || "internal") === "client").length;
  const internalCount = products.filter((p) => (p.visibility || "internal") === "internal").length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Text
          style={{
            fontSize: 34,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Products
        </Text>

        <Text
          style={{
            fontSize: 16,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Company product and service records. This is where market visibility starts.
        </Text>

        <View
          style={{
            flexDirection: "row",
            gap: 12,
            marginBottom: 12,
          }}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.72)",
              borderRadius: 22,
              padding: 18,
              borderWidth: 1,
              borderColor: "rgba(229,231,235,0.92)",
            }}
          >
            <Text style={{ fontSize: 28, fontWeight: "900", color: "#081534" }}>
              {products.length}
            </Text>
            <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
              Products
            </Text>
          </View>

          <View
            style={{
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.72)",
              borderRadius: 22,
              padding: 18,
              borderWidth: 1,
              borderColor: "rgba(229,231,235,0.92)",
            }}
          >
            <Text style={{ fontSize: 28, fontWeight: "900", color: "#081534" }}>
              {lowStockCount}
            </Text>
            <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
              Low Stock
            </Text>
          </View>
        </View>

        <View
          style={{
            flexDirection: "row",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.72)",
              borderRadius: 22,
              padding: 16,
              borderWidth: 1,
              borderColor: "rgba(229,231,235,0.92)",
            }}
          >
            <Text style={{ fontSize: 20, fontWeight: "900", color: "#166534" }}>
              {publicCount}
            </Text>
            <Text style={{ marginTop: 4, color: "#6b7280", fontWeight: "700", fontSize: 12 }}>
              Public
            </Text>
          </View>

          <View
            style={{
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.72)",
              borderRadius: 22,
              padding: 16,
              borderWidth: 1,
              borderColor: "rgba(229,231,235,0.92)",
            }}
          >
            <Text style={{ fontSize: 20, fontWeight: "900", color: "#3730a3" }}>
              {clientCount}
            </Text>
            <Text style={{ marginTop: 4, color: "#6b7280", fontWeight: "700", fontSize: 12 }}>
              Client
            </Text>
          </View>

          <View
            style={{
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.72)",
              borderRadius: 22,
              padding: 16,
              borderWidth: 1,
              borderColor: "rgba(229,231,235,0.92)",
            }}
          >
            <Text style={{ fontSize: 20, fontWeight: "900", color: "#334155" }}>
              {internalCount}
            </Text>
            <Text style={{ marginTop: 4, color: "#6b7280", fontWeight: "700", fontSize: 12 }}>
              Internal
            </Text>
          </View>
        </View>

        <Card title="Product Workspace">
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by name, sku, category, barcode..."
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "rgba(255,255,255,0.82)",
              fontSize: 16,
              color: "#111827",
              marginBottom: 14,
            }}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 6 }}
          >
            <FilterChip
              active={selectedFilter === "all"}
              label="All"
              onPress={() => setSelectedFilter("all")}
            />
            <FilterChip
              active={selectedFilter === "active"}
              label="Active"
              onPress={() => setSelectedFilter("active")}
            />
            <FilterChip
              active={selectedFilter === "inactive"}
              label="Inactive"
              onPress={() => setSelectedFilter("inactive")}
            />
            <FilterChip
              active={selectedFilter === "out_of_stock"}
              label="Out of stock"
              onPress={() => setSelectedFilter("out_of_stock")}
            />
            <FilterChip
              active={selectedFilter === "archived"}
              label="Archived"
              onPress={() => setSelectedFilter("archived")}
            />
            <FilterChip
              active={selectedFilter === "internal"}
              label="Internal"
              onPress={() => setSelectedFilter("internal")}
            />
            <FilterChip
              active={selectedFilter === "client"}
              label="Client"
              onPress={() => setSelectedFilter("client")}
            />
            <FilterChip
              active={selectedFilter === "public"}
              label="Public"
              onPress={() => setSelectedFilter("public")}
            />
          </ScrollView>

          <Pressable
            onPress={() => router.push("/company-stack/product-create")}
            disabled={!canCreateProduct}
            style={{
              backgroundColor: canCreateProduct ? "#081534" : "#94a3b8",
              borderRadius: 18,
              paddingVertical: 16,
              alignItems: "center",
              marginTop: 8,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
              + Create Product
            </Text>
          </Pressable>
        </Card>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator color="#081534" />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading products...
            </Text>
          </View>
        ) : (
          <>

            {!!errorText && (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  backgroundColor: "rgba(254,242,242,0.92)",
                  borderRadius: 24,
                  padding: 20,
                }}
              >
                <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
                  Error
                </Text>
                <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
                  {errorText}
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}