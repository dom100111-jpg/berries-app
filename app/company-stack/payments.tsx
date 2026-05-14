// app/company-stack/payments.tsx

import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { canAccessCompanyModule } from "../../src/lib/permissions";
import {
  createPayment,
  getCompanyPayments,
  processWalletPayment,
} from "../../src/lib/payments";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string | null;
  email?: string | null;
  full_name?: string | null;
  role: string;
  member_status?: string | null;
};

type PaymentRow = {
  id: string;
  title?: string | null;
  description?: string | null;
  amount: number;
  currency: string;
  payment_status: string;
  payment_purpose: string;
  payer_type: string;
  receiver_type: string;
  receiver_user_id?: string | null;
  receiver_company_id?: string | null;
  created_at: string;
  payment_method?: string | null;
reference_table?: string | null;
reference_id?: string | null;
};

type PayrollPeriodRow = {
  id: string;
  company_id: string;
  user_id: string;
  period_start: string;
  period_end: string;
  currency?: string | null;
  net_pay?: number | null;
  payroll_status?: string | null;
};

function getMonthStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
}

function getMonthEnd() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
}

function formatShortDate(value: string) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

function statusColor(status: string) {
  if (status === "paid") return "#16a34a";
  if (status === "proof_uploaded" || status === "processing") return "#2563eb";
  if (status === "failed" || status === "cancelled") return "#dc2626";
  return "#92400e";
}

function StatusPill({ status }: { status: string }) {
  const color = statusColor(status);
  return (
    <View style={[styles.statusPill, { borderColor: color }]}>
      <Text style={[styles.statusText, { color }]}>{status}</Text>
    </View>
  );
}

