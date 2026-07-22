import { UserPlus, X } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import { addChatCallParticipant } from "./ChatCallEngine";
import type { ChatProfile } from "./ChatTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

type Props = {
  callId: string;
  activeUserIds: string[];
  onClose: () => void;
};

export default function ChatCallInvitePanel({ callId, activeUserIds, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [profiles, setProfiles] = useState<ChatProfile[]>([]);
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const auth = await supabase.auth.getUser();
      const user = auth.data.user;
      if (!user) return;
      const [chatContacts, legacyContacts] = await Promise.all([
        supabase
          .from("berries_chat_contacts")
          .select("contact_user_id")
          .eq("owner_user_id", user.id),
        supabase
          .from("contacts")
          .select("contact_id")
          .eq("owner_id", user.id)
          .eq("status", "approved"),
      ]);
      const ids = Array.from(
        new Set<string>(
          [
            ...(chatContacts.data || []).map((row: any) => String(row.contact_user_id || "")),
            ...(legacyContacts.data || []).map((row: any) => String(row.contact_id || "")),
          ].filter(Boolean)
        )
      ).filter((id) => id !== user.id && !activeUserIds.includes(id));
      if (!ids.length) {
        if (active) {
          setProfiles([]);
          setLoading(false);
        }
        return;
      }
      const result = await supabase
        .from("profiles")
        .select("id, full_name, username, avatar_url, phone, email")
        .in("id", ids);
      if (active) {
        setProfiles((result.data || []) as ChatProfile[]);
        setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [activeUserIds.join("|")]);

  async function invite(profile: ChatProfile) {
    try {
      setBusyId(profile.id);
      await addChatCallParticipant(callId, profile.id);
      setProfiles((rows) => rows.filter((row) => row.id !== profile.id));
      Alert.alert("Participant invited", `${profile.full_name || profile.username || "Contact"} can now join this call.`);
    } catch (error: any) {
      Alert.alert("Could not add participant", error?.message || "Please try again.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <View style={styles.overlay}>
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.header}>
          <Text style={styles.title}>Add participant</Text>
          <Pressable onPress={onClose} style={styles.closeButton}>
            <X size={22} color="#0f172a" />
          </Pressable>
        </View>
        <Text style={styles.notice}>
          Everyone in the call can see who has joined. Hidden listening is not supported.
        </Text>
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#2563eb" />
          </View>
        ) : (
          <FlatList
            data={profiles}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <Text style={styles.emptyText}>No more contacts are available to invite.</Text>
            }
            renderItem={({ item }) => {
              const name = item.full_name || item.username || item.email || "Berries contact";
              const avatar = normalizeChatAvatarUrl(item.avatar_url);
              return (
                <View style={styles.row}>
                  {avatar ? (
                    <Image source={{ uri: avatar }} style={styles.avatar} />
                  ) : (
                    <View style={styles.avatarFallback}>
                      <Text style={styles.initials}>{getChatInitials(name)}</Text>
                    </View>
                  )}
                  <View style={styles.body}>
                    <Text style={styles.name}>{name}</Text>
                    <Text style={styles.sub}>{item.username ? `@${item.username}` : item.email || "Berries contact"}</Text>
                  </View>
                  <Pressable
                    onPress={() => void invite(item)}
                    disabled={Boolean(busyId)}
                    style={styles.addButton}
                  >
                    {busyId === item.id ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <UserPlus size={19} color="#ffffff" />
                    )}
                  </Pressable>
                </View>
              );
            }}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    backgroundColor: "rgba(2,6,23,0.5)",
    zIndex: 60,
  },
  sheet: {
    maxHeight: "72%",
    minHeight: "45%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: "#ffffff",
    overflow: "hidden",
  },
  header: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#dbe3ef",
  },
  title: { color: "#0f172a", fontSize: 17, fontWeight: "900" },
  closeButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  notice: { color: "#475569", fontSize: 12, lineHeight: 18, paddingHorizontal: 18, paddingVertical: 12, backgroundColor: "#eff6ff" },
  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 14 },
  emptyText: { color: "#64748b", textAlign: "center", paddingVertical: 32 },
  row: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 9 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: "#e2e8f0" },
  avatarFallback: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: "#dbeafe" },
  initials: { color: "#1d4ed8", fontSize: 14, fontWeight: "900" },
  body: { flex: 1 },
  name: { color: "#0f172a", fontSize: 15, fontWeight: "900" },
  sub: { color: "#64748b", fontSize: 12, marginTop: 2 },
  addButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "#2563eb" },
});
