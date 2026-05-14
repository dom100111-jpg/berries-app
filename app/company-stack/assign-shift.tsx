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

type UnitMemberAssignmentRow = {
  id: string;
  unit_id: string;
  company_member_id: string;
  user_id: string;
  assignment_role: string;
  assignment_type: string;
  is_primary: boolean;
  member_status: string;
};

type WorkShiftRow = {
  id: string;
  company_id: string;
  unit_id?: string | null;
  department_id?: string | null;
  worker_user_id?: string | null;
  shift_date?: string | null;
  title?: string | null;
  name?: string | null;
  notes?: string | null;
  pdf_url?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  break_minutes?: number | null;
  is_active?: boolean | null;
};

type EmployeeRow = {
  company_member_id: string;
  user_id: string;
  full_name: string;
  city?: string | null;
  company_role?: string | null;
  assignment_role: string;
  assignment_type: string;
  is_primary: boolean;
};

type ExistingScheduleRow = {
  id: string;
  company_id: string;
  user_id: string;
  shift_id: string;
  work_date: string;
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

function SelectCard({
  title,
  subtitle,
  active,
  onPress,
}: {
  title: string;
  subtitle: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        backgroundColor: active ? "#eef4ff" : "#fff",
        borderRadius: 18,
        padding: 16,
        borderWidth: 1,
        borderColor: active ? "#081534" : "#e5e7eb",
        marginBottom: 12,
      }}
    >
      <Text
        style={{
          fontSize: 16,
          fontWeight: "900",
          color: "#111827",
          marginBottom: 6,
        }}
      >
        {title}
      </Text>
      <Text
        style={{
          color: active ? "#1e3a8a" : "#6b7280",
          lineHeight: 20,
        }}
      >
        {subtitle}
      </Text>
    </Pressable>
  );
}

