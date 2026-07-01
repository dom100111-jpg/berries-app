// app/company-stack/berries-admin/country-administrations.tsx
// BERRIES ADMIN - COUNTRY ADMINISTRATIONS
// Owner-only screen for managing countries, currencies, cities and country administration.
// Uses berries_countries as the country/currency detector foundation.

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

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

type CountryRow = {
  id: string;
  country_name?: string | null;
  country_code?: string | null;
  currency_code?: string | null;
  currency_symbol?: string | null;
  created_at?: string | null;
};

type AdminApplicationRow = {
  id: string;
  provider_id?: string | null;
  city?: string | null;
  country_code?: string | null;
  status?: string | null;
  created_at?: string | null;
};

type AdminRankRow = {
  id: string;
  admin_user_id?: string | null;
  city?: string | null;
  country_code?: string | null;
  total_cars?: number | null;
  star_level?: number | null;
  eligible_for_lifetime_commission?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type LifetimeCommissionRow = {
  id: string;
  admin_id?: string | null;
  admin_user_id?: string | null;
  country?: string | null;
  country_code?: string | null;
  city?: string | null;
  status?: string | null;
  active?: boolean | null;
  commission_percent?: number | null;
  created_at?: string | null;
};

type ServiceTransactionRow = {
  id: string;
  service_type?: string | null;
  amount?: number | null;
  transaction_type?: string | null;
  reference_id?: string | null;
  created_at?: string | null;
};

function n(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function upper(value?: string | null) {
  return String(value || "").trim().toUpperCase();
}

function status(value?: string | null) {
  return String(value || "unknown").toLowerCase();
}

function money(value: any, currencyCode?: string | null, symbol?: string | null) {
  const amount = Math.round(n(value)).toLocaleString();
  if (symbol) return `${symbol} ${amount}`;
  return `${currencyCode || "USD"} ${amount}`;
}

function dateText(value?: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleDateString();
}

function stars(level?: number | null) {
  const safe = Math.max(0, Math.min(5, Number(level || 0)));
  return "★".repeat(safe) + "☆".repeat(5 - safe);
}

function cleanCountryName(value?: string | null) {
  return String(value || "Unknown Country")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function CountryAdministrationsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [applications, setApplications] = useState<AdminApplicationRow[]>([]);
  const [adminRanks, setAdminRanks] = useState<AdminRankRow[]>([]);
  const [commissions, setCommissions] = useState<LifetimeCommissionRow[]>([]);
  const [transactions, setTransactions] = useState<ServiceTransactionRow[]>([]);

  const [countryName, setCountryName] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [currencyCode, setCurrencyCode] = useState("");
  const [currencySymbol, setCurrencySymbol] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [countryResult, applicationResult, rankResult, commissionResult, transactionResult] =
        await Promise.all([
          supabase
            .from("berries_countries")
            .select("*")
            .order("country_name", { ascending: true }),

          supabase
            .from("berries_admin_applications")
            .select("id,provider_id,city,country_code,status,created_at")
            .order("created_at", { ascending: false })
            .limit(500),

          supabase
            .from("berries_admin_ranks")
            .select("*")
            .order("updated_at", { ascending: false })
            .limit(500),

          supabase
            .from("berries_lifetime_commissions")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(500),

          supabase
            .from("berries_service_wallet_transactions")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(700),
        ]);

      if (countryResult.error) throw countryResult.error;
      if (applicationResult.error) throw applicationResult.error;
      if (rankResult.error) throw rankResult.error;
      if (commissionResult.error) throw commissionResult.error;
      if (transactionResult.error) throw transactionResult.error;

      setCountries((countryResult.data || []) as CountryRow[]);
      setApplications((applicationResult.data || []) as AdminApplicationRow[]);
      setAdminRanks((rankResult.data || []) as AdminRankRow[]);
      setCommissions((commissionResult.data || []) as LifetimeCommissionRow[]);
      setTransactions((transactionResult.data || []) as ServiceTransactionRow[]);
    } catch (error: any) {
      Alert.alert("Country Administrations", error?.message || "Could not load country administrations.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const countriesChannel = supabase
      .channel("berries-countries-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "berries_countries" }, () =>
        loadData()
      )
      .subscribe();

    const ranksChannel = supabase
      .channel("berries-country-admin-ranks-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "berries_admin_ranks" }, () =>
        loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(countriesChannel);
      supabase.removeChannel(ranksChannel);
    };
  }, [loadData]);

  const countryStats = useMemo(() => {
    return countries.map((country) => {
      const code = upper(country.country_code);

      const pendingApplications = applications.filter(
        (item) => upper(item.country_code) === code && status(item.status) === "pending"
      ).length;

      const approvedApplications = applications.filter(
        (item) => upper(item.country_code) === code && status(item.status) === "approved"
      ).length;

      const admins = adminRanks.filter((item) => upper(item.country_code) === code);
      const cities = Array.from(new Set(admins.map((item) => item.city).filter(Boolean))).length;

      const activeLifetime = commissions.filter((item) => {
        const itemCode = upper(item.country_code || item.country);
        return itemCode === code && (status(item.status) === "approved" || item.active === true);
      }).length;

      const totalCars = admins.reduce((sum, item) => sum + n(item.total_cars), 0);

      const revenue = transactions.reduce((sum, item) => {
        // Current service transactions do not always carry country_code yet.
        // Keep global amount at 0 here until transaction table includes country_code.
        return sum;
      }, 0);

      return {
        country,
        code,
        pendingApplications,
        approvedApplications,
        admins: admins.length,
        cities,
        activeLifetime,
        totalCars,
        revenue,
      };
    });
  }, [adminRanks, applications, commissions, countries, transactions]);

  const totals = useMemo(() => {
    return {
      countries: countries.length,
      admins: adminRanks.length,
      pendingApplications: applications.filter((item) => status(item.status) === "pending").length,
      activeLifetime: commissions.filter((item) => status(item.status) === "approved" || item.active === true).length,
    };
  }, [adminRanks.length, applications, commissions, countries.length]);

  const saveCountry = useCallback(async () => {
    try {
      const safeName = countryName.trim();
      const safeCountryCode = upper(countryCode);
      const safeCurrencyCode = upper(currencyCode);
      const safeSymbol = currencySymbol.trim();

      if (!safeName || !safeCountryCode || !safeCurrencyCode || !safeSymbol) {
        Alert.alert("Missing details", "Add country name, country code, currency code and currency symbol.");
        return;
      }

      setSaving(true);

      const { error } = await supabase.from("berries_countries").upsert(
        {
          country_name: safeName,
          country_code: safeCountryCode,
          currency_code: safeCurrencyCode,
          currency_symbol: safeSymbol,
        },
        { onConflict: "country_code" }
      );

      if (error) throw error;

      setCountryName("");
      setCountryCode("");
      setCurrencyCode("");
      setCurrencySymbol("");

      Alert.alert("Country saved", "Country currency settings were saved.");
      loadData();
    } catch (error: any) {
      Alert.alert("Save country", error?.message || "Could not save country.");
    } finally {
      setSaving(false);
    }
  }, [countryCode, countryName, currencyCode, currencySymbol, loadData]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading country administrations...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Country Administrations</Text>
          <Text style={styles.subtitle}>Countries, currencies, cities and admins</Text>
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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Icon name="earth" size={26} color="#ffffff" />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Country Currency Detector</Text>
            <Text style={styles.heroText}>
              Berries reads country code first, then applies the country currency code and symbol. No wallet should hardcode one country currency.
            </Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <StatCard icon="flag-outline" label="Countries" value={`${totals.countries}`} color={BLUE} />
          <StatCard icon="account-tie" label="Country Admins" value={`${totals.admins}`} color={GREEN} />
        </View>

        <View style={styles.statsRow}>
          <StatCard icon="account-star" label="Pending Applications" value={`${totals.pendingApplications}`} color={AMBER} />
          <StatCard icon="medal-outline" label="Lifetime Admins" value={`${totals.activeLifetime}`} color={DARK} />
        </View>

        <View style={styles.formCard}>
          <View style={styles.formTitleRow}>
            <Icon name="plus-circle-outline" size={18} color={BLUE} />
            <Text style={styles.formTitle}>Add / Update Country</Text>
          </View>

          <TextInput
            value={countryName}
            onChangeText={setCountryName}
            placeholder="Country name, e.g. Taiwan"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <View style={styles.inputRow}>
            <TextInput
              value={countryCode}
              onChangeText={setCountryCode}
              placeholder="TW"
              autoCapitalize="characters"
              placeholderTextColor="#94a3b8"
              style={[styles.input, styles.inputHalf]}
            />

            <TextInput
              value={currencyCode}
              onChangeText={setCurrencyCode}
              placeholder="TWD"
              autoCapitalize="characters"
              placeholderTextColor="#94a3b8"
              style={[styles.input, styles.inputHalf]}
            />
          </View>

          <TextInput
            value={currencySymbol}
            onChangeText={setCurrencySymbol}
            placeholder="Currency symbol, e.g. NT$"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Pressable
            style={[styles.saveBtn, saving && { opacity: 0.5 }]}
            onPress={saveCountry}
            disabled={saving}
          >
            <Icon name="content-save" size={16} color="#ffffff" />
            <Text style={styles.saveText}>{saving ? "Saving..." : "Save Country"}</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionTitle}>Country List</Text>

        {countryStats.length === 0 ? (
          <View style={styles.emptyBox}>
            <Icon name="flag-outline" size={28} color={MUTED} />
            <Text style={styles.emptyText}>No countries added yet.</Text>
          </View>
        ) : (
          <View style={styles.countryList}>
            {countryStats.map((item) => (
              <View key={item.country.id} style={styles.countryCard}>
                <View style={styles.countryTop}>
                  <View style={styles.flagIcon}>
                    <Icon name="flag" size={18} color="#ffffff" />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.countryName}>
                      {cleanCountryName(item.country.country_name)}
                    </Text>
                    <Text style={styles.countrySub}>
                      {item.country.country_code} • {item.country.currency_code} • {item.country.currency_symbol}
                    </Text>
                  </View>

                  <View style={styles.currencyPill}>
                    <Text style={styles.currencyText}>{item.country.currency_symbol || item.country.currency_code}</Text>
                  </View>
                </View>

                <View style={styles.detailGrid}>
                  <Detail icon="account-tie" label="Admins" value={`${item.admins}`} />
                  <Detail icon="city" label="Cities" value={`${item.cities}`} />
                  <Detail icon="car-multiple" label="Cars" value={`${item.totalCars.toLocaleString()}`} />
                  <Detail icon="medal-outline" label="Lifetime" value={`${item.activeLifetime}`} />
                </View>

                <View style={styles.alertRow}>
                  <View style={[styles.statusDot, { backgroundColor: item.pendingApplications > 0 ? AMBER : GREEN }]} />
                  <Text style={styles.alertText}>
                    {item.pendingApplications > 0
                      ? `${item.pendingApplications} pending city admin application(s)`
                      : "No pending applications"}
                  </Text>
                </View>

                <View style={styles.actions}>
                  <Pressable
                    style={styles.actionBtn}
                    onPress={() => router.push("/company-stack/berries-admin/city-admin-applications" as any)}
                  >
                    <Icon name="account-star" size={15} color="#ffffff" />
                    <Text style={styles.actionText}>Applications</Text>
                  </Pressable>

                  <Pressable
                    style={[styles.actionBtn, { backgroundColor: DARK }]}
                    onPress={() => router.push("/company-stack/berries-admin/lifetime-commission-requests" as any)}
                  >
                    <Icon name="medal" size={15} color="#ffffff" />
                    <Text style={styles.actionText}>Commissions</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={styles.noteBox}>
          <Icon name="information-outline" size={18} color={BLUE} />
          <Text style={styles.noteText}>
            Future revenue tables should include country_code so Berries can show revenue per country and per currency accurately.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: string;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: color }]}>
        <Icon name={icon} size={17} color="#ffffff" />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Detail({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <View style={styles.detailItem}>
      <Icon name={icon} size={14} color={BLUE} />
      <View style={{ flex: 1 }}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: {
    flex: 1,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: { marginTop: 8, color: MUTED, fontSize: 11, fontWeight: "800" },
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
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  content: { padding: 12, paddingBottom: 36 },
  hero: {
    backgroundColor: DARK,
    borderRadius: 24,
    padding: 15,
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
  },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: { color: "#ffffff", fontSize: 17, fontWeight: "900" },
  heroText: {
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 15,
    marginTop: 4,
  },
  statsRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  statCard: {
    flex: 1,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
    padding: 11,
    alignItems: "center",
  },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 7,
  },
  statValue: { color: DARK, fontSize: 17, fontWeight: "900" },
  statLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginTop: 2 },
  formCard: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 22,
    padding: 12,
    marginTop: 12,
  },
  formTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  formTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  input: {
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 10,
    color: DARK,
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 8,
  },
  inputRow: { flexDirection: "row", gap: 8 },
  inputHalf: { flex: 1 },
  saveBtn: {
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
    marginTop: 2,
  },
  saveText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  sectionTitle: {
    color: DARK,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 16,
    marginBottom: 8,
  },
  emptyBox: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 20,
    paddingVertical: 36,
    alignItems: "center",
  },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8 },
  countryList: { gap: 10 },
  countryCard: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 22,
    padding: 12,
  },
  countryTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  flagIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  countryName: { color: DARK, fontSize: 13, fontWeight: "900" },
  countrySub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  currencyPill: {
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  currencyText: { color: GREEN, fontSize: 10, fontWeight: "900" },
  detailGrid: { marginTop: 11, gap: 7 },
  detailItem: { flexDirection: "row", alignItems: "center", gap: 7 },
  detailLabel: { color: MUTED, fontSize: 8, fontWeight: "900" },
  detailValue: { color: DARK, fontSize: 10, fontWeight: "900", marginTop: 1 },
  alertRow: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  alertText: { color: MUTED, fontSize: 10, fontWeight: "800" },
  actions: { flexDirection: "row", gap: 8, marginTop: 10 },
  actionBtn: {
    flex: 1,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  actionText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  noteBox: {
    marginTop: 12,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    borderRadius: 18,
    padding: 11,
    flexDirection: "row",
    gap: 8,
  },
  noteText: { flex: 1, color: "#1e3a8a", fontSize: 10, fontWeight: "800", lineHeight: 15 },
});
