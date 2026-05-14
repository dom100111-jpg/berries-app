import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { supabase } from "../../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role?: string | null;
  member_status?: string | null;
};

type SupplierApplicationRow = {
  id: string;
  company_id: string;
  supplier_type?: "individual" | "company" | string | null;
  applicant_user_id?: string | null;
  supplier_user_id?: string | null;
  supplier_profile_id?: string | null;
  seller_profile_id?: string | null;
  display_name?: string | null;
  business_name?: string | null;
  email?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  goods_summary?: string | null;
  note?: string | null;
  status?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type CompanySupplierRow = {
  id: string;
  company_id: string;
  supplier_type?: "individual" | "company" | string | null;
  supplier_user_id?: string | null;
  supplier_profile_id?: string | null;
  display_name?: string | null;
  business_name?: string | null;
  email?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  goods_summary?: string | null;
  relationship_status?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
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

type SupplierCardRow = {
  id: string;
  source: "application" | "supplier";
  source_row_id: string;
  company_id: string;
  supplier_type: "individual" | "company";
  display_name: string;
  business_name?: string | null;
  email?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  goods_summary?: string | null;
  note?: string | null;
  status: string;
  supplier_profile_id?: string | null;
  supplier_user_id?: string | null;
  action_user_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  linked_application_id?: string | null;
};

function StatusText({ status }: { status: string }) {
  const safe = String(status || "pending").toLowerCase();

  const color =
    safe === "approved" || safe === "active"
      ? "#16a34a"
      : safe === "rejected"
      ? "#dc2626"
      : safe === "suspended"
      ? "#ea580c"
      : "#2563eb";

  return (
    <Text style={[styles.statusText, { color }]}>
      {safe.replace(/_/g, " ")}
    </Text>
  );
}

function SmallFilter({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.filterTextWrap}>
      <Text style={[styles.filterText, active && styles.filterTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function InboundSuppliersScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingAction, setSavingAction] = useState(false);

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierCardRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});

  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "individual" | "company">("all");
  const [statusFilter, setStatusFilter] = useState<string>("pending");
  const [errorText, setErrorText] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");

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

      setCurrentUserId(uid);

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const { data: membershipRows, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active");

      if (membershipError) {
        setErrorText(membershipError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const activeMemberships = (membershipRows as CompanyMemberRow[]) ?? [];

      if (activeMemberships.length === 0) {
        setErrorText("No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembership =
        activeMemberships.find((row) => row.company_id === savedCompanyId) ||
        activeMemberships[0];

      setMembership(safeMembership);

      if (!savedCompanyId || savedCompanyId !== safeMembership.company_id) {
        await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, safeMembership.company_id);
      }

      const companyId = safeMembership.company_id;

      const [{ data: applicationRows, error: applicationsError }, { data: supplierRows, error: suppliersError }] =
        await Promise.all([
          supabase
            .from("company_supplier_applications")
            .select(
              "id, company_id, supplier_type, applicant_user_id, supplier_user_id, supplier_profile_id, seller_profile_id, display_name, business_name, email, phone, country, city, goods_summary, note, status, reviewed_by, reviewed_at, created_at, updated_at"
            )
            .eq("company_id", companyId)
            .order("created_at", { ascending: false }),

          supabase
            .from("company_suppliers")
            .select(
              "id, company_id, supplier_type, supplier_user_id, supplier_profile_id, display_name, business_name, email, phone, country, city, goods_summary, relationship_status, approved_by, approved_at, created_at, updated_at"
            )
            .eq("company_id", companyId)
            .order("created_at", { ascending: false }),
        ]);

      if (applicationsError) {
        setErrorText(`Supplier applications error: ${applicationsError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (suppliersError) {
        setErrorText(`Suppliers error: ${suppliersError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeApplications = (applicationRows as SupplierApplicationRow[]) ?? [];
      const safeSuppliers = (supplierRows as CompanySupplierRow[]) ?? [];

      const sellerProfileIds = [
        ...new Set(
          safeApplications
            .map((row) => row.seller_profile_id || row.supplier_profile_id)
            .filter(Boolean)
        ),
      ] as string[];

      const applicantUserIds = [
        ...new Set(
          safeApplications
            .map((row) => row.supplier_user_id || row.applicant_user_id)
            .filter(Boolean)
        ),
      ] as string[];

      let sellerProfiles: SellerProfileRow[] = [];

      if (sellerProfileIds.length > 0 || applicantUserIds.length > 0) {
        let query = supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description");

        if (sellerProfileIds.length > 0 && applicantUserIds.length > 0) {
          query = query.or(
            `id.in.(${sellerProfileIds.join(",")}),user_id.in.(${applicantUserIds.join(",")})`
          );
        } else if (sellerProfileIds.length > 0) {
          query = query.in("id", sellerProfileIds);
        } else {
          query = query.in("user_id", applicantUserIds);
        }

        const { data: sellerRows, error: sellerError } = await query;

        if (sellerError) {
          setErrorText(`Seller profile error: ${sellerError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        sellerProfiles = (sellerRows as SellerProfileRow[]) ?? [];
      }

      const sellerByProfileId: Record<string, SellerProfileRow> = {};
      const sellerByUserId: Record<string, SellerProfileRow> = {};

      for (const seller of sellerProfiles) {
        sellerByProfileId[seller.id] = seller;
        sellerByUserId[seller.user_id] = seller;
      }

      const profileIds = [
        ...new Set(
          [
            ...safeApplications.flatMap((row) => [row.reviewed_by]),
            ...safeSuppliers.flatMap((row) => [row.approved_by]),
          ].filter(Boolean)
        ),
      ] as string[];

      if (profileIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) ?? []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      const applicationCards: SupplierCardRow[] = safeApplications.map((row) => {
        const profileId = row.seller_profile_id || row.supplier_profile_id || "";
        const userId = row.supplier_user_id || row.applicant_user_id || "";

        const seller =
          sellerByProfileId[profileId] ||
          sellerByUserId[userId] ||
          null;

        return {
          id: `application-${row.id}`,
          source: "application",
          source_row_id: row.id,
          company_id: row.company_id,
          supplier_type: row.supplier_type === "company" ? "company" : "individual",
          display_name:
            seller?.store_name ||
            seller?.display_name ||
            row.display_name ||
            row.business_name ||
            "Supplier",
          business_name:
            seller?.store_name ||
            row.business_name ||
            seller?.display_name ||
            null,
          email: row.email || null,
          phone: seller?.phone || row.phone || null,
          country: seller?.country || row.country || null,
          city: seller?.city || row.city || null,
          goods_summary: row.goods_summary || seller?.description || null,
          note: row.note || null,
          status: String(row.status || "pending"),
          supplier_profile_id: profileId || seller?.id || null,
          supplier_user_id: userId || seller?.user_id || null,
          action_user_id: row.reviewed_by || null,
          created_at: row.created_at || null,
          updated_at: row.updated_at || null,
          linked_application_id: row.id,
        };
      });

      const findLinkedApplicationId = (supplierRow: CompanySupplierRow) => {
        const directMatch = safeApplications.find((app) => {
          const appUserId = app.supplier_user_id || app.applicant_user_id;
          const appProfileId = app.seller_profile_id || app.supplier_profile_id;

          if (appUserId && supplierRow.supplier_user_id) {
            return appUserId === supplierRow.supplier_user_id;
          }

          if (appProfileId && supplierRow.supplier_profile_id) {
            return appProfileId === supplierRow.supplier_profile_id;
          }

          return false;
        });

        return directMatch?.id || null;
      };

      const supplierCards: SupplierCardRow[] = safeSuppliers.map((row) => ({
        id: `supplier-${row.id}`,
        source: "supplier",
        source_row_id: row.id,
        company_id: row.company_id,
        supplier_type: row.supplier_type === "company" ? "company" : "individual",
        display_name: row.display_name || row.business_name || "Supplier",
        business_name: row.business_name || null,
        email: row.email || null,
        phone: row.phone || null,
        country: row.country || null,
        city: row.city || null,
        goods_summary: row.goods_summary || null,
        note: null,
        status: String(row.relationship_status || "active"),
        supplier_profile_id: row.supplier_profile_id || null,
        supplier_user_id: row.supplier_user_id || null,
        action_user_id: row.approved_by || null,
        created_at: row.created_at || null,
        updated_at: row.updated_at || null,
        linked_application_id: findLinkedApplicationId(row),
      }));

      const merged = [...applicationCards, ...supplierCards].sort((a, b) => {
        const aTime = new Date(a.created_at || 0).getTime();
        const bTime = new Date(b.created_at || 0).getTime();
        return bTime - aTime;
      });

      setSuppliers(merged);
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

  const filteredSuppliers = useMemo(() => {
    const term = search.trim().toLowerCase();

    return suppliers.filter((row) => {
      if (typeFilter !== "all" && row.supplier_type !== typeFilter) return false;
      if (statusFilter !== "all" && row.status !== statusFilter) return false;

      const actionName =
        (row.action_user_id && profilesById[row.action_user_id]?.full_name) || "";

      if (!term) return true;

      return (
        row.display_name.toLowerCase().includes(term) ||
        String(row.business_name || "").toLowerCase().includes(term) ||
        String(row.email || "").toLowerCase().includes(term) ||
        String(row.phone || "").toLowerCase().includes(term) ||
        String(row.goods_summary || "").toLowerCase().includes(term) ||
        String(row.city || "").toLowerCase().includes(term) ||
        String(row.country || "").toLowerCase().includes(term) ||
        row.supplier_type.toLowerCase().includes(term) ||
        row.status.toLowerCase().includes(term) ||
        row.source.toLowerCase().includes(term) ||
        actionName.toLowerCase().includes(term)
      );
    });
  }, [suppliers, search, typeFilter, statusFilter, profilesById]);

  const approveApplication = useCallback(
    async (row: SupplierCardRow) => {
      if (row.source !== "application") return;
      if (!membership) return;

      try {
        setSavingAction(true);

        const now = new Date().toISOString();

        const { error: updateApplicationError } = await supabase
          .from("company_supplier_applications")
          .update({
            status: "approved",
            reviewed_by: currentUserId || null,
            reviewed_at: now,
            updated_at: now,
          })
          .eq("id", row.source_row_id);

        if (updateApplicationError) {
          Alert.alert("Approve failed", updateApplicationError.message);
          setSavingAction(false);
          return;
        }

        const { error: insertSupplierError } = await supabase
          .from("company_suppliers")
          .insert({
            company_id: membership.company_id,
            supplier_type: row.supplier_type,
            supplier_user_id: row.supplier_user_id || null,
            supplier_profile_id: row.supplier_profile_id || null,
            display_name: row.display_name,
            business_name: row.business_name || null,
            email: row.email || null,
            phone: row.phone || null,
            country: row.country || null,
            city: row.city || null,
            goods_summary: row.goods_summary || null,
            relationship_status: "active",
            approved_by: currentUserId || null,
            approved_at: now,
            created_at: now,
            updated_at: now,
          });

        if (insertSupplierError) {
          Alert.alert("Supplier create failed", insertSupplierError.message);
          setSavingAction(false);
          return;
        }

        setSavingAction(false);
        await loadData();
        Alert.alert("Approved", "Supplier approved successfully.");
      } catch (err: any) {
        setSavingAction(false);
        Alert.alert("Error", err?.message || "Could not approve supplier.");
      }
    },
    [membership, currentUserId, loadData]
  );

  const rejectApplication = useCallback(
    async (row: SupplierCardRow) => {
      if (row.source !== "application") return;

      try {
        setSavingAction(true);

        const now = new Date().toISOString();

        const { error } = await supabase
          .from("company_supplier_applications")
          .update({
            status: "rejected",
            reviewed_by: currentUserId || null,
            reviewed_at: now,
            updated_at: now,
          })
          .eq("id", row.source_row_id);

        if (error) {
          Alert.alert("Reject failed", error.message);
          setSavingAction(false);
          return;
        }

        setSavingAction(false);
        await loadData();
        Alert.alert("Rejected", "Supplier application rejected.");
      } catch (err: any) {
        setSavingAction(false);
        Alert.alert("Error", err?.message || "Could not reject supplier.");
      }
    },
    [currentUserId, loadData]
  );

  const suspendSupplier = useCallback(
    async (row: SupplierCardRow) => {
      if (row.source !== "supplier") return;

      try {
        setSavingAction(true);

        const { error } = await supabase
          .from("company_suppliers")
          .update({
            relationship_status: "suspended",
            updated_at: new Date().toISOString(),
          })
          .eq("id", row.source_row_id);

        if (error) {
          Alert.alert("Suspend failed", error.message);
          setSavingAction(false);
          return;
        }

        setSavingAction(false);
        await loadData();
        Alert.alert("Updated", "Supplier suspended.");
      } catch (err: any) {
        setSavingAction(false);
        Alert.alert("Error", err?.message || "Could not suspend supplier.");
      }
    },
    [loadData]
  );

  const activateSupplier = useCallback(
    async (row: SupplierCardRow) => {
      if (row.source !== "supplier") return;

      try {
        setSavingAction(true);

        const { error } = await supabase
          .from("company_suppliers")
          .update({
            relationship_status: "active",
            updated_at: new Date().toISOString(),
          })
          .eq("id", row.source_row_id);

        if (error) {
          Alert.alert("Activate failed", error.message);
          setSavingAction(false);
          return;
        }

        setSavingAction(false);
        await loadData();
        Alert.alert("Updated", "Supplier is active again.");
      } catch (err: any) {
        setSavingAction(false);
        Alert.alert("Error", err?.message || "Could not activate supplier.");
      }
    },
    [loadData]
  );

  const openSupplierProducts = useCallback((row: SupplierCardRow) => {
    router.push({
      pathname: "/company-stack/inbound-suppliers/catalog/[supplierUserId]",
      params: {
        supplierUserId: row.supplier_user_id || "",
        supplierProfileId: row.supplier_profile_id || "",
        supplierName: row.business_name || row.display_name || "Supplier",
        applicationId:
          row.source === "application"
            ? row.source_row_id
            : row.linked_application_id || "",
        mode:
          row.source === "application" && row.status === "pending"
            ? "review"
            : "approved",
        canBuy: row.source === "supplier" ? "true" : "false",
      },
    });
  }, []);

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
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>‹</Text>
          </Pressable>

          <Text style={styles.topTitle}>Inbound Suppliers</Text>

          <Pressable
            onPress={() => setSearchOpen((prev) => !prev)}
            style={styles.searchButton}
          >
            <Text style={styles.searchButtonText}>⌕</Text>
          </Pressable>
        </View>

        {searchOpen ? (
          <View style={styles.searchWrap}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search supplier..."
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
            />
          </View>
        ) : null}

        <View style={styles.filterWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <SmallFilter
              label="Request"
              active={typeFilter === "all" && statusFilter === "pending"}
              onPress={() => {
                setTypeFilter("all");
                setStatusFilter("pending");
              }}
            />
            <SmallFilter
              label="Individual"
              active={typeFilter === "individual"}
              onPress={() => {
                setTypeFilter("individual");
                setStatusFilter("all");
              }}
            />
            <SmallFilter
              label="Company"
              active={typeFilter === "company"}
              onPress={() => {
                setTypeFilter("company");
                setStatusFilter("all");
              }}
            />
            <SmallFilter
              label="Pending"
              active={statusFilter === "pending"}
              onPress={() => {
                setTypeFilter("all");
                setStatusFilter("pending");
              }}
            />
            <SmallFilter
              label="Approved"
              active={statusFilter === "approved"}
              onPress={() => {
                setTypeFilter("all");
                setStatusFilter("approved");
              }}
            />
            <SmallFilter
              label="Active"
              active={statusFilter === "active"}
              onPress={() => {
                setTypeFilter("all");
                setStatusFilter("active");
              }}
            />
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
              <Text style={styles.loadingText}>Loading...</Text>
            </View>
          ) : filteredSuppliers.length === 0 ? (
            <Text style={styles.emptyText}>No suppliers found.</Text>
          ) : (
            filteredSuppliers.map((row, index) => {
              const actionName =
                (row.action_user_id && profilesById[row.action_user_id]?.full_name) ||
                "System";

              const actionLabel =
                row.source === "application"
                  ? row.status === "pending"
                    ? "Not reviewed yet"
                    : `Reviewed by ${actionName}`
                  : row.status === "active"
                  ? `Approved by ${actionName}`
                  : `Updated by ${actionName}`;

              const isApprovedSupplier =
                row.source === "supplier" &&
                (row.status === "active" || row.status === "approved");

              return (
                <View
                  key={row.id}
                  style={[
                    styles.supplierRow,
                    index === filteredSuppliers.length - 1 && { borderBottomWidth: 0 },
                  ]}
                >
                  <View style={styles.rowTop}>
                    <Text style={styles.supplierName} numberOfLines={1}>
                      {row.display_name || row.business_name || "Supplier"}
                    </Text>

                    <View style={styles.miniMetaRow}>
                      <Text style={styles.typeText}>{row.supplier_type}</Text>
                      <Text style={styles.dotText}>•</Text>
                      <StatusText status={row.status} />
                    </View>
                  </View>

                  {!!row.business_name ? (
                    <Text style={styles.infoText} numberOfLines={1}>
                      {row.business_name}
                    </Text>
                  ) : null}

                  <Text style={styles.infoText} numberOfLines={1}>
                    {row.phone || "No phone"}
                    {row.goods_summary ? `  •  ${row.goods_summary}` : ""}
                  </Text>

                  <Text style={styles.infoText} numberOfLines={1}>
                    {row.city || "—"}
                    {row.city && row.country ? ", " : ""}
                    {row.country || ""}
                  </Text>

                  <Text style={styles.timeText}>
                    {row.created_at ? new Date(row.created_at).toLocaleString() : ""}
                  </Text>

                  <Text style={styles.actionLabel}>{actionLabel}</Text>

                  <View style={styles.actionRow}>
                    {row.source === "application" && row.status === "pending" ? (
                      <>
                        <Pressable onPress={() => openSupplierProducts(row)}>
                          <Text style={styles.actionText}>Review</Text>
                        </Pressable>

                        <Text style={styles.verticalLine}>|</Text>

                        <Pressable
                          onPress={() => approveApplication(row)}
                          disabled={savingAction}
                        >
                          <Text style={styles.actionText}>Approve</Text>
                        </Pressable>

                        <Text style={styles.verticalLine}>|</Text>

                        <Pressable
                          onPress={() => rejectApplication(row)}
                          disabled={savingAction}
                        >
                          <Text style={[styles.actionText, styles.rejectText]}>
                            Reject
                          </Text>
                        </Pressable>
                      </>
                    ) : null}

                    {row.source === "supplier" && row.status !== "suspended" ? (
                      <>
                        <Pressable
                          onPress={() => suspendSupplier(row)}
                          disabled={savingAction}
                        >
                          <Text style={styles.warningText}>Suspend</Text>
                        </Pressable>

                        {isApprovedSupplier ? (
                          <>
                            <Text style={styles.verticalLine}>|</Text>
                            <Pressable onPress={() => openSupplierProducts(row)}>
                              <Text style={styles.actionText}>Products</Text>
                            </Pressable>
                          </>
                        ) : null}
                      </>
                    ) : null}

                    {row.source === "supplier" && row.status === "suspended" ? (
                      <Pressable
                        onPress={() => activateSupplier(row)}
                        disabled={savingAction}
                      >
                        <Text style={styles.actionText}>Activate</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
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
  backButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.78)",
  },
  backButtonText: {
    color: "#0f172a",
    fontSize: 30,
    fontWeight: "800",
    marginTop: -4,
  },
  topTitle: {
    color: "#0f172a",
    fontSize: 12,
    fontWeight: "900",
    textAlign: "center",
  },
  searchButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.78)",
  },
  searchButtonText: {
    color: "#0f172a",
    fontSize: 20,
    fontWeight: "900",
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
  filterTextWrap: {
    marginRight: 16,
    paddingVertical: 4,
  },
  filterText: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
  },
  filterTextActive: {
    color: "#2563eb",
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
  supplierRow: {
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(100,116,139,0.16)",
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  supplierName: {
    flex: 1,
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "900",
  },
  miniMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  typeText: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  dotText: {
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "900",
  },
  statusText: {
    fontSize: 10,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  infoText: {
    marginTop: 3,
    color: "#475569",
    fontSize: 11,
    fontWeight: "700",
  },
  timeText: {
    marginTop: 4,
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "700",
  },
  actionLabel: {
    marginTop: 4,
    color: "#64748b",
    fontSize: 10,
    fontWeight: "700",
  },
  actionRow: {
    marginTop: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    flexWrap: "wrap",
  },
  actionText: {
    color: "#2563eb",
    fontSize: 12,
    fontWeight: "900",
  },
  rejectText: {
    color: "#dc2626",
  },
  warningText: {
    color: "#ea580c",
    fontSize: 12,
    fontWeight: "900",
  },
  verticalLine: {
    color: "#cbd5e1",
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