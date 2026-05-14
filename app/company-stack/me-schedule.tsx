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

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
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
  created_at?: string | null;
  updated_at?: string | null;
  shift?: WorkShiftRow | null;
};

type WorkAttendanceDayRow = {
  id: string;
  user_id: string;
  company_id: string;
  work_date: string;
  total_sessions: number;
  total_minutes: number;
  first_clock_in_at: string | null;
  last_clock_out_at: string | null;
  day_status: string;
  review_status: string;
  notes: string | null;
};

const DEFAULT_EARLY_CLOCK_IN_MINUTES = 30;
const DEFAULT_LATE_GRACE_MINUTES = 10;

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

function MiniStat({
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
        backgroundColor: "#ffffff",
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

function Badge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "blue" | "green" | "yellow" | "dark" | "red";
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

export default function MeScheduleScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [companyMember, setCompanyMember] = useState<CompanyMemberRow | null>(null);
  const [schedules, setSchedules] = useState<WorkEmployeeScheduleRow[]>([]);
  const [attendanceDays, setAttendanceDays] = useState<WorkAttendanceDayRow[]>([]);

  const todayDate = useMemo(() => {
    return new Date().toISOString().slice(0, 10);
  }, []);

  const parseShiftDateTime = (workDate: string, timeValue?: string | null) => {
    if (!workDate || !timeValue) return null;

    const safeTime = String(timeValue).slice(0, 5);
    const value = new Date(`${workDate}T${safeTime}:00`);

    if (Number.isNaN(value.getTime())) return null;
    return value;
  };

  const timeToMinutes = (value: string | null | undefined) => {
    if (!value) return null;

    const safe = String(value).trim().slice(0, 5);
    const [h, m] = safe.split(":").map(Number);

    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  };

  const minutesToClockLabel = (minutes: number | null) => {
    if (minutes === null) return "--";

    const safeMinutes = minutes < 0 ? 0 : minutes;
    const h = Math.floor(safeMinutes / 60);
    const m = safeMinutes % 60;

    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  };

  const formatDayLabel = (workDate: string) => {
    try {
      const date = new Date(`${workDate}T00:00:00`);
      return date.toLocaleDateString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
    } catch {
      return workDate;
    }
  };

  const formatShiftWindow = (schedule: WorkEmployeeScheduleRow) => {
    const start = schedule.shift?.start_time || "--";
    const end = schedule.shift?.end_time || "--";
    return `${start} - ${end}`;
  };

  const getShiftLabel = (schedule: WorkEmployeeScheduleRow) => {
    return (
      schedule.shift?.name ||
      schedule.shift?.title ||
      `Shift ${schedule.shift?.start_time || "--"} - ${schedule.shift?.end_time || "--"}`
    );
  };

  const getAttendanceForDate = (workDate: string) => {
    return attendanceDays.find((d) => d.work_date === workDate) || null;
  };

  const getClockRuleSummary = (schedule: WorkEmployeeScheduleRow) => {
    const startMinutes = timeToMinutes(schedule.shift?.start_time);

    if (startMinutes === null) {
      return {
        allowedFrom: "--",
        shiftStart: "--",
        earlyAllowance: DEFAULT_EARLY_CLOCK_IN_MINUTES,
        lateGrace: DEFAULT_LATE_GRACE_MINUTES,
      };
    }

    return {
      allowedFrom: minutesToClockLabel(startMinutes - DEFAULT_EARLY_CLOCK_IN_MINUTES),
      shiftStart: minutesToClockLabel(startMinutes),
      earlyAllowance: DEFAULT_EARLY_CLOCK_IN_MINUTES,
      lateGrace: DEFAULT_LATE_GRACE_MINUTES,
    };
  };

  const getScheduleStatus = (schedule: WorkEmployeeScheduleRow) => {
    const attendance = getAttendanceForDate(schedule.work_date);

    if (attendance?.total_sessions && attendance.total_sessions > 0) {
      if (attendance.last_clock_out_at) return "completed";
      return "clocked_in";
    }

    const start = parseShiftDateTime(schedule.work_date, schedule.shift?.start_time);
    const end = parseShiftDateTime(schedule.work_date, schedule.shift?.end_time);
    const now = new Date();

    if (schedule.work_date < todayDate) return "missed";
    if (schedule.work_date > todayDate) return "upcoming";

    if (start && now < start) return "today_upcoming";
    if (start && end && now >= start && now <= end) return "due_now";
    if (end && now > end) return "not_clocked";
    return "today";
  };

  const getStatusTone = (
    status: string
  ): "neutral" | "blue" | "green" | "yellow" | "dark" | "red" => {
    if (status === "completed") return "green";
    if (status === "clocked_in") return "blue";
    if (status === "due_now") return "dark";
    if (status === "missed" || status === "not_clocked") return "red";
    if (status === "today_upcoming" || status === "upcoming") return "yellow";
    return "neutral";
  };

  const getStatusLabel = (status: string) => {
    if (status === "completed") return "Completed";
    if (status === "clocked_in") return "Clocked In";
    if (status === "due_now") return "Shift Running";
    if (status === "missed") return "Missed";
    if (status === "not_clocked") return "Not Clocked";
    if (status === "today_upcoming") return "Today";
    if (status === "upcoming") return "Upcoming";
    return "Scheduled";
  };

  const loadData = async () => {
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

      const { data: profileRow } = await supabase
        .from("profiles")
        .select("id, full_name")
        .eq("id", uid)
        .limit(1)
        .maybeSingle();

      setProfile((profileRow as ProfileRow) ?? null);

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) {
        setErrorText(`Company membership error: ${memberError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!memberRow) {
        setErrorText("No active company membership found for this user.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMember = memberRow as CompanyMemberRow;
      setCompanyMember(safeMember);

      const today = new Date();
      const startDate = new Date(today);
      startDate.setDate(today.getDate() - 14);

      const endDate = new Date(today);
      endDate.setDate(today.getDate() + 21);

      const startDateText = startDate.toISOString().slice(0, 10);
      const endDateText = endDate.toISOString().slice(0, 10);

      const { data: scheduleRows, error: scheduleError } = await supabase
        .from("work_employee_schedules")
        .select(`
          id,
          company_id,
          user_id,
          shift_id,
          work_date,
          created_at,
          updated_at,
          shift:work_shifts (
            id,
            company_id,
            department_id,
            worker_user_id,
            shift_date,
            title,
            notes,
            pdf_url,
            created_by,
            created_at,
            updated_at,
            name,
            start_time,
            end_time,
            break_minutes,
            is_active
          )
        `)
        .eq("company_id", safeMember.company_id)
        .eq("user_id", uid)
        .gte("work_date", startDateText)
        .lte("work_date", endDateText)
        .order("work_date", { ascending: true })
        .order("created_at", { ascending: true });

      if (scheduleError) {
        setErrorText(`Schedule error: ${scheduleError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const rawSchedules = (scheduleRows ?? []) as any[];

      const safeSchedules: WorkEmployeeScheduleRow[] = rawSchedules.map((row) => {
        const rawShift = Array.isArray(row.shift) ? row.shift[0] ?? null : row.shift ?? null;

        return {
          id: row.id,
          company_id: row.company_id,
          user_id: row.user_id,
          shift_id: row.shift_id,
          work_date: row.work_date,
          created_at: row.created_at ?? null,
          updated_at: row.updated_at ?? null,
          shift: rawShift
            ? {
                id: rawShift.id,
                company_id: rawShift.company_id,
                department_id: rawShift.department_id ?? null,
                worker_user_id: rawShift.worker_user_id ?? null,
                shift_date: rawShift.shift_date ?? null,
                title: rawShift.title ?? null,
                notes: rawShift.notes ?? null,
                pdf_url: rawShift.pdf_url ?? null,
                created_by: rawShift.created_by ?? null,
                created_at: rawShift.created_at ?? null,
                updated_at: rawShift.updated_at ?? null,
                name: rawShift.name ?? null,
                start_time: rawShift.start_time ?? null,
                end_time: rawShift.end_time ?? null,
                break_minutes: rawShift.break_minutes ?? null,
                is_active: rawShift.is_active ?? null,
              }
            : null,
        };
      });

      setSchedules(safeSchedules);

      const { data: dayRows, error: dayError } = await supabase
        .from("work_attendance_days")
        .select(
          "id, user_id, company_id, work_date, total_sessions, total_minutes, first_clock_in_at, last_clock_out_at, day_status, review_status, notes"
        )
        .eq("company_id", safeMember.company_id)
        .eq("user_id", uid)
        .gte("work_date", startDateText)
        .lte("work_date", endDateText)
        .order("work_date", { ascending: true });

      if (dayError) {
        setErrorText(`Attendance error: ${dayError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setAttendanceDays((dayRows as WorkAttendanceDayRow[]) ?? []);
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

  const todaySchedules = useMemo(
    () => schedules.filter((item) => item.work_date === todayDate),
    [schedules, todayDate]
  );

  const upcomingSchedules = useMemo(
    () => schedules.filter((item) => item.work_date > todayDate),
    [schedules, todayDate]
  );

  const pastSchedules = useMemo(
    () => schedules.filter((item) => item.work_date < todayDate),
    [schedules, todayDate]
  );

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
          My Schedule
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          My real work dates connected to shift assignment and smart clock.
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading my schedule...
            </Text>
          </View>
        ) : (
          <>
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
                SCHEDULE OVERVIEW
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
                Role: {companyMember?.role || "Unknown"}
              </Text>

              <Text
                style={{
                  color: "#dbeafe",
                  fontSize: 14,
                  lineHeight: 22,
                  marginTop: 8,
                }}
              >
                Today: {todaySchedules.length} shift{todaySchedules.length === 1 ? "" : "s"}
              </Text>
            </View>

            <View style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
              <MiniStat label="Today" value={String(todaySchedules.length)} />
              <MiniStat
                label="Upcoming"
                value={String(upcomingSchedules.length)}
                color="#1d4ed8"
              />
              <MiniStat
                label="Past"
                value={String(pastSchedules.length)}
                color="#b45309"
              />
            </View>

            <SectionCard title={`Today (${todaySchedules.length})`}>
              {todaySchedules.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No work scheduled for today.
                </Text>
              ) : (
                todaySchedules.map((schedule) => {
                  const status = getScheduleStatus(schedule);
                  const rule = getClockRuleSummary(schedule);
                  const attendance = getAttendanceForDate(schedule.work_date);

                  return (
                    <View
                      key={schedule.id}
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
                          fontSize: 18,
                          fontWeight: "900",
                          color: "#111827",
                          marginBottom: 8,
                        }}
                      >
                        {getShiftLabel(schedule)}
                      </Text>

                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          marginBottom: 8,
                        }}
                      >
                        <Badge label={getStatusLabel(status)} tone={getStatusTone(status)} />
                        <Badge
                          label={`Break ${schedule.shift?.break_minutes ?? 0} min`}
                          tone="neutral"
                        />
                        {attendance?.total_sessions ? (
                          <Badge
                            label={`${attendance.total_sessions} session${
                              attendance.total_sessions === 1 ? "" : "s"
                            }`}
                            tone="green"
                          />
                        ) : null}
                      </View>

                      <Text style={{ color: "#374151", lineHeight: 24 }}>
                        Date: {formatDayLabel(schedule.work_date)}
                      </Text>

                      <Text style={{ color: "#374151", lineHeight: 24 }}>
                        Time: {formatShiftWindow(schedule)}
                      </Text>

                      <Text style={{ color: "#374151", lineHeight: 24 }}>
                        Department ID: {schedule.shift?.department_id || "None"}
                      </Text>

                      <Text style={{ color: "#374151", lineHeight: 24, marginTop: 8 }}>
                        Earliest Clock-In: {rule.allowedFrom}
                      </Text>

                      <Text style={{ color: "#374151", lineHeight: 24 }}>
                        Shift Start: {rule.shiftStart}
                      </Text>

                      <Text style={{ color: "#374151", lineHeight: 24 }}>
                        Early Allowance: {rule.earlyAllowance} min
                      </Text>

                      <Text style={{ color: "#374151", lineHeight: 24 }}>
                        Late Grace: {rule.lateGrace} min
                      </Text>

                      <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
                        <Pressable
                          onPress={() => router.push("/company-stack/me-clock")}
                          style={{
                            backgroundColor: "#081534",
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            borderRadius: 14,
                          }}
                        >
                          <Text style={{ color: "#fff", fontWeight: "800" }}>
                            Open Clock
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => router.push("/company-stack/me-shifts")}
                          style={{
                            backgroundColor: "#fff",
                            borderWidth: 1,
                            borderColor: "#d1d5db",
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            borderRadius: 14,
                          }}
                        >
                          <Text style={{ color: "#111827", fontWeight: "800" }}>
                            Open Shifts
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </SectionCard>

            <SectionCard title={`Upcoming Schedule (${upcomingSchedules.length})`}>
              {upcomingSchedules.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No upcoming schedule yet.
                </Text>
              ) : (
                upcomingSchedules.map((schedule, index) => {
                  const status = getScheduleStatus(schedule);
                  const rule = getClockRuleSummary(schedule);

                  return (
                    <View
                      key={schedule.id}
                      style={{
                        paddingVertical: 14,
                        borderBottomWidth: index === upcomingSchedules.length - 1 ? 0 : 1,
                        borderBottomColor: "#eef2f7",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 17,
                          fontWeight: "800",
                          color: "#111827",
                          marginBottom: 6,
                        }}
                      >
                        {getShiftLabel(schedule)}
                      </Text>

                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          marginBottom: 4,
                        }}
                      >
                        <Badge label={getStatusLabel(status)} tone={getStatusTone(status)} />
                      </View>

                      <Text style={{ color: "#374151", lineHeight: 24 }}>
                        {formatDayLabel(schedule.work_date)} • {formatShiftWindow(schedule)}
                      </Text>

                      <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                        Clock-in opens at {rule.allowedFrom}
                      </Text>
                    </View>
                  );
                })
              )}
            </SectionCard>

            <SectionCard title={`Past Schedule (${pastSchedules.length})`}>
              {pastSchedules.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No past schedule yet.
                </Text>
              ) : (
                pastSchedules
                  .slice()
                  .reverse()
                  .map((schedule, index, arr) => {
                    const status = getScheduleStatus(schedule);
                    const attendance = getAttendanceForDate(schedule.work_date);

                    return (
                      <View
                        key={schedule.id}
                        style={{
                          paddingVertical: 14,
                          borderBottomWidth: index === arr.length - 1 ? 0 : 1,
                          borderBottomColor: "#eef2f7",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 17,
                            fontWeight: "800",
                            color: "#111827",
                            marginBottom: 6,
                          }}
                        >
                          {getShiftLabel(schedule)}
                        </Text>

                        <View
                          style={{
                            flexDirection: "row",
                            flexWrap: "wrap",
                            marginBottom: 4,
                          }}
                        >
                          <Badge label={getStatusLabel(status)} tone={getStatusTone(status)} />
                          {attendance?.total_sessions ? (
                            <Badge
                              label={`${attendance.total_sessions} session${
                                attendance.total_sessions === 1 ? "" : "s"
                              }`}
                              tone="green"
                            />
                          ) : null}
                        </View>

                        <Text style={{ color: "#374151", lineHeight: 24 }}>
                          {formatDayLabel(schedule.work_date)} • {formatShiftWindow(schedule)}
                        </Text>

                        {attendance ? (
                          <>
                            <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                              Total Time: {Math.floor((attendance.total_minutes || 0) / 60)}h{" "}
                              {(attendance.total_minutes || 0) % 60}m
                            </Text>
                            <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                              Review: {attendance.review_status || "pending"}
                            </Text>
                          </>
                        ) : (
                          <Text style={{ color: "#b45309", lineHeight: 22 }}>
                            No clock record found for this shift date.
                          </Text>
                        )}
                      </View>
                    );
                  })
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