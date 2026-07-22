import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import type { ClassroomParticipant } from "./ClassroomTypes";
import type { ClassroomSession } from "./ClassroomSession";

export function TeacherControlsPanel({
  visible,
  classroomId,
  boardLocked,
  forceFollowTeacher,
  participants,
  session,
  onClose,
  onBoardLocked,
}: {
  visible: boolean;
  classroomId: string;
  boardLocked: boolean;
  forceFollowTeacher: boolean;
  participants: ClassroomParticipant[];
  session: ClassroomSession;
  onClose: () => void;
  onBoardLocked: (locked: boolean) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const students = participants.filter((participant) => participant.role !== "teacher" && !participant.leftAt);
  const act = async (key: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try { await action(); } catch (error: any) { Alert.alert("Classroom control", error?.message || "The control could not be applied."); } finally { setBusy(null); }
  };
  const muteAll = () => act("mute-all", async () => {
    await session.controls.muteAll(classroomId, true);
    await session.media.moderate(classroomId, "mute-microphone");
  });
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.shade}><View style={styles.panel}>
        <View style={styles.header}><View><Text style={styles.title}>Classroom management</Text><Text style={styles.subtitle}>{students.length} active student{students.length === 1 ? "" : "s"}</Text></View><Pressable onPress={onClose}><MaterialCommunityIcons name="close" size={23} color="#64748b" /></Pressable></View>
        <View style={styles.classControls}>
          <Pressable style={styles.bigControl} onPress={muteAll} disabled={Boolean(busy)}>{busy === "mute-all" ? <ActivityIndicator color="#0f67ff" /> : <MaterialCommunityIcons name="microphone-off" size={21} color="#0f67ff" />}<Text style={styles.bigText}>Mute all</Text></Pressable>
          <Pressable style={styles.bigControl} onPress={() => act("unmute-all", () => session.controls.muteAll(classroomId, false))} disabled={Boolean(busy)}><MaterialCommunityIcons name="microphone-question" size={21} color="#0f67ff" /><Text style={styles.bigText}>Allow microphones</Text></Pressable>
          <View style={styles.lockControl}><MaterialCommunityIcons name={boardLocked ? "lock" : "lock-open-outline"} size={21} color="#0f67ff" /><View style={{ flex: 1 }}><Text style={styles.bigText}>Lock board</Text><Text style={styles.controlHelp}>Students can view, but cannot add or change board objects.</Text></View><Switch value={boardLocked} onValueChange={(locked) => act("board", async () => { await session.controls.setBoardLocked(classroomId, locked); onBoardLocked(locked); })} /></View>
          <View style={styles.lockControl}><MaterialCommunityIcons name="crosshairs-gps" size={21} color="#0f67ff" /><View style={{ flex: 1 }}><Text style={styles.bigText}>Keep students with teacher</Text><Text style={styles.controlHelp}>Students follow your board camera, layout and presentation page.</Text></View><Switch value={forceFollowTeacher} onValueChange={(enabled) => act("follow", async () => { await session.updateLiveState({ forceFollowTeacher: enabled }); })} /></View>
        </View>
        <ScrollView contentContainerStyle={styles.list}>
          {!students.length && <Text style={styles.empty}>Students will appear here when they join.</Text>}
          {students.map((participant) => <View key={participant.id} style={styles.studentCard}>
            <View style={styles.studentTop}><View style={styles.avatar}><Text style={styles.avatarText}>{participant.displayName.slice(0, 2).toUpperCase()}</Text></View><View style={{ flex: 1 }}><Text style={styles.name}>{participant.displayName}</Text><Text style={styles.status}>{participant.handRaisedAt ? "✋ Hand raised" : participant.activity} · {attendanceLabel(participant)}</Text></View>{participant.handRaisedAt && <Pressable style={styles.lower} onPress={() => act(`hand-${participant.id}`, () => session.controls.lowerParticipantHand(classroomId, participant.id))}><Text style={styles.lowerText}>Lower hand</Text></Pressable>}</View>
            <ControlSwitch label={participant.canDraw ? "Board access: can write" : "Board access: view only"} icon={participant.canDraw ? "pencil" : "pencil-off-outline"} value={participant.canDraw} onChange={(value) => act(`draw-${participant.id}`, () => session.controls.setParticipantPermissions(classroomId, participant.id, { canDraw: value }))} />
            <ControlSwitch label="Can speak" icon="account-voice" value={participant.canSpeak} onChange={(value) => act(`speak-${participant.id}`, () => session.controls.setParticipantPermissions(classroomId, participant.id, { canSpeak: value, teacherMuted: !value }))} />
            <ControlSwitch label="Teacher muted" icon="microphone-off" value={participant.teacherMuted} onChange={(value) => act(`mute-${participant.id}`, async () => { await session.controls.setParticipantPermissions(classroomId, participant.id, { teacherMuted: value }); if (value) await session.media.moderate(classroomId, "mute-microphone", participant.userId); })} />
            <ControlSwitch label="Camera disabled" icon="video-off" value={participant.videoDisabled} onChange={(value) => act(`video-${participant.id}`, async () => { await session.controls.setParticipantPermissions(classroomId, participant.id, { videoDisabled: value }); if (value) await session.media.moderate(classroomId, "disable-camera", participant.userId); })} />
            <ControlSwitch label="Can use class chat" icon="message-text-outline" value={participant.canChat} onChange={(value) => act(`chat-${participant.id}`, () => session.controls.setParticipantPermissions(classroomId, participant.id, { canChat: value }))} />
            <ControlSwitch label="Can share files" icon="paperclip" value={participant.canShareMaterials} onChange={(value) => act(`files-${participant.id}`, () => session.controls.setParticipantPermissions(classroomId, participant.id, { canShareMaterials: value }))} />
            <ControlSwitch label="Can present materials" icon="presentation-play" value={participant.canPresent} onChange={(value) => act(`present-${participant.id}`, () => session.controls.setParticipantPermissions(classroomId, participant.id, { canPresent: value }))} />
            <ControlSwitch label="Can share screen" icon="monitor-share" value={participant.canScreenShare} onChange={(value) => act(`screen-${participant.id}`, async () => { await session.controls.setParticipantPermissions(classroomId, participant.id, { canScreenShare: value }); if (!value) await session.media.moderate(classroomId, "disable-screen-share", participant.userId); })} />
            <Pressable style={styles.remove} onPress={() => Alert.alert("Remove student?", `${participant.displayName} will be disconnected from this classroom.`, [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: () => act(`remove-${participant.id}`, async () => { await session.controls.removeParticipant(classroomId, participant.id); await session.media.moderate(classroomId, "remove-participant", participant.userId); }) }])}><MaterialCommunityIcons name="account-remove-outline" size={16} color="#dc2626" /><Text style={styles.removeText}>Remove from classroom</Text></Pressable>
          </View>)}
        </ScrollView>
      </View></View>
    </Modal>
  );
}

