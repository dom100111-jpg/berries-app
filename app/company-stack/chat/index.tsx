import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

type ConversationRow = {
  id: string;
  created_at: string;
};

type ConversationMemberRow = {
  conversation_id: string;
  user_id: string;
};

type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  text: string | null;
  created_at: string;
};

type ProfileRow = {
  id: string;
  full_name: string | null;
};

export default function ChatIndex() {
  const [loading, setLoading] = useState(true);
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [lastMessages, setLastMessages] = useState<Record<string, MessageRow | null>>({});
  const [profiles, setProfiles] = useState<Record<string, ProfileRow>>({});
  const [membersByConversation, setMembersByConversation] = useState<Record<string, string[]>>({});

  const userIdRef = useRef<string | null>(null);

  useEffect(() => {
    init();
  }, []);

  async function init() {
    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      userIdRef.current = user.id;
      await loadConversations(user.id);
    } catch (err) {
      console.log("INIT ERROR", err);
    } finally {
      setLoading(false);
    }
  }

  async function loadConversations(userId: string) {
    try {
      const { data: myMemberRows, error: memberError } = await supabase
        .from("conversation_members")
        .select("conversation_id, user_id")
        .eq("user_id", userId);

      if (memberError) throw memberError;

      const myConversationIds = Array.from(
        new Set((myMemberRows || []).map((row) => row.conversation_id).filter(Boolean))
      );

      if (myConversationIds.length === 0) {
        setConversations([]);
        setLastMessages({});
        setProfiles({});
        setMembersByConversation({});
        return;
      }

      const { data: convoRows, error: convoError } = await supabase
        .from("conversations")
        .select("id, created_at")
        .in("id", myConversationIds)
        .order("created_at", { ascending: false });

      if (convoError) throw convoError;

      const safeConversations = (convoRows || []) as ConversationRow[];
      setConversations(safeConversations);

      const { data: allMemberRows, error: allMemberError } = await supabase
        .from("conversation_members")
        .select("conversation_id, user_id")
        .in("conversation_id", myConversationIds);

      if (allMemberError) throw allMemberError;

      const memberMap: Record<string, string[]> = {};
      const profileIds: string[] = [];

      for (const row of (allMemberRows || []) as ConversationMemberRow[]) {
        if (!memberMap[row.conversation_id]) memberMap[row.conversation_id] = [];
        memberMap[row.conversation_id].push(row.user_id);
        profileIds.push(row.user_id);
      }

      setMembersByConversation(memberMap);

      await loadLastMessages(safeConversations);
      await loadProfiles(profileIds);
    } catch (err) {
      console.log("LOAD CONVERSATIONS ERROR", err);
    }
  }

  async function loadLastMessages(rows: ConversationRow[]) {
    try {
      if (!rows.length) {
        setLastMessages({});
        return;
      }

      const conversationIds = rows.map((row) => row.id);

      const { data, error } = await supabase
        .from("messages")
        .select("id, conversation_id, sender_id, text, created_at")
        .in("conversation_id", conversationIds)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const map: Record<string, MessageRow | null> = {};
      for (const convo of rows) map[convo.id] = null;

      for (const msg of (data || []) as MessageRow[]) {
        if (!map[msg.conversation_id]) {
          map[msg.conversation_id] = msg;
        }
      }

      setLastMessages(map);
    } catch (err) {
      console.log("LOAD LAST MSG ERROR", err);
    }
  }

  async function loadProfiles(userIds: string[]) {
    try {
      const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
      if (!uniqueIds.length) {
        setProfiles({});
        return;
      }

      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", uniqueIds);

      if (error) throw error;

      const map: Record<string, ProfileRow> = {};
      for (const p of (data || []) as ProfileRow[]) {
        map[p.id] = p;
      }

      setProfiles(map);
    } catch (err) {
      console.log("LOAD PROFILES ERROR", err);
    }
  }

  function getOtherUserId(convoId: string) {
    const currentUserId = userIdRef.current;
    const members = membersByConversation[convoId] || [];
    return members.find((id) => id !== currentUserId) || "";
  }

  function getDisplayName(convoId: string) {
    const otherUserId = getOtherUserId(convoId);
    if (otherUserId) return profiles[otherUserId]?.full_name || "User";

    const last = lastMessages[convoId];
    if (last?.sender_id) return profiles[last.sender_id]?.full_name || "Conversation";

    return "Conversation";
  }

  function openChat(conversationId: string) {
    router.push(`/company-stack/chat/${conversationId}`);
  }

  const renderItem = ({ item }: { item: ConversationRow }) => {
    const last = lastMessages[item.id];
    const name = getDisplayName(item.id);

    return (
      <Pressable onPress={() => openChat(item.id)} style={styles.row}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>
        </View>

        <View style={styles.rowText}>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.message} numberOfLines={1}>
            {last?.text || "No messages yet"}
          </Text>
        </View>
      </Pressable>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#3556a8" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.replace("/auth/choose-space")} style={styles.plainBack}>
          <Text style={styles.backText}>‹</Text>
        </Pressable>

        <View style={styles.headerText}>
          <Text style={styles.title}>Chats</Text>
          <Text style={styles.subtitle}>Your personal conversations</Text>
        </View>

        <Pressable onPress={() => router.push("/company-stack/chat/new")} style={styles.plainPlus}>
          <Text style={styles.plusText}>＋</Text>
        </Pressable>
      </View>

      {conversations.length === 0 ? (
        <View style={styles.emptyPlain}>
          <Text style={styles.emptyTitle}>No chats yet</Text>
          <Text style={styles.emptyText}>Start a chat when you are ready.</Text>

          <Pressable onPress={() => router.push("/company-stack/chat/new")} style={styles.startPlain}>
            <Text style={styles.startPlainText}>＋ Start a chat</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f6f9ff",
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 14,
  },
  plainBack: {
    width: 28,
    height: 28,
    alignItems: "flex-start",
    justifyContent: "center",
    marginTop: 0,
  },
  backText: {
    color: "#111827",
    fontSize: 28,
    fontWeight: "400",
    lineHeight: 30,
  },
  headerText: {
    flex: 1,
    paddingLeft: 8,
  },
  title: {
    color: "#111827",
    fontSize: 24,
    fontWeight: "900",
  },
  subtitle: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  plainPlus: {
    width: 28,
    height: 28,
    alignItems: "flex-end",
    justifyContent: "center",
    marginTop: 2,
  },
  plusText: {
    color: "#3556a8",
    fontSize: 24,
    fontWeight: "500",
    lineHeight: 28,
  },
  list: {
    paddingHorizontal: 18,
    paddingBottom: 24,
  },
  row: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "transparent",
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#e8f0ff",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarText: {
    color: "#3556a8",
    fontSize: 15,
    fontWeight: "900",
  },
  rowText: {
    flex: 1,
  },
  name: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 4,
  },
  message: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },
  separator: {
    height: 1,
    backgroundColor: "rgba(148,163,184,0.22)",
    marginLeft: 54,
  },
  emptyPlain: {
    paddingTop: 30,
    alignItems: "center",
    paddingHorizontal: 24,
  },
  emptyTitle: {
    color: "#111827",
    fontSize: 19,
    fontWeight: "900",
    marginBottom: 6,
  },
  emptyText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 18,
  },
  startPlain: {
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  startPlainText: {
    color: "#3556a8",
    fontSize: 15,
    fontWeight: "900",
  },
});