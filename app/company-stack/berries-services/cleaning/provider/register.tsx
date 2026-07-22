// cleaning/provider/register.tsx - Cleaner Registration
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useState } from "react";
import {
    KeyboardAvoidingView, ActivityIndicator, Alert, Keyboard, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput,
  TouchableWithoutFeedback, View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";
import ProviderServiceLocationPicker from "../../../../../src/components/berries-services/ProviderServiceLocationPicker";

const BUCKET = "provider-verifications";
const BLUE = "#f59e0b";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type PickedFile = { uri: string; name: string; mimeType: string; size?: number | null };

async function pickDocument(): Promise<PickedFile | null> {
  const r = await DocumentPicker.getDocumentAsync({
    multiple: false, copyToCacheDirectory: true,
    type: ["image/*", "application/pdf"],
  });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  return {
    uri: a.uri,
    name: a.name || "doc.pdf",
    mimeType: a.mimeType || "application/octet-stream",
    size: typeof a.size === "number" ? a.size : null,
  };
}

async function uploadFile(userId: string, folder: string, file: PickedFile): Promise<string> {
  const path = `${userId}/${folder}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const b64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
  const { error } = await supabase.storage.from(BUCKET).upload(path, decode(b64), {
    contentType: file.mimeType || "image/jpeg", upsert: true,
  });
  if (error) throw error;
  return path;
}

async function saveVerificationDocument(
  registrationId: string,
  documentType: "id" | "certificate",
  documentPath: string,
  file: PickedFile,
) {
  const { error: rpcError } = await supabase.rpc("berries_save_provider_verification_document", {
    p_registration_id: registrationId,
    p_document_type: documentType,
    p_document_url: documentPath,
    p_file_name: file.name,
    p_mime_type: file.mimeType,
    p_file_size_bytes: file.size || null,
    p_storage_bucket: BUCKET,
  });

  if (!rpcError) return;

  const { error: insertError } = await supabase.from("berries_provider_verifications").insert({
    registration_id: registrationId,
    document_type: documentType,
    document_url: documentPath,
  });

  if (insertError) throw insertError;
}

export default function CleanerRegisterScreen() {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [bio, setBio] = useState("");
  const [yearsExp, setYearsExp] = useState("");
  const [certifications, setCertifications] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [serviceRadiusKm, setServiceRadiusKm] = useState("25");
  const [idDoc, setIdDoc] = useState<PickedFile | null>(null);
  const [certDoc, setCertDoc] = useState<PickedFile | null>(null);
  const [saving, setSaving] = useState(false);
  const [providerCity, setProviderCity] = useState("");
  const [providerCountry, setProviderCountry] = useState("");
  const [providerCountryName, setProviderCountryName] = useState("");

  const submit = useCallback(async () => {
    if (!fullName.trim()) { Alert.alert("Name required"); return; }
    if (!providerCountry.trim() || !providerCity.trim()) {
      Alert.alert("Service location required", "Choose the country and city where you want to provide this service.");
      return;
    }
    if (!idDoc) {
      Alert.alert("ID document required", "Upload an ID or passport so the city admin can verify your application.");
      return;
    }
    try {
      setSaving(true);
      const { data: ad } = await supabase.auth.getUser();
      const uid = ad.user?.id;
      if (!uid) { Alert.alert("Not logged in"); return; }

      const certs = certifications.split(",").map(c => c.trim()).filter(Boolean);
      const rate = parseFloat(hourlyRate) || null;
      const registrationPayload = {
        city: providerCity.trim(),
        country_code: providerCountry.trim().toUpperCase(),
        full_name: fullName.trim(),
        phone: phone.trim() || null,
        email: email.trim() || null,
        service_area: providerCity.trim(),
        bio: bio.trim() || null,
        years_experience: yearsExp.trim() || null,
        certifications: certs.length > 0 ? certs : null,
        hourly_rate: rate,
        service_radius_km: parseInt(serviceRadiusKm) || 25,
        verification_status: "pending",
        is_available: false,
        is_online: false,
      };
      const saveDocuments = async (registrationId: string) => {
        const savedTypes: string[] = [];
        if (idDoc) {
          const url = await uploadFile(uid, "id", idDoc);
          await saveVerificationDocument(registrationId, "id", url, idDoc);
          savedTypes.push("ID / Passport");
        }
        if (certDoc) {
          const url = await uploadFile(uid, "certificate", certDoc);
          await saveVerificationDocument(registrationId, "certificate", url, certDoc);
          savedTypes.push("Certificate / License");
        }
        return savedTypes;
      };
      const submittedAlert = () => {
        Alert.alert(
          "Submitted!",
          "Your Cleaner request was sent to the city cleaning administration for approval.",
          [{ text: "OK", onPress: () => router.replace("/company-stack/berries-services/cleaning" as any) }],
        );
      };

      const { data: ex } = await supabase.from("berries_provider_registrations")
        .select("id,verification_status").eq("user_id", uid).eq("service_type", "cleaning").maybeSingle();
      if (ex?.id) {
        const status = String((ex as any).verification_status || "pending").toLowerCase();
        if (status === "approved") {
          Alert.alert("Already approved", "Your Cleaner profile is approved.", [
            { text: "Dashboard", onPress: () => router.replace("/company-stack/berries-services/cleaning/provider/dashboard" as any) },
          ]);
        } else {
          const { error: updateErr } = await supabase
            .from("berries_provider_registrations")
            .update({
              ...registrationPayload,
              updated_at: new Date().toISOString(),
            })
            .eq("id", ex.id)
            .eq("user_id", uid);
          if (updateErr) throw updateErr;
          await saveDocuments(ex.id);
          submittedAlert();
        }
        return;
      }

      const { data: reg, error: regErr } = await supabase
        .from("berries_provider_registrations")
        .insert({
          user_id: uid, service_type: "cleaning",
          ...registrationPayload,
        })
        .select("*").single();
      if (regErr) throw regErr;

      await saveDocuments(reg.id);

      submittedAlert();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Registration failed.");
    } finally { setSaving(false); }
  }, [fullName, phone, email, bio, yearsExp, certifications, hourlyRate, serviceRadiusKm, idDoc, certDoc, providerCity, providerCountry]);

  return (
    <SafeAreaView style={s.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={s.flex}
      >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={s.flex}>
          <View style={s.header}>
            <Pressable style={s.backBtn} onPress={() => router.back()}>
              <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
            </Pressable>
            <Text style={s.headerTitle}>Register as Cleaner</Text>
            <View style={s.backBtn} />
          </View>
          <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={s.hero}>
              <View style={[s.heroIcon, { backgroundColor: BLUE }]}>
                <MaterialCommunityIcons name="broom" size={32} color="#fff" />
              </View>
              <Text style={s.heroTitle}>Become a Cleaner</Text>
              <Text style={s.heroSub}>Provide cleaning services for homes and offices.</Text>
            </View>
            <Text style={s.label}>Full Name *</Text>
            <TextInput style={s.input} value={fullName} onChangeText={setFullName} placeholder="Your full name" placeholderTextColor="#94a3b8" autoCapitalize="words" />
            <Text style={s.label}>Phone</Text>
            <TextInput style={s.input} value={phone} onChangeText={setPhone} placeholder="+1 234 567 8900" placeholderTextColor="#94a3b8" keyboardType="phone-pad" />
            <Text style={s.label}>Email</Text>
            <TextInput style={s.input} value={email} onChangeText={setEmail} placeholder="you@email.com" placeholderTextColor="#94a3b8" keyboardType="email-address" autoCapitalize="none" />
            <ProviderServiceLocationPicker
              countryCode={providerCountry}
              countryName={providerCountryName}
              city={providerCity}
              onCountryChange={(country) => {
                setProviderCountry(country.code);
                setProviderCountryName(country.name);
              }}
              onCityChange={setProviderCity}
            />
            <Text style={s.label}>Bio / Experience</Text>
            <TextInput style={[s.input, s.multiline]} value={bio} onChangeText={setBio} placeholder="Describe your experience and skills..." placeholderTextColor="#94a3b8" multiline textAlignVertical="top" />
            <Text style={s.label}>Years of Experience</Text>
            <TextInput style={s.input} value={yearsExp} onChangeText={setYearsExp} placeholder="5" placeholderTextColor="#94a3b8" keyboardType="numeric" />
            <Text style={s.label}>Certifications (comma separated)</Text>
            <TextInput style={s.input} value={certifications} onChangeText={setCertifications} placeholder="License #123, OSHA Certified" placeholderTextColor="#94a3b8" />
            <Text style={s.label}>Hourly Rate (USD)</Text>
            <TextInput style={s.input} value={hourlyRate} onChangeText={setHourlyRate} placeholder="50" placeholderTextColor="#94a3b8" keyboardType="numeric" />
            <Text style={s.label}>Service Radius (km)</Text>
            <TextInput style={s.input} value={serviceRadiusKm} onChangeText={setServiceRadiusKm} placeholder="25" placeholderTextColor="#94a3b8" keyboardType="numeric" />
            <Text style={s.sectionTitle}>Verification Documents</Text>
            <UploadRow label="ID / Passport" file={idDoc} onPick={async () => setIdDoc(await pickDocument())} />
            <UploadRow label="Certificate / License" file={certDoc} onPick={async () => setCertDoc(await pickDocument())} />
            <Pressable style={[s.submitBtn, saving && { opacity: 0.55 }]} onPress={submit} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" size="small" /> : (
                <><MaterialCommunityIcons name="account-plus" size={20} color="#fff" />
                 <Text style={s.submitText}>Submit Registration</Text></>
              )}
            </Pressable>
            <View style={{ height: 40 }} />
          </ScrollView>
        </View>
      </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function UploadRow({ label, file, onPick }: { label: string; file: PickedFile | null; onPick: () => void }) {
  return (
    <View style={s.uploadBox}>
      <View style={s.uploadTop}>
        <MaterialCommunityIcons name={file ? "check-circle-outline" : "file-upload-outline"} size={18} color={file ? "#10b981" : BLUE} />
        <View style={{ flex: 1 }}>
          <Text style={s.uploadLabel}>{label}</Text>
          <Text style={s.uploadStatus}>{file ? file.name : "Tap to upload"}</Text>
        </View>
        <Pressable style={s.miniBtn} onPress={onPick}>
          <Text style={s.miniBtnText}>{file ? "Change" : "Upload"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 30, paddingTop: 12 },
  hero: { alignItems: "center", marginBottom: 24, paddingVertical: 20 },
  heroIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  heroTitle: { fontSize: 18, fontWeight: "900", color: TEXT, textAlign: "center" },
  heroSub: { marginTop: 6, fontSize: 12, fontWeight: "700", color: MUTED, textAlign: "center", paddingHorizontal: 20 },
  label: { fontSize: 12, fontWeight: "900", color: TEXT, marginTop: 16, marginBottom: 6 },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: BORDER, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 13, fontWeight: "700", color: TEXT },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  gpsRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14 },
  gpsText: { fontSize: 12, fontWeight: "700", color: MUTED },
  sectionTitle: { fontSize: 13, fontWeight: "900", color: TEXT, marginTop: 20, marginBottom: 8 },
  uploadBox: { backgroundColor: "#fff", borderRadius: 15, borderWidth: 1, borderColor: BORDER, padding: 12, marginBottom: 8 },
  uploadTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  uploadLabel: { fontSize: 11, fontWeight: "900", color: TEXT },
  uploadStatus: { fontSize: 9, fontWeight: "700", color: MUTED, marginTop: 2 },
  miniBtn: { backgroundColor: "#eff6ff", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  miniBtnText: { fontSize: 10, fontWeight: "900", color: BLUE },
  submitBtn: { marginTop: 24, minHeight: 50, borderRadius: 999, backgroundColor: BLUE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  submitText: { fontSize: 14, fontWeight: "900", color: "#fff" },
});
