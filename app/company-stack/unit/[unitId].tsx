import { supabase } from "../../../src/lib/supabase";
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

/* ================= TYPES ================= */

type UnitRow = {
  id: string;
  company_id: string;
  parent_unit_id: string | null;
  unit_name: string;
  unit_code: string | null;
  unit_type: string;
  structure_type: string;
  description: string | null;
  focus_code?: string | null;
  hierarchy_code?: string | null;
  level_no?: number | null;
};

type ParentUnitRow = {
  id: string;
  unit_name: string;
  hierarchy_code?: string | null;
};

type ChildUnitRow = {
  id: string;
  unit_name: string;
  hierarchy_code?: string | null;
  unit_type: string;
  structure_type: string;
  level_no?: number | null;
};

type UnitMemberRow = {
  id: string;
  company_member_id: string;
  user_id: string;
  assignment_role: string;
  assignment_type: string;
  is_primary: boolean;
  member_status: string;
  full_name: string;
  company_role?: string | null;
};

type ActiveMembershipRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
};

/* ================= SMALL UI HELPERS ================= */

function MemberBadge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "green" | "blue" | "yellow" | "dark";
}) {
  const colors =
    tone === "green"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : tone === "blue"
      ? { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" }
      : tone === "yellow"
      ? { bg: "#fffbeb", border: "#fcd34d", text: "#b45309" }
      : tone === "dark"
      ? { bg: "#081534", border: "#081534", text: "#fff" }
      : { bg: "#fff", border: "#d1d5db", text: "#111827" };

  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
        marginRight: 6,
        marginBottom: 6,
      }}
    >
      <Text style={{ color: colors.text, fontWeight: "900", fontSize: 11 }}>
        {label}
      </Text>
    </View>
  );
}

function getInitials(name: string) {
  const parts = name.split(" ");
  return parts.map((p) => p[0]).join("").slice(0, 2).toUpperCase();
}
function assignmentTone(type: string): "neutral" | "green" | "blue" | "yellow" {
  const safe = String(type || "").toLowerCase();
  if (safe === "primary") return "green";
  if (safe === "secondary") return "blue";
  if (safe === "project") return "yellow";
  return "neutral";
}

function SectionLine({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: "#d7e6fd",
        paddingTop: 14,
        marginTop: 14,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 8,
        }}
      >
        <Text style={{ color: "#0f172a", fontSize: 15, fontWeight: "900" }}>
          {title}
        </Text>

        <Text style={{ color: "#64748b", fontSize: 12, fontWeight: "900" }}>
          {count}
        </Text>
      </View>

      {children}
    </View>
  );
}

