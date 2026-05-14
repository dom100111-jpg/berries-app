import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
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
import { supabase } from "../../src/lib/supabase";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import * as MailComposer from "expo-mail-composer";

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
  email?: string | null;
};

type CompanyRow = {
  id: string;
  name?: string | null;
  company_name?: string | null;
  logo_url?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  registration_number?: string | null;
  tax_number?: string | null;
};

type FinanceSettingsRow = {
  id?: string;
  company_id?: string;
  default_currency?: string | null;
  currency?: string | null;
  tax_label?: string | null;
  tax_rate?: number | null;
  deduction_label?: string | null;
  deduction_rate?: number | null;
  bonus_label?: string | null;
  payslip_footer?: string | null;
  finance_notes?: string | null;
};

type PaySettingRow = {
  id: string;
  company_id: string;
  user_id: string;
  pay_type?: string | null;
  currency?: string | null;
  hourly_rate?: number | null;
  daily_rate?: number | null;
  monthly_salary?: number | null;
  overtime_hourly_rate?: number | null;
  is_active?: boolean | null;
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
  created_at?: string | null;
};

type AttendanceDayRow = {
  id: string;
  work_date: string;
  total_minutes?: number | null;
  total_sessions?: number | null;
  review_status?: string | null;
};

type PayrollAdjustmentRow = {
  id: string;
  company_id: string;
  user_id: string;
  period_start: string;
  period_end: string;
  adjustment_type: "addition" | "deduction";
  category?: string | null;
  label?: string | null;
  reason?: string | null;
  amount: number;
  currency?: string | null;
  status?: string | null;
};

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

function monthEnd() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10);
}

function cleanFileName(value: string) {
  return String(value || "employee")
    .trim()
    .replace(/[^a-zA-Z0-9-_]/g, "-")
    .replace(/-+/g, "-");
}

