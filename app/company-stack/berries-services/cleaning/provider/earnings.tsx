// cleaning/provider/earnings.tsx
// Cleaning provider earnings summary from completed provider jobs.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";

const BLUE = "#f59e0b";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";

type ProviderProfile = {
  id: string;
  verification_status?: string | null;
  full_name?: string | null;
  city?: string | null;
  country_code?: string | null;
};

type JobRow = {
  id: string;
  status?: string | null;
  description?: string | null;
  address?: string | null;
  agreed_price?: number | null;
  currency?: string | null;
  completed_at?: string | null;
  created_at?: string | null;
};

function money(amount: number, currency = "USD") {
  return `${currency} ${amount.toFixed(2)}`;
}

function dateText(value?: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleString([], { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function CleaningProviderEarningsScreen() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [jobs, setJobs] = useState<JobRow[]>([]);

  const completedJobs = useMemo(
    () => jobs.filter((job) => String(job.status || "").toLowerCase() === "completed"),
    [jobs],
  );

  const total = useMemo(
    () => completedJobs.reduce((sum, job) => sum + Number(job.agreed_price || 0), 0),
    [completedJobs],
  );

  const currency = completedJobs.find((job) => job.currency)?.currency || "USD";

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) {
        router.replace("/auth/login" as any);
        return;
      }

      const { data: reg, error: regError } = await supabase
        .from("berries_provider_registrations")
        .select("id,verification_status,full_name,city,country_code")
        .eq("user_id", userId)
        .eq("service_type", "cleaning")
        .maybeSingle();

      if (regError) throw regError;
      const nextProfile = (reg || null) as ProviderProfile | null;
      setProfile(nextProfile);

      if (!nextProfile?.id) {
        setJobs([]);
        return;
      }

      const { data, error } = await supabase
        .from("berries_provider_jobs")
        .select("id,status,description,address,agreed_price,currency,completed_at,created_at")
        .eq("registration_id", nextProfile.id)
        .order("created_at", { ascending: false })
        .limit(120);

      if (error) throw error;
      setJobs((data || []) as JobRow[]);
    } catch (error: any) {
      Alert.alert("Earnings", error?.message || "Could not load cleaning earnings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={styles.loadingText}>Loading earnings...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!profile || profile.verification_status !== "approved") {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable style={styles.iconButton} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
          </Pressable>
          <Text style={styles.headerTitle}>Earnings</Text>
          <View style={styles.iconButton} />
        </View>
        <View style={styles.center}>
          <MaterialCommunityIcons name="wallet-outline" size={54} color={MUTED} />
          <Text style={styles.emptyTitle}>Approval Required</Text>
          <Text style={styles.emptyText}>Cleaning earnings open after city admin approval.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.iconButton} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Cleaning Earnings</Text>
          <Text style={styles.headerSub}>{profile.city || "Service city"}{profile.country_code ? `, ${profile.country_code}` : ""}</Text>
        </View>
        <Pressable style={styles.iconButton} onPress={load}>
          <MaterialCommunityIcons name="refresh" size={20} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>Completed Earnings</Text>
          <Text style={styles.totalValue}>{money(total, currency)}</Text>
          <Text style={styles.totalSub}>{completedJobs.length} completed jobs · {jobs.length} total requests</Text>
        </View>

        <View style={styles.grid}>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Completed</Text>
            <Text style={styles.infoValue}>{completedJobs.length}</Text>
          </View>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Average</Text>
            <Text style={styles.infoValue}>{money(completedJobs.length ? total / completedJobs.length : 0, currency)}</Text>
          </View>
        </View>

        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Recent Jobs</Text>
          <Text style={styles.countPill}>{jobs.length}</Text>
        </View>

        {jobs.length === 0 ? (
          <View style={styles.emptyCard}>
            <MaterialCommunityIcons name="briefcase-outline" size={34} color="#94a3b8" />
            <Text style={styles.emptyTitle}>No jobs yet</Text>
            <Text style={styles.emptyText}>Completed cleaning jobs will appear here with earnings.</Text>
          </View>
        ) : (
          jobs.map((job) => (
            <Pressable key={job.id} style={styles.jobCard} onPress={() => router.push(`/company-stack/berries-services/cleaning/provider/job?jobId=${job.id}` as any)}>
              <View style={styles.jobTop}>
                <Text style={[styles.statusText, { color: String(job.status).toLowerCase() === "completed" ? GREEN : BLUE }]}>
                  {String(job.status || "requested").replace(/_/g, " ").toUpperCase()}
                </Text>
                <Text style={styles.dateText}>{dateText(job.completed_at || job.created_at)}</Text>
              </View>
              <Text style={styles.jobTitle} numberOfLines={2}>{job.description || "Cleaning job"}</Text>
              <Text style={styles.jobSub} numberOfLines={1}>{job.address || "No address"}</Text>
              <Text style={styles.amountText}>{money(Number(job.agreed_price || 0), job.currency || currency)}</Text>
            </Pressable>
          ))
        )}

        <View style={{ height: 34 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 10 },
  loadingText: { fontSize: 12, fontWeight: "800", color: MUTED },
  emptyTitle: { fontSize: 15, fontWeight: "900", color: TEXT, textAlign: "center" },
  emptyText: { fontSize: 11, lineHeight: 16, fontWeight: "700", color: MUTED, textAlign: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, backgroundColor: "#ffffff", borderBottomWidth: 1, borderBottomColor: BORDER },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  headerSub: { marginTop: 2, fontSize: 10, fontWeight: "800", color: MUTED },
  content: { padding: 14, paddingBottom: 30 },
  totalCard: { borderRadius: 20, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", padding: 18 },
  totalLabel: { fontSize: 11, fontWeight: "900", color: MUTED, textTransform: "uppercase" },
  totalValue: { marginTop: 8, fontSize: 30, fontWeight: "900", color: TEXT },
  totalSub: { marginTop: 4, fontSize: 11, fontWeight: "700", color: MUTED },
  grid: { flexDirection: "row", gap: 8, marginTop: 10 },
  infoBox: { flex: 1, minHeight: 72, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", padding: 12, justifyContent: "center" },
  infoLabel: { fontSize: 9, fontWeight: "900", color: MUTED, textTransform: "uppercase", marginBottom: 4 },
  infoValue: { fontSize: 13, fontWeight: "900", color: TEXT },
  sectionRow: { marginTop: 18, marginBottom: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { fontSize: 14, fontWeight: "900", color: TEXT },
  countPill: { overflow: "hidden", borderRadius: 999, backgroundColor: "#ffffff", borderWidth: 1, borderColor: BORDER, paddingHorizontal: 9, paddingVertical: 4, fontSize: 10, fontWeight: "900", color: MUTED },
  emptyCard: { alignItems: "center", backgroundColor: "#ffffff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 18, marginBottom: 10 },
  jobCard: { backgroundColor: "#ffffff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 13, marginBottom: 8 },
  jobTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 6 },
  statusText: { fontSize: 10, fontWeight: "900" },
  dateText: { fontSize: 10, fontWeight: "700", color: MUTED },
  jobTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  jobSub: { marginTop: 2, fontSize: 11, fontWeight: "700", color: MUTED },
  amountText: { marginTop: 7, fontSize: 12, fontWeight: "900", color: GREEN },
});
