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
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { canAccessCompanyModule, canAccessUnit } from "../../src/lib/permissions";

type UnitMemberRow = {
  id: string;
  user_id: string;
  assignment_role: string | null;
  assignment_type: string | null;
  member_status: string | null;
  full_name?: string;
  total_minutes?: number;
  total_days?: number;
};

type PaySettingsRow = {
  id: string;
  worker_user_id: string;
  pay_type: "hourly" | "daily" | "monthly";
  hourly_rate: number | null;
  daily_rate: number | null;
  monthly_salary: number | null;
  currency: string | null;
  overtime_hourly_rate: number | null;
  is_active: boolean;
};

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

function monthEnd() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10);
}

function money(value: number, currency = "TWD") {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(Number(value || 0));
  } catch {
    return `${currency} ${Number(value || 0).toFixed(2)}`;
  }
}

function hours(minutes: number) {
  const h = Math.floor(Number(minutes || 0) / 60);
  const m = Number(minutes || 0) % 60;
  return `${h}h ${m}m`;
}

export default function UnitPayrollScreen() {
  const { unitId, unitName } = useLocalSearchParams<{
    unitId?: string;
    unitName?: string;
  }>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState("");
  const [members, setMembers] = useState<UnitMemberRow[]>([]);
  const [paySettings, setPaySettings] = useState<Record<string, PaySettingsRow>>({});
  const [errorText, setErrorText] = useState("");

  const periodStart = useMemo(() => monthStart(), []);
  const periodEnd = useMemo(() => monthEnd(), []);
  const [hasAccess, setHasAccess] = useState(false);

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        setErrorText("No logged-in user.");
        return;
      }

      const { data: member, error: memberError } = await supabase
        .from("company_members")
        .select("company_id, role")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!member?.company_id) {
        setErrorText("No active company.");
        return;
      }

      setCompanyId(member.company_id);

      const allowedModule = await canAccessCompanyModule(
  "payroll",
  "view",
  member.company_id
);

const allowedUnit = await canAccessUnit(
  String(unitId),
  "payroll",
  member.company_id
);
const allowed = allowedModule && allowedUnit;
setHasAccess(allowed);

if (!allowed) {
  setErrorText("No permission for payroll settings.");
  setLoading(false);
  setRefreshing(false);
  return;
}

