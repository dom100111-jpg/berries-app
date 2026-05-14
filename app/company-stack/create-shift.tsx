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
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type ActiveMembershipRow = {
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
  description: string | null;
  hierarchy_code?: string | null;
  level_no?: number | null;
  is_active?: boolean | null;
};

type UnitMemberBaseRow = {
  id: string;
  unit_id: string;
  company_member_id: string;
  user_id: string;
  assignment_role: string;
  assignment_type: string;
  is_primary: boolean;
  member_status: string;
};

type CompanyMemberLite = {
  id: string;
  user_id: string;
  role: string;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
  city?: string | null;
};

type UnitMemberOption = {
  unit_member_id: string;
  company_member_id: string;
  user_id: string;
  full_name: string;
  city?: string | null;
  company_role?: string | null;
  assignment_role: string;
  assignment_type: string;
  is_primary: boolean;
};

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
          fontSize: 13,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function CreateShiftScreen() {
  const params = useLocalSearchParams<{ unitId?: string | string[] }>();
  const unitId =
    typeof params.unitId === "string"
      ? params.unitId
      : Array.isArray(params.unitId)
      ? params.unitId[0]
      : "";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [viewerMembership, setViewerMembership] =
    useState<ActiveMembershipRow | null>(null);
  const [unit, setUnit] = useState<UnitRow | null>(null);
  const [unitMembers, setUnitMembers] = useState<UnitMemberOption[]>([]);

  const [shiftName, setShiftName] = useState("");
  const [shiftDate, setShiftDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [breakMinutes, setBreakMinutes] = useState("60");
  const [notes, setNotes] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [assignNow, setAssignNow] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const canManageShifts =
    !!viewerMembership?.role &&
    ["ceo", "director", "admin", "owner", "hr", "manager"].includes(
      String(viewerMembership.role).toLowerCase()
    );

  const selectedMember = useMemo(() => {
    return unitMembers.find((item) => item.user_id === selectedUserId) || null;
  }, [unitMembers, selectedUserId]);

  const validateTime = (value: string) => {
    return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value.trim());
  };

  const loadData = async () => {
    try {
      setErrorText("");

      if (!unitId) {
        setErrorText("Missing unit id.");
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

      const { data: activeMembership, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (membershipError || !activeMembership) {
        setErrorText(
          membershipError?.message || "No active company membership found."
        );
        setLoading(false);
        return;
      }

      const safeMembership = activeMembership as ActiveMembershipRow;
      setViewerMembership(safeMembership);

      const { data: unitRow, error: unitError } = await supabase
        .from("company_units")
        .select(
          "id, company_id, parent_unit_id, unit_name, unit_code, unit_type, structure_type, description, hierarchy_code, level_no, is_active"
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

      const { data: assignedRows, error: assignedError } = await supabase
        .from("company_unit_members")
        .select(
          "id, unit_id, company_member_id, user_id, assignment_role, assignment_type, is_primary, member_status"
        )
        .eq("unit_id", safeUnit.id)
        .eq("member_status", "active")
        .order("created_at", { ascending: true });

      if (assignedError) {
        setErrorText(assignedError.message);
        setLoading(false);
        return;
      }

      const safeAssigned = (assignedRows as UnitMemberBaseRow[]) ?? [];

      if (safeAssigned.length === 0) {
        setUnitMembers([]);
        setLoading(false);
        return;
      }

      const userIds = [...new Set(safeAssigned.map((row) => row.user_id))];
      const companyMemberIds = [
        ...new Set(safeAssigned.map((row) => row.company_member_id)),
      ];

      const { data: profilesRows, error: profilesError } = await supabase
        .from("profiles")
        .select("id, full_name, city")
        .in("id", userIds);

      if (profilesError) {
        setErrorText(profilesError.message);
        setLoading(false);
        return;
      }

      const { data: companyMemberRows, error: companyMemberError } = await supabase
        .from("company_members")
        .select("id, user_id, role")
        .in("id", companyMemberIds);

      if (companyMemberError) {
        setErrorText(companyMemberError.message);
        setLoading(false);
        return;
      }

      const profilesMap = new Map<string, ProfileRow>();
      ((profilesRows as ProfileRow[]) ?? []).forEach((row) => {
        profilesMap.set(row.id, row);
      });

      const companyRoleMap = new Map<string, CompanyMemberLite>();
      ((companyMemberRows as CompanyMemberLite[]) ?? []).forEach((row) => {
        companyRoleMap.set(row.id, row);
      });

      const mappedMembers: UnitMemberOption[] = safeAssigned.map((row) => {
        const profile = profilesMap.get(row.user_id);
        const companyMember = companyRoleMap.get(row.company_member_id);

        return {
          unit_member_id: row.id,
          company_member_id: row.company_member_id,
          user_id: row.user_id,
          full_name: profile?.full_name?.trim() || "User",
          city: profile?.city || null,
          company_role: companyMember?.role || null,
          assignment_role: row.assignment_role,
          assignment_type: row.assignment_type,
          is_primary: row.is_primary,
        };
      });

      setUnitMembers(mappedMembers);

      if (!selectedUserId && mappedMembers.length > 0) {
        setSelectedUserId(mappedMembers[0].user_id);
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Something went wrong.");
      setLoading(false);
      setRefreshing(false)
    }
  };

  useEffect(() => {
    loadData();
  }, [unitId]);

  const createShift = async () => {
    if (!canManageShifts) {
      Alert.alert("Not allowed", "You do not have permission to create shifts.");
      return;
    }

    if (!unit || !viewerMembership) {
      Alert.alert("Missing data", "Unit or company membership is missing.");
      return;
    }

    const safeShiftName = shiftName.trim();
    const safeDate = shiftDate.trim();
    const safeStart = startTime.trim();
    const safeEnd = endTime.trim();
    const safeNotes = notes.trim();
    const safeBreak = Number(breakMinutes || 0);

    if (!safeShiftName) {
      Alert.alert("Missing name", "Please enter a shift name.");
      return;
    }

    if (!safeDate) {
      Alert.alert("Missing date", "Please enter the work date.");
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(safeDate)) {
      Alert.alert("Invalid date", "Use date format YYYY-MM-DD.");
      return;
    }

    if (!validateTime(safeStart) || !validateTime(safeEnd)) {
      Alert.alert("Invalid time", "Use time format HH:MM.");
      return;
    }

    if (Number.isNaN(safeBreak) || safeBreak < 0) {
      Alert.alert("Invalid break", "Break minutes must be 0 or more.");
      return;
    }

    if (assignNow && !selectedUserId) {
      Alert.alert("Missing employee", "Choose a unit member for this shift.");
      return;
    }

    try {
      setSaving(true);

      const assignedMember = assignNow
        ? unitMembers.find((item) => item.user_id === selectedUserId) || null
        : null;

      const shiftInsertPayload: Record<string, any> = {
        company_id: unit.company_id,
        department_id: unit.id,
        worker_user_id: assignNow ? selectedUserId : null,
        shift_date: safeDate,
        title: safeShiftName,
        notes: safeNotes || null,
        created_by: viewerMembership.user_id,
        name: safeShiftName,
        start_time: safeStart,
        end_time: safeEnd,
        break_minutes: safeBreak,
        is_active: true,
      };

      const { data: insertedShift, error: shiftError } = await supabase
        .from("work_shifts")
        .insert(shiftInsertPayload)
        .select("id")
        .single();

      if (shiftError || !insertedShift) {
        setSaving(false);
        Alert.alert("Shift failed", shiftError?.message || "Could not create shift.");
        return;
      }

      if (assignNow && assignedMember) {
        const schedulePayload = {
          company_id: unit.company_id,
          user_id: assignedMember.user_id,
          shift_id: insertedShift.id,
          work_date: safeDate,
        };

        const { error: scheduleError } = await supabase
          .from("work_employee_schedules")
          .insert(schedulePayload);

        if (scheduleError) {
          setSaving(false);
          Alert.alert(
            "Shift created but schedule failed",
            scheduleError.message
          );
          return;
        }
      }

      setSaving(false);
      Alert.alert(
        "Success",
        assignNow && assignedMember
          ? `Shift created and scheduled for ${assignedMember.full_name}.`
          : "Shift created successfully.",
          [
            {
                text: "OK",
                onPress: () =>
                    router.replace({
                        pathname: "/company-stack/unit/[unitId]",
                        params: { unitId },
                    }),
            },
          ]
      );
    } catch (err: any) {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading shift setup...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!unit) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Text
            style={{
              fontSize: 18,
              fontWeight: "900",
              color: "#111827",
              marginBottom: 10,
            }}
          >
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
            refreshControl={
             <RefreshControl
  refreshing={refreshing}
  onRefresh={() => {
    setRefreshing(true);
    loadData();
  }}
/>
            }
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
              Create Shift
            </Text>

            <Text
              style={{
                fontSize: 15,
                lineHeight: 22,
                color: "#6b7280",
                marginBottom: 18,
              }}
            >
              Create a shift connected to this unit and optionally schedule it to a unit member immediately.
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
                Hierarchy Code: {unit.hierarchy_code || "None"}
              </Text>
              <Text style={{ color: "#e2e8f0", fontSize: 16, lineHeight: 24 }}>
                Type: {unit.unit_type} • Structure: {unit.structure_type}
              </Text>
            </View>

            <Card title="Shift Details">
              <TextInput
                value={shiftName}
                onChangeText={setShiftName}
                editable={canManageShifts}
                placeholder="Shift name"
                placeholderTextColor="#9ca3af"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                  marginBottom: 12,
                  opacity: canManageShifts ? 1 : 0.6,
                }}
              />

              <TextInput
                value={shiftDate}
                onChangeText={setShiftDate}
                editable={canManageShifts}
                placeholder="Work date (YYYY-MM-DD)"
                placeholderTextColor="#9ca3af"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                  marginBottom: 12,
                  opacity: canManageShifts ? 1 : 0.6,
                }}
              />

              <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
                <TextInput
                  value={startTime}
                  onChangeText={setStartTime}
                  editable={canManageShifts}
                  placeholder="Start HH:MM"
                  placeholderTextColor="#9ca3af"
                  style={{
                    flex: 1,
                    borderWidth: 1,
                    borderColor: "#d1d5db",
                    borderRadius: 18,
                    paddingHorizontal: 16,
                    paddingVertical: 16,
                    backgroundColor: "#fff",
                    fontSize: 16,
                    color: "#111827",
                    opacity: canManageShifts ? 1 : 0.6,
                  }}
                />

                <TextInput
                  value={endTime}
                  onChangeText={setEndTime}
                  editable={canManageShifts}
                  placeholder="End HH:MM"
                  placeholderTextColor="#9ca3af"
                  style={{
                    flex: 1,
                    borderWidth: 1,
                    borderColor: "#d1d5db",
                    borderRadius: 18,
                    paddingHorizontal: 16,
                    paddingVertical: 16,
                    backgroundColor: "#fff",
                    fontSize: 16,
                    color: "#111827",
                    opacity: canManageShifts ? 1 : 0.6,
                  }}
                />
              </View>

              <TextInput
                value={breakMinutes}
                onChangeText={setBreakMinutes}
                editable={canManageShifts}
                placeholder="Break minutes"
                placeholderTextColor="#9ca3af"
                keyboardType="numeric"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                  marginBottom: 12,
                  opacity: canManageShifts ? 1 : 0.6,
                }}
              />

              <TextInput
                value={notes}
                onChangeText={setNotes}
                editable={canManageShifts}
                placeholder="Shift notes"
                placeholderTextColor="#9ca3af"
                multiline
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                  minHeight: 100,
                  textAlignVertical: "top",
                  opacity: canManageShifts ? 1 : 0.6,
                }}
              />
            </Card>

            <Card title="Schedule To Employee">
              <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
                <Chip
                  label="Create Shift + Assign Now"
                  active={assignNow}
                  onPress={() => setAssignNow(true)}
                />
                <Chip
                  label="Create Shift Only"
                  active={!assignNow}
                  onPress={() => setAssignNow(false)}
                />
              </View>

              {!assignNow ? (
                <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                  Shift will be created for this unit only. You can schedule it to an employee later.
                </Text>
              ) : unitMembers.length === 0 ? (
                <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                  No unit members found yet. Assign unit members first before scheduling a shift.
                </Text>
              ) : (
                <>
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: "800",
                      color: "#111827",
                      marginBottom: 10,
                    }}
                  >
                    Select Unit Member
                  </Text>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingBottom: 8 }}
                  >
                    {unitMembers.map((member) => {
                      const active = selectedUserId === member.user_id;

                      return (
                        <Pressable
                          key={member.unit_member_id}
                          onPress={() => setSelectedUserId(member.user_id)}
                          style={{
                            paddingHorizontal: 14,
                            paddingVertical: 12,
                            borderRadius: 18,
                            borderWidth: 1,
                            borderColor: active ? "#081534" : "#d1d5db",
                            backgroundColor: active ? "#081534" : "#fff",
                            marginRight: 10,
                          }}
                        >
                          <Text
                            style={{
                              color: active ? "#fff" : "#111827",
                              fontWeight: "900",
                              marginBottom: 4,
                            }}
                          >
                            {member.full_name}
                          </Text>
                          <Text
                            style={{
                              color: active ? "#dbeafe" : "#6b7280",
                              fontSize: 12,
                              textTransform: "capitalize",
                            }}
                          >
                            {member.assignment_role} • {member.assignment_type}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  {!!selectedMember && (
                    <View
                      style={{
                        marginTop: 12,
                        backgroundColor: "#f8fafc",
                        borderRadius: 18,
                        padding: 14,
                        borderWidth: 1,
                        borderColor: "#e5e7eb",
                      }}
                    >
                      <Text style={{ color: "#111827", fontWeight: "900", marginBottom: 6 }}>
                        Selected: {selectedMember.full_name}
                      </Text>
                      <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                        Company Role: {selectedMember.company_role || "None"}
                      </Text>
                      <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                        Unit Role: {selectedMember.assignment_role}
                      </Text>
                      <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                        Assignment: {selectedMember.assignment_type}
                      </Text>
                    </View>
                  )}
                </>
              )}
            </Card>

            {!canManageShifts && (
              <View
                style={{
                  backgroundColor: "#fef2f2",
                  borderColor: "#fecaca",
                  borderWidth: 1,
                  borderRadius: 16,
                  padding: 14,
                  marginBottom: 16,
                }}
              >
                <Text
                  style={{
                    color: "#b91c1c",
                    fontWeight: "800",
                    marginBottom: 4,
                  }}
                >
                  No permission
                </Text>
                <Text style={{ color: "#7f1d1d", lineHeight: 20 }}>
                  You do not have permission to create shifts in this company.
                </Text>
              </View>
            )}

            <Pressable
              onPress={createShift}
              disabled={!canManageShifts || saving}
              style={{
                backgroundColor: !canManageShifts || saving ? "#94a3b8" : "#081534",
                borderRadius: 20,
                paddingVertical: 16,
                alignItems: "center",
                marginBottom: 16,
              }}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontSize: 16, fontWeight: "900" }}>
                  Create Shift
                </Text>
              )}
            </Pressable>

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
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}