import { router } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import { ArrowLeft, Radio } from "lucide-react-native";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { createLiveStream } from "./StreamLiveEngine";

export default function StreamLiveCreateScreen() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "followers">("public");
  const [allowComments, setAllowComments] = useState(true);
  const [starting, setStarting] = useState(false);
  const canStart = Boolean(title.trim() && !starting);

  const start = async () => {
    if (!title.trim()) {
      Alert.alert("Live title", "Add a title before going live.");
      return;
    }
    try {
      setStarting(true);
      const live = await createLiveStream({ title, description, visibility, allowComments });
      router.replace({ pathname: "/chat/live/[liveId]" as any, params: { liveId: live.id } });
    } catch (error: any) {
      Alert.alert("Go Live", error?.message || "Could not start this broadcast.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <Pressable onPress={() => safeChatBack("/chat/create-post")} style={styles.iconButton}><ArrowLeft size={23} color="#0f172a" /></Pressable>
          <Text style={styles.headerTitle}>Set up Live</Text>
        </View>
        <View style={styles.content}>
          <View style={styles.preview}><Radio size={54} color="#fff" /><Text style={styles.previewTitle}>Berries Live</Text><Text style={styles.previewText}>Your camera starts after you confirm.</Text></View>
          <Text style={styles.label}>Live title</Text>
          <TextInput value={title} onChangeText={(value) => setTitle(value.slice(0, 120))} placeholder="What are you streaming?" placeholderTextColor="#94a3b8" style={styles.input} />
          <Text style={styles.counter}>{title.length}/120</Text>
          <Text style={styles.label}>Description</Text>
          <TextInput value={description} onChangeText={(value) => setDescription(value.slice(0, 1000))} multiline placeholder="Tell viewers what to expect" placeholderTextColor="#94a3b8" style={[styles.input, styles.description]} />
          <Text style={styles.counter}>{description.length}/1000</Text>
          <Text style={styles.label}>Audience</Text>
          <View style={styles.choiceRow}>
            <Choice selected={visibility === "public"} label="Everyone" onPress={() => setVisibility("public")} />
            <Choice selected={visibility === "followers"} label="Followers" onPress={() => setVisibility("followers")} />
          </View>
          <View style={styles.switchRow}><View style={{ flex: 1 }}><Text style={styles.switchTitle}>Live comments</Text><Text style={styles.switchText}>Viewers can chat during the broadcast.</Text></View><Switch value={allowComments} onValueChange={setAllowComments} trackColor={{ true: "#e11d48" }} /></View>
          <Pressable disabled={!canStart} onPress={() => void start()} style={[styles.startButton, !canStart && { opacity: 0.55 }]}>
            {starting ? <ActivityIndicator color="#fff" /> : <Radio size={21} color="#fff" />}
            <Text style={styles.startText}>{starting ? "Starting…" : "Go Live"}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Choice({ selected, label, onPress }: { selected: boolean; label: string; onPress: () => void }) {
  return <Pressable onPress={onPress} style={[styles.choice, selected && styles.choiceSelected]}><Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  header: { height: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, backgroundColor: "#fff", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#e2e8f0" },
  iconButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f5f9" },
  headerTitle: { color: "#0f172a", fontSize: 21, fontWeight: "900" },
  content: { flex: 1, padding: 16 },
  preview: { height: 210, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "#881337" },
  previewTitle: { color: "#fff", fontSize: 25, fontWeight: "900", marginTop: 12 },
  previewText: { color: "rgba(255,255,255,0.72)", marginTop: 5 },
  label: { color: "#334155", fontSize: 12, fontWeight: "900", marginTop: 17, marginBottom: 7 },
  input: { borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 14, paddingHorizontal: 13, paddingVertical: 12, color: "#0f172a", fontWeight: "700", backgroundColor: "#fff" },
  counter: { alignSelf: "flex-end", color: "#94a3b8", fontSize: 11, fontWeight: "800", marginTop: 5 },
  description: { minHeight: 90, textAlignVertical: "top" },
  choiceRow: { flexDirection: "row", gap: 9 },
  choice: { flex: 1, alignItems: "center", borderRadius: 13, paddingVertical: 12, backgroundColor: "#e2e8f0" },
  choiceSelected: { backgroundColor: "#e11d48" },
  choiceText: { color: "#475569", fontWeight: "900" },
  choiceTextSelected: { color: "#fff" },
  switchRow: { flexDirection: "row", alignItems: "center", marginTop: 20, padding: 14, borderRadius: 15, backgroundColor: "#fff", borderWidth: 1, borderColor: "#e2e8f0" },
  switchTitle: { color: "#0f172a", fontWeight: "900" },
  switchText: { color: "#64748b", fontSize: 12, marginTop: 4 },
  startButton: { marginTop: 24, height: 54, borderRadius: 17, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, backgroundColor: "#e11d48" },
  startText: { color: "#fff", fontSize: 16, fontWeight: "900" },
});