export default function UnitDetailScreen() {
  const params = useLocalSearchParams<{ unitId?: string | string[] }>();

  const unitId =
    typeof params.unitId === "string"
      ? params.unitId
      : Array.isArray(params.unitId)
      ? params.unitId[0]
      : "";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);
  const [syncingReporting, setSyncingReporting] = useState(false);

  const [showDetails, setShowDetails] = useState(false);
  const [showActions, setShowActions] = useState(false);

  const [unit, setUnit] = useState<UnitRow | null>(null);
  const [parentUnit, setParentUnit] = useState<ParentUnitRow | null>(null);
  const [childUnits, setChildUnits] = useState<ChildUnitRow[]>([]);
  const [unitMembers, setUnitMembers] = useState<UnitMemberRow[]>([]);
  const [viewerMembership, setViewerMembership] =
    useState<ActiveMembershipRow | null>(null);

  const canManageUnitMembers =
    !!viewerMembership?.role &&
    ["ceo", "director", "admin", "owner", "hr", "manager"].includes(
      String(viewerMembership.role).toLowerCase()
    );

  const primaryMembers = useMemo(
    () =>
      unitMembers.filter(
        (member) =>
          String(member.assignment_type || "").toLowerCase() === "primary"
      ),
    [unitMembers]
  );

  const secondaryMembers = useMemo(
    () =>
      unitMembers.filter(
        (member) =>
          String(member.assignment_type || "").toLowerCase() === "secondary"
      ),
    [unitMembers]
  );

  const projectMembers = useMemo(
    () =>
      unitMembers.filter(
        (member) =>
          String(member.assignment_type || "").toLowerCase() === "project"
      ),
    [unitMembers]
  );
    const loadData = async () => {
    try {
      setErrorText("");

      if (!unitId) {
        setErrorText("Missing unit id.");
        setLoading(false);
        return;
      }

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        return;
      }

      /* ===== GET COMPANY MEMBERSHIP ===== */
      const { data: activeMembership } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (!activeMembership) {
        setErrorText("No active company membership found.");
        setLoading(false);
        return;
      }

      setViewerMembership(activeMembership as ActiveMembershipRow);

      /* ===== LOAD UNIT ===== */
      const { data: unitRow } = await supabase
        .from("company_units")
        .select("*")
        .eq("id", unitId)
        .maybeSingle();

      if (!unitRow) {
        setErrorText("Unit not found.");
        setLoading(false);
        return;
      }

      setUnit(unitRow as UnitRow);

      /* ===== LOAD PARENT ===== */
      if (unitRow.parent_unit_id) {
        const { data: parentRow } = await supabase
          .from("company_units")
          .select("id, unit_name, hierarchy_code")
          .eq("id", unitRow.parent_unit_id)
          .maybeSingle();

        setParentUnit(parentRow as ParentUnitRow);
      }

      /* ===== LOAD CHILD UNITS ===== */
      const { data: childRows } = await supabase
        .from("company_units")
        .select("id, unit_name, hierarchy_code, unit_type, structure_type, level_no")
        .eq("parent_unit_id", unitRow.id);

      setChildUnits((childRows as ChildUnitRow[]) || []);

      /* ===== LOAD MEMBERS ===== */
      const { data: assignedRows } = await supabase
        .from("company_unit_members")
        .select(
          "id, company_member_id, user_id, assignment_role, assignment_type, is_primary, member_status"
        )
        .eq("unit_id", unitRow.id)
        .eq("member_status", "active");

      const safeAssigned = (assignedRows as any[]) || [];

      if (safeAssigned.length === 0) {
        setUnitMembers([]);
        setLoading(false);
        return;
      }

      const userIds = safeAssigned.map((x) => x.user_id);

      const { data: profilesRows } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", userIds);

      const profileMap = new Map<string, any>();
      (profilesRows || []).forEach((p: any) => profileMap.set(p.id, p));

      const mappedMembers = safeAssigned.map((row) => {
        const profile = profileMap.get(row.user_id);

        return {
          ...row,
          full_name: profile?.full_name || "User",
        };
      });

      setUnitMembers(mappedMembers);
      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message || "Something went wrong.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [unitId]);
    const removeMemberFromUnit = async (member: UnitMemberRow) => {
    if (!canManageUnitMembers) {
      Alert.alert("Not allowed", "You do not have permission.");
      return;
    }

    Alert.alert("Remove Member", `Remove ${member.full_name}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            setRemovingMemberId(member.id);

            const { error } = await supabase.rpc("remove_company_unit_member", {
              p_unit_member_id: member.id,
            });

            if (error) {
              Alert.alert("Remove failed", error.message);
              setRemovingMemberId(null);
              return;
            }

            setUnitMembers((prev) => prev.filter((x) => x.id !== member.id));
            setRemovingMemberId(null);
          } catch (err: any) {
            setRemovingMemberId(null);
            Alert.alert("Error", err?.message || "Could not remove member.");
          }
        },
      },
    ]);
  };
const syncUnitReporting = async () => {
  try {
    if (!unit?.id) {
      Alert.alert("Missing unit", "Unit not loaded.");
      return;
    }

    const { data, error } = await supabase.rpc(
      "sync_unit_reporting_lines",
      { p_unit_id: unit.id }
    );

    if (error) throw error;

    if (!data?.ok) {
      Alert.alert("Sync failed", data?.message || "Could not sync reporting.");
      return;
    }

    Alert.alert(
      "Synced",
      `${data.created_count || 0} reporting line(s) created.`
    );
  } catch (err: any) {
    Alert.alert("Sync failed", err?.message || "Could not sync reporting.");
  }
};

  const renderMemberList = (members: UnitMemberRow[], emptyText: string) => {
    if (members.length === 0) {
      return <Text style={{ color: "#64748b", fontSize: 14 }}>{emptyText}</Text>;
    }

    return members.map((member, index) => (
      <View
        key={member.id}
        style={{
          paddingVertical: 12,
          borderBottomWidth: index === members.length - 1 ? 0 : 1,
          borderBottomColor: "#d7e6fd",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View
            style={{
              width: 42,
              height: 42,
              borderRadius: 21,
              backgroundColor: "#e8f0ff",
              borderWidth: 1,
              borderColor: "#c9dcff",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 12,
            }}
          >
            <Text style={{ color: "#3556a8", fontWeight: "900", fontSize: 13 }}>
              {getInitials(member.full_name)}
            </Text>
          </View>

          <View style={{ flex: 1 }}>
            <Text style={{ color: "#111827", fontSize: 16, fontWeight: "900" }}>
              {member.full_name}
            </Text>

            <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 5 }}>
              <MemberBadge label={member.assignment_role || "member"} tone="dark" />
              <MemberBadge
                label={member.assignment_type || "member"}
                tone={assignmentTone(member.assignment_type)}
              />
              {member.company_role ? (
                <MemberBadge label={member.company_role} />
              ) : null}
            </View>
          </View>
        </View>

        {canManageUnitMembers ? (
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/transfer-unit-member",
                  params: {
                    unitMemberId: member.id,
                    currentUnitId: unitId,
                  },
                })
              }
              style={{
                paddingHorizontal: 13,
                paddingVertical: 8,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: "#c9dcff",
                backgroundColor: "#fff",
              }}
            >
              <Text style={{ color: "#3556a8", fontWeight: "900", fontSize: 12 }}>
                Move
              </Text>
            </Pressable>

            <Pressable
              onPress={() => removeMemberFromUnit(member)}
              disabled={removingMemberId === member.id}
              style={{
                paddingHorizontal: 13,
                paddingVertical: 8,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: "#fda4af",
                backgroundColor: "#fff1f2",
                opacity: removingMemberId === member.id ? 0.6 : 1,
              }}
            >
              <Text style={{ color: "#be123c", fontWeight: "900", fontSize: 12 }}>
                Remove
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    ));
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f7fbff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#3556a8" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
            Loading unit...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!unit) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f7fbff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <Text style={{ color: "#111827", fontSize: 18, fontWeight: "900" }}>
            Unit not found
          </Text>
          {!!errorText ? (
            <Text style={{ color: "#b91c1c", marginTop: 8, textAlign: "center" }}>
              {errorText}
            </Text>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f7fbff" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData().finally(() => setRefreshing(false));
            }}
          />
        }
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: 30,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/units");
            }}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: "rgba(255,255,255,0.92)",
              borderWidth: 1,
              borderColor: "#c9dcff",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 10,
            }}
          >
            <Text style={{ fontSize: 25, fontWeight: "800", color: "#111827" }}>‹</Text>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={{ color: "#3556a8", fontSize: 11, fontWeight: "900" }}>
              UNIT DETAILS
            </Text>
            <Text style={{ color: "#0f172a", fontSize: 20, fontWeight: "900" }}>
              {unit.unit_name}
            </Text>
          </View>

          <Pressable
            onPress={() => setShowDetails((prev) => !prev)}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: "rgba(255,255,255,0.92)",
              borderWidth: 1,
              borderColor: "#c9dcff",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 8,
            }}
          >
            <Text style={{ color: "#3556a8", fontWeight: "900" }}>
              {showDetails ? "▴" : "▾"}
            </Text>
          </Pressable>

         {canManageUnitMembers ? (
  <Pressable
    onPress={() => setShowActions((prev) => !prev)}
    style={{
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: "rgba(255,255,255,0.92)",
      borderWidth: 1,
      borderColor: "#c9dcff",
      alignItems: "center",
      justifyContent: "center",
    }}
  >
    <Text style={{ color: "#3556a8", fontWeight: "900" }}>•••</Text>
  </Pressable>
) : (
  <View style={{ width: 36 }} />
)}
        </View>

        {canManageUnitMembers && showActions ? (
          <View
            style={{
              backgroundColor: "rgba(255,255,255,0.72)",
              borderWidth: 1,
              borderColor: "#d7e6fd",
              borderRadius: 18,
              padding: 14,
              marginBottom: 12,
            }}
          >
            <Text style={{ color: "#111827", fontWeight: "800", marginBottom: 5 }}>
              Hierarchy: {unit.hierarchy_code || "None"}
            </Text>
            <Text style={{ color: "#475569", fontWeight: "700", marginBottom: 5 }}>
              Level: {unit.level_no || 1}
            </Text>
            <Text style={{ color: "#475569", fontWeight: "700", marginBottom: 5 }}>
              Structure: {unit.structure_type}
            </Text>
            <Text style={{ color: "#475569", fontWeight: "700" }}>
              Description: {unit.description || "None"}
            </Text>
          </View>
        ) : null}

        {showActions ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 8,
              backgroundColor: "rgba(255,255,255,0.72)",
              borderWidth: 1,
              borderColor: "#d7e6fd",
              borderRadius: 18,
              padding: 12,
              marginBottom: 12,
            }}
          >
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/create-unit",
                  params: {
                    parentUnitId: unit.id,
                    parentUnitName: unit.unit_name,
                    parentHierarchyCode: unit.hierarchy_code || "",
                    parentLevelNo: String(unit.level_no || 1),
                    parentFocusCode: unit.focus_code || "A",
                    parentStructureType: unit.structure_type || "functional",
                  },
                })
              }
              style={actionBtn}
            >
              <Text style={actionText}>+ Child</Text>
            </Pressable>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/assign-unit-members",
                  params: { unitId: unit.id },
                })
              }
              style={actionBtn}
            >
              <Text style={actionText}>+ Member</Text>
            </Pressable>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/create-shift",
                  params: { unitId: unit.id, unitName: unit.unit_name },
                })
              }
              style={actionBtn}
            >
              <Text style={actionText}>+ Shift</Text>
            </Pressable>

<Pressable
  onPress={syncUnitReporting}
  disabled={syncingReporting}
  style={[actionBtnLight, syncingReporting && { opacity: 0.6 }]}
>
  <Text style={actionTextLight}>
    {syncingReporting ? "Syncing..." : "Sync Reporting"}
  </Text>
</Pressable>

<Pressable
  onPress={() =>
    router.push({
      pathname: "/company-stack/unit-attendance",
      params: { unitId: unit.id, unitName: unit.unit_name },
    })
  }
  style={actionBtnLight}
>
  <Text style={actionTextLight}>Attendance</Text>
</Pressable>

<Pressable
  onPress={() =>
    router.push({
      pathname: "/company-stack/unit-benefits",
      params: { unitId: unit.id, unitName: unit.unit_name },
    })
  }
  style={actionBtnLight}
>
  <Text style={actionTextLight}>Benefits</Text>
</Pressable>

<Pressable
  onPress={() =>
    router.push({
      pathname: "/company-stack/unit-payroll",
      params: { unitId: unit.id, unitName: unit.unit_name },
    })
  }
  style={actionBtnLight}
>
  <Text style={actionTextLight}>Payroll</Text>
</Pressable>

<Pressable
  onPress={() =>
    router.push({
      pathname: "/company-stack/unit-reporting",
      params: { unitId: unit.id, unitName: unit.unit_name },
    })
  }
  style={actionBtnLight}
>
  <Text style={actionTextLight}>Reporting</Text>
</Pressable>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/unit-tasks",
                  params: { unitId: unit.id },
                })
              }
              style={actionBtnLight}
            >
              <Text style={actionTextLight}>Tasks</Text>
            </Pressable>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/shifts",
                  params: { unitId: unit.id },
                })
              }
              style={actionBtnLight}
            >
              <Text style={actionTextLight}>Shifts</Text>
            </Pressable>
          </View>
        ) : null}

        <SectionLine title="Parent Unit" count={parentUnit ? 1 : 0}>
          <Text style={{ color: "#64748b", fontSize: 14, fontWeight: "700" }}>
            {parentUnit
              ? `${parentUnit.unit_name} • ${parentUnit.hierarchy_code || "No code"}`
              : "Root unit"}
          </Text>
        </SectionLine>

        <SectionLine title="Primary Members" count={primaryMembers.length}>
          {renderMemberList(primaryMembers, "No primary members yet.")}
        </SectionLine>

        <SectionLine title="Secondary Members" count={secondaryMembers.length}>
          {renderMemberList(secondaryMembers, "No secondary members yet.")}
        </SectionLine>

        <SectionLine title="Project Members" count={projectMembers.length}>
          {renderMemberList(projectMembers, "No project members yet.")}
        </SectionLine>

        <SectionLine title="Child Units" count={childUnits.length}>
          {childUnits.length === 0 ? (
            <Text style={{ color: "#64748b", fontSize: 14 }}>No child units yet.</Text>
          ) : (
            childUnits.map((child, index) => (
              <Pressable
                key={child.id}
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/unit/[unitId]",
                    params: { unitId: child.id },
                  })
                }
                style={{
                  paddingVertical: 12,
                  borderBottomWidth: index === childUnits.length - 1 ? 0 : 1,
                  borderBottomColor: "#d7e6fd",
                }}
              >
                <Text style={{ color: "#111827", fontSize: 16, fontWeight: "900" }}>
                  {child.unit_name}
                </Text>
                <Text style={{ color: "#64748b", fontSize: 13, marginTop: 3 }}>
                  {child.hierarchy_code || "No code"} • {child.unit_type}
                </Text>
              </Pressable>
            ))
          )}
        </SectionLine>

        {!!errorText ? (
          <Text style={{ color: "#b91c1c", marginTop: 14, fontWeight: "800" }}>
            {errorText}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const actionBtn = {
  backgroundColor: "#081534",
  paddingHorizontal: 14,
  paddingVertical: 9,
  borderRadius: 999,
};

const actionText = {
  color: "#ffffff",
  fontWeight: "900" as const,
  fontSize: 12,
};

const actionBtnLight = {
  backgroundColor: "#ffffff",
  paddingHorizontal: 14,
  paddingVertical: 9,
  borderRadius: 999,
  borderWidth: 1,
  borderColor: "#c9dcff",
};

const actionTextLight = {
  color: "#3556a8",
  fontWeight: "900" as const,
  fontSize: 12,
};