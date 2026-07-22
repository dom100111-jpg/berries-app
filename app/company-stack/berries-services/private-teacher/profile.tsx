// app/company-stack/berries-services/private-teacher/profile.tsx
// STUDENT VIEW: Teacher public profile, subjects, reviews, request lesson

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { teacherService, type TeacherProfile, type TeacherSubject } from "../../../../src/services/TeacherService";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const AMBER = "#f59e0b";

export default function TeacherProfileScreen() {
  const { teacherId } = useLocalSearchParams<{ teacherId?: string }>();

  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [subjects, setSubjects] = useState<TeacherSubject[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!teacherId) return;
    try {
      setLoading(true);
      const [prof, subs] = await Promise.all([
        teacherService.getProfileById(teacherId),
        teacherService.getTeacherSubjects(teacherId),
      ]);
      if (prof) setProfile(prof);
      setSubjects(subs);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [teacherId]);

  useEffect(() => { load(); }, [load]);

  if (!teacherId) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}><Text style={s.emptyTitle}>No teacher ID provided.</Text></View>
      </SafeAreaView>
    );
  }
  if (loading) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}><ActivityIndicator size="large" color={BLUE} /></View>
      </SafeAreaView>
    );
  }
  if (!profile) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}>
          <MaterialCommunityIcons name="account-off" size={48} color={MUTED} />
          <Text style={s.emptyTitle}>Teacher not found</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>{profile.display_name || profile.full_name}</Text>
        <View style={s.backBtn} />
      </View>

      <ScrollView contentContainerStyle={s.body}>
        {/* Avatar & Name */}
        <View style={s.profileHero}>
          <View style={s.avatar}>
            <Text style={s.avatarText}>{(profile.display_name || profile.full_name).charAt(0).toUpperCase()}</Text>
          </View>
          <Text style={s.name}>{profile.display_name || profile.full_name}</Text>
          <Text style={s.bio}>{profile.bio || "No bio yet"}</Text>

          <View style={s.statsRow}>
            <View style={s.statItem}>
              <MaterialCommunityIcons name="star" size={18} color={AMBER} />
              <Text style={s.statValue}>{profile.rating?.toFixed(1) || "—"}</Text>
              <Text style={s.statLabel}>({profile.total_reviews} reviews)</Text>
            </View>
            <View style={s.statItem}>
              <MaterialCommunityIcons name="book-open-variant" size={18} color={BLUE} />
              <Text style={s.statValue}>{profile.total_lessons}</Text>
              <Text style={s.statLabel}>lessons</Text>
            </View>
          </View>

          {/* Verification */}
          <View style={[s.verifyBadge, { backgroundColor: profile.verification_status === "approved" ? GREEN + "20" : profile.verification_status === "pending" ? "#f59e0b20" : "#ef444420" }]}>
            <MaterialCommunityIcons
              name={profile.verification_status === "approved" ? "shield-check" : profile.verification_status === "pending" ? "clock-outline" : "close-circle"}
              size={16}
              color={profile.verification_status === "approved" ? GREEN : profile.verification_status === "pending" ? "#f59e0b" : "#ef4444"}
            />
            <Text style={[s.verifyText, { color: profile.verification_status === "approved" ? GREEN : profile.verification_status === "pending" ? "#f59e0b" : "#ef4444" }]}>
              {profile.verification_status?.replace(/_/g, " ").toUpperCase() || "PENDING"}
            </Text>
          </View>
        </View>

        {/* Subjects */}
        <Text style={s.sectionTitle}>Subjects & Rates</Text>
        <View style={s.subjectsCard}>
          {subjects.length === 0 && (
            <Text style={s.emptySubText}>No subjects listed.</Text>
          )}
          {subjects.map((sub) => (
            <View key={sub.id} style={s.subjectRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.subjectName}>{sub.subject}{sub.level ? ` • ${sub.level}` : ""}</Text>
              </View>
              <Text style={s.subjectPrice}>
                {sub.price_per_hour ? `${profile.currency} ${sub.price_per_hour}/hr` : `${profile.currency} ${profile.hourly_rate}/hr`}
              </Text>
            </View>
          ))}
        </View>

        {/* Teaching Modes */}
        <Text style={s.sectionTitle}>Teaching Modes</Text>
        <View style={s.modesRow}>
          <View style={[s.modeItem, profile.accepts_online && s.modeItemActive]}>
            <MaterialCommunityIcons name="laptop" size={18} color={profile.accepts_online ? GREEN : MUTED} />
            <Text style={[s.modeText, profile.accepts_online && s.modeTextActive]}>Online</Text>
          </View>
          <View style={[s.modeItem, profile.accepts_in_person && s.modeItemActive]}>
            <MaterialCommunityIcons name="map-marker" size={18} color={profile.accepts_in_person ? GREEN : MUTED} />
            <Text style={[s.modeText, profile.accepts_in_person && s.modeTextActive]}>In Person</Text>
          </View>
        </View>

        {/* Languages */}
        {profile.languages && profile.languages.length > 0 && (
          <>
            <Text style={s.sectionTitle}>Languages</Text>
            <View style={s.chipRow}>
              {profile.languages.map((lang) => (
                <View key={lang} style={s.chip}>
                  <Text style={s.chipText}>{lang}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {/* Request button */}
        <Pressable
          style={s.requestBtn}
          onPress={() => router.push({
            pathname: "/company-stack/berries-services/private-teacher/request" as any,
            params: {
              teacherId: profile.id,
              subject: subjects[0]?.subject || "",
              level: subjects[0]?.level || "",
            },
          })}
        >
          <MaterialCommunityIcons name="send" size={20} color="#fff" />
          <Text style={s.requestBtnText}>Request a Lesson</Text>
        </Pressable>

        <View style={{ height: 60 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 30 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  body: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 30 },

  profileHero: { alignItems: "center", marginBottom: 20 },
  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  avatarText: { color: "#fff", fontSize: 32, fontWeight: "900" },
  name: { fontSize: 20, fontWeight: "900", color: TEXT, marginBottom: 4 },
  bio: { fontSize: 13, fontWeight: "600", color: MUTED, textAlign: "center", paddingHorizontal: 20, marginBottom: 12 },

  statsRow: { flexDirection: "row", gap: 24, marginBottom: 12 },
  statItem: { alignItems: "center" },
  statValue: { fontSize: 16, fontWeight: "900", color: TEXT, marginTop: 2 },
  statLabel: { fontSize: 10, fontWeight: "700", color: MUTED },

  verifyBadge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  verifyText: { fontSize: 11, fontWeight: "900" },

  sectionTitle: { fontSize: 13, fontWeight: "900", color: TEXT, marginTop: 18, marginBottom: 8 },
  subjectsCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 14 },
  emptySubText: { fontSize: 11, fontWeight: "700", color: MUTED, textAlign: "center", paddingVertical: 12 },
  subjectRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#f1f5f9" },
  subjectName: { fontSize: 13, fontWeight: "800", color: TEXT },
  subjectPrice: { fontSize: 12, fontWeight: "800", color: BLUE },

  modesRow: { flexDirection: "row", gap: 8 },
  modeItem: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff" },
  modeItemActive: { borderColor: GREEN, backgroundColor: GREEN + "10" },
  modeText: { fontSize: 13, fontWeight: "800", color: MUTED },
  modeTextActive: { color: GREEN },

  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: "#eff6ff" },
  chipText: { fontSize: 11, fontWeight: "800", color: BLUE },

  requestBtn: { marginTop: 24, minHeight: 52, borderRadius: 999, backgroundColor: BLUE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  requestBtnText: { color: "#fff", fontSize: 16, fontWeight: "900" },
  emptyTitle: { fontSize: 16, fontWeight: "900", color: TEXT, textAlign: "center", marginTop: 14 },
});
