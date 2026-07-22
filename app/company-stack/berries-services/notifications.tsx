// app/company-stack/berries-services/notifications.tsx
// User-facing Berries notification inbox.

import { MaterialCommunityIcons } from "@expo/vector-icons";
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
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";

const Icon = MaterialCommunityIcons as any;

const BLUE = "#0f67ff";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f7fbff";
const CARD = "#ffffff";
const BORDER = "#dbeafe";

type NotificationRow = {
  id: string;
  title?: string | null;
  body?: string | null;
  notification_type?: string | null;
  target_service?: string | null;
  target_country_code?: string | null;
  target_city?: string | null;
  metadata?: Record<string, any> | null;
  priority?: string | null;
  sent_at?: string | null;
  created_at?: string | null;
};

type ReadRow = {
  notification_id: string;
};

function clean(value?: string | null) {
  return String(value || "notification")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function dateText(value?: string | null) {
  if (!value) return "Just now";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Just now";
  return date.toLocaleString();
}

function priorityColor(value?: string | null) {
  const safe = String(value || "normal").toLowerCase();
  if (safe === "urgent") return RED;
  if (safe === "important") return AMBER;
  return BLUE;
}

function typeIcon(value?: string | null) {
  const safe = String(value || "").toLowerCase();
  if (safe.includes("rejected")) return "alert-circle-outline";
  if (safe.includes("admin")) return "shield-account-outline";
  if (safe.includes("provider")) return "briefcase-check-outline";
  return "bell-outline";
}

function notificationService(item: NotificationRow) {
  return String(item.metadata?.service_type || item.target_service || "")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-");
}


export default function BerriesNotificationsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());

  const unreadCount = useMemo(
    () => notifications.filter((item) => !readIds.has(item.id)).length,
    [notifications, readIds]
  );

  const loadData = useCallback(async () => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;
      if (!uid) {
        setNotifications([]);
        setReadIds(new Set());
        return;
      }

      const [notificationResult, readResult] = await Promise.all([
        supabase
          .from("berries_global_notifications")
          .select("id,title,body,notification_type,target_service,target_country_code,target_city,metadata,priority,sent_at,created_at")
          .eq("target_user_id", uid)
          .eq("status", "sent")
          .order("created_at", { ascending: false })
          .limit(100),

        supabase
          .from("berries_notification_reads")
          .select("notification_id")
          .eq("user_id", uid),
      ]);

      if (notificationResult.error) throw notificationResult.error;
      if (readResult.error) throw readResult.error;

      setNotifications((notificationResult.data || []) as NotificationRow[]);
      setReadIds(new Set(((readResult.data || []) as ReadRow[]).map((item) => item.notification_id)));
    } catch (error: any) {
      Alert.alert("Notifications", error?.message || "Could not load notifications.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel("berries-user-notifications")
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

  const openNotification = useCallback((item: NotificationRow) => {
    const service = notificationService(item);
    setReadIds((prev) => new Set([...Array.from(prev), item.id]));

    router.push({
      pathname: "/company-stack/berries-services/notification-details" as any,
      params: {
        notificationId: item.id,
        serviceType: service,
      },
    });
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} size="large" />
        <Text style={styles.loadingText}>Loading notifications...</Text>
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
          <Text style={styles.title}>Berries Notifications</Text>
          <Text style={styles.subtitle}>
            {unreadCount ? `${unreadCount} unread update${unreadCount === 1 ? "" : "s"}` : "All caught up"}
          </Text>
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
        {notifications.length ? (
          notifications.map((item) => {
            const read = readIds.has(item.id);
            const color = priorityColor(item.priority);
            return (
              <Pressable
                key={item.id}
                style={[styles.card, !read && styles.cardUnread]}
                onPress={() => openNotification(item)}
              >
                <View style={[styles.iconBox, { backgroundColor: `${color}18` }]}>
                  <Icon name={typeIcon(item.notification_type)} size={22} color={color} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardTitle}>{item.title || "Berries update"}</Text>
                    {!read ? <View style={styles.unreadDot} /> : null}
                  </View>
                  <Text style={styles.cardBody} numberOfLines={3}>{item.body || ""}</Text>
                  <Text style={styles.cardMeta}>
                    {clean(item.notification_type)} • {item.target_service ? clean(item.target_service) : "Berries"} • {dateText(item.sent_at || item.created_at)}
                  </Text>
                </View>
              </Pressable>
            );
          })
        ) : (
          <View style={styles.empty}>
            <Icon name="bell-check-outline" size={38} color={MUTED} />
            <Text style={styles.emptyTitle}>No notifications yet</Text>
            <Text style={styles.emptyText}>
              Admin approvals, provider approvals, and important Berries updates will appear here.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 8, color: MUTED, fontSize: 12, fontWeight: "800" },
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
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { marginTop: 1, color: MUTED, fontSize: 10, fontWeight: "800" },
  refreshBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  content: { padding: 12, paddingBottom: 36 },
  card: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
    flexDirection: "row",
    gap: 11,
  },
  cardUnread: { borderColor: "#93c5fd", backgroundColor: "#eff6ff" },
  iconBox: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { flex: 1, color: DARK, fontSize: 13, fontWeight: "900" },
  unreadDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: BLUE },
  cardBody: { marginTop: 4, color: MUTED, fontSize: 11, fontWeight: "700", lineHeight: 16 },
  cardMeta: { marginTop: 6, color: "#94a3b8", fontSize: 9, fontWeight: "900" },
  empty: {
    marginTop: 42,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
    padding: 22,
    alignItems: "center",
  },
  emptyTitle: { marginTop: 10, color: DARK, fontSize: 15, fontWeight: "900" },
  emptyText: { marginTop: 5, color: MUTED, fontSize: 11, fontWeight: "700", textAlign: "center", lineHeight: 16 },
});
