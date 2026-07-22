// app/company-stack/berries-services/private-teacher/tracking.tsx
// STUDENT LESSON TRACKING – status, chat with teacher, notes, classroom link

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { teacherService, type TeacherRequestRow, type TeacherLessonRow, type ClassroomMessageRow, type ClassroomRow, type LessonMaterialRow, type TeacherRecordingRow, type TeachingMaterialRow, type TeacherProfile } from "../../../../src/services/TeacherService";
import {
  getPhaseLabel,
  getStudentAction,
  isActiveTeacher,
  isTerminalTeacher,
  normalizeTeacherPhase,
  type TeacherPhase,
} from "../../../../src/services/TeacherStateEngine";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const RED = "#ef4444";
const AMBER = "#f59e0b";

function statusColor(phase: TeacherPhase): string {
  const m: Record<string, string> = {
    open: AMBER, accepted: BLUE, scheduled: BLUE,
    classroom_ready: GREEN, in_progress: GREEN,
    completed: "#6366f1", cancelled: RED,
    expired: "#9ca3af", disputed: "#f97316",
  };
  return m[phase] || "#9ca3af";
}

function progressSteps(phase: TeacherPhase): { label: string; done: boolean; current: boolean }[] {
  const all: TeacherPhase[] = ["open", "accepted", "scheduled", "classroom_ready", "in_progress", "completed"];
  const idx = all.indexOf(phase);
  return all.map((p, i) => ({ label: getPhaseLabel(p), done: i < idx, current: i === idx }));
}

function StatusBar({ phase }: { phase: TeacherPhase }) {
  const msgs: Record<string, { icon: string; text: string; bg: string }> = {
    open: { icon: "magnify", text: "Looking for a teacher…", bg: AMBER + "30" },
    accepted: { icon: "account-check", text: "Teacher accepted your request", bg: BLUE + "30" },
    scheduled: { icon: "calendar-check", text: "Lesson scheduled", bg: BLUE + "30" },
    classroom_ready: { icon: "monitor", text: "Classroom is ready — join now!", bg: GREEN + "30" },
    in_progress: { icon: "school", text: "Lesson in progress", bg: GREEN + "30" },
    completed: { icon: "check-circle", text: "Lesson completed — please review", bg: "#6366f1" + "30" },
    cancelled: { icon: "close-circle", text: "Cancelled", bg: RED + "30" },
    expired: { icon: "timer-off", text: "Expired", bg: "#9ca3af" + "30" },
    disputed: { icon: "alert-circle", text: "Disputed", bg: "#f97316" + "30" },
  };
  const info = msgs[phase] || msgs.open;
  return (
    <View style={[statusStyles.bar, { backgroundColor: info.bg }]}>
      <MaterialCommunityIcons name={info.icon as any} size={18} color={statusColor(phase)} />
      <Text style={[statusStyles.text, { color: statusColor(phase) }]}>{info.text}</Text>
    </View>
  );
}
const statusStyles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, marginHorizontal: 14, marginTop: 10 },
  text: { fontSize: 13, fontWeight: "900", flex: 1 },
});

