// app/company-stack/berries-admin/lifetime-commission-requests.tsx
// BERRIES ADMIN - LIFETIME COMMISSION REQUESTS
// Owner-only screen for reviewing 5-star city admin lifetime commission requests.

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

type LifetimeCommissionRow = {
  id: string;
  admin_id?: string | null;
  admin_user_id?: string | null;
  country?: string | null;
  country_code?: string | null;
  city?: string | null;
  stars?: number | null;
  commission_percent?: number | null;
  status?: string | null;
  active?: boolean | null;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at?: string | null;
};

type AdminRankRow = {
  id: string;
  admin_user_id: string;
  city?: string | null;
  country_code?: string | null;
  total_cars?: number | null;
  star_level?: number | null;
  eligible_for_lifetime_commission?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function cleanStatus(value?: string | null) {
  return String(value || "pending").replace(/_/g, " ").toUpperCase();
}

function status(value?: string | null) {
  return String(value || "pending").toLowerCase();
}

function dateText(value?: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleDateString();
}

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

function stars(level?: number | null) {
  const safe = Math.max(0, Math.min(5, Number(level || 0)));
  return "★".repeat(safe) + "☆".repeat(5 - safe);
}

function nextCarTarget(level?: number | null) {
  const safe = Number(level || 0);
  if (safe >= 5) return 5000;
  return (safe + 1) * 1000;
}

export default function LifetimeCommissionRequestsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requests, setRequests] = useState<LifetimeCommissionRow[]>([]);
  const [adminRanks, setAdminRanks] = useState<AdminRankRow[]>([]);
  const [activeTab, setActiveTab] = useState<"pending" | "approved" | "rejected">("pending");
  const [percentById, setPercentById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const { data: commissionRows, error: commissionError } = await supabase
        .from("berries_lifetime_commissions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300);

      if (commissionError) throw commissionError;

      const rows = (commissionRows || []) as LifetimeCommissionRow[];
      setRequests(rows);

      const adminUserIds = Array.from(
        new Set(
          rows
            .map((row) => row.admin_user_id || row.admin_id)
            .filter(Boolean) as string[]
        )
      );

      if (adminUserIds.length) {
        const { data: rankRows, error: rankError } = await supabase
          .from("berries_admin_ranks")
          .select("*")
          .in("admin_user_id", adminUserIds);

        if (rankError) throw rankError;

        setAdminRanks((rankRows || []) as AdminRankRow[]);
      } else {
        setAdminRanks([]);
      }

      const nextPercent: Record<string, string> = {};
      rows.forEach((row) => {
        nextPercent[row.id] = String(row.commission_percent ?? "0");
      });
      setPercentById(nextPercent);
    } catch (error: any) {
      Alert.alert("Lifetime Commission", error?.message || "Could not load lifetime commission requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const commissionChannel = supabase
      .channel("berries-lifetime-commission-requests-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_lifetime_commissions" },
        () => loadData()
      )
      .subscribe();

    const rankChannel = supabase
      .channel("berries-admin-ranks-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_admin_ranks" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(commissionChannel);
      supabase.removeChannel(rankChannel);
    };
  }, [loadData]);

  const filtered = useMemo(
    () => requests.filter((row) => status(row.status) === activeTab),
    [activeTab, requests]
  );

  const stats = useMemo(() => {
    return {
      pending: requests.filter((row) => status(row.status) === "pending").length,
      approved: requests.filter((row) => status(row.status) === "approved").length,
      rejected: requests.filter((row) => status(row.status) === "rejected").length,
    };
  }, [requests]);

  const getRank = useCallback(
    (adminId?: string | null) =>
      adminRanks.find((rank) => rank.admin_user_id === adminId) || null,
    [adminRanks]
  );

  const approveRequest = useCallback(
    async (item: LifetimeCommissionRow) => {
      try {
        setBusyId(item.id);

        const adminUserId = item.admin_user_id || item.admin_id || null;
        const rank = getRank(adminUserId);

        if (Number(rank?.star_level || item.stars || 0) < 5) {
          Alert.alert(
            "Not eligible",
            "This admin has not reached 5 stars yet. Lifetime commission can only be approved for 5-star admins."
          );
          return;
        }

        const percent = Number(percentById[item.id] || item.commission_percent || 0);

        if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
          Alert.alert("Commission percent", "Enter a valid commission percent between 1 and 100.");
          return;
        }

        const { data: authData } = await supabase.auth.getUser();
        const ownerId = authData.user?.id || null;

        const { error } = await supabase
          .from("berries_lifetime_commissions")
          .update({
            status: "approved",
            active: true,
            commission_percent: percent,
            approved_by: ownerId,
            approved_at: new Date().toISOString(),
          })
          .eq("id", item.id);

        if (error) throw error;

        Alert.alert("Approved", "Lifetime commission has been approved.");
        loadData();
      } catch (error: any) {
        Alert.alert("Approve failed", error?.message || "Could not approve request.");
      } finally {
        setBusyId(null);
      }
    },
    [getRank, loadData, percentById]
  );

  const rejectRequest = useCallback(
    async (item: LifetimeCommissionRow) => {
      try {
        setBusyId(item.id);

        const { data: authData } = await supabase.auth.getUser();
        const ownerId = authData.user?.id || null;

        const { error } = await supabase
          .from("berries_lifetime_commissions")
          .update({
            status: "rejected",
            active: false,
            approved_by: ownerId,
            approved_at: new Date().toISOString(),
          })
          .eq("id", item.id);

        if (error) throw error;

        Alert.alert("Rejected", "Lifetime commission request has been rejected.");
        loadData();
      } catch (error: any) {
        Alert.alert("Reject failed", error?.message || "Could not reject request.");
      } finally {
        setBusyId(null);
      }
    },
    [loadData]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading lifetime commission requests...</Text>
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
          <Text style={styles.title}>Lifetime Commission</Text>
          <Text style={styles.subtitle}>Owner approval for 5-star city admins</Text>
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
          <Icon name="medal-outline" size={20} color={BLUE} />
          <Text style={styles.noticeText}>
            Admins unlock lifetime commission only after reaching 5 stars. Stars are based on cars managed: 1,000 = 1 star, 5,000 = 5 stars.
          </Text>
        </View>

        <View style={styles.statsRow}>
          <StatCard icon="clock-outline" label="Pending" value={`${stats.pending}`} color={AMBER} />
          <StatCard icon="check-decagram" label="Approved" value={`${stats.approved}`} color={GREEN} />
          <StatCard icon="close-octagon" label="Rejected" value={`${stats.rejected}`} color={RED} />
        </View>

        <View style={styles.tabs}>
          <Tab title="Pending" active={activeTab === "pending"} onPress={() => setActiveTab("pending")} />
          <Tab title="Approved" active={activeTab === "approved"} onPress={() => setActiveTab("approved")} />
          <Tab title="Rejected" active={activeTab === "rejected"} onPress={() => setActiveTab("rejected")} />
        </View>

        {filtered.length === 0 ? (
          <View style={styles.emptyBox}>
            <Icon name="inbox-outline" size={28} color={MUTED} />
            <Text style={styles.emptyText}>No {activeTab} lifetime commission requests.</Text>
          </View>
        ) : (
          filtered.map((item) => {
            const adminUserId = item.admin_user_id || item.admin_id || null;
            const rank = getRank(adminUserId);
            const starLevel = Number(rank?.star_level || item.stars || 0);
            const totalCars = Number(rank?.total_cars || 0);
            const eligible = starLevel >= 5;
            const busy = busyId === item.id;

            return (
              <View key={item.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.avatar}>
                    <Icon name="account-tie" size={20} color="#ffffff" />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Admin {shortId(adminUserId)}</Text>
                    <Text style={styles.cardSub}>
                      {item.city || rank?.city || "City"} • {item.country_code || item.country || rank?.country_code || "Country"}
                    </Text>
                  </View>

                  <View style={[styles.statusPill, activeTab === "approved" ? styles.approvedPill : activeTab === "rejected" ? styles.rejectedPill : styles.pendingPill]}>
                    <Text style={styles.statusText}>{cleanStatus(item.status)}</Text>
                  </View>
                </View>

                <View style={styles.rankBox}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rankLabel}>Admin Rank</Text>
                    <Text style={[styles.stars, eligible ? { color: GREEN } : { color: AMBER }]}>
                      {stars(starLevel)}
                    </Text>
                    <Text style={styles.rankSub}>
                      {totalCars.toLocaleString()} cars managed • Target {nextCarTarget(starLevel).toLocaleString()}
                    </Text>
                  </View>

                  <View style={[styles.eligibleBadge, eligible ? styles.eligibleYes : styles.eligibleNo]}>
                    <Text style={styles.eligibleText}>{eligible ? "ELIGIBLE" : "WAITING"}</Text>
                  </View>
                </View>

                <View style={styles.detailGrid}>
                  <Detail icon="map-marker" label="City" value={item.city || rank?.city || "Not set"} />
                  <Detail icon="earth" label="Country" value={item.country_code || item.country || rank?.country_code || "Not set"} />
                  <Detail icon="percent" label="Current Percent" value={`${item.commission_percent || 0}%`} />
                  <Detail icon="calendar" label="Requested" value={dateText(item.created_at)} />
                </View>

                {activeTab === "pending" ? (
                  <>
                    <View style={styles.percentBox}>
                      <Text style={styles.percentLabel}>Commission Percent</Text>
                      <TextInput
                        value={percentById[item.id] || ""}
                        onChangeText={(text) =>
                          setPercentById((prev) => ({ ...prev, [item.id]: text.replace(/[^0-9.]/g, "") }))
                        }
                        keyboardType="decimal-pad"
                        placeholder="Example: 2.5"
                        placeholderTextColor="#94a3b8"
                        style={styles.percentInput}
                      />
                    </View>

                    <View style={styles.actions}>
                      <Pressable
                        style={[styles.approveBtn, (!eligible || busy) && styles.disabledBtn]}
                        onPress={() => approveRequest(item)}
                        disabled={!eligible || busy}
                      >
                        <Icon name="check" size={15} color="#ffffff" />
                        <Text style={styles.actionText}>{busy ? "Saving..." : "Approve"}</Text>
                      </Pressable>

                      <Pressable
                        style={[styles.rejectBtn, busy && styles.disabledBtn]}
                        onPress={() => rejectRequest(item)}
                        disabled={busy}
                      >
                        <Icon name="close" size={15} color="#ffffff" />
                        <Text style={styles.actionText}>Reject</Text>
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <View style={styles.reviewBox}>
                    <Text style={styles.reviewTitle}>Commission Status</Text>
                    <Text style={styles.reviewText}>
                      {cleanStatus(item.status)} • {item.commission_percent || 0}% lifetime commission
                    </Text>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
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

function Tab({ title, active, onPress }: { title: string; active: boolean; onPress: () => void }) {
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
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8 },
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
  statValue: { color: DARK, fontSize: 17, fontWeight: "900" },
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
  emptyBox: {
    backgroundColor: CARD,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    paddingVertical: 36,
    alignItems: "center",
    marginTop: 12,
  },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8 },
  card: {
    backgroundColor: CARD,
    borderRadius: 22,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    marginTop: 10,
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
  cardTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  cardSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  statusPill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  pendingPill: { backgroundColor: "#fef3c7" },
  approvedPill: { backgroundColor: "#dcfce7" },
  rejectedPill: { backgroundColor: "#fee2e2" },
  statusText: { color: DARK, fontSize: 8, fontWeight: "900" },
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
  stars: { fontSize: 18, fontWeight: "900", marginTop: 2 },
  rankSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  eligibleBadge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6 },
  eligibleYes: { backgroundColor: GREEN },
  eligibleNo: { backgroundColor: AMBER },
  eligibleText: { color: "#ffffff", fontSize: 8, fontWeight: "900" },
  detailGrid: { marginTop: 10, gap: 7 },
  detailItem: { flexDirection: "row", gap: 7, alignItems: "center" },
  detailLabel: { color: MUTED, fontSize: 8, fontWeight: "900" },
  detailValue: { color: DARK, fontSize: 10, fontWeight: "800", marginTop: 1 },
  percentBox: {
    marginTop: 10,
    backgroundColor: BG,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 10,
  },
  percentLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginBottom: 6 },
  percentInput: {
    borderRadius: 12,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 10,
    paddingVertical: 9,
    color: DARK,
    fontSize: 12,
    fontWeight: "900",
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
  reviewText: { color: DARK, fontSize: 10, fontWeight: "800", marginTop: 3 },
});
