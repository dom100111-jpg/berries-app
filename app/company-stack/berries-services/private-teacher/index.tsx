// app/company-stack/berries-services/private-teacher/index.tsx
// PRIVATE TEACHER HUB - create requests, view active tracking

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { teacherService, type TeacherRequestRow } from "../../../../src/services/TeacherService";
import { getPhaseLabel, normalizeTeacherPhase, type TeacherPhase } from "../../../../src/services/TeacherStateEngine";
import { useFocusEffect } from "@react-navigation/native";
import { useTeacherPortalAccess } from "../../../../src/hooks/useProviderPortalAccess";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const RED = "#ef4444";
const AMBER = "#f59e0b";

const LESSON_MODES = ["online", "in_person"] as const;
const LESSON_TYPES = ["one_on_one", "group"] as const;
const BUDGET_OPTIONS = [10, 25, 50, 75, 100, 150, 200, 300];

function statusColor(phase: TeacherPhase): string {
  const m: Record<string, string> = {
    open: AMBER, accepted: BLUE, scheduled: BLUE,
    classroom_ready: GREEN, in_progress: GREEN,
    completed: "#6366f1", cancelled: RED,
    expired: "#9ca3af", disputed: "#f97316",
  };
  return m[phase] || "#9ca3af";
}

export default function TeacherHubScreen() {
  const teacherAccess = useTeacherPortalAccess();
  const [redirectingTeacher, setRedirectingTeacher] = useState(false);
  const [requests, setRequests] = useState<TeacherRequestRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState("");
  const [description, setDescription] = useState("");
  const [lessonMode, setLessonMode] = useState<string>("online");
  const [lessonType, setLessonType] = useState<string>("one_on_one");
  const [budget, setBudget] = useState(50);
  const [submitting, setSubmitting] = useState(false);

  const loadRequests = useCallback(async () => {
    try {
      const data = await teacherService.getMyRequests();
      setRequests(data);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (teacherAccess.loading || !teacherAccess.approved || redirectingTeacher) return;
    setRedirectingTeacher(true);
    router.replace("/company-stack/berries-services/private-teacher/teacher" as any);
  }, [redirectingTeacher, teacherAccess.approved, teacherAccess.loading]);

  useFocusEffect(useCallback(() => {
    if (!teacherAccess.approved) loadRequests();
  }, [loadRequests, teacherAccess.approved]));

  const submitRequest = useCallback(async () => {
    if (!subject.trim() || submitting) return;
    try {
      setSubmitting(true);
      const created = await teacherService.createRequest({
        subject: subject.trim(),
        level: level.trim() || undefined,
        description: description.trim() || undefined,
        lesson_mode: lessonMode,
        lesson_type: lessonType,
        budget,
      });
      Alert.alert("Request sent!", "Teachers can now see your request.", [
        { text: "OK", onPress: () => {
          setShowForm(false);
          setSubject("");
          setLevel("");
          setDescription("");
          loadRequests();
        }},
      ]);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not create request.");
    } finally {
      setSubmitting(false);
    }
  }, [subject, level, description, lessonMode, lessonType, budget, submitting, loadRequests]);

  const renderRequest = ({ item }: { item: TeacherRequestRow }) => {
    const phase = normalizeTeacherPhase(item.status);
    return (
      <Pressable
        style={styles.requestCard}
        onPress={() => router.push(("/company-stack/berries-services/private-teacher/tracking?requestId=" + item.id) as any)}
      >
        <View style={styles.requestHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.requestSubject} numberOfLines={1}>{item.subject}{item.level ? (" " + item.level) : ""}</Text>
            <Text style={styles.requestMeta}>
              {item.lesson_mode === "online" ? "Online" : "In Person"} {String.fromCharCode(183)} {item.lesson_type === "one_on_one" ? "1-on-1" : "Group"}
              {item.budget ? (" " + item.currency + " " + item.budget) : ""}
            </Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusColor(phase) + "20" }]}>
            <MaterialCommunityIcons name="circle" size={7} color={statusColor(phase)} />
            <Text style={[styles.statusText, { color: statusColor(phase) }]}>{getPhaseLabel(phase)}</Text>
          </View>
        </View>
        {item.description ? (
          <Text style={styles.requestDesc} numberOfLines={2}>{item.description}</Text>
        ) : null}
        <Text style={styles.requestDate}>{new Date(item.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</Text>
      </Pressable>
    );
  };

  if (teacherAccess.loading || redirectingTeacher) {
    return <SafeAreaView style={styles.safe}><View style={styles.center}><ActivityIndicator size="large" color={BLUE} /><Text style={styles.emptySub}>{redirectingTeacher ? "Opening teacher dashboard…" : "Checking account…"}</Text></View></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Private Teacher</Text>
          <Text style={styles.headerSub}>Find and book expert teachers</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable style={styles.searchBtn} onPress={() => router.push("/company-stack/berries-services/private-teacher/search" as any)}>
            <MaterialCommunityIcons name="account-search" size={22} color={BLUE} />
          </Pressable>
          <Pressable style={styles.addBtn} onPress={() => setShowForm((p) => !p)}>
            <MaterialCommunityIcons name={showForm ? "close" : "plus"} size={22} color="#fff" />
          </Pressable>
        </View>
      </View>

      <View style={styles.learningActions}>
        <Pressable style={styles.learningButton} onPress={() => router.push("/company-stack/berries-services/private-teacher/learning" as any)}>
          <MaterialCommunityIcons name="school-outline" size={20} color={BLUE} />
          <View style={{ flex: 1 }}>
            <Text style={styles.learningTitle}>My Learning</Text>
            <Text style={styles.learningSub}>Homework, assessments, grades and progress</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={20} color={MUTED} />
        </Pressable>
        <Pressable style={styles.parentAccessButton} onPress={() => router.push("/company-stack/berries-services/private-teacher/parent-learning" as any)}>
          <MaterialCommunityIcons name="account-child-outline" size={20} color={BLUE} />
        </Pressable>
      </View>

      {showForm && (
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView style={styles.formCard} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.formTitle}>New Lesson Request</Text>

            <Text style={styles.inputLabel}>Subject *</Text>
            <TextInput style={styles.input} placeholder="e.g. Mathematics, Piano, Spanish" placeholderTextColor="#94a3b8" value={subject} onChangeText={setSubject} />

            <Text style={styles.inputLabel}>Level</Text>
            <TextInput style={styles.input} placeholder="e.g. Beginner, Intermediate, Advanced" placeholderTextColor="#94a3b8" value={level} onChangeText={setLevel} />

            <Text style={styles.inputLabel}>Description</Text>
            <TextInput style={[styles.input, styles.multiline]} placeholder="What do you want to learn?" placeholderTextColor="#94a3b8" value={description} onChangeText={setDescription} multiline textAlignVertical="top" />

            <Text style={styles.inputLabel}>Mode</Text>
            <View style={styles.chipRow}>
              {LESSON_MODES.map((m) => (
                <Pressable key={m} style={[styles.chip, lessonMode === m && styles.chipActive]} onPress={() => setLessonMode(m)}>
                  <MaterialCommunityIcons name={m === "online" ? "laptop" : "map-marker"} size={14} color={lessonMode === m ? "#fff" : BLUE} />
                  <Text style={[styles.chipText, lessonMode === m && styles.chipTextActive]}>{m === "online" ? "Online" : "In Person"}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.inputLabel}>Type</Text>
            <View style={styles.chipRow}>
              {LESSON_TYPES.map((t) => (
                <Pressable key={t} style={[styles.chip, lessonType === t && styles.chipActive]} onPress={() => setLessonType(t)}>
                  <MaterialCommunityIcons name={t === "one_on_one" ? "account" : "account-group"} size={14} color={lessonType === t ? "#fff" : BLUE} />
                  <Text style={[styles.chipText, lessonType === t && styles.chipTextActive]}>{t === "one_on_one" ? "1-on-1" : "Group"}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.inputLabel}>Budget (USD)</Text>
            <View style={styles.chipRow}>
              {BUDGET_OPTIONS.map((b) => (
                <Pressable key={b} style={[styles.chipSmall, budget === b && styles.chipActive]} onPress={() => setBudget(b)}>
                  <Text style={[styles.chipSmallText, budget === b && styles.chipTextActive]}>{"$" + b}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable style={[styles.submitBtn, submitting && { opacity: 0.55 }]} onPress={submitRequest} disabled={submitting || !subject.trim()}>
              {submitting ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.submitText}>Submit Request</Text>}
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <View style={styles.listHeader}>
        <Text style={styles.sectionTitle}>My Requests</Text>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={BLUE} /></View>
      ) : requests.length === 0 ? (
        <View style={styles.center}>
          <MaterialCommunityIcons name="book-open-outline" size={56} color={MUTED} />
          <Text style={styles.emptyTitle}>No requests yet</Text>
          <Text style={styles.emptySub}>Tap + to find a teacher</Text>
        </View>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={renderRequest}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 30 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: Platform.OS === "ios" ? 0 : 12, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: BORDER },
  headerTitle: { fontSize: 22, fontWeight: "900", color: TEXT },
  headerSub: { fontSize: 12, fontWeight: "700", color: MUTED, marginTop: 2 },
  addBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  learningActions: { flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingTop: 12 },
  learningButton: { flex: 1, minHeight: 58, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 13 },
  learningTitle: { fontSize: 12, fontWeight: "900", color: TEXT },
  learningSub: { fontSize: 9.5, fontWeight: "700", color: MUTED, marginTop: 2 },
  parentAccessButton: { width: 58, minHeight: 58, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  searchBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },

  formCard: { maxHeight: 520, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: BORDER },
  formTitle: { fontSize: 16, fontWeight: "900", color: TEXT, marginBottom: 14 },
  inputLabel: { fontSize: 11, fontWeight: "900", color: TEXT, marginBottom: 5, marginTop: 8 },
  input: { borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#f8fbff", paddingHorizontal: 14, paddingVertical: 10, fontSize: 13, fontWeight: "700", color: TEXT },
  multiline: { minHeight: 70, textAlignVertical: "top" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff" },
  chipActive: { backgroundColor: BLUE, borderColor: BLUE },
  chipText: { fontSize: 12, fontWeight: "800", color: BLUE },
  chipTextActive: { color: "#fff" },
  chipSmall: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff" },
  chipSmallText: { fontSize: 11, fontWeight: "800", color: TEXT },
  submitBtn: { marginTop: 16, minHeight: 48, borderRadius: 999, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  submitText: { color: "#fff", fontSize: 14, fontWeight: "900" },

  listHeader: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 },
  sectionTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  list: { paddingHorizontal: 16, paddingBottom: 40 },
  requestCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 10 },
  requestHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  requestSubject: { fontSize: 14, fontWeight: "900", color: TEXT },
  requestMeta: { fontSize: 11, fontWeight: "700", color: MUTED, marginTop: 3 },
  statusBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  statusText: { fontSize: 9, fontWeight: "900" },
  requestDesc: { fontSize: 11, fontWeight: "700", color: MUTED, marginTop: 8, lineHeight: 16 },
  requestDate: { fontSize: 10, fontWeight: "600", color: MUTED, marginTop: 8, textAlign: "right" },
  emptyTitle: { fontSize: 16, fontWeight: "900", color: TEXT, marginTop: 14 },
  emptySub: { fontSize: 13, fontWeight: "600", color: MUTED, marginTop: 6 },
});
