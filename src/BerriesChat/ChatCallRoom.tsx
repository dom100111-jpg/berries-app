import {
  LiveKitRoom,
  VideoTrack,
  isTrackReference,
  type TrackReferenceOrPlaceholder,
  useLocalParticipant,
  useRoomContext,
  useTracks,
} from "@livekit/react-native";
import { RoomEvent, Track, type LocalVideoTrack } from "livekit-client";
import {
  ChevronDown,
  MessageCircle,
  Mic,
  MicOff,
  MoreHorizontal,
  PhoneOff,
  RefreshCw,
  UserPlus,
  Video as VideoIcon,
  VideoOff,
  Volume1,
  Volume2,
} from "lucide-react-native";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  Animated,
  AppState,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChatCallInvitePanel from "./ChatCallInvitePanel";
import {
  prepareChatCallAudio,
  setChatCallAudioOutput,
  stopChatCallAudio,
} from "./ChatCallAudioRoute";
import ConversationScreen from "./ConversationScreen";
import type { ChatProfile } from "./ChatTypes";
import type { ChatCall, ChatCallCredentials } from "./ChatCallTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

type Props = {
  call: ChatCall;
  credentials: ChatCallCredentials;
  peer: ChatProfile | null;
  title?: string | null;
  initialMicrophoneEnabled?: boolean;
  initialCameraEnabled?: boolean;
  initialCameraFacing?: CameraFacing;
  initialSpeakerOn?: boolean;
  onHangup: () => void;
  onError?: (error: Error) => void;
};

type CameraFacing = "user" | "environment";

function displayName(profile: ChatProfile | null, title?: string | null) {
  return (
    title ||
    profile?.full_name ||
    profile?.username ||
    profile?.email ||
    "Berries call"
  );
}

function formatDuration(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remainder = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function DraggableAvatar({
  peer,
  title,
}: {
  peer: ChatProfile | null;
  title?: string | null;
}) {
  const { width, height } = useWindowDimensions();
  const name = displayName(peer, title);
  const avatar = normalizeChatAvatarUrl(peer?.avatar_url);
  const position = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const origin = useRef({ x: 0, y: 0 });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) + Math.abs(gesture.dy) > 3,
        onPanResponderGrant: () => {
          position.stopAnimation((value) => {
            origin.current = value;
          });
        },
        onPanResponderMove: (_, gesture) => {
          position.setValue({
            x: origin.current.x + gesture.dx,
            y: origin.current.y + gesture.dy,
          });
        },
        onPanResponderRelease: (_, gesture) => {
          const radius = 92;
          const maxX = Math.max(0, width / 2 - radius - 18);
          const maxY = Math.max(0, height / 2 - radius - 150);
          const x = Math.max(
            -maxX,
            Math.min(maxX, origin.current.x + gesture.dx),
          );
          const y = Math.max(
            -maxY,
            Math.min(maxY, origin.current.y + gesture.dy),
          );
          Animated.spring(position, {
            toValue: { x, y },
            useNativeDriver: true,
            speed: 18,
            bounciness: 3,
          }).start(() => {
            origin.current = { x, y };
          });
        },
      }),
    [height, position, width],
  );

  return (
    <View style={styles.audioStage} pointerEvents="box-none">
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.draggableAvatar,
          { transform: position.getTranslateTransform() },
        ]}
      >
        {avatar ? (
          <Image source={{ uri: avatar }} style={styles.largeAvatar} />
        ) : (
          <View style={styles.largeAvatarFallback}>
            <Text style={styles.largeInitials}>{getChatInitials(name)}</Text>
          </View>
        )}
      </Animated.View>
    </View>
  );
}