function attendanceLabel(participant: ClassroomParticipant): string {
  const joined = Date.parse(participant.joinedAt);
  if (!Number.isFinite(joined)) return "connected";
  const lastSeen = participant.lastSeenAt ? Date.parse(participant.lastSeenAt) : Date.now();
  const minutes = Math.max(0, Math.floor((Math.max(joined, lastSeen) - joined) / 60_000));
  return minutes < 1 ? "just joined" : `${minutes} min in class`;
}

function ControlSwitch({ label, icon, value, onChange }: { label: string; icon: string; value: boolean; onChange: (value: boolean) => void }) {
  return <View style={styles.switchRow}><MaterialCommunityIcons name={icon as any} size={17} color="#475569" /><Text style={styles.switchLabel}>{label}</Text><Switch value={value} onValueChange={onChange} /></View>;
}

const styles = StyleSheet.create({
  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0f172a77" }, panel: { height: "88%", borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: "#f8fbff", overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 15, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe" }, title: { fontSize: 17, fontWeight: "900", color: "#111827" }, subtitle: { marginTop: 2, fontSize: 10, color: "#64748b", fontWeight: "700" },
  classControls: { padding: 10, gap: 8, backgroundColor: "#eff6ff" }, bigControl: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 9, backgroundColor: "#fff", borderWidth: 1, borderColor: "#bfdbfe" }, bigText: { fontSize: 11, fontWeight: "900", color: "#1e293b" }, controlHelp: { marginTop: 2, color: "#64748b", fontSize: 8, fontWeight: "700" }, lockControl: { minHeight: 54, paddingHorizontal: 12, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 9, backgroundColor: "#fff", borderWidth: 1, borderColor: "#bfdbfe" },
  list: { padding: 10, gap: 10, paddingBottom: 36 }, empty: { textAlign: "center", marginTop: 40, color: "#94a3b8", fontWeight: "700" }, studentCard: { borderRadius: 16, padding: 12, backgroundColor: "#fff", borderWidth: 1, borderColor: "#dbeafe" },
  studentTop: { flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 8 }, avatar: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "#0f67ff" }, avatarText: { color: "#fff", fontWeight: "900" }, name: { color: "#111827", fontSize: 12, fontWeight: "900" }, status: { marginTop: 2, color: "#64748b", fontSize: 9, fontWeight: "700", textTransform: "capitalize" }, lower: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9, backgroundColor: "#fef3c7" }, lowerText: { color: "#92400e", fontSize: 9, fontWeight: "900" },
  switchRow: { minHeight: 39, flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: "#f1f5f9" }, switchLabel: { flex: 1, color: "#334155", fontSize: 10, fontWeight: "800" },
  remove: { marginTop: 7, minHeight: 38, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: "#fef2f2" }, removeText: { color: "#dc2626", fontSize: 10, fontWeight: "900" },
});
