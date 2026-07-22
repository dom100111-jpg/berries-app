import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  AudioSession,
  LiveKitRoom,
  VideoTrack,
  isTrackReference,
  type TrackReferenceOrPlaceholder,
  useLocalParticipant,
  useTracks,
} from "@livekit/react-native";
import { ScreenCapturePickerView } from "@livekit/react-native-webrtc";
import { Track } from "livekit-client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { findNodeHandle, NativeModules, PanResponder, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { ClassroomLayoutMode, ClassroomMediaCredentials, ClassroomParticipant, ParticipantLayout } from "./ClassroomTypes";
import type { ClassroomSession } from "./ClassroomSession";

export type LocalMediaState = {
  cameraOn: boolean;
  micOn: boolean;
  screenShareOn: boolean;
  toggleCamera: () => Promise<void>;
  toggleMicrophone: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
};

type Props = {
  credentials: ClassroomMediaCredentials;
  session: ClassroomSession;
  participants: ClassroomParticipant[];
  boardSize: { width: number; height: number };
  onLocalMedia: (state: LocalMediaState) => void;
  layoutMode?: ClassroomLayoutMode;
};

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "B";
}

function LocalMediaController({ participant, session, onState }: { participant: ClassroomParticipant | null; session: ClassroomSession; onState: (state: LocalMediaState) => void }) {
  const { localParticipant, isCameraEnabled, isMicrophoneEnabled, isScreenShareEnabled } = useLocalParticipant();
  const classroomId = participant?.classroomId;
  const screenCaptureRef = useRef<any>(null);
  const screenShareAllowed = participant?.role === "teacher" || participant?.canScreenShare !== false;

  useEffect(() => {
    if (participant?.teacherMuted && isMicrophoneEnabled) localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
    if (participant?.videoDisabled && isCameraEnabled) localParticipant.setCameraEnabled(false).catch(() => undefined);
    if (!screenShareAllowed && isScreenShareEnabled) localParticipant.setScreenShareEnabled(false).catch(() => undefined);
  }, [isCameraEnabled, isMicrophoneEnabled, isScreenShareEnabled, localParticipant, participant?.teacherMuted, participant?.videoDisabled, screenShareAllowed]);
  useEffect(() => {
    if (classroomId) session.controls.setMyMedia(classroomId, isCameraEnabled, isMicrophoneEnabled).catch(() => undefined);
  }, [classroomId, isCameraEnabled, isMicrophoneEnabled, session.controls]);

  const state = useMemo<LocalMediaState>(() => ({
    cameraOn: isCameraEnabled,
    micOn: isMicrophoneEnabled,
    screenShareOn: isScreenShareEnabled,
    toggleCamera: async () => {
      if (!classroomId || participant?.videoDisabled) return;
      const next = !localParticipant.isCameraEnabled;
      await localParticipant.setCameraEnabled(next);
      await session.controls.setMyMedia(classroomId, next, localParticipant.isMicrophoneEnabled);
    },
    toggleMicrophone: async () => {
      if (!classroomId || participant?.teacherMuted || participant?.canSpeak === false) return;
      const next = !localParticipant.isMicrophoneEnabled;
      await localParticipant.setMicrophoneEnabled(next);
      await session.controls.setMyMedia(classroomId, localParticipant.isCameraEnabled, next);
    },
    toggleScreenShare: async () => {
      if (!classroomId || !screenShareAllowed) return;
      const next = !isScreenShareEnabled;
      if (next && Platform.OS === "ios") {
        const reactTag = findNodeHandle(screenCaptureRef.current);
        if (!reactTag) throw new Error("The iOS screen-capture picker is not ready.");
        await NativeModules.ScreenCapturePickerViewManager.show(reactTag);
      }
      await localParticipant.setScreenShareEnabled(next);
    },
  }), [classroomId, isCameraEnabled, isMicrophoneEnabled, isScreenShareEnabled, localParticipant, participant?.canSpeak, participant?.teacherMuted, participant?.videoDisabled, screenShareAllowed, session.controls]);
  useEffect(() => onState(state), [onState, state]);
  return Platform.OS === "ios" ? <View style={styles.screenPicker}><ScreenCapturePickerView ref={screenCaptureRef} /></View> : null;
}

