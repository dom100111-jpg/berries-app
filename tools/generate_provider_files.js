// tools/generate_provider_files.js
// Generates all provider registration screens, dashboards, and updated service home screens
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', 'app', 'company-stack', 'berries-services');

const SERVICES = [
  { key: 'electrician', title: 'Electrician', icon: 'lightning-bolt', color: '#7c3aed', desc: 'Offer electrical repair and installation services.' },
  { key: 'cleaning', title: 'Cleaner', icon: 'broom', color: '#f59e0b', desc: 'Provide cleaning services for homes and offices.' },
  { key: 'mechanic', title: 'Mechanic', icon: 'wrench', color: '#8b5cf6', desc: 'Repair and maintain vehicles for customers.' },
  { key: 'gardening', title: 'Gardener', icon: 'flower', color: '#22c55e', desc: 'Provide gardening and landscaping services.' },
  { key: 'nursing', title: 'Nurse', icon: 'stethoscope', color: '#ef4444', desc: 'Provide nursing care and medical assistance.' },
  { key: 'babysitting', title: 'Babysitter', icon: 'baby-face', color: '#f59e0b', desc: 'Care for children in a safe environment.' },
  { key: 'delivery', title: 'Delivery Driver', icon: 'package-variant', color: '#0f67ff', desc: 'Deliver packages and goods to customers.' },
];

function writeFile(filepath, content) {
  const dir = path.dirname(filepath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filepath, content);
  console.log(`Wrote ${content.length}B -> ${filepath.replace(APP, '')}`);
}