export default function PaymentsScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [companyMembers, setCompanyMembers] = useState<CompanyMemberRow[]>([]);
  const [selectedReceiver, setSelectedReceiver] = useState<CompanyMemberRow | null>(null);
  const [selectedPayroll, setSelectedPayroll] = useState<PayrollPeriodRow | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);

  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [receiverOpen, setReceiverOpen] = useState(false);

  const [canViewPayments, setCanViewPayments] = useState(false);
  const [canCreatePayments, setCanCreatePayments] = useState(false);

  const periodStart = useMemo(() => getMonthStart(), []);
  const periodEnd = useMemo(() => getMonthEnd(), []);

  const receiverNameByUserId = useMemo(() => {
    const map: Record<string, string> = {};
    companyMembers.forEach((m) => {
      if (m.user_id) map[m.user_id] = m.full_name || m.email || "User";
    });
    return map;
  }, [companyMembers]);

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id;
      if (!uid) throw new Error("No logged in user found.");

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let query = supabase
        .from("company_members")
        .select("id, company_id, user_id, email, full_name, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active");

      if (savedCompanyId) query = query.eq("company_id", savedCompanyId);

      const { data: memberRows, error: memberError } = await query
        .order("id", { ascending: true })
        .limit(1);

      if (memberError) throw memberError;

      const member = ((memberRows || [])[0] as CompanyMemberRow | undefined) || null;
      if (!member) throw new Error("No active company membership found.");

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, member.company_id);
      setMembership(member);

      const canView = await canAccessCompanyModule("finance_payments", "view", member.company_id);
      const canCreate = await canAccessCompanyModule("finance_payments", "create", member.company_id);

      setCanViewPayments(canView);
      setCanCreatePayments(canCreate);

      if (!canView) {
        setErrorText("You do not have permission to open company payments.");
        setCompanyMembers([]);
        setPayments([]);
        return;
      }

      const { data: workers, error: workersError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, email, full_name, role, member_status")
        .eq("company_id", member.company_id)
        .eq("member_status", "active")
        .not("user_id", "is", null)
        .order("full_name", { ascending: true });

      if (workersError) throw workersError;
      setCompanyMembers((workers as CompanyMemberRow[]) || []);

      const companyPayments = await getCompanyPayments(member.company_id);
      setPayments((companyPayments as PaymentRow[]) || []);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load payments.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectReceiver = async (person: CompanyMemberRow) => {
    try {
      setReceiverOpen(false);
      setSelectedReceiver(person);
      setSelectedPayroll(null);
      setTitle("");
      setAmount("");
      setDescription("");

      if (!membership?.company_id || !person.user_id) return;

      const { data: payroll, error } = await supabase
        .from("work_payroll_periods")
        .select("id, company_id, user_id, period_start, period_end, currency, net_pay, payroll_status")
        .eq("company_id", membership.company_id)
        .eq("user_id", person.user_id)
        .eq("period_start", periodStart)
        .eq("period_end", periodEnd)
        .limit(1)
        .maybeSingle();

      if (error) throw error;

      if (!payroll) {
        Alert.alert("No generated payroll", "Generate this employee’s payroll first.");
        return;
      }

      const slip = payroll as PayrollPeriodRow;
      const netPay = Number(slip.net_pay || 0);

      if (!netPay || netPay <= 0) {
        Alert.alert("No salary amount", "This payroll has no net pay amount.");
        return;
      }

      setSelectedPayroll(slip);
      setTitle("Salary");
      setAmount(String(netPay));
      setDescription(`${person.full_name || "Employee"} salary for ${periodStart} to ${periodEnd}`);
    } catch (err: any) {
      Alert.alert("Payroll check failed", err?.message || "Could not load payroll.");
    }
  };

  const createSalaryPaymentFromPayroll = async () => {
    try {
      if (!membership?.company_id) return Alert.alert("No company", "No active company found.");

      const allowed = await canAccessCompanyModule("finance_payments", "create", membership.company_id);
      if (!allowed) return Alert.alert("No access", "You do not have permission to create payments.");

      if (!selectedReceiver?.user_id) return Alert.alert("Choose receiver", "Please choose who you are paying.");
      if (!selectedPayroll?.id) return Alert.alert("Generate payroll first", "This payment must come from payroll.");

      const netPay = Number(selectedPayroll.net_pay || 0);
      const currency = selectedPayroll.currency || "TWD";

      setSaving(true);

      const { data: existingPayment, error: existingError } = await supabase
        .from("payments")
        .select("id")
        .eq("reference_table", "work_payroll_periods")
        .eq("reference_id", selectedPayroll.id)
        .eq("payment_purpose", "salary")
        .neq("payment_status", "cancelled")
        .limit(1)
        .maybeSingle();

      if (existingError) throw existingError;

      if (existingPayment?.id) {
        router.push({
          pathname: "/company-stack/payment/[paymentId]",
          params: { paymentId: existingPayment.id },
        });
        return;
      }

      const payment = await createPayment({
        company_id: membership.company_id,
        payer_type: "company",
        payer_company_id: membership.company_id,
        payer_user_id: membership.user_id || undefined,
        receiver_type: "individual",
        receiver_user_id: selectedReceiver.user_id,
        amount: netPay,
        currency,
        payment_purpose: "salary",
        payment_method: "manual",
        reference_table: "work_payroll_periods",
        reference_id: selectedPayroll.id,
        title: "Salary",
        description: description.trim() || undefined,
      });

      await supabase
        .from("work_payroll_periods")
        .update({ payroll_status: "payment_created" })
        .eq("id", selectedPayroll.id);

      setTitle("");
      setAmount("");
      setDescription("");
      setSelectedReceiver(null);
      setSelectedPayroll(null);

      await loadData();

      router.push({
        pathname: "/company-stack/payment/[paymentId]",
        params: { paymentId: payment.id },
      });
    } catch (err: any) {
      Alert.alert("Payment failed", err?.message || "Could not create payment.");
    } finally {
      setSaving(false);
    }
  };

  const payWalletPayment = async (payment: PaymentRow) => {
  try {
    if (!membership?.company_id) {
      return Alert.alert("No company", "No active company found.");
    }

    const allowed = await canAccessCompanyModule(
      "finance_payments",
      "create",
      membership.company_id
    );

    if (!allowed) {
      return Alert.alert("No access", "You do not have permission to pay.");
    }

    if (payment.payment_method !== "wallet") {
      return Alert.alert("Wrong method", "This payment is not a wallet payment.");
    }

    if (payment.payment_status === "paid") {
      return Alert.alert("Already paid", "This payment is already paid.");
    }

    setSaving(true);

    await processWalletPayment(payment.id);

    await loadData();

    Alert.alert("Payment successful", "The payment was completed.");
  } catch (err: any) {
    Alert.alert("Payment failed", err?.message || "Could not complete payment.");
  } finally {
    setSaving(false);
  }
};

  return (
    <SafeAreaView style={styles.safeArea}>
      <View pointerEvents="none" style={styles.bgCircleOne} />
      <View pointerEvents="none" style={styles.bgCircleTwo} />

      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => {
            setRefreshing(true);
            loadData();
          }} />
        }
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company/company");
            }}
            hitSlop={16}
            style={styles.backButton}
          >
            <Text style={styles.backText}>‹</Text>
          </Pressable>

          <Text style={styles.title}>Payments</Text>
          <View style={{ width: 34 }} />
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#1d4ed8" />
            <Text style={styles.loadingText}>Loading payments...</Text>
          </View>
        ) : (
          <>
            <Text style={styles.sectionTitle}>Create Payment</Text>

            <Pressable style={styles.dropdownHeader} onPress={() => setReceiverOpen(!receiverOpen)}>
              <View>
                <Text style={styles.dropdownLabel}>Pay to</Text>
                <Text numberOfLines={1} style={styles.dropdownValue}>
                  {selectedReceiver?.full_name || selectedReceiver?.email || "Choose employee"}
                </Text>
              </View>
              <Text style={styles.menuIcon}>{receiverOpen ? "×" : "☰"}</Text>
            </Pressable>

            {receiverOpen ? (
              <View style={styles.dropdownList}>
                <ScrollView nestedScrollEnabled style={{ maxHeight: 210 }}>
                  {companyMembers.length === 0 ? (
                    <Text style={styles.noReceiverText}>No active users found.</Text>
                  ) : (
                    companyMembers.map((person) => (
                      <Pressable key={person.id} style={styles.dropdownItem} onPress={() => selectReceiver(person)}>
                        <Text numberOfLines={1} style={styles.dropdownName}>
                          {person.full_name || person.email || "Unnamed"}
                        </Text>
                        <Text numberOfLines={1} style={styles.dropdownRole}>
                          {person.role || "member"}
                        </Text>
                      </Pressable>
                    ))
                  )}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.formLine}>
              <TextInput value={title} editable={false} placeholder="Payment title" placeholderTextColor="#94a3b8" style={styles.input} />
              <TextInput value={amount} editable={false} placeholder="Amount" placeholderTextColor="#94a3b8" keyboardType="numeric" style={styles.input} />
              <TextInput value={description} editable={false} placeholder="Description / notes" placeholderTextColor="#94a3b8" multiline style={[styles.input, styles.notesInput]} />

              <Pressable
                onPress={createSalaryPaymentFromPayroll}
                disabled={saving || !canCreatePayments}
                style={[styles.createButton, { opacity: saving || !canCreatePayments ? 0.65 : 1 }]}
              >
                {saving ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.createButtonText}>Create Payment</Text>}
              </Pressable>
            </View>

            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>Recent Payments</Text>

            {payments.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>No payments yet.</Text>
              </View>
            ) : (
              <View style={styles.cardGrid}>
                {payments.map((payment) => {
                  const receiverName = payment.receiver_user_id
                    ? receiverNameByUserId[payment.receiver_user_id] || "Individual"
                    : "Company";

                  return (
                    <Pressable
                      key={payment.id}
                      style={styles.paymentCard}
                      onPress={() =>
                        router.push({
                          pathname: "/company-stack/payment/[paymentId]",
                          params: { paymentId: payment.id },
                        })
                      }
                    >
                      <View style={styles.cardTop}>
                        <Text numberOfLines={1} style={styles.cardName}>
                          {receiverName}
                        </Text>
                        <StatusPill status={payment.payment_status} />
                      </View>

                      <View style={styles.cardDivider} />

                      <Text numberOfLines={1} style={styles.cardMeta}>
                        Type: {payment.payment_purpose}
                      </Text>
                      <Text numberOfLines={1} style={styles.cardMeta}>
                        From: {payment.payer_type}
                      </Text>
                      <Text numberOfLines={1} style={styles.cardMeta}>
                        Time: {formatShortDate(payment.created_at)}
                      </Text>

                      <View style={styles.cardBottom}>
                        <Text numberOfLines={1} style={styles.cardAmount}>
                          {Number(payment.amount || 0).toFixed(0)}
                        </Text>
                        <Text style={styles.cardCurrency}>{payment.currency}</Text>
                      </View>
                      {payment.payment_method === "wallet" &&
payment.payment_status !== "paid" ? (
  <Pressable
    onPress={() => payWalletPayment(payment)}
    disabled={saving}
    style={styles.payButton}
  >
    <Text style={styles.payButtonText}>
      {saving ? "Paying..." : "Pay"}
    </Text>
  </Pressable>
) : null}
                    </Pressable>
                  );
                })}
              </View>
            )}

            {!!errorText ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>Error</Text>
                <Text style={styles.errorText}>{errorText}</Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#eef7ff" },
  bgCircleOne: {
    position: "absolute",
    top: -90,
    right: -80,
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(147,197,253,0.32)",
  },
  bgCircleTwo: {
    position: "absolute",
    bottom: 90,
    left: -90,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "rgba(186,230,253,0.38)",
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 34,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  backButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  backText: {
    color: "#0f172a",
    fontSize: 30,
    fontWeight: "900",
  },
  title: {
    color: "#0f172a",
    fontSize: 21,
    fontWeight: "900",
  },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 10,
  },
  dropdownHeader: {
    minHeight: 54,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.42)",
    backgroundColor: "rgba(255,255,255,0.48)",
    paddingHorizontal: 14,
    paddingVertical: 9,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  dropdownLabel: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "900",
  },
  dropdownValue: {
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "900",
    marginTop: 2,
    maxWidth: 260,
  },
  menuIcon: {
    color: "#2563eb",
    fontSize: 24,
    fontWeight: "900",
  },
  dropdownList: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.34)",
    backgroundColor: "rgba(255,255,255,0.68)",
    paddingVertical: 4,
    marginBottom: 10,
  },
  dropdownItem: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.20)",
  },
  dropdownName: {
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "900",
  },
  dropdownRole: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 2,
  },
  noReceiverText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
    padding: 14,
  },
  formLine: { gap: 8 },
  input: {
    backgroundColor: "rgba(255,255,255,0.42)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "700",
  },
  notesInput: {
    minHeight: 64,
    textAlignVertical: "top",
  },
  createButton: {
    backgroundColor: "#1d4ed8",
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 2,
  },
  createButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(147,197,253,0.32)",
    marginVertical: 14,
  },
  cardGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  paymentCard: {
    width: "48.8%",
    minHeight: 118,
    paddingVertical: 9,
    paddingHorizontal: 9,
    borderBottomWidth: 1,
    borderTopWidth: 1,
    borderColor: "rgba(147,197,253,0.30)",
    backgroundColor: "rgba(255,255,255,0.25)",
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 5,
  },
  cardName: {
    flex: 1,
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
  },
  cardDivider: {
    height: 1,
    backgroundColor: "rgba(147,197,253,0.28)",
    marginVertical: 7,
  },
  cardMeta: {
    color: "#475569",
    fontSize: 10,
    fontWeight: "800",
    marginBottom: 3,
  },
  cardBottom: {
    marginTop: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  cardAmount: {
    flex: 1,
    color: "#0f172a",
    fontSize: 16,
    fontWeight: "900",
  },
  cardCurrency: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "900",
    marginLeft: 4,
  },
  statusPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: "rgba(255,255,255,0.42)",
  },
  statusText: {
    fontSize: 8,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  emptyBox: {
    paddingVertical: 28,
    alignItems: "center",
  },
  emptyText: {
    color: "#64748b",
    fontWeight: "800",
  },
  loadingBox: {
    paddingTop: 70,
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "800",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 18,
    padding: 14,
    marginTop: 14,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 14,
    lineHeight: 20,
  },
  payButton: {
  marginTop: 8,
  backgroundColor: "#1d4ed8",
  borderRadius: 12,
  paddingVertical: 8,
  alignItems: "center",
},
payButtonText: {
  color: "#ffffff",
  fontSize: 12,
  fontWeight: "900",
},
});