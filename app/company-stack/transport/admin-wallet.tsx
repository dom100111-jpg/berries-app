// app/company-stack/transport/admin-wallet.tsx

import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

type AdminRow = {
  id: string;
  user_id: string;
  role?: string | null;
  country?: string | null;
  country_code?: string | null;
  is_active?: boolean | null;
};

type CountrySettingRow = {
  country_code: string;
  country_name: string;
  currency: string;
  driver_percent: number | string;
  admin_percent: number | string;
  platform_percent: number | string;
  is_active?: boolean | null;
};

type AdminWalletRow = {
  id: string;
  country_code: string;
  currency?: string | null;
  balance: number | string;
};

type OwnerWalletRow = {
  id: string;
  owner_user_id: string;
  balance: number | string;
  currency?: string | null;
};

type DriverWalletRow = {
  id: string;
  provider_id: string;
  balance: number | string;
};

type TransportPaymentRow = {
  id: string;
  request_id?: string | null;
  customer_user_id?: string | null;
  total_amount?: number | string | null;
  driver_amount?: number | string | null;
  admin_amount?: number | string | null;
  owner_amount?: number | string | null;
  currency?: string | null;
  payment_status?: string | null;
  created_at?: string | null;
};

function toNumber(value: any) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function money(value: any, currency?: string | null) {
  return `${currency || ""} ${toNumber(value).toFixed(2)}`;
}

