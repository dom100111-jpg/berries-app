import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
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

type PayrollDetail = {
  work_date: string;
  total_minutes: number;
  total_sessions: number;
  first_clock_in_at?: string | null;
  last_clock_out_at?: string | null;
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
  paid_days?: number | null;
  unpaid_days?: number | null;
  gross_pay?: number | null;
  overtime_pay?: number | null;
  bonus_pay?: number | null;
  deduction_pay?: number | null;
  net_pay?: number | null;
  payroll_status?: string | null;
  notes?: string | null;
};

type PayrollAdjustmentRow = {
  id: string;
  adjustment_type: "addition" | "deduction";
  label?: string | null;
  category?: string | null;
  reason?: string | null;
  amount: number;
  currency?: string | null;
  status?: string | null;
};

function getMonthStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
}

function getMonthEnd() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
}

function formatHours(minutes?: number | null) {
  const safe = Number(minutes || 0);
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m}m`;
}

function formatMoney(amount: number, currency = "TWD") {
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

function MiniRow({
  label,
  value,
  strong = false,
  color,
}: {
  label: string;
  value: string;
  strong?: boolean;
  color?: string;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: "#e5e7eb",
      }}
    >
      <Text style={{ flex: 1, color: "#64748b", fontWeight: "800" }}>
        {label}
      </Text>
      <Text
        style={{
          flex: 1,
          textAlign: "right",
          color: color || (strong ? "#081534" : "#111827"),
          fontWeight: strong ? "900" : "800",
        }}
      >
        {value}
      </Text>
    </View>
  );
}

export default function EmployeePayrollScreen() {
  const params = useLocalSearchParams<{ userId?: string }>();
  const userId = String(params.userId || "");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [employeeName, setEmployeeName] = useState("Employee");
  const [payrollPeriod, setPayrollPeriod] = useState<PayrollPeriodRow | null>(null);
  const [adjustments, setAdjustments] = useState<PayrollAdjustmentRow[]>([]);
  const [rows, setRows] = useState<PayrollDetail[]>([]);
  const [errorText, setErrorText] = useState("");

  const periodStart = useMemo(() => getMonthStart(), []);
  const periodEnd = useMemo(() => getMonthEnd(), []);

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        router.replace("/auth/login");
        return;
      }

      const { data: managerMember, error: managerError } = await supabase
        .from("company_members")
        .select("company_id")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (managerError) throw managerError;
      if (!managerMember?.company_id) throw new Error("No active company found.");

      const companyId = managerMember.company_id;

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", userId)
        .limit(1)
        .maybeSingle();

      setEmployeeName(profile?.full_name || "Employee");

      const { data: payrollRow, error: payrollError } = await supabase
        .from("work_payroll_periods")
        .select("*")
        .eq("company_id", companyId)
        .eq("user_id", userId)
        .eq("period_start", periodStart)
        .eq("period_end", periodEnd)
        .limit(1)
        .maybeSingle();

      if (payrollError) throw payrollError;

      setPayrollPeriod((payrollRow as PayrollPeriodRow) || null);

      const { data: adjustmentRows, error: adjustmentError } = await supabase
        .from("work_payroll_adjustments")
        .select("id, adjustment_type, label, category, reason, amount, currency, status")
        .eq("company_id", companyId)
        .eq("user_id", userId)
        .eq("period_start", periodStart)
        .eq("period_end", periodEnd)
        .in("status", ["pending", "applied"])
        .order("created_at", { ascending: false });

      if (adjustmentError) throw adjustmentError;

      setAdjustments((adjustmentRows || []) as PayrollAdjustmentRow[]);

      const { data: attendance, error: attendanceError } = await supabase
        .from("work_attendance_days")
        .select("work_date, total_minutes, total_sessions, first_clock_in_at, last_clock_out_at")
        .eq("company_id", companyId)
        .eq("user_id", userId)
        .gte("work_date", periodStart)
        .lte("work_date", periodEnd)
        .order("work_date", { ascending: false });

      if (attendanceError) throw attendanceError;

      setRows((attendance || []) as PayrollDetail[]);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load employee payroll.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [userId]);

  const currency = payrollPeriod?.currency || adjustments[0]?.currency || "TWD";
  const totalMinutes = rows.reduce((sum, row) => sum + Number(row.total_minutes || 0), 0);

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
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
      >
        <Pressable onPress={() => router.back()} style={{ marginBottom: 14 }}>
          <Text style={{ fontWeight: "900", color: "#081534" }}>← Back</Text>
        </Pressable>

        <Text style={{ fontSize: 30, fontWeight: "900", color: "#081534" }}>
          Employee Payroll
        </Text>

        <Text style={{ color: "#6b7280", marginTop: 4, marginBottom: 16 }}>
          {employeeName}
        </Text>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} />
        ) : (
          <>
            {!!errorText ? (
              <Text style={{ color: "red", marginBottom: 12 }}>{errorText}</Text>
            ) : null}

            {!payrollPeriod ? (
              <View
                style={{
                  backgroundColor: "#fff7ed",
                  borderColor: "#fed7aa",
                  borderWidth: 1,
                  borderRadius: 18,
                  padding: 16,
                  marginBottom: 16,
                }}
              >
                <Text style={{ color: "#92400e", fontWeight: "900" }}>
                  No generated payroll yet.
                </Text>
                <Text style={{ color: "#92400e", marginTop: 6, lineHeight: 20 }}>
                  Generate payroll first. This screen no longer calculates salary by itself.
                </Text>
              </View>
            ) : (
              <>
                <View
                  style={{
                    backgroundColor: "#081534",
                    borderRadius: 22,
                    padding: 18,
                    marginBottom: 16,
                  }}
                >
                  <Text style={{ color: "#cbd5e1", fontWeight: "900", marginBottom: 8 }}>
                    GENERATED NET PAY
                  </Text>

                  <Text style={{ color: "#fff", fontSize: 28, fontWeight: "900" }}>
                    {formatMoney(Number(payrollPeriod.net_pay || 0), currency)}
                  </Text>

                  <Text style={{ color: "#dbeafe", marginTop: 8 }}>
                    Period: {payrollPeriod.period_start} → {payrollPeriod.period_end}
                  </Text>

                  <Text style={{ color: "#dbeafe", marginTop: 4 }}>
                    Status: {payrollPeriod.payroll_status || "draft"}
                  </Text>

                  <Text style={{ color: "#dbeafe", marginTop: 4 }}>
                    Pay Type: {payrollPeriod.pay_type || "--"}
                  </Text>
                </View>

                <View
                  style={{
                    backgroundColor: "#fff",
                    borderRadius: 20,
                    padding: 16,
                    marginBottom: 16,
                    borderWidth: 1,
                    borderColor: "#e5e7eb",
                  }}
                >
                  <Text style={{ fontSize: 18, fontWeight: "900", marginBottom: 10 }}>
                    Generated Payroll Breakdown
                  </Text>

                  <MiniRow
                    label="Gross Pay"
                    value={formatMoney(Number(payrollPeriod.gross_pay || 0), currency)}
                  />
                  <MiniRow
                    label="Overtime Pay"
                    value={formatMoney(Number(payrollPeriod.overtime_pay || 0), currency)}
                  />

                  {adjustments.map((item) => {
                    const isDeduction = item.adjustment_type === "deduction";
                    const label = item.label || item.category || item.reason || item.adjustment_type;

                    return (
                      <MiniRow
                        key={item.id}
                        label={label}
                        value={`${isDeduction ? "-" : "+"}${formatMoney(
                          Math.abs(Number(item.amount || 0)),
                          item.currency || currency
                        )}`}
                        color={isDeduction ? "#dc2626" : "#16a34a"}
                      />
                    );
                  })}

                  <MiniRow
                    label="Total Additions"
                    value={formatMoney(Number(payrollPeriod.bonus_pay || 0), currency)}
                    color="#16a34a"
                  />
                  <MiniRow
                    label="Total Deductions"
                    value={formatMoney(Number(payrollPeriod.deduction_pay || 0), currency)}
                    color="#dc2626"
                  />
                  <MiniRow
                    label="Net Pay"
                    value={formatMoney(Number(payrollPeriod.net_pay || 0), currency)}
                    strong
                  />
                </View>

                {!!payrollPeriod.notes ? (
                  <View
                    style={{
                      backgroundColor: "#fff",
                      borderRadius: 20,
                      padding: 16,
                      marginBottom: 16,
                      borderWidth: 1,
                      borderColor: "#e5e7eb",
                    }}
                  >
                    <Text style={{ fontSize: 18, fontWeight: "900", marginBottom: 10 }}>
                      Payroll Notes
                    </Text>
                    <Text style={{ color: "#374151", lineHeight: 22 }}>
                      {payrollPeriod.notes}
                    </Text>
                  </View>
                ) : null}
              </>
            )}

            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: 20,
                padding: 16,
                marginBottom: 16,
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: "900", marginBottom: 10 }}>
                Attendance Used This Month
              </Text>

              <MiniRow label="Total Time" value={formatHours(totalMinutes)} />
              <MiniRow label="Attendance Days" value={String(rows.length)} />
            </View>

            {rows.length === 0 ? (
              <Text style={{ color: "#6b7280" }}>No attendance data this month.</Text>
            ) : (
              rows.map((row) => (
                <View
                  key={row.work_date}
                  style={{
                    backgroundColor: "#fff",
                    borderRadius: 18,
                    padding: 14,
                    marginBottom: 10,
                    borderWidth: 1,
                    borderColor: "#e5e7eb",
                  }}
                >
                  <Text style={{ fontWeight: "900", fontSize: 16 }}>
                    {row.work_date}
                  </Text>
                  <Text style={{ marginTop: 4 }}>Time: {formatHours(row.total_minutes)}</Text>
                  <Text>Sessions: {row.total_sessions}</Text>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}