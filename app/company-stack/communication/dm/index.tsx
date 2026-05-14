import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type ProfileRow = {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
};

type ConversationType =
  | "company_announcement"
  | "company_group"
  | "unit_group"
  | "team_group"
  | "direct_message"
  | "reporting_thread"
  | "workflow_thread";

type ConversationMembershipRow = {
  membership_id: string;
  conversation_id: string;
  company_id: string;
  user_id: string;
  company_member_id?: string | null;
  unit_member_id?: string | null;
  member_role?: string | null;
  can_post?: boolean | null;
  can_manage?: boolean | null;
  is_muted?: boolean | null;
  is_active?: boolean | null;
  conversation_type: ConversationType;
  title?: string | null;
  description?: string | null;
  unit_id?: string | null;
  reporting_line_id?: string | null;
  manager_user_id?: string | null;
  employee_user_id?: string | null;
  related_task_id?: string | null;
  related_request_id?: string | null;
  related_order_id?: string | null;
  is_locked?: boolean | null;
  is_archived?: boolean | null;
  allow_member_post?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ConversationInfoRow = {
  id: string;
  company_id: string;
  conversation_type: ConversationType;
  title?: string | null;
  description?: string | null;
  manager_user_id?: string | null;
  employee_user_id?: string | null;
  unit_id?: string | null;
  reporting_line_id?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type UnitRow = {
  id: string;
  unit_name?: string | null;
  unit_code?: string | null;
  unit_type?: string | null;
  structure_type?: string | null;
};

type ReportingRow = {
  id: string;
  employee_user_id: string;
  manager_user_id: string;
  relationship_type?: "direct" | "dotted" | "project" | "acting" | "escalation" | null;
};

type LastMessageRow = {
  conversation_id: string;
  body?: string | null;
  created_at?: string | null;
  sender_user_id?: string | null;
  message_kind?: string | null;
};

function formatDate(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getInitials(name?: string | null) {
  const safe = String(name || "").trim();
  if (!safe) return "DM";

  const parts = safe.split(" ").filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

function normalizeAvatarUrl(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return null;

  if (safe.startsWith("http://") || safe.startsWith("https://")) {
    return safe;
  }

  const cleanPath = safe.replace(/^\/+/, "");
  const { data } = supabase.storage.from("avatars").getPublicUrl(cleanPath);
  return data?.publicUrl || null;
}

function getMessagePreview(row?: LastMessageRow | null, currentUserId?: string) {
  if (!row) return "No messages yet";

  const body = String(row.body || "").trim();
  if (body) return body;

  const kind = String(row.message_kind || "").trim().toLowerCase();

  if (kind === "image" || kind === "photo") return "Photo";
  if (kind === "video") return "Video";
  if (kind === "audio") return "Audio";
  if (kind === "document" || kind === "file") return "Document";

  if (row.sender_user_id && currentUserId && row.sender_user_id === currentUserId) {
    return "You sent a message";
  }

  return "New message";
}

function HeaderPill({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.headerPill,
        active ? styles.headerPillActive : styles.headerPillInactive,
      ]}
    >
      <Text
        style={[
          styles.headerPillText,
          active ? styles.headerPillTextActive : styles.headerPillTextInactive,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ConversationAvatar({
  name,
  avatarUrl,
}: {
  name?: string;
  avatarUrl?: string | null;
}) {
  const normalized = normalizeAvatarUrl(avatarUrl);

  if (normalized) {
    return <Image source={{ uri: normalized }} style={styles.avatarImage} />;
  }

  return (
    <View style={styles.avatarFallback}>
      <Text style={styles.avatarFallbackText}>{getInitials(name)}</Text>
    </View>
  );
}

function DmRow({
  otherPersonName,
  otherPersonAvatar,
  previewText,
  previewTime,
  onPress,
}: {
  otherPersonName: string;
  otherPersonAvatar?: string | null;
  previewText: string;
  previewTime?: string | null;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.rowCard}>
      <ConversationAvatar name={otherPersonName} avatarUrl={otherPersonAvatar} />

      <View style={styles.rowBody}>
        <Text numberOfLines={1} style={styles.rowTitle}>
          {otherPersonName}
        </Text>

        <Text numberOfLines={1} style={styles.rowSubtitle}>
          {previewText}
        </Text>
      </View>

      <View style={styles.rowRight}>
        <Text style={styles.rowTime}>{formatDate(previewTime)}</Text>
        <Text style={styles.rowArrow}>›</Text>
      </View>
    </Pressable>
  );
}

export default function CommunicationIndexScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [currentUserId, setCurrentUserId] = useState("");
  const [activeCompanyId, setActiveCompanyId] = useState("");

  const [conversations, setConversations] = useState<ConversationMembershipRow[]>([]);
  const [conversationInfoById, setConversationInfoById] = useState<
    Record<string, ConversationInfoRow>
  >({});
  const [unitsById, setUnitsById] = useState<Record<string, UnitRow>>({});
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [reportingById, setReportingById] = useState<Record<string, ReportingRow>>({});
  const [lastMessagesByConversation, setLastMessagesByConversation] = useState<
    Record<string, LastMessageRow>
  >({});

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let effectiveCompanyId = savedCompanyId || "";

      if (!effectiveCompanyId) {
        const { data: memberRow, error: memberError } = await supabase
          .from("company_members")
          .select("company_id")
          .eq("user_id", user.id)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

        if (memberError) throw memberError;
        effectiveCompanyId = String((memberRow as any)?.company_id || "");
      }

      if (!effectiveCompanyId) {
        setConversations([]);
        setConversationInfoById({});
        setUnitsById({});
        setProfilesById({});
        setReportingById({});
        setLastMessagesByConversation({});
        setErrorText("No active company found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setActiveCompanyId(effectiveCompanyId);
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, effectiveCompanyId);

      const { data: conversationRows, error: conversationError } = await supabase
        .from("work_conversation_current_memberships")
        .select("*")
        .eq("user_id", user.id)
        .eq("company_id", effectiveCompanyId)
        .order("updated_at", { ascending: false });

      if (conversationError) throw conversationError;

      const safeConversations = (conversationRows as ConversationMembershipRow[]) || [];
      setConversations(safeConversations);

      const conversationIds = Array.from(
        new Set(safeConversations.map((item) => item.conversation_id).filter(Boolean))
      ) as string[];

      const convoMap: Record<string, ConversationInfoRow> = {};

      if (conversationIds.length > 0) {
        const { data: convoRows, error: convoError } = await supabase
          .from("work_conversations")
          .select(
            "id, company_id, conversation_type, title, description, manager_user_id, employee_user_id, unit_id, reporting_line_id, updated_at, created_at"
          )
          .in("id", conversationIds);

        if (convoError) throw convoError;

        for (const row of (convoRows as ConversationInfoRow[]) || []) {
          convoMap[row.id] = row;
        }
      }

      setConversationInfoById(convoMap);

      const unitIds = Array.from(
        new Set(
          safeConversations
            .map((item) => item.unit_id || convoMap[item.conversation_id]?.unit_id)
            .filter(Boolean)
        )
      ) as string[];

      const reportingIds = Array.from(
        new Set(
          safeConversations
            .map(
              (item) =>
                item.reporting_line_id || convoMap[item.conversation_id]?.reporting_line_id
            )
            .filter(Boolean)
        )
      ) as string[];

      if (unitIds.length > 0) {
        const { data: unitRows, error: unitError } = await supabase
          .from("company_units")
          .select("id, unit_name, unit_code, unit_type, structure_type")
          .in("id", unitIds);

        if (unitError) throw unitError;

        const unitMap: Record<string, UnitRow> = {};
        for (const row of (unitRows as UnitRow[]) || []) {
          unitMap[row.id] = row;
        }
        setUnitsById(unitMap);
      } else {
        setUnitsById({});
      }

      let profileIdsToLoad = [user.id];

      const profileIdsFromConversations = Object.values(convoMap)
        .flatMap((item) => [item.manager_user_id, item.employee_user_id])
        .filter(Boolean) as string[];

      const profileIdsFromMemberships = safeConversations
        .flatMap((item) => [item.manager_user_id, item.employee_user_id])
        .filter(Boolean) as string[];

      profileIdsToLoad = Array.from(
        new Set([...profileIdsToLoad, ...profileIdsFromConversations, ...profileIdsFromMemberships])
      );

      if (reportingIds.length > 0) {
        const { data: reportingRows, error: reportingError } = await supabase
          .from("work_reporting_lines")
          .select("id, employee_user_id, manager_user_id, relationship_type")
          .in("id", reportingIds)
          .eq("is_active", true);

        if (reportingError) throw reportingError;

        const reportingMap: Record<string, ReportingRow> = {};
        for (const row of (reportingRows as ReportingRow[]) || []) {
          reportingMap[row.id] = row;
        }
        setReportingById(reportingMap);

        const extraProfileIds = Array.from(
          new Set(
            ((reportingRows as ReportingRow[]) || []).flatMap((item) => [
              item.employee_user_id,
              item.manager_user_id,
            ])
          )
        ) as string[];

        profileIdsToLoad = Array.from(new Set([...profileIdsToLoad, ...extraProfileIds]));
      } else {
        setReportingById({});
      }

      if (profileIdsToLoad.length > 0) {
        const { data: profileRows, error: peopleError } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", profileIdsToLoad);

        if (peopleError) throw peopleError;

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) || []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      if (conversationIds.length > 0) {
        const { data: messageRows, error: messageError } = await supabase
          .from("work_messages")
          .select("conversation_id, body, created_at, sender_user_id, message_kind")
          .in("conversation_id", conversationIds)
          .order("created_at", { ascending: false });

        if (messageError) throw messageError;

        const latestMap: Record<string, LastMessageRow> = {};
        for (const row of (messageRows as LastMessageRow[]) || []) {
          if (!latestMap[row.conversation_id]) {
            latestMap[row.conversation_id] = row;
          }
        }

        setLastMessagesByConversation(latestMap);
      } else {
        setLastMessagesByConversation({});
      }
    } catch (error: any) {
      console.error("communication index load error:", error);
      setErrorText(error?.message || "Failed to load communication.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const dmConversations = useMemo(() => {
    return conversations
      .filter((item) => item.conversation_type === "direct_message")
      .sort((a, b) => {
        const aMsg = lastMessagesByConversation[a.conversation_id];
        const bMsg = lastMessagesByConversation[b.conversation_id];

        const aTime = aMsg?.created_at
          ? new Date(aMsg.created_at).getTime()
          : a.updated_at
          ? new Date(a.updated_at).getTime()
          : 0;

        const bTime = bMsg?.created_at
          ? new Date(bMsg.created_at).getTime()
          : b.updated_at
          ? new Date(b.updated_at).getTime()
          : 0;

        return bTime - aTime;
      });
  }, [conversations, lastMessagesByConversation]);

  const getOtherPersonId = useCallback(
    (item: ConversationMembershipRow) => {
      const convo = conversationInfoById[item.conversation_id];

      const candidateIds = [
        convo?.manager_user_id,
        convo?.employee_user_id,
        item.manager_user_id,
        item.employee_user_id,
      ].filter(Boolean) as string[];

      const uniqueIds = Array.from(new Set(candidateIds));
      return uniqueIds.find((id) => id !== currentUserId) || "";
    },
    [conversationInfoById, currentUserId]
  );

  const getOtherPersonName = useCallback(
    (item: ConversationMembershipRow) => {
      const otherId = getOtherPersonId(item);
      if (!otherId) return "Direct chat";
      return profilesById[otherId]?.full_name || "Direct chat";
    },
    [getOtherPersonId, profilesById]
  );

  const getOtherPersonAvatar = useCallback(
    (item: ConversationMembershipRow) => {
      const otherId = getOtherPersonId(item);
      if (!otherId) return null;
      return profilesById[otherId]?.avatar_url || null;
    },
    [getOtherPersonId, profilesById]
  );

  const openConversation = useCallback((item: ConversationMembershipRow) => {
    router.push({
      pathname: "/company-stack/communication/dm/[conversationId]",
      params: { conversationId: item.conversation_id },
    });
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#3556a8" />
          <Text style={styles.loadingText}>Loading chats...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.stickyHeader}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.replace("/company/company")}
            style={styles.iconCircle}
          >
            <Text style={styles.iconCircleText}>‹</Text>
          </Pressable>

          <Text numberOfLines={1} style={styles.topTitle}>
            Chats
          </Text>

          <View style={styles.topRightWrap}>
            <HeaderPill
              label="Hub"
              onPress={() => router.replace("/company-stack/communication")}
            />
            <HeaderPill label="DM" active />
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.listSection}>
          {dmConversations.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>No direct messages yet.</Text>
            </View>
          ) : (
            dmConversations.map((item) => {
              const otherPersonName = getOtherPersonName(item);
              const otherPersonAvatar = getOtherPersonAvatar(item);
              const lastMessage = lastMessagesByConversation[item.conversation_id];

              return (
                <DmRow
                  key={item.conversation_id}
                  otherPersonName={otherPersonName}
                  otherPersonAvatar={otherPersonAvatar}
                  previewText={getMessagePreview(lastMessage, currentUserId)}
                  previewTime={lastMessage?.created_at || item.updated_at || item.created_at}
                  onPress={() => openConversation(item)}
                />
              );
            })
          )}
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <View style={styles.bottomSpace} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },

  stickyHeader: {
    backgroundColor: "#f6f9ff",
    paddingTop: 0,
    paddingHorizontal: 14,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#dbe7ff",
  },

  topBar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 46,
  },

  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d1dffc",
    alignItems: "center",
    justifyContent: "center",
  },

  iconCircleText: {
    color: "#3556a8",
    fontSize: 22,
    fontWeight: "800",
    lineHeight: 22,
    marginTop: -2,
  },

  topTitle: {
    flex: 1,
    textAlign: "center",
    color: "#0f172a",
    fontSize: 22,
    fontWeight: "900",
    marginHorizontal: 10,
  },

  topRightWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  headerPill: {
    minWidth: 50,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },

  headerPillActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },

  headerPillInactive: {
    backgroundColor: "#ffffff",
    borderColor: "#c9dcff",
  },

  headerPillText: {
    fontSize: 11,
    fontWeight: "900",
  },

  headerPillTextActive: {
    color: "#ffffff",
  },

  headerPillTextInactive: {
    color: "#3556a8",
  },

  container: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
  },

  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },

  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },

  listSection: {
    backgroundColor: "#eaf2ff",
    borderRadius: 22,
    padding: 10,
    borderWidth: 1,
    borderColor: "#d4e4ff",
  },

  rowCard: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 9,
  },

  avatarImage: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#e5e7eb",
    marginRight: 12,
  },

  avatarFallback: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#dbeafe",
    borderWidth: 1,
    borderColor: "#bfd7ff",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },

  avatarFallbackText: {
    color: "#3556a8",
    fontSize: 15,
    fontWeight: "900",
  },

  rowBody: {
    flex: 1,
    justifyContent: "center",
    minWidth: 0,
  },

  rowTitle: {
    color: "#0f172a",
    fontSize: 17,
    fontWeight: "900",
    marginBottom: 4,
  },

  rowSubtitle: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
  },

  rowRight: {
    alignItems: "flex-end",
    justifyContent: "center",
    marginLeft: 10,
  },

  rowTime: {
    color: "#7b8ba6",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 6,
  },

  rowArrow: {
    color: "#94a3b8",
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 22,
  },

  emptyWrap: {
    paddingVertical: 26,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },

  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 18,
    padding: 14,
    marginTop: 14,
  },

  errorTitle: {
    color: "#b91c1c",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 4,
  },

  errorText: {
    color: "#7f1d1d",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },

  bottomSpace: {
    height: 12,
  },
});