import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CLASSROOM_AI_MODULE_LABELS, CLASSROOM_AI_PRESETS, getClassroomAIPreset, type ClassroomAIAction, type ClassroomAIModule, type ClassroomAIResult } from "./ClassroomAI";
import { ClassroomAIEngine } from "./ClassroomAIEngine";

const BLUE = "#0f67ff";
const MODULES: ClassroomAIModule[] = ["planning", "content", "assistant", "feedback"];
const FEEDBACK_ACTIONS: ClassroomAIAction[] = ["feedback", "grade_support", "parent_feedback"];

export function ClassroomAIPanel({
  visible,
  classroomId,
  lessonTitle,
  onClose,
  onAddToBoard,
}: {
  visible: boolean;
  classroomId: string;
  lessonTitle: string;
  onClose: () => void;
  onAddToBoard: (result: ClassroomAIResult) => Promise<void>;
}) {
  const engine = useMemo(() => new ClassroomAIEngine(), []);
  const [module, setModule] = useState<ClassroomAIModule>("planning");
  const [action, setAction] = useState<ClassroomAIAction>("lesson_plan");
  const [topic, setTopic] = useState(lessonTitle || "");
  const [gradeLevel, setGradeLevel] = useState("Kindergarten / beginner");
  const [duration, setDuration] = useState("40");
  const [language, setLanguage] = useState("English");
  const [instructions, setInstructions] = useState("");
  const [studentWork, setStudentWork] = useState("");
  const [rubric, setRubric] = useState("");
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [result, setResult] = useState<ClassroomAIResult | null>(null);
  const [history, setHistory] = useState<ClassroomAIResult[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const preset = getClassroomAIPreset(action);

  useEffect(() => {
    if (!visible) return;
    if (!topic.trim()) setTopic(lessonTitle || "");
  }, [lessonTitle, topic, visible]);

  useEffect(() => {
    if (!visible || !showHistory) return;
    setHistoryLoading(true);
    engine.history(classroomId)
      .then(setHistory)
      .catch((error) => Alert.alert("AI history", error?.message || "Could not load AI history."))
      .finally(() => setHistoryLoading(false));
  }, [classroomId, engine, showHistory, visible]);

  const chooseModule = (next: ClassroomAIModule) => {
    setModule(next);
    const first = CLASSROOM_AI_PRESETS.find((item) => item.module === next);
    if (first) setAction(first.action);
    setResult(null);
  };

  const generate = async () => {
    if (loading) return;
    try {
      setLoading(true);
      const value = await engine.generate({
        classroomId,
        action,
        lessonTitle,
        topic,
        gradeLevel,
        durationMinutes: Number(duration) || 40,
        language,
        instructions,
        studentWork: FEEDBACK_ACTIONS.includes(action) ? studentWork : "",
        rubric: action === "grade_support" ? rubric : "",
      });
      setResult(value);
      setHistory((items) => [value, ...items.filter((item) => item.id !== value.id)]);
    } catch (error: any) {
      Alert.alert("Berries AI Teacher", error?.message || "Could not generate teaching content.");
    } finally {
      setLoading(false);
    }
  };

  const addToBoard = async () => {
    if (!result) return;
    try {
      await onAddToBoard(result);
      const reviewedAt = await engine.markReviewed(result.id, true);
      setResult({ ...result, reviewedAt });
      setHistory((items) => items.map((item) => item.id === result.id ? { ...item, reviewedAt } : item));
      Alert.alert("Added to board", "The generated content is now a movable text card on the classroom board.");
    } catch (error: any) {
      Alert.alert("AI content", error?.message || "Could not add this content to the board.");
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.safe}>
        <View style={styles.header}>
          <View style={styles.robot}><MaterialCommunityIcons name="robot-outline" size={22} color="#fff" /></View>
          <View style={{ flex: 1 }}><Text style={styles.title}>Berries AI Teacher</Text><Text style={styles.subtitle}>Teacher-reviewed planning, content and feedback</Text></View>
          <Pressable style={styles.historyButton} onPress={() => setShowHistory((value) => !value)}><MaterialCommunityIcons name={showHistory ? "creation" : "history"} size={20} color={BLUE} /></Pressable>
          <Pressable style={styles.closeButton} onPress={onClose}><MaterialCommunityIcons name="close" size={23} color="#334155" /></Pressable>
        </View>

        {showHistory ? (
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.sectionTitle}>Generation history</Text>
            <Text style={styles.helper}>Only the lesson teacher can see this classroom history.</Text>
            {historyLoading && <ActivityIndicator color={BLUE} style={{ marginTop: 24 }} />}
            {!historyLoading && history.length === 0 && <View style={styles.empty}><MaterialCommunityIcons name="history" size={38} color="#94a3b8" /><Text style={styles.emptyText}>No AI content has been generated in this classroom yet.</Text></View>}
            {history.map((item) => (
              <Pressable key={item.id} style={styles.historyCard} onPress={() => { setResult(item); setShowHistory(false); }}>
                <View style={styles.historyTop}><Text style={styles.historyTitle} numberOfLines={1}>{item.title}</Text>{item.reviewedAt && <MaterialCommunityIcons name="check-decagram" size={17} color="#16a34a" />}</View>
                <Text style={styles.historyBody} numberOfLines={4}>{item.content}</Text>
                <Text style={styles.historyMeta}>{new Date(item.createdAt).toLocaleString()} · {getClassroomAIPreset(item.action).label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moduleRow}>
              {MODULES.map((item) => <Pressable key={item} style={[styles.moduleChip, module === item && styles.moduleChipActive]} onPress={() => chooseModule(item)}><Text style={[styles.moduleText, module === item && styles.moduleTextActive]}>{CLASSROOM_AI_MODULE_LABELS[item]}</Text></Pressable>)}
            </ScrollView>

            <View style={styles.actionGrid}>
              {CLASSROOM_AI_PRESETS.filter((item) => item.module === module).map((item) => (
                <Pressable key={item.action} style={[styles.actionCard, action === item.action && styles.actionActive]} onPress={() => { setAction(item.action); setResult(null); }}>
                  <MaterialCommunityIcons name={item.icon as any} size={22} color={action === item.action ? "#fff" : BLUE} />
                  <Text style={[styles.actionTitle, action === item.action && styles.activeText]}>{item.label}</Text>
                  <Text style={[styles.actionDescription, action === item.action && styles.activeHint]} numberOfLines={3}>{item.description}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Topic or content</Text>
            <TextInput style={[styles.input, styles.multiline]} value={topic} onChangeText={setTopic} multiline placeholder="What should the AI Teacher help you teach?" placeholderTextColor="#94a3b8" />

            <View style={styles.twoColumns}>
              <View style={{ flex: 1 }}><Text style={styles.label}>Age / level</Text><TextInput style={styles.input} value={gradeLevel} onChangeText={setGradeLevel} placeholder="e.g. Age 5" placeholderTextColor="#94a3b8" /></View>
              <View style={{ width: 105 }}><Text style={styles.label}>Minutes</Text><TextInput style={styles.input} value={duration} onChangeText={setDuration} keyboardType="number-pad" placeholder="40" placeholderTextColor="#94a3b8" /></View>
            </View>

            <Text style={styles.label}>Output language</Text>
            <TextInput style={styles.input} value={language} onChangeText={setLanguage} placeholder="English" placeholderTextColor="#94a3b8" />

            <Text style={styles.label}>Extra teacher instructions</Text>
            <TextInput style={[styles.input, styles.multilineSmall]} value={instructions} onChangeText={setInstructions} multiline placeholder={`Optional instructions for this ${preset.label.toLowerCase()}`} placeholderTextColor="#94a3b8" />

            {FEEDBACK_ACTIONS.includes(action) && <><Text style={styles.label}>Student work or observations</Text><TextInput style={[styles.input, styles.studentWork]} value={studentWork} onChangeText={setStudentWork} multiline placeholder="Paste the student's work, answer, or your observations. Remove unnecessary personal information." placeholderTextColor="#94a3b8" /></>}
            {action === "grade_support" && <><Text style={styles.label}>Rubric or marking criteria</Text><TextInput style={[styles.input, styles.multilineSmall]} value={rubric} onChangeText={setRubric} multiline placeholder="Paste your rubric or explain what success should look like." placeholderTextColor="#94a3b8" /></>}

            <Pressable style={[styles.generateButton, loading && { opacity: 0.6 }]} disabled={loading} onPress={generate}>
              {loading ? <ActivityIndicator color="#fff" /> : <><MaterialCommunityIcons name="creation" size={20} color="#fff" /><Text style={styles.generateText}>Generate {preset.label}</Text></>}
            </Pressable>

            {result && <View style={styles.resultCard}>
              <View style={styles.resultHeader}><View style={{ flex: 1 }}><Text style={styles.resultTitle}>{result.title}</Text><Text style={styles.resultMeta}>AI draft · Review before teaching or sending</Text></View>{result.reviewedAt && <MaterialCommunityIcons name="check-decagram" size={22} color="#16a34a" />}</View>
              <Text selectable style={styles.resultText}>{result.content}</Text>
              <Pressable style={styles.boardButton} onPress={addToBoard}><MaterialCommunityIcons name="presentation-play" size={19} color="#fff" /><Text style={styles.boardButtonText}>Review and add to board</Text></Pressable>
            </View>}

            <View style={styles.notice}><MaterialCommunityIcons name="shield-check-outline" size={18} color="#7c3aed" /><Text style={styles.noticeText}>AI supports the teacher. Check facts, suitability, translations and marks before using the result. Final teaching and grading decisions stay with the teacher.</Text></View>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f8fafc" },
  header: { minHeight: 68, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe" },
  robot: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: BLUE },
  title: { color: "#0f172a", fontSize: 17, fontWeight: "900" }, subtitle: { marginTop: 2, color: "#64748b", fontSize: 9, fontWeight: "700" },
  closeButton: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f5f9" },
  historyButton: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" },
  content: { padding: 15, paddingBottom: 45 },
  moduleRow: { gap: 8, paddingBottom: 12 }, moduleChip: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, backgroundColor: "#e2e8f0" }, moduleChipActive: { backgroundColor: "#dbeafe", borderWidth: 1, borderColor: BLUE }, moduleText: { color: "#475569", fontSize: 10, fontWeight: "900" }, moduleTextActive: { color: "#1d4ed8" },
  actionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9, marginBottom: 8 }, actionCard: { width: "48%", minHeight: 112, padding: 12, borderRadius: 15, borderWidth: 1, borderColor: "#dbeafe", backgroundColor: "#fff" }, actionActive: { backgroundColor: BLUE, borderColor: BLUE }, actionTitle: { marginTop: 7, color: "#0f172a", fontSize: 12, fontWeight: "900" }, actionDescription: { marginTop: 4, color: "#64748b", fontSize: 9, lineHeight: 13, fontWeight: "600" }, activeText: { color: "#fff" }, activeHint: { color: "#dbeafe" },
  label: { marginTop: 12, marginBottom: 6, color: "#334155", fontSize: 10, fontWeight: "900" }, input: { minHeight: 45, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: "#cbd5e1", backgroundColor: "#fff", color: "#0f172a", fontSize: 12 }, multiline: { minHeight: 82, paddingTop: 11, textAlignVertical: "top" }, multilineSmall: { minHeight: 65, paddingTop: 11, textAlignVertical: "top" }, studentWork: { minHeight: 130, paddingTop: 11, textAlignVertical: "top" }, twoColumns: { flexDirection: "row", gap: 10 },
  generateButton: { minHeight: 50, marginTop: 18, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: BLUE }, generateText: { color: "#fff", fontSize: 13, fontWeight: "900" },
  resultCard: { marginTop: 16, padding: 15, borderRadius: 16, borderWidth: 1, borderColor: "#bfdbfe", backgroundColor: "#fff" }, resultHeader: { flexDirection: "row", alignItems: "center", gap: 8 }, resultTitle: { color: "#0f172a", fontSize: 15, fontWeight: "900" }, resultMeta: { marginTop: 3, color: "#b45309", fontSize: 9, fontWeight: "800" }, resultText: { marginTop: 13, color: "#1e293b", fontSize: 12, lineHeight: 19 }, boardButton: { minHeight: 45, marginTop: 16, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: "#7c3aed" }, boardButtonText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  notice: { marginTop: 16, padding: 12, borderRadius: 13, flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: "#ede9fe" }, noticeText: { flex: 1, color: "#5b21b6", fontSize: 9, lineHeight: 14, fontWeight: "700" },
  sectionTitle: { color: "#0f172a", fontSize: 17, fontWeight: "900" }, helper: { marginTop: 4, color: "#64748b", fontSize: 10, fontWeight: "600" }, empty: { marginTop: 60, alignItems: "center", gap: 10 }, emptyText: { maxWidth: 260, color: "#64748b", textAlign: "center", fontSize: 11, lineHeight: 17, fontWeight: "700" },
  historyCard: { marginTop: 12, padding: 13, borderRadius: 14, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff" }, historyTop: { flexDirection: "row", alignItems: "center", gap: 8 }, historyTitle: { flex: 1, color: "#0f172a", fontSize: 12, fontWeight: "900" }, historyBody: { marginTop: 7, color: "#475569", fontSize: 10, lineHeight: 15 }, historyMeta: { marginTop: 8, color: "#94a3b8", fontSize: 8, fontWeight: "700" },
});