function FloatingParticipant({ participant, track, canArrange, boardSize, session }: { participant: ClassroomParticipant; track?: TrackReferenceOrPlaceholder; canArrange: boolean; boardSize: { width: number; height: number }; session: ClassroomSession }) {
  const [layout, setLayout] = useState(participant.layout);
  const layoutRef = useRef(layout);
  const origin = useRef(layout);
  useEffect(() => { setLayout(participant.layout); layoutRef.current = participant.layout; }, [participant.layout]);

  const save = (next: ParticipantLayout) => session.controls.saveLayout(participant.classroomId, participant.id, next).catch(() => undefined);
  const drag = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => canArrange,
    onMoveShouldSetPanResponder: (_, gesture) => canArrange && Math.abs(gesture.dx) + Math.abs(gesture.dy) > 3,
    onPanResponderGrant: () => { origin.current = layoutRef.current; },
    onPanResponderMove: (_, gesture) => {
      const next = { ...origin.current, x: Math.max(0, Math.min(boardSize.width - origin.current.width, origin.current.x + gesture.dx)), y: Math.max(0, Math.min(boardSize.height - origin.current.height, origin.current.y + gesture.dy)) };
      layoutRef.current = next; setLayout(next);
    },
    onPanResponderRelease: () => save(layoutRef.current),
  }), [boardSize.height, boardSize.width, canArrange]);
  const resize = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => canArrange,
    onMoveShouldSetPanResponder: () => canArrange,
    onPanResponderGrant: () => { origin.current = layoutRef.current; },
    onPanResponderMove: (_, gesture) => {
      const size = Math.max(72, Math.min(240, Math.max(origin.current.width + gesture.dx, origin.current.height + gesture.dy)));
      const next = { ...origin.current, width: size, height: size };
      layoutRef.current = next; setLayout(next);
    },
    onPanResponderRelease: () => save(layoutRef.current),
  }), [canArrange]);
  const update = (changes: Partial<ParticipantLayout>) => {
    const next = { ...layoutRef.current, ...changes };
    layoutRef.current = next; setLayout(next); save(next);
  };
  const videoVisible = participant.cameraOn && !participant.videoDisabled && track && isTrackReference(track) && !layout.minimized;

  return (
    <View style={[styles.bubble, layout.pinned && styles.pinned, { left: layout.x, top: layout.y, width: layout.minimized ? 58 : layout.width, height: layout.minimized ? 58 : layout.height, borderRadius: layout.minimized ? 29 : Math.min(24, layout.width / 4) }]}>
      <View style={StyleSheet.absoluteFill} {...drag.panHandlers}>
        {videoVisible ? <VideoTrack trackRef={track} style={styles.video} objectFit="cover" /> : <View style={styles.avatarFallback}><Text style={styles.initials}>{initials(participant.displayName)}</Text></View>}
      </View>
      {participant.handRaisedAt && <View style={styles.hand}><Text style={styles.handText}>✋</Text></View>}
      {participant.reaction && participant.reaction !== "raise-hand" && <View style={styles.reaction}><Text>{participant.reaction === "thumbs-up" ? "👍" : participant.reaction === "clap" ? "👏" : participant.reaction === "heart" ? "❤️" : "😄"}</Text></View>}
      <View style={styles.nameBar} pointerEvents="none"><View style={[styles.statusDot, { backgroundColor: participant.activity === "disconnected" ? "#94a3b8" : participant.activity === "idle" ? "#f59e0b" : "#22c55e" }]} /><Text style={styles.nameText} numberOfLines={1}>{participant.displayName}</Text>{!participant.micOn && <MaterialCommunityIcons name="microphone-off" size={11} color="#fff" />}</View>
      {canArrange && !layout.minimized && <>
        <Pressable style={styles.minimize} onPress={() => update({ minimized: true })}><MaterialCommunityIcons name="minus" size={15} color="#fff" /></Pressable>
        <Pressable style={styles.pin} onPress={() => update({ pinned: !layout.pinned })}><MaterialCommunityIcons name={layout.pinned ? "pin" : "pin-outline"} size={13} color="#fff" /></Pressable>
        <View {...resize.panHandlers} style={styles.resize}><MaterialCommunityIcons name="resize-bottom-right" size={15} color="#fff" /></View>
      </>}
      {canArrange && layout.minimized && <Pressable style={StyleSheet.absoluteFill} onPress={() => update({ minimized: false })} />}
    </View>
  );
}

