import { CameraView, useCameraPermissions, type CameraType } from "expo-camera";
import {
  Camera,
  CameraOff,
  ChevronDown,
  MessageCircle,
  Mic,
  MicOff,
  MoreHorizontal,
  PhoneOff,
  UserPlus,
  Volume1,
  Volume2,
} from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChatCallInvitePanel from "./ChatCallInvitePanel";
import ChatInCallPanel from "./ChatInCallPanel";
import type { ChatProfile } from "./ChatTypes";
import type { ChatCall } from "./ChatCallTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

type Props = {
  call: ChatCall;
  peer: ChatProfile | null;
  title?: string | null;
  statusText: string;
  activeUserIds: string[];
  microphoneEnabled: boolean;
  cameraEnabled: boolean;
  speakerEnabled: boolean;
  onMicrophoneChange: (enabled: boolean) => void;
  onCameraChange: (enabled: boolean) => void;
  onSpeakerChange: (enabled: boolean) => void;
  onHangup: () => void;
};

function displayName(profile: ChatProfile | null, title?: string | null) {
  return title || profile?.full_name || profile?.username || profile?.email || "Berries contact";
}

function RoundButton({
  onPress,
  children,
  disabled,
  danger,
  selected,
}: {
  onPress: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  danger?: boolean;
  selected?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={(event) => {
        event.stopPropagation();
        onPress();
      }}
      style={({ pressed }) => [
        styles.roundButton,
        selected && styles.roundButtonSelected,
        danger && styles.roundButtonDanger,
        disabled && styles.roundButtonDisabled,
        pressed && styles.pressed,
      ]}
    >
      {children}
    </Pressable>
  );
}

