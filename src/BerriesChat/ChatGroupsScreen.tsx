import { Plus, UsersRound } from "lucide-react-native";
import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import { loadChatInbox } from "./ChatEngine";
import type { ChatInboxItem } from "./ChatTypes";
import { formatInboxTimestamp, getInboxPreview } from "./ChatUtils";

export default function ChatGroupsScreen() {
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<ChatInboxItem[]>([]);

  const load = useCallback(async () => {
    const auth = await supabase.auth.getUser();
    const user = auth.data.user;
    if (!user) return;
    const inbox = await loadChatInbox(user.id);
    setGroups(
      inbox.filter(
        (item) =>
          item.conversation.type === "group" ||
          item.conversation.type === "community" ||
          (item.memberCount || 0) > 2
      )
    );
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => void load(), [load]));

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.replace("/(tabs)/chat" as any)} style={styles.back}>
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Communities</Text>
          <Text style={styles.subtitle}>Visible group conversations and calls</Text>
        </View>
        <Pressable onPress={() => router.push("/chat/group-create" as any)} style={styles.addButton}>
          <Plus size={23} color="#ffffff" />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color="#2563eb" /></View>
      ) : (
        <FlatList
          data={groups}
          keyExtractor={(item) => item.conversation.id}
          contentContainerStyle={groups.length ? styles.list : styles.emptyList}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}><UsersRound size={36} color="#2563eb" /></View>
              <Text style={styles.emptyTitle}>Create your first community</Text>
              <Text style={styles.emptyText}>Add Berries contacts, choose administrators, chat, and make visible group calls.</Text>
              <Pressable onPress={() => router.push("/chat/group-create" as any)} style={styles.primaryButton}>
                <Text style={styles.primaryText}>Create group</Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(`/chat/${item.conversation.id}` as any)}
              style={styles.row}
            >
              <View style={styles.groupAvatar}><UsersRound size={22} color="#2563eb" /></View>
              <View style={styles.body}>
                <View style={styles.topLine}>
                  <Text style={styles.name} numberOfLines={1}>{item.conversation.title || "Berries community"}</Text>
                  <Text style={styles.time}>{formatInboxTimestamp(item.lastMessage?.created_at || item.conversation.updated_at)}</Text>
                </View>
                <Text style={styles.preview} numberOfLines={1}>{item.memberCount || 0} members · {getInboxPreview(item.lastMessage)}</Text>
              </View>
              {item.unreadCount ? <View style={styles.badge}><Text style={styles.badgeText}>{item.unreadCount}</Text></View> : null}
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: "#ffffff", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#dbe3ef" },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  backText: { color: "#0f172a", fontSize: 38, lineHeight: 38 },
  title: { color: "#0f172a", fontSize: 22, fontWeight: "900" },
  subtitle: { color: "#64748b", fontSize: 11, marginTop: 2 },
  addButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#2563eb" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 14 },
  emptyList: { flexGrow: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 11, borderRadius: 18, padding: 13, marginBottom: 10, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e2e8f0" },
  groupAvatar: { width: 52, height: 52, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#dbeafe" },
  body: { flex: 1 },
  topLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { flex: 1, color: "#0f172a", fontSize: 16, fontWeight: "900" },
  time: { color: "#64748b", fontSize: 10 },
  preview: { color: "#64748b", fontSize: 12, marginTop: 5 },
  badge: { minWidth: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#dc2626" },
  badgeText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 34 },
  emptyIcon: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center", backgroundColor: "#dbeafe" },
  emptyTitle: { color: "#0f172a", fontSize: 21, fontWeight: "900", marginTop: 18, textAlign: "center" },
  emptyText: { color: "#64748b", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 8 },
  primaryButton: { marginTop: 18, borderRadius: 15, paddingHorizontal: 22, paddingVertical: 13, backgroundColor: "#2563eb" },
  primaryText: { color: "#ffffff", fontSize: 14, fontWeight: "900" },
});