export default function AssignShiftScreen() {
  const params = useLocalSearchParams<{ unitId?: string | string[] }>();
  const unitId =
    typeof params.unitId === "string"
      ? params.unitId
      : Array.isArray(params.unitId)
      ? params.unitId[0]
      : "";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [viewerMembership, setViewerMembership] =
    useState<CompanyMemberRow | null>(null);
  const [unit, setUnit] = useState<UnitRow | null>(null);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [shifts, setShifts] = useState<WorkShiftRow[]>([]);
  const [existingSchedules, setExistingSchedules] = useState<
    ExistingScheduleRow[]
  >([]);

  const [searchEmployee, setSearchEmployee] = useState("");
  const [searchShift, setSearchShift] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedShiftId, setSelectedShiftId] = useState("");
  const [workDate, setWorkDate] = useState("");
  const [notes, setNotes] = useState("");

  const canManage =
    !!viewerMembership?.role &&
    ["ceo", "director", "admin", "owner", "hr", "manager"].includes(
      String(viewerMembership.role).toLowerCase()
    );

  const todayText = useMemo(() => {
    return new Date().toISOString().slice(0, 10);
  }, []);

  const formatShiftTitle = (shift: WorkShiftRow) => {
    return (
      shift.name ||
      shift.title ||
      `Shift ${shift.start_time || "--"} - ${shift.end_time || "--"}`
    );
  };

  const formatShiftSubtitle = (shift: WorkShiftRow) => {
    const breakMinutes = Number(shift.break_minutes || 0);
    return `Time: ${shift.start_time || "--"} - ${shift.end_time || "--"} • Break: ${breakMinutes} min`;
  };

  const loadData = async () => {
    try {
      setErrorText("");

      if (!unitId) {
        setErrorText("Missing unit id.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user.id;

      const { data: activeMembership, error: activeMembershipError } =
        await supabase
          .from("company_members")
          .select("id, company_id, user_id, role, member_status")
          .eq("user_id", uid)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

      if (activeMembershipError || !activeMembership) {
        setErrorText(
          activeMembershipError?.message || "No active company membership found."
        );
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembership = activeMembership as CompanyMemberRow;
      setViewerMembership(safeMembership);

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
        setRefreshing(false);
        return;
      }

      const safeUnit = unitRow as UnitRow;
      setUnit(safeUnit);

      const { data: assignmentRows, error: assignmentError } = await supabase
        .from("company_unit_members")
        .select(
          "id, unit_id, company_member_id, user_id, assignment_role, assignment_type, is_primary, member_status"
        )
        .eq("unit_id", unitId)
        .eq("member_status", "active")
        .order("created_at", { ascending: true });

      if (assignmentError) {
        setErrorText(assignmentError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeAssignments =
        (assignmentRows as UnitMemberAssignmentRow[]) ?? [];

      const companyMemberIds = safeAssignments
        .map((row) => row.company_member_id)
        .filter(Boolean);

      const unitUserIds = safeAssignments.map((row) => row.user_id).filter(Boolean);

      const { data: companyMemberRows, error: companyMembersError } =
        companyMemberIds.length > 0
          ? await supabase
              .from("company_members")
              .select("id, user_id, role")
              .in("id", companyMemberIds)
          : { data: [], error: null as any };

      if (companyMembersError) {
        setErrorText(companyMembersError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: profileRows, error: profilesError } =
        unitUserIds.length > 0
          ? await supabase
              .from("profiles")
              .select("id, full_name, city")
              .in("id", unitUserIds)
          : { data: [], error: null as any };

      if (profilesError) {
        setErrorText(profilesError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const profileMap = new Map<string, ProfileRow>();
      ((profileRows as ProfileRow[]) ?? []).forEach((row) => {
        profileMap.set(row.id, row);
      });

      const companyRoleMap = new Map<string, string>();
      (((companyMemberRows as Array<{ id: string; user_id: string; role: string }>) ??
        [])).forEach((row) => {
        companyRoleMap.set(row.id, row.role);
      });

      const safeEmployees: EmployeeRow[] = safeAssignments.map((row) => {
        const profile = profileMap.get(row.user_id);

        return {
          company_member_id: row.company_member_id,
          user_id: row.user_id,
          full_name: profile?.full_name?.trim() || "User",
          city: profile?.city || null,
          company_role: companyRoleMap.get(row.company_member_id) || null,
          assignment_role: row.assignment_role,
          assignment_type: row.assignment_type,
          is_primary: !!row.is_primary,
        };
      });

      setEmployees(safeEmployees);

      const { data: shiftRows, error: shiftError } = await supabase
        .from("work_shifts")
        .select(
          "id, company_id, unit_id, department_id, worker_user_id, shift_date, title, name, notes, pdf_url, created_by, created_at, updated_at, start_time, end_time, break_minutes, is_active"
        )
        .eq("company_id", safeMembership.company_id)
        .eq("unit_id", unitId)
        .or("is_active.is.null,is_active.eq.true")
        .order("created_at", { ascending: false });

      if (shiftError) {
        setErrorText(`Shift error: ${shiftError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setShifts((shiftRows as WorkShiftRow[]) ?? []);

      const { data: scheduleRows, error: scheduleError } = await supabase
        .from("work_employee_schedules")
        .select("id, company_id, user_id, shift_id, work_date")
        .eq("company_id", safeMembership.company_id)
        .gte("work_date", todayText)
        .order("work_date", { ascending: true });

      if (scheduleError) {
        setErrorText(`Schedule error: ${scheduleError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setExistingSchedules((scheduleRows as ExistingScheduleRow[]) ?? []);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setWorkDate(todayText);
  }, [todayText]);

  useEffect(() => {
    loadData();
  }, [unitId]);

  const filteredEmployees = useMemo(() => {
    const q = searchEmployee.trim().toLowerCase();

    return employees.filter((employee) => {
      if (!q) return true;

      return (
        employee.full_name.toLowerCase().includes(q) ||
        String(employee.company_role || "")
          .toLowerCase()
          .includes(q) ||
        String(employee.assignment_role || "")
          .toLowerCase()
          .includes(q) ||
        String(employee.assignment_type || "")
          .toLowerCase()
          .includes(q) ||
        String(employee.city || "")
          .toLowerCase()
          .includes(q) ||
        employee.user_id.toLowerCase().includes(q)
      );
    });
  }, [employees, searchEmployee]);

  const filteredShifts = useMemo(() => {
    const q = searchShift.trim().toLowerCase();

    return shifts.filter((shift) => {
      if (!q) return true;

      return (
        formatShiftTitle(shift).toLowerCase().includes(q) ||
        String(shift.start_time || "")
          .toLowerCase()
          .includes(q) ||
        String(shift.end_time || "")
          .toLowerCase()
          .includes(q) ||
        String(shift.notes || "")
          .toLowerCase()
          .includes(q)
      );
    });
  }, [shifts, searchShift]);

  const selectedEmployee = useMemo(() => {
    return employees.find((item) => item.user_id === selectedUserId) || null;
  }, [employees, selectedUserId]);

  const selectedShift = useMemo(() => {
    return shifts.find((item) => item.id === selectedShiftId) || null;
  }, [shifts, selectedShiftId]);

  const existingMatch = useMemo(() => {
    if (!selectedUserId || !selectedShiftId || !workDate) return null;

    return (
      existingSchedules.find(
        (row) =>
          row.user_id === selectedUserId &&
          row.shift_id === selectedShiftId &&
          row.work_date === workDate
      ) || null
    );
  }, [existingSchedules, selectedUserId, selectedShiftId, workDate]);

  const sameDayAnyShift = useMemo(() => {
    if (!selectedUserId || !workDate) return [];

    return existingSchedules.filter(
      (row) => row.user_id === selectedUserId && row.work_date === workDate
    );
  }, [existingSchedules, selectedUserId, workDate]);

  const saveSchedule = async () => {
    if (!canManage) {
      Alert.alert("Not allowed", "You do not have permission to assign shifts.");
      return;
    }

    if (!viewerMembership?.company_id || !unit) {
      Alert.alert("Missing data", "Company or unit information is missing.");
      return;
    }

    if (!selectedUserId) {
      Alert.alert("Missing employee", "Please choose a unit member first.");
      return;
    }

    if (!selectedShiftId) {
      Alert.alert("Missing shift", "Please choose a shift first.");
      return;
    }

    if (!workDate.trim()) {
      Alert.alert("Missing date", "Please enter the work date.");
      return;
    }

    const safeDate = workDate.trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(safeDate)) {
      Alert.alert("Invalid date", "Use YYYY-MM-DD format.");
      return;
    }

    if (existingMatch) {
      Alert.alert(
        "Already assigned",
        "This exact shift is already assigned to this employee on this date."
      );
      return;
    }

    try {
      setSaving(true);

      const payload = {
        company_id: viewerMembership.company_id,
        user_id: selectedUserId,
        shift_id: selectedShiftId,
        work_date: safeDate,
      };

      const { error } = await supabase
        .from("work_employee_schedules")
        .insert(payload);

      if (error) {
        setSaving(false);
        Alert.alert("Assign failed", error.message);
        return;
      }

      setSaving(false);
      Alert.alert(
        "Success",
        `${selectedEmployee?.full_name || "Employee"} was scheduled for ${safeDate}.`
      );

      setNotes("");
      await loadData();
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Could not assign shift.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading assign shift...
          </Text>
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
                    params: { unitId: unitId || "" },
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
              Assign Shift
            </Text>

            <Text
              style={{
                fontSize: 15,
                lineHeight: 22,
                color: "#6b7280",
                marginBottom: 18,
              }}
            >
              Connect a unit shift to a unit member on a work date.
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
                {unit?.unit_name || "Unit"}
              </Text>

              <Text style={{ color: "#e2e8f0", fontSize: 16, lineHeight: 24 }}>
                Hierarchy: {unit?.hierarchy_code || "None"}
              </Text>
              <Text style={{ color: "#e2e8f0", fontSize: 16, lineHeight: 24 }}>
                Type: {unit?.unit_type || "unit"} • Structure:{" "}
                {unit?.structure_type || "functional"}
              </Text>
            </View>

            <View style={{ flexDirection: "row", marginBottom: 16 }}>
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
                  Unit Members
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
                  {shifts.length}
                </Text>
                <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
                  Unit Shifts
                </Text>
              </View>
            </View>

            <SectionCard title="1. Pick Employee">
              <TextInput
                value={searchEmployee}
                onChangeText={setSearchEmployee}
                placeholder="Search employee by name, role, city, or user id"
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

              {filteredEmployees.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No unit members found.
                </Text>
              ) : (
                filteredEmployees.map((employee) => {
                  const title = employee.full_name;
                  const subtitle = `Company role: ${
                    employee.company_role || "member"
                  } • Unit role: ${employee.assignment_role} • Assignment: ${
                    employee.assignment_type
                  }`;

                  return (
                    <SelectCard
                      key={employee.company_member_id}
                      title={title}
                      subtitle={subtitle}
                      active={selectedUserId === employee.user_id}
                      onPress={() => setSelectedUserId(employee.user_id)}
                    />
                  );
                })
              )}
            </SectionCard>

            <SectionCard title="2. Pick Shift">
              <TextInput
                value={searchShift}
                onChangeText={setSearchShift}
                placeholder="Search shift by name, title, time"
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

              {filteredShifts.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No shifts found for this unit yet.
                </Text>
              ) : (
                filteredShifts.map((shift) => (
                  <SelectCard
                    key={shift.id}
                    title={formatShiftTitle(shift)}
                    subtitle={formatShiftSubtitle(shift)}
                    active={selectedShiftId === shift.id}
                    onPress={() => setSelectedShiftId(shift.id)}
                  />
                ))
              )}

              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/create-shift",
                    params: { unitId: unitId || "" },
                  })
                }
                style={{
                  backgroundColor: "#081534",
                  borderRadius: 16,
                  paddingVertical: 14,
                  alignItems: "center",
                  marginTop: 4,
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>
                  + Create New Shift
                </Text>
              </Pressable>
            </SectionCard>

            <SectionCard title="3. Work Date">
              <TextInput
                value={workDate}
                onChangeText={setWorkDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor="#9ca3af"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  marginBottom: 12,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                }}
              />

              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                <Chip
                  label="Today"
                  active={workDate === todayText}
                  onPress={() => setWorkDate(todayText)}
                />
              </View>
            </SectionCard>

            <SectionCard title="Assignment Preview">
              <Text style={{ fontSize: 16, color: "#111827", lineHeight: 28 }}>
                <Text style={{ fontWeight: "900" }}>Employee: </Text>
                {selectedEmployee?.full_name || "Not selected"}
              </Text>

              <Text style={{ fontSize: 16, color: "#111827", lineHeight: 28 }}>
                <Text style={{ fontWeight: "900" }}>Shift: </Text>
                {selectedShift ? formatShiftTitle(selectedShift) : "Not selected"}
              </Text>

              <Text style={{ fontSize: 16, color: "#111827", lineHeight: 28 }}>
                <Text style={{ fontWeight: "900" }}>Date: </Text>
                {workDate || "Not selected"}
              </Text>

              {!!selectedShift && (
                <Text style={{ fontSize: 16, color: "#111827", lineHeight: 28 }}>
                  <Text style={{ fontWeight: "900" }}>Time: </Text>
                  {selectedShift.start_time || "--"} - {selectedShift.end_time || "--"}
                </Text>
              )}

              {sameDayAnyShift.length > 0 ? (
                <View
                  style={{
                    marginTop: 12,
                    backgroundColor: "#fffbeb",
                    borderWidth: 1,
                    borderColor: "#fcd34d",
                    borderRadius: 16,
                    padding: 14,
                  }}
                >
                  <Text
                    style={{
                      color: "#92400e",
                      fontWeight: "900",
                      marginBottom: 6,
                    }}
                  >
                    Existing schedule on this date
                  </Text>
                  <Text style={{ color: "#92400e", lineHeight: 21 }}>
                    This employee already has {sameDayAnyShift.length} scheduled
                    shift{sameDayAnyShift.length === 1 ? "" : "s"} on {workDate}.
                  </Text>
                </View>
              ) : null}

              {existingMatch ? (
                <View
                  style={{
                    marginTop: 12,
                    backgroundColor: "#fef2f2",
                    borderWidth: 1,
                    borderColor: "#fecaca",
                    borderRadius: 16,
                    padding: 14,
                  }}
                >
                  <Text
                    style={{
                      color: "#b91c1c",
                      fontWeight: "900",
                      marginBottom: 6,
                    }}
                  >
                    Duplicate assignment
                  </Text>
                  <Text style={{ color: "#7f1d1d", lineHeight: 21 }}>
                    This exact shift is already assigned for this employee on this
                    date.
                  </Text>
                </View>
              ) : null}
            </SectionCard>

            <Pressable
              onPress={saveSchedule}
              disabled={!canManage || saving}
              style={{
                backgroundColor: !canManage || saving ? "#94a3b8" : "#081534",
                borderRadius: 18,
                paddingVertical: 16,
                alignItems: "center",
                marginBottom: 16,
              }}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
                  Assign Shift To Employee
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