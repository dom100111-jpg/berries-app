import { supabase } from "../../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
};

type ProfileRow = {
  id: string;
  full_name: string | null;
};

type EmployeeRow = {
  membership_id: string;
  company_id: string;
  user_id: string;
  role: string;
  full_name: string | null;
};

type WorkPaySettingsRow = {
  id: string;
  company_id: string;
  user_id: string;
  pay_type: "hourly" | "daily" | "monthly";
  hourly_rate: number;
  daily_rate: number;
  monthly_salary: number;
  currency: string;
  overtime_hourly_rate: number;
  late_grace_minutes: number;
  auto_pay_from_attendance: boolean;
  is_active: boolean;
  notes: string | null;
};

const PAY_TYPES: Array<"hourly" | "daily" | "monthly"> = [
  "hourly",
  "daily",
  "monthly",
];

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
          fontSize: 20,
          fontWeight: "900",
          color: "#0f172a",
          marginBottom: 14,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function FieldLabel({ text }: { text: string }) {
  return (
    <Text
      style={{
        fontSize: 14,
        fontWeight: "800",
        color: "#334155",
        marginBottom: 8,
      }}
    >
      {text}
    </Text>
  );
}

function SelectChip({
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
        backgroundColor: active ? "#081534" : "#f8fafc",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#e5e7eb",
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color: active ? "#ffffff" : "#334155",
          fontWeight: "800",
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function EmployeeCard({
  employee,
  selected,
  onPress,
}: {
  employee: EmployeeRow;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        borderRadius: 20,
        borderWidth: 1,
        borderColor: selected ? "#081534" : "#e5e7eb",
        backgroundColor: selected ? "#eef4ff" : "#ffffff",
        padding: 16,
        marginBottom: 12,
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
        {employee.full_name || "Unnamed Employee"}
      </Text>

      <Text style={{ color: "#475569", fontSize: 14, marginBottom: 4 }}>
        Role: {employee.role}
      </Text>

      <Text style={{ color: "#94a3b8", fontSize: 13 }}>{employee.user_id}</Text>
    </Pressable>
  );
}

export default function AdminPaySettingsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [viewerMember, setViewerMember] = useState<CompanyMemberRow | null>(null);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeRow | null>(null);
  const [selectedSettings, setSelectedSettings] = useState<WorkPaySettingsRow | null>(
    null
  );

  const [searchText, setSearchText] = useState("");
  const [payType, setPayType] = useState<"hourly" | "daily" | "monthly">("hourly");
  const [hourlyRate, setHourlyRate] = useState("");
  const [dailyRate, setDailyRate] = useState("");
  const [monthlySalary, setMonthlySalary] = useState("");
  const [currency, setCurrency] = useState("TWD");
  const [overtimeHourlyRate, setOvertimeHourlyRate] = useState("");
  const [lateGraceMinutes, setLateGraceMinutes] = useState("0");
  const [autoPayFromAttendance, setAutoPayFromAttendance] = useState(true);
  const [notes, setNotes] = useState("");

  const [errorText, setErrorText] = useState("");

  const filteredEmployees = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return employees;

    return employees.filter((employee) => {
      const fullName = (employee.full_name || "").toLowerCase();
      const role = (employee.role || "").toLowerCase();
      const uid = (employee.user_id || "").toLowerCase();
      return (
        fullName.includes(q) || role.includes(q) || uid.includes(q)
      );
    });
  }, [employees, searchText]);

  const resetForm = () => {
    setPayType("hourly");
    setHourlyRate("");
    setDailyRate("");
    setMonthlySalary("");
    setCurrency("TWD");
    setOvertimeHourlyRate("");
    setLateGraceMinutes("0");
    setAutoPayFromAttendance(true);
    setNotes("");
    setSelectedSettings(null);
  };

  const fillFormFromSettings = (settings: WorkPaySettingsRow | null) => {
    if (!settings) {
      resetForm();
      return;
    }

    setSelectedSettings(settings);
    setPayType(settings.pay_type || "hourly");
    setHourlyRate(String(settings.hourly_rate ?? 0));
    setDailyRate(String(settings.daily_rate ?? 0));
    setMonthlySalary(String(settings.monthly_salary ?? 0));
    setCurrency(settings.currency || "TWD");
    setOvertimeHourlyRate(String(settings.overtime_hourly_rate ?? 0));
    setLateGraceMinutes(String(settings.late_grace_minutes ?? 0));
    setAutoPayFromAttendance(!!settings.auto_pay_from_attendance);
    setNotes(settings.notes || "");
  };

  const loadEmployeesAndPermissions = async () => {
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

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role")
        .eq("user_id", uid)
        .limit(1)
        .maybeSingle();

      if (memberError) {
        setErrorText(`Company membership error: ${memberError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!memberRow) {
        setErrorText("You are not attached to any company.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setViewerMember(memberRow);

      const allowedRoles = ["ceo", "director", "admin", "hr", "payroll_admin"];
      if (!allowedRoles.includes((memberRow.role || "").toLowerCase())) {
        setErrorText(
          "This screen is only for HR / admin / payroll management."
        );
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: memberRows, error: employeesError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role")
        .eq("company_id", memberRow.company_id)
        .order("created_at", { ascending: true });

      if (employeesError) {
        setErrorText(`Employees error: ${employeesError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const rawMembers = memberRows ?? [];
      const userIds = rawMembers.map((item) => item.user_id).filter(Boolean);

      let profilesMap = new Map<string, string | null>();

      if (userIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", userIds);

        profilesMap = new Map(
          ((profileRows as ProfileRow[]) ?? []).map((profile) => [
            profile.id,
            profile.full_name ?? null,
          ])
        );
      }

      const employeeList: EmployeeRow[] = rawMembers.map((item) => ({
        membership_id: item.id,
        company_id: item.company_id,
        user_id: item.user_id,
        role: item.role,
        full_name: profilesMap.get(item.user_id) ?? null,
      }));

      setEmployees(employeeList);

      if (employeeList.length > 0) {
        const firstEmployee = selectedEmployee
          ? employeeList.find((e) => e.user_id === selectedEmployee.user_id) ||
            employeeList[0]
          : employeeList[0];

        setSelectedEmployee(firstEmployee);
        await loadEmployeePaySettings(memberRow.company_id, firstEmployee.user_id);
      } else {
        setSelectedEmployee(null);
        resetForm();
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Failed to load pay settings screen.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadEmployeePaySettings = async (companyId: string, userId: string) => {
    try {
      const { data: settingsRow, error } = await supabase
        .from("work_pay_settings")
        .select(
  "id, company_id, user_id, worker_user_id, pay_type, hourly_rate, daily_rate, monthly_salary, currency, overtime_hourly_rate, late_grace_minutes, auto_pay_from_attendance, is_active, notes"
)
        .eq("company_id", companyId)
        .eq("worker_user_id", userId)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();

      if (error) {
        setErrorText(`Pay settings load error: ${error.message}`);
        resetForm();
        return;
      }

      fillFormFromSettings((settingsRow as WorkPaySettingsRow) ?? null);
    } catch (err: any) {
      setErrorText(err?.message ?? "Failed to load employee pay settings.");
      resetForm();
    }
  };

  useEffect(() => {
    loadEmployeesAndPermissions();
  }, []);

  const handleSelectEmployee = async (employee: EmployeeRow) => {
    setSelectedEmployee(employee);
    if (viewerMember?.company_id) {
      await loadEmployeePaySettings(viewerMember.company_id, employee.user_id);
    }
  };

  const handleSave = async () => {
    if (!viewerMember?.company_id || !selectedEmployee?.user_id) {
      Alert.alert("Missing data", "Select an employee first.");
      return;
    }

    const parsedHourlyRate = Number(hourlyRate || 0);
    const parsedDailyRate = Number(dailyRate || 0);
    const parsedMonthlySalary = Number(monthlySalary || 0);
    const parsedOvertimeHourlyRate = Number(overtimeHourlyRate || 0);
    const parsedLateGraceMinutes = Number(lateGraceMinutes || 0);

    if (Number.isNaN(parsedHourlyRate) || parsedHourlyRate < 0) {
      Alert.alert("Invalid hourly rate", "Enter a valid hourly rate.");
      return;
    }

    if (Number.isNaN(parsedDailyRate) || parsedDailyRate < 0) {
      Alert.alert("Invalid daily rate", "Enter a valid daily rate.");
      return;
    }

    if (Number.isNaN(parsedMonthlySalary) || parsedMonthlySalary < 0) {
      Alert.alert("Invalid monthly salary", "Enter a valid monthly salary.");
      return;
    }

    if (Number.isNaN(parsedOvertimeHourlyRate) || parsedOvertimeHourlyRate < 0) {
      Alert.alert("Invalid overtime rate", "Enter a valid overtime hourly rate.");
      return;
    }

    if (Number.isNaN(parsedLateGraceMinutes) || parsedLateGraceMinutes < 0) {
      Alert.alert("Invalid grace minutes", "Enter valid late grace minutes.");
      return;
    }

    try {
      setSaving(true);
      setErrorText("");

      const payload = {
  company_id: viewerMember.company_id,

  // ✅ save both because your table has both
  user_id: selectedEmployee.user_id,
  worker_user_id: selectedEmployee.user_id,

  pay_type: payType,
  hourly_rate: parsedHourlyRate,
  daily_rate: parsedDailyRate,
  monthly_salary: parsedMonthlySalary,
  currency: currency || "TWD",
  overtime_hourly_rate: parsedOvertimeHourlyRate,
  late_grace_minutes: parsedLateGraceMinutes,
  auto_pay_from_attendance: autoPayFromAttendance,
  is_active: true,
  notes: notes.trim() || null,
};

      if (selectedSettings?.id) {
        const { error: updateError } = await supabase
          .from("work_pay_settings")
          .update({
            ...payload,
            updated_at: new Date().toISOString(),
          })
          .eq("id", selectedSettings.id);

        if (updateError) {
          setSaving(false);
          Alert.alert("Save failed", updateError.message);
          return;
        }
      } else {
        const { error: insertError } = await supabase
          .from("work_pay_settings")
          .insert(payload);

        if (insertError) {
          setSaving(false);
          Alert.alert("Save failed", insertError.message);
          return;
        }
      }

      setSaving(false);
      await loadEmployeePaySettings(viewerMember.company_id, selectedEmployee.user_id);
      Alert.alert("Success", "Pay settings saved successfully.");
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Save error", err?.message ?? "Could not save pay settings.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadEmployeesAndPermissions();
            }}
          />
        }
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 30,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company/company");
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
          Pay Settings
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          HR / admin controls for employee pay setup. Employees should only view
          their pay, not edit it.
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading pay settings...
            </Text>
          </View>
        ) : (
          <>
            <SectionCard title="Admin Access">
              <Text style={{ color: "#374151", lineHeight: 24 }}>
                Signed in role: {viewerMember?.role || "--"}
              </Text>
              <Text style={{ color: "#374151", lineHeight: 24 }}>
                Company: {viewerMember?.company_id || "--"}
              </Text>
            </SectionCard>

            <SectionCard title="Find Employee">
              <FieldLabel text="Search employee" />
              <TextInput
                value={searchText}
                onChangeText={setSearchText}
                placeholder="Search by name, role, or user id"
                placeholderTextColor="#94a3b8"
                style={{
                  backgroundColor: "#f8fafc",
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 15,
                  color: "#111827",
                  marginBottom: 14,
                }}
              />

              {filteredEmployees.length === 0 ? (
                <Text style={{ color: "#6b7280" }}>No employees found.</Text>
              ) : (
                filteredEmployees.map((employee) => (
                  <EmployeeCard
                    key={employee.membership_id}
                    employee={employee}
                    selected={selectedEmployee?.user_id === employee.user_id}
                    onPress={() => handleSelectEmployee(employee)}
                  />
                ))
              )}
            </SectionCard>

            <SectionCard title="Selected Employee">
              <Text
                style={{
                  fontSize: 20,
                  fontWeight: "900",
                  color: "#111827",
                  marginBottom: 8,
                }}
              >
                {selectedEmployee?.full_name || "No employee selected"}
              </Text>

              <Text style={{ color: "#475569", lineHeight: 24 }}>
                Role: {selectedEmployee?.role || "--"}
              </Text>

              <Text style={{ color: "#94a3b8", lineHeight: 22 }}>
                User ID: {selectedEmployee?.user_id || "--"}
              </Text>
            </SectionCard>

            <SectionCard title="Pay Type">
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {PAY_TYPES.map((type) => (
                  <SelectChip
                    key={type}
                    label={type}
                    active={payType === type}
                    onPress={() => setPayType(type)}
                  />
                ))}
              </View>
            </SectionCard>

            <SectionCard title="Rates">
              <FieldLabel text="Currency" />
              <TextInput
                value={currency}
                onChangeText={setCurrency}
                placeholder="TWD"
                placeholderTextColor="#94a3b8"
                autoCapitalize="characters"
                style={{
                  backgroundColor: "#f8fafc",
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 15,
                  color: "#111827",
                  marginBottom: 14,
                }}
              />

              <FieldLabel text="Hourly Rate" />
              <TextInput
                value={hourlyRate}
                onChangeText={setHourlyRate}
                placeholder="0"
                placeholderTextColor="#94a3b8"
                keyboardType="decimal-pad"
                style={{
                  backgroundColor: "#f8fafc",
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 15,
                  color: "#111827",
                  marginBottom: 14,
                }}
              />

              <FieldLabel text="Daily Rate" />
              <TextInput
                value={dailyRate}
                onChangeText={setDailyRate}
                placeholder="0"
                placeholderTextColor="#94a3b8"
                keyboardType="decimal-pad"
                style={{
                  backgroundColor: "#f8fafc",
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 15,
                  color: "#111827",
                  marginBottom: 14,
                }}
              />

              <FieldLabel text="Monthly Salary" />
              <TextInput
                value={monthlySalary}
                onChangeText={setMonthlySalary}
                placeholder="0"
                placeholderTextColor="#94a3b8"
                keyboardType="decimal-pad"
                style={{
                  backgroundColor: "#f8fafc",
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 15,
                  color: "#111827",
                  marginBottom: 14,
                }}
              />

              <FieldLabel text="Overtime Hourly Rate" />
              <TextInput
                value={overtimeHourlyRate}
                onChangeText={setOvertimeHourlyRate}
                placeholder="0"
                placeholderTextColor="#94a3b8"
                keyboardType="decimal-pad"
                style={{
                  backgroundColor: "#f8fafc",
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 15,
                  color: "#111827",
                  marginBottom: 14,
                }}
              />

              <FieldLabel text="Late Grace Minutes" />
              <TextInput
                value={lateGraceMinutes}
                onChangeText={setLateGraceMinutes}
                placeholder="0"
                placeholderTextColor="#94a3b8"
                keyboardType="number-pad"
                style={{
                  backgroundColor: "#f8fafc",
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 15,
                  color: "#111827",
                }}
              />
            </SectionCard>

            <SectionCard title="Rules">
              <FieldLabel text="Auto pay from attendance" />

              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                <SelectChip
                  label="enabled"
                  active={autoPayFromAttendance === true}
                  onPress={() => setAutoPayFromAttendance(true)}
                />
                <SelectChip
                  label="disabled"
                  active={autoPayFromAttendance === false}
                  onPress={() => setAutoPayFromAttendance(false)}
                />
              </View>

              <View style={{ marginTop: 8 }}>
                <FieldLabel text="Notes" />
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Optional internal notes"
                  placeholderTextColor="#94a3b8"
                  multiline
                  style={{
                    backgroundColor: "#f8fafc",
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: "#e5e7eb",
                    paddingHorizontal: 14,
                    paddingVertical: 14,
                    fontSize: 15,
                    color: "#111827",
                    minHeight: 110,
                    textAlignVertical: "top",
                  }}
                />
              </View>
            </SectionCard>

            <SectionCard title="Save Pay Settings">
              <Pressable
                onPress={handleSave}
                disabled={saving || !selectedEmployee}
                style={{
                  backgroundColor: "#081534",
                  borderRadius: 18,
                  paddingVertical: 16,
                  alignItems: "center",
                  opacity: saving || !selectedEmployee ? 0.7 : 1,
                }}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text
                    style={{
                      color: "#fff",
                      fontWeight: "900",
                      fontSize: 16,
                    }}
                  >
                    Save Employee Pay Settings
                  </Text>
                )}
              </Pressable>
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