if (!allowedModule || !allowedUnit) {
  setErrorText("No permission for payroll settings.");
  setLoading(false);
  setRefreshing(false);
  return;
}

      const { data: unitMembers, error: unitError } = await supabase
        .from("company_unit_members")
        .select("id, user_id, assignment_role, assignment_type, member_status")
        .eq("company_id", member.company_id)
        .eq("unit_id", unitId)
        .eq("member_status", "active");

      if (unitError) throw unitError;

      const safeMembers = (unitMembers || []) as UnitMemberRow[];
      const userIds = safeMembers.map((m) => m.user_id).filter(Boolean);

      let profileMap: Record<string, string> = {};
      let settingsMap: Record<string, PaySettingsRow> = {};

      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", userIds);

        (profiles || []).forEach((p: any) => {
          profileMap[p.id] = p.full_name || "Employee";
        });

        const { data: settingsRows, error: settingsError } = await supabase
          .from("work_pay_settings")
          .select(
            "id, worker_user_id, pay_type, hourly_rate, daily_rate, monthly_salary, currency, overtime_hourly_rate, is_active"
          )
          .eq("company_id", member.company_id)
          .eq("is_active", true)
          .in("worker_user_id", userIds);

        if (settingsError) throw settingsError;

        (settingsRows || []).forEach((row: any) => {
          settingsMap[row.worker_user_id] = row as PaySettingsRow;
        });
      }

      setPaySettings(settingsMap);
      setMembers(
        safeMembers.map((m) => ({
          ...m,
          full_name: profileMap[m.user_id] || "Employee",
        }))
      );
    } catch (err: any) {
      setErrorText(err?.message || "Could not load unit payroll.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [unitId]);

  const generatePayroll = async (employee: UnitMemberRow) => {
    try {
      if (!companyId) {
        Alert.alert("Missing company", "Company not found.");
        return;
      }

      const settings = paySettings[employee.user_id];

      if (!settings) {
        Alert.alert("No pay settings", "Open Pay Settings first and set this employee pay.");
        return;
      }

      setGeneratingId(employee.user_id);

      const totalMinutes = Number(employee.total_minutes || 0);
      const totalDays = Number(employee.total_days || 0);

      const regularMinutes = Math.min(totalMinutes, 480 * totalDays);
      const overtimeMinutes = Math.max(totalMinutes - regularMinutes, 0);

      let grossPay = 0;
      let overtimePay = 0;

      if (settings.pay_type === "hourly") {
        grossPay = (regularMinutes / 60) * Number(settings.hourly_rate || 0);
        overtimePay =
          (overtimeMinutes / 60) *
          Number(settings.overtime_hourly_rate || settings.hourly_rate || 0);
      }

      if (settings.pay_type === "daily") {
        grossPay = totalDays * Number(settings.daily_rate || 0);
        overtimePay =
          (overtimeMinutes / 60) * Number(settings.overtime_hourly_rate || 0);
      }

      if (settings.pay_type === "monthly") {
        grossPay = Number(settings.monthly_salary || 0);
        overtimePay =
          (overtimeMinutes / 60) * Number(settings.overtime_hourly_rate || 0);
      }

      const netPay = grossPay + overtimePay;

      const { error } = await supabase.from("work_payroll_periods").upsert(
        {
          company_id: companyId,
          user_id: employee.user_id,
          unit_id: unitId || null,
          period_start: periodStart,
          period_end: periodEnd,
          currency: settings.currency || "TWD",
          pay_type: settings.pay_type,
          regular_minutes: regularMinutes,
          overtime_minutes: overtimeMinutes,
          working_days: totalDays,
          paid_days: totalDays,
          unpaid_days: 0,
          gross_pay: grossPay,
          overtime_pay: overtimePay,
          bonus_pay: 0,
          deduction_pay: 0,
          net_pay: netPay,
          payroll_status: "draft",
          notes: "Generated from unit payroll settings.",
        },
        {
          onConflict: "company_id,user_id,period_start,period_end",
        }
      );

      if (error) throw error;

      Alert.alert("Generated", `${employee.full_name}: ${money(netPay, settings.currency || "TWD")}`);
    } catch (err: any) {
      Alert.alert("Failed", err?.message || "Could not generate payroll.");
    } finally {
      setGeneratingId(null);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <ActivityIndicator style={{ marginTop: 50 }} color="#081534" />
      </SafeAreaView>
    );
  }
  if (!hasAccess) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          padding: 24,
        }}
      >
        <Text style={{ fontSize: 20, fontWeight: "900", color: "#081534" }}>
          Access Restricted
        </Text>

        <Text
          style={{
            marginTop: 8,
            color: "#64748b",
            textAlign: "center",
            fontWeight: "700",
          }}
        >
          {errorText || "You do not have permission to view payroll settings."}
        </Text>

        <Pressable
          onPress={() => router.back()}
          style={{
            marginTop: 18,
            backgroundColor: "#081534",
            paddingHorizontal: 18,
            paddingVertical: 12,
            borderRadius: 16,
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "900" }}>Go Back</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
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
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
          <Pressable
            onPress={() => router.back()}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: "rgba(255,255,255,0.78)",
              borderWidth: 1,
              borderColor: "#c9dcff",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 10,
            }}
          >
            <Text style={{ fontSize: 26, fontWeight: "900", color: "#081534" }}>‹</Text>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={{ color: "#3556a8", fontSize: 11, fontWeight: "900" }}>
              UNIT PAYROLL SETTINGS
            </Text>
            <Text style={{ fontSize: 24, fontWeight: "900", color: "#081534" }}>
              {unitName || "Unit"}
            </Text>
          </View>
        </View>

        <View
          style={{
            backgroundColor: "rgba(255,255,255,0.72)",
            borderWidth: 1,
            borderColor: "#d7e6fd",
            borderRadius: 22,
            padding: 16,
            marginBottom: 14,
          }}
        >
          <Text style={{ fontSize: 24, fontWeight: "900", color: "#081534" }}>
            {members.length}
          </Text>
          <Text style={{ color: "#64748b", fontWeight: "800" }}>Unit members</Text>
          <Text style={{ marginTop: 6, color: "#64748b", fontWeight: "700" }}>
            {periodStart} → {periodEnd}
          </Text>
        </View>

        {!!errorText && (
          <View
            style={{
              backgroundColor: "#fef2f2",
              borderWidth: 1,
              borderColor: "#fecaca",
              borderRadius: 18,
              padding: 14,
              marginBottom: 12,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900" }}>Error</Text>
            <Text style={{ color: "#7f1d1d", marginTop: 4 }}>{errorText}</Text>
          </View>
        )}

        {members.length === 0 ? (
          <View
            style={{
              backgroundColor: "rgba(255,255,255,0.72)",
              borderWidth: 1,
              borderColor: "#d7e6fd",
              borderRadius: 22,
              padding: 16,
            }}
          >
            <Text style={{ fontWeight: "900", color: "#081534", fontSize: 18 }}>
              No members
            </Text>
            <Text style={{ color: "#64748b", marginTop: 4 }}>
              Add members to this unit first.
            </Text>
          </View>
        ) : (
          members.map((item) => {
            const settings = paySettings[item.user_id];
            const busy = generatingId === item.user_id;

            return (
              <View
                key={item.id}
                style={{
                  backgroundColor: "rgba(255,255,255,0.72)",
                  borderWidth: 1,
                  borderColor: "#d7e6fd",
                  borderRadius: 22,
                  padding: 16,
                  marginBottom: 12,
                }}
              >
                <Text style={{ fontSize: 18, fontWeight: "900", color: "#081534" }}>
                  {item.full_name}
                </Text>

                <Text style={{ color: "#64748b", fontWeight: "800", marginTop: 3 }}>
                  {item.assignment_role || "member"} · {item.assignment_type || "unit"}
                </Text>

                {settings ? (
                  <Text style={{ color: "#111827", fontWeight: "800", marginTop: 8 }}>
                    {settings.pay_type} · {settings.currency || "TWD"}
                  </Text>
                ) : (
                  <Text style={{ color: "#b45309", fontWeight: "800", marginTop: 8 }}>
                    No pay settings
                  </Text>
                )}

                <View style={{ flexDirection: "row", marginTop: 12 }}>
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: "/company-stack/department-admin/pay-settings",
                        params: { userId: item.user_id },
                      })
                    }
                    style={{
                      backgroundColor: "#eef4ff",
                      borderWidth: 1,
                      borderColor: "#c9dcff",
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: 999,
                      marginRight: 8,
                    }}
                  >
                    <Text style={{ color: "#081534", fontWeight: "900" }}>Settings</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => generatePayroll(item)}
                    disabled={busy}
                    style={{
                      backgroundColor: "#081534",
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: 999,
                      opacity: busy ? 0.6 : 1,
                    }}
                  >
                    {busy ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={{ color: "#fff", fontWeight: "900" }}>Generate</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}