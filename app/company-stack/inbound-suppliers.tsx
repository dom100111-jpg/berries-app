import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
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

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
};

type SupplierApplicationRow = {
  id: string;
  company_id: string;
  supplier_type?: string | null;
  applicant_user_id?: string | null;
  supplier_profile_id?: string | null;
  display_name?: string | null;
  business_name?: string | null;
  status?: string | null;
  phone?: string | null;
  city?: string | null;
  country?: string | null;
  goods_summary?: string | null;
  created_at?: string | null;
};

type CompanySupplierRow = {
  id: string;
  company_id: string;
  supplier_type?: string | null;
  supplier_user_id?: string | null;
  supplier_profile_id?: string | null;
  display_name?: string | null;
  business_name?: string | null;
  relationship_status?: string | null;
  phone?: string | null;
  city?: string | null;
  country?: string | null;
  goods_summary?: string | null;
  created_at?: string | null;
};

type SupplierListItem = {
  key: string;
  source: "request" | "supplier";
  sourceRowId: string;
  supplierUserId?: string | null;
  supplierProfileId?: string | null;
  displayName: string;
  businessName: string;
  phone?: string | null;
  city?: string | null;
  country?: string | null;
  goodsSummary?: string | null;
  supplierType: "individual" | "company";
  status: "pending" | "approved" | "active" | "suspended" | "rejected";
  createdAt?: string | null;
};

function normalizeStatus(value?: string | null): SupplierListItem["status"] {
  const safe = String(value || "").trim().toLowerCase();

  if (safe === "pending") return "pending";
  if (safe === "suspended") return "suspended";
  if (safe === "rejected") return "rejected";
  if (safe === "approved") return "approved";
  return "active";
}

function normalizeSupplierType(value?: string | null): "individual" | "company" {
  return String(value || "").toLowerCase() === "company" ? "company" : "individual";
}

function makeSupplierKey(row: {
  id?: string | null;
  supplier_user_id?: string | null;
  applicant_user_id?: string | null;
  supplier_profile_id?: string | null;
  phone?: string | null;
}) {
  if (row.supplier_profile_id) return `profile:${row.supplier_profile_id}`;
  if (row.supplier_user_id) return `user:${row.supplier_user_id}`;
  if (row.applicant_user_id) return `user:${row.applicant_user_id}`;
  if (row.phone) return `phone:${row.phone}`;
  return `row:${row.id || Math.random()}`;
}

