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
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string | null;
  full_name?: string | null;
  email?: string | null;
  role?: string | null;
  member_status?: string | null;
};

type AdjustmentRow = {
  id: string;
  company_id: string;
  user_id: string;
  period_start: string;
  period_end: string;
  adjustment_type: "addition" | "deduction";
  category: string;
  label: string;
  reason?: string | null;
  amount: number;
  currency: string;
  status: "pending" | "applied" | "cancelled";
  created_at: string;
};

function getMonthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

function getMonthEnd() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10);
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

export default function PayrollAdjustmentsScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [companyId, setCompanyId] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const [members, setMembers] = useState<CompanyMemberRow[]>([]);
  const [selectedMember, setSelectedMember] = useState<CompanyMemberRow | null>(null);
  const [adjustments, setAdjustments] = useState<AdjustmentRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const [adjustmentType, setAdjustmentType] = useState<"addition" | "deduction">("deduction");
  const [category, setCategory] = useState("other");
  const [label, setLabel] = useState("");
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("TWD");

  const periodStart = useMemo(() => getMonthStart(), []);
  const periodEnd = useMemo(() => getMonthEnd(), []);

  const selectedAdjustments = useMemo(() => {
    if (!selectedMember?.user_id) return [];
    return adjustments.filter((row) => row.user_id === selectedMember.user_id);
  }, [adjustments, selectedMember?.user_id]);

const totalAdditions = useMemo(
  () =>
    selectedAdjustments
      .filter((row) => row.adjustment_type === "addition" && row.status !== "cancelled")
      .reduce((sum, row) => sum + Math.abs(Number(row.amount || 0)), 0),
  [selectedAdjustments]
);

