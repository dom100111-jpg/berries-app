// app/company-stack/berries-services/provider-payment-success.tsx
// BERRIES SERVICES - PROVIDER PAYMENT SUCCESS

import { MaterialCommunityIcons } from "@expo/vector-icons";
const Icon = MaterialCommunityIcons as any;

import { router, useLocalSearchParams } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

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

export default function ProviderPaymentSuccessScreen() {
  const params = useLocalSearchParams<{
    providerId?: string;
    serviceType?: string;
    amount?: string;
    currency?: string;
    reference?: string;
  }>();

  const serviceType = String(params.serviceType || "ride");
  const amount = String(params.amount || "0");
  const currency = String(params.currency || "TWD");
  const reference = String(params.reference || "");

  const openDashboard = () => {
    if (serviceType === "ride") {
      router.replace("/company-stack/berries-services/ride/provider/dashboard" as any);
      return;
    }

    router.replace("/company-stack/berries-services" as any);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.card}>
        <View style={styles.iconBox}>
          <Icon name="check-bold" size={42} color="#ffffff" />
        </View>

        <Text style={styles.title}>Payment Successful</Text>
        <Text style={styles.text}>
          Berries wallet received the payment. Your {clean(serviceType)} provider account is unlocked automatically.
        </Text>

        <View style={styles.amountBox}>
          <Text style={styles.amountLabel}>Amount paid</Text>
          <Text style={styles.amountText}>{money(amount, currency)}</Text>
        </View>

        {reference ? (
          <View style={styles.refBox}>
            <Text style={styles.refLabel}>Reference</Text>
            <Text style={styles.refText}>{reference}</Text>
          </View>
        ) : null}

        <Pressable style={styles.primaryBtn} onPress={openDashboard}>
          <Icon name="view-dashboard-outline" size={18} color="#ffffff" />
          <Text style={styles.primaryText}>Open Provider Dashboard</Text>
        </Pressable>

        <Pressable style={styles.secondaryBtn} onPress={() => router.replace("/company-stack/berries-services" as any)}>
          <Text style={styles.secondaryText}>Back to Berries Services</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
  },
  card: {
    width: "100%",
    backgroundColor: CARD,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    alignItems: "center",
  },
  iconBox: {
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: { color: DARK, fontSize: 24, fontWeight: "900", textAlign: "center" },
  text: {
    color: MUTED,
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 18,
    textAlign: "center",
    marginTop: 8,
  },
  amountBox: {
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    borderRadius: 20,
    padding: 14,
    width: "100%",
    marginTop: 18,
  },
  amountLabel: { color: "#166534", fontSize: 10, fontWeight: "900" },
  amountText: { color: "#14532d", fontSize: 26, fontWeight: "900", marginTop: 4 },
  refBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    padding: 12,
    width: "100%",
    marginTop: 10,
  },
  refLabel: { color: MUTED, fontSize: 9, fontWeight: "900" },
  refText: { color: DARK, fontSize: 11, fontWeight: "800", marginTop: 4 },
  primaryBtn: {
    marginTop: 18,
    width: "100%",
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  primaryText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  secondaryBtn: { marginTop: 12, paddingVertical: 10 },
  secondaryText: { color: MUTED, fontSize: 11, fontWeight: "900" },
});
