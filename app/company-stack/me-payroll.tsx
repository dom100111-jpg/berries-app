import AsyncStorage from "@react-native-async-storage/async-storage";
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
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role?: string | null;
  member_status?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type WorkPaySettingsRow = {
  id: string;
  company_id: string;
  user_id: string;
  pay_type: "hourly" | "daily" | "monthly";
  hourly_rate?: number | null;
  daily_rate?: number | null;
  monthly_salary?: number | null;
  overtime_hourly_rate?: number | null;
  currency?: string | null;
  is_active?: boolean | null;
};

type AttendanceDayRow = {
  id: string;
  company_id: string;
  user_id: string;
  work_date: string;
  total_sessions?: number | null;
  total_minutes?: number | null;
  day_status?: string | null;
  review_status?: string | null;
};

type PayrollPeriodRow = {
  id: string;
  company_id: string;
  user_id: string;
  period_start: string;
  period_end: string;
  currency?: string | null;
  pay_type?: string | null;
  regular_minutes?: number | null;
  overtime_minutes?: number | null;
  working_days?: number | null;
  gross_pay?: number | null;
  overtime_pay?: number | null;
  deduction_pay?: number | null;
  bonus_pay?: number | null;
  net_pay?: number | null;
  payroll_status?: string | null;
  notes?: string | null;
};

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

function monthEnd() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10);
}

