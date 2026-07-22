// app/company-stack/berries-services/private-teacher/teacher/index.tsx
// TEACHER DASHBOARD – incoming requests, my lessons, quick actions

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { teacherService, type TeacherRequestRow, type TeacherLessonRow } from "../../../../../src/services/TeacherService";
import { useTeacherPortalAccess } from "../../../../../src/hooks/useProviderPortalAccess";
import {
  getPhaseLabel, getTeacherAction, isActiveTeacher, normalizeTeacherPhase, type TeacherPhase,
} from "../../../../../src/services/TeacherStateEngine";

const BLUE = "#0f67ff"; const TEXT = "#111827"; const MUTED = "#64748b";
const BORDER = "#dbeafe"; const GREEN = "#10b981"; const AMBER = "#f59e0b"; const RED = "#ef4444";

function statusColor(phase: TeacherPhase): string {
  const m: Record<string,string>={open:AMBER,accepted:BLUE,scheduled:BLUE,classroom_ready:GREEN,in_progress:GREEN,completed:"#6366f1",cancelled:RED,expired:"#9ca3af",disputed:"#f97316"};
  return m[phase]||"#9ca3af";
}

function OpenRequestCard({ item, onAccept, accepting }: { item: TeacherRequestRow; onAccept: () => void; accepting: boolean }) {
  return (
    <View style={s.card}>
      <View style={s.cardTop}>
        <Text style={s.subjectText}>{item.subject}{item.level?` • ${item.level}`:""}</Text>
        <View style={s.modeBadge}><MaterialCommunityIcons name={item.lesson_mode==="online"?"laptop":"map-marker"} size={12} color={MUTED} /><Text style={s.modeText}>{item.lesson_mode==="online"?"Online":"In Person"}</Text></View>
      </View>
      {item.description?<Text style={s.descText} numberOfLines={2}>{item.description}</Text>:null}
      <Text style={s.meta}>{new Date(item.created_at).toLocaleDateString("en-US",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})}{item.budget?` • ${item.currency} ${item.budget}`:""}</Text>
      <Pressable style={[s.acceptBtn, accepting && { opacity: 0.55 }]} onPress={onAccept} disabled={accepting}>
        {accepting ? <ActivityIndicator size="small" color="#fff" /> : <MaterialCommunityIcons name="account-check" size={18} color="#fff" />}
        <Text style={s.acceptText}>{accepting ? "Accepting…" : "Accept Request"}</Text>
      </Pressable>
    </View>
  );
}

