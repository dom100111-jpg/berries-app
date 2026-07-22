import { Audio } from "expo-av";
import { CameraView, useCameraPermissions } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Volume1,
  Volume2,
} from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { Alert, Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  finishChatCall,
  getChatCallCredentials,
  isFinalChatCallStatus,
  loadChatCall,
  loadChatCallParticipants,
  subscribeToChatCall,
} from "./ChatCallEngine";
import { setChatCallAudioOutput } from "./ChatCallAudioRoute";
import ChatCallRoom from "./ChatCallRoom";
import type { ChatCallCredentials, ChatCallDetails } from "./ChatCallTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

type CameraFacing = "user" | "environment";

function peerName(details: ChatCallDetails) {
  return (
    details.title ||
    details.peer?.full_name ||
    details.peer?.username ||
    details.peer?.email ||
    "Berries contact"
  );
}

function OutgoingCallStage({
  details,
  ringing,
  microphoneOn,
  cameraOn,
  cameraFacing,
  speakerOn,
  onToggleMicrophone,
  onToggleCamera,
  onFlipCamera,
  onToggleSpeaker,
  onHangup,
}: {
  details: ChatCallDetails;
  ringing: boolean;
  microphoneOn: boolean;
  cameraOn: boolean;
  cameraFacing: CameraFacing;
  speakerOn: boolean;
  onToggleMicrophone: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  onToggleSpeaker: () => void;
  onHangup: () => void;
}) {
  const name = peerName(details);
  const avatar = normalizeChatAvatarUrl(details.peer?.avatar_url);
  const isVideo = details.call.call_type === "video";
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const canShowCamera = isVideo && cameraOn && Boolean(cameraPermission?.granted);

  useEffect(() => {
    if (
      !isVideo ||
      !cameraOn ||
      cameraPermission?.granted ||
      cameraPermission?.canAskAgain === false
    ) {
      return;
    }
    void requestCameraPermission();
  }, [
    cameraOn,
    cameraPermission?.canAskAgain,
    cameraPermission?.granted,
    isVideo,
    requestCameraPermission,
  ]);

  return (
    <SafeAreaView style={styles.outgoingScreen}>
      {canShowCamera ? (
        <CameraView
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          facing={(cameraFacing === "user" ? "front" : "back") as any}
          mirror={cameraFacing === "user"}
        />
      ) : null}

      {!canShowCamera ? (
        <View style={styles.outgoingAvatarWrap}>
          {avatar ? (
            <Image source={{ uri: avatar }} style={styles.outgoingAvatar} />
          ) : (
            <View style={styles.outgoingAvatarFallback}>
              <Text style={styles.outgoingInitials}>{getChatInitials(name)}</Text>
            </View>
          )}
          {isVideo && cameraOn && cameraPermission?.granted === false ? (
            <Text style={styles.cameraPermissionText}>
              Camera permission is needed for video preview.
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.outgoingShade} pointerEvents="none" />

      <View style={styles.outgoingTop}>
        <Text style={styles.outgoingName} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.outgoingStatus}>
          {ringing ? "Ringing…" : "Calling…"}
        </Text>
        <Text style={styles.outgoingType}>
          {isVideo ? "Video call" : "Audio call"}
        </Text>
      </View>

      <View style={styles.outgoingControls}>
        <CallControlButton
          accessibilityLabel={microphoneOn ? "Mute microphone" : "Unmute microphone"}
          onPress={onToggleMicrophone}
          active={!microphoneOn}
          icon={microphoneOn ? <Mic size={25} color="#ffffff" /> : <MicOff size={25} color="#60a5fa" />}
          label={microphoneOn ? "Mute" : "Muted"}
        />
        <CallControlButton
          accessibilityLabel={speakerOn ? "Use phone speaker" : "Use loudspeaker"}
          onPress={onToggleSpeaker}
          active={speakerOn}
          icon={speakerOn ? <Volume2 size={25} color="#60a5fa" /> : <Volume1 size={25} color="#ffffff" />}
          label={speakerOn ? "Speaker" : "Phone"}
        />
        {isVideo ? (
          <CallControlButton
            accessibilityLabel={cameraOn ? "Turn camera off" : "Turn camera on"}
            onPress={onToggleCamera}
            active={cameraOn}
            icon={cameraOn ? <Camera size={25} color="#60a5fa" /> : <CameraOff size={25} color="#ffffff" />}
            label={cameraOn ? "Camera" : "Camera off"}
          />
        ) : null}
        {isVideo ? (
          <CallControlButton
            accessibilityLabel="Flip camera"
            onPress={onFlipCamera}
            disabled={!cameraOn}
            icon={<RefreshCw size={25} color={cameraOn ? "#ffffff" : "#64748b"} />}
            label="Flip"
          />
        ) : null}
        <CallControlButton
          accessibilityLabel="Cancel call"
          onPress={onHangup}
          danger
          icon={<PhoneOff size={29} color="#ffffff" fill="#ffffff" />}
          label="Cancel"
        />
      </View>
    </SafeAreaView>
  );
}

function CallControlButton({
  accessibilityLabel,
  icon,
  label,
  onPress,
  active,
  danger,
  disabled,
}: {
  accessibilityLabel: string;
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <View style={styles.controlItem}>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.controlButton,
          active && styles.controlButtonActive,
          danger && styles.controlButtonDanger,
          disabled && styles.controlButtonDisabled,
          pressed && !disabled && styles.controlButtonPressed,
        ]}
      >
        {icon}
      </Pressable>
      <Text style={styles.controlLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export default function ChatCallScreen() {
  const params = useLocalSearchParams<{ callId?: string | string[] }>();
  const callId = Array.isArray(params.callId)
    ? params.callId[0]
    : params.callId || "";
  const [details, setDetails] = useState<ChatCallDetails | null>(null);
  const [credentials, setCredentials] = useState<ChatCallCredentials | null>(
    null,
  );
  const [errorText, setErrorText] = useState("");
  const [roomReady, setRoomReady] = useState(false);
  const [lobbyMicrophoneOn, setLobbyMicrophoneOn] = useState(true);
  const [lobbyCameraOn, setLobbyCameraOn] = useState(true);
  const [lobbyCameraFacing, setLobbyCameraFacing] = useState<CameraFacing>("user");
  const [lobbySpeakerOn, setLobbySpeakerOn] = useState(false);
  const endingRef = useRef(false);
  const lobbyDefaultsAppliedRef = useRef(false);
  const ringbackRef = useRef<Audio.Sound | null>(null);
  const ringbackEpochRef = useRef(0);
  const eventToneRef = useRef<Audio.Sound | null>(null);
  const previousStatusRef = useRef<string>("");

  function returnAfterCall(conversationId?: string | null, preferBack = false) {
    if (preferBack && router.canGoBack()) {
      router.back();
      return;
    }
    if (conversationId) {
      router.replace(`/chat/${conversationId}` as any);
      return;
    }
    router.replace("/(tabs)/chat" as any);
  }

  async function stopRingback() {
    ringbackEpochRef.current += 1;
    const sound = ringbackRef.current;
    ringbackRef.current = null;
    if (!sound) return;
    try {
      sound.setOnPlaybackStatusUpdate(null);
      await sound.stopAsync();
      await sound.unloadAsync();
    } catch {}
  }

  async function applyRingingAudioRoute(speakerEnabled: boolean) {
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: false,
        playThroughEarpieceAndroid: Platform.OS === "android" ? !speakerEnabled : false,
      });
    } catch (error) {
      console.log("CALL RINGING AUDIO MODE", error);
    }

    try {
      await setChatCallAudioOutput(speakerEnabled);
    } catch (error) {
      console.log("CALL RINGING AUDIO ROUTE", error);
    }
  }

  async function startRingback() {
    if (ringbackRef.current || endingRef.current) return;
    const epoch = ringbackEpochRef.current + 1;
    ringbackEpochRef.current = epoch;

    try {
      await applyRingingAudioRoute(lobbySpeakerOn);
      const created = await Audio.Sound.createAsync(
        require("../../assets/sounds/berries-ringback.wav"),
        { shouldPlay: true, isLooping: true, volume: 1 },
      );
      if (epoch !== ringbackEpochRef.current || endingRef.current) {
        try {
          await created.sound.stopAsync();
          await created.sound.unloadAsync();
        } catch {}
        return;
      }
      ringbackRef.current = created.sound;
    } catch (error) {
      console.log("CALL RINGBACK ERROR", error);
    }
  }

  async function playEventTone(kind: "connected" | "ended" | "unavailable") {
    try {
      const previous = eventToneRef.current;
      eventToneRef.current = null;
      if (previous) { try { await previous.stopAsync(); await previous.unloadAsync(); } catch {} }
      const source = kind === "connected"
        ? require("../../assets/sounds/berries-connected.wav")
        : kind === "unavailable"
          ? require("../../assets/sounds/berries-unavailable.wav")
          : require("../../assets/sounds/berries-call-ended.wav");
      const created = await Audio.Sound.createAsync(source, { shouldPlay: true, volume: .8 });
      eventToneRef.current = created.sound;
      created.sound.setOnPlaybackStatusUpdate((status: any) => {
        if (status?.didJustFinish) {
          void created.sound.unloadAsync().catch(() => undefined);
          if (eventToneRef.current === created.sound) eventToneRef.current = null;
        }
      });
    } catch (error) { console.log("CALL EVENT TONE", error); }
  }

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function openCall() {
      try {
        setErrorText("");
        const loaded = await loadChatCall(callId);
        if (!active) return;

        if (!loaded.isCaller && loaded.call.status === "ringing") {
          router.replace(`/chat/incoming/${callId}` as any);
          return;
        }
        if (isFinalChatCallStatus(loaded.call.status)) {
          returnAfterCall(loaded.call.conversation_id, loaded.isCaller);
          return;
        }

        setDetails(loaded);
        if (!lobbyDefaultsAppliedRef.current) {
          lobbyDefaultsAppliedRef.current = true;
          const videoCall = loaded.call.call_type === "video";
          setLobbyCameraOn(videoCall);
          setLobbySpeakerOn(videoCall);
          void applyRingingAudioRoute(videoCall);
        }

        // Fetch the token in the background, but do not mount LiveKit while the
        // outgoing call is still ringing. That keeps ringback audio independent.
        void getChatCallCredentials(callId)
          .then((media) => {
            if (active) setCredentials(media);
          })
          .catch((error: any) => {
            if (active)
              setErrorText(error?.message || "Could not prepare this call.");
          });

        unsubscribe = subscribeToChatCall(
          callId,
          (nextCall) => {
            setDetails((current) =>
              current ? { ...current, call: nextCall } : current,
            );
            if (nextCall.status !== "ringing") void stopRingback();
            if (isFinalChatCallStatus(nextCall.status) && !endingRef.current) {
              endingRef.current = true;
              void (async () => {
                await stopRingback();
                await playEventTone(nextCall.status === "declined" || nextCall.status === "missed" ? "unavailable" : "ended");
                await new Promise((resolve) => setTimeout(resolve, 420));
                returnAfterCall(nextCall.conversation_id, loaded.isCaller);
              })();
            }
          },
          () => {
            void loadChatCallParticipants(callId).then((participants) => {
              if (!active) return;
              setDetails((current) =>
                current ? { ...current, participants } : current,
              );
            });
          },
        );
      } catch (error: any) {
        if (active) setErrorText(error?.message || "Could not open this call.");
      }
    }

    if (callId) void openCall();
    else setErrorText("The call link is missing.");

    return () => {
      active = false;
      unsubscribe?.();
      void stopRingback();
      const tone = eventToneRef.current;
      eventToneRef.current = null;
      if (tone) void tone.unloadAsync().catch(() => undefined);
    };
  }, [callId]);

  useEffect(() => {
    const status = details?.call.status || "";
    const previous = previousStatusRef.current;
    previousStatusRef.current = status;
    if (!previous || previous === status) return;
    if (status === "accepted") void playEventTone("connected");
    else if (status === "declined" || status === "missed") void playEventTone("unavailable");
    else if (status === "ended" || status === "cancelled") void playEventTone("ended");
  }, [details?.call.status]);

  const otherDeviceIsRinging = Boolean(
    details?.isCaller &&
    details.participants?.some(
      (participant) =>
        participant.user_id !== details.currentUserId &&
        participant.status === "ringing" &&
        Boolean(participant.ringing_acknowledged_at),
    ),
  );

  useEffect(() => {
    let active = true;
    if (details?.call.status === "accepted") {
      void stopRingback().then(() => {
        if (active) setRoomReady(true);
      });
    } else {
      setRoomReady(false);
    }
    return () => {
      active = false;
    };
  }, [details?.call.status]);

  useEffect(() => {
    if (
      details?.isCaller &&
      details.call.status === "ringing" &&
      otherDeviceIsRinging
    ) {
      void startRingback();
    } else {
      void stopRingback();
    }
  }, [details?.call.status, details?.isCaller, otherDeviceIsRinging, lobbySpeakerOn]);

  useEffect(() => {
    if (details?.call.status !== "ringing") return;
    void applyRingingAudioRoute(lobbySpeakerOn);
  }, [details?.call.status, lobbySpeakerOn]);

  useEffect(() => {
    if (!details || isFinalChatCallStatus(details.call.status)) return;
    let active = true;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const latest = await loadChatCall(callId);
        if (active) setDetails(latest);
      } catch (error) {
        console.log("CALL STATE FALLBACK REFRESH", error);
      } finally {
        refreshing = false;
      }
    };
    const timer = setInterval(() => void refresh(), 1200);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [callId, details?.call.id, details?.call.status]);

  useEffect(() => {
    const call = details?.call;
    if (!call || !details?.isCaller || call.status !== "ringing") return;
    const callAge = Math.max(
      0,
      Date.now() - new Date(call.created_at).getTime(),
    );
    const timer = setTimeout(
      () => {
        if (endingRef.current) return;
        endingRef.current = true;
        void stopRingback();
        void finishChatCall(call.id, "missed")
          .catch((error) => console.log("CALL TIMEOUT ERROR", error))
          .finally(() => returnAfterCall(call.conversation_id, true));
      },
      Math.max(1000, 45_000 - callAge),
    );
    return () => clearTimeout(timer);
  }, [details?.call.status, details?.call.id, details?.isCaller]);

  async function hangup() {
    const call = details?.call;
    if (!call || endingRef.current) return;
    endingRef.current = true;
    try {
      await stopRingback();
      await finishChatCall(
        call.id,
        call.status === "ringing" ? "cancelled" : "ended",
      );
    } catch (error: any) {
      Alert.alert("Call", error?.message || "Could not end the call cleanly.");
    } finally {
      returnAfterCall(call.conversation_id, details.isCaller);
    }
  }

  if (errorText) {
    return (
      <SafeAreaView style={styles.errorScreen}>
        <Text style={styles.errorTitle}>Call unavailable</Text>
        <Text style={styles.errorText}>{errorText}</Text>
        <Pressable
          style={styles.returnButton}
          onPress={() =>
            returnAfterCall(details?.call.conversation_id, details?.isCaller)
          }
        >
          <Text style={styles.returnButtonText}>Return</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  // A plain dark shell avoids another full-page loading message while the call
  // details/token are resolved.
  if (!details) return <View style={styles.flex} />;

  if (details.call.status === "ringing") {
    return (
      <OutgoingCallStage
        details={details}
        ringing={otherDeviceIsRinging}
        microphoneOn={lobbyMicrophoneOn}
        cameraOn={lobbyCameraOn}
        cameraFacing={lobbyCameraFacing}
        speakerOn={lobbySpeakerOn}
        onToggleMicrophone={() => setLobbyMicrophoneOn((value) => !value)}
        onToggleCamera={() => setLobbyCameraOn((value) => !value)}
        onFlipCamera={() =>
          setLobbyCameraFacing((value) => value === "user" ? "environment" : "user")
        }
        onToggleSpeaker={() => setLobbySpeakerOn((value) => !value)}
        onHangup={() => void hangup()}
      />
    );
  }

  if (!credentials || !roomReady) return <View style={styles.flex} />;

  return (
    <View style={styles.flex}>
      <ChatCallRoom
        call={details.call}
        credentials={credentials}
        peer={details.peer}
        title={details.title}
        initialMicrophoneEnabled={lobbyMicrophoneOn}
        initialCameraEnabled={details.call.call_type === "video" && lobbyCameraOn}
        initialCameraFacing={lobbyCameraFacing}
        initialSpeakerOn={lobbySpeakerOn}
        onHangup={() => void hangup()}
        onError={(error) => Alert.alert("Call connection", error.message)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "#05090d" },
  outgoingScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 56,
    paddingBottom: 28,
    backgroundColor: "#05090d",
  },
  outgoingShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(2,6,23,0.26)",
  },
  outgoingTop: {
    width: "100%",
    alignItems: "center",
    paddingHorizontal: 24,
    zIndex: 2,
  },
  outgoingName: {
    color: "#ffffff",
    fontSize: 30,
    fontWeight: "900",
    textAlign: "center",
  },
  outgoingStatus: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 20,
    fontWeight: "700",
    marginTop: 7,
  },
  outgoingType: {
    color: "rgba(255,255,255,0.56)",
    fontSize: 13,
    fontWeight: "800",
    marginTop: 5,
    textTransform: "uppercase",
  },
  outgoingAvatarWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  outgoingAvatar: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "#1e293b",
  },
  outgoingAvatarFallback: {
    width: 220,
    height: 220,
    borderRadius: 110,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1d4ed8",
  },
  outgoingInitials: { color: "#ffffff", fontSize: 64, fontWeight: "900" },
  cameraPermissionText: {
    maxWidth: 280,
    color: "rgba(255,255,255,0.68)",
    textAlign: "center",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 18,
  },
  outgoingControls: {
    width: "100%",
    minHeight: 94,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-evenly",
    paddingHorizontal: 12,
    zIndex: 2,
  },
  controlItem: {
    width: 66,
    alignItems: "center",
    gap: 7,
  },
  controlButton: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(15,23,42,0.82)",
  },
  controlButtonActive: { backgroundColor: "rgba(255,255,255,0.18)" },
  controlButtonDanger: { backgroundColor: "#ef003f" },
  controlButtonDisabled: { opacity: 0.42 },
  controlButtonPressed: { opacity: 0.62 },
  controlLabel: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "800",
    textAlign: "center",
  },
  errorScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    backgroundColor: "#05090d",
  },
  errorTitle: { color: "#ffffff", fontSize: 24, fontWeight: "900" },
  errorText: {
    color: "#cbd5e1",
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 10,
  },
  returnButton: {
    marginTop: 20,
    borderRadius: 14,
    paddingHorizontal: 22,
    paddingVertical: 12,
    backgroundColor: "#2563eb",
  },
  returnButtonText: { color: "#ffffff", fontSize: 14, fontWeight: "900" },
});
