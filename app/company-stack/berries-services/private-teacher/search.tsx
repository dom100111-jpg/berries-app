// app/company-stack/berries-services/private-teacher/search.tsx
// STUDENT: Search/filter teachers by subject, level, location

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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

const SUBJECTS = [
  "Mathematics", "English", "Science", "Chinese", "Computer",
  "Music", "Art", "History", "Geography", "Physics", "Chemistry",
  "Biology", "Exam Prep", "Kindergarten", "Primary", "High School", "University",
];

const LEVELS = ["Beginner", "Intermediate", "Advanced", "Kindergarten", "Primary", "High School", "University", "Any"];

function TeacherCard({ teacher, subjects, onPress }: { teacher: TeacherProfile; subjects: TeacherSubject[]; onPress: () => void }) {
  return (
    <Pressable style={s.card} onPress={onPress}>
      <View style={s.cardTop}>
        <View style={s.avatarWrap}>
          {teacher.avatar_url ? (
            <View style={[s.avatar, { backgroundColor: BLUE }]}><Text style={s.avatarText}>{(teacher.display_name || teacher.full_name).charAt(0).toUpperCase()}</Text></View>
          ) : (
            <View style={[s.avatar, { backgroundColor: BLUE }]}><Text style={s.avatarText}>{(teacher.display_name || teacher.full_name).charAt(0).toUpperCase()}</Text></View>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.name} numberOfLines={1}>{teacher.display_name || teacher.full_name}</Text>
          <View style={s.subjectsRow}>
            {subjects.slice(0, 3).map((sub) => (
              <View key={sub.id} style={s.subjectTag}>
                <Text style={s.subjectTagText}>{sub.subject}{sub.level ? ` • ${sub.level}` : ""}</Text>
              </View>
            ))}
            {subjects.length > 3 && <Text style={s.moreTag}>+{subjects.length - 3}</Text>}
          </View>
        </View>
        <View style={s.ratingBadge}>
          <MaterialCommunityIcons name="star" size={14} color={AMBER} />
          <Text style={s.ratingText}>{teacher.rating?.toFixed(1) || "—"}</Text>
        </View>
      </View>

      <View style={s.cardBottom}>
        <View style={s.infoRow}>
          <MaterialCommunityIcons name="book-open-variant" size={14} color={MUTED} />
          <Text style={s.infoText}>{teacher.total_lessons} lessons</Text>
        </View>
        <View style={s.infoRow}>
          <MaterialCommunityIcons name="currency-usd" size={14} color={MUTED} />
          <Text style={s.infoText}>{teacher.currency} {teacher.hourly_rate}/hr</Text>
        </View>
        <View style={s.infoRow}>
          <MaterialCommunityIcons name={teacher.accepts_online ? "laptop" : "map-marker"} size={14} color={MUTED} />
          <Text style={s.infoText}>{teacher.accepts_online ? "Online" : "In Person"}</Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function TeacherSearchScreen() {
  const [teachers, setTeachers] = useState<TeacherProfile[]>([]);
  const [subjectsMap, setSubjectsMap] = useState<Record<string, TeacherSubject[]>>({});
  const [loading, setLoading] = useState(false);
  const [searchSubject, setSearchSubject] = useState("");
  const [searchLevel, setSearchLevel] = useState("");

  const loadTeachers = useCallback(async () => {
    try {
      setLoading(true);
      const results = await teacherService.searchTeachers({
        subject: searchSubject.trim() || undefined,
        level: searchLevel.trim() || undefined,
      });

      // Deduplicate by id
      const seen = new Set<string>();
      const unique = results.filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      });
      setTeachers(unique);

      // Fetch subjects for each teacher
      const map: Record<string, TeacherSubject[]> = {};
      await Promise.all(unique.map(async (t) => {
        try { map[t.id] = await teacherService.getTeacherSubjects(t.id); }
        catch { map[t.id] = []; }
      }));
      setSubjectsMap(map);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [searchSubject, searchLevel]);

  useEffect(() => { loadTeachers(); }, [loadTeachers]);

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>Find a Teacher</Text>
        <View style={s.backBtn} />
      </View>

      {/* Filters */}
      <View style={s.filterBar}>
        <Text style={s.filterLabel}>Subject</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipScroll}>
          <Pressable style={[s.chip, !searchSubject && s.chipActive]} onPress={() => setSearchSubject("")}>
            <Text style={[s.chipText, !searchSubject && s.chipTextActive]}>All</Text>
          </Pressable>
          {SUBJECTS.map((sub) => (
            <Pressable key={sub} style={[s.chip, searchSubject === sub && s.chipActive]} onPress={() => setSearchSubject(searchSubject === sub ? "" : sub)}>
              <Text style={[s.chipText, searchSubject === sub && s.chipTextActive]}>{sub}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Text style={[s.filterLabel, { marginTop: 8 }]}>Level</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipScroll}>
          <Pressable style={[s.chip, !searchLevel && s.chipActive]} onPress={() => setSearchLevel("")}>
            <Text style={[s.chipText, !searchLevel && s.chipTextActive]}>Any</Text>
          </Pressable>
          {LEVELS.map((lvl) => (
            <Pressable key={lvl} style={[s.chip, searchLevel === lvl && s.chipActive]} onPress={() => setSearchLevel(searchLevel === lvl ? "" : lvl)}>
              <Text style={[s.chipText, searchLevel === lvl && s.chipTextActive]}>{lvl}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* Results */}
      {loading ? (
        <View style={s.center}><ActivityIndicator size="large" color={BLUE} /></View>
      ) : (
        <ScrollView contentContainerStyle={s.list}>
          {teachers.length === 0 && (
            <View style={s.empty}>
              <MaterialCommunityIcons name="account-search" size={48} color="#cbd5e1" />
              <Text style={s.emptyTitle}>No teachers found</Text>
              <Text style={s.emptySub}>Try adjusting your filters or post a request instead.</Text>
            </View>
          )}
          {teachers.map((t) => (
            <TeacherCard
              key={t.id}
              teacher={t}
              subjects={subjectsMap[t.id] || []}
              onPress={() => router.push(`/company-stack/berries-services/private-teacher/profile?teacherId=${t.id}` as any)}
            />
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10,
    borderBottomWidth: 1, borderBottomColor: BORDER,
  },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },

  filterBar: { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  filterLabel: { fontSize: 11, fontWeight: "900", color: MUTED, marginBottom: 6, textTransform: "uppercase", letterSpacing: 1 },
  chipScroll: { gap: 8, paddingRight: 14 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999,
    borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff",
  },
  chipActive: { backgroundColor: BLUE, borderColor: BLUE },
  chipText: { fontSize: 11, fontWeight: "800", color: TEXT },
  chipTextActive: { color: "#fff" },

  list: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 40 },
  card: {
    backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER,
    padding: 14, marginBottom: 10,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  avatarWrap: {},
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontSize: 18, fontWeight: "900" },
  name: { fontSize: 15, fontWeight: "900", color: TEXT },
  subjectsRow: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 4 },
  subjectTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: "#eff6ff" },
  subjectTagText: { fontSize: 10, fontWeight: "800", color: BLUE },
  moreTag: { fontSize: 10, fontWeight: "800", color: MUTED, marginLeft: 2 },
  ratingBadge: { flexDirection: "row", alignItems: "center", gap: 3 },
  ratingText: { fontSize: 13, fontWeight: "900", color: TEXT },

  cardBottom: { flexDirection: "row", gap: 16, borderTopWidth: 1, borderTopColor: BORDER, paddingTop: 10 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  infoText: { fontSize: 11, fontWeight: "700", color: MUTED },

  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 60 },
  emptyTitle: { marginTop: 14, fontSize: 16, fontWeight: "900", color: TEXT },
  emptySub: { marginTop: 6, fontSize: 12, fontWeight: "700", color: MUTED, textAlign: "center", paddingHorizontal: 30 },
});
