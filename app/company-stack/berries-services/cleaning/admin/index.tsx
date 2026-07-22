// cleaning/admin/index.tsx - Cleaning Administration Hub
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../../src/lib/supabase";
import { useServiceAdmin } from "../../../../../src/lib/admin-guard";

const BLUE = "#f59e0b";
const GREEN = "#10b981";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type AdminItem = {
  title: string;
  subtitle: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  path: string;
  badge?: string;
  badgeColor?: string;
};

export default function CleaningAdminHome() {
  const adminScope = useServiceAdmin("cleaning");
  const [pendingCount, setPendingCount] = useState(0);
  const [loadingCount, setLoadingCount] = useState(true);

  const loadPending = useCallback(async () => {
    if (adminScope.loading) return;
    if (!adminScope.isAdmin) {
      setPendingCount(0);
      setLoadingCount(false);
      return;
    }

    try {
      const { data: scopedRows, error: scopedError } = await supabase.rpc(
        "berries_get_scoped_provider_applications",
        { p_service_type: "cleaning", p_status: "pending" },
      );

      if (!scopedError) {
        setPendingCount((scopedRows || []).length);
        return;
      }

      const { count, error } = await supabase
        .from("berries_provider_registrations")
        .select("*", { count: "exact", head: true })
        .eq("service_type", "cleaning")
        .eq("verification_status", "pending");
      if (error) throw error;
      setPendingCount(typeof count === "number" ? count : 0);
    } catch (error: any) {
      Alert.alert("Cleaning Admin", error?.message || "Could not load pending provider requests.");
    } finally { setLoadingCount(false); }
  }, [adminScope]);

  useEffect(() => { loadPending(); }, [loadPending]);

  // Re-fetch every 30 seconds
  useEffect(() => {
    const interval = setInterval(loadPending, 30000);
    return () => clearInterval(interval);
  }, [loadPending]);

  const items: AdminItem[] = [
    { title: "Provider Verification", subtitle: "Approve providers", icon: "shield-check-outline", path: "/company-stack/berries-services/cleaning/admin/provider-verification", badge: pendingCount > 0 ? `${pendingCount}` : undefined, badgeColor: pendingCount > 0 ? AMBER : undefined },
    { title: "Live Monitor", subtitle: "Track providers", icon: "map-marker-path", path: "/company-stack/berries-services/cleaning/admin/live-monitor" },
    { title: "Providers", subtitle: "Provider list", icon: "account-tie-outline", path: "/company-stack/berries-services/cleaning/admin/providers" },
    { title: "Clients", subtitle: "Customers", icon: "account-group-outline", path: "/company-stack/berries-services/cleaning/admin/customers" },
    { title: "Requests", subtitle: "Provider help", icon: "clipboard-text-outline", path: "/company-stack/berries-services/cleaning/admin/requests" },
    { title: "Payouts", subtitle: "Provider payouts", icon: "cash-check", path: "/company-stack/berries-services/cleaning/admin/payouts" },
    { title: "Wallet", subtitle: "Service wallet", icon: "wallet-outline", path: "/company-stack/berries-services/cleaning/admin/wallet" },
    { title: "Disputes", subtitle: "Service issues", icon: "alert-circle-outline", path: "/company-stack/berries-services/cleaning/admin/disputes" },
    { title: "Reports", subtitle: "Service analytics", icon: "chart-box-outline", path: "/company-stack/berries-services/cleaning/admin/reports" },
    { title: "Settings", subtitle: "Service setup", icon: "cog-outline", path: "/company-stack/berries-services/cleaning/admin/settings" },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.top}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color={DARK} />
        </Pressable>
        <View style={styles.topText}>
          <Text style={styles.title}>Cleaning Admin</Text>
          <Text style={styles.sub}>Cleaning providers, home and company jobs</Text>
        </View>
        <View style={styles.adminBadge}>
          <MaterialCommunityIcons name="shield-account-outline" size={18} color={BLUE} />
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Stats Row */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <MaterialCommunityIcons name="account-clock-outline" size={18} color={AMBER} />
            <Text style={styles.statValue}>{loadingCount ? "..." : pendingCount}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
          <View style={styles.statCard}>
            <MaterialCommunityIcons name="check-circle-outline" size={18} color={GREEN} />
            <Text style={styles.statValue}>Cleaning</Text>
            <Text style={styles.statLabel}>Service</Text>
          </View>
          <View style={styles.statCard}>
            <MaterialCommunityIcons name="office-building-outline" size={18} color={BLUE} />
            <Text style={styles.statValue}>Admin</Text>
            <Text style={styles.statLabel}>Role</Text>
          </View>
        </View>

        {/* Grid */}
        <View style={styles.section}>
          <View style={styles.grid}>
            {items.map((item) => (
              <Pressable key={item.title} style={styles.item} onPress={() => router.push(item.path as any)}>
                <View style={[styles.iconCircle, { borderColor: item.badgeColor || BLUE }]}>
                  <MaterialCommunityIcons name={item.icon} size={18} color={item.badgeColor || BLUE} />
                  {item.badge ? (
                    <View style={[styles.badge, { backgroundColor: item.badgeColor || AMBER }]}>
                      <Text style={styles.badgeText}>{item.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.itemText} numberOfLines={2}>{item.title}</Text>
                <Text style={styles.itemSub} numberOfLines={1}>{item.subtitle}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Info */}
        <View style={styles.infoSection}>
          <View style={styles.infoIcon}>
            <MaterialCommunityIcons name="view-dashboard-outline" size={18} color={BLUE} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>Admin Control</Text>
            <Text style={styles.infoText}>
              This administration reports to Berries Administration (owner). Approve providers, monitor jobs, check wallet activity, manage payouts, handle disputes and view service reports.
            </Text>
          </View>
        </View>

        {/* Tasks */}
        <View style={styles.quickSection}>
          <Text style={styles.quickTitle}>Daily Admin Tasks</Text>
          <View key={0} style={styles.taskRow}>
            <MaterialCommunityIcons name="check-decagram-outline" size={15} color={BLUE} />
            <Text style={styles.taskText}>Approve pending cleaning providers</Text>
          </View>
          <View key={1} style={styles.taskRow}>
            <MaterialCommunityIcons name="clipboard-text-outline" size={15} color={BLUE} />
            <Text style={styles.taskText}>Review ID documents</Text>
          </View>
          <View key={2} style={styles.taskRow}>
            <MaterialCommunityIcons name="map-marker-path" size={15} color={BLUE} />
            <Text style={styles.taskText}>Monitor active cleaning jobs</Text>
          </View>
          <View key={3} style={styles.taskRow}>
            <MaterialCommunityIcons name="cash-sync" size={15} color={BLUE} />
            <Text style={styles.taskText}>Check revenue and payouts</Text>
          </View>
          <View key={4} style={styles.taskRow}>
            <MaterialCommunityIcons name="alert-circle-outline" size={15} color={BLUE} />
            <Text style={styles.taskText}>Manage cleaning disputes</Text>
          </View>
        </View>

        <View style={{ height: 26 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f7fbff" },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingTop: 4, paddingBottom: 10, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" },
  topText: { flex: 1, marginLeft: 9 },
  title: { fontSize: 17, fontWeight: "900", color: DARK },
  sub: { marginTop: 1, fontSize: 10, color: MUTED, fontWeight: "600" },
  adminBadge: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" },
  scrollContent: { padding: 10 },
  statsRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  statCard: { flex: 1, backgroundColor: "#fff", borderRadius: 16, padding: 12, borderWidth: 1, borderColor: BORDER, alignItems: "center" },
  statValue: { fontSize: 15, fontWeight: "900", color: DARK, marginTop: 4 },
  statLabel: { fontSize: 9, color: MUTED, fontWeight: "800", marginTop: 2 },
  section: { backgroundColor: "#fff", borderRadius: 18, paddingTop: 12, paddingBottom: 8, paddingHorizontal: 4, borderWidth: 1, borderColor: BORDER },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  item: { width: "33.333%", minHeight: 88, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, paddingVertical: 8, position: "relative" },
  iconCircle: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff", borderWidth: 1.5 },
  badge: { position: "absolute", top: -4, right: -6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 9, fontWeight: "900", color: "#fff" },
  itemText: { marginTop: 6, fontSize: 9.5, lineHeight: 12, color: DARK, fontWeight: "800", textAlign: "center" },
  itemSub: { marginTop: 2, fontSize: 8, color: MUTED, fontWeight: "600", textAlign: "center" },
  infoSection: { marginTop: 10, backgroundColor: "#fff", paddingHorizontal: 12, paddingVertical: 12, borderRadius: 16, borderWidth: 1, borderColor: BORDER, flexDirection: "row", gap: 10 },
  infoIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" },
  infoTitle: { fontSize: 13, fontWeight: "900", color: DARK },
  infoText: { marginTop: 4, fontSize: 10, lineHeight: 15, color: MUTED, fontWeight: "600" },
  quickSection: { marginTop: 10, backgroundColor: "#fff", borderRadius: 16, padding: 12, borderWidth: 1, borderColor: BORDER },
  quickTitle: { fontSize: 13, fontWeight: "900", color: DARK, marginBottom: 8 },
  taskRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#eef4ff" },
  taskText: { flex: 1, fontSize: 10, lineHeight: 14, color: "#475569", fontWeight: "700" },
});
