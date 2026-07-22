import { router } from "expo-router";
import { safeChatBack } from "../../../src/BerriesChat/ChatNavigation";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

type ContactRow = {
  id: string;
  owner_id: string;
  contact_id: string;
  status: string | null;
};

type ProfileRow = {
  id: string;
  full_name: string | null;
  username?: string | null;
  phone?: string | null;
  email?: string | null;
  avatar_url?: string | null;
};

type ContactWithProfile = ContactRow & {
  profile?: ProfileRow | null;
};

export default function NewChatScreen() {
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [contacts, setContacts] = useState<ContactWithProfile[]>([]);
  const [search, setSearch] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");

  useEffect(() => {
    loadContacts();
  }, []);

  async function loadContacts() {
    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      const { data: contactRows, error: contactError } = await supabase
        .from("contacts")
        .select("*")
        .eq("owner_id", user.id)
        .eq("status", "approved")
        .order("created_at", { ascending: false });

      if (contactError) throw contactError;

      const safeContacts = (contactRows || []) as ContactRow[];
      const contactIds = safeContacts.map((item) => item.contact_id).filter(Boolean);

      if (!contactIds.length) {
        setContacts([]);
        return;
      }

      const { data: profileRows, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, username, phone, email, avatar_url")
        .in("id", contactIds);

      if (profileError) throw profileError;

      const profileMap: Record<string, ProfileRow> = {};
      ((profileRows || []) as ProfileRow[]).forEach((profile) => {
        profileMap[profile.id] = profile;
      });

      const merged = safeContacts.map((contact) => ({
        ...contact,
        profile: profileMap[contact.contact_id] || null,
      }));

      setContacts(merged);
    } catch (error: any) {
      console.log("LOAD CONTACTS ERROR", error);
      Alert.alert("Contacts error", error?.message || "Could not load contacts.");
    } finally {
      setLoading(false);
    }
  }

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;

    return contacts.filter((item) => {
      const profile = item.profile;
      return (
        String(profile?.full_name || "").toLowerCase().includes(q) ||
        String(profile?.username || "").toLowerCase().includes(q) ||
        String(profile?.phone || "").toLowerCase().includes(q) ||
        String(profile?.email || "").toLowerCase().includes(q)
      );
    });
  }, [contacts, search]);

  async function findExistingConversation(otherUserId: string) {
    const { data: myRows, error: myError } = await supabase
      .from("conversation_members")
      .select("conversation_id")
      .eq("user_id", currentUserId);

    if (myError) throw myError;

    const myConversationIds = (myRows || [])
      .map((row: any) => row.conversation_id)
      .filter(Boolean);

    if (!myConversationIds.length) return "";

    const { data: otherRows, error: otherError } = await supabase
      .from("conversation_members")
      .select("conversation_id")
      .eq("user_id", otherUserId)
      .in("conversation_id", myConversationIds);

    if (otherError) throw otherError;

    return String(otherRows?.[0]?.conversation_id || "");
  }

  async function startChat(contact: ContactWithProfile) {
    try {
      if (starting) return;

      const otherUserId = contact.contact_id;
      if (!currentUserId || !otherUserId) return;

      setStarting(true);

      const existingConversationId = await findExistingConversation(otherUserId);

      if (existingConversationId) {
        router.push(`/chat/${existingConversationId}`);
        return;
      }

      const { data: newConversation, error: conversationError } = await supabase
        .from("conversations")
        .insert({
          type: "direct",
          title: null,
        })
        .select("*")
        .single();

      if (conversationError) throw conversationError;

      const conversationId = newConversation.id;

      const { error: memberError } = await supabase
        .from("conversation_members")
        .insert([
          {
            conversation_id: conversationId,
            user_id: currentUserId,
          },
          {
            conversation_id: conversationId,
            user_id: otherUserId,
          },
        ]);

      if (memberError) throw memberError;

      router.push(`/chat/${conversationId}`);
    } catch (error: any) {
      console.log("START CHAT ERROR", error);
      Alert.alert("Start chat failed", error?.message || "Could not start chat.");
    } finally {
      setStarting(false);
    }
  }

  function getName(item: ContactWithProfile) {
    return (
      item.profile?.full_name ||
      item.profile?.username ||
      item.profile?.phone ||
      item.profile?.email ||
      "Berries contact"
    );
  }

  function renderContact({ item }: { item: ContactWithProfile }) {
    const name = getName(item);

    return (
      <Pressable onPress={() => startChat(item)} style={styles.contactRow}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>
        </View>

        <View style={styles.contactTextBox}>
          <Text style={styles.contactName}>{name}</Text>
          <Text style={styles.contactSub} numberOfLines={1}>
            {item.profile?.phone || item.profile?.email || "Berries contact"}
          </Text>
        </View>

        <Text style={styles.openText}>Chat</Text>
      </Pressable>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#3556a8" />
        <Text style={styles.loadingText}>Loading contacts...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => safeChatBack("/(tabs)/chat")} style={styles.backButton}>
          <Text style={styles.backText}>‹</Text>
        </Pressable>

        <View style={styles.headerTextBox}>
          <Text style={styles.title}>Start Chat</Text>
          <Text style={styles.subtitle}>Choose one of your Berries contacts</Text>
        </View>
      </View>

      <View style={styles.searchBox}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search contacts..."
          placeholderTextColor="#94a3b8"
          style={styles.searchInput}
        />
      </View>

      {filteredContacts.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No approved contacts yet</Text>
          <Text style={styles.emptyText}>
            Add or accept contacts first, then you can start a chat.
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredContacts}
          keyExtractor={(item) => item.id}
          renderItem={renderContact}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          showsVerticalScrollIndicator={false}
        />
      )}

      {starting ? (
        <View style={styles.startingOverlay}>
          <ActivityIndicator color="#ffffff" />
          <Text style={styles.startingText}>Opening chat...</Text>
        </View>
      ) : null}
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
    backgroundColor: "#f6f9ff",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "800",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 14,
  },
  backButton: {
    width: 34,
    height: 34,
    alignItems: "flex-start",
    justifyContent: "center",
    marginRight: 6,
  },
  backText: {
    color: "#111827",
    fontSize: 30,
    fontWeight: "400",
    lineHeight: 32,
  },
  headerTextBox: {
    flex: 1,
  },
  title: {
    color: "#111827",
    fontSize: 23,
    fontWeight: "900",
  },
  subtitle: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  searchBox: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  searchInput: {
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d7e6fd",
    paddingHorizontal: 16,
    color: "#111827",
    fontSize: 14,
    fontWeight: "700",
  },
  list: {
    paddingHorizontal: 18,
    paddingBottom: 24,
  },
  contactRow: {
    minHeight: 74,
    flexDirection: "row",
    alignItems: "center",
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#e8f0ff",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarText: {
    color: "#3556a8",
    fontSize: 16,
    fontWeight: "900",
  },
  contactTextBox: {
    flex: 1,
  },
  contactName: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
  },
  contactSub: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 4,
  },
  openText: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "900",
  },
  separator: {
    height: 1,
    backgroundColor: "rgba(148,163,184,0.22)",
    marginLeft: 56,
  },
  emptyBox: {
    paddingTop: 42,
    paddingHorizontal: 28,
    alignItems: "center",
  },
  emptyTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 8,
    textAlign: "center",
  },
  emptyText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 20,
  },
  startingOverlay: {
    position: "absolute",
    left: 24,
    right: 24,
    bottom: 34,
    borderRadius: 18,
    backgroundColor: "rgba(15,23,42,0.86)",
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  startingText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
    marginTop: 6,
  },
});
