// tools/build_all_admin_offices.js
// Builds complete admin offices for all Berries service departments.
// Each office has: index, provider-verification, live-monitor, providers, customers, requests, payouts, wallet, disputes, reports, settings.

const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', 'app', 'company-stack', 'berries-services');

// All services that need full admin offices
const SERVICES = [
  { key: 'delivery', title: 'Delivery', icon: 'truck-delivery-outline', color: '#0f67ff', desc: 'Delivery drivers, package jobs and delivery finance', tasks: ['Approve pending delivery drivers','Review vehicle documents','Monitor active delivery jobs','Check revenue and payouts','Manage disputes'] },
  { key: 'towing', title: 'Towing', icon: 'tow-truck', color: '#f59e0b', desc: 'Towing providers, roadside jobs and service reports', tasks: ['Approve pending towing providers','Review tow truck documents','Monitor active tow jobs','Check revenue and payouts','Manage roadside disputes'] },
  { key: 'ambulance', title: 'Ambulance', icon: 'ambulance', color: '#ef4444', desc: 'Emergency providers, cases and safety reports', tasks: ['Approve pending ambulance providers','Review emergency vehicle docs','Monitor active cases','Check revenue and payouts','Manage emergency disputes'] },
  { key: 'logistics', title: 'Logistics', icon: 'warehouse', color: '#7c3aed', desc: 'Logistics requests, fleets and commercial jobs', tasks: ['Approve pending logistics providers','Review fleet documents','Monitor active logistics','Check revenue and payouts','Manage logistics disputes'] },
  { key: 'truck', title: 'Truck', icon: 'truck-outline', color: '#475569', desc: 'Truck providers, heavy transport and bookings', tasks: ['Approve pending truck providers','Review truck documents','Monitor active truck jobs','Check revenue and payouts','Manage truck disputes'] },
  { key: 'bus', title: 'Bus', icon: 'bus', color: '#0891b2', desc: 'Bus providers, routes and group transport', tasks: ['Approve pending bus providers','Review bus documents','Monitor active bus jobs','Check revenue and payouts','Manage bus disputes'] },
  { key: 'motorcycle', title: 'Motorcycle', icon: 'motorbike', color: '#ea580c', desc: 'Motorcycle providers and fast service jobs', tasks: ['Approve pending motorcycle providers','Review bike documents','Monitor active bike jobs','Check revenue and payouts','Manage bike disputes'] },
  { key: 'electrician', title: 'Electrician', icon: 'lightning-bolt-outline', color: '#7c3aed', desc: 'Electrician providers, repair jobs and home services', tasks: ['Approve pending electrician providers','Review license documents','Monitor active electrical jobs','Check revenue and payouts','Manage electrical disputes'] },
  { key: 'plumbing', title: 'Plumbing', icon: 'pipe-wrench', color: '#0f67ff', desc: 'Plumbing providers, repair jobs and reports', tasks: ['Approve pending plumbing providers','Review license documents','Monitor active plumbing jobs','Check revenue and payouts','Manage plumbing disputes'] },
  { key: 'cleaning', title: 'Cleaning', icon: 'broom', color: '#f59e0b', desc: 'Cleaning providers, home and company jobs', tasks: ['Approve pending cleaning providers','Review ID documents','Monitor active cleaning jobs','Check revenue and payouts','Manage cleaning disputes'] },
  { key: 'mechanic', title: 'Mechanic', icon: 'wrench-outline', color: '#8b5cf6', desc: 'Mechanic providers, vehicle repair and support', tasks: ['Approve pending mechanic providers','Review license documents','Monitor active mechanic jobs','Check revenue and payouts','Manage mechanic disputes'] },
  { key: 'gardening', title: 'Gardening', icon: 'flower-outline', color: '#22c55e', desc: 'Gardening providers and outdoor services', tasks: ['Approve pending gardening providers','Review ID documents','Monitor active gardening jobs','Check revenue and payouts','Manage gardening disputes'] },
  { key: 'education', title: 'Education', icon: 'school-outline', color: '#8b5cf6', desc: 'Tutors, private teachers and education services', tasks: ['Approve pending tutors and teachers','Review teaching documents','Monitor active sessions','Check revenue and payouts','Manage education disputes'] },
  { key: 'babysitting', title: 'Babysitting', icon: 'baby-face-outline', color: '#f59e0b', desc: 'Babysitters, nursing support and family services', tasks: ['Approve pending babysitting providers','Review background documents','Monitor active babysitting','Check revenue and payouts','Manage babysitting disputes'] },
];

