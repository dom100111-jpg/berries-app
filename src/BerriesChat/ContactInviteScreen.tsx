import { router, useLocalSearchParams } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import { ArrowLeft, MessageCircle, ShieldCheck, UserPlus } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import {
  getOrCreateDirectConversation,
  loadBerriesContacts,
  resolveBerriesContactQr,
  sendBerriesContactRequest,
} from "./ContactDiscoveryEngine";
import type { ChatDiscoveredUser } from "./ContactDiscoveryTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

function displayName(person?: ChatDiscoveredUser | null) {
  return person?.full_name || person?.username || "Berries user";
}

export default function ContactInviteScreen() {
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [person, setPerson] = useState<ChatDiscoveredUser | null>(null);
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const auth = await supabase.auth.getUser();
        if (!auth.data.user) {
          router.replace({ pathname: "/auth/login", params: { next: `/chat-contact?token=${token || ""}` } } as any);
          return;
        }
        if (!token) throw new Error("This contact invitation is missing its secure token.");
        const result = await resolveBerriesContactQr(token);
        if (!result) throw new Error("This Berries contact invitation is invalid or has been disabled.");
        if (active) setPerson(result);
      } catch (error: any) {
        if (active) setErrorText(error?.message || "Could not open this Berries contact invitation.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  async function addContact() {
    if (!person?.user_id) return;
    try {
      setWorking(true);
      await sendBerriesContactRequest(person.user_id);
      const contactRows = await loadBerriesContacts();
      const nextStatus = contactRows.some((item) => item.user_id === person.user_id)
        ? "contact"
        : "outgoing";
      setPerson((current) => current ? { ...current, relationship_status: nextStatus } : current);
      Alert.alert(
        nextStatus === "contact" ? "Contact added" : "Request sent",
        nextStatus === "contact"
          ? `${displayName(person)} is now in your Berries contacts.`
          : `${displayName(person)} will see your Berries contact request.`
      );
    } catch (error: any) {
      Alert.alert("Could not add contact", error?.message || "The contact request could not be sent.");
    } finally {
      setWorking(false);
    }
  }

  async function openChat() {
    if (!person?.user_id) return;
    try {
      setWorking(true);
      const conversationId = await getOrCreateDirectConversation(person.user_id);
      router.replace(`/chat/${conversationId}` as any);
    } catch (error: any) {
      Alert.alert("Could not open chat", error?.message || "This conversation is unavailable.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => safeChatBack("/contacts")} style={styles.backButton}>
          <ArrowLeft size={24} color="#0f172a" />
        </Pressable>
        <Text style={styles.headerTitle}>Berries contact</Text>
        <View style={styles.backButton} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#1d4ed8" />
          <Text style={styles.loadingText}>Checking contact invitation…</Text>
        </View>
      ) : errorText ? (
        <View style={styles.center}>
          <ShieldCheck size={54} color="#94a3b8" />
          <Text style={styles.errorTitle}>Invitation unavailable</Text>
          <Text style={styles.errorText}>{errorText}</Text>
          <Pressable onPress={() => router.replace("/contacts" as any)} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Open contacts</Text>
          </Pressable>
        </View>
      ) : person ? (
        <View style={styles.card}>
          {normalizeChatAvatarUrl(person.avatar_url) ? (
            <Image source={{ uri: normalizeChatAvatarUrl(person.avatar_url) }} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarInitials}>{getChatInitials(displayName(person))}</Text>
            </View>
          )}
          <Text style={styles.name}>{displayName(person)}</Text>
          {person.username ? <Text style={styles.username}>@{String(person.username).replace(/^@/, "")}</Text> : null}
          <Text style={styles.explanation}>
            This QR uses a secure Berries token. It does not reveal the person's email or phone number.
          </Text>

          {person.relationship_status === "contact" ? (
            <Pressable disabled={working} onPress={() => void openChat()} style={styles.primaryButton}>
              {working ? <ActivityIndicator color="#ffffff" /> : <MessageCircle size={20} color="#ffffff" />}
              <Text style={styles.primaryButtonText}>Open chat</Text>
            </Pressable>
          ) : person.relationship_status === "outgoing" ? (
            <View style={styles.pendingBox}>
              <ShieldCheck size={20} color="#b45309" />
              <Text style={styles.pendingText}>Contact request pending</Text>
            </View>
          ) : (
            <Pressable disabled={working} onPress={() => void addContact()} style={styles.primaryButton}>
              {working ? <ActivityIndicator color="#ffffff" /> : <UserPlus size={20} color="#ffffff" />}
              <Text style={styles.primaryButtonText}>{person.relationship_status === "incoming" ? "Accept contact" : "Add contact"}</Text>
            </Pressable>
          )}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f5f8ff" },
  header: { height: 62, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#ffffff", borderBottomWidth: 1, borderBottomColor: "#e2e8f0", paddingHorizontal: 10 },
  backButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#0f172a", fontSize: 18, fontWeight: "900" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 30 },
  loadingText: { color: "#64748b", fontSize: 13, fontWeight: "800", marginTop: 12 },
  errorTitle: { color: "#0f172a", fontSize: 21, fontWeight: "900", marginTop: 14 },
  errorText: { color: "#64748b", fontSize: 13, lineHeight: 20, textAlign: "center", fontWeight: "600", marginTop: 8 },
  card: { margin: 20, marginTop: 46, borderRadius: 28, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#dbeafe", padding: 24, alignItems: "center", shadowColor: "#1e3a8a", shadowOpacity: 0.08, shadowRadius: 22, shadowOffset: { width: 0, height: 8 } },
  avatarImage: { width: 104, height: 104, borderRadius: 52 },
  avatarFallback: { width: 104, height: 104, borderRadius: 52, backgroundColor: "#dbeafe", alignItems: "center", justifyContent: "center" },
  avatarInitials: { color: "#1d4ed8", fontSize: 32, fontWeight: "900" },
  name: { color: "#0f172a", fontSize: 24, fontWeight: "900", marginTop: 16, textAlign: "center" },
  username: { color: "#64748b", fontSize: 14, fontWeight: "700", marginTop: 4 },
  explanation: { color: "#64748b", fontSize: 12, lineHeight: 18, textAlign: "center", fontWeight: "600", marginTop: 18, marginBottom: 20 },
  primaryButton: { width: "100%", minHeight: 52, borderRadius: 16, backgroundColor: "#1d4ed8", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  primaryButtonText: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
  secondaryButton: { marginTop: 20, minHeight: 48, borderRadius: 15, backgroundColor: "#dbeafe", paddingHorizontal: 22, alignItems: "center", justifyContent: "center" },
  secondaryButtonText: { color: "#1d4ed8", fontSize: 14, fontWeight: "900" },
  pendingBox: { width: "100%", minHeight: 52, borderRadius: 16, backgroundColor: "#fef3c7", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  pendingText: { color: "#b45309", fontSize: 14, fontWeight: "900" },
});
