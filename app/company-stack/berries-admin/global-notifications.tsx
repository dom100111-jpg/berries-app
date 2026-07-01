// app/company-stack/berries-admin/global-notifications.tsx
// BERRIES ADMIN - GLOBAL NOTIFICATIONS CENTER
// Owner-only notification center.
// Sends and monitors owner broadcasts, admin announcements, debt notices,
// rank promotions, commission approvals, service alerts and system alerts.

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";
import { safeInsertAuditLog } from "../../../src/lib/auditLogger";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

type NotificationRow = {
  id: string;
  title?: string | null;
  body?: string | null;
  notification_type?: string | null;
  target_role?: string | null;
  target_service?: string | null;
  target_country_code?: string | null;
  target_user_id?: string | null;
  priority?: string | null;
  status?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  sent_at?: string | null;
  read_count?: number | null;
};

type CountryRow = {
  id: string;
  country_name?: string | null;
  country_code?: string | null;
};

const TYPE_OPTIONS = [
  { key: "owner_broadcast", label: "Owner Broadcast", icon: "bullhorn" },
  { key: "admin_announcement", label: "Admin Announcement", icon: "account-tie-voice" },
  { key: "debt_notice", label: "Debt Notice", icon: "cash-remove" },
  { key: "rank_promotion", label: "Rank Promotion", icon: "star-circle" },
  { key: "commission_update", label: "Commission Update", icon: "medal-outline" },
  { key: "service_alert", label: "Service Alert", icon: "alert-decagram" },
  { key: "system_alert", label: "System Alert", icon: "server-security" },
];

const ROLE_OPTIONS = [
  "all",
  "owner",
  "global_admin",
  "country_admin",
  "service_admin",
  "driver",
  "customer",
  "provider",
];

const SERVICE_OPTIONS = [
  "all",
  "ride",
  "delivery",
  "towing",
  "ambulance",
  "logistics",
  "truck",
  "bus",
  "motorcycle",
  "electrician",
  "plumbing",
  "cleaning",
  "mechanic",
  "gardening",
  "education",
  "babysitting",
];

const PRIORITY_OPTIONS = ["normal", "important", "urgent"];