SERVICES.forEach(({ key, title, icon, color, desc }) => {
  const cls = title.replace(/ /g, '');

  const register = `// ${key}/provider/register.tsx - ${title} Registration
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator, Alert, Keyboard, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput,
  TouchableWithoutFeedback, View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import * as Location from "expo-location";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";

const BUCKET = "provider-verifications";
const BLUE = "${color}";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type PickedFile = { uri: string; name: string; mimeType: string };

async function pickDocument(): Promise<PickedFile | null> {
  const r = await DocumentPicker.getDocumentAsync({
    multiple: false, copyToCacheDirectory: true,
    type: ["image/*", "application/pdf"],
  });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  return { uri: a.uri, name: a.name || "doc.pdf", mimeType: a.mimeType || "application/octet-stream" };
}

async function uploadFile(userId: string, folder: string, file: PickedFile): Promise<string> {
  const path = \`\${userId}/\${folder}/\${Date.now()}_\${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}\`;
  const b64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
  const { error } = await supabase.storage.from(BUCKET).upload(path, decode(b64), {
    contentType: file.mimeType || "image/jpeg", upsert: true,
  });
  if (error) throw error;
  return path;
}

export default function ${cls}RegisterScreen() {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [serviceArea, setServiceArea] = useState("");
  const [bio, setBio] = useState("");
  const [yearsExp, setYearsExp] = useState("");
  const [certifications, setCertifications] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [serviceRadiusKm, setServiceRadiusKm] = useState("25");
  const [idDoc, setIdDoc] = useState<PickedFile | null>(null);
  const [certDoc, setCertDoc] = useState<PickedFile | null>(null);
  const [saving, setSaving] = useState(false);
  const [gpsReady, setGpsReady] = useState(false);

  const getLocation = useCallback(async () => {
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (!p.granted) { Alert.alert("GPS needed", "Location required."); return; }
      await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setGpsReady(true);
    } catch { Alert.alert("GPS error", "Could not get location."); }
  }, []);

  React.useEffect(() => { getLocation(); }, [getLocation]);

  const submit = useCallback(async () => {
    if (!fullName.trim()) { Alert.alert("Name required"); return; }
    try {
      setSaving(true);
      const { data: ad } = await supabase.auth.getUser();
      const uid = ad.user?.id;
      if (!uid) { Alert.alert("Not logged in"); return; }

      const { data: ex } = await supabase.from("berries_provider_registrations")
        .select("id").eq("user_id", uid).eq("service_type", "${key}").maybeSingle();
      if (ex?.id) {
        Alert.alert("Already registered", "You have a ${title} profile.", [
          { text: "Dashboard", onPress: () => router.replace("/company-stack/berries-services/${key}/provider/dashboard" as any) },
        ]);
        return;
      }

      const certs = certifications.split(",").map(c => c.trim()).filter(Boolean);
      const rate = parseFloat(hourlyRate) || null;

      const { data: reg, error: regErr } = await supabase
        .from("berries_provider_registrations")
        .insert({
          user_id: uid, service_type: "${key}",
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          email: email.trim() || null,
          service_area: serviceArea.trim() || null,
          bio: bio.trim() || null,
          years_experience: yearsExp.trim() || null,
          certifications: certs.length > 0 ? certs : null,
          hourly_rate: rate,
          service_radius_km: parseInt(serviceRadiusKm) || 25,
          verification_status: "pending",
        })
        .select("*").single();
      if (regErr) throw regErr;

      if (idDoc) {
        const url = await uploadFile(uid, "id", idDoc);
        await supabase.from("berries_provider_verifications").insert({
          registration_id: reg.id, document_type: "id", document_url: url, file_name: idDoc.name,
        });
      }
      if (certDoc) {
        const url = await uploadFile(uid, "certificate", certDoc);
        await supabase.from("berries_provider_verifications").insert({
          registration_id: reg.id, document_type: "certificate", document_url: url, file_name: certDoc.name,
        });
      }

      Alert.alert("Submitted!", "Your ${title} profile is pending verification.", [
        { text: "Dashboard", onPress: () => router.replace("/company-stack/berries-services/${key}/provider/dashboard" as any) },
      ]);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Registration failed.");
    } finally { setSaving(false); }
  }, [fullName, phone, email, serviceArea, bio, yearsExp, certifications, hourlyRate, serviceRadiusKm, idDoc, certDoc]);

  return (
    <SafeAreaView style={s.safe}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={s.flex}>
          <View style={s.header}>
            <Pressable style={s.backBtn} onPress={() => router.back()}>
              <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
            </Pressable>
            <Text style={s.headerTitle}>Register as ${title}</Text>
            <View style={s.backBtn} />
          </View>
          <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={s.hero}>
              <View style={[s.heroIcon, { backgroundColor: BLUE }]}>
                <MaterialCommunityIcons name="${icon}" size={32} color="#fff" />
              </View>
              <Text style={s.heroTitle}>Become a ${title}</Text>
              <Text style={s.heroSub}>${desc}</Text>
            </View>
            <Text style={s.label}>Full Name *</Text>
            <TextInput style={s.input} value={fullName} onChangeText={setFullName} placeholder="Your full name" placeholderTextColor="#94a3b8" autoCapitalize="words" />
            <Text style={s.label}>Phone</Text>
            <TextInput style={s.input} value={phone} onChangeText={setPhone} placeholder="+1 234 567 8900" placeholderTextColor="#94a3b8" keyboardType="phone-pad" />
            <Text style={s.label}>Email</Text>
            <TextInput style={s.input} value={email} onChangeText={setEmail} placeholder="you@email.com" placeholderTextColor="#94a3b8" keyboardType="email-address" autoCapitalize="none" />
            <Text style={s.label}>Service Area</Text>
            <TextInput style={s.input} value={serviceArea} onChangeText={setServiceArea} placeholder="City or area you serve" placeholderTextColor="#94a3b8" />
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
            <View style={s.gpsRow}>
              <MaterialCommunityIcons name={gpsReady ? "check-circle" : "clock-outline"} size={16} color={gpsReady ? "#10b981" : MUTED} />
              <Text style={[s.gpsText, gpsReady && { color: "#10b981" }]}>
                {gpsReady ? "GPS ready" : "Acquiring GPS..."}
              </Text>
            </View>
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
`;

  const dashboard = `// ${key}/provider/dashboard.tsx - ${title} Dashboard
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, Alert, Platform, Pressable,
  ScrollView, StyleSheet, Text, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const RED = "#ef4444";

export default function ${cls}Dashboard() {
  const [profile, setProfile] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) return;

      const { data: reg } = await supabase
        .from("berries_provider_registrations")
        .select("*")
        .eq("user_id", uid)
        .eq("service_type", "${key}")
        .maybeSingle();
      setProfile(reg);

      if (reg?.id) {
        const { data: j } = await supabase
          .from("berries_provider_jobs")
          .select("*")
          .eq("registration_id", reg.id)
          .order("created_at", { ascending: false })
          .limit(20);
        setJobs(j || []);
      }
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleOnline = useCallback(async () => {
    if (!profile) return;
    try {
      setToggling(true);
      const newState = !profile.is_online;
      const { error } = await supabase
        .from("berries_provider_registrations")
        .update({ is_online: newState, is_available: newState })
        .eq("id", profile.id);
      if (error) throw error;
      setProfile({ ...profile, is_online: newState, is_available: newState });
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not update status.");
    } finally { setToggling(false); }
  }, [profile]);

  if (loading) {
    return <SafeAreaView style={s.safe}><View style={s.center}><ActivityIndicator size="large" color={BLUE} /></View></SafeAreaView>;
  }

  if (!profile) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}>
          <MaterialCommunityIcons name="${icon}" size={56} color={MUTED} />
          <Text style={s.emptyTitle}>No Profile Found</Text>
          <Text style={s.emptySub}>Please register as a ${title} first.</Text>
          <Pressable style={s.registerBtn} onPress={() => router.push("/company-stack/berries-services/${key}/provider/register" as any)}>
            <Text style={s.registerBtnText}>Register Now</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const activeJobs = jobs.filter(j => !["completed", "cancelled"].includes(j.status));
  const pastJobs = jobs.filter(j => ["completed", "cancelled"].includes(j.status));

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>${title} Dashboard</Text>
        <Pressable style={s.backBtn} onPress={() => router.push("/company-stack/berries-services/${key}/provider/profile" as any)}>
          <MaterialCommunityIcons name="cog-outline" size={22} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        <View style={s.statusCard}>
          <View style={s.statusInfo}>
            <Text style={s.statusName}>{profile.full_name}</Text>
            <Text style={s.statusLabel}>{profile.verification_status === "approved" ? "● Verified Provider" : "● Pending Verification"}</Text>
            <Text style={s.statusMeta}>★ {profile.rating?.toFixed(1) || "0.0"} · {profile.total_jobs || 0} jobs</Text>
          </View>
          <Pressable
            style={[s.toggleBtn, { backgroundColor: profile.is_online ? GREEN : "#94a3b8" }]}
            onPress={toggleOnline}
            disabled={toggling}
          >
            {toggling ? <ActivityIndicator color="#fff" size="small" /> : (
              <Text style={s.toggleText}>{profile.is_online ? "ONLINE" : "OFFLINE"}</Text>
            )}
          </Pressable>
        </View>

        <View style={s.quickGrid}>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/${key}/provider/jobs" as any)}>
            <MaterialCommunityIcons name="briefcase-outline" size={22} color={BLUE} />
            <Text style={s.quickLabel}>My Jobs</Text>
          </Pressable>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/${key}/provider/earnings" as any)}>
            <MaterialCommunityIcons name="wallet-outline" size={22} color={GREEN} />
            <Text style={s.quickLabel}>Earnings</Text>
          </Pressable>
          <Pressable style={s.quickTile} onPress={() => router.push("/company-stack/berries-services/${key}/provider/profile" as any)}>
            <MaterialCommunityIcons name="account-edit-outline" size={22} color={MUTED} />
            <Text style={s.quickLabel}>Edit Profile</Text>
          </Pressable>
        </View>

        {activeJobs.length > 0 && (
          <>
            <Text style={s.sectionTitle}>Active Jobs</Text>
            {activeJobs.map(j => (
              <Pressable key={j.id} style={s.jobCard} onPress={() => router.push(("/company-stack/berries-services/${key}/provider/job?jobId=" + j.id) as any)}>
                <View style={s.jobTop}>
                  <Text style={s.jobStatus}>{j.status.replace(/_/g, " ").toUpperCase()}</Text>
                  <Text style={s.jobDate}>{new Date(j.created_at).toLocaleDateString()}</Text>
                </View>
                <Text style={s.jobDesc} numberOfLines={2}>{j.description || "No description"}</Text>
                {j.address && <Text style={s.jobAddr}>📍 {j.address}</Text>}
              </Pressable>
            ))}
          </>
        )}

        {pastJobs.length > 0 && (
          <>
            <Text style={[s.sectionTitle, { marginTop: 20 }]}>Past Jobs</Text>
            {pastJobs.slice(0, 5).map(j => (
              <Pressable key={j.id} style={[s.jobCard, { opacity: 0.7 }]} onPress={() => router.push(("/company-stack/berries-services/${key}/provider/job?jobId=" + j.id) as any)}>
                <View style={s.jobTop}>
                  <Text style={[s.jobStatus, { color: j.status === "completed" ? GREEN : RED }]}>{j.status.replace(/_/g, " ").toUpperCase()}</Text>
                  <Text style={s.jobDate}>{new Date(j.created_at).toLocaleDateString()}</Text>
                </View>
                <Text style={s.jobDesc} numberOfLines={2}>{j.description || "No description"}</Text>
              </Pressable>
            ))}
          </>
        )}

        <View style={{ height: 50 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30, gap: 12 },
  emptyTitle: { fontSize: 18, fontWeight: "900", color: TEXT },
  emptySub: { fontSize: 13, fontWeight: "600", color: MUTED, textAlign: "center" },
  registerBtn: { marginTop: 8, backgroundColor: BLUE, borderRadius: 999, paddingHorizontal: 24, paddingVertical: 12 },
  registerBtnText: { color: "#fff", fontSize: 13, fontWeight: "900" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  body: { padding: 14, paddingBottom: 30 },
  statusCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  statusInfo: { flex: 1 },
  statusName: { fontSize: 16, fontWeight: "900", color: TEXT },
  statusLabel: { fontSize: 11, fontWeight: "700", color: MUTED, marginTop: 2 },
  statusMeta: { fontSize: 10, fontWeight: "600", color: MUTED, marginTop: 4 },
  toggleBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, minWidth: 80, alignItems: "center" },
  toggleText: { fontSize: 11, fontWeight: "900", color: "#fff" },
  quickGrid: { flexDirection: "row", gap: 8, marginBottom: 18 },
  quickTile: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, paddingVertical: 16 },
  quickLabel: { fontSize: 10, fontWeight: "800", color: TEXT },
  sectionTitle: { fontSize: 13, fontWeight: "900", color: TEXT, marginBottom: 8 },
  jobCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 8 },
  jobTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  jobStatus: { fontSize: 10, fontWeight: "900", color: BLUE },
  jobDate: { fontSize: 10, fontWeight: "600", color: MUTED },
  jobDesc: { fontSize: 12, fontWeight: "700", color: TEXT, lineHeight: 17 },
  jobAddr: { fontSize: 10, fontWeight: "600", color: MUTED, marginTop: 4 },
});
`;

  const home = `// ${key}/index.tsx - ${title} Hub with provider detection
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, Platform, Pressable,
  ScrollView, StyleSheet, Text, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

const BLUE = "${color}";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";

export default function ${cls}Hub() {
  const [provider, setProvider] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const checkProvider = useCallback(async () => {
    try {
      setLoading(true);
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) { setLoading(false); return; }

      const { data: reg } = await supabase
        .from("berries_provider_registrations")
        .select("id, full_name, verification_status, is_available, rating, total_jobs")
        .eq("user_id", uid)
        .eq("service_type", "${key}")
        .maybeSingle();
      setProvider(reg);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { checkProvider(); }, [checkProvider]);

  if (loading) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={s.loadingText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>⚡ Berries ${title}</Text>
        <View style={s.backBtn} />
      </View>

      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        {provider ? (
          <>
            <View style={s.providerBanner}>
              <View style={s.providerIcon}>
                <MaterialCommunityIcons name="${icon}" size={28} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.providerName}>{provider.full_name}</Text>
                <View style={s.providerMetaRow}>
                  <View style={[s.badge, { backgroundColor: provider.verification_status === "approved" ? GREEN+"18" : "#f59e0b18" }]}>
                    <MaterialCommunityIcons name={provider.verification_status === "approved" ? "check-circle" : "clock-outline"} size={12} color={provider.verification_status === "approved" ? GREEN : "#f59e0b"} />
                    <Text style={[s.badgeText, { color: provider.verification_status === "approved" ? GREEN : "#f59e0b" }]}>
                      {provider.verification_status === "approved" ? "Verified" : "Pending"}
                    </Text>
                  </View>
                  {provider.rating > 0 && (
                    <Text style={s.ratingText}>★ {provider.rating.toFixed(1)} · {provider.total_jobs} jobs</Text>
                  )}
                </View>
              </View>
            </View>

            <Pressable style={s.dashBtn} onPress={() => router.push("/company-stack/berries-services/${key}/provider/dashboard" as any)}>
              <MaterialCommunityIcons name="view-dashboard" size={22} color="#fff" />
              <Text style={s.dashBtnText}>Go to Provider Dashboard</Text>
            </Pressable>

            <Pressable style={s.settingsBtn} onPress={() => router.push("/company-stack/berries-services/${key}/provider/profile" as any)}>
              <MaterialCommunityIcons name="cog-outline" size={18} color={BLUE} />
              <Text style={s.settingsBtnText}>Provider Settings</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={s.hero}>
              <View style={s.heroIcon}>
                <MaterialCommunityIcons name="${icon}" size={40} color="#fff" />
              </View>
              <Text style={s.heroTitle}>Berries ${title}</Text>
              <Text style={s.heroSub}>${desc}</Text>
            </View>

            <Pressable style={s.requestBtn} onPress={() => router.push("/company-stack/berries-services/${key}/request" as any)}>
              <MaterialCommunityIcons name="plus-circle-outline" size={24} color="#fff" />
              <View style={{ flex: 1 }}>
                <Text style={s.requestBtnTitle}>Request a ${title}</Text>
                <Text style={s.requestBtnSub}>Get help from verified professionals</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color="rgba(255,255,255,0.7)" />
            </Pressable>

            <Pressable style={s.registerLink} onPress={() => router.push("/company-stack/berries-services/${key}/provider/register" as any)}>
              <MaterialCommunityIcons name="briefcase-plus-outline" size={18} color={BLUE} />
              <Text style={s.registerLinkText}>Become a ${title} Provider</Text>
            </Pressable>
          </>
        )}

        <View style={{ height: 60 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { fontSize: 12, fontWeight: "700", color: MUTED },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  body: { padding: 14, paddingBottom: 30 },
  hero: { alignItems: "center", paddingVertical: 30 },
  heroIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", marginBottom: 16 },
  heroTitle: { fontSize: 22, fontWeight: "900", color: TEXT },
  heroSub: { marginTop: 6, fontSize: 13, fontWeight: "600", color: MUTED, textAlign: "center", paddingHorizontal: 20, lineHeight: 18 },
  requestBtn: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: BLUE, borderRadius: 18, padding: 16, marginTop: 10 },
  requestBtnTitle: { fontSize: 15, fontWeight: "900", color: "#fff" },
  requestBtnSub: { fontSize: 10, fontWeight: "700", color: "rgba(255,255,255,0.75)", marginTop: 2 },
  registerLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 16, paddingVertical: 14, borderRadius: 16, borderWidth: 1.5, borderColor: BLUE+"40", backgroundColor: "#fff" },
  registerLinkText: { fontSize: 13, fontWeight: "900", color: BLUE },
  providerBanner: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  providerIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  providerName: { fontSize: 16, fontWeight: "900", color: TEXT },
  providerMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 9, fontWeight: "900" },
  ratingText: { fontSize: 11, fontWeight: "700", color: MUTED },
  dashBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: BLUE, borderRadius: 14, paddingVertical: 14, marginBottom: 10 },
  dashBtnText: { fontSize: 13, fontWeight: "900", color: "#fff" },
  settingsBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff" },
  settingsBtnText: { fontSize: 12, fontWeight: "900", color: BLUE },
});
`;

  writeFile(path.join(APP, key, 'provider', 'register.tsx'), register);
  writeFile(path.join(APP, key, 'provider', 'dashboard.tsx'), dashboard);
  writeFile(path.join(APP, key, 'index.tsx'), home);
});

console.log('\n✅ All 7 provider services generated!');
