import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type MemberOption = {
  userId: string;
  label: string;
  role: string;
};

type RelationshipType =
  | "direct"
  | "dotted"
  | "project"
  | "acting"
  | "escalation";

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
        backgroundColor: "rgba(255,255,255,0.82)",
        borderRadius: 22,
        padding: 14,
        borderWidth: 1,
        borderColor: "#c9dcff",
        marginBottom: 12,
      }}
    >
      <Text
        style={{
          fontSize: 15,
          fontWeight: "900",
          color: "#081534",
          marginBottom: 10,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}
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

function roleLooksManager(value?: string | null) {
  const safe = String(value || "").toLowerCase();
  return MANAGER_WORDS.some((word) => safe.includes(word));
}

export default function ReportingLineAssignScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [currentUserId, setCurrentUserId] = useState("");
  const [viewerMembership, setViewerMembership] =
    useState<CompanyMemberRow | null>(null);

  const [members, setMembers] = useState<CompanyMemberRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>(
    {}
  );

  const [employeeUserId, setEmployeeUserId] = useState("");
  const [managerUserId, setManagerUserId] = useState("");
  const [relationshipType, setRelationshipType] =
    useState<RelationshipType>("direct");
  const [priorityNo, setPriorityNo] = useState<1 | 2 | 3>(1);

  const [errorText, setErrorText] = useState("");

  const viewerRole = String(viewerMembership?.role || "").toLowerCase();

  const canManageReporting = [
    "ceo",
    "director",
    "admin",
    "owner",
    "hr",
    "manager",
  ].includes(viewerRole);

  const loadData = async () => {
    try {
      setLoading(true);
      setErrorText("");

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        setLoading(false);
        return;
      }

      const uid = authData.user.id;
      setCurrentUserId(uid);

      const { data: membership, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (membershipError || !membership) {
        setErrorText(
          membershipError?.message || "No active company membership found."
        );
        setLoading(false);
        return;
      }

      const safeMembership = membership as CompanyMemberRow;
      setViewerMembership(safeMembership);

      const { data: companyMembers, error: membersError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("company_id", safeMembership.company_id)
        .eq("member_status", "active")
        .order("role", { ascending: true });

      if (membersError) {
        setErrorText(membersError.message);
        setLoading(false);
        return;
      }

      const safeMembers = (companyMembers as CompanyMemberRow[]) ?? [];
      setMembers(safeMembers);

      const profileIds = [
        ...new Set(safeMembers.map((m) => m.user_id).filter(Boolean)),
      ];

      if (profileIds.length > 0) {
        const { data: profiles, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        if (profilesError) {
          setErrorText(profilesError.message);
          setLoading(false);
          return;
        }

        const map: Record<string, ProfileRow> = {};
        for (const row of (profiles as ProfileRow[]) ?? []) {
          map[row.id] = row;
        }

        setProfilesById(map);
      }

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message || "Something went wrong.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const memberOptions = useMemo<MemberOption[]>(() => {
    return members.map((member) => ({
      userId: member.user_id,
      label: profilesById[member.user_id]?.full_name || "Unnamed employee",
      role: member.role || "member",
    }));
  }, [members, profilesById]);

  const deactivateExistingDirectLine = async (
    companyId: string,
    selectedEmployeeUserId: string
  ) => {
    const { error } = await supabase
      .from("work_reporting_lines")
      .update({
        is_active: false,
        ends_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("company_id", companyId)
      .eq("employee_user_id", selectedEmployeeUserId)
      .eq("relationship_type", "direct")
      .eq("is_active", true);

    if (error) throw error;
  };

  const saveReportingLine = async () => {
    if (!viewerMembership) {
      Alert.alert("Missing", "Company membership not found.");
      return;
    }

    if (!canManageReporting) {
      Alert.alert("No permission", "You are not allowed to assign reporting lines.");
      return;
    }

    if (!employeeUserId || !managerUserId) {
      Alert.alert("Missing", "Select employee and manager.");
      return;
    }

    if (employeeUserId === managerUserId) {
      Alert.alert("Invalid", "Employee and manager cannot be the same person.");
      return;
    }

const employeeRole = members.find((m) => m.user_id === employeeUserId)?.role;
const managerRole = members.find((m) => m.user_id === managerUserId)?.role;

const isEmployeeManager = roleLooksManager(employeeRole);
const isManagerManager = roleLooksManager(managerRole);

if (isEmployeeManager && !isManagerManager) {
  Alert.alert("Invalid", "A manager cannot report to a staff member.");
  return;
}

    try {
      setSaving(true);

      if (relationshipType === "direct") {
        await deactivateExistingDirectLine(
          viewerMembership.company_id,
          employeeUserId
        );
      }

      const now = new Date().toISOString();

      const { error } = await supabase.from("work_reporting_lines").insert({
        company_id: viewerMembership.company_id,
        employee_user_id: employeeUserId,
        manager_user_id: managerUserId,
        unit_id: null,
        relationship_type: relationshipType,
        priority_no: priorityNo,
        is_active: true,
        starts_at: now,
        ends_at: null,
        created_by: currentUserId,
        created_at: now,
        updated_at: now,
      });

      if (error) throw error;

      Alert.alert("Saved", "Reporting line saved.", [
        {
          text: "OK",
          onPress: () => router.replace("/company-stack/reporting-line"),
        },
      ]);
    } catch (err: any) {
      Alert.alert("Save failed", err?.message || "Could not save reporting line.");
    } finally {
      setSaving(false);
    }
  };

  const renderChip = (
    label: string,
    selected: boolean,
    onPress: () => void,
    sub?: string
  ) => (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: selected ? "#081534" : "#c9dcff",
        backgroundColor: selected ? "#081534" : "rgba(255,255,255,0.82)",
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color: selected ? "#fff" : "#081534",
          fontWeight: "900",
          fontSize: 12,
        }}
      >
        {label}
      </Text>
      {!!sub && (
        <Text
          style={{
            color: selected ? "#dbeafe" : "#64748b",
            fontWeight: "700",
            fontSize: 10,
            marginTop: 2,
          }}
        >
          {sub}
        </Text>
      )}
    </Pressable>
  );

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
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 14,
          paddingBottom: 34,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginBottom: 14,
          }}
        >
          <Pressable
            onPress={() => router.back()}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: "rgba(255,255,255,0.86)",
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

          <Text
            style={{
              flex: 1,
              fontSize: 24,
              fontWeight: "900",
              color: "#081534",
            }}
          >
            Assign Line
          </Text>
        </View>

        {!canManageReporting ? (
          <Card title="Access">
            <Text style={{ color: "#64748b", fontWeight: "700" }}>
              You do not have permission.
            </Text>
          </Card>
        ) : (
          <>
            <Card title="Employee">
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {memberOptions.map((item) => (
  <React.Fragment key={`employee-${item.userId}`}>
    {renderChip(
      item.label,
      employeeUserId === item.userId,
      () => setEmployeeUserId(item.userId),
      item.role
    )}
  </React.Fragment>
))}
              </View>
            </Card>

            <Card title="Manager">
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {memberOptions.map((item) => (
  <React.Fragment key={`manager-${item.userId}`}>
    {renderChip(
      item.label,
      managerUserId === item.userId,
      () => setManagerUserId(item.userId),
      item.role
    )}
  </React.Fragment>
))}
              </View>
            </Card>

            <Card title="Type">
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {(["direct", "dotted", "project", "acting", "escalation"] as RelationshipType[]).map((type) => (
  <React.Fragment key={`type-${type}`}>
    {renderChip(
      type,
      relationshipType === type,
      () => setRelationshipType(type)
    )}
  </React.Fragment>
))}
              </View>
            </Card>

            <Card title="Priority">
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {[1, 2, 3].map((num) => (
  <React.Fragment key={`priority-${num}`}>
    {renderChip(
      String(num),
      priorityNo === num,
      () => setPriorityNo(num as 1 | 2 | 3)
    )}
  </React.Fragment>
))}
              </View>
            </Card>

            <Pressable
              onPress={saveReportingLine}
              disabled={saving}
              style={{
                backgroundColor: "#081534",
                borderRadius: 18,
                paddingVertical: 15,
                alignItems: "center",
                opacity: saving ? 0.65 : 1,
              }}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>
                  Save
                </Text>
              )}
            </Pressable>
          </>
        )}

        {!!errorText && (
          <View
            style={{
              marginTop: 14,
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 20,
              padding: 14,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900" }}>Error</Text>
            <Text style={{ color: "#7f1d1d", marginTop: 6 }}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}