// cleaning/provider/profile.tsx
// Read-only cleaning provider profile and approval scope.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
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
const RED = "#ef4444";

type ProviderProfile = {
  id: string;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_area?: string | null;
  city?: string | null;
  country_code?: string | null;
  bio?: string | null;
  years_experience?: string | null;
  certifications?: string[] | null;
  hourly_rate?: number | null;
  service_radius_km?: number | null;
  verification_status?: string | null;
  is_online?: boolean | null;
  rating?: number | null;
  total_jobs?: number | null;
  created_at?: string | null;
};

function clean(value?: string | null) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function statusColor(status?: string | null) {
  const safe = String(status || "").toLowerCase();
  if (safe === "approved") return GREEN;
  if (safe === "rejected") return RED;
  return BLUE;
}

export default function CleaningProviderProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<ProviderProfile | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) {
        router.replace("/auth/login" as any);
        return;
      }

      const { data, error } = await supabase
        .from("berries_provider_registrations")
        .select("*")
        .eq("user_id", userId)
        .eq("service_type", "cleaning")
        .maybeSingle();

      if (error) throw error;
      setProfile((data || null) as ProviderProfile | null);
    } catch (error: any) {
      Alert.alert("Profile", error?.message || "Could not load your cleaning profile.");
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
          <Text style={styles.loadingText}>Loading profile...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable style={styles.iconButton} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
          </Pressable>
          <Text style={styles.headerTitle}>Provider Profile</Text>
          <View style={styles.iconButton} />
        </View>
        <View style={styles.center}>
          <MaterialCommunityIcons name="account-alert-outline" size={54} color={MUTED} />
          <Text style={styles.emptyTitle}>No Cleaning Profile</Text>
          <Text style={styles.emptyText}>Register as a cleaning provider to create your profile.</Text>
          <Pressable style={styles.primaryButton} onPress={() => router.replace("/company-stack/berries-services/cleaning/provider/register" as any)}>
            <Text style={styles.primaryButtonText}>Register</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const status = profile.verification_status || "pending";
  const certifications = Array.isArray(profile.certifications) ? profile.certifications : [];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.iconButton} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Provider Profile</Text>
          <Text style={styles.headerSub}>Cleaning provider registration</Text>
        </View>
        <Pressable style={styles.iconButton} onPress={load}>
          <MaterialCommunityIcons name="refresh" size={20} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.profileCard}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>{(profile.full_name || "C").trim().slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{profile.full_name || "Cleaning Provider"}</Text>
            <Text style={styles.meta}>{profile.city || profile.service_area || "No city"}{profile.country_code ? `, ${profile.country_code}` : ""}</Text>
            <View style={[styles.statusPill, { backgroundColor: `${statusColor(status)}18` }]}>
              <MaterialCommunityIcons name={status === "approved" ? "check-circle" : "clock-outline"} size={13} color={statusColor(status)} />
              <Text style={[styles.statusText, { color: statusColor(status) }]}>{clean(status)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.grid}>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Rating</Text>
            <Text style={styles.infoValue}>★ {Number(profile.rating || 0).toFixed(1)}</Text>
          </View>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Jobs</Text>
            <Text style={styles.infoValue}>{profile.total_jobs || 0}</Text>
          </View>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Rate</Text>
            <Text style={styles.infoValue}>{profile.hourly_rate ? `$${profile.hourly_rate}/hr` : "Not set"}</Text>
          </View>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Radius</Text>
            <Text style={styles.infoValue}>{profile.service_radius_km || 25} km</Text>
          </View>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Contact</Text>
          <Text style={styles.rowText}>{profile.phone || "No phone"}</Text>
          <Text style={styles.rowText}>{profile.email || "No email"}</Text>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Experience</Text>
          <Text style={styles.rowText}>{profile.years_experience || "0"} years</Text>
          <Text style={styles.bioText}>{profile.bio || "No bio added."}</Text>
        </View>

        {certifications.length ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Certifications</Text>
            <View style={styles.chipRow}>
              {certifications.map((item, index) => (
                <View key={`${item}-${index}`} style={styles.chip}>
                  <MaterialCommunityIcons name="certificate-outline" size={13} color={BLUE} />
                  <Text style={styles.chipText}>{item}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <Pressable style={styles.primaryButton} onPress={() => router.push("/company-stack/berries-services/cleaning/provider/dashboard" as any)}>
          <MaterialCommunityIcons name="view-dashboard-outline" size={18} color="#ffffff" />
          <Text style={styles.primaryButtonText}>Open Dashboard</Text>
        </Pressable>

        <View style={{ height: 34 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 10 },
  loadingText: { fontSize: 12, fontWeight: "800", color: MUTED },
  emptyTitle: { fontSize: 16, fontWeight: "900", color: TEXT, textAlign: "center" },
  emptyText: { fontSize: 11, lineHeight: 16, fontWeight: "700", color: MUTED, textAlign: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, backgroundColor: "#ffffff", borderBottomWidth: 1, borderBottomColor: BORDER },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  headerSub: { marginTop: 2, fontSize: 10, fontWeight: "800", color: MUTED },
  content: { padding: 14, paddingBottom: 30 },
  profileCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#ffffff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 14 },
  avatarCircle: { width: 58, height: 58, borderRadius: 29, backgroundColor: "#fef3c7", alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 20, fontWeight: "900", color: BLUE },
  name: { fontSize: 16, fontWeight: "900", color: TEXT },
  meta: { marginTop: 3, fontSize: 11, fontWeight: "700", color: MUTED },
  statusPill: { marginTop: 8, alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, flexDirection: "row", alignItems: "center", gap: 5 },
  statusText: { fontSize: 10, fontWeight: "900" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  infoBox: { width: "48.6%", minHeight: 74, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", padding: 12, justifyContent: "center" },
  infoLabel: { fontSize: 9, fontWeight: "900", color: MUTED, textTransform: "uppercase", marginBottom: 4 },
  infoValue: { fontSize: 13, fontWeight: "900", color: TEXT },
  sectionCard: { marginTop: 12, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", padding: 13 },
  sectionTitle: { fontSize: 13, fontWeight: "900", color: TEXT, marginBottom: 8 },
  rowText: { fontSize: 12, lineHeight: 18, fontWeight: "800", color: MUTED },
  bioText: { marginTop: 5, fontSize: 11, lineHeight: 17, fontWeight: "700", color: MUTED },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fffbeb", paddingHorizontal: 9, paddingVertical: 5, flexDirection: "row", alignItems: "center", gap: 5 },
  chipText: { fontSize: 10, fontWeight: "900", color: TEXT },
  primaryButton: { marginTop: 14, minHeight: 48, borderRadius: 999, backgroundColor: BLUE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 18 },
  primaryButtonText: { fontSize: 13, fontWeight: "900", color: "#ffffff" },
});
