// app/company-stack/berries-services/private-teacher/teacher/earnings.tsx
// TEACHER EARNINGS - lesson payment status and payout overview

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { teacherService, type TeacherPaymentRow } from "../../../../../src/services/TeacherService";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const AMBER = "#f59e0b";
const RED = "#ef4444";

function money(value: number, currency = "TWD") {
  return `${currency} ${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

export default function TeacherEarningsScreen() {
  const [payments, setPayments] = useState<TeacherPaymentRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setPayments(await teacherService.getMyTeacherPayments());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const summary = useMemo(() => {
    const currency = payments[0]?.currency || "TWD";
    const sum = (statuses: string[]) =>
      payments
        .filter((p) => statuses.includes(String(p.status || "")))
        .reduce((total, p) => total + Number(p.amount || 0), 0);
    return {
      currency,
      released: sum(["released", "paid"]),
      pending: sum(["pending", "unpaid"]),
      held: sum(["held"]),
      refunded: sum(["refunded"]),
    };
  }, [payments]);

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>Earnings</Text>
        <View style={s.backBtn} />
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator size="large" color={BLUE} /></View>
      ) : (
        <ScrollView contentContainerStyle={s.body}>
          <View style={s.summaryGrid}>
            <View style={s.summaryCard}>
              <MaterialCommunityIcons name="cash-check" size={22} color={GREEN} />
              <Text style={s.summaryLabel}>Released</Text>
              <Text style={s.summaryValue}>{money(summary.released, summary.currency)}</Text>
            </View>
            <View style={s.summaryCard}>
              <MaterialCommunityIcons name="clock-outline" size={22} color={AMBER} />
              <Text style={s.summaryLabel}>Pending</Text>
              <Text style={s.summaryValue}>{money(summary.pending, summary.currency)}</Text>
            </View>
            <View style={s.summaryCard}>
              <MaterialCommunityIcons name="lock-clock" size={22} color={BLUE} />
              <Text style={s.summaryLabel}>Held</Text>
              <Text style={s.summaryValue}>{money(summary.held, summary.currency)}</Text>
            </View>
            <View style={s.summaryCard}>
              <MaterialCommunityIcons name="cash-refund" size={22} color={RED} />
              <Text style={s.summaryLabel}>Refunded</Text>
              <Text style={s.summaryValue}>{money(summary.refunded, summary.currency)}</Text>
            </View>
          </View>

          <Text style={s.section}>Payment History</Text>
          {payments.length === 0 ? (
            <View style={s.empty}>
              <MaterialCommunityIcons name="wallet-outline" size={44} color="#cbd5e1" />
              <Text style={s.emptyText}>No teacher payments yet.</Text>
            </View>
          ) : null}
          {payments.map((payment) => (
            <View key={payment.id} style={s.paymentCard}>
              <View style={{ flex: 1 }}>
                <Text style={s.paymentTitle}>{money(Number(payment.amount || 0), payment.currency)}</Text>
                <Text style={s.paymentMeta}>{new Date(payment.created_at).toLocaleString()}</Text>
              </View>
              <View style={s.statusPill}>
                <Text style={s.statusText}>{payment.status.replace(/_/g, " ").toUpperCase()}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  body: { padding: 16, paddingBottom: 40 },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  summaryCard: { width: "48%", minHeight: 106, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", padding: 14, justifyContent: "center" },
  summaryLabel: { marginTop: 8, fontSize: 11, fontWeight: "800", color: MUTED },
  summaryValue: { marginTop: 3, fontSize: 15, fontWeight: "900", color: TEXT },
  section: { marginTop: 22, marginBottom: 8, fontSize: 12, fontWeight: "900", color: TEXT },
  empty: { alignItems: "center", paddingVertical: 40 },
  emptyText: { marginTop: 8, fontSize: 12, fontWeight: "700", color: MUTED },
  paymentCard: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", padding: 14, marginBottom: 8 },
  paymentTitle: { fontSize: 14, fontWeight: "900", color: TEXT },
  paymentMeta: { marginTop: 3, fontSize: 10, fontWeight: "700", color: MUTED },
  statusPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: "#eff6ff" },
  statusText: { fontSize: 9, fontWeight: "900", color: BLUE },
});