function writeFile(filepath, content) {
  const dir = path.dirname(filepath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filepath, content);
  console.log('  Wrote', filepath.replace(APP + '/', ''));
}

SERVICES.forEach(s => {
  const cls = s.title.replace(/\s/g, '');
  const adminDir = path.join(APP, s.key, 'admin');

  // ── A) ADMIN INDEX HUB ──
  writeFile(path.join(adminDir, 'index.tsx'), `// ${s.key}/admin/index.tsx - ${s.title} Administration Hub
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../../src/lib/supabase";

const BLUE = "${s.color}";
const GREEN = "#10b981";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type AdminItem = {
  title: string;
  subtitle: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  path: string;
  badge?: string;
  badgeColor?: string;
};

export default function ${cls}AdminHome() {
  const [pendingCount, setPendingCount] = useState(0);
  const [loadingCount, setLoadingCount] = useState(true);

  const loadPending = useCallback(async () => {
    try {
      const { count, error } = await supabase
        .from("berries_provider_registrations")
        .select("*", { count: "exact", head: true })
        .eq("service_type", "${s.key}")
        .eq("verification_status", "pending");
      if (!error && typeof count === "number") setPendingCount(count);
    } catch {} finally { setLoadingCount(false); }
  }, []);

  useEffect(() => { loadPending(); }, [loadPending]);

  // Re-fetch every 30 seconds
  useEffect(() => {
    const interval = setInterval(loadPending, 30000);
    return () => clearInterval(interval);
  }, [loadPending]);

  const items: AdminItem[] = [
    { title: "Provider Verification", subtitle: "Approve providers", icon: "shield-check-outline", path: "/company-stack/berries-services/${s.key}/admin/provider-verification", badge: pendingCount > 0 ? \`\${pendingCount}\` : undefined, badgeColor: pendingCount > 0 ? AMBER : undefined },
    { title: "Live Monitor", subtitle: "Track providers", icon: "map-marker-path", path: "/company-stack/berries-services/${s.key}/admin/live-monitor" },
    { title: "Providers", subtitle: "Provider list", icon: "account-tie-outline", path: "/company-stack/berries-services/${s.key}/admin/providers" },
    { title: "Clients", subtitle: "Customers", icon: "account-group-outline", path: "/company-stack/berries-services/${s.key}/admin/customers" },
    { title: "Requests", subtitle: "Provider help", icon: "clipboard-text-outline", path: "/company-stack/berries-services/${s.key}/admin/requests" },
    { title: "Payouts", subtitle: "Provider payouts", icon: "cash-check", path: "/company-stack/berries-services/${s.key}/admin/payouts" },
    { title: "Wallet", subtitle: "Service wallet", icon: "wallet-outline", path: "/company-stack/berries-services/${s.key}/admin/wallet" },
    { title: "Disputes", subtitle: "Service issues", icon: "alert-circle-outline", path: "/company-stack/berries-services/${s.key}/admin/disputes" },
    { title: "Reports", subtitle: "Service analytics", icon: "chart-box-outline", path: "/company-stack/berries-services/${s.key}/admin/reports" },
    { title: "Settings", subtitle: "Service setup", icon: "cog-outline", path: "/company-stack/berries-services/${s.key}/admin/settings" },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.top}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color={DARK} />
        </Pressable>
        <View style={styles.topText}>
          <Text style={styles.title}>${s.title} Admin</Text>
          <Text style={styles.sub}>${s.desc}</Text>
        </View>
        <View style={styles.adminBadge}>
          <MaterialCommunityIcons name="shield-account-outline" size={18} color={BLUE} />
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Stats Row */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <MaterialCommunityIcons name="account-clock-outline" size={18} color={AMBER} />
            <Text style={styles.statValue}>{loadingCount ? "..." : pendingCount}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
          <View style={styles.statCard}>
            <MaterialCommunityIcons name="check-circle-outline" size={18} color={GREEN} />
            <Text style={styles.statValue}>${s.title}</Text>
            <Text style={styles.statLabel}>Service</Text>
          </View>
          <View style={styles.statCard}>
            <MaterialCommunityIcons name="office-building-outline" size={18} color={BLUE} />
            <Text style={styles.statValue}>Admin</Text>
            <Text style={styles.statLabel}>Role</Text>
          </View>
        </View>

        {/* Grid */}
        <View style={styles.section}>
          <View style={styles.grid}>
            {items.map((item) => (
              <Pressable key={item.title} style={styles.item} onPress={() => router.push(item.path as any)}>
                <View style={[styles.iconCircle, { borderColor: item.badgeColor || BLUE }]}>
                  <MaterialCommunityIcons name={item.icon} size={18} color={item.badgeColor || BLUE} />
                  {item.badge ? (
                    <View style={[styles.badge, { backgroundColor: item.badgeColor || AMBER }]}>
                      <Text style={styles.badgeText}>{item.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.itemText} numberOfLines={2}>{item.title}</Text>
                <Text style={styles.itemSub} numberOfLines={1}>{item.subtitle}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Info */}
        <View style={styles.infoSection}>
          <View style={styles.infoIcon}>
            <MaterialCommunityIcons name="view-dashboard-outline" size={18} color={BLUE} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>Admin Control</Text>
            <Text style={styles.infoText}>
              This administration reports to Berries Administration (owner). Approve providers, monitor jobs, check wallet activity, manage payouts, handle disputes and view service reports.
            </Text>
          </View>
        </View>

        {/* Tasks */}
        <View style={styles.quickSection}>
          <Text style={styles.quickTitle}>Daily Admin Tasks</Text>
          ${s.tasks.map((t, i) => {
            const icons = ["check-decagram-outline", "clipboard-text-outline", "map-marker-path", "cash-sync", "alert-circle-outline"];
            return `<View key={${i}} style={styles.taskRow}>
            <MaterialCommunityIcons name="${icons[i]}" size={15} color={BLUE} />
            <Text style={styles.taskText}>${t}</Text>
          </View>`;
          }).join("\n          ")}
        </View>

        <View style={{ height: 26 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f7fbff" },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingTop: 4, paddingBottom: 10, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" },
  topText: { flex: 1, marginLeft: 9 },
  title: { fontSize: 17, fontWeight: "900", color: DARK },
  sub: { marginTop: 1, fontSize: 10, color: MUTED, fontWeight: "600" },
  adminBadge: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" },
  scrollContent: { padding: 10 },
  statsRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  statCard: { flex: 1, backgroundColor: "#fff", borderRadius: 16, padding: 12, borderWidth: 1, borderColor: BORDER, alignItems: "center" },
  statValue: { fontSize: 15, fontWeight: "900", color: DARK, marginTop: 4 },
  statLabel: { fontSize: 9, color: MUTED, fontWeight: "800", marginTop: 2 },
  section: { backgroundColor: "#fff", borderRadius: 18, paddingTop: 12, paddingBottom: 8, paddingHorizontal: 4, borderWidth: 1, borderColor: BORDER },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  item: { width: "33.333%", minHeight: 88, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, paddingVertical: 8, position: "relative" },
  iconCircle: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff", borderWidth: 1.5 },
  badge: { position: "absolute", top: -4, right: -6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 9, fontWeight: "900", color: "#fff" },
  itemText: { marginTop: 6, fontSize: 9.5, lineHeight: 12, color: DARK, fontWeight: "800", textAlign: "center" },
  itemSub: { marginTop: 2, fontSize: 8, color: MUTED, fontWeight: "600", textAlign: "center" },
  infoSection: { marginTop: 10, backgroundColor: "#fff", paddingHorizontal: 12, paddingVertical: 12, borderRadius: 16, borderWidth: 1, borderColor: BORDER, flexDirection: "row", gap: 10 },
  infoIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" },
  infoTitle: { fontSize: 13, fontWeight: "900", color: DARK },
  infoText: { marginTop: 4, fontSize: 10, lineHeight: 15, color: MUTED, fontWeight: "600" },
  quickSection: { marginTop: 10, backgroundColor: "#fff", borderRadius: 16, padding: 12, borderWidth: 1, borderColor: BORDER },
  quickTitle: { fontSize: 13, fontWeight: "900", color: DARK, marginBottom: 8 },
  taskRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#eef4ff" },
  taskText: { flex: 1, fontSize: 10, lineHeight: 14, color: "#475569", fontWeight: "700" },
});
`);

  // ── B) PROVIDER VERIFICATION (APPROVAL GATE) ──
  writeFile(path.join(adminDir, 'provider-verification.tsx'), `// ${s.key}/admin/provider-verification.tsx - ${s.title} Provider Verification
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../../src/lib/supabase";

const BUCKET = "provider-verifications";
const BLUE = "${s.color}";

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
    const sm = \`/storage/v1/object/sign/\${BUCKET}/\`;
    const pm = \`/storage/v1/object/public/\${BUCKET}/\`;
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

export default function ${cls}ProviderVerificationScreen() {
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
      const { data: regs } = await supabase.from("berries_provider_registrations")
        .select("*").eq("service_type", "${s.key}").order("created_at", { ascending: false }).limit(300);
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
  }, []);

  useEffect(() => { load(); }, [load]);

  // Realtime subscription for updates
  useEffect(() => {
    const channel = supabase
      .channel("${cls}-admin-verifications")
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
      Alert.alert("Updated", \`Provider marked as \${nextStatus}.\`);
    } catch (e: any) { Alert.alert("Error", e?.message || "Could not update provider."); }
    finally { setSavingId(""); }
  }

  async function openDoc(title: string, p?: string | null) {
    const fp = cleanPath(p);
    if (!fp) { Alert.alert("Not uploaded", \`\${title} was not uploaded.\`); return; }
    const url = signedUrls[fp] || (await getSignedUrl(fp));
    if (!url) { Alert.alert("File missing", \`\${title} could not be opened.\`); return; }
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
          <Text style={ss.screenTitle}>${s.title} Verification</Text>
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
                  <Text style={ss.sub}>{reg.phone || "No phone"} {reg.email ? \`· \${reg.email}\` : ""}</Text>
                  <Text style={ss.sub}>{reg.service_area || "No service area"}</Text>
                  <View style={ss.metaRow}>
                    <Text style={ss.meta}>⚡ {reg.years_experience || "0"} yrs</Text>
                    {reg.hourly_rate ? <Text style={ss.meta}>💰 \${reg.hourly_rate}/hr</Text> : null}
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
`);

  // ── C) LIVE MONITOR ──
  writeFile(path.join(adminDir, 'live-monitor.tsx'), `// ${s.key}/admin/live-monitor.tsx - ${s.title} Live Monitor
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Dimensions, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../../src/lib/supabase";

const { width } = Dimensions.get("window");
const BLUE = "${s.color}";
const GREEN = "#10b981";
const RED = "#ef4444";
const DARK = "#111827";
const MUTED = "#64748b";
const CARD = "rgba(255,255,255,0.94)";

type LiveEntry = {
  id: string; provider_id?: string; provider_name?: string | null;
  latitude?: number | null; longitude?: number | null; heading?: number | null;
  status?: string | null; updated_at?: string | null; city?: string | null; service_type?: string | null;
};

function n(v: any) { const num = Number(v || 0); return Number.isFinite(num) ? num : 0; }
function validCoord(lat?: any, lng?: any) {
  return Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180;
}
function timeAgo(v?: string | null) {
  if (!v) return "No update";
  const diff = Math.max(0, Date.now() - new Date(v).getTime());
  const sec = Math.round(diff / 1000);
  if (sec < 60) return \`\${sec}s ago\`;
  const min = Math.round(sec / 60);
  if (min < 60) return \`\${min}m ago\`;
  return \`\${Math.round(min / 60)}h ago\`;
}

export default function ${cls}LiveMonitor() {
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<LiveEntry[]>([]);
  const [selectedEntry, setSelectedEntry] = useState<LiveEntry | null>(null);

  const load = useCallback(async () => {
    try {
      // Query global live monitor for this service
      const { data } = await supabase.from("berries_global_live_monitor")
        .select("*").eq("service_type", "${s.key}").order("updated_at", { ascending: false }).limit(100);

      const liveData = (data || []) as LiveEntry[];
      setEntries(liveData.filter(e => validCoord(e.latitude, e.longitude)));

      // Also check online registrations fallback
      if (!liveData.length) {
        const { data: regs } = await supabase.from("berries_provider_registrations")
          .select("id, full_name, phone, service_area, is_online, updated_at")
          .eq("service_type", "${s.key}").eq("is_online", true).limit(50);
        if (regs?.length) {
          // We have providers online but no live data yet
        }
      }
    } catch (e: any) { /* silent */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); const i = setInterval(load, 8000); return () => clearInterval(i); }, [load]);

  const activeCount = useMemo(() => entries.length, [entries]);

  if (loading) {
    return (
      <SafeAreaView style={st.safe}>
        <View style={st.center}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={st.loadingText}>Activating live monitor...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={st.root}>
      <MapView
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        style={StyleSheet.absoluteFill}
        initialRegion={{ latitude: 24.1477, longitude: 120.6736, latitudeDelta: 3, longitudeDelta: 3 }}
      >
        {entries.map(e => (
          <Marker
            key={e.id}
            coordinate={{ latitude: n(e.latitude), longitude: n(e.longitude) }}
            rotation={n(e.heading)}
            onPress={() => setSelectedEntry(e)}
          >
            <View style={[st.marker, { backgroundColor: BLUE }]}>
              <MaterialCommunityIcons name="${s.icon}" size={16} color="#fff" />
            </View>
          </Marker>
        ))}
      </MapView>

      <SafeAreaView pointerEvents="box-none" style={st.overlay}>
        {/* Top Bar */}
        <View style={st.topCard}>
          <Pressable style={st.backBtn} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={22} color={DARK} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={st.topTitle}>${s.title} Live Monitor</Text>
            <Text style={st.topSub}>{activeCount} active providers</Text>
          </View>
          <Pressable style={st.liveBadge} onPress={load}>
            <View style={st.liveDot} />
            <Text style={st.liveText}>LIVE</Text>
          </Pressable>
        </View>

        {/* Selected detail */}
        {selectedEntry && (
          <View style={st.detailCard}>
            <View style={st.detailRow}>
              <View style={[st.detailIcon, { backgroundColor: BLUE }]}>
                <MaterialCommunityIcons name="${s.icon}" size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.detailName}>{selectedEntry.provider_name || "Provider"}</Text>
                <Text style={st.detailStatus}>Status: {selectedEntry.status || "active"} · {timeAgo(selectedEntry.updated_at)}</Text>
              </View>
              <Pressable style={st.closeBtn} onPress={() => setSelectedEntry(null)}>
                <MaterialCommunityIcons name="close" size={16} color="#fff" />
              </Pressable>
            </View>
            <Text style={st.detailCity}>{selectedEntry.city || "Unknown location"}</Text>
          </View>
        )}

        {/* Bottom list */}
        <View style={st.bottomSheet}>
          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 200 }}>
            {entries.map(e => (
              <Pressable key={\`list-\${e.id}\`} style={st.row} onPress={() => setSelectedEntry(e)}>
                <View style={[st.rowIcon, { backgroundColor: BLUE }]}>
                  <MaterialCommunityIcons name="${s.icon}" size={14} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.rowName}>{e.provider_name || "Provider"}</Text>
                  <Text style={st.rowSub}>{e.city || "Unknown"} · {timeAgo(e.updated_at)}</Text>
                </View>
              </Pressable>
            ))}
            {entries.length === 0 && (
              <View style={st.emptyBox}>
                <MaterialCommunityIcons name="radar" size={24} color={MUTED} />
                <Text style={st.emptyText}>No active providers for ${s.title}.</Text>
              </View>
            )}
          </ScrollView>
        </View>
      </SafeAreaView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0f172a" },
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { color: "#fff", marginTop: 10, fontSize: 11, fontWeight: "800" },
  overlay: { ...StyleSheet.absoluteFillObject, pointerEvents: "box-none" },
  topCard: { marginHorizontal: 12, marginTop: 8, backgroundColor: CARD, borderRadius: 22, padding: 10, flexDirection: "row", alignItems: "center", gap: 9 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#f8fafc", alignItems: "center", justifyContent: "center" },
  topTitle: { color: DARK, fontSize: 16, fontWeight: "900" },
  topSub: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  liveBadge: { backgroundColor: "#dcfce7", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 5 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: GREEN },
  liveText: { color: GREEN, fontSize: 9, fontWeight: "900" },
  marker: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  detailCard: { position: "absolute", left: 12, right: 12, top: 75, backgroundColor: CARD, borderRadius: 20, padding: 14 },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  detailIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  detailName: { color: DARK, fontSize: 14, fontWeight: "900" },
  detailStatus: { color: MUTED, fontSize: 10, fontWeight: "700", marginTop: 2 },
  detailCity: { color: BLUE, fontSize: 10, fontWeight: "700", marginTop: 4, marginLeft: 46 },
  closeBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: RED, alignItems: "center", justifyContent: "center" },
  bottomSheet: { position: "absolute", left: 12, right: 12, bottom: 10, maxHeight: 240, backgroundColor: CARD, borderRadius: 24, padding: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#f1f5f9" },
  rowIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  rowName: { color: DARK, fontSize: 11, fontWeight: "900" },
  rowSub: { color: MUTED, fontSize: 9, fontWeight: "700", marginTop: 2 },
  emptyBox: { alignItems: "center", paddingVertical: 20 },
  emptyText: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 6 },
});
`);

  // ── D) STUB SCREENS ──
  const stubs = {
    providers: 'Providers List',
    customers: 'Customers',
    requests: 'Provider Requests',
    payouts: 'Payouts',
    wallet: 'Service Wallet',
    disputes: 'Disputes',
    reports: 'Reports',
    settings: 'Service Settings'
  };

  Object.entries(stubs).forEach(([name, title]) => {
    writeFile(path.join(adminDir, `${name}.tsx`), `// ${s.key}/admin/${name}.tsx - ${s.title} ${title}
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const BLUE = "${s.color}";

export default function ${cls}Admin${name.charAt(0).toUpperCase() + name.slice(1)}() {
  return (
    <SafeAreaView style={s.safe}>
      <View style={s.top}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color="#111827" />
        </Pressable>
        <Text style={s.title}>${title}</Text>
      </View>
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.emptyCard}>
          <MaterialCommunityIcons name="tools" size={48} color="#94a3b8" />
          <Text style={s.emptyTitle}>Coming Soon</Text>
          <Text style={s.emptySub}>This ${s.title} admin feature is under construction and will be available soon.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe", gap: 10 },
  backBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center" },
  title: { fontSize: 16, fontWeight: "900", color: "#111827" },
  body: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30 },
  emptyCard: { alignItems: "center", gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: "900", color: "#111827" },
  emptySub: { fontSize: 11, color: "#64748b", fontWeight: "600", textAlign: "center", paddingHorizontal: 30 },
});
`);
  });
});

console.log('\n✅ All 14 service admin offices generated successfully!');
console.log('Each admin office has: provider-verification, live-monitor, providers, customers, requests, payouts, wallet, disputes, reports, settings');