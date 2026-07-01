// app/company-stack/berries-services/ride/admin/admin-applications.tsx
// BERRIES RIDE ADMIN APPLICATIONS
// Owner/Admin review screen for 5-star drivers applying to become city admins.
// Approve -> application approved + admin rank row created.
// Reject -> application rejected.
// Uses Berries only. No Paris naming.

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

import { supabase } from "../../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#e2e8f0";

type AdminApplicationRow = {
  id: string;
  provider_id: string;
  city: string;
  country_code?: string | null;
  status?: string | null;
  review_notes?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at?: string | null;
};

type ProviderRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_area?: string | null;
  country_code?: string | null;
  verification_status?: string | null;
};

type DriverRankRow = {
  id: string;
  provider_id: string;
  total_ratings?: number | null;
  star_level?: number | null;
  eligible_for_admin?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function cleanStatus(value?: string | null) {
  return String(value || "pending").replace(/_/g, " ").toUpperCase();
}

function dateText(value?: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleDateString();
}

function driverName(provider?: ProviderRow | null) {
  return provider?.display_name || provider?.full_name || "Driver";
}

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

function stars(level?: number | null) {
  const safe = Math.max(0, Math.min(5, Number(level || 0)));
  return "★".repeat(safe) + "☆".repeat(5 - safe);
}

function nextRatingTarget(level?: number | null) {
  const safe = Number(level || 0);
  if (safe >= 5) return 50000;
  return (safe + 1) * 10000;
}

export default function BerriesRideAdminApplications() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [applications, setApplications] = useState<AdminApplicationRow[]>([]);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [ranks, setRanks] = useState<DriverRankRow[]>([]);
  const [activeTab, setActiveTab] = useState<"pending" | "approved" | "rejected">("pending");
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const { data: applicationRows, error: applicationError } = await supabase
        .from("berries_admin_applications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300);

      if (applicationError) throw applicationError;

      const apps = (applicationRows || []) as AdminApplicationRow[];
      setApplications(apps);

      const providerIds = Array.from(new Set(apps.map((a) => a.provider_id).filter(Boolean)));

      if (providerIds.length) {
        const [providerResult, rankResult] = await Promise.all([
          supabase
            .from("transport_provider_profiles")
            .select("id,user_id,full_name,display_name,phone,email,service_area,country_code,verification_status")
            .in("id", providerIds),
          supabase.from("berries_driver_ranks").select("*").in("provider_id", providerIds),
        ]);

        if (providerResult.error) throw providerResult.error;
        if (rankResult.error) throw rankResult.error;

        setProviders((providerResult.data || []) as ProviderRow[]);
        setRanks((rankResult.data || []) as DriverRankRow[]);
      } else {
        setProviders([]);
        setRanks([]);
      }

      const notes: Record<string, string> = {};
      apps.forEach((app) => {
        notes[app.id] = app.review_notes || "";
      });
      setNotesById(notes);
    } catch (error: any) {
      Alert.alert("Admin Applications", error?.message || "Could not load applications.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const appChannel = supabase
      .channel("berries-admin-applications-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_admin_applications" },
        () => loadData()
      )
      .subscribe();

    const rankChannel = supabase
      .channel("berries-driver-ranks-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_driver_ranks" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(appChannel);
      supabase.removeChannel(rankChannel);
    };
  }, [loadData]);

  const filtered = useMemo(
    () => applications.filter((item) => String(item.status || "pending").toLowerCase() === activeTab),
    [activeTab, applications]
  );

  const stats = useMemo(() => {
    const pending = applications.filter((a) => String(a.status || "pending").toLowerCase() === "pending").length;
    const approved = applications.filter((a) => String(a.status || "").toLowerCase() === "approved").length;
    const rejected = applications.filter((a) => String(a.status || "").toLowerCase() === "rejected").length;
    return { pending, approved, rejected, total: applications.length };
  }, [applications]);

  const getProvider = useCallback(
    (providerId?: string | null) => providers.find((p) => p.id === providerId) || null,
    [providers]
  );

  const getRank = useCallback(
    (providerId?: string | null) => ranks.find((r) => r.provider_id === providerId) || null,
    [ranks]
  );

  const approveApplication = useCallback(
    async (app: AdminApplicationRow) => {
      try {
        setBusyId(app.id);

        const rank = getRank(app.provider_id);
        const provider = getProvider(app.provider_id);

        if (Number(rank?.star_level || 0) < 5) {
          Alert.alert(
            "Not eligible",
            "This driver has not reached 5 stars yet. Only 5-star drivers can become city admins."
          );
          return;
        }

        const { data: authData } = await supabase.auth.getUser();
        const ownerId = authData.user?.id || null;
        const now = new Date().toISOString();
        const notes = notesById[app.id] || "";

        const { error: appError } = await supabase
          .from("berries_admin_applications")
          .update({
            status: "approved",
            review_notes: notes,
            approved_by: ownerId,
            approved_at: now,
          })
          .eq("id", app.id);

        if (appError) throw appError;

        const { error: rankError } = await supabase.from("berries_admin_ranks").upsert(
          {
            admin_user_id: provider?.user_id || ownerId,
            city: app.city,
            country_code: app.country_code || provider?.country_code || null,
            total_cars: 0,
            star_level: 0,
            eligible_for_lifetime_commission: false,
            updated_at: now,
          },
          { onConflict: "admin_user_id" }
        );

        if (rankError) throw rankError;

        Alert.alert("Approved", "Driver application was approved and admin rank was created.");
        loadData();
      } catch (error: any) {
        Alert.alert("Approve failed", error?.message || "Could not approve application.");
      } finally {
        setBusyId(null);
      }
    },
    [getProvider, getRank, loadData, notesById]
  );

  const rejectApplication = useCallback(
    async (app: AdminApplicationRow) => {
      try {
        setBusyId(app.id);

        const { data: authData } = await supabase.auth.getUser();
        const ownerId = authData.user?.id || null;
        const notes = notesById[app.id] || "";

        const { error } = await supabase
          .from("berries_admin_applications")
          .update({
            status: "rejected",
            review_notes: notes,
            approved_by: ownerId,
            approved_at: new Date().toISOString(),
          })
          .eq("id", app.id);

        if (error) throw error;

        Alert.alert("Rejected", "Driver admin application was rejected.");
        loadData();
      } catch (error: any) {
        Alert.alert("Reject failed", error?.message || "Could not reject application.");
      } finally {
        setBusyId(null);
      }
    },
    [loadData, notesById]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading admin applications...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={TEXT} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Admin Applications</Text>
          <Text style={styles.headerSub}>Review 5-star driver requests</Text>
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
        <View style={styles.notice}>
          <Icon name="shield-star-outline" size={20} color={BLUE} />
          <Text style={styles.noticeText}>
            Only 5-star Berries drivers can apply to become a city admin. Berries reviews and approves each application.
          </Text>
        </View>

        <View style={styles.statsRow}>
          <StatCard icon="clock-outline" label="Pending" value={`${stats.pending}`} color={AMBER} />
          <StatCard icon="check-decagram" label="Approved" value={`${stats.approved}`} color={GREEN} />
          <StatCard icon="close-octagon" label="Rejected" value={`${stats.rejected}`} color={RED} />
        </View>

        <View style={styles.tabs}>
          <TabButton title="Pending" active={activeTab === "pending"} onPress={() => setActiveTab("pending")} />
          <TabButton title="Approved" active={activeTab === "approved"} onPress={() => setActiveTab("approved")} />
          <TabButton title="Rejected" active={activeTab === "rejected"} onPress={() => setActiveTab("rejected")} />
        </View>

        <View style={styles.section}>
          {filtered.length === 0 ? (
            <View style={styles.empty}>
              <Icon name="inbox-outline" size={28} color={MUTED} />
              <Text style={styles.emptyText}>No {activeTab} applications.</Text>
            </View>
          ) : (
            filtered.map((app) => {
              const provider = getProvider(app.provider_id);
              const rank = getRank(app.provider_id);
              const level = Number(rank?.star_level || 0);
              const eligible = level >= 5;
              const busy = busyId === app.id;

              return (
                <View key={app.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.avatar}>
                      <Icon name="account-star" size={20} color="#ffffff" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.driverName}>{driverName(provider)}</Text>
                      <Text style={styles.driverSub}>
                        Provider {shortId(app.provider_id)} • {dateText(app.created_at)}
                      </Text>
                    </View>
                    <View style={[styles.statusPill, statusColor(app.status)]}>
                      <Text style={styles.statusText}>{cleanStatus(app.status)}</Text>
                    </View>
                  </View>

                  <View style={styles.rankBox}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rankLabel}>Driver Rank</Text>
                      <Text style={[styles.stars, !eligible && { color: AMBER }]}>{stars(level)}</Text>
                      <Text style={styles.rankSub}>
                        {Number(rank?.total_ratings || 0).toLocaleString()} ratings • Next target {nextRatingTarget(level).toLocaleString()}
                      </Text>
                    </View>
                    <View style={[styles.eligibleBadge, eligible ? styles.eligibleYes : styles.eligibleNo]}>
                      <Text style={styles.eligibleText}>{eligible ? "ELIGIBLE" : "WAITING"}</Text>
                    </View>
                  </View>

                  <View style={styles.detailGrid}>
                    <Detail icon="map-marker" label="City" value={app.city || provider?.service_area || "Not set"} />
                    <Detail icon="earth" label="Country" value={app.country_code || provider?.country_code || "Not set"} />
                    <Detail icon="phone" label="Phone" value={provider?.phone || "Not saved"} />
                    <Detail icon="email-outline" label="Email" value={provider?.email || "Not saved"} />
                  </View>

                  {activeTab === "pending" ? (
                    <>
                      <TextInput
                        value={notesById[app.id] || ""}
                        onChangeText={(text) => setNotesById((prev) => ({ ...prev, [app.id]: text }))}
                        placeholder="Review notes..."
                        placeholderTextColor="#94a3b8"
                        style={styles.notesInput}
                        multiline
                      />

                      <View style={styles.actions}>
                        <Pressable
                          style={[styles.approveBtn, (!eligible || busy) && styles.disabledBtn]}
                          onPress={() => approveApplication(app)}
                          disabled={!eligible || busy}
                        >
                          <Icon name="check" size={15} color="#ffffff" />
                          <Text style={styles.actionText}>{busy ? "Saving..." : "Approve"}</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.rejectBtn, busy && styles.disabledBtn]}
                          onPress={() => rejectApplication(app)}
                          disabled={busy}
                        >
                          <Icon name="close" size={15} color="#ffffff" />
                          <Text style={styles.actionText}>Reject</Text>
                        </Pressable>
                      </View>
                    </>
                  ) : (
                    <View style={styles.reviewBox}>
                      <Text style={styles.reviewTitle}>Review Notes</Text>
                      <Text style={styles.reviewText}>{app.review_notes || "No notes saved."}</Text>
                    </View>
                  )}
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function statusColor(status?: string | null) {
  const safe = String(status || "pending").toLowerCase();
  if (safe === "approved") return { backgroundColor: "#dcfce7" };
  if (safe === "rejected") return { backgroundColor: "#fee2e2" };
  return { backgroundColor: "#fef3c7" };
}

function StatCard({ icon, label, value, color }: { icon: string; label: string; value: string; color: string }) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: color }]}>
        <Icon name={icon} size={16} color="#ffffff" />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function TabButton({ title, active, onPress }: { title: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.tab, active && styles.tabActive]} onPress={onPress}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{title}</Text>
    </Pressable>
  );
}

