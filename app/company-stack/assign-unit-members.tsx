import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableWithoutFeedback,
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

type UnitRow = {
  id: string;
  company_id: string;
  parent_unit_id: string | null;
  unit_name: string;
  unit_code: string | null;
  unit_type: string;
  structure_type: string;
  hierarchy_code?: string | null;
  level_no?: number | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
  city?: string | null;
};

type EmployeeRow = {
  company_member_id: string;
  company_id: string;
  user_id: string;
  company_role: string;
  member_status?: string | null;
  full_name: string;
  city?: string | null;
  already_assigned: boolean;
};

type ExistingAssignmentRow = {
  id: string;
  company_member_id: string;
  user_id: string;
  assignment_role: string;
  assignment_type: string;
  is_primary: boolean;
  member_status: string;
  unit_id?: string;
};

function Chip({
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
      style={{
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 999,
        backgroundColor: active ? "#081534" : "#fff",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#d1d5db",
        marginRight: 10,
        marginBottom: 10,
      }}
    >
      <Text
        style={{
          color: active ? "#fff" : "#111827",
          fontWeight: "800",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function RoleChip({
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
      style={{
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 999,
        backgroundColor: active ? "#081534" : "#fff",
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
          textTransform: "capitalize",
          fontSize: 13,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function AssignUnitMembersScreen() {
  const params = useLocalSearchParams<{ unitId?: string | string[] }>();
  const unitId =
    typeof params.unitId === "string"
      ? params.unitId
      : Array.isArray(params.unitId)
      ? params.unitId[0]
      : "";

  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");
  const [assignmentTypes, setAssignmentTypes] = useState<Record<string, string>>({});

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [unit, setUnit] = useState<UnitRow | null>(null);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [existingAssignments, setExistingAssignments] = useState<
    ExistingAssignmentRow[]
  >([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "unassigned" | "assigned">("all");
  const [selectedRoles, setSelectedRoles] = useState<Record<string, string>>({});
  const [primarySelections, setPrimarySelections] = useState<Record<string, boolean>>(
    {}
  );

  const canManage =
    !!membership?.role &&
    ["ceo", "director", "admin", "owner", "hr", "manager"].includes(
      String(membership.role).toLowerCase()
    );

  const loadData = async () => {
    try {
      setLoading(true);
      setErrorText("");

      if (!unitId) {
        setErrorText("No unit id was passed to this screen.");
        setLoading(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        setLoading(false);
        return;
      }

      const uid = authData.user.id;

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError || !memberRow) {
        setErrorText(memberError?.message || "No active company membership found.");
        setLoading(false);
        return;
      }

      const safeMembership = memberRow as CompanyMemberRow;
      setMembership(safeMembership);

      const { data: unitRow, error: unitError } = await supabase
        .from("company_units")
        .select(
          "id, company_id, parent_unit_id, unit_name, unit_code, unit_type, structure_type, hierarchy_code, level_no"
        )
        .eq("id", unitId)
        .eq("company_id", safeMembership.company_id)
        .limit(1)
        .maybeSingle();

      if (unitError || !unitRow) {
        setErrorText(unitError?.message || "Unit not found.");
        setLoading(false);
        return;
      }

      const safeUnit = unitRow as UnitRow;
      setUnit(safeUnit);

     const { data: assignmentRows, error: assignmentError } = await supabase
  .from("company_unit_members")
  .select("id, company_member_id, user_id, unit_id, assignment_role, assignment_type, is_primary, member_status")
  .eq("company_id", memberRow.company_id)
  .eq("member_status", "active");

      if (assignmentError) {
        setErrorText(assignmentError.message);
        setLoading(false);
        return;
      }

      const safeAssignments = (assignmentRows as ExistingAssignmentRow[]) ?? [];
      setExistingAssignments(safeAssignments);

      const { data: companyMembers, error: companyMembersError } = await supabase
  .from("company_members")
  .select("id, company_id, user_id, role, member_status")
  .eq("company_id", memberRow.company_id)
  .eq("member_status", "active")
  .order("created_at", { ascending: true });

      if (companyMembersError) {
        setErrorText(companyMembersError.message);
        setLoading(false);
        return;
      }

      const memberRows = (companyMembers as CompanyMemberRow[]) ?? [];
      const userIds = memberRows.map((m) => m.user_id).filter(Boolean);

      const profilesMap = new Map<string, ProfileRow>();

      if (userIds.length > 0) {
        const { data: profilesRows, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name, city")
          .in("id", userIds);

        if (profilesError) {
          setErrorText(profilesError.message);
          setLoading(false);
          return;
        }

        ((profilesRows as ProfileRow[]) ?? []).forEach((profile) => {
          profilesMap.set(profile.id, profile);
        });
      }

      const assignedToThisUnitIds = new Set(
  safeAssignments
    .filter((item) => item.unit_id === unitId)
    .map((item) => item.company_member_id)
);

      const mappedEmployees: EmployeeRow[] = memberRows.map((row) => {
        const profile = profilesMap.get(row.user_id);

        return {
          company_member_id: row.id,
          company_id: row.company_id,
          user_id: row.user_id,
          company_role: row.role || "member",
          member_status: row.member_status,
          full_name: profile?.full_name?.trim() || "User",
          city: profile?.city || null,
         already_assigned: assignedToThisUnitIds.has(row.id),
        };
      });

      const initialRoles: Record<string, string> = {};
      const initialPrimary: Record<string, boolean> = {};

      mappedEmployees.forEach((employee) => {
        const existing = safeAssignments.find(
          (x) => x.company_member_id === employee.company_member_id
        );
        initialRoles[employee.company_member_id] =
          existing?.assignment_role || "member";
        initialPrimary[employee.company_member_id] = existing?.is_primary || false;
      });

      setSelectedRoles(initialRoles);
      setPrimarySelections(initialPrimary);
      setEmployees(mappedEmployees);
      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message || "Something went wrong.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [unitId]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();

    return employees.filter((employee) => {
      const matchesSearch =
        !q ||
        employee.full_name.toLowerCase().includes(q) ||
        employee.company_role.toLowerCase().includes(q) ||
        employee.user_id.toLowerCase().includes(q) ||
        (employee.city || "").toLowerCase().includes(q);

      const matchesFilter =
        filter === "all"
          ? true
          : filter === "assigned"
          ? employee.already_assigned
          : !employee.already_assigned;

      return matchesSearch && matchesFilter;
    });
  }, [employees, search, filter]);

  const assignMember = async (employee: EmployeeRow) => {
    if (!membership?.company_id || !unit || !canManage) {
      Alert.alert("Not allowed", "You do not have permission to assign unit members.");
      return;
    }

    if (employee.already_assigned) {
      Alert.alert("Already assigned", "This employee is already inside this unit.");
      return;
    }

    const assignmentRole = selectedRoles[employee.company_member_id] || "member";
    const isPrimary = primarySelections[employee.company_member_id] || false;

    try {
      setSavingUserId(employee.user_id);

    const assignmentType =
  assignmentTypes[employee.company_member_id] ||
  (isPrimary ? "primary" : "secondary");

const { error } = await supabase.rpc("assign_company_unit_member", {
  p_company_id: membership.company_id,
  p_unit_id: unit.id,
  p_company_member_id: employee.company_member_id,
  p_user_id: employee.user_id,
  p_assignment_role: assignmentRole,
  p_assignment_type: assignmentType,
});

      if (error) {
        setSavingUserId(null);
        Alert.alert("Assign failed", error.message);
        return;
      }

      setSavingUserId(null);
Alert.alert("Success", `${employee.full_name} was assigned to this unit.`);
await loadData();
    } catch (err: any) {
      setSavingUserId(null);
      Alert.alert("Error", err?.message || "Could not assign employee.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading unit members...
          </Text>
          {!!errorText && (
            <Text style={{ marginTop: 10, color: "#b91c1c", paddingHorizontal: 24, textAlign: "center" }}>
              {errorText}
            </Text>
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (!unit) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <Text style={{ fontSize: 18, fontWeight: "800", color: "#111827", marginBottom: 8 }}>
            Unit not found
          </Text>
          {!!errorText && (
            <Text style={{ color: "#7f1d1d", textAlign: "center", marginBottom: 12 }}>
              {errorText}
            </Text>
          )}
          <Pressable
            onPress={() => router.back()}
            style={{
              backgroundColor: "#081534",
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderRadius: 14,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900" }}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 20 : 0}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 12,
              paddingBottom: 140,
            }}
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              onPress={() => {
                if (router.canGoBack()) router.back();
                else {
                  router.replace({
                    pathname: "/company-stack/unit/[unitId]",
                    params: { unitId: String(unit.id) },
                  });
                }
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
              Assign Unit Members
            </Text>

            <Text
              style={{
                fontSize: 15,
                lineHeight: 22,
                color: "#6b7280",
                marginBottom: 18,
              }}
            >
              Place company employees into this unit and decide their unit role.
            </Text>

            <View
              style={{
                backgroundColor: "#081534",
                borderRadius: 24,
                padding: 20,
                marginBottom: 16,
              }}
            >
              <Text
                style={{
                  color: "#cbd5e1",
                  fontWeight: "900",
                  fontSize: 13,
                  marginBottom: 8,
                  letterSpacing: 0.5,
                }}
              >
                TARGET UNIT
              </Text>

              <Text
                style={{
                  color: "#fff",
                  fontSize: 30,
                  fontWeight: "900",
                  marginBottom: 10,
                }}
              >
                {unit.unit_name}
              </Text>

              <Text style={{ color: "#e2e8f0", fontSize: 16, lineHeight: 24 }}>
                Hierarchy: {unit.hierarchy_code || "None"}
              </Text>
              <Text style={{ color: "#e2e8f0", fontSize: 16, lineHeight: 24 }}>
                Type: {unit.unit_type} • Structure: {unit.structure_type}
              </Text>
            </View>

            <View
              style={{
                flexDirection: "row",
                marginBottom: 16,
              }}
            >
              <View
                style={{
                  flex: 1,
                  backgroundColor: "#fff",
                  borderRadius: 22,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  marginRight: 6,
                }}
              >
                <Text style={{ fontSize: 28, fontWeight: "900", color: "#081534" }}>
                  {employees.length}
                </Text>
                <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
                  Company Employees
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
                  marginLeft: 6,
                }}
              >
                <Text style={{ fontSize: 28, fontWeight: "900", color: "#081534" }}>
                  {existingAssignments.filter(a => a.unit_id === unitId).length}
                </Text>
                <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
                  Already In Unit
                </Text>
              </View>
            </View>

            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: 24,
                padding: 20,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                marginBottom: 16,
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "800",
                  color: "#111827",
                  marginBottom: 8,
                }}
              >
                Search Employee
              </Text>

              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search by name, role, city, or user id"
                placeholderTextColor="#9ca3af"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  marginBottom: 14,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                }}
              />

              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                <Chip label="All" active={filter === "all"} onPress={() => setFilter("all")} />
                <Chip
                  label="Unassigned"
                  active={filter === "unassigned"}
                  onPress={() => setFilter("unassigned")}
                />
                <Chip
                  label="Assigned"
                  active={filter === "assigned"}
                  onPress={() => setFilter("assigned")}
                />
              </View>
            </View>

            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: 24,
                padding: 20,
                borderWidth: 1,
                borderColor: "#e5e7eb",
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
                Employees ({filteredEmployees.length})
              </Text>

              {filteredEmployees.length === 0 ? (
                <Text style={{ fontSize: 16, color: "#6b7280" }}>
                  No employees found.
                </Text>
              ) : (
                filteredEmployees.map((employee, index) => {
                  const selectedRole =
                    selectedRoles[employee.company_member_id] || "member";
                  const selectedPrimary =
                    primarySelections[employee.company_member_id] || false;

                  return (
                    <View
                      key={employee.company_member_id}
                      style={{
                        paddingVertical: 16,
                        borderBottomWidth:
                          index === filteredEmployees.length - 1 ? 0 : 1,
                        borderBottomColor: "#eef2f7",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 18,
                          fontWeight: "900",
                          color: "#111827",
                          marginBottom: 6,
                        }}
                      >
                        {employee.full_name}
                      </Text>

                      <Text style={{ fontSize: 14, color: "#6b7280", marginBottom: 4 }}>
                        Company Role: {employee.company_role}
                      </Text>

                      <Text style={{ fontSize: 14, color: "#6b7280", marginBottom: 4 }}>
                        City: {employee.city || "None"}
                      </Text>

                      <Text style={{ fontSize: 12, color: "#94a3b8", marginBottom: 12 }}>
                        User ID: {employee.user_id}
                      </Text>

                      {employee.already_assigned ? (
                        <View
                          style={{
                            alignSelf: "flex-start",
                            paddingHorizontal: 12,
                            paddingVertical: 8,
                            borderRadius: 999,
                            backgroundColor: "#ecfdf5",
                            borderWidth: 1,
                            borderColor: "#86efac",
                            marginBottom: 6,
                          }}
                        >
                          <Text style={{ color: "#166534", fontWeight: "900" }}>
                            Already Assigned
                          </Text>
                        </View>
                      ) : (
                        <>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: "800",
                              color: "#111827",
                              marginBottom: 8,
                            }}
                          >
                            Assign As
                          </Text>

                          <Text
  style={{
    fontSize: 14,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 8,
  }}
>
  Assignment Type
</Text>

<View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 10 }}>
  {["primary", "secondary", "project"].map((type) => {
    const selected =
      assignmentTypes[employee.company_member_id] === type;

    return (
      <RoleChip
        key={type}
        label={type}
        active={selected}
        onPress={() =>
          setAssignmentTypes((prev) => ({
            ...prev,
            [employee.company_member_id]: type,
          }))
        }
      />
    );
  })}
</View>

                          <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 10 }}>
                            {["leader", "assistant_leader", "member"].map((role) => (
                              <RoleChip
                                key={role}
                                label={role}
                                active={selectedRole === role}
                                onPress={() =>
                                  setSelectedRoles((prev) => ({
                                    ...prev,
                                    [employee.company_member_id]: role,
                                  }))
                                }
                              />
                            ))}
                          </View>

                          <Pressable
                            onPress={() =>
                              setPrimarySelections((prev) => ({
                                ...prev,
                                [employee.company_member_id]: !selectedPrimary,
                              }))
                            }
                            style={{
                              alignSelf: "flex-start",
                              marginBottom: 14,
                              paddingHorizontal: 12,
                              paddingVertical: 8,
                              borderRadius: 999,
                              backgroundColor: selectedPrimary ? "#081534" : "#fff",
                              borderWidth: 1,
                              borderColor: selectedPrimary ? "#081534" : "#d1d5db",
                            }}
                          >
                            <Text
                              style={{
                                color: selectedPrimary ? "#fff" : "#111827",
                                fontWeight: "800",
                              }}
                            >
                              {selectedPrimary ? "Primary Unit: Yes" : "Set As Primary Unit"}
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => assignMember(employee)}
                            disabled={savingUserId === employee.user_id || !canManage}
                            style={{
                              backgroundColor: "#081534",
                              paddingVertical: 14,
                              borderRadius: 16,
                              alignItems: "center",
                              opacity:
                                savingUserId === employee.user_id || !canManage ? 0.7 : 1,
                            }}
                          >
                            {savingUserId === employee.user_id ? (
                              <ActivityIndicator color="#fff" />
                            ) : (
                              <Text style={{ color: "#fff", fontSize: 15, fontWeight: "900" }}>
                                Assign To Unit
                              </Text>
                            )}
                          </Pressable>
                        </>
                      )}
                    </View>
                  );
                })
              )}
            </View>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}