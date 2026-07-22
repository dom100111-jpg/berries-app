import * as ImagePicker from "expo-image-picker";
import { ArrowLeft, Check, Image as ImageIcon, Save } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  DEFAULT_CHAT_PREFERENCES,
  loadChatPreferences,
  saveChatPreferences,
  uploadChatAvatar,
  type ChatAudience,
  type ChatAvatarMode,
  type ChatFontScale,
  type ChatPreferences,
  type ChatProfileVisibility,
  type ChatTheme,
} from "./ChatPreferencesEngine";
import { safeChatBack } from "./ChatNavigation";

const audienceOptions: ChatAudience[] = ["everyone", "contacts", "nobody"];
const visibilityOptions: ChatProfileVisibility[] = ["public", "contacts", "private"];
const themeOptions: ChatTheme[] = ["system", "light", "dark"];
const fontOptions: ChatFontScale[] = ["compact", "default", "large"];
const avatarOptions: ChatAvatarMode[] = ["profile", "initials", "custom"];

function label(value: string) {
  return value.replace(/_/g, " ").replace(/^./, (character) => character.toUpperCase());
}

export default function ChatSettingsScreen() {
  const [settings, setSettings] = useState<ChatPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let active = true;
    void loadChatPreferences()
      .then((value) => active && setSettings(value))
      .catch((error: any) => Alert.alert("Chat settings", error?.message || "Could not load Chat settings."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  function update<K extends keyof ChatPreferences>(key: K, value: ChatPreferences[K]) {
    setSettings((current) => (current ? { ...current, [key]: value } : current));
  }

  async function pickAvatar() {
    try {
      setUploading(true);
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Photos permission", "Allow Berries Chat to choose a custom avatar.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: false,
        quality: 0.9,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const url = await uploadChatAvatar(asset.uri, asset.mimeType || "image/jpeg");
      setSettings((current) => current ? { ...current, chat_avatar_url: url, avatar_mode: "custom" } : current);
    } catch (error: any) {
      Alert.alert("Chat avatar", error?.message || "Could not upload this avatar.");
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    if (!settings || saving) return;
    try {
      setSaving(true);
      const {
        user_id: _userId,
        created_at: _createdAt,
        updated_at: _updatedAt,
        ...patch
      } = settings;
      const next = await saveChatPreferences(patch);
      setSettings(next);
      Alert.alert("Saved", "Your public Chat settings are updated.");
    } catch (error: any) {
      Alert.alert("Chat settings", error?.message || "Could not save Chat settings.");
    } finally {
      setSaving(false);
    }
  }

  if (loading || !settings) {
    return (
      <SafeAreaView style={styles.loading}>
        <ActivityIndicator size="large" color="#111827" />
        <Text style={styles.loadingText}>Opening Chat settings…</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable onPress={() => safeChatBack("/(tabs)/chat")} style={styles.iconButton}>
          <ArrowLeft size={22} color="#111827" />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>Chat settings</Text>
          <Text style={styles.subtitle}>Only Berries public Chat uses these settings.</Text>
        </View>
        <Pressable onPress={() => void save()} disabled={saving} style={styles.saveButton}>
          {saving ? <ActivityIndicator size="small" color="#fff" /> : <Save size={19} color="#fff" />}
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Section title="Chat profile" hint="Use a separate public name, bio and avatar without changing your company profile.">
          <View style={styles.avatarRow}>
            {settings.chat_avatar_url ? (
              <Image source={{ uri: settings.chat_avatar_url }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}><ImageIcon size={28} color="#475569" /></View>
            )}
            <Pressable disabled={uploading} onPress={() => void pickAvatar()} style={styles.outlineButton}>
              {uploading ? <ActivityIndicator size="small" color="#111827" /> : <Text style={styles.outlineButtonText}>Choose avatar</Text>}
            </Pressable>
          </View>
          <ToggleRow label="Use a separate Chat profile" value={settings.use_chat_profile} onChange={(value) => update("use_chat_profile", value)} />
          <TextInput
            value={settings.chat_display_name || ""}
            onChangeText={(value) => update("chat_display_name", value || null)}
            placeholder="Public Chat display name"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />
          <TextInput
            value={settings.chat_bio || ""}
            onChangeText={(value) => update("chat_bio", value || null)}
            placeholder="Short public Chat bio"
            placeholderTextColor="#94a3b8"
            style={[styles.input, styles.bioInput]}
            multiline
            maxLength={240}
          />
          <ChoiceRow title="Avatar style" values={avatarOptions} selected={settings.avatar_mode} onSelect={(value) => update("avatar_mode", value)} />
        </Section>

        <Section title="Privacy" hint="Control who can find and contact you in public Chat.">
          <ChoiceRow title="Profile visibility" values={visibilityOptions} selected={settings.profile_visibility} onSelect={(value) => update("profile_visibility", value)} />
          <ChoiceRow title="Messages from" values={audienceOptions} selected={settings.allow_messages_from} onSelect={(value) => update("allow_messages_from", value)} />
          <ChoiceRow title="Calls from" values={audienceOptions} selected={settings.allow_calls_from} onSelect={(value) => update("allow_calls_from", value)} />
          <ToggleRow label="Show read receipts" value={settings.show_read_receipts} onChange={(value) => update("show_read_receipts", value)} />
          <ToggleRow label="Show online status" value={settings.show_online_status} onChange={(value) => update("show_online_status", value)} />
          <ToggleRow label="Show last seen" value={settings.show_last_seen} onChange={(value) => update("show_last_seen", value)} />
          <ToggleRow label="Show typing status" value={settings.show_typing_status} onChange={(value) => update("show_typing_status", value)} />
          <ToggleRow label="Show recording status" value={settings.show_recording_status} onChange={(value) => update("show_recording_status", value)} />
        </Section>

        <Section title="Calls" hint="Choose how incoming calls alert this phone.">
          <ToggleRow label="Vibrate for incoming calls" value={settings.call_vibration} onChange={(value) => update("call_vibration", value)} />
          <ChoiceRow title="Ringtone" values={["berries", "soft", "classic"]} selected={settings.incoming_ringtone} onSelect={(value) => update("incoming_ringtone", value)} />
        </Section>

        <Section title="Appearance" hint="These choices are stored for the Chat interface, not company services.">
          <ChoiceRow title="Theme" values={themeOptions} selected={settings.theme} onSelect={(value) => update("theme", value)} />
          <ChoiceRow title="Text size" values={fontOptions} selected={settings.font_scale} onSelect={(value) => update("font_scale", value)} />
          <ChoiceRow title="Wallpaper" values={["classic", "plain", "midnight"]} selected={settings.chat_wallpaper} onSelect={(value) => update("chat_wallpaper", value)} />
          <ChoiceRow title="Message bubbles" values={["soft", "compact", "bold"]} selected={settings.bubble_style} onSelect={(value) => update("bubble_style", value)} />
          <View style={styles.preview}>
            <Text style={[styles.previewTitle, settings.font_scale === "large" && { fontSize: 19 }, settings.font_scale === "compact" && { fontSize: 14 }]}>Chat preview</Text>
            <Text style={[styles.previewText, settings.font_scale === "large" && { fontSize: 16 }, settings.font_scale === "compact" && { fontSize: 12 }]}>Your font and theme preferences are saved to your public Chat account.</Text>
          </View>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.sectionHint}>{hint}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function ToggleRow({ label: text, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={styles.toggleRow}>
      <Text style={styles.rowLabel}>{text}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ false: "#cbd5e1", true: "#111827" }} />
    </View>
  );
}

function ChoiceRow<T extends string>({ title, values, selected, onSelect }: { title: string; values: readonly T[]; selected: T; onSelect: (value: T) => void }) {
  return (
    <View style={styles.choiceBlock}>
      <Text style={styles.choiceTitle}>{title}</Text>
      <View style={styles.choiceRow}>
        {values.map((value) => {
          const active = value === selected;
          return (
            <Pressable key={value} onPress={() => onSelect(value)} style={[styles.choice, active && styles.choiceActive]}>
              {active ? <Check size={14} color="#fff" /> : null}
              <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{label(value)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#f8fafc" },
  loadingText: { color: "#64748b", fontWeight: "700" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: "#fff", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#e2e8f0" },
  iconButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1 },
  title: { color: "#0f172a", fontSize: 22, fontWeight: "900" },
  subtitle: { color: "#64748b", fontSize: 11, marginTop: 2 },
  saveButton: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#111827" },
  content: { padding: 16, paddingBottom: 50, gap: 16 },
  section: { backgroundColor: "#fff", borderRadius: 18, padding: 16, borderWidth: 1, borderColor: "#e2e8f0" },
  sectionTitle: { color: "#0f172a", fontSize: 17, fontWeight: "900" },
  sectionHint: { color: "#64748b", fontSize: 12, lineHeight: 18, marginTop: 4 },
  sectionBody: { marginTop: 14, gap: 12 },
  avatarRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: "#e2e8f0" },
  avatarFallback: { width: 68, height: 68, borderRadius: 34, alignItems: "center", justifyContent: "center", backgroundColor: "#e2e8f0" },
  outlineButton: { minHeight: 42, paddingHorizontal: 15, borderRadius: 12, borderWidth: 1, borderColor: "#cbd5e1", alignItems: "center", justifyContent: "center" },
  outlineButtonText: { color: "#111827", fontWeight: "800" },
  input: { minHeight: 48, borderRadius: 13, borderWidth: 1, borderColor: "#cbd5e1", paddingHorizontal: 13, color: "#0f172a", fontSize: 14, backgroundColor: "#fff" },
  bioInput: { minHeight: 92, paddingTop: 12, textAlignVertical: "top" },
  toggleRow: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#e2e8f0" },
  rowLabel: { color: "#0f172a", fontSize: 14, fontWeight: "700", flex: 1 },
  choiceBlock: { gap: 8 },
  choiceTitle: { color: "#334155", fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.7 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 38, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: "#cbd5e1", backgroundColor: "#fff" },
  choiceActive: { backgroundColor: "#111827", borderColor: "#111827" },
  choiceText: { color: "#475569", fontSize: 12, fontWeight: "800" },
  choiceTextActive: { color: "#fff" },
  preview: { borderRadius: 14, backgroundColor: "#f1f5f9", padding: 14 },
  previewTitle: { color: "#0f172a", fontSize: 16, fontWeight: "900" },
  previewText: { color: "#475569", fontSize: 14, lineHeight: 20, marginTop: 4 },
});
