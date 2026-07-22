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
  type GuardianLearningDashboard,
} from "../../../../src/services/TeacherLearningService";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const AMBER = "#f59e0b";
const BG = "#f7fbff";

function gradeText(score: number | null | undefined, max: number | null | undefined): string {
  if (score == null) return "Awaiting grade";
  return max == null ? String(score) : `${score} / ${max}`;
}

export default function ParentLearningScreen() {
  const [dashboard, setDashboard] = useState<GuardianLearningDashboard | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [accepting, setAccepting] = useState(false);

  const load = useCallback(async (refresh = false) => {
    try {
      if (refresh) setRefreshing(true); else setLoading(true);
      const next = await teacherLearningService.getGuardianDashboard();
      setDashboard(next);
      setSelectedStudentId((current) => current || next.children[0]?.student_id || "");
    } catch (error: any) {
      Alert.alert("Parent access", error?.message || "Could not load linked students.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const acceptInvite = useCallback(async () => {
    try {
      if (!inviteCode.trim()) throw new Error("Enter the invitation code from the teacher.");
      setAccepting(true);
      const link = await teacherLearningService.acceptGuardianInvite(inviteCode);
      setInviteCode("");
      setSelectedStudentId(link.student_id);
      Alert.alert("Access connected", "You can now follow this student's homework, assessments and progress.");
      await load(true);
    } catch (error: any) {
      Alert.alert("Invitation code", error?.message || "This code could not be accepted.");
    } finally {
      setAccepting(false);
    }
  }, [inviteCode, load]);

  const children = dashboard?.children || [];
  const selectedChild = children.find((item) => item.student_id === selectedStudentId) || children[0] || null;

  const assignments = useMemo(
    () => (dashboard?.assignments || []).filter((item) => !selectedChild || item.student_id === selectedChild.student_id),
    [dashboard?.assignments, selectedChild],
  );
  const assessments = useMemo(
    () => (dashboard?.assessments || []).filter((item) => !selectedChild || item.student_id === selectedChild.student_id),
    [dashboard?.assessments, selectedChild],
  );
  const grades = useMemo(
    () => (dashboard?.gradebook || []).filter((item) => !selectedChild || item.student_id === selectedChild.student_id),
    [dashboard?.gradebook, selectedChild],
  );
  const reports = useMemo(
    () => (dashboard?.progress_reports || []).filter((item) => !selectedChild || item.student_id === selectedChild.student_id),
    [dashboard?.progress_reports, selectedChild],
  );

  if (loading) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={s.loadingText}>Opening parent access…</Text>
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
          <Text style={s.headerTitle}>Parent Access</Text>
          <Text style={s.headerSubtitle}>Homework, results and teacher progress reports</Text>
        </View>
        <Pressable style={s.headerButton} onPress={() => load(true)}>
          <MaterialCommunityIcons name="refresh" size={22} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={BLUE} />}
      >
        <View style={s.inviteCard}>
          <View style={s.inviteHeader}>
            <View style={s.inviteIcon}>
              <MaterialCommunityIcons name="account-key-outline" size={23} color={BLUE} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.inviteTitle}>Connect to a student</Text>
              <Text style={s.inviteSub}>Ask the teacher for a 10-character guardian invitation code.</Text>
            </View>
          </View>
          <View style={s.inviteRow}>
            <TextInput
              style={s.codeInput}
              placeholder="INVITE CODE"
              value={inviteCode}
              onChangeText={(value) => setInviteCode(value.toUpperCase())}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={10}
              placeholderTextColor="#94a3b8"
            />
            <Pressable style={[s.connectButton, accepting && s.disabled]} onPress={acceptInvite} disabled={accepting}>
              {accepting ? <ActivityIndicator color="#fff" size="small" /> : <MaterialCommunityIcons name="link-variant" size={19} color="#fff" />}
            </Pressable>
          </View>
        </View>

        {children.length ? (
          <>
            <Text style={s.label}>Linked students</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.childRow}>
              {children.map((child) => {
                const active = child.student_id === selectedChild?.student_id;
                return (
                  <Pressable
                    key={child.id}
                    style={[s.childChip, active && s.childChipActive]}
                    onPress={() => setSelectedStudentId(child.student_id)}
                  >
                    <MaterialCommunityIcons name="account-school-outline" size={17} color={active ? "#fff" : BLUE} />
                    <Text style={[s.childText, active && s.childTextActive]}>{child.student_name || "Student"}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={s.summaryGrid}>
              <View style={s.summaryTile}>
                <Text style={s.summaryNumber}>{assignments.filter((item) => !item.submission).length}</Text>
                <Text style={s.summaryLabel}>Homework due</Text>
              </View>
              <View style={s.summaryTile}>
                <Text style={s.summaryNumber}>{assessments.filter((item) => !item.attempt).length}</Text>
                <Text style={s.summaryLabel}>Assessments due</Text>
              </View>
              <View style={s.summaryTile}>
                <Text style={s.summaryNumber}>{grades.length}</Text>
                <Text style={s.summaryLabel}>Grades</Text>
              </View>
            </View>

            <Text style={s.sectionTitle}>Homework</Text>
            {!assignments.length ? <Text style={s.empty}>No published homework for this student.</Text> : null}
            {assignments.map((assignment) => (
              <View key={assignment.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{assignment.title}</Text>
                    <Text style={s.meta}>{assignment.due_at ? `Due ${new Date(assignment.due_at).toLocaleDateString()}` : "No deadline"} • {assignment.max_points} points</Text>
                  </View>
                  <MaterialCommunityIcons name={assignment.submission ? "check-circle-outline" : "clock-alert-outline"} size={22} color={assignment.submission ? GREEN : AMBER} />
                </View>
                {assignment.instructions ? <Text style={s.bodyText}>{assignment.instructions}</Text> : null}
                <Text style={s.statusText}>{assignment.submission ? `${assignment.submission.status}: ${gradeText(assignment.submission.score, assignment.max_points)}` : "Not submitted"}</Text>
                {assignment.submission?.feedback ? <Text style={s.feedback}>Teacher feedback: {assignment.submission.feedback}</Text> : null}
              </View>
            ))}

            <Text style={s.sectionTitle}>Assessments</Text>
            {!assessments.length ? <Text style={s.empty}>No published assessments for this student.</Text> : null}
            {assessments.map((assessment) => (
              <View key={assessment.id} style={s.card}>
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{assessment.title}</Text>
                    <Text style={s.meta}>{assessment.assessment_type.toUpperCase()} • {assessment.total_points} points</Text>
                  </View>
                  <MaterialCommunityIcons name={assessment.attempt ? "clipboard-check-outline" : "clipboard-clock-outline"} size={22} color={assessment.attempt ? GREEN : AMBER} />
                </View>
                <Text style={s.statusText}>{assessment.attempt ? `${assessment.attempt.status}: ${gradeText(assessment.attempt.score, assessment.total_points)}` : "Not attempted"}</Text>
                {assessment.attempt?.feedback ? <Text style={s.feedback}>Teacher feedback: {assessment.attempt.feedback}</Text> : null}
              </View>
            ))}

            <Text style={s.sectionTitle}>Gradebook</Text>
            {!grades.length ? <Text style={s.empty}>No grades published yet.</Text> : null}
            {grades.map((entry) => (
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
                <Text style={s.bodyText}>{gradeText(entry.score, entry.max_points)}</Text>
                {entry.feedback ? <Text style={s.feedback}>{entry.feedback}</Text> : null}
              </View>
            ))}

            <Text style={s.sectionTitle}>Progress reports</Text>
            {!reports.length ? <Text style={s.empty}>No progress report has been published yet.</Text> : null}
            {reports.map((report) => (
              <View key={report.id} style={s.card}>
                <Text style={s.cardTitle}>{report.period_label}</Text>
                <Text style={s.meta}>{report.subject || "Learning progress"}</Text>
                <Text style={s.bodyText}>{report.summary}</Text>
                {report.strengths?.length ? <Text style={s.feedback}>Strengths: {report.strengths.join(", ")}</Text> : null}
                {report.areas_for_growth?.length ? <Text style={s.growth}>Growth: {report.areas_for_growth.join(", ")}</Text> : null}
                {report.next_steps?.length ? <Text style={s.bodyText}>Next steps: {report.next_steps.join(", ")}</Text> : null}
              </View>
            ))}
          </>
        ) : (
          <View style={s.noChildren}>
            <MaterialCommunityIcons name="account-child-outline" size={54} color={MUTED} />
            <Text style={s.noChildrenTitle}>No student connected</Text>
            <Text style={s.noChildrenText}>Enter the invitation code supplied by the teacher. Parent access only shows information the teacher has shared.</Text>
          </View>
        )}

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
  body: { padding: 12, paddingBottom: 40 },
  inviteCard: { backgroundColor: "#fff", borderWidth: 1, borderColor: BORDER, borderRadius: 18, padding: 14, marginBottom: 15 },
  inviteHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  inviteIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center" },
  inviteTitle: { fontSize: 14, fontWeight: "900", color: TEXT },
  inviteSub: { fontSize: 10, lineHeight: 15, fontWeight: "700", color: MUTED, marginTop: 2 },
  inviteRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  codeInput: { flex: 1, minHeight: 46, borderWidth: 1, borderColor: BORDER, borderRadius: 14, backgroundColor: "#f8fbff", paddingHorizontal: 14, fontSize: 15, letterSpacing: 1.2, fontWeight: "900", color: TEXT },
  connectButton: { width: 52, minHeight: 46, borderRadius: 14, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.55 },
  label: { fontSize: 11, fontWeight: "900", color: TEXT, marginBottom: 7 },
  childRow: { gap: 7, paddingBottom: 13 },
  childChip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: BORDER, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#fff" },
  childChipActive: { backgroundColor: BLUE, borderColor: BLUE },
  childText: { fontSize: 11, fontWeight: "900", color: BLUE },
  childTextActive: { color: "#fff" },
  summaryGrid: { flexDirection: "row", gap: 8, marginBottom: 18 },
  summaryTile: { flex: 1, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", alignItems: "center", paddingVertical: 13 },
  summaryNumber: { fontSize: 20, fontWeight: "900", color: BLUE },
  summaryLabel: { fontSize: 8.5, fontWeight: "800", color: MUTED, marginTop: 2, textAlign: "center" },
  sectionTitle: { fontSize: 14, fontWeight: "900", color: TEXT, marginTop: 4, marginBottom: 8 },
  card: { backgroundColor: "#fff", borderWidth: 1, borderColor: BORDER, borderRadius: 17, padding: 13, marginBottom: 9 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 6 },
  cardTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  meta: { fontSize: 9.5, lineHeight: 14, fontWeight: "700", color: MUTED, marginTop: 3 },
  bodyText: { fontSize: 11, lineHeight: 17, fontWeight: "600", color: TEXT, marginTop: 5 },
  statusText: { fontSize: 10.5, fontWeight: "800", color: BLUE, marginTop: 7 },
  feedback: { fontSize: 10.5, lineHeight: 16, fontWeight: "700", color: GREEN, marginTop: 5 },
  growth: { fontSize: 10.5, lineHeight: 16, fontWeight: "700", color: AMBER, marginTop: 5 },
  gradeBadge: { minWidth: 55, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#ecfdf5", alignItems: "center" },
  gradeBadgeText: { fontSize: 12, fontWeight: "900", color: GREEN },
  empty: { padding: 18, textAlign: "center", fontSize: 11, lineHeight: 17, fontWeight: "700", color: MUTED },
  noChildren: { alignItems: "center", paddingHorizontal: 25, paddingVertical: 55 },
  noChildrenTitle: { fontSize: 16, fontWeight: "900", color: TEXT, marginTop: 13 },
  noChildrenText: { fontSize: 11, lineHeight: 18, fontWeight: "700", color: MUTED, textAlign: "center", marginTop: 6 },
});