function RoomContent({ session, participants, boardSize, onLocalMedia, layoutMode = "board" }: Omit<Props, "credentials">) {
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]);
  const screenTracks = useTracks([{ source: Track.Source.ScreenShare, withPlaceholder: false }]);
  const activeScreenTrack = screenTracks.find(isTrackReference);
  const context = session.getState().context;
  const isMyScreen = Boolean(activeScreenTrack && activeScreenTrack.participant.identity === context?.identity.userId);
  const me = participants.find((participant) => participant.userId === context?.identity.userId) || null;
  const canArrangeAll = context?.identity.role === "teacher";
  const activeParticipants = participants.filter((participant) => !participant.leftAt && (layoutMode !== "focus" || participant.layout.pinned));
  const isGrid = layoutMode === "gallery" || layoutMode === "video";
  const gridColumns = boardSize.width < 600 ? 2 : layoutMode === "video" ? 2 : 3;
  const gridGap = 12;
  const gridWidth = Math.max(86, (boardSize.width - gridGap * (gridColumns + 1)) / gridColumns);
  const gridHeight = Math.max(100, Math.min(layoutMode === "video" ? 230 : 160, gridWidth * 0.78));
  const railWidth = Math.max(100, Math.min(190, boardSize.width * 0.3));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <LocalMediaController participant={me} session={session} onState={onLocalMedia} />
      {isGrid && <View pointerEvents="none" style={[styles.mediaBackdrop, layoutMode === "video" && styles.videoBackdrop]} />}
      {layoutMode === "split" && <View pointerEvents="none" style={[styles.splitRail, { width: railWidth }]} />}
      {activeScreenTrack && !isMyScreen && <View style={styles.sharedScreen}><VideoTrack trackRef={activeScreenTrack} style={styles.video} objectFit="contain" /><View style={styles.sharedLabel}><MaterialCommunityIcons name="monitor-share" size={14} color="#fff" /><Text style={styles.sharedText}>{activeScreenTrack.participant.name || "Participant"} is sharing a screen</Text></View></View>}
      {activeScreenTrack && isMyScreen && <View style={styles.localShareBanner}><MaterialCommunityIcons name="monitor-share" size={14} color="#fff" /><Text style={styles.sharedText}>You are sharing your screen</Text></View>}
      {activeParticipants.map((participant, index) => {
        let displayLayout = participant.layout;
        if (layoutMode === "board") displayLayout = { ...displayLayout, x: 10 + index * 82, y: 10, width: 74, height: 74, minimized: false };
        if (layoutMode === "split") displayLayout = { ...displayLayout, x: boardSize.width - railWidth + 10, y: 12 + index * 116, width: railWidth - 20, height: 104, minimized: false };
        if (isGrid) displayLayout = { ...displayLayout, x: gridGap + (index % gridColumns) * (gridWidth + gridGap), y: gridGap + Math.floor(index / gridColumns) * (gridHeight + gridGap), width: gridWidth, height: gridHeight, minimized: false };
        const displayed = { ...participant, layout: displayLayout };
        const canArrange = layoutMode === "floating" || layoutMode === "presentation" || layoutMode === "document";
        return (
        <FloatingParticipant
          key={participant.id}
          participant={displayed}
          track={tracks.find((item: TrackReferenceOrPlaceholder) => item.participant.identity === participant.userId)}
          canArrange={canArrange && Boolean(canArrangeAll || participant.userId === context?.identity.userId)}
          boardSize={boardSize}
          session={session}
        />
      );})}
    </View>
  );
}

