// app/company-stack/wallet.tsx

import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import {
  ArrowDownToLine,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  History,
  MoreHorizontal,
  RefreshCw,
  Search,
  Wallet,
} from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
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
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const WALLET_DISPLAY_CURRENCY_KEY = "berries_wallet_display_currency";
const DEFAULT_INTERNATIONAL_BASE = "USD";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string | null;
  role?: string | null;
  member_status?: string | null;
};

type WalletRow = {
  id: string;
  company_id: string;
  currency?: string | null;
  balance?: number | string | null;
  available_balance?: number | string | null;
  pending_balance?: number | string | null;
  total_received?: number | string | null;
  total_withdrawn?: number | string | null;
  stripe_available_amount?: number | string | null;
  stripe_pending_amount?: number | string | null;
  stripe_currency?: string | null;
  last_stripe_sync_at?: string | null;
};

type WalletTransactionRow = {
  id: string;
  company_id: string;
  wallet_id?: string | null;
  payment_id?: string | null;
  order_id?: string | null;
  transaction_type?: string | null;
  amount?: number | string | null;
  currency?: string | null;
  original_amount?: number | string | null;
  original_currency?: string | null;
  exchange_rate?: number | string | null;
  status?: string | null;
  note?: string | null;
  created_at?: string | null;
};

type WalletWithdrawalRow = {
  id: string;
  company_id: string;
  amount?: number | string | null;
  currency?: string | null;
  status?: string | null;
  stripe_transfer_id?: string | null;
  created_at?: string | null;
  paid_at?: string | null;
};

type CurrencyRow = {
  code: string;
  symbol?: string | null;
  name?: string | null;
};

type CurrencyRateRow = {
  id?: string;
  from_currency?: string | null;
  to_currency?: string | null;
  base_currency?: string | null;
  quote_currency?: string | null;
  rate?: number | string | null;
  is_active?: boolean | null;
};

function cleanAmount(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function money(value: any) {
  return cleanAmount(value).toFixed(2);
}

function normalizeCurrency(value?: string | null) {
  const v = String(value || "").trim().toUpperCase();
  if (v === "US") return "USD";
  return v || DEFAULT_INTERNATIONAL_BASE;
}

function formatDate(value?: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString();
}

function getDeviceCountryCode() {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale || "";
    const parts = locale.split("-");
    return parts.length > 1 ? parts[parts.length - 1].toUpperCase() : "";
  } catch {
    return "";
  }
}

function countryToCurrency(countryCode: string) {
  const map: Record<string, string> = {
    TW: "TWD",
    US: "USD",
    SZ: "SZL",
    ZA: "ZAR",
    GB: "GBP",
    EU: "EUR",
    CN: "CNY",
    JP: "JPY",
    KR: "KRW",
    PH: "PHP",
    TH: "THB",
    SG: "SGD",
    HK: "HKD",
    AU: "AUD",
    CA: "CAD",
    NZ: "NZD",
    AE: "AED",
    IN: "INR",
  };

  return map[countryCode] || DEFAULT_INTERNATIONAL_BASE;
}

function getSymbol(code: string, currencies: CurrencyRow[]) {
  const safeCode = normalizeCurrency(code);
  const found = currencies.find((c) => normalizeCurrency(c.code) === safeCode);
  return found?.symbol || safeCode;
}

function getRateFrom(row: CurrencyRateRow) {
  return normalizeCurrency(row.from_currency || row.base_currency || "");
}

function getRateTo(row: CurrencyRateRow) {
  return normalizeCurrency(row.to_currency || row.quote_currency || "");
}

function findDirectOrReverseRate(
  rates: CurrencyRateRow[],
  fromCurrency: string,
  toCurrency: string
) {
  const from = normalizeCurrency(fromCurrency);
  const to = normalizeCurrency(toCurrency);

  if (from === to) return 1;

  const direct = rates.find(
    (r) =>
      getRateFrom(r) === from &&
      getRateTo(r) === to &&
      cleanAmount(r.rate) > 0
  );

  if (direct) return cleanAmount(direct.rate);

  const reverse = rates.find(
    (r) =>
      getRateFrom(r) === to &&
      getRateTo(r) === from &&
      cleanAmount(r.rate) > 0
  );

  if (reverse) {
    const reverseRate = cleanAmount(reverse.rate);
    return reverseRate > 0 ? 1 / reverseRate : 0;
  }

  return 0;
}

