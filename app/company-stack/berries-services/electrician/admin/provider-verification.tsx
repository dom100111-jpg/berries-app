// electrician/admin/provider-verification.tsx - Electrician Provider Verification
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../../src/lib/supabase";
import { applyAdminScopeToQuery, useServiceAdmin } from "../../../../../src/lib/admin-guard";

const BUCKET = "provider-verifications";
const BLUE = "#7c3aed";

type RegistrationRow = {
  id: string; user_id: string; service_type?: string; full_name?: string | null;
  phone?: string | null; email?: string | null; service_area?: string | null;
  bio?: string | null; years_experience?: string | null; certifications?: string[] | null;
  hourly_rate?: number | null; service_radius_km?: number | null;
  verification_status?: string | null; is_online?: boolean; is_available?: boolean;
  rating?: number | null; total_jobs?: number | null;
  admin_note?: string | null; approved_by?: string | null; approved_at?: string | null;
  created_at?: string | null; updated_at?: string | null;
};

type VerificationRow = {
  id: string; registration_id: string; document_type?: string;
  document_url?: string | null; file_name?: string | null; created_at?: string | null;
};

function n(v: any) { const num = Number(v || 0); return Number.isFinite(num) ? num : 0; }

function cleanPath(p?: string | null) {
  if (!p) return "";
  let fp = String(p).trim();
  if (fp.startsWith("http")) {
    const sm = `/storage/v1/object/sign/${BUCKET}/`;
    const pm = `/storage/v1/object/public/${BUCKET}/`;
    if (fp.includes(sm)) fp = fp.split(sm)[1]?.split("?")[0] || "";
    else if (fp.includes(pm)) fp = fp.split(pm)[1]?.split("?")[0] || "";
    else return fp;
  }
  return decodeURIComponent(fp);
}

async function getSignedUrl(p?: string | null) {
  const fp = cleanPath(p); if (!fp) return "";
  if (fp.startsWith("http")) return fp;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(fp, 60 * 30);
  return error ? "" : data?.signedUrl || "";
}

