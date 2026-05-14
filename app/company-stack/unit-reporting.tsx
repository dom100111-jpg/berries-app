import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { canAccessCompanyModule, canAccessUnit } from "../../src/lib/permissions";

type UnitRow = {
  id: string;
  company_id: string;
  parent_unit_id?: string | null;
  unit_name?: string | null;
  hierarchy_code?: string | null;
  structure_type?: string | null;
};

type UnitMemberRow = {
  id: string;
  unit_id: string;
  company_member_id?: string | null;
  user_id: string;
  assignment_role?: string | null;
  assignment_type?: string | null;
  member_status?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type ReportingRow = {
  id: string;
  employee_user_id: string;
  manager_user_id: string;
  relationship_type: string;
  priority_no?: number | null;
  is_active?: boolean | null;
};

const MANAGER_WORDS = [
  "manager",
  "lead",
  "leader",
  "head",
  "supervisor",
  "ceo",
  "director",
  "admin",
  "owner",
  "hr",
];

function nameFor(id: string, profiles: Record<string, ProfileRow>) {
  return profiles[id]?.full_name || "User";
}

function roleLooksManager(value?: string | null) {
  const safe = String(value || "").toLowerCase();
  return MANAGER_WORDS.some((word) => safe.includes(word));
}

function Pill({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 999,
        backgroundColor: active ? "#081534" : "#ffffff",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#c9dcff",
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color: active ? "#fff" : "#081534",
          fontWeight: "900",
          fontSize: 12,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function UnitReportingScreen() {
  const params = useLocalSearchParams<{
    unitId?: string | string[];
    unitName?: string | string[];
  }>();

  const unitId = Array.isArray(params.unitId) ? params.unitId[0] : params.unitId;
  const fallbackUnitName = Array.isArray(params.unitName)
    ? params.unitName[0]
    : params.unitName;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [uid, setUid] = useState("");
  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [canManageReporting, setCanManageReporting] = useState(false);

  const [unit, setUnit] = useState<UnitRow | null>(null);
  const [members, setMembers] = useState<UnitMemberRow[]>([]);
  const [companyMembers, setCompanyMembers] = useState<Record<string, CompanyMemberRow>>({});
  const [profiles, setProfiles] = useState<Record<string, ProfileRow>>({});
  const [reportingRows, setReportingRows] = useState<ReportingRow[]>([]);

  const managerMembers = useMemo(() => {
    return members.filter((m) => {
      const companyRole = companyMembers[m.user_id]?.role;
      return roleLooksManager(m.assignment_role) || roleLooksManager(companyRole);
    });
  }, [members, companyMembers]);

  const workerMembers = useMemo(() => {
    return members.filter((m) => !managerMembers.some((x) => x.user_id === m.user_id));
  }, [members, managerMembers]);

  const mainManager = managerMembers[0] || null;

  const loadData = async () => {
    try {
      setErrorText("");

      if (!unitId) {
        setErrorText("Missing unit.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: auth } = await supabase.auth.getUser();
      const userId = auth.user?.id;

      if (!userId) {
        router.replace("/auth/login");
        return;
      }

      setUid(userId);

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role")
        .eq("user_id", userId)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!memberRow?.company_id) throw new Error("No active company membership found.");

      const safeMembership = memberRow as CompanyMemberRow;
      setMembership(safeMembership);

      const { data: unitRow, error: unitError } = await supabase
        .from("company_units")
        .select("id, company_id, parent_unit_id, unit_name, hierarchy_code, structure_type")
        .eq("id", unitId)
        .eq("company_id", safeMembership.company_id)
        .maybeSingle();

      if (unitError) throw unitError;
      if (!unitRow) throw new Error("Unit not found.");

      const safeUnit = unitRow as UnitRow;
      setUnit(safeUnit);

      const allowedModule = await canAccessCompanyModule(
        "reporting",
        "view",
        safeMembership.company_id
      );

      const allowedUnit = await canAccessUnit(
        String(unitId),
        "reporting",
        safeMembership.company_id
      );

      const role = String(safeMembership.role || "").toLowerCase();
      const roleCanManage =
        role === "ceo" ||
        role === "director" ||
        role === "admin" ||
        role === "owner" ||
        role === "hr" ||
        role === "manager";

      const managerAccess = Boolean(allowedModule && allowedUnit && roleCanManage);
      setCanManageReporting(managerAccess);

      const { data: memberRows, error: unitMembersError } = await supabase
        .from("company_unit_members")
        .select("id, unit_id, company_member_id, user_id, assignment_role, assignment_type, member_status")
        .eq("unit_id", unitId)
        .eq("member_status", "active");

      if (unitMembersError) throw unitMembersError;

      const safeMembers = (memberRows || []) as UnitMemberRow[];
      setMembers(safeMembers);

      const unitUserIds = safeMembers.map((m) => m.user_id).filter(Boolean);

      if (unitUserIds.length > 0) {
        const { data: companyMemberRows } = await supabase
          .from("company_members")
          .select("id, company_id, user_id, role")
          .eq("company_id", safeMembership.company_id)
          .in("user_id", unitUserIds);

        const companyMap: Record<string, CompanyMemberRow> = {};
        (companyMemberRows || []).forEach((m: any) => {
          companyMap[m.user_id] = m;
        });
        setCompanyMembers(companyMap);
      } else {
        setCompanyMembers({});
      }

      let linesQuery = supabase
        .from("work_reporting_lines")
        .select("id, employee_user_id, manager_user_id, relationship_type, priority_no, is_active")
        .eq("company_id", safeUnit.company_id)
        .eq("unit_id", unitId)
        .eq("is_active", true)
        .order("priority_no", { ascending: true });

      if (!managerAccess) {
        linesQuery = linesQuery.or(
          `employee_user_id.eq.${userId},manager_user_id.eq.${userId}`
        );
      }

      const { data: lines, error: linesError } = await linesQuery;

      if (linesError) throw linesError;

      const safeLines = (lines || []) as ReportingRow[];
      setReportingRows(safeLines);

      const profileIds = [
        ...new Set(
          [
            ...unitUserIds,
            ...safeLines.flatMap((line) => [
              line.employee_user_id,
              line.manager_user_id,
            ]),
          ].filter(Boolean)
        ),
      ];

      if (profileIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        const profileMap: Record<string, ProfileRow> = {};
        (profileRows || []).forEach((p: any) => {
          profileMap[p.id] = p;
        });
        setProfiles(profileMap);
      } else {
        setProfiles({});
      }
    } catch (err: any) {
      setErrorText(err?.message || "Could not load reporting.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [unitId]);

  const syncReporting = async () => {
    try {
      if (!canManageReporting) {
        Alert.alert("No permission", "You are not allowed to sync this unit reporting.");
        return;
      }

      if (!unit?.company_id || !unitId) return;

      if (!mainManager) {
        Alert.alert("No manager", "Add a manager/lead/head member to this unit first.");
        return;
      }

      const workers = workerMembers.filter((m) => m.user_id !== mainManager.user_id);

      if (workers.length === 0) {
        Alert.alert("No workers", "No worker members to connect yet.");
        return;
      }

      setSyncing(true);

      const now = new Date().toISOString();
      const workerIds = workers.map((w) => w.user_id);

      await supabase
        .from("work_reporting_lines")
        .update({
          is_active: false,
          ends_at: now,
          updated_at: now,
        })
        .eq("company_id", unit.company_id)
        .eq("unit_id", unitId)
        .eq("relationship_type", "direct")
        .eq("is_active", true)
        .in("employee_user_id", workerIds);

      const inserts = workers.map((worker) => ({
        company_id: unit.company_id,
        unit_id: unitId,
        employee_user_id: worker.user_id,
        manager_user_id: mainManager.user_id,
        relationship_type: "direct",
        priority_no: 1,
        is_active: true,
        starts_at: now,
        ends_at: null,
        created_by: uid,
        created_at: now,
        updated_at: now,
      }));

      const { error } = await supabase.from("work_reporting_lines").insert(inserts);

      if (error) throw error;

      Alert.alert("Synced", "Reporting lines updated.");
      await loadData();
    } catch (err: any) {
      Alert.alert("Sync failed", err?.message || "Could not sync reporting.");
    } finally {
      setSyncing(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
            Loading...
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
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
          <Pressable
            onPress={() => router.back()}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: "#fff",
              borderWidth: 1,
              borderColor: "#c9dcff",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 10,
            }}
          >
            <Text style={{ fontSize: 24, fontWeight: "900", color: "#081534" }}>
              ‹
            </Text>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={{ color: "#3556a8", fontSize: 11, fontWeight: "900" }}>
              UNIT REPORTING
            </Text>
            <Text style={{ color: "#081534", fontSize: 24, fontWeight: "900" }}>
              {unit?.unit_name || fallbackUnitName || "Unit"}
            </Text>
          </View>
        </View>

        <View
          style={{
            backgroundColor: "rgba(255,255,255,0.82)",
            borderRadius: 24,
            padding: 16,
            borderWidth: 1,
            borderColor: "#c9dcff",
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "#081534", fontSize: 15, fontWeight: "900" }}>
            {canManageReporting ? "Auto manager" : "My reporting line"}
          </Text>

          <Text style={{ color: "#111827", fontSize: 20, fontWeight: "900", marginTop: 6 }}>
            {canManageReporting
              ? mainManager
                ? nameFor(mainManager.user_id, profiles)
                : "No manager yet"
              : nameFor(uid, profiles)}
          </Text>

          <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 4 }}>
            {canManageReporting
              ? mainManager
                ? mainManager.assignment_role ||
                  companyMembers[mainManager.user_id]?.role ||
                  "manager"
                : "Add a unit member with manager, lead, head, supervisor, HR, director, or CEO role."
              : "Only reporting lines connected to you are shown here."}
          </Text>
        </View>

        {canManageReporting ? (
          <View
            style={{
              backgroundColor: "rgba(255,255,255,0.82)",
              borderRadius: 24,
              padding: 16,
              borderWidth: 1,
              borderColor: "#c9dcff",
              marginBottom: 14,
            }}
          >
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              <Pill label={`Managers ${managerMembers.length}`} active />
              <Pill label={`Workers ${workerMembers.length}`} />
              <Pill label={`Lines ${reportingRows.length}`} />
            </View>

            <Pressable
              onPress={syncReporting}
              disabled={syncing || !mainManager}
              style={{
                marginTop: 8,
                backgroundColor: !mainManager ? "#94a3b8" : "#081534",
                borderRadius: 18,
                paddingVertical: 14,
                alignItems: "center",
                opacity: syncing ? 0.7 : 1,
              }}
            >
              {syncing ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontWeight: "900" }}>
                  Sync Reporting
                </Text>
              )}
            </Pressable>
          </View>
        ) : null}

        <View
          style={{
            backgroundColor: "rgba(255,255,255,0.82)",
            borderRadius: 24,
            padding: 16,
            borderWidth: 1,
            borderColor: "#c9dcff",
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "#081534", fontSize: 16, fontWeight: "900", marginBottom: 10 }}>
            {canManageReporting ? "Active lines" : "Visible lines"}
          </Text>

          {reportingRows.length === 0 ? (
            <Text style={{ color: "#64748b", fontWeight: "700" }}>
              No reporting lines found.
            </Text>
          ) : (
            reportingRows.map((line, index) => (
              <View
                key={line.id}
                style={{
                  paddingVertical: 12,
                  borderBottomWidth: index === reportingRows.length - 1 ? 0 : 1,
                  borderBottomColor: "#d7e6fd",
                }}
              >
                <Text style={{ color: "#111827", fontWeight: "900", fontSize: 16 }}>
                  {nameFor(line.employee_user_id, profiles)}
                </Text>

                <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 3 }}>
                  reports to {nameFor(line.manager_user_id, profiles)}
                </Text>

                <Text style={{ color: "#3556a8", fontWeight: "900", marginTop: 5 }}>
                  {line.relationship_type}
                </Text>
              </View>
            ))
          )}
        </View>

        {!!errorText ? (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 22,
              padding: 16,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900" }}>Error</Text>
            <Text style={{ color: "#7f1d1d", marginTop: 6 }}>{errorText}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}