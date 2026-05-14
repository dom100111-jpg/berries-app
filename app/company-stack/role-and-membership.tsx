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
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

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
  member_status?: string | null;
};

type UnitMembershipRow = {
  id: string;
  unit_id: string;
  company_member_id: string;
  user_id: string;
  assignment_role: string;
  assignment_type: "primary" | "secondary" | "project" | string;
  is_primary: boolean;
  member_status: string;
  created_at?: string | null;
  unit_name?: string;
  unit_code?: string | null;
  unit_type?: string;
  structure_type?: string;
  hierarchy_code?: string | null;
  level_no?: number | null;
};

type UnitRow = {
  id: string;
  unit_name: string;
  unit_code?: string | null;
  unit_type: string;
  structure_type: string;
  hierarchy_code?: string | null;
  level_no?: number | null;
};

function SectionCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "#ffffff",
        borderRadius: 24,
        padding: 18,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 16,
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#0f172a",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function Badge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "blue" | "green" | "yellow" | "red" | "dark";
}) {
  const colors =
    tone === "blue"
      ? { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" }
      : tone === "green"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : tone === "yellow"
      ? { bg: "#fffbeb", border: "#fcd34d", text: "#b45309" }
      : tone === "red"
      ? { bg: "#fef2f2", border: "#fca5a5", text: "#b91c1c" }
      : tone === "dark"
      ? { bg: "#081534", border: "#081534", text: "#ffffff" }
      : { bg: "#ffffff", border: "#d1d5db", text: "#111827" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color: colors.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function MembershipUnitCard({
  item,
}: {
  item: UnitMembershipRow;
}) {
  const assignmentTone =
    item.assignment_type === "primary"
      ? "dark"
      : item.assignment_type === "secondary"
      ? "blue"
      : item.assignment_type === "project"
      ? "yellow"
      : "neutral";

  return (
    <View
      style={{
        backgroundColor: "#f8fafc",
        borderRadius: 18,
        padding: 16,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 12,
      }}
    >
      <Text
        style={{
          fontSize: 17,
          fontWeight: "900",
          color: "#111827",
          marginBottom: 8,
        }}
      >
        {item.unit_name || "Unnamed Unit"}
      </Text>

      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          marginBottom: 6,
        }}
      >
        <Badge label={item.assignment_type || "membership"} tone={assignmentTone as any} />
        <Badge label={item.assignment_role || "member"} tone="neutral" />
        {item.is_primary ? <Badge label="home unit" tone="green" /> : null}
      </View>

      <Text style={{ fontSize: 14, color: "#374151", lineHeight: 22 }}>
        Unit Type: {item.unit_type || "None"}
      </Text>

      <Text style={{ fontSize: 14, color: "#374151", lineHeight: 22 }}>
        Structure: {item.structure_type || "None"}
      </Text>

      <Text style={{ fontSize: 14, color: "#374151", lineHeight: 22 }}>
        Hierarchy Code: {item.hierarchy_code || "None"}
      </Text>

      <Text style={{ fontSize: 14, color: "#374151", lineHeight: 22 }}>
        Level: {item.level_no || 1}
      </Text>

      <Text style={{ fontSize: 14, color: "#374151", lineHeight: 22, marginBottom: 10 }}>
        Unit Code: {item.unit_code || "None"}
      </Text>

      <Pressable
        onPress={() =>
          router.push({
            pathname: "/company-stack/unit/[unitId]",
            params: { unitId: item.unit_id },
          })
        }
        style={{
          alignSelf: "flex-start",
          backgroundColor: "#081534",
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: 14,
        }}
      >
        <Text style={{ color: "#fff", fontWeight: "800" }}>Open Unit</Text>
      </Pressable>
    </View>
  );
}

function roleTone(role: string): "neutral" | "dark" | "blue" {
  const r = String(role || "").toLowerCase();
  if (["ceo", "director", "admin", "owner"].includes(r)) return "dark";
  if (["manager", "hr", "payroll_admin"].includes(r)) return "blue";
  return "neutral";
}

function statusTone(status: string): "neutral" | "green" | "yellow" | "red" {
  const s = String(status || "").toLowerCase();
  if (s === "active") return "green";
  if (s === "pending") return "yellow";
  if (s === "suspended") return "yellow";
  if (s === "fired") return "red";
  return "neutral";
}

export default function RoleAndMembershipScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [companyMember, setCompanyMember] = useState<CompanyMemberRow | null>(null);
  const [unitMemberships, setUnitMemberships] = useState<UnitMembershipRow[]>([]);

  const primaryUnits = useMemo(
    () => unitMemberships.filter((m) => m.assignment_type === "primary"),
    [unitMemberships]
  );

  const secondaryUnits = useMemo(
    () => unitMemberships.filter((m) => m.assignment_type === "secondary"),
    [unitMemberships]
  );

  const projectUnits = useMemo(
    () => unitMemberships.filter((m) => m.assignment_type === "project"),
    [unitMemberships]
  );

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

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

      setProfile((profileRow as ProfileRow) ?? null);

      const { data: membershipRows, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .order("id", { ascending: true });

      if (membershipError) {
        setErrorText(`Membership error: ${membershipError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMemberships = (membershipRows as CompanyMemberRow[]) ?? [];

      if (safeMemberships.length === 0) {
        setCompanyMember(null);
        setUnitMemberships([]);
        setErrorText("No active company membership found for this user.");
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

      const { data: memberUnitRows, error: memberUnitError } = await supabase
        .from("company_unit_members")
        .select(
          "id, unit_id, company_member_id, user_id, assignment_role, assignment_type, is_primary, member_status, created_at"
        )
        .eq("company_member_id", activeMembership.id)
        .eq("member_status", "active")
        .order("created_at", { ascending: true });

      if (memberUnitError) {
        setErrorText(`Unit membership error: ${memberUnitError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeUnitMemberships =
        (memberUnitRows as UnitMembershipRow[]) ?? [];

      if (safeUnitMemberships.length === 0) {
        setUnitMemberships([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const unitIds = [...new Set(safeUnitMemberships.map((row) => row.unit_id).filter(Boolean))];

      const { data: unitRows, error: unitsError } = await supabase
        .from("company_units")
        .select(
          "id, unit_name, unit_code, unit_type, structure_type, hierarchy_code, level_no"
        )
        .in("id", unitIds);

      if (unitsError) {
        setErrorText(`Units error: ${unitsError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const unitsMap = new Map<string, UnitRow>();
      ((unitRows as UnitRow[]) ?? []).forEach((row) => {
        unitsMap.set(row.id, row);
      });

      const mergedRows: UnitMembershipRow[] = safeUnitMemberships.map((row) => {
        const unit = unitsMap.get(row.unit_id);
        return {
          ...row,
          unit_name: unit?.unit_name || "Unnamed Unit",
          unit_code: unit?.unit_code || null,
          unit_type: unit?.unit_type || "unit",
          structure_type: unit?.structure_type || "functional",
          hierarchy_code: unit?.hierarchy_code || null,
          level_no: unit?.level_no || 1,
        };
      });

      setUnitMemberships(mergedRows);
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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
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
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company/me");
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 16,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "#fff",
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
        </Pressable>

        <Text
          style={{
            fontSize: 34,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Role & Membership
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          My company role, membership status, and all my active unit placements.
        </Text>

        <View
          style={{
            backgroundColor: "#081534",
            borderRadius: 28,
            padding: 20,
            marginBottom: 16,
          }}
        >
          <Text
            style={{
              color: "#cbd5e1",
              fontSize: 13,
              fontWeight: "800",
              marginBottom: 10,
              letterSpacing: 0.6,
            }}
          >
            MEMBERSHIP OVERVIEW
          </Text>

          <Text
            style={{
              color: "#fff",
              fontSize: 28,
              fontWeight: "900",
              marginBottom: 8,
            }}
          >
            {profile?.full_name || "Employee"}
          </Text>

          <Text
            style={{
              color: "#dbeafe",
              fontSize: 15,
              lineHeight: 24,
            }}
          >
            Company Role: {companyMember?.role || "Unknown"}
          </Text>

          <Text
            style={{
              color: "#dbeafe",
              fontSize: 14,
              lineHeight: 22,
              marginTop: 8,
            }}
          >
            Active Company: {companyMember?.company_id || "None"}
          </Text>
        </View>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading role and membership...
            </Text>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
              <View
                style={{
                  flex: 1,
                  backgroundColor: "#fff",
                  borderRadius: 22,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                }}
              >
                <Text style={{ fontSize: 28, fontWeight: "900", color: "#081534" }}>
                  {primaryUnits.length}
                </Text>
                <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
                  Primary
                </Text>
              </View>

              <View
                style={{
                  flex: 1,
                  backgroundColor: "#fff",
                  borderRadius: 22,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                }}
              >
                <Text style={{ fontSize: 28, fontWeight: "900", color: "#1d4ed8" }}>
                  {secondaryUnits.length}
                </Text>
                <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
                  Secondary
                </Text>
              </View>

              <View
                style={{
                  flex: 1,
                  backgroundColor: "#fff",
                  borderRadius: 22,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                }}
              >
                <Text style={{ fontSize: 28, fontWeight: "900", color: "#b45309" }}>
                  {projectUnits.length}
                </Text>
                <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
                  Project
                </Text>
              </View>
            </View>

            <SectionCard title="Company Membership">
              <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 6 }}>
                <Badge label={companyMember?.role || "unknown"} tone={roleTone(companyMember?.role || "")} />
                <Badge
                  label={companyMember?.member_status || "active"}
                  tone={statusTone(companyMember?.member_status || "active")}
                />
              </View>

              <Text style={{ fontSize: 14, color: "#374151", lineHeight: 24 }}>
                Company ID: {companyMember?.company_id || "None"}
              </Text>

              <Text style={{ fontSize: 14, color: "#374151", lineHeight: 24 }}>
                Employee Name: {profile?.full_name || "Unnamed employee"}
              </Text>
            </SectionCard>

            <SectionCard title={`Primary Unit (${primaryUnits.length})`}>
              {primaryUnits.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No primary unit yet.
                </Text>
              ) : (
                primaryUnits.map((item) => (
                  <MembershipUnitCard key={item.id} item={item} />
                ))
              )}
            </SectionCard>

            <SectionCard title={`Secondary Units (${secondaryUnits.length})`}>
              {secondaryUnits.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No secondary units yet.
                </Text>
              ) : (
                secondaryUnits.map((item) => (
                  <MembershipUnitCard key={item.id} item={item} />
                ))
              )}
            </SectionCard>

            <SectionCard title={`Project Units (${projectUnits.length})`}>
              {projectUnits.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No project units yet.
                </Text>
              ) : (
                projectUnits.map((item) => (
                  <MembershipUnitCard key={item.id} item={item} />
                ))
              )}
            </SectionCard>

            {!!errorText && (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  backgroundColor: "#fef2f2",
                  borderRadius: 24,
                  padding: 20,
                }}
              >
                <Text
                  style={{
                    color: "#b91c1c",
                    fontWeight: "900",
                    marginBottom: 6,
                  }}
                >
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