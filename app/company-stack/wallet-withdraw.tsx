import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { ChevronLeft, Eye, EyeOff } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type WalletRow = {
  id: string;
  company_id: string;
  available_balance?: number | string | null;
  currency?: string | null;
};

function money(value: any) {
  return Number(value || 0).toFixed(2);
}

export default function WalletWithdrawScreen() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [hideBalance, setHideBalance] = useState(false);

  const [wallet, setWallet] = useState<WalletRow | null>(null);

  const [amount, setAmount] = useState("");
  const [accountName, setAccountName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");

  async function loadWallet() {
    try {
      const companyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);
      if (!companyId) throw new Error("No active company.");

      const { data, error } = await supabase
        .from("company_wallets")
        .select("*")
        .eq("company_id", companyId)
        .maybeSingle();

      if (error) throw error;
      setWallet(data || null);
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to load wallet.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadWallet();
  }, []);

  async function submitWithdrawal() {
    try {
      if (!wallet?.id) {
        Alert.alert("Wallet Missing", "Company wallet not found.");
        return;
      }

      const available = Number(wallet.available_balance || 0);
      const cleanAmount = Number(amount || 0);

      if (!cleanAmount || cleanAmount <= 0) {
        Alert.alert("Invalid Amount", "Enter a valid amount.");
        return;
      }

      if (cleanAmount > available) {
        Alert.alert("Insufficient Balance", "Withdrawal exceeds available balance.");
        return;
      }

      setSubmitting(true);

      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id || null;

      const { error: withdrawalError } = await supabase
        .from("company_wallet_withdrawals")
        .insert({
          company_id: wallet.company_id,
          wallet_id: wallet.id,
          requested_by: userId,
          amount: cleanAmount,
          currency: wallet.currency || "USD",
          withdrawal_method: "bank",
          account_name: accountName || null,
          bank_name: bankName || null,
          account_number: accountNumber || null,
          phone_number: phoneNumber || null,
          status: "pending",
        });

      if (withdrawalError) throw withdrawalError;

      const nextAvailable = Number(wallet.available_balance || 0) - cleanAmount;

      const { error: walletError } = await supabase
        .from("company_wallets")
        .update({
          available_balance: nextAvailable,
          pending_balance: cleanAmount,
          updated_at: new Date().toISOString(),
        })
        .eq("id", wallet.id);

      if (walletError) throw walletError;

      Alert.alert("Withdrawal Requested", "Your withdrawal request was submitted.");
      router.back();
    } catch (err: any) {
      Alert.alert("Withdrawal Failed", err?.message || "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  const balanceText = hideBalance
    ? "••••••"
    : `${wallet?.currency || "USD"} ${money(wallet?.available_balance)}`;

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingBox}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading withdrawal...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <ChevronLeft size={22} color="#0f172a" strokeWidth={2.5} />
          </Pressable>

          <Text style={styles.title}>Withdraw</Text>
        </View>

        <View style={styles.balanceHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.balanceLabel}>Available</Text>
            <Text style={styles.balanceAmount}>{balanceText}</Text>
          </View>

          <Pressable
            onPress={() => setHideBalance((prev) => !prev)}
            style={styles.eyeButton}
          >
            {hideBalance ? (
              <EyeOff size={18} color="#2563eb" />
            ) : (
              <Eye size={18} color="#2563eb" />
            )}
          </Pressable>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.lineField}>
            <Text style={styles.label}>Amount</Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />
          </View>

          <View style={styles.lineField}>
            <Text style={styles.label}>Account Name</Text>
            <TextInput
              value={accountName}
              onChangeText={setAccountName}
              placeholder="Account holder"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />
          </View>

          <View style={styles.lineField}>
            <Text style={styles.label}>Bank Name</Text>
            <TextInput
              value={bankName}
              onChangeText={setBankName}
              placeholder="Bank name"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />
          </View>

          <View style={styles.lineField}>
            <Text style={styles.label}>Account Number</Text>
            <TextInput
              value={accountNumber}
              onChangeText={setAccountNumber}
              placeholder="Bank account"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />
          </View>

          <View style={styles.lineField}>
            <Text style={styles.label}>Phone Number</Text>
            <TextInput
              value={phoneNumber}
              onChangeText={setPhoneNumber}
              placeholder="Phone number"
              placeholderTextColor="#94a3b8"
              keyboardType="phone-pad"
              style={styles.input}
            />
          </View>

          <View style={styles.submitRow}>
            <Pressable
              style={[styles.submitButton, submitting && { opacity: 0.55 }]}
              disabled={submitting}
              onPress={submitWithdrawal}
            >
              <Text style={styles.submitButtonText}>
                {submitting ? "Sending..." : "Request"}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#eef7ff",
  },

  loadingBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },

  topBar: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.20)",
    backgroundColor: "rgba(238,247,255,0.97)",
  },

  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.70)",
  },

  title: {
    marginLeft: 10,
    color: "#0f172a",
    fontSize: 18,
    fontWeight: "800",
  },

  balanceHeader: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.20)",
    backgroundColor: "rgba(238,247,255,0.97)",
  },

  balanceLabel: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 2,
  },

  balanceAmount: {
    color: "#0f172a",
    fontSize: 24,
    fontWeight: "800",
  },

  eyeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(219,234,254,0.72)",
  },

  content: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 120,
  },

  lineField: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(100,116,139,0.14)",
  },

  label: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 3,
  },

  input: {
    color: "#0f172a",
    fontSize: 16,
    paddingVertical: 8,
  },

  submitRow: {
    alignItems: "flex-end",
    marginTop: 18,
  },

  submitButton: {
    backgroundColor: "rgba(37,99,235,0.12)",
    borderWidth: 1,
    borderColor: "rgba(37,99,235,0.22)",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },

  submitButtonText: {
    color: "#1d4ed8",
    fontSize: 13,
    fontWeight: "800",
  },
});