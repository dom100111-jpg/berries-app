import { Audio } from "expo-av";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { Phone, PhoneOff, Video } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { Alert, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  acknowledgeChatCallRinging,
  isFinalChatCallStatus,
  loadChatCall,
  markChatCallMissed,
  respondToChatCall,
  subscribeToChatCall,
} from "./ChatCallEngine";
import type { ChatCallDetails } from "./ChatCallTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";
import { loadCachedChatPreferences, loadChatPreferences } from "./ChatPreferencesEngine";

export default function ChatIncomingCallScreen() {
  const params = useLocalSearchParams<{ callId?: string | string[] }>();
  const callId = Array.isArray(params.callId)
    ? params.callId[0]
    : params.callId || "";
  const [details, setDetails] = useState<ChatCallDetails | null>(null);
  const [busy, setBusy] = useState(false);
  const closingRef = useRef(false);
  const ringtoneRef = useRef<Audio.Sound | null>(null);
  const ringtoneEpochRef = useRef(0);
  const vibrationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function returnAfterIncoming(conversationId?: string | null) {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    if (conversationId) {
      router.replace(`/chat/${conversationId}` as any);
      return;
    }
    router.replace("/(tabs)/chat" as any);
  }

  async function stopRingtone() {
    ringtoneEpochRef.current += 1;
    if (vibrationTimerRef.current) clearInterval(vibrationTimerRef.current);
    vibrationTimerRef.current = null;
    const sound = ringtoneRef.current;
    ringtoneRef.current = null;
    if (!sound) return;
    try {
      sound.setOnPlaybackStatusUpdate(null);
      await sound.stopAsync();
      await sound.unloadAsync();
    } catch {}
  }

  async function startRingtone() {
    if (ringtoneRef.current || closingRef.current) return;
    const epoch = ringtoneEpochRef.current + 1;
    ringtoneEpochRef.current = epoch;
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: false,
        playThroughEarpieceAndroid: false,
      });
      const preferences = (await loadCachedChatPreferences()) || (await loadChatPreferences().catch(() => null));
      const created = await Audio.Sound.createAsync(
        require("../../assets/sounds/berries-incoming.wav"),
        { shouldPlay: true, isLooping: true, volume: 1 },
      );
      if (preferences?.call_vibration !== false) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        vibrationTimerRef.current = setInterval(() => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        }, 1800);
      }
      if (epoch !== ringtoneEpochRef.current || closingRef.current) {
        try {
          await created.sound.stopAsync();
          await created.sound.unloadAsync();
        } catch {}
        return;
      }
      ringtoneRef.current = created.sound;
    } catch (error) {
      console.log("INCOMING RINGTONE ERROR", error);
    }
  }

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function openIncoming() {
      try {
        const loaded = await loadChatCall(callId);
        if (!active) return;
        setDetails(loaded);

        if (loaded.isCaller) {
          router.replace(`/chat/call/${callId}` as any);
          return;
        }

        const myParticipation = loaded.participants?.find(
          (participant) => participant.user_id === loaded.currentUserId,
        );
        if (
          loaded.call.status === "accepted" &&
          myParticipation?.status === "accepted"
        ) {
          router.replace(`/chat/call/${callId}` as any);
          return;
        }
        if (isFinalChatCallStatus(loaded.call.status)) {
          returnAfterIncoming(loaded.call.conversation_id);
          return;
        }

        await acknowledgeChatCallRinging(loaded.call.id);
        if (!active || closingRef.current) return;
        void startRingtone();

        const callAge = Math.max(
          0,
          Date.now() - new Date(loaded.call.created_at).getTime(),
        );
        const expiryTimer = setTimeout(
          () => {
            if (closingRef.current) return;
            closingRef.current = true;
            void markChatCallMissed(loaded.call.id)
              .catch((error) => console.log("INCOMING CALL EXPIRY", error))
              .finally(() => {
                void stopRingtone();
                returnAfterIncoming(loaded.call.conversation_id);
              });
          },
          Math.max(1000, 45_000 - callAge),
        );

        const realtimeUnsubscribe = subscribeToChatCall(
          callId,
          (nextCall) => {
            setDetails((current) =>
              current ? { ...current, call: nextCall } : current,
            );
            if (nextCall.status === "accepted") {
              void stopRingtone();
              router.replace(`/chat/call/${callId}` as any);
              return;
            }
            if (isFinalChatCallStatus(nextCall.status) && !closingRef.current) {
              closingRef.current = true;
              void stopRingtone();
              returnAfterIncoming(nextCall.conversation_id);
            }
          },
          () => {
            void loadChatCall(callId).then((refreshed) => {
              if (!active) return;
              setDetails(refreshed);
              const mine = refreshed.participants?.find(
                (participant) =>
                  participant.user_id === refreshed.currentUserId,
              );
              if (
                refreshed.call.status === "accepted" ||
                mine?.status === "accepted"
              ) {
                void stopRingtone();
                router.replace(`/chat/call/${callId}` as any);
              }
            });
          },
        );

        unsubscribe = () => {
          clearTimeout(expiryTimer);
          realtimeUnsubscribe();
        };
      } catch (error: any) {
        if (active)
          Alert.alert(
            "Incoming call",
            error?.message || "The call is no longer available.",
          );
        returnAfterIncoming();
      }
    }

    if (callId) void openIncoming();
    else returnAfterIncoming();

    return () => {
      active = false;
      unsubscribe?.();
      void stopRingtone();
    };
  }, [callId]);

  async function answer() {
    if (!details || busy) return;
    setBusy(true);
    try {
      await stopRingtone();
      await respondToChatCall(details.call.id, "accept");
      router.replace(`/chat/call/${details.call.id}` as any);
    } catch (error: any) {
      Alert.alert("Could not answer", error?.message || "Please try again.");
      setBusy(false);
    }
  }

  async function decline() {
    if (!details || busy) return;
    setBusy(true);
    closingRef.current = true;
    try {
      await stopRingtone();
      await respondToChatCall(details.call.id, "decline");
    } catch (error: any) {
      Alert.alert("Could not decline", error?.message || "Please try again.");
    } finally {
      returnAfterIncoming(details.call.conversation_id);
    }
  }

  if (!details) return <View style={styles.screen} />;

  const name =
    details.title ||
    details.peer?.full_name ||
    details.peer?.username ||
    details.peer?.email ||
    "Berries contact";
  const avatar = normalizeChatAvatarUrl(details.peer?.avatar_url);
  const isVideo = details.call.call_type === "video";

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.topCopy}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.incomingLabel}>
          Incoming {isVideo ? "video" : "audio"} call
        </Text>
      </View>

      <View style={styles.person}>
        {avatar ? (
          <Image source={{ uri: avatar }} style={styles.avatar} />
        ) : (
          <View style={styles.avatarFallback}>
            <Text style={styles.initials}>{getChatInitials(name)}</Text>
          </View>
        )}
      </View>

      <View style={styles.actions}>
        <View style={styles.actionWrap}>
          <Pressable
            disabled={busy}
            onPress={() => void decline()}
            style={[styles.action, styles.decline]}
          >
            <PhoneOff size={30} color="#ffffff" fill="#ffffff" />
          </Pressable>
          <Text style={styles.actionLabel}>Decline</Text>
        </View>
        <View style={styles.actionWrap}>
          <Pressable
            disabled={busy}
            onPress={() => void answer()}
            style={[styles.action, styles.answer]}
          >
            {isVideo ? (
              <Video size={30} color="#ffffff" fill="#ffffff" />
            ) : (
              <Phone size={30} color="#ffffff" fill="#ffffff" />
            )}
          </Pressable>
          <Text style={styles.actionLabel}>Answer</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 58,
    paddingBottom: 42,
    backgroundColor: "#05090d",
  },
  topCopy: { alignItems: "center", paddingHorizontal: 24 },
  name: {
    color: "#ffffff",
    fontSize: 30,
    fontWeight: "900",
    textAlign: "center",
  },
  incomingLabel: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 18,
    fontWeight: "700",
    marginTop: 8,
  },
  person: { flex: 1, alignItems: "center", justifyContent: "center" },
  avatar: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "#1e293b",
  },
  avatarFallback: {
    width: 220,
    height: 220,
    borderRadius: 110,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1d4ed8",
  },
  initials: { color: "#ffffff", fontSize: 64, fontWeight: "900" },
  actions: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-evenly",
    paddingHorizontal: 28,
  },
  actionWrap: { alignItems: "center", gap: 10 },
  action: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: "center",
    justifyContent: "center",
  },
  decline: { backgroundColor: "#ef003f" },
  answer: { backgroundColor: "#16a34a" },
  actionLabel: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
});