export default function ChatCallLobby({
  call,
  peer,
  title,
  statusText,
  activeUserIds,
  microphoneEnabled,
  cameraEnabled,
  speakerEnabled,
  onMicrophoneChange,
  onCameraChange,
  onSpeakerChange,
  onHangup,
}: Props) {
  const insets = useSafeAreaInsets();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [facing] = useState<CameraType>("front");
  const [controlsVisible, setControlsVisible] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const name = displayName(peer, title);
  const avatar = normalizeChatAvatarUrl(peer?.avatar_url);
  const isVideo = call.call_type === "video";

  const canShowCamera = isVideo && cameraEnabled && Boolean(cameraPermission?.granted);

  useEffect(() => {
    if (!isVideo || !cameraEnabled || cameraPermission?.granted || cameraPermission?.canAskAgain === false) return;
    void requestCameraPermission();
  }, [cameraEnabled, cameraPermission?.canAskAgain, cameraPermission?.granted, isVideo, requestCameraPermission]);

  const centreAvatar = useMemo(
    () =>
      avatar ? (
        <Image source={{ uri: avatar }} style={styles.avatar} />
      ) : (
        <View style={styles.avatarFallback}>
          <Text style={styles.initials}>{getChatInitials(name)}</Text>
        </View>
      ),
    [avatar, name]
  );

  return (
    <Pressable style={styles.screen} onPress={() => setControlsVisible((visible) => !visible)}>
      {canShowCamera ? (
        <CameraView pointerEvents="none" style={StyleSheet.absoluteFill} facing={facing} mirror />
      ) : (
        <View style={styles.audioBackground}>{centreAvatar}</View>
      )}

      {controlsVisible ? (
        <>
          <View style={[styles.top, { paddingTop: Math.max(insets.top, 12) }]} pointerEvents="box-none">
            <RoundButton onPress={() => setControlsVisible(false)}>
              <ChevronDown size={28} color="#ffffff" />
            </RoundButton>

            <View style={styles.identity} pointerEvents="none">
              <Text style={styles.name} numberOfLines={1}>{name}</Text>
              <Text style={styles.status}>{statusText}</Text>
            </View>

            <View style={styles.topRight}>
              <RoundButton onPress={() => setInviteOpen(true)}>
                <UserPlus size={25} color="#ffffff" />
              </RoundButton>
              <RoundButton onPress={() => setChatOpen(true)}>
                <MessageCircle size={25} color="#ffffff" fill="#ffffff" />
              </RoundButton>
            </View>
          </View>

          {moreOpen ? (
            <View style={[styles.moreRow, { bottom: Math.max(insets.bottom + 142, 160) }]}>
              <RoundButton onPress={() => { setMoreOpen(false); setChatOpen(true); }}>
                <MessageCircle size={23} color="#ffffff" />
              </RoundButton>
              <RoundButton onPress={() => { setMoreOpen(false); setInviteOpen(true); }}>
                <UserPlus size={23} color="#ffffff" />
              </RoundButton>
            </View>
          ) : null}

          <View style={[styles.bottomBar, { bottom: Math.max(insets.bottom + 14, 22) }]}>
            <RoundButton onPress={() => setMoreOpen((open) => !open)}>
              <MoreHorizontal size={29} color="#ffffff" />
            </RoundButton>
            <RoundButton
              disabled={!isVideo}
              selected={isVideo && cameraEnabled}
              onPress={() => onCameraChange(!cameraEnabled)}
            >
              {cameraEnabled && isVideo ? <Camera size={27} color="#050505" fill="#050505" /> : <CameraOff size={27} color="#7a7a7a" />}
            </RoundButton>
            <RoundButton selected={speakerEnabled} onPress={() => onSpeakerChange(!speakerEnabled)}>
              {speakerEnabled ? <Volume2 size={29} color="#050505" /> : <Volume1 size={29} color="#ffffff" />}
            </RoundButton>
            <RoundButton onPress={() => onMicrophoneChange(!microphoneEnabled)}>
              {microphoneEnabled ? <Mic size={28} color="#ffffff" /> : <MicOff size={28} color="#ffffff" />}
            </RoundButton>
            <RoundButton danger onPress={onHangup}>
              <PhoneOff size={30} color="#ffffff" fill="#ffffff" />
            </RoundButton>
          </View>
        </>
      ) : null}

      {chatOpen ? <ChatInCallPanel conversationId={call.conversation_id} onClose={() => setChatOpen(false)} /> : null}
      {inviteOpen ? <ChatCallInvitePanel callId={call.id} activeUserIds={activeUserIds} onClose={() => setInviteOpen(false)} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#050505" },
  audioBackground: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#080b0d" },
  avatar: { width: 214, height: 214, borderRadius: 107, backgroundColor: "#1c1c1c" },
  avatarFallback: { width: 214, height: 214, borderRadius: 107, alignItems: "center", justifyContent: "center", backgroundColor: "#242424" },
  initials: { color: "#ffffff", fontSize: 60, fontWeight: "900" },
  top: { position: "absolute", top: 0, left: 0, right: 0, minHeight: 128, paddingHorizontal: 18, flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", zIndex: 20 },
  identity: { position: "absolute", top: 72, left: 92, right: 92, alignItems: "center" },
  name: { maxWidth: "100%", color: "#ffffff", fontSize: 27, fontWeight: "900", textAlign: "center" },
  status: { color: "rgba(255,255,255,0.72)", fontSize: 17, fontWeight: "600", marginTop: 2 },
  topRight: { gap: 12 },
  bottomBar: { position: "absolute", left: 22, right: 22, minHeight: 92, borderRadius: 46, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "rgba(25,25,25,0.96)", zIndex: 20 },
  moreRow: { position: "absolute", left: 36, flexDirection: "row", gap: 12, zIndex: 21 },
  roundButton: { width: 58, height: 58, borderRadius: 29, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(18,18,18,0.94)" },
  roundButtonSelected: { backgroundColor: "#ffffff" },
  roundButtonDanger: { backgroundColor: "#ef003e" },
  roundButtonDisabled: { opacity: 0.42 },
  pressed: { opacity: 0.68 },
});