const totalDeductions = useMemo(
  () =>
    selectedAdjustments
      .filter((row) => row.adjustment_type === "deduction" && row.status !== "cancelled")
      .reduce((sum, row) => sum + Math.abs(Number(row.amount || 0)), 0),
  [selectedAdjustments]
);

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

      setCurrentUserId(uid);

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let memberQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, full_name, email, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active");

      if (savedCompanyId) memberQuery = memberQuery.eq("company_id", savedCompanyId);

      const { data: activeMember, error: memberError } = await memberQuery
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!activeMember?.company_id) throw new Error("No active company found.");

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeMember.company_id);
      setCompanyId(activeMember.company_id);

      const { data: memberRows, error: workersError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, full_name, email, role, member_status")
        .eq("company_id", activeMember.company_id)
        .eq("member_status", "active")
        .not("user_id", "is", null)
        .order("full_name", { ascending: true });

      if (workersError) throw workersError;

      const safeMembers = (memberRows as CompanyMemberRow[]) || [];
      setMembers(safeMembers);

      if (!selectedMember && safeMembers.length > 0) {
        setSelectedMember(safeMembers[0]);
      }

      const { data: adjustmentRows, error: adjustmentError } = await supabase
        .from("work_payroll_adjustments")
        .select("*")
        .eq("company_id", activeMember.company_id)
        .eq("period_start", periodStart)
        .eq("period_end", periodEnd)
        .order("created_at", { ascending: false });

      if (adjustmentError) throw adjustmentError;

      setAdjustments((adjustmentRows as AdjustmentRow[]) || []);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load payroll adjustments.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const saveAdjustment = async () => {
    try {
      if (!companyId) {
        Alert.alert("No company", "No active company found.");
        return;
      }

      if (!selectedMember?.user_id) {
        Alert.alert("Choose employee", "Please choose an employee first.");
        return;
      }

      const cleanLabel = label.trim();
      const cleanAmount = Number(amount);

      if (!cleanLabel) {
        Alert.alert("Missing label", "Please enter a label, e.g. Tax, Bonus, Loan.");
        return;
      }

      if (!cleanAmount || cleanAmount <= 0) {
        Alert.alert("Invalid amount", "Please enter a valid amount.");
        return;
      }

      setSaving(true);

      const { error } = await supabase.from("work_payroll_adjustments").insert({
        company_id: companyId,
        user_id: selectedMember.user_id,
        period_start: periodStart,
        period_end: periodEnd,
        adjustment_type: adjustmentType,
        category: category.trim() || "other",
        label: cleanLabel,
        reason: reason.trim() || null,
        amount: cleanAmount,
        currency: currency.trim() || "TWD",
        status: "pending",
        created_by: currentUserId || null,
      });

      if (error) throw error;

      setLabel("");
      setReason("");
      setAmount("");
      setCategory("other");

      await loadData();

      Alert.alert("Saved", "Payroll adjustment saved to the waiting zone.");
    } catch (err: any) {
      Alert.alert("Save failed", err?.message || "Could not save adjustment.");
    } finally {
      setSaving(false);
    }
  };

  const cancelAdjustment = async (item: AdjustmentRow) => {
    try {
      const { error } = await supabase
        .from("work_payroll_adjustments")
        .update({
          status: "cancelled",
          cancelled_by: currentUserId || null,
          cancelled_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", item.id);

      if (error) throw error;

      await loadData();
    } catch (err: any) {
      Alert.alert("Cancel failed", err?.message || "Could not cancel adjustment.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#eef7ff" }}>
        <View style={{ paddingTop: 70, alignItems: "center" }}>
          <ActivityIndicator color="#2563eb" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "800" }}>
            Loading adjustments...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#eef7ff" }}>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: -90,
          right: -80,
          width: 230,
          height: 230,
          borderRadius: 115,
          backgroundColor: "rgba(147,197,253,0.32)",
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          bottom: 90,
          left: -90,
          width: 190,
          height: 190,
          borderRadius: 95,
          backgroundColor: "rgba(186,230,253,0.38)",
        }}
      />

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
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 34 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/payroll-controls");
            }}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: "rgba(255,255,255,0.62)",
              borderWidth: 1,
              borderColor: "rgba(147,197,253,0.45)",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 10,
            }}
          >
            <Text style={{ color: "#0f172a", fontSize: 25, fontWeight: "900" }}>‹</Text>
          </Pressable>

          <Text
            style={{
              flex: 1,
              textAlign: "center",
              marginLeft: -50,
              color: "#0f172a",
              fontSize: 24,
              fontWeight: "900",
            }}
          >
            Payroll Adjustments
          </Text>

          <View style={{ width: 40 }} />
        </View>

        <Text style={{ color: "#64748b", fontSize: 13, fontWeight: "800", marginBottom: 14 }}>
          Waiting zone for additions and deductions before payroll is finalized.
        </Text>

        <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
          <View style={statBox}>
            <Text style={statValue}>{members.length}</Text>
            <Text style={statLabel}>Employees</Text>
          </View>
          <View style={statBox}>
            <Text style={statValue}>{money(totalAdditions, currency)}</Text>
            <Text style={statLabel}>Add</Text>
          </View>
          <View style={statBox}>
            <Text style={statValue}>{money(totalDeductions, currency)}</Text>
            <Text style={statLabel}>Deduct</Text>
          </View>
        </View>

        <Text style={sectionTitle}>Employee</Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
        >
          {members.map((person) => {
            const selected = selectedMember?.id === person.id;
            return (
              <Pressable
                key={person.id}
                onPress={() => setSelectedMember(person)}
                style={{
                  width: 130,
                  minHeight: 56,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: selected ? "#2563eb" : "rgba(147,197,253,0.4)",
                  backgroundColor: selected ? "#2563eb" : "rgba(255,255,255,0.5)",
                  paddingHorizontal: 10,
                  paddingVertical: 9,
                  justifyContent: "center",
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: selected ? "#fff" : "#0f172a",
                    fontSize: 12,
                    fontWeight: "900",
                  }}
                >
                  {person.full_name || person.email || "Unnamed"}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    color: selected ? "rgba(255,255,255,0.82)" : "#64748b",
                    fontSize: 10,
                    fontWeight: "800",
                    marginTop: 2,
                  }}
                >
                  {person.role || "member"}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Text style={sectionTitle}>Add Waiting Adjustment</Text>

        <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
          <Pressable
            onPress={() => setAdjustmentType("deduction")}
            style={[
              typeButton,
              adjustmentType === "deduction" ? { backgroundColor: "#dc2626" } : null,
            ]}
          >
            <Text
              style={[
                typeButtonText,
                adjustmentType === "deduction" ? { color: "#fff" } : null,
              ]}
            >
              Deduction
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setAdjustmentType("addition")}
            style={[
              typeButton,
              adjustmentType === "addition" ? { backgroundColor: "#16a34a" } : null,
            ]}
          >
            <Text
              style={[
                typeButtonText,
                adjustmentType === "addition" ? { color: "#fff" } : null,
              ]}
            >
              Addition
            </Text>
          </Pressable>
        </View>

        <TextInput
          value={category}
          onChangeText={setCategory}
          placeholder="Category, e.g. tax, loan, bonus, damage"
          placeholderTextColor="#94a3b8"
          style={input}
        />

        <TextInput
          value={label}
          onChangeText={setLabel}
          placeholder="Label, e.g. Company property damage"
          placeholderTextColor="#94a3b8"
          style={input}
        />

        <TextInput
          value={amount}
          onChangeText={setAmount}
          placeholder="Amount"
          placeholderTextColor="#94a3b8"
          keyboardType="numeric"
          style={input}
        />

        <TextInput
          value={currency}
          onChangeText={setCurrency}
          placeholder="Currency"
          placeholderTextColor="#94a3b8"
          autoCapitalize="characters"
          style={input}
        />

        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder="Reason / notes"
          placeholderTextColor="#94a3b8"
          multiline
          style={[input, { minHeight: 72, textAlignVertical: "top" }]}
        />

        <Pressable
          onPress={saveAdjustment}
          disabled={saving}
          style={{
            backgroundColor: "#2563eb",
            borderRadius: 16,
            paddingVertical: 14,
            alignItems: "center",
            marginTop: 2,
            opacity: saving ? 0.6 : 1,
          }}
        >
          {saving ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={{ color: "#fff", fontSize: 15, fontWeight: "900" }}>
              Save Adjustment
            </Text>
          )}
        </Pressable>

        <View
          style={{
            height: 1,
            backgroundColor: "rgba(147,197,253,0.32)",
            marginVertical: 16,
          }}
        />

        <Text style={sectionTitle}>Waiting Zone</Text>

        {!selectedMember ? (
          <Text style={emptyText}>Choose an employee.</Text>
        ) : selectedAdjustments.length === 0 ? (
          <Text style={emptyText}>No adjustments for this employee this month.</Text>
        ) : (
          selectedAdjustments.map((item) => {
            const isDeduction = item.adjustment_type === "deduction";
            const isCancelled = item.status === "cancelled";

            return (
              <View
                key={item.id}
                style={{
                  paddingVertical: 13,
                  borderBottomWidth: 1,
                  borderBottomColor: "rgba(147,197,253,0.28)",
                  opacity: isCancelled ? 0.45 : 1,
                }}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: "#0f172a", fontSize: 15, fontWeight: "900" }}>
                      {isDeduction ? "−" : "+"} {item.label}
                    </Text>
                    <Text style={{ color: "#64748b", fontSize: 12, fontWeight: "800", marginTop: 4 }}>
                      {item.category} • {item.status}
                    </Text>
                    {!!item.reason ? (
                      <Text style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>
                        {item.reason}
                      </Text>
                    ) : null}
                  </View>

                  <Text
                    style={{
                      color: isDeduction ? "#dc2626" : "#16a34a",
                      fontSize: 15,
                      fontWeight: "900",
                    }}
                  >
                    {isDeduction ? "-" : "+"}
                    {money(Number(item.amount || 0), item.currency)}
                  </Text>
                </View>

                {item.status === "pending" ? (
                  <Pressable
                    onPress={() => cancelAdjustment(item)}
                    style={{ alignSelf: "flex-start", paddingVertical: 8, marginTop: 4 }}
                  >
                    <Text style={{ color: "#dc2626", fontSize: 12, fontWeight: "900" }}>
                      Cancel adjustment
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        )}

        {!!errorText ? (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 18,
              padding: 14,
              marginTop: 14,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 14, lineHeight: 20 }}>
              {errorText}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const sectionTitle = {
  color: "#0f172a",
  fontSize: 19,
  fontWeight: "900" as const,
  marginBottom: 10,
};

const statBox = {
  flex: 1,
  minHeight: 45,
  borderRadius: 15,
  backgroundColor: "rgba(255,255,255,0.46)",
  borderWidth: 1,
  borderColor: "rgba(147,197,253,0.35)",
  alignItems: "center" as const,
  justifyContent: "center" as const,
  paddingHorizontal: 6,
};

const statValue = {
  color: "#0f172a",
  fontSize: 12,
  fontWeight: "900" as const,
};

const statLabel = {
  color: "#64748b",
  fontSize: 9,
  fontWeight: "800" as const,
};

const typeButton = {
  flex: 1,
  borderRadius: 999,
  borderWidth: 1,
  borderColor: "rgba(147,197,253,0.42)",
  backgroundColor: "rgba(255,255,255,0.5)",
  paddingVertical: 11,
  alignItems: "center" as const,
};

const typeButtonText = {
  color: "#0f172a",
  fontSize: 13,
  fontWeight: "900" as const,
};

const input = {
  backgroundColor: "rgba(255,255,255,0.5)",
  borderWidth: 1,
  borderColor: "rgba(147,197,253,0.42)",
  borderRadius: 16,
  paddingHorizontal: 14,
  paddingVertical: 12,
  color: "#0f172a",
  fontSize: 14,
  fontWeight: "700" as const,
  marginBottom: 9,
};

const emptyText = {
  color: "#64748b",
  fontWeight: "800" as const,
  paddingVertical: 10,
};