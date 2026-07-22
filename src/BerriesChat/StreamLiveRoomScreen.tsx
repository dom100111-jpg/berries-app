import {
  AndroidAudioTypePresets,
  AudioSession,
  LiveKitRoom,
  VideoTrack,
  isTrackReference,
  type TrackReferenceOrPlaceholder,
  useLocalParticipant,
  useTracks,
} from "@livekit/react-native";
import { Track } from "livekit-client";
import { router, useLocalSearchParams } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import {
  Camera,
  CameraOff,
  Eye,
  Heart,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Send,
  UserPlus,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import {
  endLiveStream,
  getLiveCredentials,
  heartbeatLive,
  loadLiveComments,
  loadLiveStream,
  sendLiveComment,
  sendLiveReaction,
} from "./StreamLiveEngine";
import type { StreamLiveComment, StreamLiveCredentials, StreamLiveWithHost } from "./StreamLiveTypes";

function displayName(live: StreamLiveWithHost) {
  return live.host?.full_name || live.host?.username || "Berries creator";
}

export default function StreamLiveRoomScreen() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const id = String(liveId || "");
  const [live, setLive] = useState<StreamLiveWithHost | null>(null);
  const [credentials, setCredentials] = useState<StreamLiveCredentials | null>(null);
  const [comments, setComments] = useState<StreamLiveComment[]>([]);
  const [viewerCount, setViewerCount] = useState(0);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [reactionCount, setReactionCount] = useState(0);
  const leaveLive = useCallback(() => safeChatBack("/chat/live"), []);

  const reloadComments = useCallback(async () => {
    if (!id) return;
    try {
      setComments(await loadLiveComments(id));
    } catch (error) {
      console.log("LIVE COMMENTS", error);
    }
  }, [id]);

  useEffect(() => {
    void (async () => {
      try {
        const [loadedLive, token] = await Promise.all([loadLiveStream(id), getLiveCredentials(id)]);
        setLive(loadedLive);
        setViewerCount(loadedLive.viewer_count);
        setCredentials(token);
        await reloadComments();
      } catch (error: any) {
        Alert.alert("Berries Live", error?.message || "This live stream is unavailable.", [
          { text: "Back", onPress: leaveLive },
        ]);
      } finally {
        setLoading(false);
      }
    })();
  }, [id, leaveLive, reloadComments]);

  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`berries-live-room-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "berries_live_streams", filter: `id=eq.${id}` }, ({ new: next }) => {
        if ((next as any).status !== "live") {
          Alert.alert("Live ended", "The broadcast has ended.", [{ text: "Back", onPress: leaveLive }]);
        }
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "berries_live_comments", filter: `live_id=eq.${id}` }, () => void reloadComments())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "berries_live_reactions", filter: `live_id=eq.${id}` }, () => {
        setReactionCount((value) => value + 1);
        setTimeout(() => setReactionCount((value) => Math.max(0, value - 1)), 1200);
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [id, leaveLive, reloadComments]);

  useEffect(() => {
    if (!id || !credentials) return;
    const beat = async () => {
      try { setViewerCount(await heartbeatLive(id)); } catch (error) { console.log("LIVE HEARTBEAT", error); }
    };
    void beat();
    const timer = setInterval(() => void beat(), 15_000);
    return () => clearInterval(timer);
  }, [credentials, id]);

  useEffect(() => {
    void AudioSession.configureAudio({
      android: { audioTypeOptions: AndroidAudioTypePresets.communication, preferredOutputList: ["speaker", "bluetooth", "headset", "earpiece"] },
      ios: { defaultOutput: "speaker" },
    }).then(() => AudioSession.startAudioSession());
    return () => { void AudioSession.stopAudioSession(); };
  }, []);

  const send = async () => {
    if (!comment.trim() || sending || !live?.allow_comments) return;
    try {
      setSending(true);
      await sendLiveComment(id, comment);
      setComment("");
    } catch (error: any) {
      Alert.alert("Live comment", error?.message || "Could not send this comment.");
    } finally {
      setSending(false);
    }
  };

  const react = async () => {
    setReactionCount((value) => value + 1);
    setTimeout(() => setReactionCount((value) => Math.max(0, value - 1)), 1200);
    try { await sendLiveReaction(id, "heart"); } catch (error) { console.log("LIVE REACTION", error); }
  };

  const invite = async () => {
    try {
      await Share.share({
        message: `Join this Berries Live: ${live?.title || "live stream"} (${id})`,
      });
    } catch (error: any) {
      Alert.alert("Invite", error?.message || "Could not open sharing.");
    }
  };

  const end = () => {
    if (credentials?.role !== "host") {
      leaveLive();
      return;
    }
    Alert.alert("End live broadcast?", "Everyone will be disconnected.", [
      { text: "Keep Live", style: "cancel" },
      {
        text: "End Live",
        style: "destructive",
        onPress: async () => {
          try {
            await endLiveStream(id);
            router.replace("/chat/live" as any);
          } catch (error: any) {
            Alert.alert("End Live", error?.message || "Could not end the broadcast.");
          }
        },
      },
    ]);
  };

  if (loading || !live || !credentials) {
    return <View style={styles.loading}><ActivityIndicator size="large" color="#fff" /><Text style={styles.loadingText}>Joining Berries Live…</Text></View>;
  }

  return (
    <LiveKitRoom
      serverUrl={credentials.url}
      token={credentials.token}
      connect
      audio={credentials.role === "host"}
      video={credentials.role === "host"}
      options={{ adaptiveStream: { pixelDensity: "screen" }, dynacast: true }}
      onError={(error) => Alert.alert("Live connection", error.message)}
    >
      <KeyboardAvoidingView style={styles.room} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <LiveVideoCanvas role={credentials.role} hostId={live.host_user_id} />
        <SafeAreaView pointerEvents="box-none" style={styles.top} edges={["top", "left", "right"]}>
          <View style={styles.topRow}>
            <View style={styles.hostPill}>
              {live.host?.avatar_url ? <Image source={{ uri: live.host.avatar_url }} style={styles.avatar} /> : <View style={styles.avatarFallback}><Text style={styles.avatarText}>{displayName(live)[0]?.toUpperCase() || "B"}</Text></View>}
              <View><Text style={styles.hostName} numberOfLines={1}>{displayName(live)}</Text><Text style={styles.liveLabel}>LIVE</Text></View>
            </View>
            <View style={styles.viewerPill}><Eye size={16} color="#fff" /><Text style={styles.viewerText}>{viewerCount}</Text></View>
            <Pressable onPress={end} style={styles.closeButton}><PhoneOff size={20} color="#fff" /></Pressable>
          </View>
          <Text style={styles.liveTitle} numberOfLines={2}>{live.title}</Text>
          <View style={styles.statusRow}>
            <View style={styles.statusPill}>
              <View style={styles.statusDot} />
              <Text style={styles.statusText}>{credentials.role === "host" ? "Broadcasting" : "Watching live"}</Text>
            </View>
            <View style={styles.statusPill}>
              <Text style={styles.statusText}>
                {live.allow_comments ? "Chat open" : "Chat off"}
              </Text>
            </View>
            <Pressable onPress={() => void invite()} style={styles.invitePill}>
              <UserPlus size={14} color="#111827" />
              <Text style={styles.inviteText}>Invite</Text>
            </Pressable>
          </View>
        </SafeAreaView>

        <View pointerEvents="none" style={styles.commentStack}>
          {comments.slice(-5).map((item) => (
            <View key={item.id} style={styles.commentBubble}>
              <Text style={styles.commentName}>{item.profile?.full_name || item.profile?.username || "Berries user"}</Text>
              <Text style={styles.commentBody}>{item.body}</Text>
            </View>
          ))}
        </View>

        {reactionCount > 0 ? <View pointerEvents="none" style={styles.floatingHeart}><Heart size={56} color="#fb7185" fill="#fb7185" /></View> : null}

        <SafeAreaView style={styles.bottom} edges={["bottom", "left", "right"]}>
          {credentials.role === "host" ? <HostControls onEnd={end} /> : null}
          <View style={styles.composerRow}>
            {live.allow_comments ? (
              <TextInput value={comment} onChangeText={setComment} onSubmitEditing={() => void send()} placeholder="Say something…" placeholderTextColor="rgba(255,255,255,0.65)" style={styles.commentInput} returnKeyType="send" />
            ) : <View style={styles.commentInput}><Text style={styles.commentsOff}>Comments are off</Text></View>}
            {live.allow_comments ? <Pressable disabled={!comment.trim() || sending} onPress={() => void send()} style={styles.sendButton}><Send size={20} color="#fff" /></Pressable> : null}
            <Pressable onPress={() => void react()} style={styles.heartButton}><Heart size={24} color="#fff" fill="#fb7185" /></Pressable>
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </LiveKitRoom>
  );
}

function LiveVideoCanvas({ role, hostId }: { role: "host" | "viewer"; hostId: string }) {
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]);
  const target = useMemo(() => tracks.find((track: TrackReferenceOrPlaceholder) => {
    if (!isTrackReference(track)) return false;
    return role === "host" ? track.participant.isLocal : track.participant.identity === hostId;
  }), [hostId, role, tracks]);
  if (target && isTrackReference(target)) return <VideoTrack trackRef={target} style={styles.videoTrack} objectFit="cover" mirror={role === "host"} />;
  return <View style={styles.videoPlaceholder}><ActivityIndicator color="#fff" /><Text style={styles.videoPlaceholderText}>{role === "host" ? "Starting your camera…" : "Waiting for video…"}</Text></View>;
}

function HostControls({ onEnd }: { onEnd: () => void }) {
  const { localParticipant, isCameraEnabled, isMicrophoneEnabled } = useLocalParticipant();
  const switchCamera = async () => {
    const publication = localParticipant.getTrackPublication(Track.Source.Camera);
    const mediaStreamTrack = (publication?.track as any)?.mediaStreamTrack;
    if (typeof mediaStreamTrack?._switchCamera === "function") mediaStreamTrack._switchCamera();
  };
  return (
    <View style={styles.hostControls}>
      <Pressable onPress={() => void localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)} style={styles.control}>{isMicrophoneEnabled ? <Mic size={21} color="#fff" /> : <MicOff size={21} color="#fff" />}</Pressable>
      <Pressable onPress={() => void localParticipant.setCameraEnabled(!isCameraEnabled)} style={styles.control}>{isCameraEnabled ? <Camera size={21} color="#fff" /> : <CameraOff size={21} color="#fff" />}</Pressable>
      <Pressable onPress={() => void switchCamera()} style={styles.control}><RefreshCw size={21} color="#fff" /></Pressable>
      <Pressable onPress={onEnd} style={[styles.control, styles.endControl]}><PhoneOff size={21} color="#fff" /></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, backgroundColor: "#050505", alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { color: "#fff", fontWeight: "800" },
  room: { flex: 1, backgroundColor: "#050505" },
  videoTrack: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  videoPlaceholder: { ...StyleSheet.absoluteFillObject, backgroundColor: "#111827", alignItems: "center", justifyContent: "center", gap: 10 },
  videoPlaceholderText: { color: "rgba(255,255,255,0.75)", fontWeight: "800" },
  top: { position: "absolute", left: 0, right: 0, top: 0, paddingHorizontal: 12 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  hostPill: { flex: 1, maxWidth: 230, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 999, padding: 5, paddingRight: 12, backgroundColor: "rgba(0,0,0,0.48)" },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  avatarFallback: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "#7c3aed" },
  avatarText: { color: "#fff", fontWeight: "900" },
  hostName: { maxWidth: 150, color: "#fff", fontSize: 13, fontWeight: "900" },
  liveLabel: { color: "#fb7185", fontSize: 10, fontWeight: "900" },
  viewerPill: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 9, backgroundColor: "rgba(0,0,0,0.48)" },
  viewerText: { color: "#fff", fontWeight: "900" },
  closeButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.48)" },
  liveTitle: { color: "#fff", fontSize: 16, fontWeight: "900", marginTop: 10, textShadowColor: "#000", textShadowRadius: 5 },
  statusRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 7, marginTop: 8 },
  statusPill: { minHeight: 30, borderRadius: 15, paddingHorizontal: 10, backgroundColor: "rgba(0,0,0,0.48)", flexDirection: "row", alignItems: "center", gap: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#22c55e" },
  statusText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  invitePill: { minHeight: 30, borderRadius: 15, paddingHorizontal: 10, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", gap: 5 },
  inviteText: { color: "#111827", fontSize: 11, fontWeight: "900" },
  commentStack: { position: "absolute", left: 12, right: 80, bottom: 150, gap: 6 },
  commentBubble: { alignSelf: "flex-start", maxWidth: "100%", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: "rgba(0,0,0,0.42)" },
  commentName: { color: "#fda4af", fontSize: 11, fontWeight: "900" },
  commentBody: { color: "#fff", fontSize: 13, fontWeight: "700", marginTop: 2 },
  floatingHeart: { position: "absolute", right: 25, bottom: 165 },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 10, backgroundColor: "rgba(0,0,0,0.18)" },
  hostControls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingBottom: 8 },
  control: { width: 45, height: 45, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(51,65,85,0.88)" },
  endControl: { backgroundColor: "#dc2626" },
  composerRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 8 },
  commentInput: { flex: 1, minHeight: 44, borderRadius: 22, paddingHorizontal: 15, justifyContent: "center", color: "#fff", backgroundColor: "rgba(15,23,42,0.7)" },
  commentsOff: { color: "rgba(255,255,255,0.65)", fontWeight: "700" },
  sendButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#7c3aed" },
  heartButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(15,23,42,0.7)" },
});