function minutesLabel(minutes: number) {
  const safe = Number(minutes || 0);
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m}m`;
}

function money(amount: number, currency = "TWD") {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(Number(amount || 0));
  } catch {
    return `${currency} ${Number(amount || 0).toFixed(2)}`;
  }
}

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
}: {
  label: string;
  value: string;
}) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#ffffff",
        borderRadius: 20,
        padding: 14,
        borderWidth: 1,
        borderColor: "#e5e7eb",
      }}
    >
      <Text style={{ fontSize: 20, fontWeight: "900", color: "#081534" }}>
        {value}
      </Text>
      <Text style={{ marginTop: 4, color: "#6b7280", fontWeight: "700" }}>
        {label}
      </Text>
    </View>
  );
}

export default function MePayrollScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [member, setMember] = useState<CompanyMemberRow | null>(null);
  const [paySettings, setPaySettings] = useState<WorkPaySettingsRow | null>(null);
  const [payrollPeriod, setPayrollPeriod] = useState<PayrollPeriodRow | null>(null);
  const [attendanceDays, setAttendanceDays] = useState<AttendanceDayRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const periodStart = useMemo(() => monthStart(), []);
  const periodEnd = useMemo(() => monthEnd(), []);

  const totalMinutes = attendanceDays.reduce(
    (sum, day) => sum + Number(day.total_minutes || 0),
    0
  );

  const totalSessions = attendanceDays.reduce(
    (sum, day) => sum + Number(day.total_sessions || 0),
    0
  );

  const workedDays = attendanceDays.filter(
    (day) => Number(day.total_minutes || 0) > 0
  ).length;

  const currency = payrollPeriod?.currency || paySettings?.currency || "TWD";

  const calculatedRegularMinutes = Math.min(totalMinutes, workedDays * 480);
  const calculatedOvertimeMinutes = Math.max(totalMinutes - workedDays * 480, 0);

  const calculatedPay = useMemo(() => {
    if (!paySettings) return 0;

    if (paySettings.pay_type === "hourly") {
      const regularPay =
        (calculatedRegularMinutes / 60) * Number(paySettings.hourly_rate || 0);
      const overtimeRate =
        Number(paySettings.overtime_hourly_rate || 0) > 0
          ? Number(paySettings.overtime_hourly_rate || 0)
          : Number(paySettings.hourly_rate || 0);

      const overtimePay = (calculatedOvertimeMinutes / 60) * overtimeRate;
      return regularPay + overtimePay;
    }

    if (paySettings.pay_type === "daily") {
      const basePay = workedDays * Number(paySettings.daily_rate || 0);
      const overtimePay =
        (calculatedOvertimeMinutes / 60) *
        Number(paySettings.overtime_hourly_rate || 0);
      return basePay + overtimePay;
    }

    if (paySettings.pay_type === "monthly") {
      const overtimePay =
        (calculatedOvertimeMinutes / 60) *
        Number(paySettings.overtime_hourly_rate || 0);
      return Number(paySettings.monthly_salary || 0) + overtimePay;
    }

    return 0;
  }, [paySettings, calculatedRegularMinutes, calculatedOvertimeMinutes, workedDays]);

  const displayNetPay =
    payrollPeriod?.net_pay !== null && payrollPeriod?.net_pay !== undefined
      ? Number(payrollPeriod.net_pay || 0)
      : calculatedPay;

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id;
      if (!uid) {
        router.replace("/auth/login");
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const { data: profileRow } = await supabase
        .from("profiles")
        .select("id, full_name")
        .eq("id", uid)
        .limit(1)
        .maybeSingle();

      setProfile(profileRow ?? null);

      let memberQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active");

      if (savedCompanyId) {
        memberQuery = memberQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRow, error: memberError } = await memberQuery
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!memberRow) throw new Error("No active company membership found.");

      setMember(memberRow as CompanyMemberRow);
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, memberRow.company_id);

      const { data: payRow, error: payError } = await supabase
        .from("work_pay_settings")
        .select(
          "id, company_id, user_id, pay_type, hourly_rate, daily_rate, monthly_salary, overtime_hourly_rate, currency, is_active"
        )
        .eq("company_id", memberRow.company_id)
        .eq("user_id", uid)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();

      if (payError) throw payError;
      setPaySettings(payRow ?? null);

      const { data: payrollRow, error: payrollError } = await supabase
        .from("work_payroll_periods")
        .select(
          "id, company_id, user_id, period_start, period_end, currency, pay_type, regular_minutes, overtime_minutes, working_days, gross_pay, overtime_pay, deduction_pay, bonus_pay, net_pay, payroll_status, notes"
        )
        .eq("company_id", memberRow.company_id)
        .eq("user_id", uid)
        .eq("period_start", periodStart)
        .eq("period_end", periodEnd)
        .limit(1)
        .maybeSingle();

      if (payrollError) throw payrollError;
      setPayrollPeriod(payrollRow ?? null);

      const { data: attendanceRows, error: attendanceError } = await supabase
        .from("work_attendance_days")
        .select(
          "id, company_id, user_id, work_date, total_sessions, total_minutes, day_status, review_status"
        )
        .eq("company_id", memberRow.company_id)
        .eq("user_id", uid)
        .gte("work_date", periodStart)
        .lte("work_date", periodEnd)
        .order("work_date", { ascending: false });

      if (attendanceError) throw attendanceError;
      setAttendanceDays((attendanceRows || []) as AttendanceDayRow[]);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load payroll.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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
            else router.replace("/company/main");
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 14,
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
          My Payroll
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Your monthly payroll is calculated from your clock attendance and pay settings.
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading payroll...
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
                CURRENT PERIOD
              </Text>

              <Text
                style={{
                  color: "#fff",
                  fontSize: 32,
                  fontWeight: "900",
                  marginBottom: 8,
                }}
              >
                {money(displayNetPay, currency)}
              </Text>

              <Text style={{ color: "#dbeafe", fontSize: 15, lineHeight: 23 }}>
                {profile?.full_name || "Employee"}
              </Text>

              <Text style={{ color: "#dbeafe", fontSize: 14, lineHeight: 22, marginTop: 6 }}>
                {periodStart} → {periodEnd}
              </Text>

              <Text style={{ color: "#dbeafe", fontSize: 14, lineHeight: 22, marginTop: 6 }}>
                Status: {payrollPeriod?.payroll_status || "draft estimate"}
              </Text>
            </View>

            <View style={{ flexDirection: "row", gap: 10, marginBottom: 16 }}>
              <MiniStat label="Worked Days" value={String(workedDays)} />
              <MiniStat label="Total Time" value={minutesLabel(totalMinutes)} />
            </View>

            <View style={{ flexDirection: "row", gap: 10, marginBottom: 16 }}>
              <MiniStat label="Sessions" value={String(totalSessions)} />
              <MiniStat label="Pay Type" value={paySettings?.pay_type || "--"} />
            </View>

            <SectionCard title="Pay Settings">
              {!paySettings ? (
                <Text style={{ color: "#b45309", lineHeight: 22, fontWeight: "800" }}>
                  No pay settings found yet. HR / payroll admin must set your pay first.
                </Text>
              ) : (
                <>
                  <Text style={line}>Currency: {currency}</Text>
                  <Text style={line}>Pay Type: {paySettings.pay_type}</Text>
                  <Text style={line}>
                    Hourly Rate: {money(Number(paySettings.hourly_rate || 0), currency)}
                  </Text>
                  <Text style={line}>
                    Daily Rate: {money(Number(paySettings.daily_rate || 0), currency)}
                  </Text>
                  <Text style={line}>
                    Monthly Salary: {money(Number(paySettings.monthly_salary || 0), currency)}
                  </Text>
                  <Text style={line}>
                    Overtime Rate:{" "}
                    {money(Number(paySettings.overtime_hourly_rate || 0), currency)}
                  </Text>
                </>
              )}
            </SectionCard>

            <SectionCard title="Payroll Breakdown">
              <Text style={line}>
                Regular Time:{" "}
                {minutesLabel(
                  Number(payrollPeriod?.regular_minutes ?? calculatedRegularMinutes)
                )}
              </Text>
              <Text style={line}>
                Overtime:{" "}
                {minutesLabel(
                  Number(payrollPeriod?.overtime_minutes ?? calculatedOvertimeMinutes)
                )}
              </Text>
              <Text style={line}>
                Gross Pay:{" "}
                {money(Number(payrollPeriod?.gross_pay ?? calculatedPay), currency)}
              </Text>
              <Text style={line}>
                Overtime Pay: {money(Number(payrollPeriod?.overtime_pay || 0), currency)}
              </Text>
              <Text style={line}>
                Bonus: {money(Number(payrollPeriod?.bonus_pay || 0), currency)}
              </Text>
              <Text style={line}>
                Deductions: {money(Number(payrollPeriod?.deduction_pay || 0), currency)}
              </Text>
              <Text style={{ ...line, fontWeight: "900", color: "#081534" }}>
                Net Pay: {money(displayNetPay, currency)}
              </Text>
            </SectionCard>

            <SectionCard title={`Attendance Days (${attendanceDays.length})`}>
              {attendanceDays.length === 0 ? (
                <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                  No attendance found for this payroll period yet.
                </Text>
              ) : (
                attendanceDays.map((day, index) => (
                  <View
                    key={day.id}
                    style={{
                      paddingVertical: 12,
                      borderBottomWidth: index === attendanceDays.length - 1 ? 0 : 1,
                      borderBottomColor: "#eef2f7",
                    }}
                  >
                    <Text style={{ fontSize: 16, fontWeight: "900", color: "#111827" }}>
                      {day.work_date}
                    </Text>
                    <Text style={smallLine}>Time: {minutesLabel(day.total_minutes || 0)}</Text>
                    <Text style={smallLine}>Sessions: {day.total_sessions || 0}</Text>
                    <Text style={smallLine}>
                      Review: {day.review_status || "pending"}
                    </Text>
                  </View>
                ))
              )}
            </SectionCard>

            <Pressable
              onPress={() => router.push("/company-stack/me-payslips")}
              style={{
                backgroundColor: "#081534",
                borderRadius: 18,
                minHeight: 54,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>
                Open My Payslips
              </Text>
            </Pressable>

            {!!errorText && (
              <View
                style={{
                  marginTop: 16,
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
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const line = {
  color: "#374151",
  fontSize: 15,
  lineHeight: 25,
  fontWeight: "700" as const,
};

const smallLine = {
  color: "#64748b",
  fontSize: 13,
  lineHeight: 22,
  fontWeight: "700" as const,
};