function DraggableVideoTile({
  track,
  mirror,
  onPress,
}: {
  track: TrackReferenceOrPlaceholder;
  mirror: boolean;
  onPress: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const position = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const origin = useRef({ x: 0, y: 0 });
  const movedRef = useRef(false);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) + Math.abs(gesture.dy) > 3,
        onPanResponderGrant: () => {
          position.stopAnimation((value) => {
            origin.current = value;
          });
          movedRef.current = false;
        },
        onPanResponderMove: (_, gesture) => {
          movedRef.current = Math.abs(gesture.dx) + Math.abs(gesture.dy) > 5;
          position.setValue({
            x: origin.current.x + gesture.dx,
            y: origin.current.y + gesture.dy,
          });
        },
        onPanResponderRelease: (_, gesture) => {
          const maxX = Math.max(0, width - 132 - 24);
          const maxY = Math.max(0, height - 190 - 190);
          const x = Math.max(-maxX, Math.min(0, origin.current.x + gesture.dx));
          const y = Math.max(
            -maxY,
            Math.min(maxY, origin.current.y + gesture.dy),
          );
          Animated.spring(position, {
            toValue: { x, y },
            useNativeDriver: true,
            speed: 18,
            bounciness: 3,
          }).start(() => {
            origin.current = { x, y };
          });
          if (!movedRef.current) onPress();
        },
      }),
    [height, onPress, position, width],
  );

  if (!isTrackReference(track)) return null;

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        styles.localVideoShell,
        { transform: position.getTranslateTransform() },
      ]}
    >
      <VideoTrack
        trackRef={track}
        style={styles.localVideo}
        objectFit="cover"
        mirror={mirror}
      />
    </Animated.View>
  );
}

function RoundButton({
  icon,
  onPress,
  active,
  danger,
  disabled,
  accessibilityLabel,
}: {
  icon: React.ReactNode;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.roundButton,
        active && styles.roundButtonActive,
        danger && styles.roundButtonDanger,
        disabled && styles.roundButtonDisabled,
        pressed && !disabled && styles.roundButtonPressed,
      ]}
    >
      {icon}
    </Pressable>
  );
}

