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
  user_id: string;
  role: string;
  member_status?: string | null;
};

type FinanceSettingsRow = {
  id: string;
  company_id: string;
  default_currency: string;
  currency_symbol?: string | null;
  payroll_rounding?: string | null;
  tax_label?: string | null;
  deduction_label?: string | null;
  bonus_label?: string | null;
  finance_notes?: string | null;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

const COMMON_CURRENCIES = [
  { code: "TWD", symbol: "NT$", label: "Taiwan Dollar" },
  { code: "SZL", symbol: "E", label: "Swazi Lilangeni" },
  { code: "ZAR", symbol: "R", label: "South African Rand" },
  { code: "USD", symbol: "$", label: "US Dollar" },
  { code: "EUR", symbol: "€", label: "Euro" },
  { code: "GBP", symbol: "£", label: "British Pound" },
  { code: "JPY", symbol: "¥", label: "Japanese Yen" },
  { code: "CNY", symbol: "¥", label: "Chinese Yuan" },
];

const ROUNDING_OPTIONS = [
  { key: "none", label: "No rounding" },
  { key: "nearest_1", label: "Nearest 1" },
  { key: "nearest_5", label: "Nearest 5" },
  { key: "nearest_10", label: "Nearest 10" },
  { key: "nearest_100", label: "Nearest 100" },
];

function canManageFinance(role?: string | null) {
  const safe = String(role || "").toLowerCase();
  return ["ceo", "director", "admin", "owner", "hr", "payroll_admin", "finance", "finance_manager"].includes(safe);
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
        fontWeight: "900",
        color: "#334155",
        marginBottom: 8,
      }}
    >
      {text}
    </Text>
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
          fontWeight: "900",
          fontSize: 13,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function CurrencyFinanceSettingsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [member, setMember] = useState<CompanyMemberRow | null>(null);
  const [settings, setSettings] = useState<FinanceSettingsRow | null>(null);

  const [defaultCurrency, setDefaultCurrency] = useState("TWD");
  const [currencySymbol, setCurrencySymbol] = useState("NT$");
  const [payrollRounding, setPayrollRounding] = useState("none");
  const [taxLabel, setTaxLabel] = useState("Tax");
  const [deductionLabel, setDeductionLabel] = useState("Deductions");
  const [bonusLabel, setBonusLabel] = useState("Bonus");
  const [financeNotes, setFinanceNotes] = useState("");

  const [errorText, setErrorText] = useState("");

  const selectedCurrency = useMemo(() => {
    return COMMON_CURRENCIES.find((item) => item.code === defaultCurrency);
  }, [defaultCurrency]);

  const fillFromSettings = (row: FinanceSettingsRow | null) => {
    if (!row) {
      setDefaultCurrency("TWD");
      setCurrencySymbol("NT$");
      setPayrollRounding("none");
      setTaxLabel("Tax");
      setDeductionLabel("Deductions");
      setBonusLabel("Bonus");
      setFinanceNotes("");
      return;
    }

    setDefaultCurrency(row.default_currency || "TWD");
    setCurrencySymbol(row.currency_symbol || "NT$");
    setPayrollRounding(row.payroll_rounding || "none");
    setTaxLabel(row.tax_label || "Tax");
    setDeductionLabel(row.deduction_label || "Deductions");
    setBonusLabel(row.bonus_label || "Bonus");
    setFinanceNotes(row.finance_notes || "");
  };

  const loadScreen = async () => {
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

      let query = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1);

      if (savedCompanyId) {
        query = query.eq("company_id", savedCompanyId);
      }

      const { data: memberRow, error: memberError } = await query.maybeSingle();

      if (memberError) throw memberError;
      if (!memberRow) throw new Error("No active company membership found.");

      setMember(memberRow as CompanyMemberRow);
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, memberRow.company_id);

      if (!canManageFinance(memberRow.role)) {
        throw new Error("Only payroll, finance, HR, admin, or company leadership can manage finance settings.");
      }

      const { data: settingsRow, error: settingsError } = await supabase
        .from("work_currency_finance_settings")
        .select("*")
        .eq("company_id", memberRow.company_id)
        .limit(1)
        .maybeSingle();

      if (settingsError) throw settingsError;

      setSettings((settingsRow as FinanceSettingsRow | null) ?? null);
      fillFromSettings((settingsRow as FinanceSettingsRow | null) ?? null);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load currency and finance settings.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadScreen();
  }, []);

  const chooseCurrency = (code: string, symbol: string) => {
    setDefaultCurrency(code);
    setCurrencySymbol(symbol);
  };

  const saveSettings = async () => {
    try {
      if (!member) {
        Alert.alert("Missing company", "No active company membership found.");
        return;
      }

      if (!canManageFinance(member.role)) {
        Alert.alert("No access", "You do not have permission to manage finance settings.");
        return;
      }

      const cleanCurrency = defaultCurrency.trim().toUpperCase();
      const cleanSymbol = currencySymbol.trim();

      if (!cleanCurrency || cleanCurrency.length < 3) {
        Alert.alert("Invalid currency", "Use a real 3-letter currency code like TWD, SZL, ZAR, USD.");
        return;
      }

      setSaving(true);
      setErrorText("");

      const payload = {
        company_id: member.company_id,
        default_currency: cleanCurrency,
        currency_symbol: cleanSymbol || cleanCurrency,
        payroll_rounding: payrollRounding,
        tax_label: taxLabel.trim() || "Tax",
        deduction_label: deductionLabel.trim() || "Deductions",
        bonus_label: bonusLabel.trim() || "Bonus",
        finance_notes: financeNotes.trim() || null,
        updated_by: member.user_id,
        updated_at: new Date().toISOString(),
      };

      if (settings?.id) {
        const { error } = await supabase
          .from("work_currency_finance_settings")
          .update(payload)
          .eq("id", settings.id)
          .eq("company_id", member.company_id);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("work_currency_finance_settings")
          .insert({
            ...payload,
            created_by: member.user_id,
          });

        if (error) throw error;
      }

      Alert.alert("Saved", "Currency and finance settings were saved.");
      await loadScreen();
    } catch (err: any) {
      Alert.alert("Save failed", err?.message || "Could not save finance settings.");
    } finally {
      setSaving(false);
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
              loadScreen();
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
            else router.replace("/company/settings");
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 16,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "#ffffff",
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <Text style={{ fontWeight: "900", color: "#111827" }}>← Back</Text>
        </Pressable>

        <Text
          style={{
            fontSize: 32,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Currency & Finance Settings
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Set the company currency and finance labels used by payroll and payslips.
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading finance settings...
            </Text>
          </View>
        ) : (
          <>
            <SectionCard title="Company Access">
              <Text style={{ color: "#374151", lineHeight: 24 }}>
                Company: {member?.company_id || "--"}
              </Text>
              <Text style={{ color: "#374151", lineHeight: 24 }}>
                Role: {member?.role || "--"}
              </Text>
            </SectionCard>

            <SectionCard title="Default Currency">
              <Text style={{ color: "#64748b", lineHeight: 21, marginBottom: 12 }}>
                This currency will be used for payroll, employee payroll view, and payslip PDF.
              </Text>

              <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 10 }}>
                {COMMON_CURRENCIES.map((item) => (
                  <Chip
                    key={item.code}
                    label={`${item.symbol} ${item.code}`}
                    active={defaultCurrency === item.code}
                    onPress={() => chooseCurrency(item.code, item.symbol)}
                  />
                ))}
              </View>

              <FieldLabel text="Currency Code" />
              <TextInput
                value={defaultCurrency}
                onChangeText={(value) => setDefaultCurrency(value.toUpperCase())}
                placeholder="TWD"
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

              <FieldLabel text="Currency Symbol" />
              <TextInput
                value={currencySymbol}
                onChangeText={setCurrencySymbol}
                placeholder="NT$"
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

              {!!selectedCurrency ? (
                <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
                  Selected: {selectedCurrency.label}
                </Text>
              ) : null}
            </SectionCard>

            <SectionCard title="Payroll Rounding">
              <Text style={{ color: "#64748b", lineHeight: 21, marginBottom: 12 }}>
                Choose how final payroll amounts should be rounded.
              </Text>

              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {ROUNDING_OPTIONS.map((item) => (
                  <Chip
                    key={item.key}
                    label={item.label}
                    active={payrollRounding === item.key}
                    onPress={() => setPayrollRounding(item.key)}
                  />
                ))}
              </View>
            </SectionCard>

            <SectionCard title="Payslip Labels">
              <FieldLabel text="Tax Label" />
              <TextInput
                value={taxLabel}
                onChangeText={setTaxLabel}
                placeholder="Tax"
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

              <FieldLabel text="Deduction Label" />
              <TextInput
                value={deductionLabel}
                onChangeText={setDeductionLabel}
                placeholder="Deductions"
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

              <FieldLabel text="Bonus Label" />
              <TextInput
                value={bonusLabel}
                onChangeText={setBonusLabel}
                placeholder="Bonus"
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

            <SectionCard title="Finance Notes">
              <TextInput
                value={financeNotes}
                onChangeText={setFinanceNotes}
                placeholder="Optional company finance notes..."
                multiline
                textAlignVertical="top"
                style={{
                  backgroundColor: "#f8fafc",
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 15,
                  color: "#111827",
                  minHeight: 120,
                }}
              />
            </SectionCard>

            <SectionCard title="Save Settings">
              <Pressable
                onPress={saveSettings}
                disabled={saving}
                style={{
                  backgroundColor: "#081534",
                  borderRadius: 18,
                  paddingVertical: 16,
                  alignItems: "center",
                  opacity: saving ? 0.65 : 1,
                }}
              >
                {saving ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={{ color: "#ffffff", fontWeight: "900", fontSize: 16 }}>
                    Save Currency & Finance Settings
                  </Text>
                )}
              </Pressable>
            </SectionCard>

            {!!errorText ? (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  backgroundColor: "#fef2f2",
                  borderRadius: 24,
                  padding: 18,
                }}
              >
                <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
                  Error
                </Text>
                <Text style={{ color: "#7f1d1d", lineHeight: 22 }}>{errorText}</Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}