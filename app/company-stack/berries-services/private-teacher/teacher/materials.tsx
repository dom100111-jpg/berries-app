// app/company-stack/berries-services/private-teacher/teacher/materials.tsx
// TEACHER MATERIAL LIBRARY - PDFs, slides, videos, worksheets, images

import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { teacherService, type TeachingMaterialRow } from "../../../../../src/services/TeacherService";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";

const VISIBILITY = [
  { value: "private", label: "Private", icon: "lock-outline" },
  { value: "free", label: "Free", icon: "gift-outline" },
  { value: "premium", label: "Premium", icon: "diamond-stone" },
  { value: "lesson_only", label: "Lesson Only", icon: "school-outline" },
  { value: "students_only", label: "Students", icon: "account-group-outline" },
];

function materialIcon(type?: string | null): keyof typeof MaterialCommunityIcons.glyphMap {
  const safe = String(type || "").toLowerCase();
  if (safe.includes("pdf")) return "file-pdf-box";
  if (safe.includes("video")) return "file-video-outline";
  if (safe.includes("image")) return "file-image-outline";
  if (safe.includes("audio")) return "file-music-outline";
  return "file-document-outline";
}

export default function TeacherMaterialsScreen() {
  const [materials, setMaterials] = useState<TeachingMaterialRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState("");
  const [price, setPrice] = useState("");
  const [visibility, setVisibility] = useState("private");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setMaterials(await teacherService.getMyMaterials());
    } catch (e: any) {
      Alert.alert("Materials", e?.message || "Could not load materials.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const upload = useCallback(async () => {
    if (!title.trim()) {
      Alert.alert("Required", "Add a material title first.");
      return;
    }

    const picked = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
      type: ["application/pdf", "image/*", "video/*", "audio/*", "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
    });

    if (picked.canceled || !picked.assets?.[0]) return;
    const file = picked.assets[0];

    try {
      setUploading(true);
      const base64 = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const saved = await teacherService.uploadMaterial(
        {
          base64,
          fileName: file.name || "teacher-material",
          mimeType: file.mimeType || "application/octet-stream",
        },
        {
          title: title.trim(),
          subject: subject.trim() || undefined,
          level: level.trim() || undefined,
          visibility,
          price: price.trim() ? Number(price) || 0 : 0,
        }
      );
      setMaterials((prev) => [saved, ...prev]);
      setTitle("");
      setSubject("");
      setLevel("");
      setPrice("");
      Alert.alert("Uploaded", "Material added to your library.");
    } catch (e: any) {
      Alert.alert("Upload failed", e?.message || "Could not upload material.");
    } finally {
      setUploading(false);
    }
  }, [level, price, subject, title, visibility]);

  const openMaterial = useCallback(async (material: TeachingMaterialRow) => {
    try {
      const url = await teacherService.getMaterialUrl(material);
      if (!url) return;
      await Linking.openURL(url);
    } catch (e: any) {
      Alert.alert("Open failed", e?.message || "Could not open material.");
    }
  }, []);

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>Teaching Materials</Text>
        <View style={s.backBtn} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <Text style={s.section}>Add Material</Text>
          <TextInput style={s.input} placeholder="Title" placeholderTextColor="#94a3b8" value={title} onChangeText={setTitle} />
          <View style={s.inlineRow}>
            <TextInput style={[s.input, s.inlineInput]} placeholder="Subject" placeholderTextColor="#94a3b8" value={subject} onChangeText={setSubject} />
            <TextInput style={[s.input, s.inlineInput]} placeholder="Level" placeholderTextColor="#94a3b8" value={level} onChangeText={setLevel} />
          </View>
          <TextInput style={s.input} placeholder="Price for premium material" placeholderTextColor="#94a3b8" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.visibilityRow}>
            {VISIBILITY.map((item) => (
              <Pressable key={item.value} style={[s.chip, visibility === item.value && s.chipActive]} onPress={() => setVisibility(item.value)}>
                <MaterialCommunityIcons name={item.icon as any} size={14} color={visibility === item.value ? "#fff" : BLUE} />
                <Text style={[s.chipText, visibility === item.value && s.chipTextActive]}>{item.label}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Pressable style={[s.uploadBtn, uploading && { opacity: 0.55 }]} onPress={upload} disabled={uploading}>
            {uploading ? <ActivityIndicator color="#fff" /> : (
              <>
                <MaterialCommunityIcons name="cloud-upload-outline" size={20} color="#fff" />
                <Text style={s.uploadText}>Choose File & Upload</Text>
              </>
            )}
          </Pressable>

          <Text style={[s.section, { marginTop: 24 }]}>My Library</Text>
          {loading ? <ActivityIndicator color={BLUE} /> : null}
          {!loading && materials.length === 0 ? (
            <View style={s.empty}>
              <MaterialCommunityIcons name="bookshelf" size={44} color="#cbd5e1" />
              <Text style={s.emptyText}>No materials yet.</Text>
            </View>
          ) : null}
          {materials.map((item) => (
            <Pressable key={item.id} style={s.materialCard} onPress={() => openMaterial(item)}>
              <View style={s.fileIcon}>
                <MaterialCommunityIcons name={materialIcon(item.file_type)} size={24} color={BLUE} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.materialTitle} numberOfLines={1}>{item.title}</Text>
                <Text style={s.materialMeta} numberOfLines={1}>
                  {item.subject || "General"}{item.level ? ` • ${item.level}` : ""} • {item.visibility.replace(/_/g, " ")}
                </Text>
              </View>
              {item.price > 0 ? <Text style={s.price}>{item.currency} {item.price}</Text> : <Text style={s.free}>Free</Text>}
            </Pressable>
          ))}
          <View style={{ height: 70 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  body: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 30 },
  section: { fontSize: 12, fontWeight: "900", color: TEXT, marginBottom: 8 },
  input: { borderWidth: 1, borderColor: BORDER, borderRadius: 14, backgroundColor: "#fff", paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, fontWeight: "700", color: TEXT, marginBottom: 8 },
  inlineRow: { flexDirection: "row", gap: 8 },
  inlineInput: { flex: 1 },
  visibilityRow: { gap: 8, paddingVertical: 4, paddingRight: 16 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff" },
  chipActive: { backgroundColor: BLUE, borderColor: BLUE },
  chipText: { fontSize: 11, fontWeight: "800", color: BLUE },
  chipTextActive: { color: "#fff" },
  uploadBtn: { marginTop: 12, minHeight: 52, borderRadius: 999, backgroundColor: BLUE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  uploadText: { color: "#fff", fontSize: 15, fontWeight: "900" },
  empty: { alignItems: "center", paddingVertical: 30 },
  emptyText: { marginTop: 8, fontSize: 12, fontWeight: "700", color: MUTED },
  materialCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 12, marginBottom: 8 },
  fileIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center" },
  materialTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  materialMeta: { marginTop: 3, fontSize: 10, fontWeight: "700", color: MUTED, textTransform: "capitalize" },
  price: { fontSize: 11, fontWeight: "900", color: BLUE },
  free: { fontSize: 11, fontWeight: "900", color: GREEN },
});
