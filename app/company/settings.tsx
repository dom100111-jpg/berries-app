import AsyncStorage from "@react-native-async-storage/async-storage";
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
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
};

function SettingRow({
  title,
  subtitle,
  onPress,
  locked,
}: {
  title: string;
  subtitle: string;
  onPress?: () => void;
  locked?: boolean;
}) {
  return (
    <Pressable
      onPress={locked ? undefined : onPress}
      disabled={locked}
      style={({ pressed }) => [
        styles.row,
        pressed && !locked && { opacity: 0.5 },
        locked && { opacity: 0.55 },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub}>{subtitle}</Text>
      </View>

      <Text style={styles.chevron}>{locked ? "—" : "›"}</Text>
    </Pressable>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <Text style={styles.sectionTitle}>{title}</Text>;
}

export default function SettingsTabScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [companyMember, setCompanyMember] = useState<CompanyMemberRow | null>(null);
  const [memberships, setMemberships] = useState<CompanyMemberRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const loadSettings = async () => {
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

      const { data: profileRow, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name")
        .eq("id", uid)
        .limit(1)
        .maybeSingle();

      if (profileError) {
        setErrorText(`Profile error: ${profileError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setProfile(profileRow ?? null);

      const { data: membershipRows, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role")
        .eq("user_id", uid)
        .order("id", { ascending: true });

      if (membershipError) {
        setErrorText(`Membership error: ${membershipError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMemberships = (membershipRows ?? []) as CompanyMemberRow[];
      setMemberships(safeMemberships);

      if (safeMemberships.length === 0) {
        setCompanyMember(null);
        setErrorText("No company membership found for this user.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const activeMembership =
        safeMemberships.find((row) => row.company_id === savedCompanyId) ||
        safeMemberships[0];

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeMembership.company_id);
      setCompanyMember(activeMembership);

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown settings error.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  const switchActiveCompany = async (companyId: string) => {
    try {
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, companyId);
      setLoading(true);
      await loadSettings();
    } catch (err: any) {
      setErrorText(err?.message ?? "Could not switch active company.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const role = (companyMember?.role || "").toLowerCase();

  const canManageCompany = ["ceo", "director", "admin", "owner"].includes(role);

  const canManagePayroll = [
    "ceo",
    "director",
    "admin",
    "owner",
    "hr",
    "payroll_admin",
  ].includes(role);

  const canManageReporting = [
    "ceo",
    "director",
    "admin",
    "owner",
    "hr",
    "manager",
  ].includes(role);

  const canManageClockLocations = canManageReporting;

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.bgCircleOne} />
        <View style={styles.bgCircleTwo} />

        <View style={styles.centerBox}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading settings...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircleOne} />
      <View style={styles.bgCircleTwo} />
      <View style={styles.bgCircleThree} />

      <View style={styles.header}>
        <Text style={styles.headerTitle}>Settings</Text>
      </View>

      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadSettings();
            }}
          />
        }
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.accessLine}>
          <Text style={styles.accessSmall}>Setting Access</Text>
          <Text style={styles.accessName}>{profile?.full_name || "User"}</Text>
          <Text style={styles.accessRole}>Role: {companyMember?.role || "Not assigned"}</Text>
        </View>

        {memberships.length > 1 ? (
          <>
            <SectionTitle title="Switch Company" />

            {memberships.map((row) => {
              const isActive = row.company_id === companyMember?.company_id;

              return (
                <Pressable
                  key={row.id}
                  onPress={() => switchActiveCompany(row.company_id)}
                  style={({ pressed }) => [
                    styles.companySwitchRow,
                    isActive && styles.companySwitchActive,
                    pressed && { opacity: 0.5 },
                  ]}
                >
                  <Text style={styles.companySwitchTitle}>
                    {isActive ? "Active company" : "Switch company"}
                  </Text>
                  <Text style={styles.companySwitchText}>{row.company_id}</Text>
                  <Text style={styles.companySwitchRole}>Role: {row.role}</Text>
                </Pressable>
              );
            })}
          </>
        ) : null}

        <SectionTitle title="Company Settings" />

        {canManageCompany ? (
          <>
            <SettingRow
              title="Company Settings"
              subtitle="Company information and core setup"
            />

            <SettingRow
              title="Clock Locations"
              subtitle="Create worksites, branches, offices, and project locations"
              onPress={() => router.push("/company-stack/clock-locations")}
            />

            <SettingRow
              title="Assign Clock Location"
              subtitle="Assign workers, units, projects, or teams to locations"
              onPress={() => router.push("/company-stack/clock-location-assign")}
            />

            <SettingRow
              title="Attendance Settings"
              subtitle="Attendance controls and review flow"
            />
          </>
        ) : (
          <Text style={styles.lockText}>
            You do not have access to company-level settings.
          </Text>
        )}

        <SectionTitle title="Access Control" />

        {canManageCompany ? (
          <>
            <SettingRow
              title="Permission Control"
              subtitle="Control who can see and manage company areas"
              onPress={() => router.push("/company-stack/permission-control")}
            />

            <SettingRow
              title="Roles"
              subtitle="Manage company roles and responsibility levels"
            />

            <SettingRow
              title="Module Toggles"
              subtitle="Turn company features on or off later"
            />
          </>
        ) : (
          <Text style={styles.lockText}>
            You do not have access to role and permission controls.
          </Text>
        )}

        <SectionTitle title="Reporting & Structure" />

        {canManageReporting ? (
          <>
            <SettingRow
              title="Reporting Lines"
              subtitle="Manage who reports to who"
              onPress={() => router.push("/company-stack/reporting-line")}
            />

            <SettingRow
              title="My Team"
              subtitle="View employees reporting to me"
              onPress={() => router.push("/company-stack/my-team")}
            />

            <SettingRow
              title="My Manager"
              subtitle="View my direct manager"
              onPress={() => router.push("/company-stack/my-manager")}
            />
          </>
        ) : (
          <SettingRow
            title="My Manager"
            subtitle="View my direct manager"
            onPress={() => router.push("/company-stack/my-manager")}
          />
        )}

        <SectionTitle title="Clock Management" />

        {canManageClockLocations ? (
          <>
            <SettingRow
              title="Clock Locations"
              subtitle="Add and manage GPS radius locations"
              onPress={() => router.push("/company-stack/clock-locations")}
            />

            <SettingRow
              title="Location Assignment"
              subtitle="Choose who clocks at which location"
              onPress={() => router.push("/company-stack/clock-location-assign")}
            />
          </>
        ) : (
          <Text style={styles.lockText}>
            Clock locations are managed by managers or admins.
          </Text>
        )}

        <SectionTitle title="Pay Settings" />

        {canManagePayroll ? (
          <>
            <SettingRow
              title="Open Pay Settings"
              subtitle="Salary type, rates, overtime, and payroll rules"
              onPress={() => router.push("/company-stack/department-admin/pay-settings")}
            />

            <SettingRow
              title="Payroll Controls"
              subtitle="Generate monthly payroll from clock attendance"
              onPress={() => router.push("/company-stack/payroll-controls")}
            />

            <SettingRow
              title="Payroll Adjustments"
              subtitle="Deductions, bonuses, tax, loans, and allowances"
              onPress={() => router.push("/company-stack/payroll-adjustments")}
            />

            <SettingRow
              title="Currency & Finance Settings"
              subtitle="Company currency and finance rules"
              onPress={() => router.push("/company-stack/currency-finance-settings")}
            />

            <SettingRow
              title="Finance Access"
              subtitle="Assign people who manage company payments"
              onPress={() => router.push("/company-stack/settings-finance-access")}
            />
          </>
        ) : (
          <Text style={styles.lockText}>
            Payroll settings are managed by HR or admin.
          </Text>
        )}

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
  safeArea: {
    flex: 1,
    backgroundColor: "#eef7ff",
  },

  bgCircleOne: {
    position: "absolute",
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(125,211,252,0.30)",
    top: -90,
    right: -90,
  },

  bgCircleTwo: {
    position: "absolute",
    width: 250,
    height: 250,
    borderRadius: 125,
    backgroundColor: "rgba(186,230,253,0.48)",
    bottom: 90,
    left: -120,
  },

  bgCircleThree: {
    position: "absolute",
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: "rgba(147,197,253,0.18)",
    top: 310,
    right: -45,
  },

  header: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.28)",
    backgroundColor: "rgba(238,247,255,0.94)",
  },

  headerTitle: {
    textAlign: "center",
    color: "#0f172a",
    fontSize: 20,
    fontWeight: "900",
  },

  content: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 38,
  },

  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },

  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontSize: 13,
    fontWeight: "800",
  },

  accessLine: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(100,116,139,0.18)",
    marginBottom: 16,
  },

  accessSmall: {
    color: "#2563eb",
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },

  accessName: {
    marginTop: 4,
    color: "#0f172a",
    fontSize: 22,
    fontWeight: "900",
  },

  accessRole: {
    marginTop: 3,
    color: "#64748b",
    fontSize: 13,
    fontWeight: "800",
    textTransform: "capitalize",
  },

  sectionTitle: {
    marginTop: 12,
    marginBottom: 7,
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "900",
  },

  row: {
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(100,116,139,0.17)",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  rowTitle: {
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "900",
  },

  rowSub: {
    marginTop: 2,
    color: "#64748b",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "700",
  },

  chevron: {
    color: "#2563eb",
    fontSize: 28,
    fontWeight: "700",
    marginTop: -2,
  },

  companySwitchRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(100,116,139,0.17)",
  },

  companySwitchActive: {
    backgroundColor: "rgba(219,234,254,0.28)",
  },

  companySwitchTitle: {
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "900",
  },

  companySwitchText: {
    marginTop: 3,
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
  },

  companySwitchRole: {
    marginTop: 3,
    color: "#2563eb",
    fontSize: 12,
    fontWeight: "900",
  },

  lockText: {
    color: "#64748b",
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "700",
    marginBottom: 8,
  },

  errorBox: {
    marginTop: 18,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.88)",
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