function Detail({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <View style={styles.detailItem}>
      <Icon name={icon} size={14} color={BLUE} />
      <View style={{ flex: 1 }}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue} numberOfLines={1}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: BG },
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
  headerTitle: { color: TEXT, fontSize: 17, fontWeight: "900" },
  headerSub: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  content: { padding: 12, paddingBottom: 36 },
  notice: {
    backgroundColor: "#eff6ff",
    borderColor: "#bfdbfe",
    borderWidth: 1,
    borderRadius: 18,
    padding: 11,
    flexDirection: "row",
    gap: 9,
  },
  noticeText: { flex: 1, color: "#1e3a8a", fontSize: 10, fontWeight: "800", lineHeight: 15 },
  statsRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  statCard: {
    flex: 1,
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
  },
  statIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  statValue: { color: TEXT, fontSize: 17, fontWeight: "900" },
  statLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginTop: 1 },
  tabs: {
    backgroundColor: "#e2e8f0",
    borderRadius: 999,
    padding: 3,
    flexDirection: "row",
    marginTop: 12,
  },
  tab: { flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: BLUE },
  tabText: { color: BLUE, fontSize: 10, fontWeight: "900" },
  tabTextActive: { color: "#ffffff" },
  section: { marginTop: 12 },
  empty: {
    backgroundColor: CARD,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    paddingVertical: 36,
    alignItems: "center",
  },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8 },
  card: {
    backgroundColor: CARD,
    borderRadius: 22,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 10,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  driverName: { color: TEXT, fontSize: 13, fontWeight: "900" },
  driverSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  statusPill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  statusText: { color: TEXT, fontSize: 8, fontWeight: "900" },
  rankBox: {
    marginTop: 11,
    borderRadius: 16,
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  rankLabel: { color: MUTED, fontSize: 9, fontWeight: "900" },
  stars: { color: GREEN, fontSize: 18, fontWeight: "900", marginTop: 2 },
  rankSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  eligibleBadge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6 },
  eligibleYes: { backgroundColor: GREEN },
  eligibleNo: { backgroundColor: AMBER },
  eligibleText: { color: "#ffffff", fontSize: 8, fontWeight: "900" },
  detailGrid: { marginTop: 10, gap: 7 },
  detailItem: { flexDirection: "row", gap: 7, alignItems: "center" },
  detailLabel: { color: MUTED, fontSize: 8, fontWeight: "900" },
  detailValue: { color: TEXT, fontSize: 10, fontWeight: "800", marginTop: 1 },
  notesInput: {
    minHeight: 54,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: TEXT,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 10,
  },
  actions: { flexDirection: "row", gap: 8, marginTop: 10 },
  approveBtn: {
    flex: 1,
    borderRadius: 999,
    backgroundColor: GREEN,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  rejectBtn: {
    flex: 1,
    borderRadius: 999,
    backgroundColor: RED,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  disabledBtn: { opacity: 0.45 },
  actionText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  reviewBox: {
    marginTop: 10,
    borderRadius: 15,
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 10,
  },
  reviewTitle: { color: MUTED, fontSize: 9, fontWeight: "900" },
  reviewText: { color: TEXT, fontSize: 10, fontWeight: "800", marginTop: 3 },
});
