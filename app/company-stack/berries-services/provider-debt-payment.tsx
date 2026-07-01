// app/company-stack/berries-services/provider-debt-payment.tsx
// BERRIES SERVICES - PROVIDER DEBT PAYMENT
// Automatic test payment flow.
// No helper. No manual review button.
// Provider pays -> Berries owner wallet updates -> debt unlocks automatically -> success screen.

import { MaterialCommunityIcons } from "@expo/vector-icons";
const Icon = MaterialCommunityIcons as any;

import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

type DebtStatus = {
  id: string;
  provider_id: string;
  user_id?: string | null;
  service_type: string;
  country_code?: string | null;
  city?: string | null;
  currency?: string | null;
  debt_balance?: number | null;
  is_blocked?: boolean | null;
  block_stage?: string | null;
  blocked_reason?: string | null;
  request_block_until?: string | null;
  dashboard_block_until?: string | null;
  last_payment_at?: string | null;
  last_payment_amount?: number | null;
};

type ProviderProfile = {
  id: string;
  user_id?: string | null;
  service_type?: string | null;
  service_area?: string | null;
  city?: string | null;
  country_code?: string | null;
  currency?: string | null;
};

const PAYMENT_METHODS = [
  { key: "wallet", label: "Wallet", icon: "wallet-outline", auto: true },
  { key: "card", label: "Card Test", icon: "credit-card-outline", auto: true },
  { key: "cash", label: "Cash", icon: "cash", auto: false },
  { key: "bank_transfer", label: "Bank", icon: "bank-transfer", auto: false },
  { key: "mobile_money", label: "Mobile", icon: "cellphone", auto: false },
];

