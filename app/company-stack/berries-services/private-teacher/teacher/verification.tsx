// app/company-stack/berries-services/private-teacher/teacher/verification.tsx
// TEACHER VERIFICATION - document submission and review status

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { teacherService } from "../../../../../src/services/TeacherService";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const AMBER = "#f59e0b";
const RED = "#ef4444";

function statusColor(status?: string) {
  if (status === "approved") return GREEN;
  if (status === "rejected") return RED;
  return AMBER;
}

export default function TeacherVerificationScreen() {
  const [verification, setVerification] = useState<any | null>(null);
  const [idDocumentUrl, setIdDocumentUrl] = useState("");
  const [certificateUrl, setCertificateUrl] = useState("");
  const [teachingProofUrl, setTeachingProofUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const row = await teacherService.getMyVerification();
      setVerification(row);
      setIdDocumentUrl(row?.id_document_url || "");
      setCertificateUrl(row?.certificate_url || "");
      setTeachingProofUrl(row?.teaching_proof_url || "");
    } catch (e: any) {
      Alert.alert("Verification", e?.message || "Could not load verification.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const submit = useCallback(async () => {
    if (!idDocumentUrl.trim() && !certificateUrl.trim() && !teachingProofUrl.trim()) {
      Alert.alert("Add a document", "Please add at least one document link before submitting.");
      return;
    }

    try {
      setSaving(true);
      await teacherService.submitVerification({
        idDocumentUrl: idDocumentUrl.trim() || undefined,
        certificateUrl: certificateUrl.trim() || undefined,
        teachingProofUrl: teachingProofUrl.trim() || undefined,
      });
      Alert.alert("Submitted", "Your verification is now pending review.");
      await load();
    } catch (e: any) {
      Alert.alert("Could not submit", e?.message || "Please try again.");
    } finally {
      setSaving(false);
    }
  }, [certificateUrl, idDocumentUrl, load, teachingProofUrl]);

  const status = String(verification?.status || "not_submitted");
  const color = statusColor(status);

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>Verification</Text>
        <View style={s.backBtn} />
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator size="large" color={BLUE} /></View>
      ) : (
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
            <View style={s.statusCard}>
              <View style={[s.statusIcon, { backgroundColor: `${color}18` }]}>
                <MaterialCommunityIcons name="shield-check" size={26} color={color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.statusTitle}>{status.replace(/_/g, " ").toUpperCase()}</Text>
                <Text style={s.statusCopy}>
                  Approved teachers can receive more trust signals and enterprise lesson requests.
                </Text>
              </View>
            </View>

            {verification?.rejection_reason ? (
              <View style={s.warning}>
                <MaterialCommunityIcons name="alert-circle-outline" size={18} color={RED} />
                <Text style={s.warningText}>{verification.rejection_reason}</Text>
              </View>
            ) : null}

            <Text style={s.label}>ID Document URL</Text>
            <TextInput
              style={s.input}
              value={idDocumentUrl}
              onChangeText={setIdDocumentUrl}
              autoCapitalize="none"
              placeholder="https://..."
              placeholderTextColor="#94a3b8"
            />

            <Text style={s.label}>Teaching Certificate URL</Text>
            <TextInput
              style={s.input}
              value={certificateUrl}
              onChangeText={setCertificateUrl}
              autoCapitalize="none"
              placeholder="https://..."
              placeholderTextColor="#94a3b8"
            />

            <Text style={s.label}>Teaching Proof URL</Text>
            <TextInput
              style={s.input}
              value={teachingProofUrl}
              onChangeText={setTeachingProofUrl}
              autoCapitalize="none"
              placeholder="https://..."
              placeholderTextColor="#94a3b8"
            />

            <Pressable style={[s.submitBtn, saving && { opacity: 0.65 }]} onPress={submit} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <MaterialCommunityIcons name="send-check" size={20} color="#fff" />}
              <Text style={s.submitText}>{saving ? "Submitting..." : "Submit for Review"}</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  body: { padding: 16, paddingBottom: 40 },
  statusCard: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", padding: 14, marginBottom: 14 },
  statusIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  statusTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  statusCopy: { marginTop: 4, fontSize: 11, fontWeight: "700", color: MUTED, lineHeight: 16 },
  warning: { flexDirection: "row", gap: 8, borderRadius: 14, backgroundColor: "#fef2f2", padding: 12, marginBottom: 14 },
  warningText: { flex: 1, fontSize: 11, fontWeight: "700", color: RED },
  label: { marginTop: 12, marginBottom: 6, fontSize: 12, fontWeight: "900", color: TEXT },
  input: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff", paddingHorizontal: 12, fontSize: 13, color: TEXT },
  submitBtn: { marginTop: 22, minHeight: 52, borderRadius: 16, backgroundColor: BLUE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  submitText: { color: "#fff", fontSize: 14, fontWeight: "900" },
});
