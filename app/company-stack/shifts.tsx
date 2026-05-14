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
  TextInput,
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
  unit_name: string;
  unit_code?: string | null;
  hierarchy_code?: string | null;
  unit_type?: string | null;
  structure_type?: string | null;
};

type WorkShiftRow = {
  id: string;
  company_id: string;
  department_id?: string | null;
  worker_user_id?: string | null;
  shift_date?: string | null;
  title?: string | null;
  notes?: string | null;
  pdf_url?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  name?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  break_minutes?: number | null;
  is_active?: boolean | null;
};

type WorkEmployeeScheduleRow = {
  id: string;
  company_id: string;
  user_id: string;
  shift_id: string;
  work_date: string;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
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

function StatCard({
  label,
  value,
  color = "#081534",
}: {
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#fff",
        borderRadius: 20,
        padding: 16,
        borderWidth: 1,
        borderColor: "#e5e7eb",
      }}
    >
      <Text
        style={{
          fontSize: 28,
          fontWeight: "900",
          color,
          marginBottom: 6,
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          fontSize: 14,
          color: "#6b7280",
          fontWeight: "700",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function Pill({
  text,
  bg,
  color,
}: {
  text: string;
  bg: string;
  color: string;
}) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: bg,
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color,
          fontWeight: "900",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {text}
      </Text>
    </View>
  );
}

export default function ManagerShiftListScreen() {
  const params = useLocalSearchParams<{
    unitId?: string | string[];
  }>();

  const unitId =
    typeof params.unitId === "string"
      ? params.unitId
      : Array.isArray(params.unitId)
      ? params.unitId[0]
      : "";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingShiftId, setDeletingShiftId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");

  const [viewerMembership, setViewerMembership] = useState<ActiveMembershipRow | null>(
    null
  );
  const [unit, setUnit] = useState<UnitRow | null>(null);
  const [shifts, setShifts] = useState<WorkShiftRow[]>([]);
  const [scheduleRows, setScheduleRows] = useState<WorkEmployeeScheduleRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [search, setSearch] = useState("");

  const canManageShifts =
    !!viewerMembership?.role &&
    ["ceo", "director", "admin", "owner", "hr", "manager"].includes(
      String(viewerMembership.role).toLowerCase()
    );

  const formatDay = (value?: string | null) => {
    if (!value) return "No date";
    try {
      const d = new Date(`${value}T00:00:00`);
      return d.toLocaleDateString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
    } catch {
      return value;
    }
  };

  const shiftLabel = (shift: WorkShiftRow) => {
    return shift.name || shift.title || "Untitled Shift";
  };

  const getScheduledUsersForShift = (shiftId: string) => {
    const rows = scheduleRows.filter((row) => row.shift_id === shiftId);
    return rows.map((row) => ({
      ...row,
      full_name: profilesById[row.user_id]?.full_name || "User",
    }));
  };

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

      const { data: activeMembership, error: activeMembershipError } = await supabase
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

      const safeMembership = activeMembership as ActiveMembershipRow;
      setViewerMembership(safeMembership);

      if (unitId) {
        const { data: unitRow, error: unitError } = await supabase
          .from("company_units")
          .select(
            "id, company_id, unit_name, unit_code, hierarchy_code, unit_type, structure_type"
          )
          .eq("id", unitId)
          .eq("company_id", safeMembership.company_id)
          .limit(1)
          .maybeSingle();

        if (unitError) {
          setErrorText(unitError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        setUnit((unitRow as UnitRow) ?? null);
      } else {
        setUnit(null);
      }

      let shiftQuery = supabase
        .from("work_shifts")
        .select(
          "id, company_id, department_id, worker_user_id, shift_date, title, notes, pdf_url, created_by, created_at, updated_at, name, start_time, end_time, break_minutes, is_active"
        )
        .eq("company_id", safeMembership.company_id)
        .order("shift_date", { ascending: false })
        .order("created_at", { ascending: false });

      if (unitId) {
        shiftQuery = shiftQuery.eq("department_id", unitId);
      }

      const { data: shiftRows, error: shiftError } = await shiftQuery;

      if (shiftError) {
        setErrorText(`Shifts error: ${shiftError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeShifts = (shiftRows as WorkShiftRow[]) ?? [];
      setShifts(safeShifts);

      const shiftIds = safeShifts.map((shift) => shift.id);

      if (shiftIds.length > 0) {
        const { data: schedules, error: scheduleError } = await supabase
          .from("work_employee_schedules")
          .select("id, company_id, user_id, shift_id, work_date")
          .in("shift_id", shiftIds)
          .eq("company_id", safeMembership.company_id);

        if (scheduleError) {
          setErrorText(`Schedules error: ${scheduleError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const safeSchedules = (schedules as WorkEmployeeScheduleRow[]) ?? [];
        setScheduleRows(safeSchedules);

        const userIds = [...new Set(safeSchedules.map((row) => row.user_id).filter(Boolean))];

        if (userIds.length > 0) {
          const { data: profileRows } = await supabase
            .from("profiles")
            .select("id, full_name")
            .in("id", userIds);

          const map: Record<string, ProfileRow> = {};
          ((profileRows as ProfileRow[]) ?? []).forEach((row) => {
            map[row.id] = row;
          });
          setProfilesById(map);
        } else {
          setProfilesById({});
        }
      } else {
        setScheduleRows([]);
        setProfilesById({});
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
  }, [unitId]);

  const filteredShifts = useMemo(() => {
    const q = search.trim().toLowerCase();

    return shifts.filter((shift) => {
      if (!q) return true;

      return (
        shiftLabel(shift).toLowerCase().includes(q) ||
        String(shift.shift_date || "")
          .toLowerCase()
          .includes(q) ||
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
  }, [shifts, search]);

  const activeCount = shifts.filter((shift) => shift.is_active !== false).length;
  const scheduledCount = [...new Set(scheduleRows.map((row) => row.shift_id))].length;

  const deleteShift = async (shift: WorkShiftRow) => {
    if (!canManageShifts) {
      Alert.alert("Not allowed", "You do not have permission to delete shifts.");
      return;
    }

    const linkedSchedules = scheduleRows.filter((row) => row.shift_id === shift.id);

    Alert.alert(
      "Delete Shift",
      linkedSchedules.length > 0
        ? `This shift has ${linkedSchedules.length} schedule assignment(s). Delete all of them too?`
        : "Are you sure you want to delete this shift?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              setDeletingShiftId(shift.id);

              if (linkedSchedules.length > 0) {
                const { error: scheduleDeleteError } = await supabase
                  .from("work_employee_schedules")
                  .delete()
                  .eq("shift_id", shift.id);

                if (scheduleDeleteError) {
                  setDeletingShiftId(null);
                  Alert.alert("Delete failed", scheduleDeleteError.message);
                  return;
                }
              }

              const { error: shiftDeleteError } = await supabase
                .from("work_shifts")
                .delete()
                .eq("id", shift.id);

              if (shiftDeleteError) {
                setDeletingShiftId(null);
                Alert.alert("Delete failed", shiftDeleteError.message);
                return;
              }

              setDeletingShiftId(null);
              await loadData();
              Alert.alert("Deleted", "Shift deleted successfully.");
            } catch (err: any) {
              setDeletingShiftId(null);
              Alert.alert("Error", err?.message || "Could not delete shift.");
            }
          },
        },
      ]
    );
  };

  const openCreateShift = () => {
    if (unitId) {
      router.push({
        pathname: "/company-stack/create-shift",
        params: { unitId },
      });
      return;
    }

    Alert.alert("Select a unit first", "Open this screen from a unit to create a unit shift.");
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>Loading shifts...</Text>
        </View>
      </SafeAreaView>
    );
  }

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
            else if (unitId) {
              router.replace({
                pathname: "/company-stack/unit/[unitId]",
                params: { unitId },
              });
            } else {
              router.replace("/company");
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
          Manager Shifts
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          View, assign, and manage shifts connected to this unit.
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
            TARGET
          </Text>

          <Text
            style={{
              color: "#fff",
              fontSize: 30,
              fontWeight: "900",
              marginBottom: 10,
            }}
          >
            {unit?.unit_name || "Company Shift View"}
          </Text>

          <Text style={{ color: "#e2e8f0", fontSize: 16, lineHeight: 24 }}>
            {unit
              ? `Hierarchy: ${unit.hierarchy_code || "None"}`
              : "Showing all company shifts"}
          </Text>

          <Text style={{ color: "#e2e8f0", fontSize: 16, lineHeight: 24 }}>
            Role: {viewerMembership?.role || "Unknown"}
          </Text>
        </View>

        <View style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
          <StatCard label="Total Shifts" value={String(shifts.length)} />
          <StatCard label="Active" value={String(activeCount)} color="#166534" />
          <StatCard label="Scheduled" value={String(scheduledCount)} color="#1d4ed8" />
        </View>

        <Card title="Search">
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by shift name, date, time, or notes"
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
            }}
          />
        </Card>

        <Pressable
          onPress={openCreateShift}
          disabled={!canManageShifts}
          style={{
            backgroundColor: canManageShifts ? "#081534" : "#94a3b8",
            borderRadius: 20,
            paddingVertical: 16,
            alignItems: "center",
            marginBottom: 16,
          }}
        >
          <Text style={{ color: "#fff", fontSize: 16, fontWeight: "900" }}>
            + Create Shift
          </Text>
        </Pressable>

        <Card title={`Shift List (${filteredShifts.length})`}>
          {filteredShifts.length === 0 ? (
            <Text style={{ fontSize: 16, color: "#6b7280" }}>
              No shifts found yet.
            </Text>
          ) : (
            filteredShifts.map((shift, index) => {
              const scheduledUsers = getScheduledUsersForShift(shift.id);

              return (
                <View
                  key={shift.id}
                  style={{
                    paddingVertical: 14,
                    borderBottomWidth: index === filteredShifts.length - 1 ? 0 : 1,
                    borderBottomColor: "#eef2f7",
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 12,
                      marginBottom: 8,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 18,
                          fontWeight: "900",
                          color: "#111827",
                          marginBottom: 6,
                        }}
                      >
                        {shiftLabel(shift)}
                      </Text>

                      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                        <Pill
                          text={shift.is_active === false ? "inactive" : "active"}
                          bg={shift.is_active === false ? "#f3f4f6" : "#dcfce7"}
                          color={shift.is_active === false ? "#475569" : "#166534"}
                        />
                        <Pill
                          text={shift.shift_date || "No date"}
                          bg="#eff6ff"
                          color="#1d4ed8"
                        />
                        <Pill
                          text={`${shift.start_time || "--"} - ${shift.end_time || "--"}`}
                          bg="#fff7ed"
                          color="#c2410c"
                        />
                      </View>
                    </View>
                  </View>

                  <Text style={{ fontSize: 15, color: "#374151", lineHeight: 24 }}>
                    Date: {formatDay(shift.shift_date)}
                  </Text>

                  <Text style={{ fontSize: 15, color: "#374151", lineHeight: 24 }}>
                    Break: {shift.break_minutes ?? 0} min
                  </Text>

                  <Text style={{ fontSize: 15, color: "#374151", lineHeight: 24 }}>
                    Scheduled Employees: {scheduledUsers.length}
                  </Text>

                  {!!shift.notes && (
                    <Text
                      style={{
                        fontSize: 15,
                        color: "#4b5563",
                        lineHeight: 22,
                        marginTop: 6,
                      }}
                    >
                      Notes: {shift.notes}
                    </Text>
                  )}

                  {scheduledUsers.length > 0 && (
                    <View
                      style={{
                        backgroundColor: "#f8fafc",
                        borderRadius: 16,
                        padding: 12,
                        borderWidth: 1,
                        borderColor: "#e5e7eb",
                        marginTop: 12,
                      }}
                    >
                      <Text
                        style={{
                          fontWeight: "800",
                          color: "#111827",
                          marginBottom: 8,
                        }}
                      >
                        Assigned Employees
                      </Text>

                      {scheduledUsers.map((row, idx) => (
                        <View
                          key={row.id}
                          style={{
                            paddingVertical: 8,
                            borderBottomWidth: idx === scheduledUsers.length - 1 ? 0 : 1,
                            borderBottomColor: "#e5e7eb",
                          }}
                        >
                          <Text style={{ color: "#111827", fontWeight: "800" }}>
                            {row.full_name}
                          </Text>
                          <Text style={{ color: "#6b7280", fontSize: 13, marginTop: 2 }}>
                            Work Date: {row.work_date}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      gap: 10,
                      marginTop: 14,
                    }}
                  >
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: "/company-stack/assign-shift",
                          params: {
                            shiftId: shift.id,
                            unitId: unit?.id || "",
                            shiftName: shiftLabel(shift),
                            workDate: shift.shift_date || "",
                          },
                        })
                      }
                      style={{
                        backgroundColor: "#081534",
                        borderRadius: 14,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                      }}
                    >
                      <Text style={{ color: "#fff", fontWeight: "900" }}>
                        Assign / Reassign
                      </Text>
                    </Pressable>

                    <Pressable
  onPress={() =>
    router.push({
      pathname: "/company-stack/edit-shift",
      params: { shiftId: shift.id },
    })
  }
  style={{
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  }}
>
  <Text style={{ fontWeight: "900" }}>Edit</Text>
</Pressable>

                    <Pressable
                      onPress={() => deleteShift(shift)}
                      disabled={deletingShiftId === shift.id || !canManageShifts}
                      style={{
                        backgroundColor: "#fff1f2",
                        borderWidth: 1,
                        borderColor: "#fda4af",
                        borderRadius: 14,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        opacity:
                          deletingShiftId === shift.id || !canManageShifts ? 0.6 : 1,
                      }}
                    >
                      {deletingShiftId === shift.id ? (
                        <ActivityIndicator />
                      ) : (
                        <Text style={{ color: "#be123c", fontWeight: "900" }}>
                          Delete
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </Card>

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
            <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
              {errorText}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}