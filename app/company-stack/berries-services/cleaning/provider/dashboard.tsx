// cleaning/provider/dashboard.tsx - Cleaner Dashboard
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, Alert, Platform, Pressable,
  ScrollView, StyleSheet, Text, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const RED = "#ef4444";

export default function CleanerDashboard() {
  const [profile, setProfile] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) return;

      const { data: reg } = await supabase
        .from("berries_provider_registrations")
        .select("*")
        .eq("user_id", uid)
        .eq("service_type", "cleaning")
        .maybeSingle();
      setProfile(reg);

      if (reg?.id) {
        const { data: j } = await supabase
          .from("berries_provider_jobs")
          .select("*")
          .eq("registration_id", reg.id)
          .order("created_at", { ascending: false })
          .limit(20);
        setJobs(j || []);
      }
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleOnline = useCallback(async () => {
    if (!profile) return;
    if (profile.verification_status !== "approved") {
      Alert.alert("Approval required", "Your city cleaning administration must approve you before you can go online.");
      return;
    }
    try {
      setToggling(true);
      const newState = !profile.is_online;
      const { error } = await supabase
        .from("berries_provider_registrations")
        .update({ is_online: newState, is_available: newState })
        .eq("id", profile.id);
      if (error) throw error;
      setProfile({ ...profile, is_online: newState, is_available: newState });
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not update status.");
    } finally { setToggling(false); }
  }, [profile]);

  if (loading) {
    return <SafeAreaView style={s.safe}><View style={s.center}><ActivityIndicator size="large" color={BLUE} /></View></SafeAreaView>;
  }

  if (!profile) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}>
          <MaterialCommunityIcons name="broom" size={56} color={MUTED} />
          <Text style={s.emptyTitle}>No Profile Found</Text>
          <Text style={s.emptySub}>Please register as a Cleaner first.</Text>
          <Pressable style={s.registerBtn} onPress={() => router.push("/company-stack/berries-services/cleaning/provider/register" as any)}>
            <Text style={s.registerBtnText}>Register Now</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (profile.verification_status !== "approved") {
    const rejected = profile.verification_status === "rejected";
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.header}>
          <Pressable style={s.backBtn} onPress={() => router.replace("/company-stack/berries-services/cleaning" as any)}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
          </Pressable>
          <Text style={s.headerTitle}>Cleaner Application</Text>
          <View style={s.backBtn} />
        </View>

        <View style={s.center}>
          <MaterialCommunityIcons
            name={rejected ? "close-circle-outline" : "clock-check-outline"}
            size={56}
            color={rejected ? RED : "#f59e0b"}
          />
          <Text style={s.emptyTitle}>{rejected ? "Application Rejected" : "Waiting for Approval"}</Text>
          <Text style={s.emptySub}>
            {rejected
              ? "Your Cleaner provider request was rejected. Contact your city cleaning administration for details."
              : "Your Cleaner provider request was sent to your city cleaning administration. Your dashboard opens after approval."}
          </Text>
          <Pressable style={s.registerBtn} onPress={() => router.replace("/company-stack/berries-services/cleaning" as any)}>
            <Text style={s.registerBtnText}>Back to Cleaning</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const activeJobs = jobs.filter(j => !["completed", "cancelled"].includes(j.status));
  const pastJobs = jobs.filter(j => ["completed", "cancelled"].includes(j.status));

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>Cleaner Dashboard</Text>
        <Pressable style={s.backBtn} onPress={() => router.push("/company-stack/berries-services/cleaning/provider/profile" as any)}>
          <MaterialCommunityIcons name="cog-outline" size={22} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        <View style={s.statusCard}>
          <View style={s.statusInfo}>
            <Text style={s.statusName}>{profile.full_name}</Text>
            <Text style={s.statusLabel}>{profile.verification_status === "approved" ? "● Verified Provider" : "● Pending Verification"}</Text>
            <Text style={s.statusMeta}>★ {profile.rating?.toFixed(1) || "0.0"} · {profile.total_jobs || 0} jobs</Text>
          </View>
          <Pressable
            style={[s.toggleBtn, { backgroundColor: profile.is_online ? GREEN : "#94a3b8" }]}
            onPress={toggleOnline}
            disabled={toggling}
          >
            {toggling ? <ActivityIndicator color="#fff" size="small" /> : (
              <Text style={s.toggleText}>{profile.is_online ? "ONLINE" : "OFFLINE"}</Text>
            )}
          </Pressable>
        </View>

        <View style={s.quickGrid}>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/cleaning/provider/jobs" as any)}>
            <MaterialCommunityIcons name="briefcase-outline" size={22} color={BLUE} />
            <Text style={s.quickLabel}>My Jobs</Text>
          </Pressable>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/cleaning/provider/earnings" as any)}>
            <MaterialCommunityIcons name="wallet-outline" size={22} color={GREEN} />
            <Text style={s.quickLabel}>Earnings</Text>
          </Pressable>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/cleaning/provider/profile" as any)}>
            <MaterialCommunityIcons name="account-edit-outline" size={22} color={MUTED} />
            <Text style={s.quickLabel}>Edit Profile</Text>
          </Pressable>
        </View>

        {activeJobs.length > 0 && (
          <>
            <Text style={s.sectionTitle}>Active Jobs</Text>
            {activeJobs.map(j => (
              <Pressable key={j.id} style={s.jobCard} onPress={() => router.push(("/company-stack/berries-services/cleaning/provider/job?jobId=" + j.id) as any)}>
                <View style={s.jobTop}>
                  <Text style={s.jobStatus}>{j.status.replace(/_/g, " ").toUpperCase()}</Text>
                  <Text style={s.jobDate}>{new Date(j.created_at).toLocaleDateString()}</Text>
                </View>
                <Text style={s.jobDesc} numberOfLines={2}>{j.description || "No description"}</Text>
                {j.address && <Text style={s.jobAddr}>📍 {j.address}</Text>}
              </Pressable>
            ))}
          </>
        )}

        {pastJobs.length > 0 && (
          <>
            <Text style={[s.sectionTitle, { marginTop: 20 }]}>Past Jobs</Text>
            {pastJobs.slice(0, 5).map(j => (
              <Pressable key={j.id} style={[s.jobCard, { opacity: 0.7 }]} onPress={() => router.push(("/company-stack/berries-services/cleaning/provider/job?jobId=" + j.id) as any)}>
                <View style={s.jobTop}>
                  <Text style={[s.jobStatus, { color: j.status === "completed" ? GREEN : RED }]}>{j.status.replace(/_/g, " ").toUpperCase()}</Text>
                  <Text style={s.jobDate}>{new Date(j.created_at).toLocaleDateString()}</Text>
                </View>
                <Text style={s.jobDesc} numberOfLines={2}>{j.description || "No description"}</Text>
              </Pressable>
            ))}
          </>
        )}

        <View style={{ height: 50 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30, gap: 12 },
  emptyTitle: { fontSize: 18, fontWeight: "900", color: TEXT },
  emptySub: { fontSize: 13, fontWeight: "600", color: MUTED, textAlign: "center" },
  registerBtn: { marginTop: 8, backgroundColor: BLUE, borderRadius: 999, paddingHorizontal: 24, paddingVertical: 12 },
  registerBtnText: { color: "#fff", fontSize: 13, fontWeight: "900" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  body: { padding: 14, paddingBottom: 30 },
  statusCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  statusInfo: { flex: 1 },
  statusName: { fontSize: 16, fontWeight: "900", color: TEXT },
  statusLabel: { fontSize: 11, fontWeight: "700", color: MUTED, marginTop: 2 },
  statusMeta: { fontSize: 10, fontWeight: "600", color: MUTED, marginTop: 4 },
  toggleBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, minWidth: 80, alignItems: "center" },
  toggleText: { fontSize: 11, fontWeight: "900", color: "#fff" },
  quickGrid: { flexDirection: "row", gap: 8, marginBottom: 18 },
  quickTile: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, paddingVertical: 16 },
  quickLabel: { fontSize: 10, fontWeight: "800", color: TEXT },
  sectionTitle: { fontSize: 13, fontWeight: "900", color: TEXT, marginBottom: 8 },
  jobCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 8 },
  jobTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  jobStatus: { fontSize: 10, fontWeight: "900", color: BLUE },
  jobDate: { fontSize: 10, fontWeight: "600", color: MUTED },
  jobDesc: { fontSize: 12, fontWeight: "700", color: TEXT, lineHeight: 17 },
  jobAddr: { fontSize: 10, fontWeight: "600", color: MUTED, marginTop: 4 },
});