function formatDate(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TransportAdminWalletScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminRole, setAdminRole] = useState("");
  const [adminCountry, setAdminCountry] = useState<string | null>(null);

  const [countrySettings, setCountrySettings] = useState<CountrySettingRow[]>([]);
  const [adminWallets, setAdminWallets] = useState<AdminWalletRow[]>([]);
  const [ownerWallets, setOwnerWallets] = useState<OwnerWalletRow[]>([]);
  const [driverWallets, setDriverWallets] = useState<DriverWalletRow[]>([]);
  const [payments, setPayments] = useState<TransportPaymentRow[]>([]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const userId = authData.user?.id;
      if (!userId) {
        router.replace("/auth/login");
        return;
      }

      const { data: adminData, error: adminError } = await supabase
        .from("transport_admins")
        .select("*")
        .eq("user_id", userId)
        .eq("is_active", true)
        .maybeSingle();

      if (adminError) throw adminError;

      const admin = adminData as AdminRow | null;
      const allowed =
        admin?.role === "owner" ||
        admin?.role === "admin" ||
        admin?.role === "manager";

      setIsAdmin(!!allowed);
      setAdminRole(admin?.role || "");
      setAdminCountry(admin?.country_code || admin?.country || null);

      if (!allowed) return;

      const { data: settingsData, error: settingsError } = await supabase
        .from("transport_country_settings")
        .select("*")
        .eq("is_active", true)
        .order("country_name", { ascending: true });

      if (settingsError) throw settingsError;

      const { data: adminWalletData, error: adminWalletError } = await supabase
        .from("transport_admin_wallets")
        .select("*")
        .order("country_code", { ascending: true });

      if (adminWalletError) throw adminWalletError;

      const { data: ownerWalletData, error: ownerWalletError } = await supabase
        .from("transport_owner_wallets")
        .select("*")
        .order("created_at", { ascending: false });

      if (ownerWalletError) throw ownerWalletError;

      const { data: driverWalletData, error: driverWalletError } = await supabase
        .from("transport_driver_wallets")
        .select("*")
        .limit(100);

      if (driverWalletError) throw driverWalletError;

      const { data: paymentData, error: paymentError } = await supabase
        .from("transport_payments")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);

      if (paymentError) throw paymentError;

      setCountrySettings((settingsData || []) as CountrySettingRow[]);
      setAdminWallets((adminWalletData || []) as AdminWalletRow[]);
      setOwnerWallets((ownerWalletData || []) as OwnerWalletRow[]);
      setDriverWallets((driverWalletData || []) as DriverWalletRow[]);
      setPayments((paymentData || []) as TransportPaymentRow[]);
    } catch (error: any) {
      Alert.alert("Wallet error", error?.message || "Could not load wallet data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const totalAdminBalance = useMemo(() => {
    return adminWallets.reduce((sum, item) => sum + toNumber(item.balance), 0);
  }, [adminWallets]);

  const totalDriverBalance = useMemo(() => {
    return driverWallets.reduce((sum, item) => sum + toNumber(item.balance), 0);
  }, [driverWallets]);

  const totalPlatformBalance = useMemo(() => {
    return ownerWallets.reduce((sum, item) => sum + toNumber(item.balance), 0);
  }, [ownerWallets]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#3556a8" />
        <Text style={styles.loadingText}>Loading transport wallet...</Text>
      </SafeAreaView>
    );
  }

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={styles.backArrow}>‹</Text>
          </Pressable>

          <Text style={styles.headerTitle}>Admin Wallet</Text>
          <Text style={styles.emptyText}>
            You do not have permission to view transport wallet records.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircle1} />
      <View style={styles.bgCircle2} />

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={styles.backArrow}>‹</Text>
          </Pressable>

          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>Transport Wallet</Text>
            <Text style={styles.headerSub}>
              Role: {adminRole || "admin"}
              {adminCountry ? ` • ${adminCountry}` : ""}
            </Text>
          </View>
        </View>

        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Admin</Text>
            <Text style={styles.summaryValue}>{totalAdminBalance.toFixed(2)}</Text>
          </View>

          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Drivers</Text>
            <Text style={styles.summaryValue}>{totalDriverBalance.toFixed(2)}</Text>
          </View>

          <View style={styles.summaryCard}>
            <Text style={styles.summaryLabel}>Berries</Text>
            <Text style={styles.summaryValue}>{totalPlatformBalance.toFixed(2)}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Country admin wallets</Text>

        {adminWallets.length === 0 ? (
          <Text style={styles.emptyText}>No admin wallets created yet.</Text>
        ) : (
          adminWallets.map((wallet) => {
            const setting = countrySettings.find(
              (item) => item.country_code === wallet.country_code
            );

            return (
              <View key={wallet.id} style={styles.walletRow}>
                <View>
                  <Text style={styles.walletTitle}>
                    {setting?.country_name || wallet.country_code}
                  </Text>
                  <Text style={styles.walletSub}>
                    {wallet.country_code} • {wallet.currency || setting?.currency || ""}
                  </Text>
                </View>

                <Text style={styles.walletAmount}>
                  {money(wallet.balance, wallet.currency || setting?.currency)}
                </Text>
              </View>
            );
          })
        )}

        <Text style={styles.sectionTitle}>Country split settings</Text>

        {countrySettings.map((item) => (
          <View key={item.country_code} style={styles.splitCard}>
            <Text style={styles.walletTitle}>
              {item.country_name} ({item.currency})
            </Text>
            <Text style={styles.walletSub}>
              Driver {item.driver_percent}% • Admin {item.admin_percent}% • Berries{" "}
              {item.platform_percent}%
            </Text>
          </View>
        ))}

        <Text style={styles.sectionTitle}>Recent transport payments</Text>

        {payments.length === 0 ? (
          <Text style={styles.emptyText}>No transport payments yet.</Text>
        ) : (
          payments.map((payment) => (
            <View key={payment.id} style={styles.paymentCard}>
              <View style={styles.paymentTop}>
                <Text style={styles.walletTitle}>
                  {money(payment.total_amount, payment.currency)}
                </Text>

                <View style={styles.statusPill}>
                  <Text style={styles.statusText}>
                    {payment.payment_status || "pending"}
                  </Text>
                </View>
              </View>

              <Text style={styles.walletSub}>
                Driver: {money(payment.driver_amount, payment.currency)} • Admin:{" "}
                {money(payment.admin_amount, payment.currency)} • Berries:{" "}
                {money(payment.owner_amount, payment.currency)}
              </Text>

              <Text style={styles.dateText}>{formatDate(payment.created_at)}</Text>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },

  center: {
    flex: 1,
    backgroundColor: "#f7fbff",
    alignItems: "center",
    justifyContent: "center",
  },

  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
  },

  bgCircle1: {
    position: "absolute",
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(191,219,254,0.26)",
    top: -70,
    right: -80,
  },

  bgCircle2: {
    position: "absolute",
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "rgba(147,197,253,0.16)",
    bottom: 90,
    left: -80,
  },

  container: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 42,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },

  backArrow: {
    fontSize: 24,
    color: "#1e293b",
    fontWeight: "400",
    marginRight: 12,
  },

  headerText: {
    flex: 1,
  },

  headerTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
  },

  headerSub: {
    marginTop: 2,
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
  },

  summaryRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 18,
  },

  summaryCard: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    padding: 12,
  },

  summaryLabel: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
  },

  summaryValue: {
    marginTop: 6,
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "900",
  },

  sectionTitle: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
    marginTop: 18,
    marginBottom: 8,
  },

  walletRow: {
    minHeight: 62,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.3)",
    padding: 12,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  walletTitle: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
  },

  walletSub: {
    marginTop: 3,
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 16,
  },

  walletAmount: {
    color: "#166534",
    fontSize: 13,
    fontWeight: "900",
    marginLeft: 10,
  },

  splitCard: {
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.84)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.3)",
    padding: 12,
    marginBottom: 8,
  },

  paymentCard: {
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.3)",
    padding: 12,
    marginBottom: 8,
  },

  paymentTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  statusPill: {
    backgroundColor: "#e0edff",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },

  statusText: {
    color: "#3556a8",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
  },

  dateText: {
    marginTop: 6,
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "700",
  },

  emptyText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
    paddingVertical: 10,
  },
});