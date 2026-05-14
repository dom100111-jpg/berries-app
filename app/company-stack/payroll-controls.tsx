import { supabase } from "../../src/lib/supabase";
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

type PayrollRow = {
  user_id: string;
  full_name: string;
  total_minutes: number;
  total_days: number;
};

function getMonthStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
}

function getMonthEnd() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
}

function formatHours(minutes: number) {
  const h = Math.floor(Number(minutes || 0) / 60);
  const m = Number(minutes || 0) % 60;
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

export default function PayrollControlsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generatingId, setGeneratingId] = useState<string | null>(null);

  const [companyId, setCompanyId] = useState("");
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const periodStart = useMemo(() => getMonthStart(), []);
  const periodEnd = useMemo(() => getMonthEnd(), []);

  const loadPayroll = async () => {
    try {
      setErrorText("");

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        setErrorText("No logged-in user found.");
        return;
      }

      const { data: member } = await supabase
        .from("company_members")
        .select("company_id")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (!member?.company_id) {
        setErrorText("No active company found.");
        return;
      }

      setCompanyId(member.company_id);

      const { data } = await supabase.rpc("get_company_payroll_summary", {
        p_company_id: member.company_id,
      });

      setRows((data || []) as PayrollRow[]);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load payroll.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadPayroll();
  }, []);

  const generatePayroll = async (employee: PayrollRow) => {
  try {
    if (!companyId) {
      Alert.alert("Missing company", "Company ID was not found.");
      return;
    }

    setGeneratingId(employee.user_id);

    const { error } = await supabase.rpc(
      "generate_employee_payroll_from_adjustments",
      {
        p_company_id: companyId,
        p_user_id: employee.user_id,
        p_period_start: periodStart,
        p_period_end: periodEnd,
      }
    );

    if (error) throw error;

    Alert.alert("Success", "Payroll generated successfully.");

    router.push({
      pathname: "/company-stack/employee-payroll",
      params: { userId: employee.user_id },
    });

  } catch (err: any) {
    Alert.alert("Generate failed", err?.message || "Could not generate payroll.");
  } finally {
    setGeneratingId(null);
  }
};

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <ActivityIndicator style={{ marginTop: 40 }} />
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
              loadPayroll();
            }}
          />
        }
        contentContainerStyle={{ padding: 16 }}
      >
        <Pressable onPress={() => router.back()}>
          <Text style={{ fontSize: 18 }}>← Back</Text>
        </Pressable>

        <Text style={{ fontSize: 28, fontWeight: "900", marginVertical: 12 }}>
          Payroll Controls
        </Text>

        <Text style={{ color: "#6b7280", marginBottom: 6 }}>
          Payroll is calculated from attendance + adjustments (server-side).
        </Text>

        <Text style={{ color: "#6b7280", marginBottom: 16 }}>
          Period: {periodStart} → {periodEnd}
        </Text>

        {!!errorText && (
          <Text style={{ color: "red", marginBottom: 10 }}>{errorText}</Text>
        )}

        {rows.length === 0 ? (
          <Text>No payroll data yet.</Text>
        ) : (
          rows.map((item) => {
            const generating = generatingId === item.user_id;

            return (
              <View
                key={item.user_id}
                style={{
                  backgroundColor: "#fff",
                  padding: 16,
                  borderRadius: 16,
                  marginBottom: 10,
                }}
              >
                <Text style={{ fontWeight: "900", fontSize: 16 }}>
                  {item.full_name || "Unknown employee"}
                </Text>

                <Text>Total Days: {item.total_days}</Text>
                <Text>Total Time: {formatHours(item.total_minutes)}</Text>

                <Pressable
                  onPress={() => generatePayroll(item)}
                  disabled={generating}
                  style={{
                    marginTop: 10,
                    backgroundColor: "#081534",
                    padding: 10,
                    borderRadius: 12,
                    opacity: generating ? 0.6 : 1,
                  }}
                >
                  {generating ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: "#fff", fontWeight: "900" }}>
                      Generate Payroll
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/employee-payroll",
                      params: { userId: item.user_id },
                    })
                  }
                  style={{
                    marginTop: 8,
                    backgroundColor: "#eef4ff",
                    padding: 10,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: "#c9dcff",
                  }}
                >
                  <Text style={{ color: "#081534", fontWeight: "900" }}>
                    View Payroll
                  </Text>
                </Pressable>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}