function clean(value?: string | null) {
  return String(value || "unknown")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function status(value?: string | null) {
  return String(value || "draft").toLowerCase();
}

function dateText(value?: string | null) {
  if (!value) return "No date";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "No date";
  return d.toLocaleString();
}

function priorityColor(value?: string | null) {
  const safe = String(value || "normal").toLowerCase();
  if (safe === "urgent") return RED;
  if (safe === "important") return AMBER;
  return BLUE;
}

function typeIcon(value?: string | null) {
  return TYPE_OPTIONS.find((item) => item.key === value)?.icon || "bell-outline";
}

export default function GlobalNotificationsCenter() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [activeTab, setActiveTab] = useState<"sent" | "drafts" | "create">("sent");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [notificationType, setNotificationType] = useState("owner_broadcast");
  const [targetRole, setTargetRole] = useState("all");
  const [targetService, setTargetService] = useState("all");
  const [targetCountryCode, setTargetCountryCode] = useState("all");
  const [priority, setPriority] = useState("normal");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [notificationResult, countryResult] = await Promise.all([
        supabase
          .from("berries_global_notifications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500),

        supabase
          .from("berries_countries")
          .select("id,country_name,country_code")
          .order("country_name", { ascending: true }),
      ]);

      if (notificationResult.error) throw notificationResult.error;
      if (countryResult.error) throw countryResult.error;

      setNotifications((notificationResult.data || []) as NotificationRow[]);
      setCountries((countryResult.data || []) as CountryRow[]);
    } catch (error: any) {
      Alert.alert("Global Notifications", error?.message || "Could not load notifications.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel("berries-global-notifications-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_global_notifications" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const stats = useMemo(() => {
    return {
      sent: notifications.filter((item) => status(item.status) === "sent").length,
      drafts: notifications.filter((item) => status(item.status) === "draft").length,
      urgent: notifications.filter((item) => String(item.priority || "").toLowerCase() === "urgent").length,
      totalReads: notifications.reduce((sum, item) => sum + Number(item.read_count || 0), 0),
    };
  }, [notifications]);

  const filtered = useMemo(() => {
    if (activeTab === "sent") return notifications.filter((item) => status(item.status) === "sent");
    if (activeTab === "drafts") return notifications.filter((item) => status(item.status) !== "sent");
    return [];
  }, [activeTab, notifications]);

  const writeAudit = useCallback(async (actionType: string, targetId: string, notes: string) => {
    try {
      const { data: authData } = await supabase.auth.getUser();

      await safeInsertAuditLog({
        action_type: actionType,
        actor_id: authData.user?.id || null,
        actor_role: "owner",
        target_id: targetId,
        target_type: "global_notification",
        notes,
      });
    } catch {}
  }, []);

  const createNotification = useCallback(
    async (sendNow: boolean) => {
      try {
        const cleanTitle = title.trim();
        const cleanBody = body.trim();

        if (!cleanTitle || !cleanBody) {
          Alert.alert("Missing message", "Add both title and message body.");
          return;
        }

        setSaving(true);

        const { data: authData } = await supabase.auth.getUser();
        const now = new Date().toISOString();

        const { data, error } = await supabase
          .from("berries_global_notifications")
          .insert({
            title: cleanTitle,
            body: cleanBody,
            notification_type: notificationType,
            target_role: targetRole,
            target_service: targetService,
            target_country_code: targetCountryCode === "all" ? null : targetCountryCode,
            priority,
            status: sendNow ? "sent" : "draft",
            sent_at: sendNow ? now : null,
            created_by: authData.user?.id || null,
            read_count: 0,
          })
          .select()
          .maybeSingle();

        if (error) throw error;

        await writeAudit(
          sendNow ? "global_notification_sent" : "global_notification_drafted",
          data?.id || "",
          `${sendNow ? "Sent" : "Drafted"} ${clean(notificationType)} to ${clean(targetRole)}`
        );

        setTitle("");
        setBody("");
        setNotificationType("owner_broadcast");
        setTargetRole("all");
        setTargetService("all");
        setTargetCountryCode("all");
        setPriority("normal");
        setActiveTab(sendNow ? "sent" : "drafts");

        Alert.alert("Saved", sendNow ? "Notification was sent." : "Notification was saved as draft.");
        loadData();
      } catch (error: any) {
        Alert.alert("Save notification", error?.message || "Could not save notification.");
      } finally {
        setSaving(false);
      }
    },
    [
      body,
      loadData,
      notificationType,
      priority,
      targetCountryCode,
      targetRole,
      targetService,
      title,
      writeAudit,
    ]
  );

  const sendDraft = useCallback(
    async (item: NotificationRow) => {
      try {
        const { error } = await supabase
          .from("berries_global_notifications")
          .update({
            status: "sent",
            sent_at: new Date().toISOString(),
          })
          .eq("id", item.id);

        if (error) throw error;

        await writeAudit("global_notification_sent", item.id, `Sent draft: ${item.title}`);
        loadData();
      } catch (error: any) {
        Alert.alert("Send draft", error?.message || "Could not send draft.");
      }
    },
    [loadData, writeAudit]
  );

  const deleteNotification = useCallback(
    async (item: NotificationRow) => {
      Alert.alert("Delete notification", "Remove this notification?", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const { error } = await supabase
                .from("berries_global_notifications")
                .delete()
                .eq("id", item.id);

              if (error) throw error;

              await writeAudit("global_notification_deleted", item.id, `Deleted notification: ${item.title}`);
              loadData();
            } catch (error: any) {
              Alert.alert("Delete notification", error?.message || "Could not delete notification.");
            }
          },
        },
      ]);
    },
    [loadData, writeAudit]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading notification center...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Global Notifications</Text>
          <Text style={styles.subtitle}>Owner broadcasts and platform alerts</Text>
        </View>

        <Pressable
          style={styles.refreshBtn}
          onPress={() => {
            setRefreshing(true);
            loadData();
          }}
        >
          <Icon name="refresh" size={18} color="#ffffff" />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Icon name="bullhorn" size={27} color="#ffffff" />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Berries Notification Center</Text>
            <Text style={styles.heroText}>
              Send owner broadcasts, admin announcements, debt notices, rank promotions, commission updates and system alerts.
            </Text>
          </View>
        </View>

        <View style={styles.grid}>
          <StatCard icon="send" label="Sent" value={`${stats.sent}`} color={GREEN} />
          <StatCard icon="file-document-edit" label="Drafts" value={`${stats.drafts}`} color={BLUE} />
          <StatCard icon="alert-circle" label="Urgent" value={`${stats.urgent}`} color={RED} />
          <StatCard icon="eye-check" label="Reads" value={`${stats.totalReads}`} color={AMBER} />
        </View>

        <View style={styles.tabs}>
          <Tab title="Sent" active={activeTab === "sent"} onPress={() => setActiveTab("sent")} />
          <Tab title="Drafts" active={activeTab === "drafts"} onPress={() => setActiveTab("drafts")} />
          <Tab title="Create" active={activeTab === "create"} onPress={() => setActiveTab("create")} />
        </View>

        {activeTab === "create" ? (
          <View style={styles.section}>
            <SectionTitle icon="plus-circle-outline" title="Create Global Notification" />

            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Notification title"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />

            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder="Message body"
              placeholderTextColor="#94a3b8"
              style={[styles.input, styles.textArea]}
              multiline
            />

            <Text style={styles.smallLabel}>Notification Type</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
              {TYPE_OPTIONS.map((item) => (
                <Pressable
                  key={item.key}
                  style={[styles.optionChip, notificationType === item.key && styles.optionChipActive]}
                  onPress={() => setNotificationType(item.key)}
                >
                  <Icon
                    name={item.icon}
                    size={13}
                    color={notificationType === item.key ? "#ffffff" : DARK}
                  />
                  <Text style={[styles.optionText, notificationType === item.key && styles.optionTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.smallLabel}>Target Role</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
              {ROLE_OPTIONS.map((item) => (
                <Pressable
                  key={item}
                  style={[styles.optionChip, targetRole === item && styles.optionChipActive]}
                  onPress={() => setTargetRole(item)}
                >
                  <Text style={[styles.optionText, targetRole === item && styles.optionTextActive]}>
                    {clean(item)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.smallLabel}>Target Service</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
              {SERVICE_OPTIONS.map((item) => (
                <Pressable
                  key={item}
                  style={[styles.optionChip, targetService === item && styles.optionChipActive]}
                  onPress={() => setTargetService(item)}
                >
                  <Text style={[styles.optionText, targetService === item && styles.optionTextActive]}>
                    {clean(item)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.smallLabel}>Target Country</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
              <Pressable
                style={[styles.optionChip, targetCountryCode === "all" && styles.optionChipActive]}
                onPress={() => setTargetCountryCode("all")}
              >
                <Text style={[styles.optionText, targetCountryCode === "all" && styles.optionTextActive]}>
                  All Countries
                </Text>
              </Pressable>

              {countries.map((country) => {
                const code = String(country.country_code || "").toUpperCase();
                return (
                  <Pressable
                    key={country.id}
                    style={[styles.optionChip, targetCountryCode === code && styles.optionChipActive]}
                    onPress={() => setTargetCountryCode(code)}
                  >
                    <Text style={[styles.optionText, targetCountryCode === code && styles.optionTextActive]}>
                      {country.country_name || code}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={styles.smallLabel}>Priority</Text>
            <View style={styles.priorityRow}>
              {PRIORITY_OPTIONS.map((item) => (
                <Pressable
                  key={item}
                  style={[
                    styles.priorityChip,
                    priority === item && { backgroundColor: priorityColor(item), borderColor: priorityColor(item) },
                  ]}
                  onPress={() => setPriority(item)}
                >
                  <Text style={[styles.priorityText, priority === item && { color: "#ffffff" }]}>
                    {clean(item)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.actions}>
              <Pressable
                style={[styles.actionBtn, saving && { opacity: 0.5 }]}
                onPress={() => createNotification(false)}
                disabled={saving}
              >
                <Icon name="file-document-edit" size={15} color="#ffffff" />
                <Text style={styles.actionText}>Save Draft</Text>
              </Pressable>

              <Pressable
                style={[styles.actionBtn, { backgroundColor: GREEN }, saving && { opacity: 0.5 }]}
                onPress={() => createNotification(true)}
                disabled={saving}
              >
                <Icon name="send" size={15} color="#ffffff" />
                <Text style={styles.actionText}>Send Now</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.section}>
            <SectionTitle
              icon={activeTab === "sent" ? "send-check" : "file-document-edit"}
              title={activeTab === "sent" ? "Sent Notifications" : "Draft Notifications"}
            />

            {filtered.length === 0 ? (
              <Empty text={`No ${activeTab} notifications.`} />
            ) : (
              filtered.map((item) => (
                <View key={item.id} style={styles.notificationCard}>
                  <View style={styles.notificationTop}>
                    <View style={[styles.notificationIcon, { backgroundColor: priorityColor(item.priority) }]}>
                      <Icon name={typeIcon(item.notification_type)} size={18} color="#ffffff" />
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.notificationTitle}>{item.title || "Untitled"}</Text>
                      <Text style={styles.notificationSub}>
                        {clean(item.notification_type)} • {clean(item.target_role)} • {clean(item.priority)}
                      </Text>
                    </View>

                    <View style={styles.statusPill}>
                      <Text style={styles.statusText}>{clean(item.status)}</Text>
                    </View>
                  </View>

                  <Text style={styles.bodyText}>{item.body || "No message body"}</Text>

                  <View style={styles.metaGrid}>
                    <Info label="Service" value={clean(item.target_service || "all")} />
                    <Info label="Country" value={item.target_country_code || "All"} />
                    <Info label="Reads" value={`${item.read_count || 0}`} />
                    <Info label="Date" value={dateText(item.sent_at || item.created_at)} />
                  </View>

                  <View style={styles.actions}>
                    {status(item.status) !== "sent" ? (
                      <Pressable
                        style={[styles.actionBtn, { backgroundColor: GREEN }]}
                        onPress={() => sendDraft(item)}
                      >
                        <Icon name="send" size={15} color="#ffffff" />
                        <Text style={styles.actionText}>Send</Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      style={[styles.actionBtn, { backgroundColor: RED }]}
                      onPress={() => deleteNotification(item)}
                    >
                      <Icon name="trash-can-outline" size={15} color="#ffffff" />
                      <Text style={styles.actionText}>Delete</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: string;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: color }]}>
        <Icon name={icon} size={17} color="#ffffff" />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Tab({
  title,
  active,
  onPress,
}: {
  title: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.tab, active && styles.tabActive]} onPress={onPress}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{title}</Text>
    </Pressable>
  );
}

function SectionTitle({ icon, title }: { icon: string; title: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Icon name={icon} size={18} color={BLUE} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoBox}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View style={styles.emptyBox}>
      <Icon name="inbox-outline" size={25} color={MUTED} />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: {
    flex: 1,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: { color: MUTED, marginTop: 8, fontSize: 11, fontWeight: "800" },
  header: {
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  content: { padding: 12, paddingBottom: 36 },
  hero: {
    backgroundColor: DARK,
    borderRadius: 24,
    padding: 15,
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
  },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: { color: "#ffffff", fontSize: 17, fontWeight: "900" },
  heroText: {
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 15,
    marginTop: 4,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 11 },
  statCard: {
    width: "48.8%",
    backgroundColor: CARD,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 11,
  },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  statValue: { color: DARK, fontSize: 17, fontWeight: "900" },
  statLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginTop: 2 },
  tabs: {
    backgroundColor: "#e2e8f0",
    borderRadius: 999,
    padding: 3,
    flexDirection: "row",
    marginTop: 12,
  },
  tab: { flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: DARK },
  tabText: { color: MUTED, fontSize: 10, fontWeight: "900" },
  tabTextActive: { color: "#ffffff" },
  section: {
    backgroundColor: CARD,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginTop: 12,
  },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  sectionTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  input: {
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 10,
    color: DARK,
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 8,
  },
  textArea: {
    minHeight: 96,
    textAlignVertical: "top",
  },
  smallLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginBottom: 6, marginTop: 4 },
  optionRow: { gap: 7, paddingBottom: 8 },
  optionChip: {
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  optionChipActive: { backgroundColor: BLUE, borderColor: BLUE },
  optionText: { color: DARK, fontSize: 9, fontWeight: "900" },
  optionTextActive: { color: "#ffffff" },
  priorityRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  priorityChip: {
    flex: 1,
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    paddingVertical: 9,
    alignItems: "center",
  },
  priorityText: { color: DARK, fontSize: 9, fontWeight: "900" },
  actions: { flexDirection: "row", gap: 8, marginTop: 10 },
  actionBtn: {
    flex: 1,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  actionText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  notificationCard: {
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 11,
    paddingBottom: 10,
  },
  notificationTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  notificationIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  notificationTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  notificationSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  statusPill: {
    backgroundColor: "#eef2ff",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  statusText: { color: BLUE, fontSize: 8, fontWeight: "900" },
  bodyText: {
    color: DARK,
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 15,
    marginTop: 9,
  },
  metaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  infoBox: {
    width: "48%",
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 9,
  },
  infoLabel: { color: MUTED, fontSize: 8, fontWeight: "900" },
  infoValue: { color: DARK, fontSize: 10, fontWeight: "900", marginTop: 2 },
  emptyBox: { alignItems: "center", paddingVertical: 28 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8, textAlign: "center" },
});