function MyLessonCard({ item, onPress }: { item: TeacherLessonRow; onPress: () => void }) {
  const phase = normalizeTeacherPhase(item.status);
  const action = getTeacherAction(phase);
  return (
    <Pressable style={s.card} onPress={onPress}>
      <View style={s.cardTop}>
        <View style={[s.badge,{backgroundColor:statusColor(phase)+"18"}]}>
          <MaterialCommunityIcons name="circle" size={8} color={statusColor(phase)} />
          <Text style={[s.badgeText,{color:statusColor(phase)}]}>{getPhaseLabel(phase)}</Text>
        </View>
        <Text style={s.modeText}>{item.subject}</Text>
      </View>
      {item.scheduled_start && <Text style={s.descText}>{new Date(item.scheduled_start).toLocaleString("en-US",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})} – {item.scheduled_end ? new Date(item.scheduled_end).toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"}) : "…"}</Text>}
      {item.price && <Text style={s.meta}>{item.currency} {item.price}</Text>}
      {action && (
        <View style={[s.actionHint,{backgroundColor:statusColor(phase)+"18"}]}>
          <MaterialCommunityIcons name={(action.icon || "check-circle") as any} size={14} color={statusColor(phase)} />
          <Text style={[s.actionHintText,{color:statusColor(phase)}]}>{action.label}</Text>
        </View>
      )}
    </Pressable>
  );
}

export default function TeacherDashboard() {
  const teacherAccess = useTeacherPortalAccess();
  const [openRequests, setOpenRequests] = useState<TeacherRequestRow[]>([]);
  const [myLessons, setMyLessons] = useState<TeacherLessonRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [open, lessons] = await Promise.all([
        teacherService.getOpenRequestsForMe(),
        teacherService.getTeacherLessons(),
      ]);
      setOpenRequests(open);
      setMyLessons(lessons);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (teacherAccess.loading) return;
    if (!teacherAccess.approved) {
      setLoading(false);
      return;
    }
    load();
  }, [load, teacherAccess.approved, teacherAccess.loading]);

  const handleAccept = useCallback(async (reqId: string) => {
    Alert.alert("Accept request?", "You'll be assigned as the teacher for this lesson. A classroom will be created.", [
      { text: "Cancel", style: "cancel" },
      { text: "Accept", onPress: async () => {
        try {
          setAccepting(reqId);
          const result = await teacherService.acceptRequest(reqId);
          Alert.alert("Accepted!", `Lesson #${result.lessonId.slice(0,8)} created.`, [
            { text: "View", onPress: () => router.push(`/company-stack/berries-services/private-teacher/teacher/lesson?lessonId=${result.lessonId}` as any) },
          ]);
          await load();
        } catch (e: any) { Alert.alert("Error", e?.message || "Could not accept."); }
        finally { setAccepting(null); }
      }},
    ]);
  }, [load]);

  const activeLessons = myLessons.filter(l => isActiveTeacher(normalizeTeacherPhase(l.status)));

  if (loading || teacherAccess.loading) {
    return <SafeAreaView style={s.safe}><View style={s.center}><ActivityIndicator size="large" color={BLUE} /></View></SafeAreaView>;
  }
  if (!teacherAccess.approved) {
    return <SafeAreaView style={s.safe}><View style={s.center}><MaterialCommunityIcons name="shield-lock-outline" size={54} color={AMBER}/><Text style={s.sectionTitle}>Teacher approval required</Text><Text style={[s.emptyText,{textAlign:"center",paddingHorizontal:28}]}>Your teacher profile is {teacherAccess.status.replace(/_/g," ")}. You cannot receive requests or open lessons until an administrator approves you.</Text><Pressable style={[s.acceptBtn,{marginTop:18}]} onPress={()=>router.replace("/company-stack/berries-services/private-teacher/teacher/verification" as any)}><Text style={s.acceptText}>Open verification</Text></Pressable></View></SafeAreaView>;
  }

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>📚 Teacher Dashboard</Text>
        <Pressable style={s.backBtn} onPress={() => router.push("/company-stack/berries-services/private-teacher/teacher/profile" as any)}>
          <MaterialCommunityIcons name="account-circle" size={24} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={s.body}>
        <Pressable
          style={{ marginHorizontal: 14, marginTop: 10, marginBottom: 4, backgroundColor: "#0f67ff", borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}
          onPress={() => {
            const lesson = activeLessons.find((item) => ["classroom_ready", "in_progress"].includes(normalizeTeacherPhase(item.status)));
            if (lesson) router.push(`/company-stack/berries-services/private-teacher/teacher/lesson?lessonId=${lesson.id}` as any);
            else Alert.alert("No open classroom", "Open a scheduled lesson first. The classroom is created from that lesson so every board and participant is restored correctly.");
          }}
        >
          <MaterialCommunityIcons name="presentation" size={20} color="#ffffff" />
          <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: "900" }}>Open Active Classroom</Text>
        </Pressable>

        <View style={s.quickGrid}>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/private-teacher/teacher/materials" as any)}>
            <MaterialCommunityIcons name="bookshelf" size={22} color={BLUE} />
            <Text style={s.quickTitle}>Materials</Text>
          </Pressable>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/private-teacher/teacher/learning" as any)}>
            <MaterialCommunityIcons name="school-outline" size={22} color={BLUE} />
            <Text style={s.quickTitle}>Learning</Text>
          </Pressable>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/private-teacher/teacher/earnings" as any)}>
            <MaterialCommunityIcons name="wallet-outline" size={22} color={AMBER} />
            <Text style={s.quickTitle}>Earnings</Text>
          </Pressable>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/private-teacher/teacher/verification" as any)}>
            <MaterialCommunityIcons name="shield-check" size={22} color={GREEN} />
            <Text style={s.quickTitle}>Verify</Text>
          </Pressable>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/private-teacher/teacher/profile" as any)}>
            <MaterialCommunityIcons name="shield-account" size={22} color={GREEN} />
            <Text style={s.quickTitle}>Profile</Text>
          </Pressable>
        </View>

        {/* Open Requests */}
        <Text style={s.sectionTitle}>Open Lesson Requests</Text>
        {openRequests.length === 0 && (
          <View style={s.emptyMini}><Text style={s.emptyText}>No open requests matching your subjects.</Text></View>
        )}
        {openRequests.map((req) => (
          <OpenRequestCard
            key={req.id}
            item={req}
            onAccept={() => handleAccept(req.id)}
            accepting={accepting === req.id}
          />
        ))}

        {/* My Active Lessons */}
        <Text style={[s.sectionTitle, { marginTop: 20 }]}>My Lessons</Text>
        {activeLessons.length === 0 && myLessons.length === 0 && (
          <View style={s.emptyMini}><Text style={s.emptyText}>No lessons yet.</Text></View>
        )}
        {activeLessons.map((l) => (
          <MyLessonCard
            key={l.id}
            item={l}
            onPress={() => router.push(`/company-stack/berries-services/private-teacher/teacher/lesson?lessonId=${l.id}` as any)}
          />
        ))}

        {/* Past Lessons */}
        {myLessons.filter(l => !isActiveTeacher(normalizeTeacherPhase(l.status))).length > 0 && (
          <>
            <Text style={[s.sectionTitle, { marginTop: 20 }]}>Past Lessons</Text>
            {myLessons.filter(l => !isActiveTeacher(normalizeTeacherPhase(l.status))).map((l) => (
              <MyLessonCard
                key={l.id}
                item={l}
                onPress={() => router.push(`/company-stack/berries-services/private-teacher/teacher/lesson?lessonId=${l.id}` as any)}
              />
            ))}
          </>
        )}

        <View style={{ height: 60 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS==="ios"?0:8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  body: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 30 },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  quickTile: { width: "48%", minHeight: 58, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  quickTitle: { fontSize: 12, fontWeight: "900", color: TEXT },
  sectionTitle: { fontSize: 13, fontWeight: "900", color: TEXT, marginBottom: 8 },
  card: { backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 10 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  subjectText: { fontSize: 14, fontWeight: "900", color: TEXT },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  badgeText: { fontSize: 10, fontWeight: "900" },
  modeBadge: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: "#f1f5f9" },
  modeText: { fontSize: 9, fontWeight: "900", color: MUTED },
  descText: { marginTop: 4, fontSize: 11, fontWeight: "700", color: MUTED },
  meta: { marginTop: 6, fontSize: 10, fontWeight: "600", color: "#94a3b8" },
  acceptBtn: { marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44, borderRadius: 999, backgroundColor: BLUE },
  acceptText: { color: "#fff", fontSize: 14, fontWeight: "900" },
  actionHint: { marginTop: 8, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  actionHintText: { fontSize: 11, fontWeight: "800" },
  emptyMini: { padding: 20, alignItems: "center" },
  emptyText: { fontSize: 12, fontWeight: "700", color: MUTED },
});
