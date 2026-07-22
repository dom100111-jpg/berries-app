// app/company-stack/berries-services/private-teacher/request.tsx
// STUDENT: Post a lesson request

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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

import { teacherService } from "../../../../src/services/TeacherService";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";

const SUBJECTS = [
  "Mathematics", "English", "Science", "Chinese", "Computer",
  "Music", "Art", "History", "Geography", "Physics", "Chemistry",
  "Biology", "Exam Prep", "Kindergarten", "Primary", "High School", "University",
];

const LEVELS = [
  "Beginner", "Intermediate", "Advanced", "Kindergarten", "Primary",
  "High School", "University", "Exam Prep", "Adult", "Any",
];

const MODES = [
  { value: "online", label: "Online Only", icon: "laptop" },
  { value: "in_person", label: "In Person", icon: "map-marker" },
  { value: "hybrid", label: "Hybrid", icon: "sync" },
];

const TYPES = [
  { value: "one_on_one", label: "One-on-One", icon: "account" },
  { value: "group", label: "Group", icon: "account-group" },
];

export default function TeacherRequestScreen() {
  const params = useLocalSearchParams<{ teacherId?: string; subject?: string; level?: string }>();
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState("");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState("online");
  const [lessonType, setLessonType] = useState("one_on_one");
  const [preferredStart, setPreferredStart] = useState("");
  const [preferredEnd, setPreferredEnd] = useState("");
  const [address, setAddress] = useState("");
  const [budget, setBudget] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (params.subject && !subject) setSubject(String(params.subject));
    if (params.level && !level) setLevel(String(params.level));
  }, [level, params.level, params.subject, subject]);

  const handleSubmit = async () => {
    if (!subject.trim()) { Alert.alert("Required", "Please select a subject."); return; }
    try {
      setSubmitting(true);
      await teacherService.createRequest({
        subject: subject.trim(),
        level: level.trim() || undefined,
        description: description.trim() || undefined,
        lesson_mode: mode,
        lesson_type: lessonType,
        preferred_start: preferredStart.trim() || undefined,
        preferred_end: preferredEnd.trim() || undefined,
        address: mode !== "online" ? address.trim() || undefined : undefined,
        budget: budget.trim() ? parseFloat(budget) : undefined,
        requested_teacher_id: params.teacherId ? String(params.teacherId) : undefined,
      });
      Alert.alert("Posted!", params.teacherId ? "Your request was sent to this teacher." : "Matching teachers can now see your request.", [
        { text: "OK", onPress: () => router.back() },
      ]);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not post request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>Post Lesson Request</Text>
        <View style={s.backBtn} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {/* Subject */}
          <Text style={s.label}>Subject *</Text>
          <View style={s.chipRow}>
            {SUBJECTS.map((sub) => (
              <Pressable key={sub} style={[s.chip, subject === sub && s.chipActive]} onPress={() => setSubject(sub === subject ? "" : sub)}>
                <Text style={[s.chipText, subject === sub && s.chipTextActive]}>{sub}</Text>
              </Pressable>
            ))}
          </View>

          {/* Level */}
          <Text style={s.label}>Level</Text>
          <View style={s.chipRow}>
            {LEVELS.map((lvl) => (
              <Pressable key={lvl} style={[s.chip, level === lvl && s.chipActive]} onPress={() => setLevel(lvl === level ? "" : lvl)}>
                <Text style={[s.chipText, level === lvl && s.chipTextActive]}>{lvl}</Text>
              </Pressable>
            ))}
          </View>

          {/* Lesson Mode */}
          <Text style={s.label}>Lesson Mode</Text>
          <View style={s.optionRow}>
            {MODES.map((m) => (
              <Pressable key={m.value} style={[s.option, mode === m.value && s.optionActive]} onPress={() => setMode(m.value)}>
                <MaterialCommunityIcons name={m.icon as any} size={18} color={mode === m.value ? "#fff" : BLUE} />
                <Text style={[s.optionText, mode === m.value && s.optionTextActive]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>

          {/* Lesson Type */}
          <Text style={s.label}>Lesson Type</Text>
          <View style={s.optionRow}>
            {TYPES.map((t) => (
              <Pressable key={t.value} style={[s.option, lessonType === t.value && s.optionActive]} onPress={() => setLessonType(t.value)}>
                <MaterialCommunityIcons name={t.icon as any} size={18} color={lessonType === t.value ? "#fff" : BLUE} />
                <Text style={[s.optionText, lessonType === t.value && s.optionTextActive]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>

          {/* Date/Time */}
          <Text style={s.label}>Preferred Start (optional)</Text>
          <TextInput
            style={s.input}
            placeholder="e.g. 2025-07-10 14:00"
            placeholderTextColor="#94a3b8"
            value={preferredStart}
            onChangeText={setPreferredStart}
          />
          <Text style={s.label}>Preferred End (optional)</Text>
          <TextInput
            style={s.input}
            placeholder="e.g. 2025-07-10 15:30"
            placeholderTextColor="#94a3b8"
            value={preferredEnd}
            onChangeText={setPreferredEnd}
          />

          {/* Address for in-person */}
          {mode !== "online" && (
            <>
              <Text style={s.label}>Address</Text>
              <TextInput
                style={s.input}
                placeholder="Your address or meeting point"
                placeholderTextColor="#94a3b8"
                value={address}
                onChangeText={setAddress}
              />
            </>
          )}

          {/* Budget */}
          <Text style={s.label}>Your Budget (optional)</Text>
          <TextInput
            style={s.input}
            placeholder="e.g. 500"
            placeholderTextColor="#94a3b8"
            value={budget}
            onChangeText={setBudget}
            keyboardType="decimal-pad"
          />

          {/* Description */}
          <Text style={s.label}>Description / Message to Teacher</Text>
          <TextInput
            style={[s.input, s.descInput]}
            placeholder="Describe what you need help with…"
            placeholderTextColor="#94a3b8"
            value={description}
            onChangeText={setDescription}
            multiline
            textAlignVertical="top"
          />

          {/* Submit */}
          <Pressable style={[s.submitBtn, submitting && { opacity: 0.55 }]} onPress={handleSubmit} disabled={submitting}>
            {submitting ? <ActivityIndicator color="#fff" size="small" /> : (
              <>
                <MaterialCommunityIcons name="send" size={20} color="#fff" />
                <Text style={s.submitText}>Post Request</Text>
              </>
            )}
          </Pressable>

          <View style={{ height: 60 }} />
        </ScrollView>
      </KeyboardAvoidingView>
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
  body: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 30 },
  label: { fontSize: 12, fontWeight: "900", color: TEXT, marginTop: 16, marginBottom: 8 },
  input: {
    borderWidth: 1, borderColor: BORDER, borderRadius: 14, backgroundColor: "#fff",
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, fontWeight: "700", color: TEXT,
  },
  descInput: { minHeight: 100, textAlignVertical: "top" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
    borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff",
  },
  chipActive: { backgroundColor: BLUE, borderColor: BLUE },
  chipText: { fontSize: 12, fontWeight: "800", color: TEXT },
  chipTextActive: { color: "#fff" },
  optionRow: { flexDirection: "row", gap: 8 },
  option: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff",
  },
  optionActive: { backgroundColor: BLUE, borderColor: BLUE },
  optionText: { fontSize: 13, fontWeight: "800", color: BLUE },
  optionTextActive: { color: "#fff" },
  submitBtn: {
    marginTop: 24, minHeight: 52, borderRadius: 999, backgroundColor: BLUE,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
  },
  submitText: { color: "#fff", fontSize: 16, fontWeight: "900" },
});