function formatDate(v?: string | null) {
  if (!v) return "No date";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "No date";
  return d.toLocaleString([], { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function ElectricianProviderVerificationScreen() {
  const adminScope = useServiceAdmin("electrician");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState("");
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [verifications, setVerifications] = useState<VerificationRow[]>([]);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [expandedId, setExpandedId] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewTitle, setPreviewTitle] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      let registrationQuery = supabase.from("berries_provider_registrations")
        .select("*").eq("service_type", "electrician").order("created_at", { ascending: false }).limit(300);
      registrationQuery = applyAdminScopeToQuery(registrationQuery, adminScope);
      const { data: regs } = await registrationQuery;
      setRegistrations((regs || []) as RegistrationRow[]);

      if (regs?.length) {
        const regIds = regs.map(r => r.id);
        const { data: vers } = await supabase.from("berries_provider_verifications")
          .select("*").in("registration_id", regIds);
        const verList = (vers || []) as VerificationRow[];
        setVerifications(verList);

        const paths = verList.map(v => cleanPath(v.document_url)).filter(Boolean);
        const uniquePaths = Array.from(new Set(paths));
        const urlMap: Record<string, string> = {};
        await Promise.all(uniquePaths.map(async (p) => { const url = await getSignedUrl(p); if (url) urlMap[p] = url; }));
        setSignedUrls(urlMap);
      }
    } catch (e: any) { Alert.alert("Error", e?.message || "Failed to load."); }
    finally { setLoading(false); setRefreshing(false); }
  }, [adminScope]);

  useEffect(() => { load(); }, [load]);

  // Realtime subscription for updates
  useEffect(() => {
    const channel = supabase
      .channel("Electrician-admin-verifications")
      .on("postgres_changes", { event: "*", schema: "public", table: "berries_provider_registrations" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [load]);

  const pending = useMemo(
    () => registrations.filter(r => r.verification_status === "pending"),
    [registrations]
  );

  async function updateStatus(reg: RegistrationRow, nextStatus: string) {
    try {
      setSavingId(reg.id);
      const now = new Date().toISOString();
      const approved = nextStatus === "approved";
      const { data: au } = await supabase.auth.getUser();
      const adminId = au.user?.id || "admin";

      // Update the main registration
      const { error } = await supabase.from("berries_provider_registrations").update({
        verification_status: nextStatus,
        is_available: approved,
        is_online: approved,
        approved_by: approved ? adminId : null,
        approved_at: approved ? now : null,
        updated_at: now,
      }).eq("id", reg.id);

      if (error) throw error;

      // Also update the legacy provider profile table if it exists
      if (approved) {
        try {
          await supabase.from("transport_provider_profiles").update({
            verification_status: "approved",
            is_available: true,
            can_receive_jobs: true,
            updated_at: now,
          }).eq("user_id", reg.user_id);
        } catch {}
      }

      await load();
      Alert.alert("Updated", `Provider marked as ${nextStatus}.`);
    } catch (e: any) { Alert.alert("Error", e?.message || "Could not update provider."); }
    finally { setSavingId(""); }
  }

  async function openDoc(title: string, p?: string | null) {
    const fp = cleanPath(p);
    if (!fp) { Alert.alert("Not uploaded", `${title} was not uploaded.`); return; }
    const url = signedUrls[fp] || (await getSignedUrl(fp));
    if (!url) { Alert.alert("File missing", `${title} could not be opened.`); return; }
    if (fp.toLowerCase().endsWith(".pdf")) { Linking.openURL(url); return; }
    setPreviewTitle(title); setPreviewUrl(url);
  }

  if (loading) {
    return (
      <SafeAreaView style={ss.safe}>
        <View style={ss.center}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={ss.loadingText}>Loading providers...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={ss.safe}>
      <View style={ss.topBar}>
        <Pressable style={ss.backButton} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color="#111827" />
        </Pressable>
        <View style={ss.titleBox}>
          <Text style={ss.screenTitle}>Electrician Verification</Text>
          <Text style={ss.screenSubtitle}>{pending.length} pending · {registrations.length} total</Text>
        </View>
        <Pressable onPress={load}>
          <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={ss.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        showsVerticalScrollIndicator={false}
      >
        {pending.length === 0 && registrations.length === 0 ? (
          <View style={ss.emptyCard}>
            <MaterialCommunityIcons name="check-circle-outline" size={40} color="#94a3b8" />
            <Text style={ss.emptyTitle}>No provider registrations</Text>
            <Text style={ss.emptySub}>New providers will appear here for your approval.</Text>
          </View>
        ) : null}

        {pending.length === 0 && registrations.length > 0 ? (
          <View style={ss.emptyCard}>
            <MaterialCommunityIcons name="check-all" size={40} color="#10b981" />
            <Text style={[ss.emptyTitle, { color: "#10b981" }]}>All pending resolved</Text>
            <Text style={ss.emptySub}>No providers need verification right now.</Text>
          </View>
        ) : null}

        {pending.map(reg => {
          const docs = verifications.filter(v => v.registration_id === reg.id);
          const expanded = expandedId === reg.id;

          return (
            <View key={reg.id} style={ss.card}>
              <Pressable style={ss.cardHeader} onPress={() => setExpandedId(expanded ? "" : reg.id)}>
                <View style={ss.avatarCircle}>
                  <Text style={ss.avatarText}>{(reg.full_name || "P").trim().slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={ss.providerInfo}>
                  <Text style={ss.name}>{reg.full_name || "Unknown Provider"}</Text>
                  <Text style={ss.sub}>{reg.phone || "No phone"} {reg.email ? `· ${reg.email}` : ""}</Text>
                  <Text style={ss.sub}>{reg.service_area || "No service area"}</Text>
                  <View style={ss.metaRow}>
                    <Text style={ss.meta}>⚡ {reg.years_experience || "0"} yrs</Text>
                    {reg.hourly_rate ? <Text style={ss.meta}>💰 ${reg.hourly_rate}/hr</Text> : null}
                    <Text style={ss.meta}>📍 {reg.service_radius_km || "25"}km</Text>
                  </View>
                  <Text style={ss.date}>Registered {formatDate(reg.created_at)}</Text>
                </View>
                <MaterialCommunityIcons name={expanded ? "chevron-up" : "chevron-down"} size={20} color="#94a3b8" />
              </Pressable>

              {expanded && (
                <View style={ss.expandedBody}>
                  {reg.bio ? (
                    <View style={ss.bioCard}>
                      <Text style={ss.bioLabel}>Bio / Experience</Text>
                      <Text style={ss.bioText}>{reg.bio}</Text>
                    </View>
                  ) : null}

                  {reg.certifications && reg.certifications.length > 0 ? (
                    <View style={ss.certCard}>
                      <Text style={ss.certLabel}>Certifications</Text>
                      <View style={ss.certList}>
                        {reg.certifications.map((cert, idx) => (
                          <View key={idx} style={ss.certChip}>
                            <MaterialCommunityIcons name="certificate-outline" size={12} color={BLUE} />
                            <Text style={ss.certText}>{cert}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  {docs.length > 0 ? (
                    <>
                      <Text style={ss.docSectionTitle}>Uploaded Documents ({docs.length})</Text>
                      <View style={ss.docGrid}>
                        {docs.map(d => {
                          const url = signedUrls[cleanPath(d.document_url)];
                          const isPdf = cleanPath(d.document_url).toLowerCase().endsWith(".pdf");
                          return (
                            <Pressable key={d.id} style={ss.docCard} onPress={() => openDoc(d.document_type || "Document", d.document_url)}>
                              {url && !isPdf ? (
                                <Image source={{ uri: url }} style={ss.docImage} />
                              ) : (
                                <View style={ss.docPlaceholder}>
                                  <MaterialCommunityIcons name={isPdf ? "file-pdf-box" : "file-document-outline"} size={24} color="#64748b" />
                                </View>
                              )}
                              <Text style={ss.docLabel}>{d.document_type || "Document"}</Text>
                              <Text style={ss.docName} numberOfLines={1}>{d.file_name || "—"}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </>
                  ) : (
                    <View style={ss.noDocsNote}>
                      <MaterialCommunityIcons name="information-outline" size={14} color="#94a3b8" />
                      <Text style={ss.noDocsText}>No documents uploaded for verification.</Text>
                    </View>
                  )}

                  <View style={ss.actionRow}>
                    <Pressable
                      style={[ss.approveBtn, savingId === reg.id && { opacity: 0.5 }]}
                      onPress={() => updateStatus(reg, "approved")}
                      disabled={savingId === reg.id}
                    >
                      {savingId === reg.id ? (
                        <ActivityIndicator color="#fff" size="small" />
                      ) : (
                        <>
                          <MaterialCommunityIcons name="check" size={16} color="#fff" />
                          <Text style={ss.actionText}>Approve</Text>
                        </>
                      )}
                    </Pressable>

                    <Pressable
                      style={[ss.rejectBtn, savingId === reg.id && { opacity: 0.5 }]}
                      onPress={() => updateStatus(reg, "rejected")}
                      disabled={savingId === reg.id}
                    >
                      <MaterialCommunityIcons name="close" size={16} color="#991b1b" />
                      <Text style={ss.rejectText}>Reject</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          );
        })}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Full-Screen Image Preview */}
      <Modal visible={!!previewUrl} transparent animationType="fade">
        <View style={ss.previewOverlay}>
          <Pressable style={ss.previewCloseBtn} onPress={() => { setPreviewUrl(""); setPreviewTitle(""); }}>
            <MaterialCommunityIcons name="close-circle" size={32} color="#fff" />
          </Pressable>
          <Image source={{ uri: previewUrl }} style={ss.fullPreview} resizeMode="contain" />
          <Text style={ss.previewTitle}>{previewTitle}</Text>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const ss = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 8, fontSize: 11, fontWeight: "700", color: "#64748b" },
  topBar: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 10, flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe" },
  backButton: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center" },
  titleBox: { flex: 1, marginLeft: 8 },
  screenTitle: { fontSize: 16, fontWeight: "900", color: "#111827" },
  screenSubtitle: { fontSize: 10, color: "#64748b", fontWeight: "700", marginTop: 1 },
  container: { padding: 10, paddingBottom: 30 },
  emptyCard: { alignItems: "center", backgroundColor: "#fff", borderRadius: 20, padding: 24, borderWidth: 1, borderColor: "#e5e7eb", marginTop: 12 },
  emptyTitle: { marginTop: 8, fontSize: 13, fontWeight: "900", color: "#111827" },
  emptySub: { marginTop: 4, fontSize: 10, color: "#64748b", fontWeight: "600", textAlign: "center" },
  card: { marginBottom: 8, borderRadius: 18, backgroundColor: "#fff", padding: 12, borderWidth: 1, borderColor: "#e5e7eb" },
  cardHeader: { flexDirection: "row", alignItems: "center" },
  avatarCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#dbeafe", alignItems: "center", justifyContent: "center", marginRight: 10 },
  avatarText: { fontSize: 16, fontWeight: "900", color: BLUE },
  providerInfo: { flex: 1 },
  name: { fontSize: 14, fontWeight: "900", color: "#111827" },
  sub: { fontSize: 10, color: "#64748b", marginTop: 1, fontWeight: "700" },
  metaRow: { flexDirection: "row", gap: 8, marginTop: 3, flexWrap: "wrap" },
  meta: { fontSize: 9, fontWeight: "700", color: "#64748b" },
  date: { fontSize: 9, color: "#94a3b8", marginTop: 3, fontWeight: "600" },
  expandedBody: { marginTop: 10 },
  bioCard: { backgroundColor: "#f8fafc", borderRadius: 12, padding: 10, marginBottom: 8 },
  bioLabel: { fontSize: 10, fontWeight: "900", color: "#475569", marginBottom: 4 },
  bioText: { fontSize: 11, color: "#475569", fontWeight: "600", lineHeight: 16 },
  certCard: { backgroundColor: "#eff6ff", borderRadius: 12, padding: 10, marginBottom: 8 },
  certLabel: { fontSize: 10, fontWeight: "900", color: BLUE, marginBottom: 4 },
  certList: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  certChip: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: "#dbeafe" },
  certText: { fontSize: 9, fontWeight: "700", color: "#475569" },
  docSectionTitle: { fontSize: 11, fontWeight: "900", color: "#111827", marginBottom: 8, marginTop: 4 },
  docGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  docCard: { width: "47%", borderRadius: 12, backgroundColor: "#f8fafc", padding: 6, borderWidth: 1, borderColor: "#e2e8f0" },
  docImage: { width: "100%", height: 130, borderRadius: 8, backgroundColor: "#e2e8f0" },
  docPlaceholder: { height: 90, borderRadius: 8, backgroundColor: "#eef2f7", alignItems: "center", justifyContent: "center" },
  docLabel: { marginTop: 6, fontSize: 9, fontWeight: "900", color: "#64748b", textAlign: "center" },
  docName: { marginTop: 2, fontSize: 8, color: "#94a3b8", fontWeight: "600", textAlign: "center" },
  noDocsNote: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10 },
  noDocsText: { fontSize: 10, color: "#94a3b8", fontWeight: "600" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  approveBtn: { flex: 1, minHeight: 42, borderRadius: 999, backgroundColor: "#22c55e", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 },
  rejectBtn: { flex: 1, minHeight: 42, borderRadius: 999, backgroundColor: "#fee2e2", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 },
  actionText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  rejectText: { color: "#991b1b", fontSize: 12, fontWeight: "900" },
  previewOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.88)", alignItems: "center", justifyContent: "center", padding: 16 },
  previewCloseBtn: { position: "absolute", top: 50, right: 16, zIndex: 10 },
  fullPreview: { width: "100%", height: "72%", borderRadius: 14 },
  previewTitle: { marginTop: 14, color: "#fff", fontSize: 13, fontWeight: "900" },
});