function findRate(
  rates: CurrencyRateRow[],
  fromCurrency?: string | null,
  toCurrency?: string | null
) {
  const from = normalizeCurrency(fromCurrency);
  const to = normalizeCurrency(toCurrency);

  if (from === to) return 1;

  const directOrReverse = findDirectOrReverseRate(rates, from, to);
  if (directOrReverse > 0) return directOrReverse;

  const fromToUsd = findDirectOrReverseRate(
    rates,
    from,
    DEFAULT_INTERNATIONAL_BASE
  );

  const usdToTarget = findDirectOrReverseRate(
    rates,
    DEFAULT_INTERNATIONAL_BASE,
    to
  );

  if (fromToUsd > 0 && usdToTarget > 0) {
    return fromToUsd * usdToTarget;
  }

  return 0;
}

function convertAmount({
  amount,
  fromCurrency,
  toCurrency,
  rates,
}: {
  amount?: number | string | null;
  fromCurrency?: string | null;
  toCurrency?: string | null;
  rates: CurrencyRateRow[];
}) {
  const value = cleanAmount(amount);
  const from = normalizeCurrency(fromCurrency);
  const to = normalizeCurrency(toCurrency);

  if (from === to) return value;

  const rate = findRate(rates, from, to);

  if (!rate || rate <= 0) return value;

  return value * rate;
}

function cleanTitle(value?: string | null) {
  return String(value || "Transaction").replace(/_/g, " ");
}