function FilterPill({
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
      style={[styles.filterPill, active && styles.filterPillActive]}
    >
      <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function InboundSuppliersScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [requests, setRequests] = useState<SupplierListItem[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierListItem[]>([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");

  const [viewMode, setViewMode] = useState<"requests" | "suppliers">("requests");
  const [typeFilter, setTypeFilter] = useState<"all" | "individual" | "company">("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "approved" | "active" | "suspended" | "rejected"
  >("all");

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const companyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      if (!companyId) {
        setCompany(null);
        setRequests([]);
        setSuppliers([]);
        setErrorText("No active company selected.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const [
        { data: companyRow, error: companyError },
        { data: applicationRows, error: applicationError },
        { data: supplierRows, error: supplierError },
      ] = await Promise.all([
        supabase
          .from("companies")
          .select("id, name, code")
          .eq("id", companyId)
          .maybeSingle(),

        supabase
          .from("company_supplier_applications")
          .select(
            "id, company_id, supplier_type, applicant_user_id, supplier_profile_id, status, business_name, display_name, phone, city, country, goods_summary, created_at"
          )
          .eq("company_id", companyId)
          .order("created_at", { ascending: false }),

        supabase
          .from("company_suppliers")
          .select(
            "id, company_id, supplier_type, supplier_user_id, supplier_profile_id, display_name, business_name, relationship_status, phone, city, country, goods_summary, created_at"
          )
          .eq("company_id", companyId)
          .in("relationship_status", ["active", "approved", "suspended"])
          .order("created_at", { ascending: false }),
      ]);

      if (companyError) throw new Error(companyError.message);
      if (applicationError) throw new Error(applicationError.message);
      if (supplierError) throw new Error(supplierError.message);

      setCompany((companyRow as CompanyRow) || null);

      const requestList = ((applicationRows as SupplierApplicationRow[]) ?? [])
        .filter((row) => {
          const status = normalizeStatus(row.status);
          return status === "pending" || status === "rejected";
        })
        .map((row) => {
          return {
            key: `request:${makeSupplierKey(row)}:${row.id}`,
            source: "request",
            sourceRowId: row.id,
            supplierUserId: row.applicant_user_id || null,
            supplierProfileId: row.supplier_profile_id || null,
            displayName: row.display_name || row.business_name || "Supplier Request",
            businessName: row.business_name || row.display_name || "Supplier Request",
            phone: row.phone || null,
            city: row.city || null,
            country: row.country || null,
            goodsSummary: row.goods_summary || null,
            supplierType: normalizeSupplierType(row.supplier_type),
            status: normalizeStatus(row.status),
            createdAt: row.created_at || null,
          } as SupplierListItem;
        });

      const supplierList = ((supplierRows as CompanySupplierRow[]) ?? []).map((row) => {
        return {
          key: `supplier:${makeSupplierKey(row)}:${row.id}`,
          source: "supplier",
          sourceRowId: row.id,
          supplierUserId: row.supplier_user_id || null,
          supplierProfileId: row.supplier_profile_id || null,
          displayName: row.display_name || row.business_name || "Supplier",
          businessName: row.business_name || row.display_name || "Supplier",
          phone: row.phone || null,
          city: row.city || null,
          country: row.country || null,
          goodsSummary: row.goods_summary || null,
          supplierType: normalizeSupplierType(row.supplier_type),
          status: normalizeStatus(row.relationship_status),
          createdAt: row.created_at || null,
        } as SupplierListItem;
      });

      setRequests(requestList);
      setSuppliers(supplierList);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load inbound suppliers.");
      setCompany(null);
      setRequests([]);
      setSuppliers([]);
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

  const currentList = viewMode === "requests" ? requests : suppliers;

  const filteredSuppliers = useMemo(() => {
    const term = search.trim().toLowerCase();

    return currentList.filter((item) => {
      const matchType = typeFilter === "all" ? true : item.supplierType === typeFilter;

      const matchStatus =
        statusFilter === "all"
          ? true
          : statusFilter === "approved"
          ? item.status === "approved" || item.status === "active"
          : item.status === statusFilter;

      const haystack = [
        item.displayName,
        item.businessName,
        item.phone,
        item.city,
        item.country,
        item.goodsSummary,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return matchType && matchStatus && (!term || haystack.includes(term));
    });
  }, [currentList, search, typeFilter, statusFilter]);

  const counts = useMemo(() => {
    return {
      requests: requests.filter((x) => x.status === "pending").length,
      suppliers: suppliers.length,
      all: currentList.length,
      individual: currentList.filter((x) => x.supplierType === "individual").length,
      company: currentList.filter((x) => x.supplierType === "company").length,
      pending: currentList.filter((x) => x.status === "pending").length,
      approved: currentList.filter((x) => x.status === "approved" || x.status === "active").length,
      suspended: currentList.filter((x) => x.status === "suspended").length,
    };
  }, [requests, suppliers, currentList]);

  function openItem(item: SupplierListItem) {
    if (item.source === "request") {
      router.push({
        pathname: "/company-stack/supplier-review/[applicationId]",
        params: { applicationId: item.sourceRowId },
      });
      return;
    }

    router.push({
      pathname: "/company-stack/inbound-suppliers/catalog/[supplierUserId]",
      params: {
        supplierUserId: item.supplierUserId || "",
        supplierProfileId: item.supplierProfileId || "",
        supplierName: item.businessName || item.displayName,
      },
    });
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading inbound suppliers...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topRow}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <Pressable
            onPress={() => setSearchOpen((prev) => !prev)}
            style={styles.searchIconButton}
          >
            <Text style={styles.searchIconText}>⌕</Text>
          </Pressable>
        </View>

        <Text style={styles.pageTitle}>Inbound Suppliers</Text>

        <View style={styles.companyRow}>
          <View style={styles.companyBadge}>
            <Text style={styles.companyBadgeText}>
              {(company?.name || "C").trim().charAt(0).toUpperCase()}
            </Text>
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.companyName}>{company?.name || "Company"}</Text>
            {!!company?.code ? <Text style={styles.companyCode}>{company.code}</Text> : null}
          </View>
        </View>

        <View style={styles.filterBlock}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.filterRow}>
              <FilterPill
                label={`Requests (${counts.requests})`}
                active={viewMode === "requests"}
                onPress={() => {
                  setViewMode("requests");
                  setStatusFilter("all");
                }}
              />

              <FilterPill
                label={`Approved Suppliers (${counts.suppliers})`}
                active={viewMode === "suppliers"}
                onPress={() => {
                  setViewMode("suppliers");
                  setStatusFilter("all");
                }}
              />

              <FilterPill
                label={`Individual (${counts.individual})`}
                active={typeFilter === "individual"}
                onPress={() => setTypeFilter("individual")}
              />

              <FilterPill
                label={`Company (${counts.company})`}
                active={typeFilter === "company"}
                onPress={() => setTypeFilter("company")}
              />

              {viewMode === "requests" ? (
                <FilterPill
                  label={`Pending (${counts.pending})`}
                  active={statusFilter === "pending"}
                  onPress={() => setStatusFilter("pending")}
                />
              ) : (
                <FilterPill
                  label={`Suspended (${counts.suspended})`}
                  active={statusFilter === "suspended"}
                  onPress={() => setStatusFilter("suspended")}
                />
              )}
            </View>
          </ScrollView>

          {searchOpen ? (
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search supplier, business, phone..."
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
            />
          ) : null}
        </View>

        <View style={styles.listWrap}>
          {filteredSuppliers.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>
                {viewMode === "requests" ? "No supplier requests" : "No suppliers"}
              </Text>
              <Text style={styles.emptyText}>
                {viewMode === "requests"
                  ? "Pending supplier requests will appear here before approval."
                  : "Approved suppliers will appear here after review."}
              </Text>
            </View>
          ) : (
            filteredSuppliers.map((item, index) => {
              const supplierName = item.displayName || item.businessName || "Supplier";
              const businessName = item.businessName || item.displayName || "Business";
              const phoneText = item.phone || "No phone";

              return (
                <Pressable
                  key={item.key}
                  onPress={() => openItem(item)}
                  style={[
                    styles.supplierRow,
                    index === filteredSuppliers.length - 1 && { borderBottomWidth: 0 },
                  ]}
                >
                  <View style={styles.avatarCircle}>
                    <Text style={styles.avatarText}>
                      {(supplierName || "?").trim().charAt(0).toUpperCase()}
                    </Text>
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.supplierName} numberOfLines={1}>
                      {supplierName}
                    </Text>

                    <Text style={styles.supplierMeta} numberOfLines={1}>
                      {businessName}
                    </Text>

                    <Text style={styles.supplierSub} numberOfLines={1}>
                      {viewMode === "requests" ? "Tap to review supplier request" : phoneText}
                    </Text>
                  </View>

                  <Text style={styles.chevron}>›</Text>
                </Pressable>
              );
            })
          )}
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f3f4f6" },
  container: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 28 },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  loadingText: { marginTop: 10, color: "#64748b", fontWeight: "600" },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  backButton: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  backButtonText: { color: "#111827", fontWeight: "800" },
  searchIconButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  searchIconText: { color: "#111827", fontSize: 20, fontWeight: "900" },
  pageTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 14,
    textAlign: "center",
  },
  companyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  companyBadge: {
    minWidth: 70,
    borderRadius: 999,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  companyBadgeText: { color: "#081534", fontWeight: "900", fontSize: 16 },
  companyName: { color: "#111827", fontSize: 18, fontWeight: "900" },
  companyCode: { color: "#64748b", fontSize: 12, fontWeight: "700", marginTop: 2 },
  filterBlock: { marginBottom: 12 },
  filterRow: { flexDirection: "row", gap: 8, paddingRight: 8 },
  filterPill: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  filterPillActive: { backgroundColor: "#081534", borderColor: "#081534" },
  filterPillText: { color: "#111827", fontWeight: "800", fontSize: 13 },
  filterPillTextActive: { color: "#fff" },
  searchInput: {
    marginTop: 10,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#111827",
  },
  listWrap: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    overflow: "hidden",
  },
  supplierRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#eef2f7",
  },
  avatarCircle: {
    width: 50,
    height: 50,
    borderRadius: 999,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#fff", fontWeight: "900", fontSize: 18 },
  supplierName: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 16,
    marginBottom: 3,
  },
  supplierMeta: {
    color: "#374151",
    fontWeight: "700",
    fontSize: 13,
    marginBottom: 2,
  },
  supplierSub: { color: "#64748b", fontWeight: "600", fontSize: 12 },
  chevron: { color: "#9ca3af", fontSize: 24, fontWeight: "700" },
  emptyBox: { padding: 18 },
  emptyTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 18,
    marginBottom: 6,
  },
  emptyText: { color: "#64748b", lineHeight: 20 },
  errorBox: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 20,
    padding: 16,
  },
  errorTitle: { color: "#b91c1c", fontWeight: "900", marginBottom: 6 },
  errorText: { color: "#7f1d1d", lineHeight: 20 },
});