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
  type AssessmentQuestion,
  type LearningStudent,
  type TeacherLearningDashboard,
} from "../../../../../src/services/TeacherLearningService";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const AMBER = "#f59e0b";
const RED = "#ef4444";
const BG = "#f7fbff";

type Tab = "homework" | "assessments" | "gradebook" | "families";

function commaList(value: string): string[] {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function dueDate(value: string): string | null {
  const clean = value.trim();
  if (!clean) return null;
  const parsed = new Date(`${clean}T23:59:00`);
  if (Number.isNaN(parsed.getTime())) throw new Error("Use the due-date format YYYY-MM-DD.");
  return parsed.toISOString();
}

function scoreText(value: number | null | undefined, max: number | null | undefined): string {
  if (value == null) return "Not graded";
  return max == null ? String(value) : `${value} / ${max}`;
}

function StudentPicker({
  students,
  selectedId,
  onSelect,
}: {
  students: LearningStudent[];
  selectedId: string;
  onSelect: (student: LearningStudent) => void;
}) {
  if (!students.length) {
    return <Text style={s.empty}>No students yet. Students appear here after you accept a lesson.</Text>;
  }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipScroll}>
      {students.map((student) => {
        const active = student.student_id === selectedId;
        return (
          <Pressable
            key={student.student_id}
            style={[s.studentChip, active && s.studentChipActive]}
            onPress={() => onSelect(student)}
          >
            <MaterialCommunityIcons name="account-school-outline" size={16} color={active ? "#fff" : BLUE} />
            <Text style={[s.studentChipText, active && s.studentChipTextActive]} numberOfLines={1}>
              {student.student_name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function SectionHeader({ icon, title, subtitle }: { icon: string; title: string; subtitle?: string }) {
  return (
    <View style={s.sectionHeader}>
      <View style={s.sectionIcon}>
        <MaterialCommunityIcons name={icon as any} size={19} color={BLUE} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={s.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

export default function TeacherLearningScreen() {
  const [tab, setTab] = useState<Tab>("homework");
  const [dashboard, setDashboard] = useState<TeacherLearningDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState("");

  const [homeworkTitle, setHomeworkTitle] = useState("");
  const [homeworkInstructions, setHomeworkInstructions] = useState("");
  const [homeworkDue, setHomeworkDue] = useState("");
  const [homeworkPoints, setHomeworkPoints] = useState("100");

  const [assessmentTitle, setAssessmentTitle] = useState("");
  const [assessmentInstructions, setAssessmentInstructions] = useState("");
  const [assessmentDue, setAssessmentDue] = useState("");
  const [assessmentType, setAssessmentType] = useState<"quiz" | "test" | "practice" | "exam">("quiz");
  const [questionPrompt, setQuestionPrompt] = useState("");
  const [questionType, setQuestionType] = useState<AssessmentQuestion["question_type"]>("short_answer");
  const [questionOptions, setQuestionOptions] = useState("");
  const [correctAnswer, setCorrectAnswer] = useState("");
  const [assessmentPoints, setAssessmentPoints] = useState("100");

  const [gradeScores, setGradeScores] = useState<Record<string, string>>({});
  const [gradeFeedback, setGradeFeedback] = useState<Record<string, string>>({});

  const [reportPeriod, setReportPeriod] = useState("Current term");
  const [reportSummary, setReportSummary] = useState("");
  const [reportStrengths, setReportStrengths] = useState("");
  const [reportGrowth, setReportGrowth] = useState("");
  const [reportNext, setReportNext] = useState("");

  const [guardianEmail, setGuardianEmail] = useState("");
  const [relationship, setRelationship] = useState("parent");
  const [className, setClassName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [classSubject, setClassSubject] = useState("");
  const [classLevel, setClassLevel] = useState("");

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true); else setLoading(true);
      const next = await teacherLearningService.getTeacherDashboard();
      setDashboard(next);
      setSelectedStudentId((current) => current || next.students[0]?.student_id || "");
    } catch (error: any) {
      Alert.alert("Learning dashboard", error?.message || "Could not load Sprint 5 learning tools.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedStudent = useMemo(
    () => dashboard?.students.find((item) => item.student_id === selectedStudentId) || dashboard?.students[0] || null,
    [dashboard?.students, selectedStudentId],
  );

  const selectedAssignments = useMemo(
    () => (dashboard?.assignments || []).filter((item) => !selectedStudent || item.student_id === selectedStudent.student_id),
    [dashboard?.assignments, selectedStudent],
  );
  const selectedAssessments = useMemo(
    () => (dashboard?.assessments || []).filter((item) => !selectedStudent || item.student_id === selectedStudent.student_id),
    [dashboard?.assessments, selectedStudent],
  );
  const selectedGrades = useMemo(
    () => (dashboard?.gradebook || []).filter((item) => !selectedStudent || item.student_id === selectedStudent.student_id),
    [dashboard?.gradebook, selectedStudent],
  );
  const selectedReports = useMemo(
    () => (dashboard?.progress_reports || []).filter((item) => !selectedStudent || item.student_id === selectedStudent.student_id),
    [dashboard?.progress_reports, selectedStudent],
  );
  const selectedGuardianLinks = useMemo(
    () => (dashboard?.guardian_links || []).filter((item) => !selectedStudent || item.student_id === selectedStudent.student_id),
    [dashboard?.guardian_links, selectedStudent],
  );

  const requireStudent = useCallback((): LearningStudent => {
    if (!selectedStudent) throw new Error("Select a student first.");
    return selectedStudent;
  }, [selectedStudent]);

  const createHomework = useCallback(async () => {
    try {
      const student = requireStudent();
      if (!homeworkTitle.trim()) throw new Error("Enter a homework title.");
      setBusy("create-homework");
      await teacherLearningService.createAssignment({
        lessonId: student.latest_lesson_id,
        title: homeworkTitle.trim(),
        instructions: homeworkInstructions.trim(),
        dueAt: dueDate(homeworkDue),
        maxPoints: Number(homeworkPoints) || 100,
      });
      setHomeworkTitle("");
      setHomeworkInstructions("");
      setHomeworkDue("");
      Alert.alert("Homework published", `${student.student_name} can now see and submit it.`);
      await load(true);
    } catch (error: any) {
      Alert.alert("Homework", error?.message || "Could not create homework.");
    } finally {
      setBusy(null);
    }
  }, [homeworkDue, homeworkInstructions, homeworkPoints, homeworkTitle, load, requireStudent]);

  const createAssessment = useCallback(async () => {
    try {
      const student = requireStudent();
      if (!assessmentTitle.trim() || !questionPrompt.trim()) {
        throw new Error("Enter an assessment title and the first question.");
      }
      const options = questionType === "true_false" ? ["True", "False"] : commaList(questionOptions);
      if (questionType === "multiple_choice" && options.length < 2) {
        throw new Error("Enter at least two comma-separated answer choices.");
      }
      setBusy("create-assessment");
      await teacherLearningService.createAssessment({
        lessonId: student.latest_lesson_id,
        title: assessmentTitle.trim(),
        instructions: assessmentInstructions.trim(),
        assessmentType,
        dueAt: dueDate(assessmentDue),
        totalPoints: Number(assessmentPoints) || 100,
        questionPrompt: questionPrompt.trim(),
        questionType,
        options,
        correctAnswer: correctAnswer.trim() || null,
        questionPoints: Number(assessmentPoints) || 100,
      });
      setAssessmentTitle("");
      setAssessmentInstructions("");
      setAssessmentDue("");
      setQuestionPrompt("");
      setQuestionOptions("");
      setCorrectAnswer("");
      Alert.alert("Assessment published", `${student.student_name} can now complete it.`);
      await load(true);
    } catch (error: any) {
      Alert.alert("Assessment", error?.message || "Could not create the assessment.");
    } finally {
      setBusy(null);
    }
  }, [
    assessmentDue,
    assessmentInstructions,
    assessmentPoints,
    assessmentTitle,
    assessmentType,
    correctAnswer,
    load,
    questionOptions,
    questionPrompt,
    questionType,
    requireStudent,
  ]);

  const gradeHomework = useCallback(async (submissionId: string) => {
    try {
      const score = Number(gradeScores[submissionId]);
      if (!Number.isFinite(score)) throw new Error("Enter a valid score.");
      setBusy(`grade-${submissionId}`);
      await teacherLearningService.gradeAssignment(submissionId, score, gradeFeedback[submissionId]);
      await load(true);
    } catch (error: any) {
      Alert.alert("Grade homework", error?.message || "Could not save this grade.");
    } finally {
      setBusy(null);
    }
  }, [gradeFeedback, gradeScores, load]);

  const gradeAssessment = useCallback(async (attemptId: string) => {
    try {
      const score = Number(gradeScores[attemptId]);
      if (!Number.isFinite(score)) throw new Error("Enter a valid score.");
      setBusy(`grade-${attemptId}`);
      await teacherLearningService.gradeAssessment(attemptId, score, gradeFeedback[attemptId]);
      await load(true);
    } catch (error: any) {
      Alert.alert("Grade assessment", error?.message || "Could not save this grade.");
    } finally {
      setBusy(null);
    }
  }, [gradeFeedback, gradeScores, load]);

  const saveReport = useCallback(async () => {
    try {
      const student = requireStudent();
      if (!reportSummary.trim()) throw new Error("Write a progress summary.");
      setBusy("save-report");
      await teacherLearningService.saveProgressReport({
        studentId: student.student_id,
        lessonId: student.latest_lesson_id,
        subject: student.subject || undefined,
        periodLabel: reportPeriod.trim() || "Current term",
        summary: reportSummary.trim(),
        strengths: commaList(reportStrengths),
        areasForGrowth: commaList(reportGrowth),
        nextSteps: commaList(reportNext),
      });
      setReportSummary("");
      setReportStrengths("");
      setReportGrowth("");
      setReportNext("");
      Alert.alert("Progress report published", "The student and linked guardians can now view it.");
      await load(true);
    } catch (error: any) {
      Alert.alert("Progress report", error?.message || "Could not save the report.");
    } finally {
      setBusy(null);
    }
  }, [load, reportGrowth, reportNext, reportPeriod, reportStrengths, reportSummary, requireStudent]);

  const createGuardianInvite = useCallback(async () => {
    try {
      const student = requireStudent();
      setBusy("guardian-invite");
      const link = await teacherLearningService.createGuardianInvite(
        student.student_id,
        guardianEmail.trim() || undefined,
        relationship.trim() || "parent",
      );
      setGuardianEmail("");
      Alert.alert(
        "Guardian invitation created",
        `Give this code to ${student.student_name}'s guardian:\n\n${link.invite_code}\n\nThey open Parent Access and enter the code.`,
      );
      await load(true);
    } catch (error: any) {
      Alert.alert("Guardian invitation", error?.message || "Could not create the invitation.");
    } finally {
      setBusy(null);
    }
  }, [guardianEmail, load, relationship, requireStudent]);

  const createClass = useCallback(async () => {
    try {
      if (!className.trim()) throw new Error("Enter a class name.");
      const studentIds = selectedStudent ? [selectedStudent.student_id] : [];
      setBusy("create-class");
      await teacherLearningService.createGroup({
        name: className.trim(),
        subject: classSubject.trim() || undefined,
        level: classLevel.trim() || undefined,
        schoolName: schoolName.trim() || undefined,
        studentIds,
      });
      setClassName("");
      setClassSubject("");
      setClassLevel("");
      Alert.alert("Class created", selectedStudent ? `${selectedStudent.student_name} was added.` : "The class is ready.");
      await load(true);
    } catch (error: any) {
      Alert.alert("Class management", error?.message || "Could not create the class.");
    } finally {
      setBusy(null);
    }
  }, [classLevel, className, classSubject, load, schoolName, selectedStudent]);

  const tabButtons: Array<{ key: Tab; label: string; icon: string }> = [
    { key: "homework", label: "Homework", icon: "book-edit-outline" },
    { key: "assessments", label: "Assess", icon: "clipboard-check-outline" },
    { key: "gradebook", label: "Progress", icon: "chart-line" },
    { key: "families", label: "Families", icon: "account-group-outline" },
  ];

  if (loading) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={s.loadingText}>Opening learning ecosystem…</Text>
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
          <Text style={s.headerTitle}>Learning Management</Text>
          <Text style={s.headerSubtitle}>Sprint 5 • Homework to parent reports</Text>
        </View>
        <Pressable style={s.headerButton} onPress={() => load(true)}>
          <MaterialCommunityIcons name="refresh" size={22} color={BLUE} />
        </Pressable>
      </View>

      <View style={s.tabs}>
        {tabButtons.map((item) => {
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
        <Text style={s.pickerLabel}>Student</Text>
        <StudentPicker
          students={dashboard?.students || []}
          selectedId={selectedStudent?.student_id || ""}
          onSelect={(student) => setSelectedStudentId(student.student_id)}
        />

        {tab === "homework" ? (
          <>
            <View style={s.formCard}>
              <SectionHeader icon="book-plus-outline" title="Create homework" subtitle="Publish an assignment to the selected student." />
              <TextInput style={s.input} placeholder="Homework title" value={homeworkTitle} onChangeText={setHomeworkTitle} placeholderTextColor="#94a3b8" />
              <TextInput style={[s.input, s.multiline]} placeholder="Instructions" value={homeworkInstructions} onChangeText={setHomeworkInstructions} multiline textAlignVertical="top" placeholderTextColor="#94a3b8" />
              <View style={s.row}>
                <TextInput style={[s.input, s.flex]} placeholder="Due: YYYY-MM-DD" value={homeworkDue} onChangeText={setHomeworkDue} autoCapitalize="none" placeholderTextColor="#94a3b8" />
                <TextInput style={[s.input, s.pointsInput]} placeholder="Points" value={homeworkPoints} onChangeText={setHomeworkPoints} keyboardType="decimal-pad" placeholderTextColor="#94a3b8" />
              </View>
              <Pressable style={[s.primaryButton, busy === "create-homework" && s.disabled]} onPress={createHomework} disabled={busy === "create-homework" || !selectedStudent}>
                {busy === "create-homework" ? <ActivityIndicator color="#fff" /> : <MaterialCommunityIcons name="send-check" size={18} color="#fff" />}
                <Text style={s.primaryText}>Publish Homework</Text>
              </Pressable>
            </View>

            <SectionHeader icon="clipboard-text-outline" title="Homework records" subtitle={`${selectedAssignments.length} assignment${selectedAssignments.length === 1 ? "" : "s"}`} />
            {!selectedAssignments.length ? <Text style={s.empty}>No homework created for this student.</Text> : null}
            {selectedAssignments.map((assignment) => (
              <View key={assignment.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{assignment.title}</Text>
                    <Text style={s.meta}>{assignment.status.toUpperCase()} • {assignment.max_points} points{assignment.due_at ? ` • Due ${new Date(assignment.due_at).toLocaleDateString()}` : ""}</Text>
                  </View>
                  <MaterialCommunityIcons name={assignment.submission ? "check-circle" : "clock-outline"} size={21} color={assignment.submission ? GREEN : AMBER} />
                </View>
                {assignment.instructions ? <Text style={s.bodyText}>{assignment.instructions}</Text> : null}
                {assignment.submission ? (
                  <View style={s.submissionBox}>
                    <Text style={s.smallLabel}>Student answer</Text>
                    <Text style={s.bodyText}>{assignment.submission.answer_text || "Attachment only"}</Text>
                    <Text style={s.meta}>Current grade: {scoreText(assignment.submission.score, assignment.max_points)}</Text>
                    <View style={s.row}>
                      <TextInput
                        style={[s.input, s.pointsInput]}
                        placeholder="Score"
                        keyboardType="decimal-pad"
                        value={gradeScores[assignment.submission.id] ?? (assignment.submission.score == null ? "" : String(assignment.submission.score))}
                        onChangeText={(value) => setGradeScores((current) => ({ ...current, [assignment.submission!.id]: value }))}
                        placeholderTextColor="#94a3b8"
                      />
                      <TextInput
                        style={[s.input, s.flex]}
                        placeholder="Feedback"
                        value={gradeFeedback[assignment.submission.id] ?? assignment.submission.feedback ?? ""}
                        onChangeText={(value) => setGradeFeedback((current) => ({ ...current, [assignment.submission!.id]: value }))}
                        placeholderTextColor="#94a3b8"
                      />
                    </View>
                    <Pressable
                      style={[s.secondaryButton, busy === `grade-${assignment.submission.id}` && s.disabled]}
                      onPress={() => gradeHomework(assignment.submission!.id)}
                      disabled={busy === `grade-${assignment.submission.id}`}
                    >
                      <MaterialCommunityIcons name="check-decagram-outline" size={17} color={BLUE} />
                      <Text style={s.secondaryText}>Save Grade</Text>
                    </Pressable>
                  </View>
                ) : <Text style={s.pending}>Waiting for the student to submit.</Text>}
              </View>
            ))}
          </>
        ) : null}

        {tab === "assessments" ? (
          <>
            <View style={s.formCard}>
              <SectionHeader icon="clipboard-plus-outline" title="Create assessment" subtitle="Create a quiz, test, practice or exam with its first question." />
              <TextInput style={s.input} placeholder="Assessment title" value={assessmentTitle} onChangeText={setAssessmentTitle} placeholderTextColor="#94a3b8" />
              <TextInput style={s.input} placeholder="Instructions" value={assessmentInstructions} onChangeText={setAssessmentInstructions} placeholderTextColor="#94a3b8" />
              <View style={s.choiceRow}>
                {(["quiz", "test", "practice", "exam"] as const).map((value) => (
                  <Pressable key={value} style={[s.choice, assessmentType === value && s.choiceActive]} onPress={() => setAssessmentType(value)}>
                    <Text style={[s.choiceText, assessmentType === value && s.choiceTextActive]}>{value}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput style={[s.input, s.multiline]} placeholder="First question" value={questionPrompt} onChangeText={setQuestionPrompt} multiline textAlignVertical="top" placeholderTextColor="#94a3b8" />
              <View style={s.choiceRow}>
                {(["short_answer", "long_answer", "multiple_choice", "true_false"] as const).map((value) => (
                  <Pressable key={value} style={[s.choice, questionType === value && s.choiceActive]} onPress={() => setQuestionType(value)}>
                    <Text style={[s.choiceText, questionType === value && s.choiceTextActive]}>{value.replace("_", " ")}</Text>
                  </Pressable>
                ))}
              </View>
              {questionType === "multiple_choice" ? (
                <TextInput style={s.input} placeholder="Choices separated by commas" value={questionOptions} onChangeText={setQuestionOptions} placeholderTextColor="#94a3b8" />
              ) : null}
              {questionType !== "long_answer" ? (
                <TextInput style={s.input} placeholder="Correct answer (optional for written questions)" value={correctAnswer} onChangeText={setCorrectAnswer} placeholderTextColor="#94a3b8" />
              ) : null}
              <View style={s.row}>
                <TextInput style={[s.input, s.flex]} placeholder="Due: YYYY-MM-DD" value={assessmentDue} onChangeText={setAssessmentDue} autoCapitalize="none" placeholderTextColor="#94a3b8" />
                <TextInput style={[s.input, s.pointsInput]} placeholder="Points" value={assessmentPoints} onChangeText={setAssessmentPoints} keyboardType="decimal-pad" placeholderTextColor="#94a3b8" />
              </View>
              <Pressable style={[s.primaryButton, busy === "create-assessment" && s.disabled]} onPress={createAssessment} disabled={busy === "create-assessment" || !selectedStudent}>
                {busy === "create-assessment" ? <ActivityIndicator color="#fff" /> : <MaterialCommunityIcons name="clipboard-check" size={18} color="#fff" />}
                <Text style={s.primaryText}>Publish Assessment</Text>
              </Pressable>
            </View>

            <SectionHeader icon="clipboard-list-outline" title="Assessment records" subtitle={`${selectedAssessments.length} assessment${selectedAssessments.length === 1 ? "" : "s"}`} />
            {!selectedAssessments.length ? <Text style={s.empty}>No assessments created for this student.</Text> : null}
            {selectedAssessments.map((assessment) => (
              <View key={assessment.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{assessment.title}</Text>
                    <Text style={s.meta}>{assessment.assessment_type.toUpperCase()} • {assessment.total_points} points • {assessment.questions.length} question(s)</Text>
                  </View>
                  <MaterialCommunityIcons name={assessment.attempt ? "clipboard-check" : "clipboard-clock-outline"} size={21} color={assessment.attempt ? GREEN : AMBER} />
                </View>
                {assessment.questions.map((question) => (
                  <Text key={question.id} style={s.questionText}>{question.position}. {question.prompt} ({question.points})</Text>
                ))}
                {assessment.attempt ? (
                  <View style={s.submissionBox}>
                    <Text style={s.smallLabel}>Submitted answers</Text>
                    {assessment.questions.map((question) => (
                      <Text key={question.id} style={s.bodyText}>
                        {question.position}. {String(assessment.attempt?.answers?.[question.id] ?? "No answer")}
                      </Text>
                    ))}
                    <Text style={s.meta}>Current grade: {scoreText(assessment.attempt.score, assessment.total_points)}</Text>
                    <View style={s.row}>
                      <TextInput
                        style={[s.input, s.pointsInput]}
                        placeholder="Score"
                        keyboardType="decimal-pad"
                        value={gradeScores[assessment.attempt.id] ?? (assessment.attempt.score == null ? "" : String(assessment.attempt.score))}
                        onChangeText={(value) => setGradeScores((current) => ({ ...current, [assessment.attempt!.id]: value }))}
                        placeholderTextColor="#94a3b8"
                      />
                      <TextInput
                        style={[s.input, s.flex]}
                        placeholder="Feedback"
                        value={gradeFeedback[assessment.attempt.id] ?? assessment.attempt.feedback ?? ""}
                        onChangeText={(value) => setGradeFeedback((current) => ({ ...current, [assessment.attempt!.id]: value }))}
                        placeholderTextColor="#94a3b8"
                      />
                    </View>
                    <Pressable
                      style={[s.secondaryButton, busy === `grade-${assessment.attempt.id}` && s.disabled]}
                      onPress={() => gradeAssessment(assessment.attempt!.id)}
                      disabled={busy === `grade-${assessment.attempt.id}`}
                    >
                      <MaterialCommunityIcons name="check-decagram-outline" size={17} color={BLUE} />
                      <Text style={s.secondaryText}>Save Grade</Text>
                    </Pressable>
                  </View>
                ) : <Text style={s.pending}>Waiting for the student to attempt this assessment.</Text>}
              </View>
            ))}
          </>
        ) : null}

        {tab === "gradebook" ? (
          <>
            <View style={s.formCard}>
              <SectionHeader icon="file-chart-outline" title="Publish progress report" subtitle="Share strengths, growth areas and next steps." />
              <TextInput style={s.input} placeholder="Period, e.g. Semester 1" value={reportPeriod} onChangeText={setReportPeriod} placeholderTextColor="#94a3b8" />
              <TextInput style={[s.input, s.multiline]} placeholder="Progress summary" value={reportSummary} onChangeText={setReportSummary} multiline textAlignVertical="top" placeholderTextColor="#94a3b8" />
              <TextInput style={s.input} placeholder="Strengths, separated by commas" value={reportStrengths} onChangeText={setReportStrengths} placeholderTextColor="#94a3b8" />
              <TextInput style={s.input} placeholder="Areas for growth, separated by commas" value={reportGrowth} onChangeText={setReportGrowth} placeholderTextColor="#94a3b8" />
              <TextInput style={s.input} placeholder="Next steps, separated by commas" value={reportNext} onChangeText={setReportNext} placeholderTextColor="#94a3b8" />
              <Pressable style={[s.primaryButton, busy === "save-report" && s.disabled]} onPress={saveReport} disabled={busy === "save-report" || !selectedStudent}>
                {busy === "save-report" ? <ActivityIndicator color="#fff" /> : <MaterialCommunityIcons name="file-send-outline" size={18} color="#fff" />}
                <Text style={s.primaryText}>Publish Report</Text>
              </Pressable>
            </View>

            <SectionHeader icon="chart-box-outline" title="Gradebook" subtitle={`${selectedGrades.length} graded item${selectedGrades.length === 1 ? "" : "s"}`} />
            {!selectedGrades.length ? <Text style={s.empty}>Grades appear automatically after homework or assessments are marked.</Text> : null}
            {selectedGrades.map((entry) => (
              <View key={entry.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{entry.title}</Text>
                    <Text style={s.meta}>{entry.subject || "General"} • {entry.source_type.replace("_", " ")}</Text>
                  </View>
                  <View style={s.scoreBadge}>
                    <Text style={s.scoreBadgeText}>{entry.percentage == null ? "—" : `${Math.round(entry.percentage)}%`}</Text>
                  </View>
                </View>
                <Text style={s.bodyText}>{scoreText(entry.score, entry.max_points)}</Text>
                {entry.feedback ? <Text style={s.feedback}>{entry.feedback}</Text> : null}
              </View>
            ))}

            <SectionHeader icon="file-account-outline" title="Published reports" subtitle={`${selectedReports.length} report${selectedReports.length === 1 ? "" : "s"}`} />
            {!selectedReports.length ? <Text style={s.empty}>No progress reports published yet.</Text> : null}
            {selectedReports.map((report) => (
              <View key={report.id} style={s.card}>
                <Text style={s.cardTitle}>{report.period_label}</Text>
                <Text style={s.meta}>{report.subject || selectedStudent?.subject || "Learning progress"}</Text>
                <Text style={s.bodyText}>{report.summary}</Text>
                {report.strengths?.length ? <Text style={s.feedback}>Strengths: {report.strengths.join(", ")}</Text> : null}
                {report.areas_for_growth?.length ? <Text style={s.pending}>Growth: {report.areas_for_growth.join(", ")}</Text> : null}
                {report.next_steps?.length ? <Text style={s.bodyText}>Next: {report.next_steps.join(", ")}</Text> : null}
              </View>
            ))}
          </>
        ) : null}

        {tab === "families" ? (
          <>
            <View style={s.formCard}>
              <SectionHeader icon="account-key-outline" title="Invite a guardian" subtitle="Create a secure code for parent access." />
              <TextInput style={s.input} placeholder="Guardian email (recommended)" value={guardianEmail} onChangeText={setGuardianEmail} keyboardType="email-address" autoCapitalize="none" placeholderTextColor="#94a3b8" />
              <TextInput style={s.input} placeholder="Relationship, e.g. parent" value={relationship} onChangeText={setRelationship} placeholderTextColor="#94a3b8" />
              <Pressable style={[s.primaryButton, busy === "guardian-invite" && s.disabled]} onPress={createGuardianInvite} disabled={busy === "guardian-invite" || !selectedStudent}>
                {busy === "guardian-invite" ? <ActivityIndicator color="#fff" /> : <MaterialCommunityIcons name="account-plus-outline" size={18} color="#fff" />}
                <Text style={s.primaryText}>Create Invite Code</Text>
              </Pressable>
            </View>

            <SectionHeader icon="account-multiple-check-outline" title="Guardian access" subtitle={`${selectedGuardianLinks.length} invitation${selectedGuardianLinks.length === 1 ? "" : "s"}`} />
            {!selectedGuardianLinks.length ? <Text style={s.empty}>No guardian invitations for this student.</Text> : null}
            {selectedGuardianLinks.map((link) => (
              <View key={link.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{link.guardian_email || link.relationship}</Text>
                    <Text style={s.meta}>{link.relationship} • {link.status}</Text>
                  </View>
                  <Text style={s.inviteCode}>{link.invite_code}</Text>
                </View>
                <Text style={s.bodyText}>Homework: {link.can_view_homework ? "Visible" : "Hidden"} • Results: {link.can_view_results ? "Visible" : "Hidden"}</Text>
              </View>
            ))}

            <View style={s.formCard}>
              <SectionHeader icon="school-outline" title="Create a class" subtitle="Organize students under a school, academy or private class." />
              <TextInput style={s.input} placeholder="Class name" value={className} onChangeText={setClassName} placeholderTextColor="#94a3b8" />
              <TextInput style={s.input} placeholder="School or academy name (optional)" value={schoolName} onChangeText={setSchoolName} placeholderTextColor="#94a3b8" />
              <View style={s.row}>
                <TextInput style={[s.input, s.flex]} placeholder="Subject" value={classSubject} onChangeText={setClassSubject} placeholderTextColor="#94a3b8" />
                <TextInput style={[s.input, s.flex]} placeholder="Level" value={classLevel} onChangeText={setClassLevel} placeholderTextColor="#94a3b8" />
              </View>
              <Text style={s.hint}>{selectedStudent ? `${selectedStudent.student_name} will be added to this class.` : "Select a student to add."}</Text>
              <Pressable style={[s.primaryButton, busy === "create-class" && s.disabled]} onPress={createClass} disabled={busy === "create-class"}>
                {busy === "create-class" ? <ActivityIndicator color="#fff" /> : <MaterialCommunityIcons name="account-group-outline" size={18} color="#fff" />}
                <Text style={s.primaryText}>Create Class</Text>
              </Pressable>
            </View>

            <SectionHeader icon="google-classroom" title="Classes" subtitle={`${dashboard?.groups.length || 0} active class${dashboard?.groups.length === 1 ? "" : "es"}`} />
            {!dashboard?.groups.length ? <Text style={s.empty}>No classes created yet.</Text> : null}
            {dashboard?.groups.map((group) => (
              <View key={group.id} style={s.card}>
                <Text style={s.cardTitle}>{group.name}</Text>
                <Text style={s.meta}>{group.school_name || "Independent"} • {group.subject || "General"} {group.level ? `• ${group.level}` : ""}</Text>
                <Text style={s.bodyText}>{group.members.length} student{group.members.length === 1 ? "" : "s"}: {group.members.map((item) => item.student_name).filter(Boolean).join(", ") || "No members"}</Text>
              </View>
            ))}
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
  header: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: Platform.OS === "ios" ? 0 : 8,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    backgroundColor: "#fff",
  },
  headerButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  headerSubtitle: { fontSize: 10, fontWeight: "700", color: MUTED, marginTop: 2 },
  tabs: { flexDirection: "row", gap: 5, padding: 8, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: BORDER },
  tab: { flex: 1, minHeight: 48, borderRadius: 13, alignItems: "center", justifyContent: "center", gap: 2 },
  tabActive: { backgroundColor: BLUE },
  tabText: { fontSize: 9, fontWeight: "900", color: MUTED },
  tabTextActive: { color: "#fff" },
  body: { padding: 12, paddingBottom: 40 },
  pickerLabel: { fontSize: 11, fontWeight: "900", color: TEXT, marginBottom: 7 },
  chipScroll: { gap: 7, paddingBottom: 12 },
  studentChip: { maxWidth: 180, flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: BORDER, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#fff" },
  studentChipActive: { backgroundColor: BLUE, borderColor: BLUE },
  studentChipText: { maxWidth: 130, fontSize: 11, fontWeight: "900", color: BLUE },
  studentChipTextActive: { color: "#fff" },
  formCard: { backgroundColor: "#fff", borderWidth: 1, borderColor: BORDER, borderRadius: 18, padding: 13, marginBottom: 17 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 3, marginBottom: 10 },
  sectionIcon: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" },
  sectionTitle: { fontSize: 14, fontWeight: "900", color: TEXT },
  sectionSubtitle: { fontSize: 10, fontWeight: "700", color: MUTED, marginTop: 2 },
  input: { minHeight: 44, borderWidth: 1, borderColor: BORDER, borderRadius: 13, paddingHorizontal: 12, paddingVertical: 9, color: TEXT, backgroundColor: "#f8fbff", fontSize: 12, fontWeight: "700", marginBottom: 8 },
  multiline: { minHeight: 78 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  flex: { flex: 1 },
  pointsInput: { width: 92 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 },
  choice: { borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", paddingHorizontal: 10, paddingVertical: 7 },
  choiceActive: { backgroundColor: BLUE, borderColor: BLUE },
  choiceText: { fontSize: 10, fontWeight: "800", color: MUTED, textTransform: "capitalize" },
  choiceTextActive: { color: "#fff" },
  primaryButton: { minHeight: 46, borderRadius: 14, backgroundColor: BLUE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 3 },
  primaryText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  secondaryButton: { minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  secondaryText: { color: BLUE, fontSize: 11, fontWeight: "900" },
  disabled: { opacity: 0.55 },
  card: { backgroundColor: "#fff", borderWidth: 1, borderColor: BORDER, borderRadius: 17, padding: 13, marginBottom: 9 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 6 },
  cardTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  meta: { fontSize: 9.5, lineHeight: 14, fontWeight: "700", color: MUTED, marginTop: 3 },
  bodyText: { fontSize: 11, lineHeight: 17, fontWeight: "600", color: TEXT, marginTop: 5 },
  questionText: { fontSize: 11, lineHeight: 17, fontWeight: "700", color: TEXT, paddingVertical: 3 },
  submissionBox: { marginTop: 9, borderRadius: 13, backgroundColor: "#f8fbff", borderWidth: 1, borderColor: BORDER, padding: 10 },
  smallLabel: { fontSize: 9, fontWeight: "900", color: BLUE, textTransform: "uppercase" },
  pending: { fontSize: 10.5, fontWeight: "700", color: AMBER, marginTop: 8 },
  feedback: { fontSize: 10.5, lineHeight: 16, fontWeight: "700", color: GREEN, marginTop: 6 },
  empty: { padding: 18, textAlign: "center", fontSize: 11, lineHeight: 17, fontWeight: "700", color: MUTED },
  scoreBadge: { minWidth: 52, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 999, backgroundColor: "#ecfdf5", alignItems: "center" },
  scoreBadgeText: { fontSize: 11, fontWeight: "900", color: GREEN },
  inviteCode: { fontSize: 15, letterSpacing: 1.2, fontWeight: "900", color: BLUE },
  hint: { fontSize: 10, lineHeight: 15, fontWeight: "700", color: MUTED, marginBottom: 7 },
});
