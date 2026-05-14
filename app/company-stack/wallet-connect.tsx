import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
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

type MemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role?: string | null;
  member_status?: string | null;
};

type PaymentAccountRow = {
  id: string;
  company_id: string;
  stripe_account_id?: string | null;
  stripe_account_status?: string | null;
  payouts_enabled?: boolean | null;
  charges_enabled?: boolean | null;
  account_holder_name?: string | null;
  email?: string | null;
  phone?: string | null;
  country?: string | null;
};

export default function WalletConnectScreen() {
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [member, setMember] = useState<MemberRow | null>(null);
  const [account, setAccount] = useState<PaymentAccountRow | null>(null);

  const [accountHolderName, setAccountHolderName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const canManage =
    member?.role === "owner" ||
    member?.role === "ceo" ||
    member?.role === "admin" ||
    member?.role === "director";

  async function loadData() {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id;
      if (!uid) throw new Error("No logged in user found.");

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let memberQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active");

      if (savedCompanyId) {
        memberQuery = memberQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRows, error: memberError } = await memberQuery.limit(1);
      if (memberError) throw memberError;

      const activeMember = ((memberRows || [])[0] as MemberRow | undefined) || null;
      if (!activeMember) throw new Error("No active company membership found.");

      setMember(activeMember);
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeMember.company_id);

      const { data: accountRow, error: accountError } = await supabase
        .from("company_payment_accounts")
        .select("*")
        .eq("company_id", activeMember.company_id)
        .maybeSingle();

      if (accountError) throw accountError;

      const safeAccount = (accountRow as PaymentAccountRow) || null;
      setAccount(safeAccount);

      setAccountHolderName(safeAccount?.account_holder_name || "");
      setEmail(safeAccount?.email || "");
      setPhone(safeAccount?.phone || "");
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load wallet connection.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function connectStripe() {
  try {
    if (!member?.company_id) {
      Alert.alert("Missing Company", "No active company found.");
      return;
    }

    if (!canManage) {
      Alert.alert(
        "Not Allowed",
        "Only owner, CEO, admin, or director can connect payout accounts."
      );
      return;
    }

    if (!accountHolderName.trim()) {
      Alert.alert("Missing Name", "Enter the account holder name.");
      return;
    }

    if (!email.trim()) {
      Alert.alert("Missing Email", "Enter the payout contact email.");
      return;
    }

    setConnecting(true);

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      Alert.alert("Not Logged In", "Please log in again.");
      return;
    }

    const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !anonKey) {
      Alert.alert("Missing Config", "Supabase URL or anon key is missing.");
      return;
    }

    const response = await fetch(
      `${supabaseUrl}/functions/v1/create-stripe-connected-account`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          apikey: anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          company_id: member.company_id,
          account_holder_name: accountHolderName.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          country: "US",
        }),
      }
    );

    const data = await response.json();

    console.log("STRIPE FUNCTION RESPONSE:", data);

    if (!response.ok) {
      Alert.alert("Stripe Error", data?.error || "Stripe function failed.");
      return;
    }

    if (data?.onboarding_url) {
      await Linking.openURL(data.onboarding_url);
    } else {
      Alert.alert("Missing Link", "Stripe onboarding link was not returned.");
    }

    await loadData();
  } catch (err: any) {
    Alert.alert("Stripe Connect Error", err?.message || "Failed to connect Stripe.");
  } finally {
    setConnecting(false);
  }
}
async function refreshStripeStatus() {
  try {
    if (!member?.company_id) {
      Alert.alert("Missing Company", "No active company found.");
      return;
    }

    setConnecting(true);

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      Alert.alert("Not Logged In", "Please log in again.");
      return;
    }

    const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !anonKey) {
      Alert.alert("Missing Config", "Supabase URL or anon key is missing.");
      return;
    }

    const response = await fetch(
      `${supabaseUrl}/functions/v1/create-stripe-connected-account`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          apikey: anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "refresh_status",
          company_id: member.company_id,
          account_holder_name: accountHolderName.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          country: "US",
        }),
      }
    );

    const data = await response.json();

    if (!response.ok || data?.error) {
      Alert.alert("Refresh Error", data?.error || "Could not refresh Stripe status.");
      return;
    }

    await loadData();

    Alert.alert("Status Refreshed", "Stripe payout status was updated.");
  } catch (err: any) {
    Alert.alert("Refresh Error", err?.message || "Failed to refresh Stripe status.");
  } finally {
    setConnecting(false);
  }
}

  const status = String(account?.stripe_account_status || "not_connected");
  const payoutsEnabled = !!account?.payouts_enabled;

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading payout setup...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View pointerEvents="none" style={styles.bgCircleOne} />
      <View pointerEvents="none" style={styles.bgCircleTwo} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <Text style={styles.title}>Connect Payout Account</Text>
        <Text style={styles.subtitle}>
          Connect the selling company to Stripe so approved withdrawals can be paid to the company bank account.
        </Text>

        {!!errorText && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}

        <View style={styles.statusCard}>
          <Text style={styles.statusLabel}>Stripe Status</Text>
          <Text style={styles.statusValue}>{status.replace(/_/g, " ")}</Text>

          <View style={styles.statusRow}>
            <Text style={styles.statusMiniLabel}>Payouts</Text>
            <Text style={[styles.statusMiniValue, payoutsEnabled && styles.greenText]}>
              {payoutsEnabled ? "Enabled" : "Not enabled yet"}
            </Text>
          </View>

          {!!account?.stripe_account_id && (
            <Text style={styles.smallText}>
              Stripe account: {account.stripe_account_id}
            </Text>
          )}
        </View>

        {!canManage && (
          <View style={styles.warningBox}>
            <Text style={styles.warningTitle}>View Only</Text>
            <Text style={styles.warningText}>
              Only owner, CEO, admin, or director can connect Stripe payouts.
            </Text>
          </View>
        )}

        <View style={styles.formCard}>
          <Text style={styles.label}>Account Holder Name</Text>
          <TextInput
            value={accountHolderName}
            onChangeText={setAccountHolderName}
            placeholder="Company or account holder name"
            placeholderTextColor="#94a3b8"
            style={styles.input}
            editable={canManage && !connecting}
          />

          <Text style={styles.label}>Email</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Payout contact email"
            placeholderTextColor="#94a3b8"
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
            editable={canManage && !connecting}
          />

          <Text style={styles.label}>Phone</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="Phone number"
            placeholderTextColor="#94a3b8"
            keyboardType="phone-pad"
            style={styles.input}
            editable={canManage && !connecting}
          />

          <Pressable
            disabled={!canManage || connecting}
            onPress={connectStripe}
            style={[
              styles.primaryButton,
              (!canManage || connecting) && styles.disabledButton,
            ]}
          >
            {connecting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {account?.stripe_account_id ? "Continue Stripe Setup" : "Connect Stripe"}
              </Text>
            )}
          </Pressable>

         <Pressable onPress={refreshStripeStatus} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Refresh Status</Text>
          </Pressable>
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>Important</Text>
          <Text style={styles.infoText}>
            This screen only opens Stripe onboarding. Real bank payouts will work after the Stripe account says payouts enabled.
          </Text>
        </View>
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
    bottom: 80,
    left: -90,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "rgba(186,230,253,0.38)",
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 40,
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "800",
  },
  backButton: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.75)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.45)",
    marginBottom: 16,
  },
  backButtonText: {
    color: "#0f172a",
    fontWeight: "900",
  },
  title: {
    color: "#0f172a",
    fontSize: 30,
    fontWeight: "900",
    marginBottom: 6,
  },
  subtitle: {
    color: "#64748b",
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 22,
    marginBottom: 16,
  },
  statusCard: {
    backgroundColor: "#081534",
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
  },
  statusLabel: {
    color: "#cbd5e1",
    fontSize: 13,
    fontWeight: "900",
    marginBottom: 6,
  },
  statusValue: {
    color: "#fff",
    fontSize: 26,
    fontWeight: "900",
    textTransform: "capitalize",
    marginBottom: 14,
  },
  statusRow: {
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
  },
  statusMiniLabel: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 4,
  },
  statusMiniValue: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "900",
  },
  greenText: {
    color: "#86efac",
  },
  smallText: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "700",
  },
  formCard: {
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    borderRadius: 24,
    padding: 16,
    marginBottom: 14,
  },
  label: {
    color: "#0f172a",
    fontWeight: "900",
    marginBottom: 8,
    marginTop: 12,
  },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#dbeafe",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "700",
  },
  primaryButton: {
    backgroundColor: "#2563eb",
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 22,
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
  },
  secondaryButton: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 10,
  },
  secondaryButtonText: {
    color: "#2563eb",
    fontWeight: "900",
    fontSize: 15,
  },
  disabledButton: {
    opacity: 0.55,
  },
  warningBox: {
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fde68a",
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  warningTitle: {
    color: "#92400e",
    fontWeight: "900",
    marginBottom: 4,
  },
  warningText: {
    color: "#92400e",
    fontWeight: "700",
    lineHeight: 20,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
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
  infoBox: {
    backgroundColor: "rgba(255,255,255,0.60)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    borderRadius: 20,
    padding: 14,
  },
  infoTitle: {
    color: "#0f172a",
    fontWeight: "900",
    marginBottom: 6,
  },
  infoText: {
    color: "#64748b",
    fontWeight: "700",
    lineHeight: 20,
  },
});