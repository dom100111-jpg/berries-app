// app/company-stack/berries-services/private-teacher/teacher/register.tsx
// PRIVATE TEACHER PROVIDER REGISTRATION
// Qualifications, subjects, experience, verification documents

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Location from "expo-location";
import { decode } from "base64-arraybuffer";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";
import ProviderServiceLocationPicker from "../../../../../src/components/berries-services/ProviderServiceLocationPicker";

const BUCKET = "provider-verifications";
const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type PickedFile = { uri: string; name: string; mimeType: string };

async function pickDocument(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: false,
    copyToCacheDirectory: true,
    type: ["image/*", "application/pdf"],
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  return { uri: asset.uri, name: asset.name || "document.pdf", mimeType: asset.mimeType || "application/octet-stream" };
}

async function uploadFile(userId: string, folder: string, file: PickedFile): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${userId}/${folder}/${Date.now()}_${safeName}`;
  const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
  const { error } = await supabase.storage.from(BUCKET).upload(path, decode(base64), {
    contentType: file.mimeType || "image/jpeg",
    upsert: true,
  });
  if (error) throw error;
  return path;
}

async function saveVerificationDocument(
  registrationId: string,
  documentType: "id" | "certificate" | "teaching_proof",
  documentPath: string,
  file: PickedFile,
) {
  const { error: rpcError } = await supabase.rpc("berries_save_provider_verification_document", {
    p_registration_id: registrationId,
    p_document_type: documentType,
    p_document_url: documentPath,
    p_file_name: file.name,
    p_mime_type: file.mimeType,
    p_file_size_bytes: null,
    p_storage_bucket: BUCKET,
  });

  if (!rpcError) return;

  const { error: insertError } = await supabase
    .from("berries_provider_verifications")
    .insert({
      registration_id: registrationId,
      document_type: documentType,
      document_url: documentPath,
      status: "pending",
    });

  if (insertError) throw insertError;
}

async function getCurrentCoordinates() {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return null;

    const current = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    return {
      latitude: current.coords.latitude,
      longitude: current.coords.longitude,
    };
  } catch {
    return null;
  }
}

const SUBJECT_OPTIONS = [
  "Mathematics", "Physics", "Chemistry", "Biology", "English",
  "French", "Spanish", "German", "Chinese", "Arabic",
  "History", "Geography", "Computer Science", "Programming",
  "Piano", "Guitar", "Violin", "Singing", "Art", "Drawing",
  "Yoga", "Fitness", "Cooking", "Photography", "Business", "Economics",
];

const LEVEL_OPTIONS = ["Beginner", "Intermediate", "Advanced", "Expert", "All Levels"];

export default function TeacherRegisterScreen() {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [teachingLevels, setTeachingLevels] = useState<string[]>([]);
  const [languages, setLanguages] = useState("English");
  const [acceptsOnline, setAcceptsOnline] = useState(true);
  const [acceptsInPerson, setAcceptsInPerson] = useState(true);
  const [providerCity, setProviderCity] = useState("");
  const [providerCountry, setProviderCountry] = useState("");
  const [providerCountryName, setProviderCountryName] = useState("");

  const [idDocument, setIdDocument] = useState<PickedFile | null>(null);
  const [certificate, setCertificate] = useState<PickedFile | null>(null);
  const [teachingProof, setTeachingProof] = useState<PickedFile | null>(null);

  const [saving, setSaving] = useState(false);

  const toggleSubject = useCallback((sub: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(sub) ? prev.filter((s) => s !== sub) : [...prev, sub]
    );
  }, []);

  const toggleLevel = useCallback((lvl: string) => {
    setTeachingLevels((prev) =>
      prev.includes(lvl) ? prev.filter((l) => l !== lvl) : [...prev, lvl]
    );
  }, []);

  const submitRegistration = useCallback(async () => {
    if (!fullName.trim()) { Alert.alert("Name required", "Enter your full name."); return; }
    if (!bio.trim()) { Alert.alert("Bio required", "Write a short bio."); return; }
    if (selectedSubjects.length === 0) { Alert.alert("Subject needed", "Select at least one subject."); return; }
    if (!providerCountry.trim() || !providerCity.trim()) {
      Alert.alert("Service location required", "Choose the country and city where you want to teach.");
      return;
    }
    const rate = parseFloat(hourlyRate);
    if (!rate || rate <= 0) { Alert.alert("Rate needed", "Set your hourly rate."); return; }

    try {
      setSaving(true);
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) { Alert.alert("Not logged in", "Please sign in first."); return; }

      const currentLocation = await getCurrentCoordinates();

      const { data: existing } = await supabase
        .from("berries_teacher_profiles")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      if (existing?.id) {
        Alert.alert("Already registered", "You already have a teacher profile.", [
          { text: "Go to Dashboard", onPress: () => router.replace("/company-stack/berries-services/private-teacher/teacher" as any) },
        ]);
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("berries_teacher_profiles")
        .insert({
          user_id: userId,
          full_name: fullName.trim(),
          display_name: fullName.trim().split(" ")[0],
          bio: bio.trim(),
          hourly_rate: rate,
          currency: "USD",
          languages: languages.split(",").map((l: string) => l.trim()).filter(Boolean),
          teaching_levels: teachingLevels,
          accepts_online: acceptsOnline,
          accepts_in_person: acceptsInPerson,
          verification_status: "pending",
          is_online: false,
          rating: 0,
          total_reviews: 0,
          total_lessons: 0,
        })
        .select("*")
        .single();
      if (profileError) throw profileError;

      for (const sub of selectedSubjects) {
        await supabase.from("berries_teacher_subjects").insert({
          teacher_id: profile.id,
          subject: sub,
          level: teachingLevels[0] || null,
          price_per_hour: rate,
        });
      }

      const { data: registration, error: registrationError } = await supabase
        .from("berries_provider_registrations")
        .upsert(
          {
            user_id: userId,
            service_type: "private-teacher",
            full_name: fullName.trim(),
            phone: phone.trim() || null,
            service_area: providerCity.trim(),
            city: providerCity.trim(),
            country_code: providerCountry.trim().toUpperCase(),
            location_lat: currentLocation?.latitude || null,
            location_lng: currentLocation?.longitude || null,
            hourly_rate: rate,
            service_radius_km: 20,
            verification_status: "pending",
            is_available: false,
            is_online: false,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,service_type" },
        )
        .select("id")
        .single();

      if (registrationError || !registration?.id) {
        throw registrationError || new Error("Teacher provider registration was not created.");
      }

      // Same upload pipeline as Cleaning: FileSystem legacy Base64 is decoded
      // into an ArrayBuffer before Supabase Storage upload. Documents are then
      // attached to the provider application the scoped service admin reviews.
      if (idDocument) {
        const path = await uploadFile(userId, "id", idDocument);
        await saveVerificationDocument(registration.id, "id", path, idDocument);
      }
      if (certificate) {
        const path = await uploadFile(userId, "certificate", certificate);
        await saveVerificationDocument(registration.id, "certificate", path, certificate);
      }
      if (teachingProof) {
        const path = await uploadFile(userId, "teaching-proof", teachingProof);
        await saveVerificationDocument(registration.id, "teaching_proof", path, teachingProof);
      }

      Alert.alert(
        "Welcome!",
        "Your teacher profile has been created and is pending verification.",
        [{ text: "Go to Dashboard", onPress: () => router.replace("/company-stack/berries-services/private-teacher/teacher" as any) }]
      );
    } catch (err: any) {
      Alert.alert("Registration failed", err?.message || "Could not complete registration.");
    } finally {
      setSaving(false);
    }
  }, [fullName, bio, selectedSubjects, providerCountry, providerCity, hourlyRate, languages, teachingLevels, acceptsOnline, acceptsInPerson, idDocument, certificate, teachingProof, phone]);

  return (
    <SafeAreaView style={s.safe}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={s.flex}>
          <View style={s.header}>
            <Pressable style={s.backBtn} onPress={() => router.back()}>
              <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
            </Pressable>
            <Text style={s.headerTitle}>Register as Teacher</Text>
            <View style={s.backBtn} />
          </View>

          <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={s.hero}>
              <View style={s.heroIcon}>
                <MaterialCommunityIcons name="account-school" size={32} color="#fff" />
              </View>
              <Text style={s.heroTitle}>Become a Private Teacher</Text>
              <Text style={s.heroSub}>Set your subjects, rates, and start teaching students on Berries.</Text>
            </View>

            <Text style={s.label}>Full Name *</Text>
            <TextInput style={s.input} value={fullName} onChangeText={setFullName} placeholder="Your full name" placeholderTextColor="#94a3b8" autoCapitalize="words" />

            <Text style={s.label}>Phone Number</Text>
            <TextInput style={s.input} value={phone} onChangeText={setPhone} placeholder="+1 234 567 8900" placeholderTextColor="#94a3b8" keyboardType="phone-pad" />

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

            <Text style={s.label}>Bio *</Text>
            <TextInput style={[s.input, s.multiline]} value={bio} onChangeText={setBio} placeholder="Describe your teaching experience, qualifications, and style..." placeholderTextColor="#94a3b8" multiline textAlignVertical="top" />

            <Text style={s.label}>Hourly Rate * (USD)</Text>
            <TextInput style={s.input} value={hourlyRate} onChangeText={setHourlyRate} placeholder="25" placeholderTextColor="#94a3b8" keyboardType="numeric" />

            <Text style={s.label}>Languages (comma separated)</Text>
            <TextInput style={s.input} value={languages} onChangeText={setLanguages} placeholder="English, French, Spanish" placeholderTextColor="#94a3b8" />

            <Text style={s.label}>Teaching Levels *</Text>
            <View style={s.chipRow}>
              {LEVEL_OPTIONS.map((lvl) => {
                const active = teachingLevels.includes(lvl);
                return (
                  <Pressable key={lvl} style={[s.chip, active && s.chipActive]} onPress={() => toggleLevel(lvl)}>
                    <Text style={[s.chipText, active && s.chipTextActive]}>{lvl}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={s.label}>Teaching Mode</Text>
            <View style={s.chipRow}>
              <Pressable style={[s.chip, acceptsOnline && s.chipActive]} onPress={() => setAcceptsOnline(!acceptsOnline)}>
                <MaterialCommunityIcons name="laptop" size={14} color={acceptsOnline ? "#fff" : BLUE} />
                <Text style={[s.chipText, acceptsOnline && s.chipTextActive]}>Online</Text>
              </Pressable>
              <Pressable style={[s.chip, acceptsInPerson && s.chipActive]} onPress={() => setAcceptsInPerson(!acceptsInPerson)}>
                <MaterialCommunityIcons name="map-marker" size={14} color={acceptsInPerson ? "#fff" : BLUE} />
                <Text style={[s.chipText, acceptsInPerson && s.chipTextActive]}>In Person</Text>
              </Pressable>
            </View>

            <Text style={s.label}>Subjects * ({selectedSubjects.length} selected)</Text>
            <View style={s.subjectGrid}>
              {SUBJECT_OPTIONS.map((sub) => {
                const active = selectedSubjects.includes(sub);
                return (
                  <Pressable key={sub} style={[s.subjectChip, active && s.subjectChipActive]} onPress={() => toggleSubject(sub)}>
                    <Text style={[s.subjectChipText, active && s.subjectChipTextActive]} numberOfLines={1}>{sub}</Text>
                    {active && <MaterialCommunityIcons name="check" size={12} color="#fff" />}
                  </Pressable>
                );
              })}
            </View>

            <Text style={s.sectionTitle}>Verification Documents</Text>

            <UploadLine label="ID / Passport" file={idDocument} onPick={async () => setIdDocument(await pickDocument())} />
            <UploadLine label="Teaching Certificate (optional)" file={certificate} onPick={async () => setCertificate(await pickDocument())} />
            <UploadLine label="Proof of Teaching (optional)" file={teachingProof} onPick={async () => setTeachingProof(await pickDocument())} />

            <Pressable style={[s.submitBtn, saving && { opacity: 0.55 }]} onPress={submitRegistration} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" size="small" /> : (
                <>
                  <MaterialCommunityIcons name="account-plus" size={20} color="#fff" />
                  <Text style={s.submitText}>Submit Registration</Text>
                </>
              )}
            </Pressable>

            <View style={{ height: 40 }} />
          </ScrollView>
        </View>
      </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}

function UploadLine({ label, file, onPick }: { label: string; file: PickedFile | null; onPick: () => void }) {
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
  heroIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  heroTitle: { fontSize: 18, fontWeight: "900", color: TEXT, textAlign: "center" },
  heroSub: { marginTop: 6, fontSize: 12, fontWeight: "700", color: MUTED, textAlign: "center", paddingHorizontal: 20 },
  label: { fontSize: 12, fontWeight: "900", color: TEXT, marginTop: 16, marginBottom: 6 },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: BORDER, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 13, fontWeight: "700", color: TEXT },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff" },
  chipActive: { backgroundColor: BLUE, borderColor: BLUE },
  chipText: { fontSize: 12, fontWeight: "800", color: BLUE },
  chipTextActive: { color: "#fff" },
  subjectGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  subjectChip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff" },
  subjectChipActive: { backgroundColor: BLUE, borderColor: BLUE },
  subjectChipText: { fontSize: 10, fontWeight: "800", color: TEXT },
  subjectChipTextActive: { color: "#fff" },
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