function minutesLabel(minutes?: number | null) {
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

function statusColor(status?: string | null) {
  const safe = String(status || "").toLowerCase();

  if (safe.includes("paid")) return "#166534";
  if (safe.includes("confirmed")) return "#1d4ed8";
  if (safe.includes("approved")) return "#166534";
  if (safe.includes("draft")) return "#92400e";

  return "#475569";
}

function isFullUrl(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  return safe.startsWith("http://") || safe.startsWith("https://");
}

function buildCompanyLogoUrl(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return "";
  if (isFullUrl(safe)) return safe;

  const cleanPath = safe.replace(/^\/+/, "");
  const { data } = supabase.storage.from("company-logos").getPublicUrl(cleanPath);
  return data?.publicUrl || "";
}

function SectionCard({
  title,
  children,
  transparent = false,
}: {
  title: string;
  children: React.ReactNode;
  transparent?: boolean;
}) {
  return (
    <View
      style={{
        backgroundColor: transparent ? "rgba(90,141,238,0.12)" : "#ffffff",
        borderRadius: 24,
        padding: 18,
        borderWidth: 1,
        borderColor: transparent ? "#c9dcff" : "#e5e7eb",
        marginBottom: 14,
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

function MiniRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "flex-start",
        paddingVertical: 7,
        borderBottomWidth: 1,
        borderBottomColor: "rgba(203,213,225,0.45)",
      }}
    >
      <Text
        style={{
          flex: 1,
          color: "#64748b",
          fontSize: 13,
          fontWeight: "800",
          paddingRight: 12,
        }}
      >
        {label}
      </Text>

      <Text
        style={{
          flex: 1,
          textAlign: "right",
          color: strong ? "#081534" : "#111827",
          fontSize: strong ? 15 : 13,
          fontWeight: strong ? "900" : "800",
        }}
      >
        {value}
      </Text>
    </View>
  );
}

export default function MePayslipsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [financeSettings, setFinanceSettings] = useState<FinanceSettingsRow | null>(null);
  const [member, setMember] = useState<CompanyMemberRow | null>(null);
  const [paySetting, setPaySetting] = useState<PaySettingRow | null>(null);
  const [currentPayroll, setCurrentPayroll] = useState<PayrollPeriodRow | null>(null);
  const [payrolls, setPayrolls] = useState<PayrollPeriodRow[]>([]);
  const [attendanceDays, setAttendanceDays] = useState<AttendanceDayRow[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");

  const periodStart = useMemo(() => monthStart(), []);
  const periodEnd = useMemo(() => monthEnd(), []);
  const [adjustments, setAdjustments] = useState<PayrollAdjustmentRow[]>([]);

  const attendanceMinutes = attendanceDays.reduce(
    (sum, row) => sum + Number(row.total_minutes || 0),
    0
  );

  const workedDays = attendanceDays.filter(
    (row) => Number(row.total_minutes || 0) > 0
  ).length;

  const companyName =
    company?.company_name ||
    company?.name ||
    "Berries Company";

  const companyLogoUrl = buildCompanyLogoUrl(company?.logo_url);

  const currency =
    currentPayroll?.currency ||
    paySetting?.currency ||
    financeSettings?.default_currency ||
    financeSettings?.currency ||
    payrolls[0]?.currency ||
    "TWD";

  const estimateNetPay = useMemo(() => {
    if (currentPayroll?.net_pay !== null && currentPayroll?.net_pay !== undefined) {
      return Number(currentPayroll.net_pay || 0);
    }

    if (!paySetting) return 0;

    const regularMinutes = Math.min(attendanceMinutes, workedDays * 480);
    const overtimeMinutes = Math.max(attendanceMinutes - workedDays * 480, 0);

    if (paySetting.pay_type === "hourly") {
      const regularPay = (regularMinutes / 60) * Number(paySetting.hourly_rate || 0);
      const overtimeRate =
        Number(paySetting.overtime_hourly_rate || 0) > 0
          ? Number(paySetting.overtime_hourly_rate || 0)
          : Number(paySetting.hourly_rate || 0);

      return regularPay + (overtimeMinutes / 60) * overtimeRate;
    }

    if (paySetting.pay_type === "daily") {
      const dailyPay = workedDays * Number(paySetting.daily_rate || 0);
      const overtimePay =
        (overtimeMinutes / 60) * Number(paySetting.overtime_hourly_rate || 0);
      return dailyPay + overtimePay;
    }

    if (paySetting.pay_type === "monthly") {
      const overtimePay =
        (overtimeMinutes / 60) * Number(paySetting.overtime_hourly_rate || 0);
      return Number(paySetting.monthly_salary || 0) + overtimePay;
    }

    return 0;
  }, [currentPayroll, paySetting, attendanceMinutes, workedDays]);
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
        .select("id, full_name, email")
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

      const { data: companyRow } = await supabase
        .from("companies")
        .select("id, name, company_name, logo_url, email, phone, address, registration_number, tax_number")
        .eq("id", memberRow.company_id)
        .limit(1)
        .maybeSingle();

      setCompany((companyRow as CompanyRow | null) ?? null);

      const { data: financeRow } = await supabase
        .from("work_currency_finance_settings")
        .select("*")
        .eq("company_id", memberRow.company_id)
        .limit(1)
        .maybeSingle();

      setFinanceSettings((financeRow as FinanceSettingsRow | null) ?? null);

      const { data: payRow, error: payError } = await supabase
        .from("work_pay_settings")
        .select(
          "id, company_id, user_id, pay_type, currency, hourly_rate, daily_rate, monthly_salary, overtime_hourly_rate, is_active"
        )
        .eq("company_id", memberRow.company_id)
        .eq("user_id", uid)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();

      if (payError) throw payError;
      setPaySetting(payRow ?? null);

      const { data: currentRow, error: currentError } = await supabase
        .from("work_payroll_periods")
        .select("*")
        .eq("company_id", memberRow.company_id)
        .eq("user_id", uid)
        .eq("period_start", periodStart)
        .eq("period_end", periodEnd)
        .limit(1)
        .maybeSingle();

      if (currentError) throw currentError;
      setCurrentPayroll(currentRow ?? null);

      const { data: payrollRows, error: payrollError } = await supabase
        .from("work_payroll_periods")
        .select("*")
        .eq("company_id", memberRow.company_id)
        .eq("user_id", uid)
        .order("period_start", { ascending: false });

      if (payrollError) throw payrollError;
      setPayrolls((payrollRows || []) as PayrollPeriodRow[]);

      const { data: adjustmentRows, error: adjustmentError } = await supabase
  .from("work_payroll_adjustments")
  .select("*")
  .eq("company_id", memberRow.company_id)
  .eq("user_id", uid)
  .in("status", ["pending", "applied"])
  .order("created_at", { ascending: false });

if (adjustmentError) throw adjustmentError;

setAdjustments((adjustmentRows || []) as PayrollAdjustmentRow[]);

      const { data: attendanceRows, error: attendanceError } = await supabase
        .from("work_attendance_days")
        .select("id, work_date, total_minutes, total_sessions, review_status")
        .eq("company_id", memberRow.company_id)
        .eq("user_id", uid)
        .gte("work_date", periodStart)
        .lte("work_date", periodEnd)
        .order("work_date", { ascending: false });

      if (attendanceError) throw attendanceError;
      setAttendanceDays((attendanceRows || []) as AttendanceDayRow[]);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load payslips.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const currentPayslip: PayrollPeriodRow = {
    id: currentPayroll?.id || "current",
    company_id: member?.company_id || "",
    user_id: member?.user_id || "",
    period_start: currentPayroll?.period_start || periodStart,
    period_end: currentPayroll?.period_end || periodEnd,
    currency,
    pay_type: currentPayroll?.pay_type || paySetting?.pay_type || "not set",
    regular_minutes: currentPayroll?.regular_minutes ?? attendanceMinutes,
    overtime_minutes: currentPayroll?.overtime_minutes ?? 0,
    working_days: currentPayroll?.working_days ?? workedDays,
    paid_days: currentPayroll?.paid_days ?? workedDays,
    unpaid_days: currentPayroll?.unpaid_days ?? 0,
    gross_pay: currentPayroll?.gross_pay ?? estimateNetPay,
    overtime_pay: currentPayroll?.overtime_pay ?? 0,
    bonus_pay: currentPayroll?.bonus_pay ?? 0,
    deduction_pay: currentPayroll?.deduction_pay ?? 0,
    net_pay: currentPayroll?.net_pay ?? estimateNetPay,
    payroll_status: currentPayroll?.payroll_status || "draft estimate",
    notes: currentPayroll?.notes || null,
  };

  const allPayslips = [
    currentPayslip,
    ...payrolls.filter((row) => row.id !== currentPayslip.id),
  ];

  const getAdjustmentsForSlip = (slip: PayrollPeriodRow) => {
  return adjustments.filter(
    (row) =>
      row.user_id === slip.user_id &&
      row.period_start === slip.period_start &&
      row.period_end === slip.period_end &&
      row.status !== "cancelled"
  );
};

  const buildPayslipHtml = (slip: PayrollPeriodRow) => {
    const slipCurrency = slip.currency || currency;
    const employeeName = profile?.full_name || "Employee";
    const employeeEmail = profile?.email || "";
    const footer =
      financeSettings?.payslip_footer ||
      financeSettings?.finance_notes ||
      "This payslip was generated from approved company attendance and payroll records.";

    const logoHtml = companyLogoUrl
      ? `<img src="${companyLogoUrl}" style="width:68px;height:68px;object-fit:cover;border-radius:14px;" />`
      : `<div style="width:68px;height:68px;border-radius:14px;background:#081534;color:#fff;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:900;">${companyName
          .slice(0, 2)
          .toUpperCase()}</div>`;

    return `
      <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <style>
            body {
              font-family: Arial, Helvetica, sans-serif;
              color: #111827;
              padding: 28px;
              background: #ffffff;
            }
            .header {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              border-bottom: 4px solid #081534;
              padding-bottom: 18px;
              margin-bottom: 22px;
            }
            .company {
              display: flex;
              gap: 14px;
              align-items: center;
            }
            .company h1 {
              margin: 0;
              font-size: 24px;
              color: #081534;
            }
            .muted {
              color: #64748b;
              font-size: 12px;
              line-height: 18px;
            }
            .title {
              text-align: right;
            }
            .title h2 {
              margin: 0;
              color: #081534;
              font-size: 26px;
            }
            .net {
              background: #081534;
              color: #ffffff;
              border-radius: 18px;
              padding: 20px;
              margin: 22px 0;
            }
            .net .label {
              font-size: 12px;
              letter-spacing: 1px;
              color: #cbd5e1;
              font-weight: 800;
            }
            .net .amount {
              font-size: 34px;
              font-weight: 900;
              margin-top: 8px;
            }
            .grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 14px;
              margin-bottom: 16px;
            }
            .card {
              border: 1px solid #e5e7eb;
              border-radius: 16px;
              padding: 16px;
              background: #f8fafc;
            }
            .card h3 {
              margin: 0 0 12px;
              font-size: 16px;
              color: #081534;
            }
            .row {
              display: flex;
              justify-content: space-between;
              border-bottom: 1px solid #e5e7eb;
              padding: 7px 0;
              font-size: 13px;
            }
            .row:last-child {
              border-bottom: 0;
            }
            .strong {
              font-weight: 900;
              color: #081534;
              font-size: 15px;
            }
            .footer {
              margin-top: 30px;
              border-top: 1px solid #e5e7eb;
              padding-top: 14px;
              font-size: 11px;
              color: #64748b;
              line-height: 17px;
            }
            .signature {
              margin-top: 34px;
              display: flex;
              justify-content: space-between;
              gap: 30px;
            }
            .sig-line {
              flex: 1;
              border-top: 1px solid #111827;
              padding-top: 8px;
              font-size: 12px;
              color: #475569;
            }
          </style>
        </head>

        <body>
          <div class="header">
            <div class="company">
              ${logoHtml}
              <div>
                <h1>${companyName}</h1>
                <div class="muted">
                  ${company?.address || ""}<br/>
                  ${company?.email ? `Email: ${company.email}<br/>` : ""}
                  ${company?.phone ? `Phone: ${company.phone}<br/>` : ""}
                  ${company?.registration_number ? `Reg No: ${company.registration_number}<br/>` : ""}
                  ${company?.tax_number ? `Tax No: ${company.tax_number}` : ""}
                </div>
              </div>
            </div>

            <div class="title">
              <h2>PAYSLIP</h2>
              <div class="muted">Bank-ready employee pay record</div>
            </div>
          </div>

          <div class="net">
            <div class="label">NET PAY</div>
            <div class="amount">${money(Number(slip.net_pay || 0), slipCurrency)}</div>
            <div style="margin-top:8px;color:#dbeafe;font-size:13px;">
              ${slip.period_start} → ${slip.period_end}
            </div>
          </div>

          <div class="grid">
            <div class="card">
              <h3>Employee Details</h3>
              <div class="row"><span>Name</span><strong>${employeeName}</strong></div>
              <div class="row"><span>Email</span><strong>${employeeEmail || "--"}</strong></div>
              <div class="row"><span>User ID</span><strong>${slip.user_id || "--"}</strong></div>
              <div class="row"><span>Role</span><strong>${member?.role || "--"}</strong></div>
            </div>

            <div class="card">
              <h3>Payroll Details</h3>
              <div class="row"><span>Period</span><strong>${slip.period_start} → ${slip.period_end}</strong></div>
              <div class="row"><span>Status</span><strong>${slip.payroll_status || "draft"}</strong></div>
              <div class="row"><span>Pay Type</span><strong>${slip.pay_type || "--"}</strong></div>
              <div class="row"><span>Currency</span><strong>${slipCurrency}</strong></div>
            </div>
          </div>
                    <div class="grid">
            <div class="card">
              <h3>Time Summary</h3>
              <div class="row"><span>Working Days</span><strong>${Number(slip.working_days || 0)}</strong></div>
              <div class="row"><span>Paid Days</span><strong>${Number(slip.paid_days || 0)}</strong></div>
              <div class="row"><span>Unpaid Days</span><strong>${Number(slip.unpaid_days || 0)}</strong></div>
              <div class="row"><span>Regular Time</span><strong>${minutesLabel(slip.regular_minutes)}</strong></div>
              <div class="row"><span>Overtime</span><strong>${minutesLabel(slip.overtime_minutes)}</strong></div>
            </div>

            <div class="card">
  <h3>Money Breakdown</h3>
  <div class="row"><span>Gross Pay</span><strong>${money(Number(slip.gross_pay || 0), slipCurrency)}</strong></div>
  <div class="row"><span>Overtime Pay</span><strong>${money(Number(slip.overtime_pay || 0), slipCurrency)}</strong></div>

  ${getAdjustmentsForSlip(slip)
    .map((item) => {
      const isDeduction = item.adjustment_type === "deduction";
      const sign = isDeduction ? "-" : "+";
      const label = item.label || item.category || item.adjustment_type;
      return `<div class="row"><span>${label}</span><strong>${sign}${money(
        Math.abs(Number(item.amount || 0)),
        item.currency || slipCurrency
      )}</strong></div>`;
    })
    .join("")}

  <div class="row strong"><span>Net Pay</span><strong>${money(Number(slip.net_pay || 0), slipCurrency)}</strong></div>
</div>

          <div class="card">
            <h3>Notes</h3>
            <div class="muted">${slip.notes || footer}</div>
          </div>

          <div class="signature">
            <div class="sig-line">Employee Signature</div>
            <div class="sig-line">Company / HR Signature</div>
          </div>

          <div class="footer">
            ${footer}<br/>
            File generated automatically by Berries Work payroll system.
          </div>
        </body>
      </html>
    `;
  };
  

  const sharePayslip = async (slip: PayrollPeriodRow) => {
    try {
      const employeeName = profile?.full_name || "Employee";
      const cleanName = employeeName.replace(/[^a-zA-Z0-9]+/g, "-");
      const fileName = `Payslip-${cleanName}-${slip.period_start}-to-${slip.period_end}.pdf`;

      const html = buildPayslipHtml(slip);
      const pdf = await Print.printToFileAsync({ html });

      const newPath = `${FileSystem.documentDirectory}${fileName}`;

      await FileSystem.copyAsync({
        from: pdf.uri,
        to: newPath,
      });

      const canShare = await Sharing.isAvailableAsync();

      if (!canShare) {
        Alert.alert("PDF created", `Payslip saved here:\n${newPath}`);
        return;
      }

      await Sharing.shareAsync(newPath, {
        mimeType: "application/pdf",
        dialogTitle: "Share Payslip",
        UTI: "com.adobe.pdf",
      });
    } catch (err: any) {
      Alert.alert("Payslip failed", err?.message || "Could not create payslip PDF.");
    }
  };

  const emailPayslip = async (slip: PayrollPeriodRow) => {
    Alert.alert(
      "Auto Email Payslip",
      "The PDF is ready in-app. To send automatically by email, we need a Supabase Edge Function or email service next."
    );

    await sharePayslip(slip);
  };

  const latestAmount = money(Number(currentPayslip.net_pay || 0), currency);
  const latestStatus = currentPayslip.payroll_status || "draft";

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
            marginBottom: 14,
          }}
        >
          My Payslips
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading payslips...
            </Text>
          </View>
        ) : (
          <>
            <Pressable
              onPress={() =>
                setOpenId(openId === currentPayslip.id ? null : currentPayslip.id)
              }
              style={{
                backgroundColor: "#081534",
                borderRadius: 30,
                padding: 20,
                marginBottom: 16,
                borderWidth: 1,
                borderColor: "#28457d",
              }}
            >
              <Text
                style={{
                  color: "#cbd5e1",
                  fontSize: 12,
                  fontWeight: "900",
                  letterSpacing: 0.7,
                  marginBottom: 10,
                }}
              >
                LATEST PAYSLIP
              </Text>

              <Text
                style={{
                  color: "#fff",
                  fontSize: 32,
                  fontWeight: "900",
                  marginBottom: 8,
                }}
              >
                {latestAmount}
              </Text>

              <Text
                style={{
                  color: "#dbeafe",
                  fontSize: 15,
                  fontWeight: "800",
                  lineHeight: 22,
                }}
              >
                {profile?.full_name || "Employee"}
              </Text>

              <Text
                style={{
                  color: "#dbeafe",
                  fontSize: 13,
                  fontWeight: "800",
                  marginTop: 8,
                }}
              >
                {currentPayslip.period_start} → {currentPayslip.period_end}
              </Text>

              <Text
                style={{
                  color: "#ffffff",
                  fontSize: 12,
                  fontWeight: "900",
                  marginTop: 8,
                  textTransform: "capitalize",
                }}
              >
                {latestStatus}
              </Text>
            </Pressable>

            {!!errorText ? (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  backgroundColor: "#fef2f2",
                  borderRadius: 24,
                  padding: 18,
                  marginBottom: 16,
                }}
              >
                <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
                  Error
                </Text>
                <Text style={{ color: "#7f1d1d", lineHeight: 22 }}>{errorText}</Text>
              </View>
            ) : null}

            {allPayslips.map((slip) => {
              const open = openId === slip.id;
              const slipCurrency = slip.currency || currency;
              const status = slip.payroll_status || "draft";

              return (
                <Pressable
                  key={slip.id}
                  onPress={() => setOpenId(open ? null : slip.id)}
                  style={{
                    backgroundColor: open
                      ? "rgba(90,141,238,0.12)"
                      : "rgba(255,255,255,0.82)",
                    borderRadius: 26,
                    padding: 18,
                    borderWidth: 1,
                    borderColor: open ? "#c9dcff" : "#e5e7eb",
                    marginBottom: 16,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      justifyContent: "space-between",
                    }}
                  >
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "900",
                          color: "#64748b",
                          letterSpacing: 0.5,
                          marginBottom: 6,
                        }}
                      >
                        PAYSLIP
                      </Text>

                      <Text
                        style={{
                          fontSize: 20,
                          fontWeight: "900",
                          color: "#081534",
                          marginBottom: 6,
                        }}
                      >
                        {money(Number(slip.net_pay || 0), slipCurrency)}
                      </Text>

                      <Text
                        style={{
                          color: "#475569",
                          fontWeight: "800",
                          fontSize: 13,
                          lineHeight: 20,
                        }}
                      >
                        {slip.period_start} → {slip.period_end}
                      </Text>

                      <Text
                        style={{
                          marginTop: 6,
                          color: statusColor(status),
                          fontWeight: "900",
                          fontSize: 13,
                          textTransform: "capitalize",
                        }}
                      >
                        {status}
                      </Text>
                    </View>

                    <Text style={{ color: "#94a3b8", fontWeight: "900", fontSize: 18 }}>
                      {open ? "▴" : "›"}
                    </Text>
                  </View>

                  {open ? (
                    <View style={{ marginTop: 16 }}>
                      <SectionCard title="Pay Details">
                        <MiniRow label="Employee" value={profile?.full_name || "Employee"} />
                        <MiniRow label="Company" value={companyName} />
                        <MiniRow label="Pay Type" value={slip.pay_type || "--"} />
                        <MiniRow label="Currency" value={slipCurrency} />
                        <MiniRow
                          label="Period"
                          value={`${slip.period_start} → ${slip.period_end}`}
                        />
                        <MiniRow label="Status" value={status} />
                      </SectionCard>

                      <SectionCard title="Time">
                        <MiniRow
                          label="Working Days"
                          value={String(Number(slip.working_days || 0))}
                        />
                        <MiniRow
                          label="Paid Days"
                          value={String(Number(slip.paid_days || 0))}
                        />
                        <MiniRow
                          label="Unpaid Days"
                          value={String(Number(slip.unpaid_days || 0))}
                        />
                        <MiniRow
                          label="Regular Time"
                          value={minutesLabel(slip.regular_minutes)}
                        />
                        <MiniRow
                          label="Overtime"
                          value={minutesLabel(slip.overtime_minutes)}
                        />
                      </SectionCard>

                      <SectionCard title="Money">
                        <MiniRow
                          label="Gross Pay"
                          value={money(Number(slip.gross_pay || 0), slipCurrency)}
                        />
                        <MiniRow
                          label="Overtime Pay"
                          value={money(Number(slip.overtime_pay || 0), slipCurrency)}
                        />
                       {getAdjustmentsForSlip(slip).map((item) => {
  const isDeduction = item.adjustment_type === "deduction";
  const label = item.label || item.category || item.adjustment_type;
  const value = `${isDeduction ? "-" : "+"}${money(
    Math.abs(Number(item.amount || 0)),
    item.currency || slipCurrency
  )}`;

  return (
    <MiniRow
      key={item.id}
      label={label}
      value={value}
    />
  );
})}
                        <MiniRow
                          label="Net Pay"
                          value={money(Number(slip.net_pay || 0), slipCurrency)}
                          strong
                        />
                      </SectionCard>

                      {!!slip.notes ? (
                        <SectionCard title="Notes">
                          <Text
                            style={{
                              color: "#374151",
                              fontSize: 14,
                              lineHeight: 22,
                              fontWeight: "700",
                            }}
                          >
                            {slip.notes}
                          </Text>
                        </SectionCard>
                      ) : null}

                      <Pressable
                        onPress={() => sharePayslip(slip)}
                        style={{
                          backgroundColor: "#081534",
                          borderRadius: 20,
                          minHeight: 56,
                          alignItems: "center",
                          justifyContent: "center",
                          borderWidth: 1,
                          borderColor: "#28457d",
                          marginBottom: 10,
                        }}
                      >
                        <Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>
                          Share / Download Payslip PDF
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => emailPayslip(slip)}
                        style={{
                          backgroundColor: "#ffffff",
                          borderRadius: 20,
                          minHeight: 54,
                          alignItems: "center",
                          justifyContent: "center",
                          borderWidth: 1,
                          borderColor: "#c9dcff",
                        }}
                      >
                        <Text style={{ color: "#081534", fontWeight: "900", fontSize: 15 }}>
                          Email Payslip
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}