function clean(value?: string | null) {
  return String(value || "service")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function money(value: any, currency?: string | null) {
  const num = Number(value || 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `${currency || "TWD"} ${safe.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function dateText(value?: string | null) {
  if (!value) return "Not set";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "Not set";
  return d.toLocaleString();
}

export default function ProviderDebtPaymentScreen() {
  const params = useLocalSearchParams<{
    providerId?: string;
    serviceType?: string;
  }>();

  const paramProviderId = String(params.providerId || "");
  const paramServiceType = String(params.serviceType || "ride").toLowerCase();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState(false);

  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [provider, setProvider] = useState<ProviderProfile | null>(null);
  const [debt, setDebt] = useState<DebtStatus | null>(null);

  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("wallet");
  const [reference, setReference] = useState("");

  const serviceType = useMemo(
    () => String(debt?.service_type || provider?.service_type || paramServiceType || "ride").toLowerCase(),
    [debt?.service_type, paramServiceType, provider?.service_type]
  );

  const providerId = useMemo(
    () => String(debt?.provider_id || provider?.id || paramProviderId || ""),
    [debt?.provider_id, paramProviderId, provider?.id]
  );

  const currency = debt?.currency || provider?.currency || "TWD";
  const balance = Number(debt?.debt_balance || 0);

  const selectedMethod = PAYMENT_METHODS.find((m) => m.key === paymentMethod) || PAYMENT_METHODS[0];

  const loadRideProvider = useCallback(async (userId: string) => {
    const query = supabase.from("transport_provider_profiles").select("*");

    if (paramProviderId) query.eq("id", paramProviderId);
    else query.eq("user_id", userId);

    const { data, error } = await query.maybeSingle();
    if (error) throw error;

    return data as ProviderProfile | null;
  }, [paramProviderId]);

  const loadServiceProvider = useCallback(async (userId: string, safeServiceType: string) => {
    const query = supabase.from("berries_service_providers").select("*");

    if (paramProviderId) query.eq("id", paramProviderId);
    else query.eq("user_id", userId).eq("service_type", safeServiceType);

    const { data, error } = await query.maybeSingle();
    if (error) return null;

    return data as ProviderProfile | null;
  }, [paramProviderId]);

  const loadData = useCallback(async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login" as any);
        return;
      }

      setAuthUserId(user.id);

      let loadedProvider: ProviderProfile | null =
        paramServiceType === "ride"
          ? await loadRideProvider(user.id)
          : await loadServiceProvider(user.id, paramServiceType);

      if (!loadedProvider && paramServiceType !== "ride") {
        loadedProvider = await loadRideProvider(user.id);
      }

      setProvider(loadedProvider);

      const safeProviderId = paramProviderId || loadedProvider?.id;
      const safeServiceType = loadedProvider?.service_type || paramServiceType;

      if (!safeProviderId) {
        setDebt(null);
        return;
      }

      const { data, error } = await supabase
        .from("berries_provider_debt_status")
        .select("*")
        .eq("provider_id", safeProviderId)
        .eq("service_type", safeServiceType)
        .maybeSingle();

      if (error && error.code !== "PGRST116") throw error;

      const row = data as DebtStatus | null;
      setDebt(row);

      if (row?.debt_balance && !amount) {
        setAmount(String(row.debt_balance));
      }

      if (!row || Number(row.debt_balance || 0) <= 0) {
        router.replace({
          pathname: "/company-stack/berries-services/provider-payment-success" as any,
          params: {
            serviceType: safeServiceType,
            providerId: safeProviderId,
            amount: "0",
            currency: row?.currency || loadedProvider?.currency || "TWD",
          },
        });
      }
    } catch (error: any) {
      Alert.alert("Provider Payment", error?.message || "Could not load payment screen.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [amount, loadRideProvider, loadServiceProvider, paramProviderId, paramServiceType]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const payNow = useCallback(async () => {
    try {
      if (!authUserId || !providerId) return;

      const payAmount = Number(amount);

      if (!Number.isFinite(payAmount) || payAmount <= 0) {
        Alert.alert("Payment", "Enter a valid payment amount.");
        return;
      }

      if (!selectedMethod.auto) {
        Alert.alert(
          "Not connected yet",
          "Cash, bank transfer and mobile money need the Berries service payment station/admin cashier screen. For now, use Wallet or Card Test."
        );
        return;
      }

      setPaying(true);

      const paymentRef =
        reference.trim() ||
        `AUTO-${serviceType.toUpperCase()}-${Date.now()}`;

      const { data, error } = await supabase.rpc("berries_test_pay_provider_debt", {
        p_provider_id: providerId,
        p_user_id: authUserId,
        p_service_type: serviceType,
        p_amount: payAmount,
        p_currency: currency,
        p_payment_method: paymentMethod === "card" ? "card" : "wallet",
        p_reference: paymentRef,
      });

      if (error) throw error;

      router.replace({
        pathname: "/company-stack/berries-services/provider-payment-success" as any,
        params: {
          providerId,
          serviceType,
          amount: String(payAmount),
          currency,
          reference: paymentRef,
        },
      });
    } catch (error: any) {
      Alert.alert("Payment failed", error?.message || "Could not complete payment.");
    } finally {
      setPaying(false);
    }
  }, [amount, authUserId, currency, paymentMethod, providerId, reference, selectedMethod.auto, serviceType]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading payment...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Icon name="chevron-left" size={22} color={DARK} />
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Provider Payment</Text>
            <Text style={styles.subtitle}>{clean(serviceType)} account unlock</Text>
          </View>

          <Pressable
            style={styles.refreshBtn}
            onPress={() => {
              setRefreshing(true);
              loadData();
            }}
          >
            <Icon name="refresh" size={18} color="#ffffff" />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadData();
              }}
            />
          }
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.statusCard}>
            <View style={styles.statusTop}>
              <View style={styles.statusIcon}>
                <Icon name="account-lock" size={27} color="#ffffff" />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.statusTitle}>Provider access blocked</Text>
                <Text style={styles.statusSub}>
                  {debt?.blocked_reason || "Platform commission debt must be paid."}
                </Text>
              </View>
            </View>

            <Text style={styles.balanceLabel}>Outstanding balance</Text>
            <Text style={styles.balanceText}>{money(balance, currency)}</Text>

            <View style={styles.stagePill}>
              <Icon name="bell-alert-outline" size={14} color="#ffffff" />
              <Text style={styles.stageText}>{clean(debt?.block_stage || "blocked")}</Text>
            </View>
          </View>

          <View style={styles.infoGrid}>
            <InfoBox icon="briefcase-check-outline" label="Service" value={clean(serviceType)} />
            <InfoBox icon="map-marker-outline" label="Area" value={debt?.city || provider?.city || provider?.service_area || "Not set"} />
            <InfoBox icon="calendar-clock" label="Request block until" value={dateText(debt?.request_block_until)} />
            <InfoBox icon="monitor-lock" label="Dashboard block until" value={dateText(debt?.dashboard_block_until)} />
          </View>

          <View style={styles.card}>
            <View style={styles.sectionTitleRow}>
              <View style={styles.sectionIcon}>
                <Icon name="cash-check" size={18} color="#ffffff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>Pay platform debt</Text>
                <Text style={styles.sectionSub}>Payment unlocks your provider dashboard automatically.</Text>
              </View>
            </View>

            <Text style={styles.inputLabel}>Amount</Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              placeholder="Enter amount"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />

            <Text style={styles.inputLabel}>Payment method</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.methodRow}>
              {PAYMENT_METHODS.map((method) => {
                const active = paymentMethod === method.key;

                return (
                  <Pressable
                    key={method.key}
                    style={[styles.methodChip, active && styles.methodChipActive, !method.auto && styles.methodChipDisabled]}
                    onPress={() => setPaymentMethod(method.key)}
                  >
                    <Icon name={method.icon} size={15} color={active ? "#ffffff" : DARK} />
                    <Text style={[styles.methodText, active && styles.methodTextActive]}>{method.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {!selectedMethod.auto ? (
              <View style={styles.warningBox}>
                <Icon name="information-outline" size={17} color={AMBER} />
                <Text style={styles.warningText}>
                  This method needs a Berries cashier/payment station screen. Use Wallet or Card Test now.
                </Text>
              </View>
            ) : null}

            <Text style={styles.inputLabel}>Reference</Text>
            <TextInput
              value={reference}
              onChangeText={setReference}
              placeholder="Optional payment reference"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />

            <Pressable style={[styles.payBtn, paying && { opacity: 0.55 }]} onPress={payNow} disabled={paying}>
              {paying ? <ActivityIndicator size="small" color="#ffffff" /> : <Icon name="lock-open-check" size={18} color="#ffffff" />}
              <Text style={styles.payText}>{paying ? "Paying..." : "Pay"}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function InfoBox({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <View style={styles.infoBox}>
      <Icon name={icon} size={17} color={BLUE} />
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={2}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { color: MUTED, marginTop: 8, fontSize: 11, fontWeight: "800" },

  header: {
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  refreshBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },

  content: { padding: 12, paddingBottom: 36 },

  statusCard: {
    borderRadius: 26,
    padding: 16,
    borderWidth: 1,
    backgroundColor: "#1f2937",
    borderColor: "#111827",
  },
  statusTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  statusIcon: { width: 54, height: 54, borderRadius: 27, backgroundColor: RED, alignItems: "center", justifyContent: "center" },
  statusTitle: { color: "#ffffff", fontSize: 17, fontWeight: "900" },
  statusSub: { color: "#cbd5e1", fontSize: 10, fontWeight: "800", marginTop: 3, lineHeight: 15 },
  balanceLabel: { color: "#cbd5e1", fontSize: 10, fontWeight: "900", marginTop: 16 },
  balanceText: { color: "#ffffff", fontSize: 34, fontWeight: "900", marginTop: 3 },
  stagePill: {
    alignSelf: "flex-start",
    marginTop: 10,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  stageText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },

  infoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  infoBox: { width: "48.8%", backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, borderRadius: 18, padding: 11 },
  infoLabel: { color: MUTED, fontSize: 8, fontWeight: "900", marginTop: 5 },
  infoValue: { color: DARK, fontSize: 10, fontWeight: "900", marginTop: 3 },

  card: { backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, borderRadius: 22, padding: 12, marginTop: 12 },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  sectionIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  sectionTitle: { color: DARK, fontSize: 14, fontWeight: "900" },
  sectionSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },

  inputLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginTop: 12, marginBottom: 5 },
  input: {
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 15,
    paddingHorizontal: 11,
    paddingVertical: 10,
    color: DARK,
    fontSize: 12,
    fontWeight: "800",
  },

  methodRow: { gap: 8, paddingRight: 12 },
  methodChip: {
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  methodChipActive: { backgroundColor: BLUE, borderColor: BLUE },
  methodChipDisabled: { opacity: 0.75 },
  methodText: { color: DARK, fontSize: 9, fontWeight: "900" },
  methodTextActive: { color: "#ffffff" },

  warningBox: {
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fde68a",
    borderRadius: 16,
    padding: 10,
    marginTop: 10,
    flexDirection: "row",
    gap: 8,
  },
  warningText: { flex: 1, color: "#92400e", fontSize: 10, fontWeight: "800", lineHeight: 15 },

  payBtn: {
    marginTop: 14,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  payText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
});
