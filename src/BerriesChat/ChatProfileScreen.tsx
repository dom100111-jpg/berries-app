import { ArrowLeft, Settings } from "lucide-react-native";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import { loadChatPreferences, type ChatPreferences } from "./ChatPreferencesEngine";
import { safeChatBack } from "./ChatNavigation";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

export default function ChatProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [preferences, setPreferences] = useState<ChatPreferences | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      const [profileResult, chatPreferences] = await Promise.all([
        supabase.from("profiles").select("id, full_name, username, avatar_url, bio, email").eq("id", data.user.id).maybeSingle(),
        loadChatPreferences(),
      ]);
      if (active) {
        setProfile(profileResult.data || null);
        setPreferences(chatPreferences);
      }
    })().finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  if (loading) {
    return <SafeAreaView style={styles.loading}><ActivityIndicator size="large" color="#111827" /></SafeAreaView>;
  }

  const useChat = Boolean(preferences?.use_chat_profile);
  const name = (useChat && preferences?.chat_display_name) || profile?.full_name || profile?.username || "Berries user";
  const bio = (useChat && preferences?.chat_bio) || profile?.bio || "Public Berries Chat profile";
  const avatar = preferences?.avatar_mode === "custom"
    ? normalizeChatAvatarUrl(preferences.chat_avatar_url)
    : preferences?.avatar_mode === "initials"
      ? ""
      : normalizeChatAvatarUrl(profile?.avatar_url);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => safeChatBack("/(tabs)/chat")} style={styles.icon}><ArrowLeft size={22} color="#111827" /></Pressable>
        <Text style={styles.headerTitle}>Chat profile</Text>
        <Pressable onPress={() => router.push("/chat/settings" as any)} style={styles.icon}><Settings size={21} color="#111827" /></Pressable>
      </View>
      <View style={styles.body}>
        {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} /> : <View style={styles.avatarFallback}><Text style={styles.initials}>{getChatInitials(name)}</Text></View>}
        <Text style={styles.name}>{name}</Text>
        {profile?.username ? <Text style={styles.username}>@{profile.username}</Text> : null}
        <Text style={styles.bio}>{bio}</Text>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Public Chat identity</Text>
          <Text style={styles.cardText}>{useChat ? "You are using a separate Chat profile." : "Chat currently uses your normal Berries profile."}</Text>
          <Text style={styles.cardText}>Visibility: {preferences?.profile_visibility || "public"}</Text>
        </View>
        <Pressable onPress={() => router.push("/chat/settings" as any)} style={styles.button}><Text style={styles.buttonText}>Edit Chat settings</Text></Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#f8fafc" },
  header: { minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, backgroundColor: "#fff", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#e2e8f0" },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#0f172a", fontSize: 18, fontWeight: "900" },
  body: { flex: 1, alignItems: "center", paddingHorizontal: 24, paddingTop: 40 },
  avatar: { width: 116, height: 116, borderRadius: 58, backgroundColor: "#e2e8f0" },
  avatarFallback: { width: 116, height: 116, borderRadius: 58, alignItems: "center", justifyContent: "center", backgroundColor: "#111827" },
  initials: { color: "#fff", fontSize: 38, fontWeight: "900" },
  name: { color: "#0f172a", fontSize: 26, fontWeight: "900", marginTop: 18, textAlign: "center" },
  username: { color: "#64748b", fontSize: 14, marginTop: 4 },
  bio: { color: "#475569", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 14, maxWidth: 320 },
  card: { alignSelf: "stretch", backgroundColor: "#fff", borderRadius: 18, padding: 16, marginTop: 28, borderWidth: 1, borderColor: "#e2e8f0", gap: 7 },
  cardTitle: { color: "#0f172a", fontSize: 16, fontWeight: "900" },
  cardText: { color: "#64748b", fontSize: 13, lineHeight: 19 },
  button: { marginTop: 18, minHeight: 48, paddingHorizontal: 20, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#111827" },
  buttonText: { color: "#fff", fontWeight: "900" },
});