export default function CompanyWalletScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [errorText, setErrorText] = useState("");
  const [hideBalance, setHideBalance] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);

  const [wallet, setWallet] = useState<WalletRow | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionRow[]>([]);
  const [withdrawals, setWithdrawals] = useState<WalletWithdrawalRow[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyRow[]>([]);
  const [rates, setRates] = useState<CurrencyRateRow[]>([]);

  const [selectedCurrency, setSelectedCurrency] = useState("");
  const [walletTab, setWalletTab] = useState<
    "recent" | "withdrawals" | "approvals" | "payouts"
  >("recent");

  const walletStoredCurrency = normalizeCurrency(
    wallet?.currency || wallet?.stripe_currency || DEFAULT_INTERNATIONAL_BASE
  );

  const displayCurrency = normalizeCurrency(
    selectedCurrency || walletStoredCurrency || DEFAULT_INTERNATIONAL_BASE
  );

  const currencyLabel = getSymbol(displayCurrency, currencies);

  const convert = (amount: any, realCurrency?: string | null) => {
    return convertAmount({
      amount,
      fromCurrency: realCurrency || walletStoredCurrency,
      toCurrency: displayCurrency,
      rates,
    });
  };

  const availableBalance = useMemo(() => {
    return convert(
      wallet?.available_balance ?? wallet?.balance ?? 0,
      walletStoredCurrency
    );
  }, [wallet, walletStoredCurrency, displayCurrency, rates]);

  const pendingBalance = useMemo(() => {
    return convert(wallet?.pending_balance || 0, walletStoredCurrency);
  }, [wallet, walletStoredCurrency, displayCurrency, rates]);

  const totalReceived = useMemo(() => {
    return convert(wallet?.total_received || 0, walletStoredCurrency);
  }, [wallet, walletStoredCurrency, displayCurrency, rates]);

  const totalWithdrawn = useMemo(() => {
    return convert(wallet?.total_withdrawn || 0, walletStoredCurrency);
  }, [wallet, walletStoredCurrency, displayCurrency, rates]);

  async function chooseInitialDisplayCurrency(list: CurrencyRow[]) {
    const saved = await AsyncStorage.getItem(WALLET_DISPLAY_CURRENCY_KEY);

    if (saved) {
      setSelectedCurrency(normalizeCurrency(saved));
      return;
    }

    const countryCode = getDeviceCountryCode();
    const guessedCurrency = countryToCurrency(countryCode);

    const exists = list.some(
      (c) => normalizeCurrency(c.code) === normalizeCurrency(guessedCurrency)
    );

    setSelectedCurrency(exists ? guessedCurrency : DEFAULT_INTERNATIONAL_BASE);
  }

  async function loadCurrencies() {
    const { data, error } = await supabase
      .from("app_currencies")
      .select("code, symbol, name")
      .eq("is_active", true)
      .order("code", { ascending: true });

    if (error) {
      console.log("Currencies error:", error.message);
      return;
    }

    const list = ((data as CurrencyRow[]) || []).filter((c) => !!c.code);
    setCurrencies(list);
    await chooseInitialDisplayCurrency(list);
  }

  async function loadRates() {
    const { data, error } = await supabase
      .from("currency_rates")
      .select("id, from_currency, to_currency, base_currency, quote_currency, rate, is_active")
      .eq("is_active", true)
      .limit(5000);

    if (error) {
      console.log("Currency rates error:", error.message);
      setRates([]);
      return;
    }

    setRates(
      ((data as CurrencyRateRow[]) || []).filter((r) => cleanAmount(r.rate) > 0)
    );
  }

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
        .select("*")
        .eq("user_id", uid)
        .eq("member_status", "active");

      if (savedCompanyId) {
        memberQuery = memberQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRows, error: memberError } =
        await memberQuery.limit(1);

      if (memberError) throw memberError;

      const member =
        ((memberRows || [])[0] as CompanyMemberRow | undefined) || null;

      if (!member) throw new Error("No active company membership found.");

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, member.company_id);

      const { data: walletRow, error: walletError } = await supabase
        .from("company_wallets")
        .select("*")
        .eq("company_id", member.company_id)
        .maybeSingle();

      if (walletError) throw walletError;

      setWallet((walletRow as WalletRow) || null);

      const { data: txRows, error: txError } = await supabase
        .from("company_wallet_transactions")
        .select("*")
        .eq("company_id", member.company_id)
        .order("created_at", { ascending: false })
        .limit(150);

      if (txError) throw txError;

      setTransactions((txRows as WalletTransactionRow[]) || []);

      const { data: withdrawalRows, error: withdrawalsError } = await supabase
        .from("company_wallet_withdrawals")
        .select("*")
        .eq("company_id", member.company_id)
        .order("created_at", { ascending: false })
        .limit(150);

      if (withdrawalsError) throw withdrawalsError;

      setWithdrawals((withdrawalRows as WalletWithdrawalRow[]) || []);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load wallet.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  async function refreshWallet() {
    setRefreshing(true);
    await loadRates();
    await loadData();
  }

  useEffect(() => {
    loadCurrencies();
    loadRates();
    loadData();
  }, []);

  const shownBalance = hideBalance
    ? "••••••"
    : `${currencyLabel} ${money(availableBalance)}`;

  const shownPending = hideBalance
    ? "••••"
    : `${currencyLabel} ${money(pendingBalance)}`;

  const shownReceived = hideBalance
    ? "••••"
    : `${currencyLabel} ${money(totalReceived)}`;

  const shownWithdrawn = hideBalance
    ? "••••"
    : `${currencyLabel} ${money(totalWithdrawn)}`;

  const sectionTitle =
    walletTab === "recent"
      ? "Recent"
      : walletTab === "withdrawals"
      ? "Withdrawals"
      : walletTab === "approvals"
      ? "Approvals"
      : "Payouts";

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#0f172a" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topSticky}>
        <View style={styles.topRow}>
          <Pressable
            style={styles.iconButton}
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company/company");
            }}
          >
            <ChevronLeft size={20} color="#0f172a" />
          </Pressable>

          <Text style={styles.title}>Wallet</Text>

          <View style={styles.rightIcons}>
            <Pressable
              style={styles.iconButton}
              onPress={() => router.push("/company-stack/wallet-history")}
            >
              <Search size={18} color="#0f172a" />
            </Pressable>

            <Pressable style={styles.iconButton} onPress={refreshWallet}>
              <RefreshCw size={18} color="#0f172a" />
            </Pressable>

            <Pressable
              style={styles.iconButton}
              onPress={() => setCurrencyOpen((prev) => !prev)}
            >
              <MoreHorizontal size={20} color="#0f172a" />
            </Pressable>
          </View>
        </View>

        {currencyOpen ? (
          <View style={styles.currencyDrop}>
            <Text style={styles.currencyDropTitle}>Show as</Text>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 190 }}>
              {currencies.map((c) => {
                const code = normalizeCurrency(c.code);
                const active = code === displayCurrency;

                return (
                  <Pressable
                    key={code}
                    style={styles.currencyOption}
                    onPress={async () => {
                      setSelectedCurrency(code);
                      await AsyncStorage.setItem(WALLET_DISPLAY_CURRENCY_KEY, code);
                      setCurrencyOpen(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.currencyOptionText,
                        active && styles.currencyOptionTextActive,
                      ]}
                    >
                      {c.symbol ? `${c.symbol} ` : ""}
                      {code}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <View style={styles.balanceRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.balanceLabel}>Available</Text>
            <Text style={styles.balanceAmount}>{shownBalance}</Text>
            <Text style={styles.balanceSubText}>
              Stored as {walletStoredCurrency}
            </Text>
          </View>

          <Pressable
            style={styles.eyeButton}
            onPress={() => setHideBalance((prev) => !prev)}
          >
            {hideBalance ? (
              <EyeOff size={18} color="#2563eb" />
            ) : (
              <Eye size={18} color="#2563eb" />
            )}
          </Pressable>
        </View>

        <View style={styles.smallStats}>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Pending</Text>
            <Text style={styles.statValue}>{shownPending}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Received</Text>
            <Text style={styles.statValue}>{shownReceived}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Withdrawn</Text>
            <Text style={styles.statValue}>{shownWithdrawn}</Text>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            style={[
              styles.actionButton,
              walletTab === "withdrawals" && styles.actionButtonActive,
            ]}
            onPress={() => setWalletTab("withdrawals")}
          >
            <ArrowDownToLine size={16} color="#0f172a" />
            <Text style={styles.actionText}>Withdrawals</Text>
          </Pressable>

          <Pressable
            style={[
              styles.actionButton,
              walletTab === "approvals" && styles.actionButtonActive,
            ]}
            onPress={() => setWalletTab("approvals")}
          >
            <CheckCircle2 size={16} color="#0f172a" />
            <Text style={styles.actionText}>Approvals</Text>
          </Pressable>

          <Pressable
            style={[
              styles.actionButton,
              walletTab === "payouts" && styles.actionButtonActive,
            ]}
            onPress={() => setWalletTab("payouts")}
          >
            <Wallet size={16} color="#0f172a" />
            <Text style={styles.actionText}>Payouts</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refreshWallet} />
        }
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>Display only</Text>
          <Text style={styles.noticeText}>
            This wallet screen only reads balances and history. Payments update the wallet.
          </Text>
        </View>

        <View style={styles.recentHeader}>
          <History size={18} color="#0f172a" />
          <Text style={styles.sectionTitle}>{sectionTitle}</Text>
        </View>

        {walletTab === "recent" &&
          transactions.map((tx) => {
            const txCurrency = normalizeCurrency(
              tx.currency || tx.original_currency || walletStoredCurrency
            );

            const shownTxAmount = convert(tx.amount || 0, txCurrency);
            const isNegative = cleanAmount(tx.amount) < 0;

            return (
              <View key={tx.id} style={styles.activityRow}>
                <View style={styles.activityLeft}>
                  <Text style={styles.activityTitle}>
                    {cleanTitle(tx.transaction_type)}
                  </Text>

                  <Text style={styles.activityMeta}>
                    {tx.note || "Wallet activity"}
                  </Text>

                  {txCurrency !== displayCurrency ? (
                    <Text style={styles.rateText}>
                      Original {txCurrency} {money(tx.amount)}
                    </Text>
                  ) : null}

                  <Text style={styles.activityDate}>{formatDate(tx.created_at)}</Text>
                </View>

                <View style={styles.activityRight}>
                  <Text style={isNegative ? styles.outAmount : styles.inAmount}>
                    {isNegative ? "-" : "+"}
                    {currencyLabel} {money(Math.abs(shownTxAmount))}
                  </Text>

                  <Text style={styles.statusText}>
                    {String(tx.status || "completed")}
                  </Text>
                </View>
              </View>
            );
          })}

        {walletTab === "recent" && transactions.length === 0 ? (
          <Text style={styles.emptyText}>No wallet activity yet.</Text>
        ) : null}

        {walletTab === "withdrawals" &&
          withdrawals.map((w) => {
            const wCurrency = normalizeCurrency(w.currency || walletStoredCurrency);
            const shownWithdrawal = convert(w.amount || 0, wCurrency);

            return (
              <View key={`withdrawal-${w.id}`} style={styles.activityRow}>
                <View style={styles.activityLeft}>
                  <Text style={styles.activityTitle}>Withdrawal Request</Text>

                  {wCurrency !== displayCurrency ? (
                    <Text style={styles.rateText}>
                      Original {wCurrency} {money(w.amount)}
                    </Text>
                  ) : null}

                  <Text style={styles.activityDate}>{formatDate(w.created_at)}</Text>
                </View>

                <View style={styles.activityRight}>
                  <Text style={styles.outAmount}>
                    -{currencyLabel} {money(shownWithdrawal)}
                  </Text>
                  <Text style={styles.statusText}>{String(w.status || "pending")}</Text>
                </View>
              </View>
            );
          })}

        {walletTab === "approvals" &&
          withdrawals
            .filter((w) => {
              const s = String(w.status || "").toLowerCase();
              return s === "pending" || s === "approved";
            })
            .map((w) => {
              const wCurrency = normalizeCurrency(w.currency || walletStoredCurrency);
              const shownWithdrawal = convert(w.amount || 0, wCurrency);

              return (
                <View key={`approval-${w.id}`} style={styles.activityRow}>
                  <View style={styles.activityLeft}>
                    <Text style={styles.activityTitle}>Withdrawal Approval</Text>
                    <Text style={styles.activityMeta}>Waiting for approval or payout</Text>

                    {wCurrency !== displayCurrency ? (
                      <Text style={styles.rateText}>
                        Original {wCurrency} {money(w.amount)}
                      </Text>
                    ) : null}

                    <Text style={styles.activityDate}>{formatDate(w.created_at)}</Text>
                  </View>

                  <View style={styles.activityRight}>
                    <Text style={styles.outAmount}>
                      -{currencyLabel} {money(shownWithdrawal)}
                    </Text>
                    <Text style={styles.statusText}>{String(w.status || "pending")}</Text>
                  </View>
                </View>
              );
            })}

        {walletTab === "payouts" &&
          withdrawals
            .filter((w) => {
              const s = String(w.status || "").toLowerCase();
              return ["paid", "completed", "processing", "in_transit"].includes(s);
            })
            .map((w) => {
              const wCurrency = normalizeCurrency(w.currency || walletStoredCurrency);
              const shownWithdrawal = convert(w.amount || 0, wCurrency);

              return (
                <View key={`payout-${w.id}`} style={styles.activityRow}>
                  <View style={styles.activityLeft}>
                    <Text style={styles.activityTitle}>Payout</Text>
                    <Text style={styles.activityMeta}>
                      {w.stripe_transfer_id
                        ? `Stripe transfer: ${w.stripe_transfer_id}`
                        : "Payout activity"}
                    </Text>

                    {wCurrency !== displayCurrency ? (
                      <Text style={styles.rateText}>
                        Original {wCurrency} {money(w.amount)}
                      </Text>
                    ) : null}

                    <Text style={styles.activityDate}>
                      {formatDate(w.paid_at || w.created_at)}
                    </Text>
                  </View>

                  <View style={styles.activityRight}>
                    <Text style={styles.outAmount}>
                      -{currencyLabel} {money(shownWithdrawal)}
                    </Text>
                    <Text style={styles.statusText}>{String(w.status || "paid")}</Text>
                  </View>
                </View>
              );
            })}

        {!!errorText && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#eef7ff" },
  centerBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  topSticky: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.20)",
    backgroundColor: "rgba(238,247,255,0.97)",
    zIndex: 20,
  },
  topRow: { flexDirection: "row", alignItems: "center" },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.70)",
  },
  title: {
    flex: 1,
    marginLeft: 10,
    color: "#0f172a",
    fontSize: 18,
    fontWeight: "800",
  },
  rightIcons: { flexDirection: "row", gap: 8 },
  currencyDrop: {
    position: "absolute",
    top: 48,
    right: 16,
    width: 126,
    borderRadius: 18,
    padding: 10,
    backgroundColor: "rgba(255,255,255,0.98)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    zIndex: 99,
  },
  currencyDropTitle: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 6,
  },
  currencyOption: {
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(100,116,139,0.08)",
  },
  currencyOptionText: { color: "#64748b", fontSize: 13, fontWeight: "800" },
  currencyOptionTextActive: { color: "#0f172a" },
  balanceRow: { marginTop: 10, flexDirection: "row", alignItems: "center" },
  balanceLabel: { color: "#64748b", fontSize: 11, marginBottom: 2 },
  balanceAmount: { color: "#0f172a", fontSize: 28, fontWeight: "800" },
  balanceSubText: {
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "700",
    marginTop: 2,
  },
  eyeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(219,234,254,0.72)",
  },
  smallStats: { flexDirection: "row", alignItems: "center", marginTop: 12 },
  statItem: { flex: 1 },
  statLabel: { color: "#64748b", fontSize: 10 },
  statValue: {
    color: "#0f172a",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  divider: {
    width: 1,
    height: 24,
    backgroundColor: "rgba(100,116,139,0.15)",
    marginHorizontal: 10,
  },
  actions: { flexDirection: "row", gap: 8, marginTop: 14 },
  actionButton: {
    flex: 1,
    height: 38,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.70)",
  },
  actionButtonActive: {
    backgroundColor: "rgba(191,219,254,0.95)",
    borderWidth: 1,
    borderColor: "rgba(37,99,235,0.35)",
  },
  actionText: { color: "#0f172a", fontSize: 12, fontWeight: "700" },
  scrollContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40 },
  noticeCard: {
    padding: 13,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    marginBottom: 16,
  },
  noticeTitle: { color: "#0f172a", fontSize: 13, fontWeight: "900" },
  noticeText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
    marginTop: 3,
  },
  recentHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  sectionTitle: { color: "#0f172a", fontSize: 16, fontWeight: "800" },
  activityRow: {
    flexDirection: "row",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(100,116,139,0.10)",
  },
  activityLeft: { flex: 1, paddingRight: 10 },
  activityRight: { alignItems: "flex-end", justifyContent: "center" },
  activityTitle: {
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  activityMeta: { color: "#64748b", fontSize: 12, marginTop: 2 },
  rateText: { color: "#2563eb", fontSize: 11, marginTop: 2 },
  activityDate: { color: "#94a3b8", fontSize: 10, marginTop: 4 },
  inAmount: { color: "#16a34a", fontSize: 13, fontWeight: "700" },
  outAmount: { color: "#dc2626", fontSize: 13, fontWeight: "700" },
  statusText: {
    color: "#64748b",
    fontSize: 10,
    marginTop: 3,
    textTransform: "capitalize",
  },
  emptyText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 14,
  },
  errorBox: {
    marginTop: 18,
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#fef2f2",
  },
  errorText: { color: "#b91c1c", fontSize: 13 },
});