import { Check, UsersRound } from "lucide-react-native";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import type { ChatProfile } from "./ChatTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

export default function ChatGroupCreateScreen() {
  const [title, setTitle] = useState("");
  const [contacts, setContacts] = useState<ChatProfile[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const auth = await supabase.auth.getUser();
      const user = auth.data.user;
      if (!user) return;
      const contactRows = await supabase
        .from("berries_chat_contacts")
        .select("contact_user_id")
        .eq("owner_user_id", user.id);
      const ids = (contactRows.data || []).map((row: any) => String(row.contact_user_id || "")).filter(Boolean);
      if (!ids.length) {
        if (active) setLoading(false);
        return;
      }
      const profiles = await supabase
        .from("profiles")
        .select("id, full_name, username, avatar_url, phone, email")
        .in("id", ids);
      if (active) {
        setContacts((profiles.data || []) as ChatProfile[]);
        setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  function toggle(id: string) {
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  async function create() {
    if (title.trim().length < 2) {
      Alert.alert("Group name", "Enter a name for this community.");
      return;
    }
    if (!selected.length) {
      Alert.alert("Participants", "Choose at least one contact.");
      return;
    }
    try {
      setCreating(true);
      const result = await supabase.rpc("berries_chat_create_group", {
        p_title: title.trim(),
        p_member_ids: selected,
      });
      if (result.error) throw result.error;
      const id = String(result.data || "");
      router.replace(`/chat/${id}` as any);
    } catch (error: any) {
      Alert.alert("Could not create group", error?.message || "Please try again.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.replace("/chat/groups" as any)} style={styles.cancelButton}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
        <Text style={styles.title}>New community</Text>
        <Pressable onPress={() => void create()} disabled={creating} style={styles.createButton}>
          {creating ? <ActivityIndicator size="small" color="#ffffff" /> : <Text style={styles.createText}>Create</Text>}
        </Pressable>
      </View>

      <View style={styles.nameCard}>
        <View style={styles.groupIcon}><UsersRound size={26} color="#2563eb" /></View>
        <TextInput value={title} onChangeText={setTitle} placeholder="Community name" placeholderTextColor="#94a3b8" style={styles.nameInput} maxLength={100} />
      </View>
      <Text style={styles.sectionTitle}>Choose participants · {selected.length}</Text>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color="#2563eb" /></View>
      ) : (
        <FlatList
          data={contacts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.emptyText}>Add Berries contacts before creating a community.</Text>}
          renderItem={({ item }) => {
            const name = item.full_name || item.username || item.email || "Berries contact";
            const avatar = normalizeChatAvatarUrl(item.avatar_url);
            const checked = selected.includes(item.id);
            return (
              <Pressable onPress={() => toggle(item.id)} style={styles.row}>
                {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} /> : (
                  <View style={styles.avatarFallback}><Text style={styles.initials}>{getChatInitials(name)}</Text></View>
                )}
                <View style={styles.body}>
                  <Text style={styles.name}>{name}</Text>
                  <Text style={styles.sub}>{item.username ? `@${item.username}` : item.email || "Berries contact"}</Text>
                </View>
                <View style={[styles.check, checked && styles.checkActive]}>{checked ? <Check size={17} color="#ffffff" /> : null}</View>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 10, backgroundColor: "#ffffff", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#dbe3ef" },
  cancelButton: { minWidth: 68, paddingVertical: 9 },
  cancelText: { color: "#475569", fontSize: 14, fontWeight: "800" },
  title: { color: "#0f172a", fontSize: 18, fontWeight: "900" },
  createButton: { minWidth: 68, borderRadius: 13, alignItems: "center", paddingVertical: 10, backgroundColor: "#2563eb" },
  createText: { color: "#ffffff", fontSize: 13, fontWeight: "900" },
  nameCard: { flexDirection: "row", alignItems: "center", gap: 12, margin: 14, padding: 13, borderRadius: 18, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e2e8f0" },
  groupIcon: { width: 52, height: 52, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#dbeafe" },
  nameInput: { flex: 1, color: "#0f172a", fontSize: 17, fontWeight: "800", paddingVertical: 10 },
  sectionTitle: { color: "#334155", fontSize: 13, fontWeight: "900", paddingHorizontal: 17, paddingBottom: 7 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 14, paddingBottom: 24 },
  emptyText: { color: "#64748b", textAlign: "center", paddingVertical: 36 },
  row: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 9 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#e2e8f0" },
  avatarFallback: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "#dbeafe" },
  initials: { color: "#1d4ed8", fontSize: 14, fontWeight: "900" },
  body: { flex: 1 },
  name: { color: "#0f172a", fontSize: 15, fontWeight: "900" },
  sub: { color: "#64748b", fontSize: 12, marginTop: 2 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: "#cbd5e1", alignItems: "center", justifyContent: "center" },
  checkActive: { borderColor: "#2563eb", backgroundColor: "#2563eb" },
});