function CallContent({
  call,
  peer,
  title,
  initialMicrophoneEnabled = true,
  initialCameraEnabled,
  initialCameraFacing = "user",
  initialSpeakerOn,
  onHangup,
}: Omit<Props, "credentials" | "onError">) {
  const insets = useSafeAreaInsets();
  const { localParticipant, isCameraEnabled, isMicrophoneEnabled } =
    useLocalParticipant();
  const room = useRoomContext();
  const tracks = useTracks([
    { source: Track.Source.Camera, withPlaceholder: true },
  ]);
  const [speakerOn, setSpeakerOn] = useState(initialSpeakerOn ?? call.call_type === "video");
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>(initialCameraFacing);
  const [busyControl, setBusyControl] = useState("");
  const [conversationOpen, setConversationOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [primaryVideo, setPrimaryVideo] = useState<"remote" | "local">("remote");
  const initialMediaAppliedRef = useRef(false);

  const name = displayName(peer, title);

  const remoteCameraTracks = useMemo(
    () =>
      tracks.filter(
        (track) =>
          track.source === Track.Source.Camera &&
          track.participant.identity !== localParticipant.identity &&
          isTrackReference(track),
      ),
    [localParticipant.identity, tracks],
  );

  const localCameraTrack = useMemo(
    () =>
      tracks.find(
        (track) =>
          track.source === Track.Source.Camera &&
          track.participant.identity === localParticipant.identity &&
          isTrackReference(track),
      ),
    [localParticipant.identity, tracks],
  );

  const firstRemoteCameraTrack = remoteCameraTracks[0] || null;

  const activeUserIds = useMemo(
    () =>
      Array.from(
        new Set(
          [
            localParticipant.identity,
            ...tracks.map((track) => track.participant.identity),
          ].filter(Boolean),
        ),
      ),
    [localParticipant.identity, tracks],
  );

  const reapplyRoute = useCallback(() => {
    void setChatCallAudioOutput(speakerOn).catch((error) => {
      console.log("CHAT CALL AUDIO ROUTE", error);
    });
  }, [speakerOn]);

  useEffect(() => {
    if (initialMediaAppliedRef.current) return;
    initialMediaAppliedRef.current = true;
    void (async () => {
      try {
        await localParticipant.setMicrophoneEnabled(initialMicrophoneEnabled);
        if (call.call_type === "video") {
          await (localParticipant.setCameraEnabled as any)(initialCameraEnabled !== false, {
            facingMode: initialCameraFacing,
          });
        }
      } catch (error) {
        console.log("CHAT CALL INITIAL MEDIA", error);
      }
    })();
  }, [
    call.call_type,
    initialCameraEnabled,
    initialCameraFacing,
    initialMicrophoneEnabled,
    localParticipant,
  ]);

  useEffect(() => {
    reapplyRoute();
  }, [reapplyRoute, localParticipant.identity]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") reapplyRoute();
    });
    return () => subscription.remove();
  }, [reapplyRoute]);

  useEffect(() => {
    const restoreRoute = () => reapplyRoute();
    room.on(RoomEvent.ParticipantConnected, restoreRoute);
    room.on(RoomEvent.TrackSubscribed, restoreRoute);
    return () => {
      room.off(RoomEvent.ParticipantConnected, restoreRoute);
      room.off(RoomEvent.TrackSubscribed, restoreRoute);
    };
  }, [reapplyRoute, room]);

  useEffect(() => {
    const answeredAt = call.answered_at
      ? new Date(call.answered_at).getTime()
      : Date.now();
    const update = () =>
      setElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - answeredAt) / 1000)),
      );
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [call.answered_at, call.id]);

  async function runControl(nameValue: string, task: () => Promise<void>) {
    if (busyControl) return;
    try {
      setBusyControl(nameValue);
      await task();
    } catch (error: any) {
      Alert.alert(
        "Call",
        error?.message || "That control could not be changed.",
      );
    } finally {
      setBusyControl("");
    }
  }

  async function toggleSpeaker() {
    const next = !speakerOn;
    setSpeakerOn(next);
    try {
      await setChatCallAudioOutput(next);
    } catch (error) {
      setSpeakerOn(!next);
      throw error;
    }
  }

  async function toggleMicrophone() {
    await localParticipant.setMicrophoneEnabled(
      !localParticipant.isMicrophoneEnabled,
    );
    await setChatCallAudioOutput(speakerOn);
  }

  async function toggleCamera() {
    if (localParticipant.isCameraEnabled) {
      await localParticipant.setCameraEnabled(false);
      return;
    }
    await (localParticipant.setCameraEnabled as any)(true, {
      facingMode: cameraFacing,
    });
  }

  async function switchCamera() {
    const next: CameraFacing = cameraFacing === "user" ? "environment" : "user";
    const cameraTrack = isTrackReference(localCameraTrack)
      ? (localCameraTrack.publication.track as LocalVideoTrack | undefined)
      : undefined;

    if (!cameraTrack || !localParticipant.isCameraEnabled) {
      throw new Error("Turn the camera on before switching cameras.");
    }

    // Restart the current LiveKit camera track with an explicit physical
    // facing mode. The separate bottom camera button remains on/off only.
    await cameraTrack.restartTrack({ facingMode: next });
    setCameraFacing(next);
  }

  return (
    <View style={styles.room}>
      {call.call_type === "video" &&
      isTrackReference(localCameraTrack) &&
      (primaryVideo === "local" || !isTrackReference(firstRemoteCameraTrack)) ? (
        <Pressable
          accessibilityLabel="Show call controls"
          onPress={() => setControlsVisible((value) => !value)}
          style={styles.primaryVideoSurface}
        >
          <VideoTrack
            trackRef={localCameraTrack}
            style={styles.primaryVideo}
            objectFit="cover"
            mirror={cameraFacing === "user"}
          />
        </Pressable>
      ) : call.call_type === "video" && isTrackReference(firstRemoteCameraTrack) ? (
        <Pressable
          accessibilityLabel="Show call controls"
          onPress={() => setControlsVisible((value) => !value)}
          style={styles.primaryVideoSurface}
        >
          <VideoTrack
            trackRef={firstRemoteCameraTrack}
            style={styles.primaryVideo}
            objectFit="cover"
          />
        </Pressable>
      ) : (
        <DraggableAvatar peer={peer} title={title} />
      )}

      {call.call_type !== "video" && !controlsVisible ? (
        <Pressable
          accessibilityLabel="Show or hide call controls"
          style={[StyleSheet.absoluteFillObject, styles.controlToggleSurface]}
          onPress={() => setControlsVisible((value) => !value)}
        />
      ) : null}

      {call.call_type === "video" &&
      isCameraEnabled &&
      isTrackReference(localCameraTrack) &&
      !(primaryVideo === "local" || !isTrackReference(firstRemoteCameraTrack)) ? (
        <View
          style={[
            styles.localVideoPosition,
            { top: Math.max(insets.top + 92, 112) },
          ]}
          pointerEvents="box-none"
        >
          <DraggableVideoTile
            track={localCameraTrack}
            mirror={cameraFacing === "user"}
            onPress={() => setPrimaryVideo("local")}
          />
        </View>
      ) : null}

      {call.call_type === "video" &&
      isTrackReference(firstRemoteCameraTrack) &&
      primaryVideo === "local" ? (
        <View
          style={[
            styles.localVideoPosition,
            { top: Math.max(insets.top + 92, 112) },
          ]}
          pointerEvents="box-none"
        >
          <DraggableVideoTile
            track={firstRemoteCameraTrack}
            mirror={false}
            onPress={() => setPrimaryVideo("remote")}
          />
        </View>
      ) : null}

      {controlsVisible ? (
        <>
          <View
            style={[styles.topBar, { paddingTop: Math.max(insets.top, 10) }]}
            pointerEvents="box-none"
          >
            <RoundButton
              accessibilityLabel="Open conversation"
              onPress={() => setConversationOpen(true)}
              icon={<ChevronDown size={27} color="#ffffff" />}
            />

            <View style={styles.callIdentity} pointerEvents="none">
              <Text style={styles.peerName} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.callStatus}>
                {formatDuration(elapsedSeconds)}
              </Text>
            </View>

            <View style={styles.topRightButtons}>
              <RoundButton
                accessibilityLabel="Add participant"
                onPress={() => setInviteOpen(true)}
                icon={<UserPlus size={22} color="#ffffff" />}
              />
              <RoundButton
                accessibilityLabel="Open chat"
                onPress={() => setConversationOpen(true)}
                icon={<MessageCircle size={22} color="#ffffff" />}
              />
              {call.call_type === "video" ? (
                <RoundButton
                  accessibilityLabel="Flip camera"
                  disabled={!isCameraEnabled || busyControl === "switch-camera"}
                  onPress={() => void runControl("switch-camera", switchCamera)}
                  icon={<RefreshCw size={22} color="#ffffff" />}
                />
              ) : null}
            </View>
          </View>

          <View
            style={[
              styles.bottomBar,
              { bottom: Math.max(insets.bottom + 12, 20) },
            ]}
          >
            <RoundButton
              accessibilityLabel="Hide call controls"
              onPress={() => setControlsVisible(false)}
              icon={<MoreHorizontal size={25} color="#ffffff" />}
            />

            <RoundButton
              accessibilityLabel={
                isCameraEnabled ? "Turn camera off" : "Turn camera on"
              }
              disabled={call.call_type !== "video" || busyControl === "camera"}
              active={call.call_type === "video" && isCameraEnabled}
              onPress={() => void runControl("camera", toggleCamera)}
              icon={
                isCameraEnabled ? (
                  <VideoIcon size={24} color="#60a5fa" />
                ) : (
                  <VideoOff size={24} color="#ffffff" />
                )
              }
            />

            <RoundButton
              accessibilityLabel={
                speakerOn
                  ? "Loudspeaker on"
                  : "Use loudspeaker"
              }
              active={speakerOn}
              disabled={busyControl === "speaker"}
              onPress={() => void runControl("speaker", toggleSpeaker)}
              icon={
                speakerOn ? (
                  <Volume2 size={25} color="#60a5fa" />
                ) : (
                  <Volume1 size={25} color="#ffffff" />
                )
              }
            />

            <RoundButton
              accessibilityLabel={
                isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"
              }
              disabled={busyControl === "microphone"}
              onPress={() => void runControl("microphone", toggleMicrophone)}
              icon={
                isMicrophoneEnabled ? (
                  <Mic size={25} color="#ffffff" />
                ) : (
                  <MicOff size={25} color="#ff6b81" />
                )
              }
            />

            <RoundButton
              accessibilityLabel="End call"
              danger
              onPress={onHangup}
              icon={<PhoneOff size={28} color="#ff3158" />}
            />
          </View>
        </>
      ) : null}

      {conversationOpen ? (
        <View style={styles.conversationOverlay}>
          <ConversationScreen
            conversationIdOverride={call.conversation_id}
            embedded
            onClose={() => setConversationOpen(false)}
            initialProfile={peer}
            initialTitle={title || name}
            activeCallBanner={{
              name,
              duration: formatDuration(elapsedSeconds),
              onPress: () => setConversationOpen(false),
            }}
          />
        </View>
      ) : null}

      {inviteOpen ? (
        <ChatCallInvitePanel
          callId={call.id}
          activeUserIds={activeUserIds}
          onClose={() => setInviteOpen(false)}
        />
      ) : null}
    </View>
  );
}

