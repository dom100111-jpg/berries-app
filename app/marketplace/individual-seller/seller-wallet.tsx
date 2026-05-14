import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

type SellerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
};

type SellerWalletRow = {
  id: string;
  seller_profile_id: string;
  seller_user_id: string;
  currency?: string | null;
  balance?: number | string | null;
  available_balance?: number | string | null;
  pending_balance?: number | string | null;
  total_received?: number | string | null;
  total_withdrawn?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type SellerWalletTransactionRow = {
  id: string;
  seller_wallet_id?: string | null;
  seller_profile_id: string;
  seller_user_id: string;
  transaction_type?: string | null;
  amount?: number | string | null;
  currency?: string | null;
  status?: string | null;
  source_type?: string | null;
  note?: string | null;
  created_at?: string | null;
};

function money(value?: number | string | null, currency?: string | null) {
  const num = Number(value || 0);
  return `${currency || "SZL"} ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

export default function SellerWalletScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [profile, setProfile] = useState<SellerProfileRow | null>(null);
  const [wallet, setWallet] = useState<SellerWalletRow | null>(null);
  const [transactions, setTransactions] = useState<SellerWalletTransactionRow[]>([]);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw new Error(authError.message);

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const { data: profileRow, error: profileError } = await supabase
        .from("seller_profiles")
        .select("id, user_id, display_name, store_name")
        .eq("user_id", user.id)
        .maybeSingle();

      if (profileError) throw new Error(profileError.message);

      if (!profileRow) {
        router.replace("/auth/seller-profile");
        return;
      }

      const sellerProfile = profileRow as SellerProfileRow;
      setProfile(sellerProfile);

      let { data: walletRow, error: walletError } = await supabase
        .from("seller_wallets")
        .select("*")
        .eq("seller_profile_id", sellerProfile.id)
        .maybeSingle();

      if (walletError) throw new Error(walletError.message);

      if (!walletRow) {
        const { data: createdWallet, error: createWalletError } = await supabase
          .from("seller_wallets")
          .insert({
            seller_profile_id: sellerProfile.id,
            seller_user_id: sellerProfile.user_id,
            currency: "SZL",
            balance: 0,
            available_balance: 0,
            pending_balance: 0,
            total_received: 0,
            total_withdrawn: 0,
          })
          .select("*")
          .single();

        if (createWalletError) throw new Error(createWalletError.message);

        walletRow = createdWallet;
      }

      const safeWallet = walletRow as SellerWalletRow;
      setWallet(safeWallet);

      const { data: txRows, error: txError } = await supabase
        .from("seller_wallet_transactions")
        .select("*")
        .eq("seller_profile_id", sellerProfile.id)
        .order("created_at", { ascending: false })
        .limit(100);

      if (txError) throw new Error(txError.message);

      setTransactions((txRows as SellerWalletTransactionRow[]) || []);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load seller wallet.");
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

  const currency = wallet?.currency || "SZL";

  const latestIncome = useMemo(() => {
    return transactions.reduce((sum, tx) => {
      const status = String(tx.status || "").toLowerCase();
      if (status !== "completed") return sum;
      return sum + Number(tx.amount || 0);
    }, 0);
  }, [transactions]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading wallet...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/marketplace/individual-seller");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>SELLER WALLET</Text>
          <Text style={styles.heroTitle}>
            {profile?.store_name || profile?.display_name || "My Wallet"}
          </Text>
          <Text style={styles.heroSub}>
            Money from individual buyers and company buyers will show here.
          </Text>
        </View>

        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>Available Balance</Text>
          <Text style={styles.balanceAmount}>
            {money(wallet?.available_balance || wallet?.balance || 0, currency)}
          </Text>

          <View style={styles.balanceGrid}>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{money(wallet?.pending_balance || 0, currency)}</Text>
              <Text style={styles.statLabel}>Pending</Text>
            </View>

            <View style={styles.statBox}>
              <Text style={styles.statValue}>{money(wallet?.total_received || 0, currency)}</Text>
              <Text style={styles.statLabel}>Received</Text>
            </View>

            <View style={styles.statBox}>
              <Text style={styles.statValue}>{money(wallet?.total_withdrawn || 0, currency)}</Text>
              <Text style={styles.statLabel}>Withdrawn</Text>
            </View>
          </View>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Income Summary</Text>
          <Text style={styles.infoLine}>Transactions: {transactions.length}</Text>
          <Text style={styles.infoLine}>Completed Income: {money(latestIncome, currency)}</Text>
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Transactions</Text>

            <Pressable
              onPress={() =>
                router.push("/marketplace/individual-seller/seller-wallet-withdraw")
              }
              style={styles.withdrawButton}
            >
              <Text style={styles.withdrawButtonText}>Withdraw</Text>
            </Pressable>
          </View>

          {transactions.length === 0 ? (
            <Text style={styles.emptyText}>No wallet transactions yet.</Text>
          ) : (
            transactions.map((tx) => (
              <View key={tx.id} style={styles.txRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txTitle}>
                    {String(tx.transaction_type || "Transaction").replace(/_/g, " ")}
                  </Text>
                  <Text style={styles.txMeta}>
                    {tx.note || tx.source_type || "Wallet activity"}
                  </Text>
                  <Text style={styles.txDate}>{formatDate(tx.created_at)}</Text>
                </View>

                <View style={styles.txRight}>
                  <Text style={styles.txAmount}>
                    +{money(tx.amount || 0, tx.currency || currency)}
                  </Text>
                  <Text style={styles.txStatus}>{tx.status || "completed"}</Text>
                </View>
              </View>
            ))
          )}
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "900",
  },
  heroCard: {
    backgroundColor: "rgba(230,240,255,0.84)",
    borderRadius: 24,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 27,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroSub: {
    color: "#23408e",
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "700",
  },
  balanceCard: {
    backgroundColor: "#081534",
    borderRadius: 26,
    padding: 18,
    marginBottom: 12,
  },
  balanceLabel: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 6,
  },
  balanceAmount: {
    color: "#fff",
    fontSize: 34,
    fontWeight: "900",
    marginBottom: 16,
  },
  balanceGrid: {
    flexDirection: "row",
    gap: 8,
  },
  statBox: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 16,
    padding: 10,
  },
  statValue: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 12,
    marginBottom: 4,
  },
  statLabel: {
    color: "#cbd5e1",
    fontWeight: "700",
    fontSize: 11,
  },
  sectionCard: {
    backgroundColor: "#fff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 14,
    marginBottom: 12,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 10,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 8,
  },
  infoLine: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "700",
  },
  withdrawButton: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  withdrawButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 13,
  },
  emptyText: {
    color: "#64748b",
    fontWeight: "700",
    lineHeight: 20,
  },
  txRow: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eef2ff",
  },
  txTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 14,
    textTransform: "capitalize",
    marginBottom: 3,
  },
  txMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 3,
  },
  txDate: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "600",
  },
  txRight: {
    alignItems: "flex-end",
    justifyContent: "center",
  },
  txAmount: {
    color: "#16a34a",
    fontWeight: "900",
    fontSize: 14,
    marginBottom: 3,
  },
  txStatus: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 18,
    padding: 14,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 5,
  },
  errorText: {
    color: "#7f1d1d",
    lineHeight: 20,
  },
});