export default function TeacherTrackingScreen() {
  const params = useLocalSearchParams<{ requestId?: string }>();
  const requestId = params.requestId || "";

  const [request, setRequest] = useState<TeacherRequestRow | null>(null);
  const [lesson, setLesson] = useState<TeacherLessonRow | null>(null);
  const [classroom, setClassroom] = useState<ClassroomRow | null>(null);
  const [messages, setMessages] = useState<ClassroomMessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [newMsg, setNewMsg] = useState("");
  const [sending, setSending] = useState(false);
  const [acting, setActing] = useState(false);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [lessonMaterials, setLessonMaterials] = useState<LessonMaterialRow[]>([]);
  const [recordings, setRecordings] = useState<TeacherRecordingRow[]>([]);
  const [noteText, setNoteText] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [respondingToSchedule, setRespondingToSchedule] = useState(false);
  const [acceptedTeacher, setAcceptedTeacher] = useState<TeacherProfile | null>(null);

  const scrollRef = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    if (!requestId) return;
    try {
      setLoading(true);
      const req = await teacherService.getRequestById(requestId);
      if (req) {
        setRequest(req);
        // Find the associated lesson
        const lessons = await teacherService.getMyLessons();
        const foundLesson = lessons?.find((l: any) => l.request_id === req.id);
        if (foundLesson) {
          setLesson(foundLesson);
          const [attachedMaterials, lessonRecordings, note] = await Promise.all([
            teacherService.getLessonMaterials(foundLesson.id),
            teacherService.getLessonRecordings(foundLesson.id),
            teacherService.getLessonNote(foundLesson.id),
          ]);
          setLessonMaterials(attachedMaterials);
          setRecordings(lessonRecordings);
          setNoteText(note?.note || "");
          const cls = await teacherService.getClassroomByLesson(foundLesson.id);
          if (cls) {
            setClassroom(cls);
            const msgs = await teacherService.getMessages(cls.id);
            setMessages(msgs);
          }
        }
      }
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [requestId]);

  useEffect(() => { load(); }, [load]);

  // Realtime
  useEffect(() => {
    if (!requestId) return;
    const reqSub = teacherService.subscribeToRequest(requestId, (row) => setRequest(row));
    return () => { reqSub.unsubscribe(); };
  }, [requestId]);

  useEffect(() => {
    if (!lesson?.id) return;
    const lessonSub = teacherService.subscribeToLesson(lesson.id, (row) => setLesson(row));
    return () => { lessonSub.unsubscribe(); };
  }, [lesson?.id]);

  useEffect(() => {
    const teacherId = request?.accepted_teacher_id;
    if (!teacherId) { setAcceptedTeacher(null); return; }
    let active = true;
    teacherService.getProfileById(teacherId)
      .then((profile) => { if (active) setAcceptedTeacher(profile); })
      .catch(() => { if (active) setAcceptedTeacher(null); });
    return () => { active = false; };
  }, [request?.accepted_teacher_id]);

  useEffect(() => {
    if (!classroom?.id) return;
    const msgSub = teacherService.subscribeToMessages(classroom.id, (msg) => {
      setMessages((prev) => prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]);
    });
    return () => { msgSub.unsubscribe(); };
  }, [classroom?.id]);

  // Scroll
  useEffect(() => {
    if (messages.length > 0) setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
  }, [messages.length]);

  const sendMessage = useCallback(async () => {
    if (!newMsg.trim() || !classroom?.id || sending) return;
    try { setSending(true); await teacherService.sendMessage(classroom.id, newMsg.trim()); setNewMsg(""); }
    catch (e: any) { Alert.alert("Failed", e?.message || "Could not send."); }
    finally { setSending(false); }
  }, [newMsg, classroom?.id, sending]);

  const joinClassroom = useCallback(async () => {
    if (!classroom?.id) return;
    router.push(`/company-stack/berries-services/private-teacher/classroom-v1?classroomId=${classroom.id}` as any);
  }, [classroom?.id]);

  const confirmLesson = useCallback(async () => {
    if (!lesson?.id) return;
    Alert.alert("Confirm completion?", "Was the lesson satisfactory?", [
      { text: "Not yet", style: "cancel" },
      { text: "Yes, Done!", onPress: () => setRatingOpen(true) },
    ]);
  }, [lesson?.id]);

  const submitReview = useCallback(async () => {
    if (!lesson?.id || submittingReview) return;
    try {
      setSubmittingReview(true);
      await teacherService.submitReview(lesson.id, lesson.teacher_id, rating, ratingComment.trim() || undefined);
      Alert.alert("Thanks!", "Your review has been submitted.", [{ text: "OK", onPress: () => router.back() }]);
    } catch (e: any) { Alert.alert("Error", e?.message || "Could not submit."); }
    finally { setSubmittingReview(false); }
  }, [lesson, rating, ratingComment, submittingReview]);

  const cancelRequest = useCallback(async () => {
    if (!requestId || acting) return;
    Alert.alert("Cancel request?", "This will close your request.", [
      { text: "Keep", style: "cancel" },
      { text: "Cancel", style: "destructive", onPress: async () => {
        try { setActing(true); await teacherService.cancelRequest(requestId); setRequest((prev) => prev ? { ...prev, status: "cancelled" } : null); }
        catch (e: any) { Alert.alert("Error", e?.message || "Could not cancel."); }
        finally { setActing(false); }
      }},
    ]);
  }, [requestId, acting]);

  const openMaterial = useCallback(async (material: TeachingMaterialRow) => {
    try {
      const url = await teacherService.getMaterialUrl(material);
      if (url) await Linking.openURL(url);
    } catch (e: any) {
      Alert.alert("Material", e?.message || "Could not open material.");
    }
  }, []);

  const saveNote = useCallback(async () => {
    if (!lesson?.id || savingNote) return;
    try {
      setSavingNote(true);
      await teacherService.saveLessonNote(lesson.id, noteText);
      Alert.alert("Saved", "Your private lesson note was saved.");
    } catch (e: any) {
      Alert.alert("Notes", e?.message || "Could not save note.");
    } finally {
      setSavingNote(false);
    }
  }, [lesson?.id, noteText, savingNote]);

  const respondToSchedule = useCallback(async (accept: boolean) => {
    if (!lesson?.id || respondingToSchedule) return;
    try {
      setRespondingToSchedule(true);
      const updated = await teacherService.respondToSchedule(lesson.id, accept);
      setLesson(updated);
      if (accept) {
        setRequest((prev) => prev ? {
          ...prev,
          status: "scheduled",
          preferred_start: updated.scheduled_start,
          preferred_end: updated.scheduled_end,
        } : prev);
        Alert.alert("Lesson booked", "The class time is confirmed for both you and the teacher.");
      } else {
        Alert.alert("Teacher notified", "The teacher can send you another time proposal.");
      }
    } catch (e: any) {
      Alert.alert("Schedule", e?.message || "Could not respond to this schedule.");
    } finally {
      setRespondingToSchedule(false);
    }
  }, [lesson?.id, respondingToSchedule]);

  const phase: TeacherPhase = normalizeTeacherPhase(request?.status || "open");
  const action = getStudentAction(phase);
  const isCancellable = ["open", "accepted", "scheduled", "classroom_ready"].includes(phase);

  if (!requestId) {
    return <SafeAreaView style={s.safe}><View style={s.center}><Text style={s.emptyTitle}>No request ID.</Text></View></SafeAreaView>;
  }
  if (loading) {
    return <SafeAreaView style={s.safe}><View style={s.center}><ActivityIndicator size="large" color={BLUE} /></View></SafeAreaView>;
  }
  if (!request) {
    return <SafeAreaView style={s.safe}><View style={s.center}><MaterialCommunityIcons name="alert-circle" size={48} color={MUTED} /><Text style={s.emptyTitle}>Request not found</Text></View></SafeAreaView>;
  }

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={s.headerTitle}>{request.subject}{request.level ? ` • ${request.level}` : ""}</Text>
          <View style={[s.statusPill, { backgroundColor: statusColor(phase) + "20" }]}>
            <MaterialCommunityIcons name="circle" size={8} color={statusColor(phase)} />
            <Text style={[s.statusPillText, { color: statusColor(phase) }]}>{getPhaseLabel(phase)}</Text>
          </View>
        </View>
        <View style={s.backBtn} />
      </View>

      <StatusBar phase={phase} />

      <ScrollView ref={scrollRef} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {acceptedTeacher && (
          <Pressable
            style={s.teacherCard}
            onPress={() => router.push(`/company-stack/berries-services/private-teacher/profile?teacherId=${acceptedTeacher.id}` as any)}
          >
            <View style={s.teacherAvatar}>
              <Text style={s.teacherAvatarText}>{(acceptedTeacher.display_name || acceptedTeacher.full_name).charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.teacherLabel}>YOUR TEACHER</Text>
              <Text style={s.teacherName}>{acceptedTeacher.display_name || acceptedTeacher.full_name}</Text>
              <Text style={s.teacherMeta}>★ {Number(acceptedTeacher.rating || 0).toFixed(1)} · {acceptedTeacher.total_lessons || 0} lessons</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={20} color={MUTED} />
          </Pressable>
        )}

        {/* Progress */}
        <Text style={s.sectionTitle}>Progress</Text>
        <View style={s.progressCard}>
          {progressSteps(phase).map((step, i) => (
            <View key={step.label} style={s.progressStep}>
              <View style={[s.progressDot, step.done && s.progressDotDone, step.current && s.progressDotCurrent]}>
                {step.done ? <MaterialCommunityIcons name="check" size={12} color="#fff" /> :
                 step.current ? <MaterialCommunityIcons name="circle-medium" size={12} color="#fff" /> :
                 <View style={s.progressDotEmpty} />}
              </View>
              <Text style={[s.progressLabel, (step.done || step.current) && s.progressLabelActive]}>{step.label}</Text>
              {i < progressSteps(phase).length - 1 && <View style={[s.progressLine, step.done && s.progressLineDone]} />}
            </View>
          ))}
        </View>

        {/* Details */}
        <Text style={s.sectionTitle}>Details</Text>
        <View style={s.detailCard}>
          <DetailRow icon="book-open-variant" label="Mode" value={request.lesson_mode === "online" ? "Online" : request.lesson_mode} />
          <DetailRow icon="account-group" label="Type" value={request.lesson_type === "one_on_one" ? "One-on-One" : "Group"} />
          {request.preferred_start && <DetailRow icon="clock-outline" label="Start" value={request.preferred_start} />}
          {request.preferred_end && <DetailRow icon="clock-outline" label="End" value={request.preferred_end} />}
          {request.budget && <DetailRow icon="currency-usd" label="Budget" value={`${request.currency} ${request.budget}`} />}
          {request.address && <DetailRow icon="map-marker" label="Address" value={request.address} />}
          {request.description && <DetailRow icon="text-box-outline" label="Description" value={request.description} />}
        </View>

        {lesson?.schedule_status === "proposed" && lesson.scheduled_start && lesson.scheduled_end && (
          <View style={s.scheduleCard}>
            <MaterialCommunityIcons name="calendar-clock" size={24} color={BLUE} />
            <View style={{ flex: 1 }}>
              <Text style={s.scheduleTitle}>Teacher proposed a class time</Text>
              <Text style={s.scheduleTime}>{new Date(lesson.scheduled_start).toLocaleString()} – {new Date(lesson.scheduled_end).toLocaleTimeString()}</Text>
            </View>
            <View style={s.scheduleActions}>
              <Pressable style={s.declineScheduleBtn} onPress={() => respondToSchedule(false)} disabled={respondingToSchedule}>
                <Text style={s.declineScheduleText}>Another time</Text>
              </Pressable>
              <Pressable style={s.confirmScheduleBtn} onPress={() => respondToSchedule(true)} disabled={respondingToSchedule}>
                {respondingToSchedule ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.confirmScheduleText}>Confirm</Text>}
              </Pressable>
            </View>
          </View>
        )}

        {(lessonMaterials.length > 0 || recordings.length > 0) && (
          <>
            <Text style={s.sectionTitle}>Teacher Library</Text>
            <View style={s.libraryCard}>
              {lessonMaterials.map((row) => row.material ? (
                <Pressable key={row.id} style={s.libraryRow} onPress={() => openMaterial(row.material!)}>
                  <MaterialCommunityIcons name="file-document-outline" size={18} color={BLUE} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.libraryTitle} numberOfLines={1}>{row.material.title}</Text>
                    <Text style={s.libraryMeta} numberOfLines={1}>{row.material.visibility.replace(/_/g, " ")}</Text>
                  </View>
                  <MaterialCommunityIcons name="open-in-new" size={16} color={MUTED} />
                </Pressable>
              ) : null)}
              {recordings.map((recording) => recording.file_url ? (
                <Pressable key={recording.id} style={s.libraryRow} onPress={() => Linking.openURL(recording.file_url!)}>
                  <MaterialCommunityIcons name="record-rec" size={18} color={RED} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.libraryTitle}>Lesson Recording</Text>
                    <Text style={s.libraryMeta}>{recording.duration_seconds ? `${Math.round(recording.duration_seconds / 60)} min` : "Replay"}</Text>
                  </View>
                  <MaterialCommunityIcons name="play-circle-outline" size={18} color={MUTED} />
                </Pressable>
              ) : null)}
            </View>
          </>
        )}

        {lesson?.id && (
          <>
            <Text style={s.sectionTitle}>Private Notes</Text>
            <View style={s.notesCard}>
              <TextInput
                style={s.notesInput}
                placeholder="Write your private lesson notes..."
                placeholderTextColor="#94a3b8"
                value={noteText}
                onChangeText={setNoteText}
                multiline
                textAlignVertical="top"
              />
              <Pressable style={[s.saveNoteBtn, savingNote && { opacity: 0.55 }]} onPress={saveNote} disabled={savingNote}>
                {savingNote ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.saveNoteText}>Save Note</Text>}
              </Pressable>
            </View>
          </>
        )}

        {/* Classroom button */}
        {phase === "classroom_ready" && classroom && (
          <Pressable style={s.classroomBtn} onPress={joinClassroom}>
            <MaterialCommunityIcons name="monitor" size={24} color="#fff" />
            <Text style={s.classroomBtnText}>Join Classroom</Text>
          </Pressable>
        )}

        {phase === "in_progress" && classroom && (
          <Pressable style={s.classroomBtn} onPress={joinClassroom}>
            <MaterialCommunityIcons name="school" size={24} color="#fff" />
            <Text style={s.classroomBtnText}>Rejoin Classroom</Text>
          </Pressable>
        )}

        {/* Chat */}
        {classroom?.id && (
          <>
            <Text style={s.sectionTitle}>Messages</Text>
            <View style={s.chatCard}>
              {messages.length === 0 && <Text style={s.chatEmpty}>No messages yet</Text>}
              {messages.map((msg) => (
                <View key={msg.id} style={s.chatBubble}>
                  <Text style={s.chatText}>{msg.message}</Text>
                  <Text style={s.chatTime}>{new Date(msg.created_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {/* Review */}
        {ratingOpen && (
          <>
            <Text style={s.sectionTitle}>Rate Your Teacher</Text>
            <View style={s.ratingCard}>
              <View style={s.ratingStars}>
                {[1,2,3,4,5].map((star) => (
                  <Pressable key={star} onPress={() => setRating(star)} hitSlop={10}>
                    <MaterialCommunityIcons name={star <= rating ? "star" : "star-outline"} size={36} color={star <= rating ? AMBER : MUTED} />
                  </Pressable>
                ))}
              </View>
              <TextInput style={s.ratingInput} placeholder="Add a comment (optional)" placeholderTextColor="#94a3b8" value={ratingComment} onChangeText={setRatingComment} multiline />
              <Pressable style={[s.ratingBtn, submittingReview && { opacity: 0.55 }]} onPress={submitReview} disabled={submittingReview}>
                {submittingReview ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.ratingBtnText}>Submit Review</Text>}
              </Pressable>
            </View>
          </>
        )}

        {isTerminalTeacher(phase) && phase !== "completed" && (
          <View style={s.terminalRow}>
            <MaterialCommunityIcons name="information" size={18} color={MUTED} />
            <Text style={s.terminalText}>This request is {getPhaseLabel(phase).toLowerCase()}.</Text>
          </View>
        )}

        <View style={{ height: 120 }} />
      </ScrollView>

      {/* Footer */}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}>
        <View style={s.footer}>
          {/* Chat input */}
          {classroom?.id && (
            <View style={s.chatInputRow}>
              <TextInput
                style={s.chatInput}
                placeholder="Message your teacher…"
                placeholderTextColor="#94a3b8"
                value={newMsg}
                onChangeText={setNewMsg}
                multiline
              />
              <Pressable style={[s.sendBtn, (!newMsg.trim() || sending) && { opacity: 0.45 }]} onPress={sendMessage} disabled={!newMsg.trim() || sending}>
                {sending ? <ActivityIndicator color="#fff" size="small" /> : <MaterialCommunityIcons name="send" size={20} color="#fff" />}
              </Pressable>
            </View>
          )}

          {/* Confirm */}
          {action && phase === "completed" && !ratingOpen && (
            <Pressable style={[s.actionBtn, acting && { opacity: 0.55 }]} onPress={confirmLesson} disabled={acting}>
              {acting ? <ActivityIndicator color="#fff" size="small" /> : <><MaterialCommunityIcons name="check-circle" size={20} color="#fff" /><Text style={s.actionText}>{action.label}</Text></>}
            </Pressable>
          )}

          {isCancellable && (
            <Pressable style={s.cancelBtn} onPress={cancelRequest} disabled={acting}>
              <Text style={s.cancelText}>Cancel Request</Text>
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function DetailRow({ icon, label, value }: { icon: keyof typeof MaterialCommunityIcons.glyphMap; label: string; value: string }) {
  return (
    <View style={s.detailRow}>
      <MaterialCommunityIcons name={icon} size={14} color={MUTED} />
      <Text style={s.detailLabel}>{label}</Text>
      <Text style={s.detailValue} numberOfLines={2}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 30 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 15, fontWeight: "900", color: TEXT },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, marginTop: 4 },
  statusPillText: { fontSize: 10, fontWeight: "900" },
  body: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 30 },
  sectionTitle: { fontSize: 12, fontWeight: "900", color: TEXT, marginTop: 16, marginBottom: 8 },
  teacherCard: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", padding: 14, marginBottom: 4 },
  teacherAvatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  teacherAvatarText: { color: "#fff", fontSize: 18, fontWeight: "900" },
  teacherLabel: { fontSize: 9, fontWeight: "900", color: BLUE, letterSpacing: 0.8 },
  teacherName: { marginTop: 2, fontSize: 14, fontWeight: "900", color: TEXT },
  teacherMeta: { marginTop: 3, fontSize: 10, fontWeight: "700", color: MUTED },

  progressCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 14 },
  progressStep: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  progressDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: "#e2e8f0", alignItems: "center", justifyContent: "center" },
  progressDotDone: { backgroundColor: GREEN },
  progressDotCurrent: { backgroundColor: BLUE },
  progressDotEmpty: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#cbd5e1" },
  progressLabel: { flex: 1, fontSize: 11, fontWeight: "700", color: MUTED },
  progressLabelActive: { color: TEXT, fontWeight: "900" },
  progressLine: { position: "absolute", left: 11, top: 28, width: 2, height: 14, backgroundColor: "#e2e8f0" },
  progressLineDone: { backgroundColor: GREEN },

  detailCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 14, gap: 8 },
  detailRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  detailLabel: { width: 70, fontSize: 10, fontWeight: "800", color: MUTED },
  detailValue: { flex: 1, fontSize: 12, fontWeight: "700", color: TEXT },
  scheduleCard: { marginTop: 14, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#eff6ff", padding: 14, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10 },
  scheduleTitle: { fontSize: 12, fontWeight: "900", color: TEXT },
  scheduleTime: { marginTop: 3, fontSize: 11, fontWeight: "700", color: MUTED },
  scheduleActions: { width: "100%", flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  declineScheduleBtn: { minHeight: 38, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  declineScheduleText: { fontSize: 11, fontWeight: "900", color: MUTED },
  confirmScheduleBtn: { minWidth: 94, minHeight: 38, paddingHorizontal: 16, borderRadius: 999, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  confirmScheduleText: { fontSize: 11, fontWeight: "900", color: "#fff" },
  libraryCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 12 },
  libraryRow: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#f1f5f9" },
  libraryTitle: { fontSize: 12, fontWeight: "900", color: TEXT },
  libraryMeta: { marginTop: 2, fontSize: 9, fontWeight: "700", color: MUTED, textTransform: "capitalize" },
  notesCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 12 },
  notesInput: { minHeight: 100, borderRadius: 14, backgroundColor: "#f8fbff", paddingHorizontal: 12, paddingVertical: 10, fontSize: 12, fontWeight: "700", color: TEXT },
  saveNoteBtn: { marginTop: 10, minHeight: 42, borderRadius: 999, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  saveNoteText: { color: "#fff", fontSize: 13, fontWeight: "900" },

  classroomBtn: {
    marginTop: 14, minHeight: 52, borderRadius: 999, backgroundColor: GREEN,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
  },
  classroomBtnText: { color: "#fff", fontSize: 16, fontWeight: "900" },

  chatCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 12, minHeight: 80 },
  chatEmpty: { fontSize: 11, fontWeight: "700", color: MUTED, textAlign: "center", paddingVertical: 20 },
  chatBubble: { alignSelf: "flex-start", maxWidth: "85%", backgroundColor: "#eff6ff", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 6 },
  chatText: { fontSize: 12, fontWeight: "700", color: TEXT },
  chatTime: { fontSize: 8, fontWeight: "600", color: MUTED, marginTop: 4 },

  ratingCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 16, alignItems: "center" },
  ratingStars: { flexDirection: "row", gap: 6, marginBottom: 12 },
  ratingInput: { width: "100%", minHeight: 60, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#f8fbff", padding: 10, fontSize: 12, fontWeight: "700", color: TEXT, textAlignVertical: "top", marginBottom: 12 },
  ratingBtn: { width: "100%", minHeight: 44, borderRadius: 999, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  ratingBtnText: { color: "#fff", fontSize: 13, fontWeight: "900" },

  terminalRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16, padding: 14, backgroundColor: "#f1f5f9", borderRadius: 14 },
  terminalText: { fontSize: 12, fontWeight: "700", color: MUTED },

  footer: { paddingHorizontal: 14, paddingVertical: 12, paddingBottom: Platform.OS === "ios" ? 30 : 16, borderTopWidth: 1, borderTopColor: BORDER, backgroundColor: "#fff", gap: 8 },
  chatInputRow: { flexDirection: "row", gap: 8, alignItems: "flex-end" },
  chatInput: { flex: 1, minHeight: 42, maxHeight: 100, borderRadius: 20, backgroundColor: "#f1f5f9", paddingHorizontal: 14, paddingVertical: 10, fontSize: 12, fontWeight: "700", color: TEXT },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  actionBtn: { minHeight: 48, borderRadius: 999, backgroundColor: BLUE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  actionText: { color: "#fff", fontSize: 14, fontWeight: "900" },
  cancelBtn: { minHeight: 40, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  cancelText: { color: RED, fontSize: 12, fontWeight: "900" },
  emptyTitle: { fontSize: 16, fontWeight: "900", color: TEXT, textAlign: "center", marginTop: 14 },
});
