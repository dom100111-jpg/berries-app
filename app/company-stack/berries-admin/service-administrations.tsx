// app/company-stack/berries-admin/service-administrations.tsx
// BERRIES ADMIN - SERVICE ADMINISTRATIONS
// Owner-only screen to monitor Berries service administration areas.
// This is global Berries administration, not Ride-only administration.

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

type ServiceTransactionRow = {
  id: string;
  service_type?: string | null;
  amount?: number | null;
  transaction_type?: string | null;
  reference_id?: string | null;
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

type LifetimeCommissionRow = {
  id: string;
  admin_id?: string | null;
  admin_user_id?: string | null;
  city?: string | null;
  country?: string | null;
  country_code?: string | null;
  status?: string | null;
  active?: boolean | null;
  commission_percent?: number | null;
  created_at?: string | null;
};

type CountryRow = {
  id: string;
  country_name?: string | null;
  country_code?: string | null;
  currency_code?: string | null;
  currency_symbol?: string | null;
};

type ServiceCard = {
  key: string;
  title: string;
  subtitle: string;
  icon: string;
  path: string;
};

const SERVICES: ServiceCard[] = [
  {
    key: "ride",
    title: "Ride Administration",
    subtitle: "Drivers, trips, live monitor, payouts and ride support",
    icon: "car",
    path: "/company-stack/berries-services/ride/admin",
  },
  {
    key: "delivery",
    title: "Delivery Administration",
    subtitle: "Delivery providers, jobs and delivery finance",
    icon: "truck-delivery-outline",
    path: "/company-stack/berries-services/delivery/admin",
  },
  {
    key: "towing",
    title: "Towing Administration",
    subtitle: "Towing providers, roadside jobs and service reports",
    icon: "tow-truck",
    path: "/company-stack/berries-services/towing/admin",
  },
  {
    key: "ambulance",
    title: "Ambulance Administration",
    subtitle: "Emergency providers, cases and safety reports",
    icon: "ambulance",
    path: "/company-stack/berries-services/ambulance/admin",
  },
  {
    key: "logistics",
    title: "Logistics Administration",
    subtitle: "Logistics requests, fleets and commercial jobs",
    icon: "warehouse",
    path: "/company-stack/berries-services/logistics/admin",
  },
  {
    key: "truck",
    title: "Truck Administration",
    subtitle: "Truck providers, heavy transport and bookings",
    icon: "truck-outline",
    path: "/company-stack/berries-services/truck/admin",
  },
  {
    key: "bus",
    title: "Bus Administration",
    subtitle: "Bus providers, routes and group transport",
    icon: "bus",
    path: "/company-stack/berries-services/bus/admin",
  },
  {
    key: "motorcycle",
    title: "Motorcycle Administration",
    subtitle: "Motorcycle providers and fast service jobs",
    icon: "motorbike",
    path: "/company-stack/berries-services/motorcycle/admin",
  },
  {
    key: "electrician",
    title: "Electrician Administration",
    subtitle: "Electrician providers, requests and home services",
    icon: "lightning-bolt-outline",
    path: "/company-stack/berries-services/electrician/admin",
  },
  {
    key: "plumbing",
    title: "Plumbing Administration",
    subtitle: "Plumbing providers, repair jobs and reports",
    icon: "pipe-wrench",
    path: "/company-stack/berries-services/plumbing/admin",
  },
  {
    key: "cleaning",
    title: "Cleaning Administration",
    subtitle: "Cleaning providers, home and company jobs",
    icon: "broom",
    path: "/company-stack/berries-services/cleaning/admin",
  },
  {
    key: "mechanic",
    title: "Mechanic Administration",
    subtitle: "Mechanic providers, vehicle repair and support",
    icon: "wrench-outline",
    path: "/company-stack/berries-services/mechanic/admin",
  },
  {
    key: "gardening",
    title: "Gardening Administration",
    subtitle: "Gardening providers and outdoor services",
    icon: "flower-outline",
    path: "/company-stack/berries-services/gardening/admin",
  },
  {
    key: "education",
    title: "Education Administration",
    subtitle: "Tutors, private teachers and education services",
    icon: "school-outline",
    path: "/company-stack/berries-services/education/admin",
  },
  {
    key: "babysitting",
    title: "Babysitting Administration",
    subtitle: "Babysitters, nursing support and family services",
    icon: "baby-face-outline",
    path: "/company-stack/berries-services/babysitting/admin",
  },
];

function n(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function status(value?: string | null) {
  return String(value || "unknown").toLowerCase();
}

function cleanTitle(value?: string | null) {
  return String(value || "unknown")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function money(value: any, currencyCode = "USD", symbol = "$") {
  return `${symbol || currencyCode} ${Math.round(n(value)).toLocaleString()}`;
}

function serviceRevenue(transactions: ServiceTransactionRow[], serviceType: string) {
  return transactions
    .filter((item) => String(item.service_type || "").toLowerCase() === serviceType)
    .reduce((sum, item) => sum + n(item.amount), 0);
}

export default function BerriesServiceAdministrationsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [transactions, setTransactions] = useState<ServiceTransactionRow[]>([]);
  const [applications, setApplications] = useState<AdminApplicationRow[]>([]);
  const [commissions, setCommissions] = useState<LifetimeCommissionRow[]>([]);
  const [countries, setCountries] = useState<CountryRow[]>([]);

  const loadData = useCallback(async () => {
    try {
      const [transactionResult, applicationResult, commissionResult, countryResult] =
        await Promise.all([
          supabase
            .from("berries_service_wallet_transactions")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(700),

          supabase
            .from("berries_admin_applications")
            .select("id,provider_id,city,country_code,status,created_at")
            .order("created_at", { ascending: false })
            .limit(300),

          supabase
            .from("berries_lifetime_commissions")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(300),

          supabase
            .from("berries_countries")
            .select("*")
            .order("country_name", { ascending: true }),
        ]);

      if (transactionResult.error) throw transactionResult.error;
      if (applicationResult.error) throw applicationResult.error;
      if (commissionResult.error) throw commissionResult.error;
      if (countryResult.error) throw countryResult.error;

      setTransactions((transactionResult.data || []) as ServiceTransactionRow[]);
      setApplications((applicationResult.data || []) as AdminApplicationRow[]);
      setCommissions((commissionResult.data || []) as LifetimeCommissionRow[]);
      setCountries((countryResult.data || []) as CountryRow[]);
    } catch (error: any) {
      Alert.alert("Service Administrations", error?.message || "Could not load service administrations.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const transactionChannel = supabase
      .channel("berries-service-admin-transactions")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_service_wallet_transactions" },
        () => loadData()
      )
      .subscribe();

    const applicationChannel = supabase
      .channel("berries-service-admin-applications")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_admin_applications" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(transactionChannel);
      supabase.removeChannel(applicationChannel);
    };
  }, [loadData]);

  const currency = countries[0]?.currency_code || "USD";
  const symbol = countries[0]?.currency_symbol || "$";

  const totals = useMemo(() => {
    const totalRevenue = transactions.reduce((sum, item) => sum + n(item.amount), 0);
    const activeServices = SERVICES.filter((service) => serviceRevenue(transactions, service.key) > 0).length;
    const pendingApplications = applications.filter((item) => status(item.status) === "pending").length;
    const activeLifetimeCommissions = commissions.filter(
      (item) => item.active === true || status(item.status) === "approved"
    ).length;

    return {
      totalRevenue,
      activeServices,
      pendingApplications,
      activeLifetimeCommissions,
    };
  }, [applications, commissions, transactions]);

  const serviceRows = useMemo(
    () =>
      SERVICES.map((service) => ({
        ...service,
        revenue: serviceRevenue(transactions, service.key),
      })),
    [transactions]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading service administrations...</Text>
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
          <Text style={styles.title}>Service Administrations</Text>
          <Text style={styles.subtitle}>All Berries service admin areas</Text>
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
            <Icon name="apps" size={26} color="#ffffff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Berries Service Control</Text>
            <Text style={styles.heroText}>
              Owner view of all service administrations. Each service can have its own admins, providers, revenue and reports.
            </Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <StatCard
            icon="cash-multiple"
            label="Total Revenue"
            value={money(totals.totalRevenue, currency, symbol)}
            color={GREEN}
          />
          <StatCard
            icon="apps"
            label="Active Services"
            value={`${totals.activeServices}/${SERVICES.length}`}
            color={BLUE}
          />
        </View>

        <View style={styles.statsRow}>
          <StatCard
            icon="account-star"
            label="Pending Admins"
            value={`${totals.pendingApplications}`}
            color={AMBER}
          />
          <StatCard
            icon="medal-outline"
            label="Lifetime Admins"
            value={`${totals.activeLifetimeCommissions}`}
            color={DARK}
          />
        </View>

        <View style={styles.infoBox}>
          <Icon name="shield-check-outline" size={18} color={BLUE} />
          <Text style={styles.infoText}>
            This page does not replace service admin dashboards. It is the Berries owner control center for all service administrations.
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Service Admin Areas</Text>

        <View style={styles.serviceList}>
          {serviceRows.map((service) => {
            const active = service.revenue > 0 || service.key === "ride";

            return (
              <Pressable
                key={service.key}
                style={styles.serviceItem}
                onPress={() => router.push(service.path as any)}
              >
                <View style={[styles.serviceIcon, { backgroundColor: active ? BLUE : "#94a3b8" }]}>
                  <Icon name={service.icon} size={18} color="#ffffff" />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.serviceTitle}>{service.title}</Text>
                  <Text style={styles.serviceSubtitle}>{service.subtitle}</Text>

                  <View style={styles.metaRow}>
                    <View style={[styles.statusDot, { backgroundColor: active ? GREEN : MUTED }]} />
                    <Text style={styles.metaText}>{active ? "Active / Ready" : "Not active yet"}</Text>
                    <Text style={styles.metaText}>•</Text>
                    <Text style={styles.metaText}>{money(service.revenue, currency, symbol)}</Text>
                  </View>
                </View>

                <Icon name="chevron-right" size={20} color={MUTED} />
              </Pressable>
            );
          })}
        </View>

        <View style={styles.actions}>
          <Pressable
            style={[styles.actionBtn, { backgroundColor: GREEN }]}
            onPress={() => router.push("/company-stack/berries-admin/create-assign-admin" as any)}
          >
            <Icon name="account-plus-outline" size={16} color="#ffffff" />
            <Text style={styles.actionText}>Create / Assign Admin</Text>
          </Pressable>
        </View>

        <View style={[styles.actions, { marginTop: 6 }]}>
          <Pressable
            style={styles.actionBtn}
            onPress={() => router.push("/company-stack/berries-admin/city-admin-applications" as any)}
          >
            <Icon name="account-star" size={16} color="#ffffff" />
            <Text style={styles.actionText}>City Admin Applications</Text>
          </Pressable>

          <Pressable
            style={[styles.actionBtn, { backgroundColor: AMBER }]}
            onPress={() => router.push("/company-stack/berries-admin/lifetime-commission-requests" as any)}
          >
            <Icon name="medal" size={16} color="#ffffff" />
            <Text style={styles.actionText}>Lifetime Commissions</Text>
          </Pressable>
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
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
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
  },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  statLabel: { color: MUTED, fontSize: 9, fontWeight: "900" },
  statValue: { color: DARK, fontSize: 13, fontWeight: "900", marginTop: 4 },
  infoBox: {
    marginTop: 11,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    borderRadius: 18,
    padding: 11,
    flexDirection: "row",
    gap: 8,
  },
  infoText: { flex: 1, color: "#1e3a8a", fontSize: 10, fontWeight: "800", lineHeight: 15 },
  sectionTitle: {
    color: DARK,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 16,
    marginBottom: 8,
  },
  serviceList: {
    backgroundColor: CARD,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: "hidden",
  },
  serviceItem: {
    paddingHorizontal: 12,
    paddingVertical: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  serviceIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  serviceTitle: { color: DARK, fontSize: 12, fontWeight: "900" },
  serviceSubtitle: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 5 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  metaText: { color: MUTED, fontSize: 8, fontWeight: "900" },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  actionBtn: {
    flex: 1,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  actionText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
});
