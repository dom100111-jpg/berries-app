// Shared details page for all Berries notifications.
// The inbox always opens this screen first; users read the message and then
// choose the relevant service-aware action.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";
import {
  normalizeServiceKey,
  providerDashboardPath,
  providerJobPath,
  providerVerificationPath,
  serviceAdminPath,
  serviceHomePath,
} from "./service-routes";

const Icon = MaterialCommunityIcons as any;
const BLUE = "#0f67ff";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const GREEN = "#10b981";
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

type NotificationAction = {
  label: string;
  icon: string;
  route: string;
  params?: Record<string, string>;
};

function clean(value?: string | null) {
  return String(value || "notification")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function dateText(value?: string | null) {
  if (!value) return "Just now";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Just now" : date.toLocaleString();
}

function notificationColor(type?: string | null, priority?: string | null) {
  const safeType = String(type || "").toLowerCase();
  if (safeType.includes("approved") || safeType.includes("resumed")) return GREEN;
  if (safeType.includes("rejected") || safeType.includes("blacklist")) return RED;
  if (safeType.includes("blocked") || String(priority || "").toLowerCase() === "urgent") return AMBER;
  return BLUE;
}

function notificationIcon(type?: string | null) {
  const safe = String(type || "").toLowerCase();
  if (safe.includes("approved")) return "check-decagram-outline";
  if (safe.includes("rejected")) return "close-circle-outline";
  if (safe.includes("blocked")) return "lock-alert-outline";
  if (safe.includes("blacklist")) return "account-cancel-outline";
  if (safe.includes("admin")) return "shield-account-outline";
  if (safe.includes("job")) return "briefcase-outline";
  return "bell-outline";
}

function resolveService(item: NotificationRow | null, fallback?: string | string[]) {
  const fallbackValue = Array.isArray(fallback) ? fallback[0] : fallback;
  return normalizeServiceKey(
    item?.metadata?.service_type || item?.target_service || fallbackValue || ""
  );
}

function resolveAction(item: NotificationRow, service: string): NotificationAction | null {
  const type = String(item.notification_type || "").toLowerCase();
  const metadata = item.metadata || {};
  const commonParams = {
    serviceType: service,
    countryCode: String(metadata.country_code || item.target_country_code || ""),
    city: String(metadata.city || item.target_city || ""),
    fromNotification: item.id,
  };

  if (type === "provider_application_pending") {
    const route = providerVerificationPath(service);
    if (!route) return null;
    return {
      label: "Review Provider Request",
      icon: "file-document-check-outline",
      route,
      params: {
        ...commonParams,
        registrationId: String(metadata.registration_id || ""),
      },
    };
  }

  if (type.startsWith("provider_job") && metadata.job_id) {
    const route = providerJobPath(service);
    if (!route) return null;
    return {
      label: service === "private-teacher" ? "Open Lesson" : "Open Job",
      icon: service === "private-teacher" ? "school-outline" : "briefcase-outline",
      route,
      params: {
        ...commonParams,
        jobId: String(metadata.job_id),
        lessonId: String(metadata.lesson_id || metadata.job_id),
      },
    };
  }

  if (type === "service_review_requested" && metadata.job_id) {
    return {
      label: "Review Completed Service",
      icon: "star-check-outline",
      route: "/company-stack/berries-services/service-complete",
      params: {
        ...commonParams,
        requestId: String(metadata.job_id),
        providerId: String(metadata.provider_id || ""),
        returnTo: serviceHomePath(service),
      },
    };
  }

  if (type.includes("admin_assignment")) {
    const route = serviceAdminPath(service);
    if (!route) return null;
    return {
      label: "Open Administration Dashboard",
      icon: "shield-account-outline",
      route,
      params: commonParams,
    };
  }

  if (
    type.includes("provider_approved") ||
    type.includes("provider_resumed") ||
    type === "provider_approval"
  ) {
    const route = providerDashboardPath(service);
    if (!route) return null;
    return {
      label: service === "private-teacher" ? "Open Teacher Dashboard" : "Open Provider Dashboard",
      icon: service === "private-teacher" ? "school-outline" : "view-dashboard-outline",
      route,
      params: commonParams,
    };
  }

  if (type.includes("provider_blocked") || type.includes("provider_debt")) {
    return {
      label: "View Payment and Access Status",
      icon: "credit-card-alert-outline",
      route: "/company-stack/berries-services/provider-debt-payment",
      params: {
        ...commonParams,
        providerId: String(metadata.provider_id || ""),
      },
    };
  }

  if (type.startsWith("provider_") && !type.includes("rejected") && !type.includes("blacklist")) {
    const route = providerDashboardPath(service);
    if (!route) return null;
    return {
      label: service === "private-teacher" ? "Open Teacher Dashboard" : "Open Provider Dashboard",
      icon: service === "private-teacher" ? "school-outline" : "view-dashboard-outline",
      route,
      params: commonParams,
    };
  }

  if (service) {
    return {
      label: `Open ${clean(service)}`,
      icon: "arrow-right-circle-outline",
      route: serviceHomePath(service),
      params: commonParams,
    };
  }

  return null;
}

export default function NotificationDetailsScreen() {
  const params = useLocalSearchParams<{
    notificationId?: string;
    serviceType?: string;
  }>();
  const notificationId = Array.isArray(params.notificationId)
    ? params.notificationId[0]
    : params.notificationId;

  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [item, setItem] = useState<NotificationRow | null>(null);

  const load = useCallback(async () => {
    if (!notificationId) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;
      if (!uid) throw new Error("Please sign in to open this notification.");

      const { data, error } = await supabase
        .from("berries_global_notifications")
        .select(
          "id,title,body,notification_type,target_service,target_country_code,target_city,metadata,priority,sent_at,created_at"
        )
        .eq("id", notificationId)
        .eq("target_user_id", uid)
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error("This notification is no longer available.");

      setItem(data as NotificationRow);

      // Reading the message is the point at which it becomes read.
      await supabase.rpc("berries_mark_notification_read", {
        p_notification_id: notificationId,
      });
    } catch (error: any) {
      Alert.alert("Notification", error?.message || "Could not open this notification.");
    } finally {
      setLoading(false);
    }
  }, [notificationId]);

  useEffect(() => {
    load();
  }, [load]);

  const service = useMemo(
    () => resolveService(item, params.serviceType),
    [item, params.serviceType]
  );
  const action = useMemo(
    () => (item ? resolveAction(item, service) : null),
    [item, service]
  );
  const color = notificationColor(item?.notification_type, item?.priority);

  const openAction = useCallback(() => {
    if (!action || opening) return;
    setOpening(true);
    try {
      router.push({
        pathname: action.route as any,
        params: action.params || {},
      });
    } finally {
      setTimeout(() => setOpening(false), 500);
    }
  }, [action, opening]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} size="large" />
        <Text style={styles.loadingText}>Opening notification...</Text>
      </SafeAreaView>
    );
  }

  if (!item) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable style={styles.backButton} onPress={() => router.back()}>
            <Icon name="chevron-left" size={23} color={DARK} />
          </Pressable>
          <Text style={styles.headerTitle}>Notification</Text>
          <View style={styles.backButton} />
        </View>
        <View style={styles.center}>
          <Icon name="bell-off-outline" size={48} color={MUTED} />
          <Text style={styles.emptyTitle}>Notification unavailable</Text>
          <Pressable style={styles.secondaryButton} onPress={() => router.back()}>
            <Text style={styles.secondaryButtonText}>Back to Notifications</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Icon name="chevron-left" size={23} color={DARK} />
        </Pressable>
        <Text style={styles.headerTitle}>Notification Details</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={[styles.largeIcon, { backgroundColor: `${color}18` }]}>
            <Icon name={notificationIcon(item.notification_type)} size={36} color={color} />
          </View>

          <Text style={styles.title}>{item.title || "Berries update"}</Text>
          <Text style={styles.meta}>
            {clean(item.notification_type)}
            {service ? ` • ${clean(service)}` : ""}
            {` • ${dateText(item.sent_at || item.created_at)}`}
          </Text>

          <View style={styles.divider} />
          <Text style={styles.body}>{item.body || "No additional message was provided."}</Text>

          {(item.target_city || item.metadata?.city || item.target_country_code || item.metadata?.country_code) ? (
            <View style={styles.scopeBox}>
              <Icon name="map-marker-outline" size={18} color={BLUE} />
              <Text style={styles.scopeText}>
                {[item.metadata?.city || item.target_city, item.metadata?.country_code || item.target_country_code]
                  .filter(Boolean)
                  .join(", ")}
              </Text>
            </View>
          ) : null}
        </View>

        {action ? (
          <Pressable
            style={[styles.primaryButton, opening && styles.disabled]}
            onPress={openAction}
            disabled={opening}
          >
            {opening ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Icon name={action.icon} size={20} color="#ffffff" />
            )}
            <Text style={styles.primaryButtonText}>{action.label}</Text>
          </Pressable>
        ) : null}

        <Pressable style={styles.secondaryButton} onPress={() => router.back()}>
          <Icon name="arrow-left" size={18} color={DARK} />
          <Text style={styles.secondaryButtonText}>Back to Notifications</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: {
    flex: 1,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  loadingText: { marginTop: 9, color: MUTED, fontSize: 12, fontWeight: "800" },
  header: {
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: DARK, fontSize: 16, fontWeight: "900" },
  content: { padding: 14, paddingBottom: 38 },
  card: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 20,
    padding: 18,
    alignItems: "center",
  },
  largeIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    marginTop: 14,
    color: DARK,
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  meta: {
    marginTop: 5,
    color: MUTED,
    fontSize: 10,
    fontWeight: "800",
    textAlign: "center",
  },
  divider: { width: "100%", height: 1, backgroundColor: BORDER, marginVertical: 17 },
  body: {
    width: "100%",
    color: DARK,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 22,
    textAlign: "left",
  },
  scopeBox: {
    width: "100%",
    marginTop: 18,
    borderRadius: 12,
    backgroundColor: "#eff6ff",
    padding: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  scopeText: { color: DARK, fontSize: 11, fontWeight: "800" },
  primaryButton: {
    minHeight: 50,
    marginTop: 14,
    borderRadius: 15,
    backgroundColor: BLUE,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    paddingHorizontal: 16,
  },
  primaryButtonText: { color: "#ffffff", fontSize: 14, fontWeight: "900" },
  secondaryButton: {
    minHeight: 48,
    marginTop: 10,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CARD,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  secondaryButtonText: { color: DARK, fontSize: 13, fontWeight: "900" },
  emptyTitle: { marginTop: 12, color: DARK, fontSize: 16, fontWeight: "900" },
  disabled: { opacity: 0.6 },
});
