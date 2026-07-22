import { Plus, ShieldCheck, UserMinus, UsersRound, X } from "lucide-react-native";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import type { ChatMembership, ChatProfile } from "./ChatTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

type MemberRow = ChatMembership & { profile: ChatProfile | null };

export default function ChatGroupMembersScreen() {
  const params = useLocalSearchParams<{ conversationId?: string | string[] }>();
  const conversationId = Array.isArray(params.conversationId)
    ? params.conversationId[0]
    : params.conversationId || "";
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("Community");
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [contacts, setContacts] = useState<ChatProfile[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [myRole, setMyRole] = useState("member");
  const [addOpen, setAddOpen] = useState(false);
  const [busyId, setBusyId] = useState("");

  async function load() {
    const auth = await supabase.auth.getUser();
    const user = auth.data.user;
    if (!user || !conversationId) return;
    setCurrentUserId(user.id);

    const [conversationResult, memberResult, contactResult] = await Promise.all([
      supabase.from("conversations").select("title").eq("id", conversationId).maybeSingle(),
      supabase
        .from("conversation_members")
        .select("conversation_id, user_id, role, joined_at")
        .eq("conversation_id", conversationId)
        .order("joined_at", { ascending: true }),
      supabase
        .from("berries_chat_contacts")
        .select("contact_user_id")
        .eq("owner_user_id", user.id),
    ]);

    setTitle(conversationResult.data?.title || "Community");
    const membershipRows = (memberResult.data || []) as ChatMembership[];
    setMyRole(membershipRows.find((row) => row.user_id === user.id)?.role || "member");
    const memberIds = membershipRows.map((row) => row.user_id);
    const contactIds = (contactResult.data || [])
      .map((row: any) => String(row.contact_user_id || ""))
      .filter(Boolean);
    const profileIds = Array.from(new Set([...memberIds, ...contactIds]));
    const profileResult = profileIds.length
      ? await supabase
          .from("profiles")
          .select("id, full_name, username, avatar_url, phone, email")
          .in("id", profileIds)
      : { data: [], error: null } as any;
    const profiles = (profileResult.data || []) as ChatProfile[];
    const map = new Map(profiles.map((profile) => [profile.id, profile]));

    setMembers(membershipRows.map((row) => ({ ...row, profile: map.get(row.user_id) || null })));
    setContacts(contactIds.filter((id) => !memberIds.includes(id)).map((id) => map.get(id)).filter(Boolean) as ChatProfile[]);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, [conversationId]);

  const canManage = myRole === "owner" || myRole === "admin";
  const canChangeRoles = myRole === "owner";
  const memberCountLabel = useMemo(() => `${members.length} participant${members.length === 1 ? "" : "s"}`, [members.length]);

  async function addMember(profile: ChatProfile) {
    try {
      setBusyId(profile.id);
      const { error } = await supabase.rpc("berries_chat_add_group_member", {
        p_conversation_id: conversationId,
        p_user_id: profile.id,
      });
      if (error) throw error;
      await load();
    } catch (error: any) {
      Alert.alert("Could not add participant", error?.message || "Please try again.");
    } finally {
      setBusyId("");
    }
  }

  async function removeMember(member: MemberRow) {
    Alert.alert(
      "Remove participant?",
      `${member.profile?.full_name || member.profile?.username || "This participant"} will leave the community.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            void supabase
              .rpc("berries_chat_remove_group_member", {
                p_conversation_id: conversationId,
                p_user_id: member.user_id,
              })
              .then(async ({ error }) => {
                if (error) Alert.alert("Remove failed", error.message);
                else await load();
              });
          },
        },
      ]
    );
  }

  async function toggleAdmin(member: MemberRow) {
    const next = member.role === "admin" ? "member" : "admin";
    const { error } = await supabase.rpc("berries_chat_set_group_role", {
      p_conversation_id: conversationId,
      p_user_id: member.user_id,
      p_role: next,
    });
    if (error) Alert.alert("Role change failed", error.message);
    else await load();
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.replace(`/chat/${conversationId}` as any)} style={styles.back}>
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{memberCountLabel}</Text>
        </View>
        {canManage ? (
          <Pressable onPress={() => setAddOpen(true)} style={styles.addButton}>
            <Plus size={22} color="#ffffff" />
          </Pressable>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color="#2563eb" /></View>
      ) : (
        <FlatList
          data={members}
          keyExtractor={(item) => item.user_id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const name = item.profile?.full_name || item.profile?.username || item.profile?.email || "Berries participant";
            const avatar = normalizeChatAvatarUrl(item.profile?.avatar_url);
            const isMe = item.user_id === currentUserId;
            return (
              <View style={styles.row}>
                {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} /> : (
                  <View style={styles.avatarFallback}><Text style={styles.initials}>{getChatInitials(name)}</Text></View>
                )}
                <View style={styles.body}>
                  <Text style={styles.name}>{name}{isMe ? " · You" : ""}</Text>
                  <Text style={styles.role}>{item.role || "member"}</Text>
                </View>
                {canChangeRoles && !isMe && item.role !== "owner" ? (
                  <Pressable onPress={() => void toggleAdmin(item)} style={styles.iconButton}>
                    <ShieldCheck size={19} color={item.role === "admin" ? "#16a34a" : "#64748b"} />
                  </Pressable>
                ) : null}
                {canManage && !isMe && item.role !== "owner" ? (
                  <Pressable onPress={() => void removeMember(item)} style={styles.iconButton}>
                    <UserMinus size={19} color="#dc2626" />
                  </Pressable>
                ) : null}
              </View>
            );
          }}
        />
      )}

      <Modal visible={addOpen} transparent animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Berries contacts</Text>
              <Pressable onPress={() => setAddOpen(false)} style={styles.iconButton}><X size={22} color="#0f172a" /></Pressable>
            </View>
            <FlatList
              data={contacts}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.modalList}
              ListEmptyComponent={<Text style={styles.emptyText}>All of your contacts are already in this community.</Text>}
              renderItem={({ item }) => {
                const name = item.full_name || item.username || item.email || "Berries contact";
                const avatar = normalizeChatAvatarUrl(item.avatar_url);
                return (
                  <View style={styles.row}>
                    {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} /> : (
                      <View style={styles.avatarFallback}><Text style={styles.initials}>{getChatInitials(name)}</Text></View>
                    )}
                    <View style={styles.body}><Text style={styles.name}>{name}</Text><Text style={styles.role}>{item.email || "Berries contact"}</Text></View>
                    <Pressable onPress={() => void addMember(item)} style={styles.addSmall}>
                      {busyId === item.id ? <ActivityIndicator size="small" color="#ffffff" /> : <Plus size={18} color="#ffffff" />}
                    </Pressable>
                  </View>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: "#ffffff", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#dbe3ef" },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  backText: { color: "#0f172a", fontSize: 38, lineHeight: 38 },
  title: { color: "#0f172a", fontSize: 20, fontWeight: "900" },
  subtitle: { color: "#64748b", fontSize: 11, marginTop: 2 },
  addButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "#2563eb" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#e2e8f0" },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#e2e8f0" },
  avatarFallback: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "#dbeafe" },
  initials: { color: "#1d4ed8", fontSize: 14, fontWeight: "900" },
  body: { flex: 1 },
  name: { color: "#0f172a", fontSize: 15, fontWeight: "900" },
  role: { color: "#64748b", fontSize: 12, marginTop: 2, textTransform: "capitalize" },
  iconButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  modalOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(2,6,23,0.48)" },
  modalSheet: { maxHeight: "75%", minHeight: "45%", borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: "#ffffff", overflow: "hidden" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#dbe3ef" },
  modalTitle: { color: "#0f172a", fontSize: 17, fontWeight: "900" },
  modalList: { paddingHorizontal: 14, paddingBottom: 24 },
  emptyText: { color: "#64748b", textAlign: "center", paddingVertical: 30 },
  addSmall: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "#2563eb" },
});
