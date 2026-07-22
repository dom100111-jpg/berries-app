import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { router, usePathname } from "expo-router";
import React, { type PropsWithChildren, useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { supabase } from "../lib/supabase";
import { registerChatPushToken } from "./ChatCallEngine";

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data as
      Record<string, unknown> | undefined;
    const isIncomingCall = data?.type === "berries_chat_call";
    return {
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      // Foreground incoming calls use the dedicated looping ringtone on the
      // incoming-call screen. Playing the push sound here would duplicate it.
      shouldPlaySound: !isIncomingCall,
      shouldSetBadge: true,
    };
  },
});

function callIdFromNotification(
  response: Notifications.NotificationResponse | null | undefined,
) {
  const data = response?.notification.request.content.data as
    Record<string, unknown> | undefined;
  if (
    data?.type !== "berries_chat_call" &&
    data?.type !== "berries_chat_missed_call"
  )
    return "";
  return typeof data.callId === "string" ? data.callId : "";
}

async function registerDeviceForChatCalls() {
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("berries-calls", {
        name: "Berries calls",
        importance: Notifications.AndroidImportance.MAX,
        sound: "berries-incoming.wav",
        lockscreenVisibility:
          Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    const permission =
      existing.status === "granted"
        ? existing
        : await Notifications.requestPermissionsAsync();
    if (permission.status !== "granted") return;

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ||
      (Constants as any).easConfig?.projectId ||
      undefined;
    if (!projectId) return;

    const token = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!token.data) return;
    await registerChatPushToken(token.data, Platform.OS, null);
  } catch (error) {
    console.log("CHAT CALL PUSH REGISTRATION", error);
  }
}

export default function ChatCallProvider({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const lastOpenedRef = useRef("");

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    let active = true;
    let currentUserId = "";
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    async function writePresence(userId: string, online: boolean) {
      if (!userId) return;
      const { error } = await supabase.rpc("berries_chat_set_presence", {
        p_is_online: online,
      });
      if (error) console.log("CHAT PRESENCE", error.message);
    }

    function stopHeartbeat() {
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = null;
    }

    function startHeartbeat(userId: string) {
      currentUserId = userId;
      stopHeartbeat();
      void writePresence(userId, true);
      heartbeat = setInterval(() => {
        if (AppState.currentState === "active") void writePresence(userId, true);
      }, 20_000);
    }

    void supabase.auth.getUser().then(({ data }) => {
      if (active && data.user) startHeartbeat(data.user.id);
    });

    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (!currentUserId) return;
      if (state === "active") startHeartbeat(currentUserId);
      else {
        stopHeartbeat();
        void writePresence(currentUserId, false);
      }
    });

    const { data: authSubscription } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session?.user) startHeartbeat(session.user.id);
        else {
          const previous = currentUserId;
          currentUserId = "";
          stopHeartbeat();
          if (previous) void writePresence(previous, false);
        }
      },
    );

    return () => {
      active = false;
      stopHeartbeat();
      appStateSubscription.remove();
      authSubscription.subscription.unsubscribe();
      if (currentUserId) void writePresence(currentUserId, false);
    };
  }, []);

  useEffect(() => {
    function openIncoming(callId: string) {
      if (!callId || lastOpenedRef.current === callId) return;
      const current = pathnameRef.current || "";
      if (
        current.includes(`/chat/call/${callId}`) ||
        current.includes(`/chat/incoming/${callId}`)
      )
        return;
      if (current.startsWith("/chat/call/")) return;

      lastOpenedRef.current = callId;
      router.push(`/chat/incoming/${callId}` as any);
      setTimeout(() => {
        if (lastOpenedRef.current === callId) lastOpenedRef.current = "";
      }, 5000);
    }

    const responseSubscription =
      Notifications.addNotificationResponseReceivedListener((response) => {
        const callId = callIdFromNotification(response);
        if (callId) openIncoming(callId);
      });

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      const callId = callIdFromNotification(response);
      if (callId) openIncoming(callId);
    });

    let participantChannel: ReturnType<typeof supabase.channel> | null = null;
    let active = true;

    async function attach(userId: string) {
      if (participantChannel) {
        await supabase.removeChannel(participantChannel);
        participantChannel = null;
      }

      void registerDeviceForChatCalls();

      const pending = await supabase
        .from("berries_chat_call_participants")
        .select("call_id, status")
        .eq("user_id", userId)
        .eq("status", "ringing")
        .order("invited_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (active && pending.data?.call_id)
        openIncoming(String(pending.data.call_id));

      participantChannel = supabase
        .channel(`berries-incoming-call-participants-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "berries_chat_call_participants",
            filter: `user_id=eq.${userId}`,
          },
          ({ new: next }: any) => {
            if (next?.status === "ringing" && next?.call_id)
              openIncoming(String(next.call_id));
          },
        )
        .subscribe();
    }

    void supabase.auth.getUser().then(({ data }) => {
      if (active && data.user) void attach(data.user.id);
    });

    const { data: authSubscription } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session?.user) void attach(session.user.id);
        else if (participantChannel) {
          void supabase.removeChannel(participantChannel);
          participantChannel = null;
        }
      },
    );

    return () => {
      active = false;
      responseSubscription.remove();
      authSubscription.subscription.unsubscribe();
      if (participantChannel) void supabase.removeChannel(participantChannel);
    };
  }, []);

  return <>{children}</>;
}
