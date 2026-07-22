import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  teacherLearningService,
  type AdminLearningDashboard,
  type GuardianLink,
} from "../../../../../src/services/TeacherLearningService";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const AMBER = "#f59e0b";
const RED = "#ef4444";
const BG = "#f7fbff";

export default function PrivateTeacherLearningAdminScreen() {
  const [dashboard, setDashboard] = useState<AdminLearningDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true); else setLoading(true);
      setDashboard(await teacherLearningService.getAdminDashboard());
    } catch (error: any) {
      Alert.alert("Learning administration", error?.message || "Could not load Sprint 5 administration.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setGroupActive = useCallback(async (groupId: string, active: boolean) => {
    try {
      setBusy(`group-${groupId}`);
      await teacherLearningService.setGroupActive(groupId, active);
      await load(true);
    } catch (error: any) {
      Alert.alert("Class status", error?.message || "Could not update this class.");
    } finally {
      setBusy(null);
    }
  }, [load]);

  const setGuardianStatus = useCallback(async (link: GuardianLink, status: GuardianLink["status"]) => {
    try {
      setBusy(`guardian-${link.id}`);
      await teacherLearningService.setGuardianLinkStatus(link.id, status);
      await load(true);
    } catch (error: any) {
      Alert.alert("Guardian access", error?.message || "Could not update guardian access.");
    } finally {
      setBusy(null);
    }
  }, [load]);

  if (loading) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={s.loadingText}>Loading learning administration…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const counts = dashboard?.counts;

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.headerButton} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={25} color={TEXT} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle}>Learning Administration</Text>
          <Text style={s.headerSubtitle}>Schools, classes, guardians and academic activity</Text>
        </View>
        <Pressable style={s.headerButton} onPress={() => load(true)}>
          <MaterialCommunityIcons name="refresh" size={22} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={BLUE} />}
      >
        <View style={s.statsGrid}>
          {[
            ["clipboard-text-outline", counts?.assignments || 0, "Homework"],
            ["clipboard-check-outline", counts?.assessments || 0, "Assessments"],
            ["chart-box-outline", counts?.gradebook_entries || 0, "Grades"],
            ["account-child-outline", counts?.active_guardians || 0, "Guardians"],
            ["office-building-outline", counts?.organizations || 0, "Schools"],
            ["google-classroom", counts?.active_groups || 0, "Classes"],
          ].map(([icon, value, label]) => (
            <View key={String(label)} style={s.statCard}>
              <MaterialCommunityIcons name={icon as any} size={19} color={BLUE} />
              <Text style={s.statValue}>{String(value)}</Text>
              <Text style={s.statLabel}>{String(label)}</Text>
            </View>
          ))}
        </View>

        <Text style={s.sectionTitle}>Schools and academies</Text>
        {!dashboard?.organizations.length ? <Text style={s.empty}>No learning organizations have been created.</Text> : null}
        {dashboard?.organizations.map((organization) => (
          <View key={organization.id} style={s.card}>
            <View style={s.cardTop}>
              <View style={{ flex: 1 }}>
                <Text style={s.cardTitle}>{organization.name}</Text>
                <Text style={s.meta}>{organization.organization_type.replace("_", " ")} • {organization.city || "No city set"}</Text>
              </View>
              <MaterialCommunityIcons name="office-building-outline" size={22} color={BLUE} />
            </View>
            <Text style={s.bodyText}>{organization.member_count} member{organization.member_count === 1 ? "" : "s"} • {organization.group_count} class{organization.group_count === 1 ? "" : "es"}</Text>
          </View>
        ))}

        <Text style={s.sectionTitle}>Learning classes</Text>
        {!dashboard?.groups.length ? <Text style={s.empty}>No classes have been created.</Text> : null}
        {dashboard?.groups.map((group) => (
          <View key={group.id} style={s.card}>
            <View style={s.cardTop}>
              <View style={{ flex: 1 }}>
                <Text style={s.cardTitle}>{group.name}</Text>
                <Text style={s.meta}>{group.teacher_name} • {group.school_name || "Independent"} • {group.subject || "General"}</Text>
              </View>
              <View style={[s.statusBadge, { backgroundColor: group.active ? "#ecfdf5" : "#fef2f2" }]}>
                <Text style={[s.statusBadgeText, { color: group.active ? GREEN : RED }]}>{group.active ? "ACTIVE" : "PAUSED"}</Text>
              </View>
            </View>
            <Text style={s.bodyText}>{group.member_count} active student{group.member_count === 1 ? "" : "s"}</Text>
            <Pressable
              style={[s.actionButton, busy === `group-${group.id}` && s.disabled]}
              onPress={() => setGroupActive(group.id, !group.active)}
              disabled={busy === `group-${group.id}`}
            >
              {busy === `group-${group.id}` ? <ActivityIndicator color={BLUE} size="small" /> : <MaterialCommunityIcons name={group.active ? "pause-circle-outline" : "play-circle-outline"} size={18} color={BLUE} />}
              <Text style={s.actionText}>{group.active ? "Pause Class" : "Reactivate Class"}</Text>
            </Pressable>
          </View>
        ))}

        <Text style={s.sectionTitle}>Guardian access</Text>
        {!dashboard?.guardian_links.length ? <Text style={s.empty}>No guardian invitations or links.</Text> : null}
        {dashboard?.guardian_links.map((link) => (
          <View key={link.id} style={s.card}>
            <View style={s.cardTop}>
              <View style={{ flex: 1 }}>
                <Text style={s.cardTitle}>{link.student_name || "Student"}</Text>
                <Text style={s.meta}>{link.guardian_email || link.relationship} • {link.relationship}</Text>
              </View>
              <Text style={s.code}>{link.invite_code}</Text>
            </View>
            <View style={s.statusRow}>
              <View style={[s.statusBadge, { backgroundColor: link.status === "active" ? "#ecfdf5" : link.status === "pending" ? "#fffbeb" : "#fef2f2" }]}>
                <Text style={[s.statusBadgeText, { color: link.status === "active" ? GREEN : link.status === "pending" ? AMBER : RED }]}>{link.status.toUpperCase()}</Text>
              </View>
              {link.status === "active" ? (
                <Pressable
                  style={[s.smallAction, busy === `guardian-${link.id}` && s.disabled]}
                  onPress={() => setGuardianStatus(link, "revoked")}
                  disabled={busy === `guardian-${link.id}`}
                >
                  <Text style={s.revokeText}>Revoke</Text>
                </Pressable>
              ) : link.status === "revoked" ? (
                <Pressable
                  style={[s.smallAction, busy === `guardian-${link.id}` && s.disabled]}
                  onPress={() => setGuardianStatus(link, "active")}
                  disabled={busy === `guardian-${link.id}`}
                >
                  <Text style={s.restoreText}>Restore</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}

        <View style={s.infoCard}>
          <MaterialCommunityIcons name="shield-check-outline" size={22} color={BLUE} />
          <View style={{ flex: 1 }}>
            <Text style={s.infoTitle}>Administration boundaries</Text>
            <Text style={s.infoText}>Teachers create academic content and grades. Administrators monitor the ecosystem, pause classes and revoke unsafe guardian access without changing a student's academic record.</Text>
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  loadingText: { fontSize: 12, fontWeight: "700", color: MUTED },
  header: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, borderBottomWidth: 1, borderBottomColor: BORDER, backgroundColor: "#fff" },
  headerButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  headerSubtitle: { fontSize: 10, fontWeight: "700", color: MUTED, marginTop: 2 },
  body: { padding: 12, paddingBottom: 40 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  statCard: { width: "31%", minHeight: 88, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  statValue: { fontSize: 19, fontWeight: "900", color: TEXT, marginTop: 4 },
  statLabel: { fontSize: 9, fontWeight: "800", color: MUTED, marginTop: 2 },
  sectionTitle: { fontSize: 14, fontWeight: "900", color: TEXT, marginTop: 4, marginBottom: 8 },
  card: { borderRadius: 17, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", padding: 13, marginBottom: 9 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  cardTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  meta: { fontSize: 9.5, lineHeight: 14, fontWeight: "700", color: MUTED, marginTop: 3, textTransform: "capitalize" },
  bodyText: { fontSize: 11, lineHeight: 17, fontWeight: "600", color: TEXT, marginTop: 7 },
  statusBadge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6 },
  statusBadgeText: { fontSize: 8.5, fontWeight: "900" },
  actionButton: { minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: BORDER, backgroundColor: "#f8fbff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10 },
  actionText: { fontSize: 10.5, fontWeight: "900", color: BLUE },
  disabled: { opacity: 0.55 },
  code: { fontSize: 13, fontWeight: "900", color: BLUE, letterSpacing: 1 },
  statusRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 9 },
  smallAction: { minHeight: 34, minWidth: 76, borderRadius: 999, borderWidth: 1, borderColor: BORDER, alignItems: "center", justifyContent: "center" },
  revokeText: { fontSize: 10, fontWeight: "900", color: RED },
  restoreText: { fontSize: 10, fontWeight: "900", color: GREEN },
  empty: { padding: 18, textAlign: "center", fontSize: 11, lineHeight: 17, fontWeight: "700", color: MUTED },
  infoCard: { flexDirection: "row", gap: 10, borderRadius: 17, borderWidth: 1, borderColor: BORDER, backgroundColor: "#eff6ff", padding: 14, marginTop: 12 },
  infoTitle: { fontSize: 12, fontWeight: "900", color: TEXT },
  infoText: { fontSize: 10, lineHeight: 16, fontWeight: "700", color: MUTED, marginTop: 3 },
});