export function ClassroomMediaRoom({ credentials, session, participants, boardSize, onLocalMedia, layoutMode }: Props) {
  const context = session.getState().context;
  const me = participants.find((participant) => participant.userId === context?.identity.userId);
  useEffect(() => {
    AudioSession.startAudioSession().catch(() => undefined);
    return () => { AudioSession.stopAudioSession().catch(() => undefined); };
  }, []);
  return (
    <LiveKitRoom serverUrl={credentials.url} token={credentials.token} connect audio={Boolean(me?.canSpeak && !me?.teacherMuted)} video={Boolean(!me?.videoDisabled)} options={{ adaptiveStream: { pixelDensity: "screen" }, dynacast: true }}>
      <RoomContent session={session} participants={participants} boardSize={boardSize} onLocalMedia={onLocalMedia} layoutMode={layoutMode} />
    </LiveKitRoom>
  );
}

const styles = StyleSheet.create({
  bubble: { position: "absolute", zIndex: 10, overflow: "hidden", backgroundColor: "#1e3a8a", borderWidth: 3, borderColor: "#fff", shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 8, elevation: 7 },
  video: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  pinned: { zIndex: 50, elevation: 12, borderColor: "#fbbf24", borderWidth: 4 },
  avatarFallback: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0f67ff" },
  initials: { color: "#fff", fontSize: 24, fontWeight: "900" },
  nameBar: { position: "absolute", left: 4, right: 4, bottom: 4, minHeight: 21, paddingHorizontal: 6, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#0f172acc" },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  nameText: { flex: 1, color: "#fff", fontSize: 9, fontWeight: "900" },
  hand: { position: "absolute", top: 4, left: 4, width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  handText: { fontSize: 18 },
  reaction: { position: "absolute", top: 4, left: 38, padding: 4, borderRadius: 14, backgroundColor: "#fff" },
  minimize: { position: "absolute", top: 4, right: 4, width: 23, height: 23, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#0f172acc" },
  pin: { position: "absolute", top: 4, right: 31, width: 23, height: 23, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#0f172acc" },
  resize: { position: "absolute", right: 1, bottom: 1, width: 26, height: 26, alignItems: "flex-end", justifyContent: "flex-end", padding: 2 },
  screenPicker: { position: "absolute", width: 1, height: 1, opacity: 0 },
  sharedScreen: { position: "absolute", left: "8%", right: "8%", top: "6%", bottom: "7%", zIndex: 8, overflow: "hidden", borderRadius: 15, backgroundColor: "#0f172a", borderWidth: 3, borderColor: "#60a5fa", elevation: 8 },
  mediaBackdrop: { ...StyleSheet.absoluteFillObject, zIndex: 7, backgroundColor: "#eaf3ff" },
  videoBackdrop: { backgroundColor: "#0f172a" },
  splitRail: { position: "absolute", top: 0, right: 0, bottom: 0, zIndex: 7, backgroundColor: "#e2e8f0dd", borderLeftWidth: 1, borderLeftColor: "#93c5fd" },
  sharedLabel: { position: "absolute", left: 8, top: 8, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#0f172acc" },
  sharedText: { color: "#fff", fontSize: 9, fontWeight: "900" },
  localShareBanner: { position: "absolute", zIndex: 70, top: 8, alignSelf: "center", paddingHorizontal: 11, paddingVertical: 7, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#0f172add" },
});
