import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyRow = {
  id: string;
  name: string | null;
  code: string | null;
  description: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type DepartmentRow = {
  id: string;
  company_id: string;
  name: string;
};

function StatusBadge({ status }: { status?: string | null }) {
  const value = (status || "active").toLowerCase();

  const tone =
    value === "active"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : value === "suspended"
      ? { bg: "#fffbeb", border: "#fcd34d", text: "#b45309" }
      : value === "fired"
      ? { bg: "#fef2f2", border: "#fca5a5", text: "#b91c1c" }
      : { bg: "#ffffff", border: "#dbe7ff", text: "#111827" };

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
          fontSize: 11,
          textTransform: "capitalize",
        }}
      >
        {value}
      </Text>
    </View>
  );
}

function MiniStat({
  value,
  label,
}: {
  value: string | number;
  label: string;
}) {
  return (
    <View style={styles.miniStat}>
      <Text numberOfLines={1} style={styles.miniStatValue}>
        {value}
      </Text>
      <Text style={styles.miniStatLabel}>{label}</Text>
    </View>
  );
}

function IconAction({
  emoji,
  label,
  onPress,
}: {
  emoji: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.iconAction}>
      <Text style={styles.iconEmoji}>{emoji}</Text>
      <Text numberOfLines={2} style={styles.iconLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

function OnlyIconAction({
  emoji,
  onPress,
}: {
  emoji: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.onlyIconAction}>
      <Text style={styles.onlyIconEmoji}>{emoji}</Text>
    </Pressable>
  );
}

export default function CompanyTabScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [memberships, setMemberships] = useState<CompanyMemberRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [companyEmployeesCount, setCompanyEmployeesCount] = useState(0);
  const [errorText, setErrorText] = useState("");

  const [showActiveDetails, setShowActiveDetails] = useState(false);
  const [showOverview, setShowOverview] = useState(false);

  const role = String(membership?.role || "").toLowerCase();
  const isActiveMember = (membership?.member_status || "active") === "active";

  const canManageCompany =
    !!membership?.role &&
    ["ceo", "director", "admin", "owner", "manager"].includes(role) &&
    isActiveMember;

  const canManageReporting =
    !!membership?.role &&
    ["ceo", "director", "admin", "owner", "manager", "hr"].includes(role) &&
    isActiveMember;

  const canManageOpenings =
    !!membership?.role &&
    ["founder", "owner", "ceo", "director", "admin", "manager", "hr"].includes(role) &&
    isActiveMember;

  const canSeeCompanyMarket =
    !!membership?.role &&
    ["founder", "owner", "ceo", "director", "admin", "manager"].includes(role) &&
    isActiveMember;

  const canSeeEmployees =
    !!membership?.role &&
    ["founder", "owner", "ceo", "director", "admin", "manager", "hr"].includes(role) &&
    isActiveMember;

  const switchActiveCompany = async (companyId: string) => {
    try {
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, companyId);
      setLoading(true);
      await loadData();
    } catch (err: any) {
      setErrorText(err?.message ?? "Could not switch company.");
      setLoading(false);
      setRefreshing(false);
    }
  };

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

      const { data: membershipRows, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .order("id", { ascending: true });

      if (membershipError) {
        setErrorText(`Membership error: ${membershipError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMemberships = (membershipRows ?? []) as CompanyMemberRow[];

      if (safeMemberships.length === 0) {
        setMemberships([]);
        setMembership(null);
        setCompany(null);
        setDepartments([]);
        setCompanyEmployeesCount(0);
        setErrorText("No company membership found for this user.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setMemberships(safeMemberships);

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const activeMembership =
        safeMemberships.find((row) => row.company_id === savedCompanyId) ||
        safeMemberships[0];

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeMembership.company_id);
      setMembership(activeMembership);

      const memberStatus = (activeMembership.member_status || "active").toLowerCase();

      if (memberStatus === "suspended") {
        setLoading(false);
        setRefreshing(false);
        router.replace("/company-stack/suspended-access");
        return;
      }

      if (memberStatus === "fired") {
        setLoading(false);
        setRefreshing(false);
        router.replace("/company-stack/fired-access");
        return;
      }

      const { data: companyData, error: companyError } = await supabase
        .from("companies")
        .select("id, name, code, description")
        .eq("id", activeMembership.company_id)
        .limit(1)
        .maybeSingle();

      if (companyError) {
        setErrorText(`Company error: ${companyError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompany(companyData ?? null);

      const { data: deptData } = await supabase
        .from("departments")
        .select("id, company_id, name")
        .eq("company_id", activeMembership.company_id)
        .order("name", { ascending: true });

      setDepartments((deptData ?? []) as DepartmentRow[]);

      const { count, error: employeeCountError } = await supabase
        .from("company_members")
        .select("*", { count: "exact", head: true })
        .eq("company_id", activeMembership.company_id)
        .in("member_status", ["active", "suspended"]);

      if (employeeCountError) {
        setErrorText(`Employees count error: ${employeeCountError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompanyEmployeesCount(count ?? 0);

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const companyName = company?.name || "Company";
  const companyCode = company?.code || "—";
  const memberStatus = membership?.member_status || "active";

  return (
    <SafeAreaView style={styles.safeArea}>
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
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {memberships.length > 1 ? (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>My Companies</Text>
            </View>

            {memberships.map((row, index) => {
              const isActive = row.company_id === membership?.company_id;

              return (
                <Pressable
                  key={row.id}
                  onPress={() => switchActiveCompany(row.company_id)}
                  style={[
                    styles.companySwitchRow,
                    isActive && styles.companySwitchRowActive,
                    { marginBottom: index === memberships.length - 1 ? 0 : 10 },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.companySwitchTitle}>Company ID: {row.company_id}</Text>

                    <View style={{ marginTop: 8 }}>
                      <StatusBadge status={row.member_status} />
                    </View>
                  </View>

                  <Text style={styles.companySwitchAction}>
                    {isActive ? "Active" : "Switch"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#081534" />
            <Text style={styles.loadingText}>Loading company...</Text>
          </View>
        ) : (
          <>
          <Pressable
  onPress={() => router.replace("/appAuth/choose-space")}
  style={styles.backOnlyButton}
>
  <Text style={styles.backOnlyText}>‹</Text>
</Pressable>
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroMini}>ACTIVE COMPANY</Text>
                  <Text style={styles.heroTitle}>{companyName}</Text>
                </View>

                <StatusBadge status={memberStatus} />
              </View>

              <View style={styles.heroStatsLine}>
                <MiniStat value={departments.length} label="Dept" />
                <View style={styles.statDivider} />
                <MiniStat value={companyEmployeesCount} label="Staff" />
                <View style={styles.statDivider} />
                <MiniStat value={companyCode} label="Code" />
              </View>

              <Pressable
                onPress={() => setShowActiveDetails((prev) => !prev)}
                style={styles.dropdownToggle}
              >
                <Text style={styles.dropdownToggleText}>
                  {showActiveDetails ? "Hide details ▲" : "Show details ▼"}
                </Text>
              </Pressable>

              {showActiveDetails ? (
                <View style={styles.detailsWrap}>
                  <Text style={styles.detailsText}>Code: {companyCode}</Text>
                  <Text style={styles.detailsText}>Role: {membership?.role || "—"}</Text>
                  <Text style={styles.detailsText}>
                    Status: {membership?.member_status || "active"}
                  </Text>
                </View>
              ) : null}
            </View>

            {canManageCompany ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>Company Actions</Text>
                </View>

                <View style={styles.iconsGrid}>
                  {canManageOpenings ? (
                    <IconAction
                      emoji="📢"
                      label="Openings"
                      onPress={() => router.push("/company-stack/jobs")}
                    />
                  ) : null}

                  <IconAction
                    emoji="⏳"
                    label="Requests"
                    onPress={() => router.push("/company-stack/pending-requests")}
                  />

                  <IconAction
                    emoji="👥"
                    label="Add Staff"
                    onPress={() =>
                      router.push({
                        pathname: "/company-stack/add-company-member",
                        params: { companyId: company?.id ?? "" },
                      })
                    }
                  />

                  <IconAction
  emoji="📥"
  label="Import Data"
  onPress={() => router.push("/company-stack/import-data")}
/>

                  <IconAction
                    emoji="🧱"
                    label="Units"
                    onPress={() => router.push("/company-stack/units")}
                  />

                  <IconAction
                    emoji="📦"
                    label="Orders"
                    onPress={() => router.push("/company-stack/inbound-orders")}
                  />

                  <IconAction
  emoji="📋"
  label="Import History"
  onPress={() => router.push("/company-stack/import-history")}
/>

<IconAction
  emoji="💳"
  label="Payments"
  onPress={() => router.push("/company-stack/payments")}
/>

<IconAction
  emoji="💰"
  label="Wallet"
  onPress={() => router.push("/company-stack/wallet")}
/>

                  <IconAction
                    emoji="🚚"
                    label="Suppliers"
                    onPress={() => router.push("/company-stack/inbound-suppliers")}
                  />
                  <IconAction
  emoji="🕒"
  label="Review Attendance"
  onPress={() => router.push("/company-stack/review-attendance")}
/>
                </View>
              </View>
            ) : null}

            {canSeeCompanyMarket ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>Company Market</Text>
                </View>

                <View style={styles.iconsGrid}>
                  <IconAction
                    emoji="📘"
                    label="Magazines"
                    onPress={() => router.push("/company-stack/magazines")}
                  />

                  <IconAction
                    emoji="🔒"
                    label="Clients"
                    onPress={() => router.push("/company/clients")}
                  />

                  <IconAction
                    emoji="🛍️"
                    label="Products"
                    onPress={() => router.push("/company-stack/public-product")}
                  />

                  <IconAction
                    emoji="➕"
                    label="Create Product"
                    onPress={() => router.push("/company-stack/product-create")}
                  />

                  <IconAction
                    emoji="🏬"
                    label="Orders"
                    onPress={() => router.push("/company-stack/order")}
                  />

                  <IconAction
                    emoji="📖"
                    label="Reader"
                    onPress={() => router.push("/company-stack/magazines")}
                  />

                  <IconAction
                    emoji="🧾"
                    label="Catalogs"
                    onPress={() => router.push("/company-stack/magazines")}
                  />
                </View>
              </View>
            ) : null}

            {canManageReporting ? (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>Team Structure</Text>
                </View>

                <View style={styles.iconsGrid}>
                  <IconAction
                    emoji="🪜"
                    label="Reporting"
                    onPress={() => router.push("/company-stack/reporting-line")}
                  />

                  <IconAction
                    emoji="🧑‍🤝‍🧑"
                    label="My Team"
                    onPress={() => router.push("/company-stack/my-team")}
                  />

                  <IconAction
                    emoji="💬"
                    label="Communication"
                    onPress={() => router.push("/company-stack/communication")}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>Team Structure</Text>
                </View>

                <View style={styles.iconsGrid}>
                  <IconAction
                    emoji="💬"
                    label="Communication"
                    onPress={() => router.push("/company-stack/communication")}
                  />
                </View>
              </View>
            )}

            <View style={styles.sectionCard}>
              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>My Access</Text>
              </View>

              <View style={styles.iconsGrid}>
                <IconAction
                  emoji="🙋"
                  label="Manager"
                  onPress={() => router.push("/company-stack/my-manager")}
                />

                {canSeeEmployees ? (
                  <IconAction
                    emoji="👨‍💼"
                    label="Employees"
                    onPress={() => router.push("/company-stack/employees")}
                  />
                ) : null}
              </View>
            </View>

            <View style={styles.sectionCard}>
              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>Overview</Text>

                <Pressable
                  onPress={() => setShowOverview((prev) => !prev)}
                  style={styles.dotsButton}
                >
                  <Text style={styles.dotsButtonText}>⋯</Text>
                </Pressable>
              </View>

              {showOverview ? (
                <View style={styles.detailsWrap}>
                  <Text style={styles.detailsText}>Name: {company?.name ?? "None"}</Text>
                  <Text style={styles.detailsText}>Code: {company?.code ?? "None"}</Text>
                  <Text style={styles.detailsText}>Role: {membership?.role ?? "None"}</Text>
                  <Text style={styles.detailsText}>
                    Status: {membership?.member_status ?? "active"}
                  </Text>
                  <Text style={styles.detailsText}>
                    Company ID: {membership?.company_id ?? "None"}
                  </Text>
                  <Text style={styles.detailsText}>
                    Description: {company?.description ?? "None"}
                  </Text>
                </View>
              ) : null}
            </View>

            {!!errorText ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>Error</Text>
                <Text style={styles.errorText}>{errorText}</Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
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
    paddingBottom: 28,
  },
  loadingBox: {
    paddingTop: 40,
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
  },

  sectionCard: {
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    marginBottom: 14,
    overflow: "hidden",
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#081534",
    flex: 1,
  },

  companySwitchRow: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderTopWidth: 1,
    borderTopColor: "#dbe7ff",
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  companySwitchRowActive: {
    backgroundColor: "rgba(230,240,255,0.8)",
  },
  companySwitchTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#111827",
  },
  companySwitchAction: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
  },

  heroCard: {
    backgroundColor: "rgba(230,240,255,0.72)",
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 10,
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 26,
    fontWeight: "900",
  },

  heroStatsLine: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.55)",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingVertical: 6,
    paddingHorizontal: 8,
    marginBottom: 12,
  },
  statDivider: {
    width: 1,
    height: 22,
    backgroundColor: "#c9dcff",
  },
  miniStat: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  miniStatValue: {
    fontSize: 12,
    fontWeight: "900",
    color: "#081534",
    maxWidth: 86,
  },
  miniStatLabel: {
    marginTop: 1,
    color: "#64748b",
    fontWeight: "700",
    fontSize: 9,
  },

  dropdownToggle: {
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  dropdownToggleText: {
    color: "#23408e",
    fontSize: 12,
    fontWeight: "800",
  },
  detailsWrap: {
    marginTop: 10,
    paddingTop: 10,
    paddingHorizontal: 14,
    paddingBottom: 14,
    borderTopWidth: 1,
    borderTopColor: "#dbe7ff",
    gap: 6,
  },
  detailsText: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 19,
  },

  iconsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderTopWidth: 1,
    borderTopColor: "#dbe7ff",
  },
  iconAction: {
    width: "25%",
    minHeight: 74,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#dbe7ff",
  },
  iconEmoji: {
    fontSize: 22,
    marginBottom: 5,
  },
  iconLabel: {
    color: "#475569",
    fontSize: 10.5,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 13,
  },

  onlyIconsRow: {
    flexDirection: "row",
    gap: 14,
  },
  onlyIconAction: {
    width: 48,
    height: 48,
    borderRadius: 999,
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  onlyIconEmoji: {
    fontSize: 22,
  },

  dotsButton: {
    width: 34,
    height: 34,
    borderRadius: 999,
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  dotsButtonText: {
    color: "#23408e",
    fontSize: 18,
    fontWeight: "900",
    marginTop: -2,
  },

  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 22,
    padding: 16,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 14,
    lineHeight: 21,
  },
  actionTile: {
  width: "30%",
  backgroundColor: "#ffffff",
  borderRadius: 16,
  borderWidth: 1,
  borderColor: "#dbe7ff",
  alignItems: "center",
  justifyContent: "center",
  paddingVertical: 14,
  marginBottom: 10,
},

actionIcon: {
  fontSize: 22,
  marginBottom: 4,
},

actionLabel: {
  fontSize: 11,
  fontWeight: "800",
  color: "#081534",
},
backOnlyButton: {
  width: 34,
  height: 34,
  borderRadius: 999,
  backgroundColor: "rgba(255,255,255,0.9)",
  borderWidth: 1,
  borderColor: "#c9dcff",
  alignItems: "center",
  justifyContent: "center",
  marginBottom: 10,
},

backOnlyText: {
  color: "#081534",
  fontSize: 34,
  fontWeight: "900",
  lineHeight: 34,
  marginTop: -3,
},
});