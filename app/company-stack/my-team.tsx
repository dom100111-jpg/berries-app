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

type ReportingRow = {
  id: string;
  company_id: string;
  employee_user_id: string;
  manager_user_id: string;
  unit_id: string | null;
  relationship_type: "direct" | "dotted" | "project" | "acting" | "escalation";
  priority_no: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
  city?: string | null;
};

type UnitRow = {
  id: string;
  unit_name?: string | null;
  unit_code?: string | null;
  hierarchy_code?: string | null;
  unit_type?: string | null;
  structure_type?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

function getInitials(name?: string | null) {
  const safe = String(name || "").trim();
  if (!safe) return "U";
  const parts = safe.split(" ").filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

function toneForRelationship(type: string) {
  const safe = String(type || "").toLowerCase();

  if (safe === "direct") {
    return { bg: "#081534", border: "#081534", text: "#ffffff" };
  }

  if (safe === "dotted") {
    return { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" };
  }

  if (safe === "project") {
    return { bg: "#fffbeb", border: "#fcd34d", text: "#b45309" };
  }

  if (safe === "acting") {
    return { bg: "#ecfdf5", border: "#86efac", text: "#166534" };
  }

  return { bg: "#fff1f2", border: "#fda4af", text: "#be123c" };
}

function Badge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "dark" | "blue" | "green" | "yellow" | "red";
}) {
  const colors =
    tone === "dark"
      ? { bg: "#081534", border: "#081534", text: "#ffffff" }
      : tone === "blue"
      ? { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" }
      : tone === "green"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : tone === "yellow"
      ? { bg: "#fffbeb", border: "#fcd34d", text: "#b45309" }
      : tone === "red"
      ? { bg: "#fff1f2", border: "#fda4af", text: "#be123c" }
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
          fontWeight: "900",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function Card({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "rgba(255,255,255,0.9)",
        borderRadius: 26,
        padding: 18,
        borderWidth: 1,
        borderColor: "#d7e6fd",
        marginBottom: 16,
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#0f172a",
          marginBottom: subtitle ? 4 : 12,
        }}
      >
        {title}
      </Text>

      {!!subtitle ? (
        <Text
          style={{
            color: "#64748b",
            fontSize: 13,
            fontWeight: "700",
            marginBottom: 12,
            lineHeight: 18,
          }}
        >
          {subtitle}
        </Text>
      ) : null}

      {children}
    </View>
  );
}

function StatBox({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "rgba(255,255,255,0.92)",
        borderRadius: 22,
        padding: 14,
        borderWidth: 1,
        borderColor: "#d7e6fd",
      }}
    >
      <Text
        style={{
          color: "#081534",
          fontSize: 26,
          fontWeight: "900",
          marginBottom: 4,
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          color: "#64748b",
          fontSize: 12,
          fontWeight: "800",
        }}
      >
        {label}
      </Text>
    </View>
  );
}
export default function MyTeamScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [currentUserId, setCurrentUserId] = useState("");
  const [activeCompanyId, setActiveCompanyId] = useState("");
  const [viewerMembership, setViewerMembership] = useState<CompanyMemberRow | null>(null);

  const [rows, setRows] = useState<ReportingRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [unitsById, setUnitsById] = useState<Record<string, UnitRow>>({});
  const [errorText, setErrorText] = useState("");

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user.id;
      setCurrentUserId(uid);

      const { data: membershipRows, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .order("id", { ascending: true });

      if (membershipError) {
        setErrorText(membershipError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMemberships = (membershipRows as CompanyMemberRow[]) ?? [];

      if (safeMemberships.length === 0) {
        setViewerMembership(null);
        setActiveCompanyId("");
        setRows([]);
        setProfilesById({});
        setUnitsById({});
        setErrorText("No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const activeMembership =
        safeMemberships.find((row) => row.company_id === savedCompanyId) ||
        safeMemberships[0];

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeMembership.company_id);

      setViewerMembership(activeMembership);
      setActiveCompanyId(activeMembership.company_id);

      const { data, error } = await supabase
        .from("work_reporting_current")
        .select(
          "id, company_id, employee_user_id, manager_user_id, unit_id, relationship_type, priority_no, is_active, starts_at, ends_at"
        )
        .eq("company_id", activeMembership.company_id)
        .eq("manager_user_id", uid)
        .eq("is_active", true)
        .order("relationship_type", { ascending: true })
        .order("priority_no", { ascending: true });

      if (error) {
        setErrorText(error.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeRows = (data as ReportingRow[]) ?? [];
      setRows(safeRows);

      const profileIds = [
        ...new Set(safeRows.map((row) => row.employee_user_id).filter(Boolean)),
      ] as string[];

      if (profileIds.length > 0) {
        const { data: profiles, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url, city")
          .in("id", profileIds);

        if (profilesError) {
          setErrorText(profilesError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const map: Record<string, ProfileRow> = {};
        for (const row of (profiles as ProfileRow[]) ?? []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      const unitIds = [
        ...new Set(safeRows.map((row) => row.unit_id).filter(Boolean)),
      ] as string[];

      if (unitIds.length > 0) {
        const { data: unitRows, error: unitError } = await supabase
          .from("company_units")
          .select("id, unit_name, unit_code, hierarchy_code, unit_type, structure_type")
          .in("id", unitIds);

        if (unitError) {
          setErrorText(unitError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const map: Record<string, UnitRow> = {};
        for (const row of (unitRows as UnitRow[]) ?? []) {
          map[row.id] = row;
        }
        setUnitsById(map);
      } else {
        setUnitsById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const grouped = useMemo(() => {
    return {
      direct: rows.filter((r) => r.relationship_type === "direct"),
      dotted: rows.filter((r) => r.relationship_type === "dotted"),
      project: rows.filter((r) => r.relationship_type === "project"),
      acting: rows.filter((r) => r.relationship_type === "acting"),
      escalation: rows.filter((r) => r.relationship_type === "escalation"),
    };
  }, [rows]);

  const totalTeam = rows.length;

  const renderRow = (row: ReportingRow, index: number, total: number) => {
    const employee = profilesById[row.employee_user_id];
    const employeeName = employee?.full_name || "Unknown employee";
    const unit = row.unit_id ? unitsById[row.unit_id] : null;

    const relationshipColors = toneForRelationship(row.relationship_type);

    return (
      <Pressable
        key={row.id}
        onPress={() =>
          router.push({
  pathname: "/company-stack/communication/team/[type]",
  params: {
    type: row.relationship_type,
  },
})
        }
        style={{
          paddingVertical: 14,
          borderBottomWidth: index === total - 1 ? 0 : 1,
          borderBottomColor: "#e6eefc",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: 23,
              backgroundColor: "#e8f0ff",
              borderWidth: 1,
              borderColor: "#c9dcff",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 12,
            }}
          >
            <Text style={{ color: "#3556a8", fontWeight: "900", fontSize: 13 }}>
              {getInitials(employeeName)}
            </Text>
          </View>

          <View style={{ flex: 1 }}>
            <Text
              style={{
                fontSize: 16,
                fontWeight: "900",
                color: "#111827",
                marginBottom: 4,
              }}
            >
              {employeeName}
            </Text>

            <Text
              style={{
                color: "#64748b",
                fontSize: 13,
                fontWeight: "700",
                lineHeight: 18,
              }}
            >
              {unit?.unit_name || "No unit linked"}
            </Text>
          </View>

          <View
            style={{
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 999,
              backgroundColor: relationshipColors.bg,
              borderWidth: 1,
              borderColor: relationshipColors.border,
            }}
          >
            <Text
              style={{
                color: relationshipColors.text,
                fontSize: 11,
                fontWeight: "900",
                textTransform: "capitalize",
              }}
            >
              {row.relationship_type}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 12 }}>
          <Badge label={`priority ${row.priority_no || 1}`} tone="neutral" />

          {unit?.unit_code ? <Badge label={unit.unit_code} tone="blue" /> : null}

          {unit?.hierarchy_code ? (
            <Badge label={`code ${unit.hierarchy_code}`} tone="green" />
          ) : null}

          {employee?.city ? <Badge label={employee.city} tone="yellow" /> : null}
        </View>

        <Text
          style={{
            color: "#3556a8",
            fontSize: 13,
            fontWeight: "900",
            marginTop: 6,
          }}
        >
          Open reporting conversation →
        </Text>
      </Pressable>
    );
  };

  const renderSection = (
    title: string,
    subtitle: string,
    sectionRows: ReportingRow[]
  ) => {
    return (
      <Card title={`${title} (${sectionRows.length})`} subtitle={subtitle}>
        {sectionRows.length === 0 ? (
          <Text style={{ color: "#64748b", fontSize: 15, fontWeight: "700" }}>
            Nothing here yet.
          </Text>
        ) : (
          sectionRows.map((row, index) => renderRow(row, index, sectionRows.length))
        )}
      </Card>
    );
  };
    if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
            Loading my team...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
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
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* HEADER */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            marginBottom: 14,
          }}
        >
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/work");
            }}
            style={{
              width: 42,
              height: 42,
              borderRadius: 21,
              backgroundColor: "#ffffff",
              borderWidth: 1,
              borderColor: "#d7e6fd",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 24, fontWeight: "700" }}>‹</Text>
          </Pressable>

          <View style={{ flex: 1, paddingHorizontal: 10 }}>
            <Text
              style={{
                color: "#3556a8",
                fontSize: 11,
                fontWeight: "900",
                letterSpacing: 1,
                marginBottom: 4,
              }}
            >
              MY TEAM
            </Text>

            <Text
              style={{
                color: "#111827",
                fontSize: 18,
                fontWeight: "900",
                marginBottom: 2,
              }}
            >
              Reporting Team
            </Text>

            <Text
              style={{
                color: "#475569",
                fontSize: 13,
                fontWeight: "700",
              }}
            >
              {viewerMembership?.role || "manager"} • {totalTeam} member
              {totalTeam === 1 ? "" : "s"}
            </Text>
          </View>

          <View style={{ width: 42 }} />
        </View>

        {/* SUMMARY CARDS */}
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 16 }}>
          <View
            style={{
              flex: 1,
              backgroundColor: "#ffffff",
              borderRadius: 16,
              padding: 14,
              borderWidth: 1,
              borderColor: "#d7e6fd",
            }}
          >
            <Text style={{ fontSize: 22, fontWeight: "900", color: "#081534" }}>
              {grouped.direct.length}
            </Text>
            <Text style={{ color: "#64748b", fontWeight: "700" }}>Direct</Text>
          </View>

          <View
            style={{
              flex: 1,
              backgroundColor: "#ffffff",
              borderRadius: 16,
              padding: 14,
              borderWidth: 1,
              borderColor: "#d7e6fd",
            }}
          >
            <Text style={{ fontSize: 22, fontWeight: "900", color: "#1d4ed8" }}>
              {grouped.dotted.length}
            </Text>
            <Text style={{ color: "#64748b", fontWeight: "700" }}>Dotted</Text>
          </View>

          <View
            style={{
              flex: 1,
              backgroundColor: "#ffffff",
              borderRadius: 16,
              padding: 14,
              borderWidth: 1,
              borderColor: "#d7e6fd",
            }}
          >
            <Text style={{ fontSize: 22, fontWeight: "900", color: "#b45309" }}>
              {grouped.project.length}
            </Text>
            <Text style={{ color: "#64748b", fontWeight: "700" }}>Project</Text>
          </View>
        </View>

        {/* SECTIONS */}
        {renderSection("Direct Team", "Main reporting line", grouped.direct)}
        {renderSection("Dotted Team", "Secondary reporting", grouped.dotted)}
        {renderSection("Project Team", "Temporary assignments", grouped.project)}
        {renderSection("Acting Team", "Temporary authority", grouped.acting)}
        {renderSection("Escalation Team", "Escalation chain", grouped.escalation)}

        {/* ERROR */}
        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 20,
              padding: 16,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 14 }}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}