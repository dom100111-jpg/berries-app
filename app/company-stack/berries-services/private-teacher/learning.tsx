import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  teacherLearningService,
  type StudentLearningDashboard,
  type TeacherAssessment,
} from "../../../../src/services/TeacherLearningService";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const AMBER = "#f59e0b";
const BG = "#f7fbff";

type Tab = "homework" | "assessments" | "results";

function resultText(score: number | null | undefined, max: number | null | undefined): string {
  if (score == null) return "Awaiting grade";
  return max == null ? String(score) : `${score} / ${max}`;
}

function dateText(value: string | null): string {
  return value ? new Date(value).toLocaleDateString() : "No deadline";
}

export default function StudentLearningScreen() {
  const [tab, setTab] = useState<Tab>("homework");
  const [dashboard, setDashboard] = useState<StudentLearningDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [homeworkAnswers, setHomeworkAnswers] = useState<Record<string, string>>({});
  const [assessmentAnswers, setAssessmentAnswers] = useState<Record<string, Record<string, string>>>({});

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true); else setLoading(true);
      setDashboard(await teacherLearningService.getStudentDashboard());
    } catch (error: any) {
      Alert.alert("My learning", error?.message || "Could not load homework and results.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openAssignments = useMemo(
    () => (dashboard?.assignments || []).filter((item) => item.status === "published"),
    [dashboard?.assignments],
  );
  const openAssessments = useMemo(
    () => (dashboard?.assessments || []).filter((item) => item.status === "published"),
    [dashboard?.assessments],
  );

  const submitHomework = useCallback(async (assignmentId: string) => {
    try {
      const answer = homeworkAnswers[assignmentId]?.trim() || "";
      if (!answer) throw new Error("Write your answer before submitting.");
      setBusy(`homework-${assignmentId}`);
      await teacherLearningService.submitAssignment(assignmentId, answer);
      Alert.alert("Homework submitted", "Your teacher can now review and grade it.");
      await load(true);
    } catch (error: any) {
      Alert.alert("Homework", error?.message || "Could not submit your homework.");
    } finally {
      setBusy(null);
    }
  }, [homeworkAnswers, load]);

  const updateAssessmentAnswer = useCallback((assessmentId: string, questionId: string, value: string) => {
    setAssessmentAnswers((current) => ({
      ...current,
      [assessmentId]: {
        ...(current[assessmentId] || {}),
        [questionId]: value,
      },
    }));
  }, []);

  const submitAssessment = useCallback(async (assessment: TeacherAssessment) => {
    try {
      const answers = assessmentAnswers[assessment.id] || {};
      const missing = assessment.questions.some((question) => !String(answers[question.id] || "").trim());
      if (missing) throw new Error("Answer every question before submitting.");
      setBusy(`assessment-${assessment.id}`);
      await teacherLearningService.submitAssessment(assessment.id, answers);
      Alert.alert("Assessment submitted", "Objective questions are graded automatically. Written answers go to your teacher.");
      await load(true);
    } catch (error: any) {
      Alert.alert("Assessment", error?.message || "Could not submit this assessment.");
    } finally {
      setBusy(null);
    }
  }, [assessmentAnswers, load]);

  const tabs: Array<{ key: Tab; label: string; icon: string }> = [
    { key: "homework", label: "Homework", icon: "book-edit-outline" },
    { key: "assessments", label: "Assessments", icon: "clipboard-check-outline" },
    { key: "results", label: "Results", icon: "chart-box-outline" },
  ];

  if (loading) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={s.loadingText}>Loading your learning dashboard…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.headerButton} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={25} color={TEXT} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle}>My Learning</Text>
          <Text style={s.headerSubtitle}>{dashboard?.student_name || "Student"} • Homework, tests and progress</Text>
        </View>
        <Pressable style={s.headerButton} onPress={() => router.push("/company-stack/berries-services/private-teacher/parent-learning" as any)}>
          <MaterialCommunityIcons name="account-child-outline" size={22} color={BLUE} />
        </Pressable>
      </View>

      <View style={s.tabs}>
        {tabs.map((item) => {
          const active = tab === item.key;
          return (
            <Pressable key={item.key} style={[s.tab, active && s.tabActive]} onPress={() => setTab(item.key)}>
              <MaterialCommunityIcons name={item.icon as any} size={18} color={active ? "#fff" : MUTED} />
              <Text style={[s.tabText, active && s.tabTextActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={BLUE} />}
      >
        {tab === "homework" ? (
          <>
            <View style={s.summaryCard}>
              <MaterialCommunityIcons name="book-open-page-variant-outline" size={27} color={BLUE} />
              <View style={{ flex: 1 }}>
                <Text style={s.summaryTitle}>{openAssignments.length} homework item{openAssignments.length === 1 ? "" : "s"}</Text>
                <Text style={s.summarySub}>Submit your work here. Your teacher's feedback appears after grading.</Text>
              </View>
            </View>
            {!openAssignments.length ? <Text style={s.empty}>No published homework yet.</Text> : null}
            {openAssignments.map((assignment) => (
              <View key={assignment.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{assignment.title}</Text>
                    <Text style={s.meta}>{assignment.teacher_name || "Teacher"} • Due {dateText(assignment.due_at)} • {assignment.max_points} points</Text>
                  </View>
                  <MaterialCommunityIcons
                    name={assignment.submission ? "check-circle-outline" : "clock-outline"}
                    size={22}
                    color={assignment.submission ? GREEN : AMBER}
                  />
                </View>
                {assignment.instructions ? <Text style={s.bodyText}>{assignment.instructions}</Text> : null}
                <TextInput
                  style={[s.input, s.multiline]}
                  placeholder="Write your answer here…"
                  value={homeworkAnswers[assignment.id] ?? assignment.submission?.answer_text ?? ""}
                  onChangeText={(value) => setHomeworkAnswers((current) => ({ ...current, [assignment.id]: value }))}
                  multiline
                  textAlignVertical="top"
                  placeholderTextColor="#94a3b8"
                />
                {assignment.submission ? (
                  <View style={s.statusBox}>
                    <Text style={s.statusTitle}>{assignment.submission.status === "graded" ? "Graded" : "Submitted"}</Text>
                    <Text style={s.statusText}>{resultText(assignment.submission.score, assignment.max_points)}</Text>
                    {assignment.submission.feedback ? <Text style={s.feedback}>Teacher feedback: {assignment.submission.feedback}</Text> : null}
                  </View>
                ) : null}
                <Pressable
                  style={[s.primaryButton, busy === `homework-${assignment.id}` && s.disabled]}
                  onPress={() => submitHomework(assignment.id)}
                  disabled={busy === `homework-${assignment.id}`}
                >
                  {busy === `homework-${assignment.id}` ? <ActivityIndicator color="#fff" /> : <MaterialCommunityIcons name="send-check-outline" size={18} color="#fff" />}
                  <Text style={s.primaryText}>{assignment.submission ? "Resubmit Homework" : "Submit Homework"}</Text>
                </Pressable>
              </View>
            ))}
          </>
        ) : null}

        {tab === "assessments" ? (
          <>
            <View style={s.summaryCard}>
              <MaterialCommunityIcons name="clipboard-text-outline" size={27} color={BLUE} />
              <View style={{ flex: 1 }}>
                <Text style={s.summaryTitle}>{openAssessments.length} assessment{openAssessments.length === 1 ? "" : "s"}</Text>
                <Text style={s.summarySub}>Answer every question before submitting. Written work is reviewed by your teacher.</Text>
              </View>
            </View>
            {!openAssessments.length ? <Text style={s.empty}>No published assessments yet.</Text> : null}
            {openAssessments.map((assessment) => (
              <View key={assessment.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{assessment.title}</Text>
                    <Text style={s.meta}>{assessment.assessment_type.toUpperCase()} • Due {dateText(assessment.due_at)} • {assessment.total_points} points</Text>
                  </View>
                  <MaterialCommunityIcons name={assessment.attempt ? "clipboard-check-outline" : "clipboard-clock-outline"} size={22} color={assessment.attempt ? GREEN : AMBER} />
                </View>
                {assessment.instructions ? <Text style={s.bodyText}>{assessment.instructions}</Text> : null}

                {assessment.questions.map((question) => {
                  const current = assessmentAnswers[assessment.id]?.[question.id]
                    ?? String(assessment.attempt?.answers?.[question.id] ?? "");
                  return (
                    <View key={question.id} style={s.questionBox}>
                      <Text style={s.questionTitle}>{question.position}. {question.prompt}</Text>
                      <Text style={s.meta}>{question.points} point{question.points === 1 ? "" : "s"} • {question.question_type.replace("_", " ")}</Text>
                      {question.question_type === "multiple_choice" || question.question_type === "true_false" ? (
                        <View style={s.options}>
                          {(question.question_type === "true_false" ? ["True", "False"] : question.options).map((option) => {
                            const active = current === option;
                            return (
                              <Pressable key={option} style={[s.option, active && s.optionActive]} onPress={() => updateAssessmentAnswer(assessment.id, question.id, option)}>
                                <Text style={[s.optionText, active && s.optionTextActive]}>{option}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      ) : (
                        <TextInput
                          style={[s.input, question.question_type === "long_answer" && s.multiline]}
                          placeholder="Your answer"
                          value={current}
                          onChangeText={(value) => updateAssessmentAnswer(assessment.id, question.id, value)}
                          multiline={question.question_type === "long_answer"}
                          textAlignVertical="top"
                          placeholderTextColor="#94a3b8"
                        />
                      )}
                    </View>
                  );
                })}

                {assessment.attempt ? (
                  <View style={s.statusBox}>
                    <Text style={s.statusTitle}>{assessment.attempt.status === "graded" ? "Graded" : "Submitted for review"}</Text>
                    <Text style={s.statusText}>{resultText(assessment.attempt.score, assessment.total_points)}</Text>
                    {assessment.attempt.feedback ? <Text style={s.feedback}>Teacher feedback: {assessment.attempt.feedback}</Text> : null}
                  </View>
                ) : null}

                <Pressable
                  style={[s.primaryButton, busy === `assessment-${assessment.id}` && s.disabled]}
                  onPress={() => submitAssessment(assessment)}
                  disabled={busy === `assessment-${assessment.id}`}
                >
                  {busy === `assessment-${assessment.id}` ? <ActivityIndicator color="#fff" /> : <MaterialCommunityIcons name="clipboard-check" size={18} color="#fff" />}
                  <Text style={s.primaryText}>{assessment.attempt ? "Resubmit Assessment" : "Submit Assessment"}</Text>
                </Pressable>
              </View>
            ))}
          </>
        ) : null}

        {tab === "results" ? (
          <>
            <View style={s.summaryCard}>
              <MaterialCommunityIcons name="chart-timeline-variant" size={27} color={BLUE} />
              <View style={{ flex: 1 }}>
                <Text style={s.summaryTitle}>{dashboard?.gradebook.length || 0} gradebook entr{dashboard?.gradebook.length === 1 ? "y" : "ies"}</Text>
                <Text style={s.summarySub}>Your marks and teacher feedback are kept together here.</Text>
              </View>
            </View>
            {!dashboard?.gradebook.length ? <Text style={s.empty}>Your grades will appear here after your teacher marks your work.</Text> : null}
            {dashboard?.gradebook.map((entry) => (
              <View key={entry.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{entry.title}</Text>
                    <Text style={s.meta}>{entry.subject || "General"} • {entry.source_type.replace("_", " ")}</Text>
                  </View>
                  <View style={s.gradeBadge}>
                    <Text style={s.gradeBadgeText}>{entry.percentage == null ? "—" : `${Math.round(entry.percentage)}%`}</Text>
                  </View>
                </View>
                <Text style={s.bodyText}>{resultText(entry.score, entry.max_points)}</Text>
                {entry.feedback ? <Text style={s.feedback}>{entry.feedback}</Text> : null}
              </View>
            ))}

            <Text style={s.sectionTitle}>Progress reports</Text>
            {!dashboard?.progress_reports.length ? <Text style={s.empty}>No published progress reports yet.</Text> : null}
            {dashboard?.progress_reports.map((report) => (
              <View key={report.id} style={s.card}>
                <Text style={s.cardTitle}>{report.period_label}</Text>
                <Text style={s.meta}>{report.subject || "Learning progress"}</Text>
                <Text style={s.bodyText}>{report.summary}</Text>
                {report.strengths?.length ? <Text style={s.feedback}>Strengths: {report.strengths.join(", ")}</Text> : null}
                {report.areas_for_growth?.length ? <Text style={s.growth}>Growth: {report.areas_for_growth.join(", ")}</Text> : null}
                {report.next_steps?.length ? <Text style={s.bodyText}>Next steps: {report.next_steps.join(", ")}</Text> : null}
              </View>
            ))}

            <Pressable style={s.parentButton} onPress={() => router.push("/company-stack/berries-services/private-teacher/parent-learning" as any)}>
              <MaterialCommunityIcons name="account-child-outline" size={20} color={BLUE} />
              <View style={{ flex: 1 }}>
                <Text style={s.parentTitle}>Parent or guardian access</Text>
                <Text style={s.parentSub}>Enter an invitation code to follow a child's learning.</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={MUTED} />
            </Pressable>
          </>
        ) : null}

        <View style={{ height: 50 }} />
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
  tabs: { flexDirection: "row", gap: 6, padding: 8, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: BORDER },
  tab: { flex: 1, minHeight: 48, borderRadius: 13, alignItems: "center", justifyContent: "center", gap: 2 },
  tabActive: { backgroundColor: BLUE },
  tabText: { fontSize: 9.5, fontWeight: "900", color: MUTED },
  tabTextActive: { color: "#fff" },
  body: { padding: 12, paddingBottom: 40 },
  summaryCard: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 17, backgroundColor: "#eff6ff", borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 12 },
  summaryTitle: { fontSize: 14, fontWeight: "900", color: TEXT },
  summarySub: { fontSize: 10.5, lineHeight: 15, fontWeight: "700", color: MUTED, marginTop: 2 },
  card: { backgroundColor: "#fff", borderWidth: 1, borderColor: BORDER, borderRadius: 17, padding: 13, marginBottom: 10 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 6 },
  cardTitle: { fontSize: 14, fontWeight: "900", color: TEXT },
  meta: { fontSize: 9.5, lineHeight: 14, fontWeight: "700", color: MUTED, marginTop: 3 },
  bodyText: { fontSize: 11, lineHeight: 17, fontWeight: "600", color: TEXT, marginTop: 5 },
  input: { minHeight: 44, borderWidth: 1, borderColor: BORDER, borderRadius: 13, paddingHorizontal: 12, paddingVertical: 9, color: TEXT, backgroundColor: "#f8fbff", fontSize: 12, fontWeight: "700", marginTop: 9 },
  multiline: { minHeight: 90 },
  primaryButton: { minHeight: 46, borderRadius: 14, backgroundColor: BLUE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 10 },
  primaryText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  disabled: { opacity: 0.55 },
  statusBox: { borderRadius: 13, backgroundColor: "#ecfdf5", padding: 10, marginTop: 9 },
  statusTitle: { fontSize: 10, fontWeight: "900", color: GREEN },
  statusText: { fontSize: 12, fontWeight: "900", color: TEXT, marginTop: 2 },
  feedback: { fontSize: 10.5, lineHeight: 16, fontWeight: "700", color: GREEN, marginTop: 5 },
  growth: { fontSize: 10.5, lineHeight: 16, fontWeight: "700", color: AMBER, marginTop: 5 },
  questionBox: { borderTopWidth: 1, borderTopColor: BORDER, paddingTop: 10, marginTop: 10 },
  questionTitle: { fontSize: 12, lineHeight: 18, fontWeight: "900", color: TEXT },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 9 },
  option: { borderRadius: 999, borderWidth: 1, borderColor: BORDER, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#fff" },
  optionActive: { backgroundColor: BLUE, borderColor: BLUE },
  optionText: { fontSize: 11, fontWeight: "800", color: TEXT },
  optionTextActive: { color: "#fff" },
  gradeBadge: { minWidth: 55, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#ecfdf5", alignItems: "center" },
  gradeBadgeText: { fontSize: 12, fontWeight: "900", color: GREEN },
  sectionTitle: { fontSize: 14, fontWeight: "900", color: TEXT, marginTop: 9, marginBottom: 8 },
  empty: { padding: 22, textAlign: "center", fontSize: 11, lineHeight: 17, fontWeight: "700", color: MUTED },
  parentButton: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 17, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", padding: 14, marginTop: 10 },
  parentTitle: { fontSize: 12, fontWeight: "900", color: TEXT },
  parentSub: { fontSize: 9.5, fontWeight: "700", color: MUTED, marginTop: 2 },
});
