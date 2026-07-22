// app/company-stack/berries-services/private-teacher/teacher/lesson.tsx
// TEACHER LESSON MANAGEMENT – schedule, open classroom, start, complete

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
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

import { teacherService, type TeacherLessonRow, type ClassroomRow, type ClassroomMessageRow, type LessonMaterialRow, type TeachingMaterialRow } from "../../../../../src/services/TeacherService";
import {
  getPhaseLabel,
  getTeacherAction,
  normalizeTeacherPhase,
  type TeacherPhase,
} from "../../../../../src/services/TeacherStateEngine";

const BLUE = "#0f67ff"; const TEXT = "#111827"; const MUTED = "#64748b";
const BORDER = "#dbeafe"; const GREEN = "#10b981"; const AMBER = "#f59e0b"; const RED = "#ef4444";

function statusColor(phase: TeacherPhase): string {
  const m: Record<string,string>={open:AMBER,accepted:BLUE,scheduled:BLUE,classroom_ready:GREEN,in_progress:GREEN,completed:"#6366f1",cancelled:RED,expired:"#9ca3af",disputed:"#f97316"};
  return m[phase]||"#9ca3af";
}

export default function TeacherLessonScreen() {
  const params = useLocalSearchParams<{ lessonId?: string }>();
  const lessonId = params.lessonId || "";

  const [lesson, setLesson] = useState<TeacherLessonRow | null>(null);
  const [classroom, setClassroom] = useState<ClassroomRow | null>(null);
  const [messages, setMessages] = useState<ClassroomMessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [newMsg, setNewMsg] = useState("");
  const [sending, setSending] = useState(false);
  const [scheduleStart, setScheduleStart] = useState("");
  const [scheduleEnd, setScheduleEnd] = useState("");
  const [myMaterials, setMyMaterials] = useState<TeachingMaterialRow[]>([]);
  const [lessonMaterials, setLessonMaterials] = useState<LessonMaterialRow[]>([]);
  const [attachingMaterialId, setAttachingMaterialId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!lessonId) return;
    try {
      setLoading(true);
      const l = await teacherService.getLessonById(lessonId);
      if (l) {
        setLesson(l);
        setScheduleStart(l.scheduled_start || "");
        setScheduleEnd(l.scheduled_end || "");
        const [library, attached] = await Promise.all([
          teacherService.getMyMaterials(),
          teacherService.getLessonMaterials(l.id),
        ]);
        setMyMaterials(library);
        setLessonMaterials(attached);
        const cls = await teacherService.getClassroomByLesson(l.id);
        if (cls) {
          setClassroom(cls);
          const msgs = await teacherService.getMessages(cls.id);
          setMessages(msgs);
        }
      }
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [lessonId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!classroom?.id) return;
    const sub = teacherService.subscribeToMessages(classroom.id, (msg) => {
      setMessages((prev) => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
    });
    return () => { sub.unsubscribe(); };
  }, [classroom?.id]);

  const sendMessage = useCallback(async () => {
    if (!newMsg.trim() || !classroom?.id || sending) return;
    try { setSending(true); await teacherService.sendMessage(classroom.id, newMsg.trim()); setNewMsg(""); }
    catch (e: any) { Alert.alert("Failed", e?.message || "Could not send."); }
    finally { setSending(false); }
  }, [newMsg, classroom?.id, sending]);

  const doAction = useCallback(async () => {
    if (!lesson || acting) return;
    const phase = normalizeTeacherPhase(lesson.status);
    const action = getTeacherAction(phase);
    if (!action) return;

    try {
      setActing(true);
      const nextPhase = action.nextPhase;

      if (nextPhase === "scheduled" && scheduleStart.trim()) {
        const start = new Date(scheduleStart.trim());
        const end = new Date(scheduleEnd.trim());
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
          Alert.alert("Schedule", "Enter a valid start and an end time after it.");
          return;
        }
        const updated = await teacherService.scheduleLesson(lesson.id, start.toISOString(), end.toISOString());
        setLesson(updated);
        Alert.alert("Schedule proposed", "The student must confirm this time before the lesson is booked.");
      } else if (nextPhase === "classroom_ready") {
        const cls = await teacherService.openClassroom(lesson.id);
        setClassroom(cls);
        setLesson((prev) => prev ? { ...prev, status: "classroom_ready" } : null);
      } else if (nextPhase === "in_progress") {
        await teacherService.startLesson(lesson.id);
        setLesson((prev) => prev ? { ...prev, status: "in_progress" } : null);
      } else if (nextPhase === "completed") {
        await teacherService.completeLesson(lesson.id);
        setLesson((prev) => prev ? { ...prev, status: "completed" } : null);
      } else {
        Alert.alert("Not implemented", `Action: ${action.label}`);
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not perform action.");
    } finally {
      setActing(false);
    }
  }, [lesson, acting, scheduleStart, scheduleEnd]);

  const openClassroom = useCallback(() => {
    if (!classroom?.id) return;
    router.push(`/company-stack/berries-services/private-teacher/classroom-v1?classroomId=${classroom.id}` as any);
  }, [classroom?.id]);

  const attachMaterial = useCallback(async (materialId: string) => {
    if (!lesson?.id || attachingMaterialId) return;
    try {
      setAttachingMaterialId(materialId);
      await teacherService.attachMaterialToLesson(lesson.id, materialId);
      setLessonMaterials(await teacherService.getLessonMaterials(lesson.id));
    } catch (e: any) {
      Alert.alert("Material", e?.message || "Could not attach material.");
    } finally {
      setAttachingMaterialId(null);
    }
  }, [attachingMaterialId, lesson?.id]);

  const openMaterial = useCallback(async (material: TeachingMaterialRow) => {
    try {
      const url = await teacherService.getMaterialUrl(material);
      if (url) await Linking.openURL(url);
    } catch (e: any) {
      Alert.alert("Material", e?.message || "Could not open material.");
    }
  }, []);

  if (loading) {
    return <SafeAreaView style={s.safe}><View style={s.center}><ActivityIndicator size="large" color={BLUE} /></View></SafeAreaView>;
  }
  if (!lesson) {
    return <SafeAreaView style={s.safe}><View style={s.center}><Text style={s.emptyTitle}>Lesson not found</Text></View></SafeAreaView>;
  }

  const phase = normalizeTeacherPhase(lesson.status);
  const action = getTeacherAction(phase);

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={s.headerTitle}>{lesson.subject}</Text>
          <View style={[s.statusPill, { backgroundColor: statusColor(phase) + "20" }]}>
            <MaterialCommunityIcons name="circle" size={8} color={statusColor(phase)} />
            <Text style={[s.statusPillText, { color: statusColor(phase) }]}>{getPhaseLabel(phase)}</Text>
          </View>
        </View>
        <View style={s.backBtn} />
      </View>

      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {/* Details */}
        <View style={s.detailCard}>
          <DetailRow icon="book-open-variant" label="Mode" value={lesson.lesson_mode} />
          <DetailRow icon="account-group" label="Type" value={lesson.lesson_type} />
          {lesson.scheduled_start && <DetailRow icon="clock-outline" label="Start" value={lesson.scheduled_start} />}
          {lesson.scheduled_end && <DetailRow icon="clock-outline" label="End" value={lesson.scheduled_end} />}
          {lesson.price && <DetailRow icon="currency-usd" label="Price" value={`${lesson.currency} ${lesson.price}`} />}
        </View>

        <Text style={s.sectionTitle}>Lesson Materials</Text>
        <View style={s.materialCard}>
          {lessonMaterials.length === 0 && <Text style={s.chatEmpty}>No materials attached yet</Text>}
          {lessonMaterials.map((row) => row.material ? (
            <Pressable key={row.id} style={s.materialRow} onPress={() => openMaterial(row.material!)}>
              <MaterialCommunityIcons name="file-document-outline" size={18} color={BLUE} />
              <View style={{ flex: 1 }}>
                <Text style={s.materialTitle} numberOfLines={1}>{row.material.title}</Text>
                <Text style={s.materialMeta} numberOfLines={1}>{row.material.visibility.replace(/_/g, " ")}</Text>
              </View>
              <MaterialCommunityIcons name="open-in-new" size={16} color={MUTED} />
            </Pressable>
          ) : null)}
        </View>

        {myMaterials.length > 0 && (
          <>
            <Text style={s.sectionTitle}>Attach From Library</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.libraryRow}>
              {myMaterials.map((material) => {
                const attached = lessonMaterials.some((row) => row.material_id === material.id);
                return (
                  <Pressable
                    key={material.id}
                    style={[s.libraryChip, attached && s.libraryChipAttached]}
                    onPress={() => attached ? openMaterial(material) : attachMaterial(material.id)}
                    disabled={attachingMaterialId === material.id}
                  >
                    {attachingMaterialId === material.id ? <ActivityIndicator size="small" color={BLUE} /> : (
                      <MaterialCommunityIcons name={attached ? "check-circle" : "plus-circle-outline"} size={16} color={attached ? GREEN : BLUE} />
                    )}
                    <Text style={s.libraryChipText} numberOfLines={1}>{material.title}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        )}

        {/* Schedule form */}
        {phase === "accepted" && (
          <>
            <Text style={s.sectionTitle}>Propose Schedule</Text>
            {lesson.schedule_status === "proposed" && (
              <Text style={s.scheduleNotice}>Waiting for the student to confirm this proposed time.</Text>
            )}
            {lesson.schedule_status === "declined" && (
              <Text style={[s.scheduleNotice, { color: RED }]}>The student requested another time. Send a new proposal.</Text>
            )}
            <TextInput style={s.input} placeholder="Start time (e.g. 2025-07-10 14:00)" placeholderTextColor="#94a3b8" value={scheduleStart} onChangeText={setScheduleStart} />
            <TextInput style={s.input} placeholder="End time" placeholderTextColor="#94a3b8" value={scheduleEnd} onChangeText={setScheduleEnd} />
          </>
        )}

        {/* Action button */}
        {action && (
          <Pressable style={[s.actionBtn, acting && { opacity: 0.55 }]} onPress={doAction} disabled={acting}>
            {acting ? <ActivityIndicator color="#fff" size="small" /> : (
              <>
                <MaterialCommunityIcons name={(action.icon || "check-circle") as any} size={20} color="#fff" />
                <Text style={s.actionText}>{action.label}</Text>
              </>
            )}
          </Pressable>
        )}

        {/* Classroom button */}
        {(phase === "classroom_ready" || phase === "in_progress") && classroom && (
          <Pressable style={[s.actionBtn, { backgroundColor: GREEN }]} onPress={openClassroom}>
            <MaterialCommunityIcons name="monitor" size={20} color="#fff" />
            <Text style={s.actionText}>{phase === "in_progress" ? "Rejoin Classroom" : "Open Classroom"}</Text>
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

            <View style={s.chatInputRow}>
              <TextInput style={s.chatInput} placeholder="Message…" placeholderTextColor="#94a3b8" value={newMsg} onChangeText={setNewMsg} multiline />
              <Pressable style={[s.sendBtn, (!newMsg.trim() || sending) && { opacity: 0.45 }]} onPress={sendMessage} disabled={!newMsg.trim() || sending}>
                {sending ? <ActivityIndicator color="#fff" size="small" /> : <MaterialCommunityIcons name="send" size={20} color="#fff" />}
              </Pressable>
            </View>
          </>
        )}

        <View style={{ height: 120 }} />
      </ScrollView>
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
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS==="ios"?0:8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 15, fontWeight: "900", color: TEXT },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, marginTop: 4 },
  statusPillText: { fontSize: 10, fontWeight: "900" },
  body: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 30 },
  sectionTitle: { fontSize: 12, fontWeight: "900", color: TEXT, marginTop: 16, marginBottom: 8 },
  scheduleNotice: { marginBottom: 8, fontSize: 11, fontWeight: "800", color: AMBER },
  detailCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 14, gap: 8 },
  detailRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  detailLabel: { width: 60, fontSize: 10, fontWeight: "800", color: MUTED },
  detailValue: { flex: 1, fontSize: 12, fontWeight: "700", color: TEXT },
  materialCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 12, minHeight: 58 },
  materialRow: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#f1f5f9" },
  materialTitle: { fontSize: 12, fontWeight: "900", color: TEXT },
  materialMeta: { marginTop: 2, fontSize: 9, fontWeight: "700", color: MUTED, textTransform: "capitalize" },
  libraryRow: { gap: 8, paddingRight: 16 },
  libraryChip: { maxWidth: 180, minHeight: 38, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff" },
  libraryChipAttached: { backgroundColor: GREEN + "10", borderColor: GREEN + "55" },
  libraryChipText: { flexShrink: 1, fontSize: 11, fontWeight: "800", color: TEXT },
  input: { borderWidth: 1, borderColor: BORDER, borderRadius: 14, backgroundColor: "#fff", paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, fontWeight: "700", color: TEXT, marginBottom: 8 },
  actionBtn: { marginTop: 14, minHeight: 52, borderRadius: 999, backgroundColor: BLUE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  actionText: { color: "#fff", fontSize: 16, fontWeight: "900" },
  chatCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 12, minHeight: 80 },
  chatEmpty: { fontSize: 11, fontWeight: "700", color: MUTED, textAlign: "center", paddingVertical: 20 },
  chatBubble: { alignSelf: "flex-start", maxWidth: "85%", backgroundColor: "#eff6ff", borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 6 },
  chatText: { fontSize: 12, fontWeight: "700", color: TEXT },
  chatTime: { fontSize: 8, fontWeight: "600", color: MUTED, marginTop: 4 },
  chatInputRow: { flexDirection: "row", gap: 8, alignItems: "flex-end", marginTop: 8 },
  chatInput: { flex: 1, minHeight: 42, maxHeight: 100, borderRadius: 20, backgroundColor: "#f1f5f9", paddingHorizontal: 14, paddingVertical: 10, fontSize: 12, fontWeight: "700", color: TEXT },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 16, fontWeight: "900", color: TEXT },
});