export default function ChatCallRoom({
  call,
  credentials,
  peer,
  title,
  initialMicrophoneEnabled = true,
  initialCameraEnabled = true,
  initialCameraFacing = "user",
  initialSpeakerOn,
  onHangup,
  onError,
}: Props) {
  const [audioReady, setAudioReady] = useState(false);
  const preferredSpeaker = initialSpeakerOn ?? call.call_type === "video";

  useEffect(() => {
    let active = true;

    async function prepareAudio() {
      try {
        await prepareChatCallAudio(preferredSpeaker);
        if (active) setAudioReady(true);
      } catch (error) {
        if (active)
          onError?.(error instanceof Error ? error : new Error(String(error)));
      }
    }

    void prepareAudio();

    return () => {
      active = false;
      void stopChatCallAudio();
    };
  }, [call.call_type, onError, preferredSpeaker]);

  if (!audioReady) return <View style={styles.room} />;

  return (
    <LiveKitRoom
      serverUrl={credentials.url}
      token={credentials.token}
      connect
      audio={initialMicrophoneEnabled}
      video={call.call_type === "video" && initialCameraEnabled}
      options={{ adaptiveStream: { pixelDensity: "screen" }, dynacast: true }}
      onConnected={() => {
        void setChatCallAudioOutput(preferredSpeaker);
      }}
      onError={onError}
    >
      <CallContent
        call={call}
        peer={peer}
        title={title}
        initialMicrophoneEnabled={initialMicrophoneEnabled}
        initialCameraEnabled={initialCameraEnabled}
        initialCameraFacing={initialCameraFacing}
        initialSpeakerOn={preferredSpeaker}
        onHangup={onHangup}
      />
    </LiveKitRoom>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, backgroundColor: "#05090d" },
  primaryVideoSurface: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#111820",
  },
  primaryVideo: { flex: 1 },
  controlToggleSurface: { zIndex: 5 },
  audioStage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#05090d",
  },
  draggableAvatar: { alignItems: "center" },
  largeAvatar: {
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "#1e293b",
  },
  largeAvatarFallback: {
    width: 190,
    height: 190,
    borderRadius: 95,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1d4ed8",
  },
  largeInitials: { color: "#ffffff", fontSize: 54, fontWeight: "900" },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    minHeight: 92,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    zIndex: 30,
  },
  callIdentity: {
    position: "absolute",
    top: 0,
    left: 88,
    right: 88,
    alignItems: "center",
    paddingTop: 12,
  },
  peerName: {
    maxWidth: "100%",
    color: "#ffffff",
    fontSize: 25,
    fontWeight: "900",
    textAlign: "center",
  },
  callStatus: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 17,
    fontWeight: "700",
    marginTop: 4,
  },
  topRightButtons: { gap: 8 },
  bottomBar: {
    position: "absolute",
    left: 24,
    right: 24,
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    backgroundColor: "transparent",
    zIndex: 35,
  },
  roundButton: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  roundButtonActive: { backgroundColor: "transparent" },
  roundButtonDanger: { backgroundColor: "transparent" },
  roundButtonDisabled: { opacity: 0.3 },
  roundButtonPressed: { opacity: 0.55 },
  localVideoPosition: {
    position: "absolute",
    right: 18,
    width: 132,
    height: 190,
    zIndex: 20,
  },
  localVideoShell: {
    width: 132,
    height: 190,
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "#1e293b",
  },
  localVideo: { flex: 1 },
  conversationOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#ffffff",
    zIndex: 100,
  },
});
