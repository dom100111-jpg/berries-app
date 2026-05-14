import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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

type ReportingRow = {
  id: string;
  company_id: string;
  employee_user_id: string;
  manager_user_id: string;
  relationship_type?: "direct" | "dotted" | "project" | "acting" | "escalation" | null;
  is_active?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ConversationRow = {
  id: string;
  company_id: string;
  conversation_type:
    | "company_announcement"
    | "company_group"
    | "unit_group"
    | "team_group"
    | "direct_message"
    | "reporting_thread"
    | "workflow_thread";
  title?: string | null;
  description?: string | null;
  unit_id?: string | null;
  reporting_line_id?: string | null;
  manager_user_id?: string | null;
  employee_user_id?: string | null;
  related_task_id?: string | null;
  related_request_id?: string | null;
  related_order_id?: string | null;
  is_active?: boolean | null;
  is_archived?: boolean | null;
  is_locked?: boolean | null;
  allow_member_post?: boolean | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  member_status?: string | null;
};

function getInitials(name?: string | null) {
  const safe = String(name || "").trim();
  if (!safe) return "RL";

  const parts = safe.split(" ").filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

function formatDate(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString();
}

function relationshipLabel(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  if (safe === "direct") return "Direct";
  if (safe === "dotted") return "Dotted";
  if (safe === "project") return "Project";
  if (safe === "acting") return "Acting";
  if (safe === "escalation") return "Escalation";
  return "Reporting";
}

function relationshipTone(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  if (safe === "direct") return "blue";
  if (safe === "project") return "green";
  if (safe === "acting") return "yellow";
  if (safe === "escalation") return "red";
  if (safe === "dotted") return "purple";
  return "neutral";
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

function MiniPill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "blue" | "green" | "yellow" | "red" | "purple" | "dark";
}) {
  const toneStyle =
    tone === "blue"
      ? styles.pillBlue
      : tone === "green"
      ? styles.pillGreen
      : tone === "yellow"
      ? styles.pillYellow
      : tone === "red"
      ? styles.pillRed
      : tone === "purple"
      ? styles.pillPurple
      : tone === "dark"
      ? styles.pillDark
      : styles.pillNeutral;

  const toneTextStyle =
    tone === "blue"
      ? styles.pillTextBlue
      : tone === "green"
      ? styles.pillTextGreen
      : tone === "yellow"
      ? styles.pillTextYellow
      : tone === "red"
      ? styles.pillTextRed
      : tone === "purple"
      ? styles.pillTextPurple
      : tone === "dark"
      ? styles.pillTextDark
      : styles.pillTextNeutral;

  return (
    <View style={[styles.pill, toneStyle]}>
      <Text style={[styles.pillText, toneTextStyle]}>{label}</Text>
    </View>
  );
}

function PersonAvatar({
  name,
  avatarUrl,
  tone = "blue",
}: {
  name?: string | null;
  avatarUrl?: string | null;
  tone?: "blue" | "green";
}) {
  const normalizedAvatar = normalizeAvatarUrl(avatarUrl);

  if (normalizedAvatar) {
    return <Image source={{ uri: normalizedAvatar }} style={styles.avatarImage} />;
  }

  return (
    <View
      style={[
        styles.avatarFallback,
        tone === "green" ? styles.avatarGreen : styles.avatarBlue,
      ]}
    >
      <Text
        style={[
          styles.avatarFallbackText,
          tone === "green" ? styles.avatarTextGreen : styles.avatarTextBlue,
        ]}
      >
        {getInitials(name)}
      </Text>
    </View>
  );
}

function ReportingLineCard({
  employeeName,
  employeeAvatarUrl,
  managerName,
  managerAvatarUrl,
  relationshipType,
  updatedAt,
  hasThread,
  busy,
  onPress,
}: {
  employeeName: string;
  employeeAvatarUrl?: string | null;
  managerName: string;
  managerAvatarUrl?: string | null;
  relationshipType?: string | null;
  updatedAt?: string | null;
  hasThread: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.rowWrap}>
      <Pressable
        onPress={onPress}
        hitSlop={8}
        style={({ pressed }) => [
          styles.rowCard,
          pressed && styles.rowCardPressed,
        ]}
        android_ripple={{ color: "#dbe7ff" }}
      >
        <View style={styles.rowTop}>
          <View style={styles.peopleRow}>
            <PersonAvatar
              name={employeeName}
              avatarUrl={employeeAvatarUrl}
              tone="blue"
            />

            <Text style={styles.peopleArrow}>→</Text>

            <PersonAvatar
              name={managerName}
              avatarUrl={managerAvatarUrl}
              tone="green"
            />
          </View>

          <Text style={styles.openArrow}>›</Text>
        </View>

        <View style={styles.namesBlock}>
          <Text numberOfLines={1} style={styles.primaryName}>
            {employeeName}
          </Text>

          <View style={styles.middleLineRow}>
            <Text style={styles.secondaryLabel}>reports to</Text>
          </View>

          <Text numberOfLines={1} style={styles.secondaryName}>
            {managerName}
          </Text>
        </View>

        <View style={styles.pillWrap}>
          <MiniPill
            label={relationshipLabel(relationshipType)}
            tone={relationshipTone(relationshipType) as any}
          />
          <MiniPill
            label={hasThread ? "Thread ready" : "Create thread"}
            tone={hasThread ? "dark" : "neutral"}
          />
        </View>

        <View style={styles.rowFooter}>
          <Text style={styles.rowMeta}>
            {busy
              ? "Opening..."
              : hasThread
              ? "Tap row or button to open"
              : "Tap row or button to create"}
          </Text>
          <Text style={[styles.rowMeta, styles.rowMetaRight]}>
            {formatDate(updatedAt) || "—"}
          </Text>
        </View>
      </Pressable>

      <Pressable
        onPress={onPress}
        hitSlop={8}
        style={({ pressed }) => [
          styles.openThreadButton,
          pressed && styles.openThreadButtonPressed,
        ]}
      >
        <Text style={styles.openThreadButtonText}>
          {busy ? "Opening..." : hasThread ? "Open Thread" : "Create Thread"}
        </Text>
      </Pressable>
    </View>
  );
}

export default function ReportingIndexScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [currentUserId, setCurrentUserId] = useState("");
  const [activeCompanyId, setActiveCompanyId] = useState("");

  const [reportingLines, setReportingLines] = useState<ReportingRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [conversationByLineId, setConversationByLineId] = useState<Record<string, ConversationRow>>({});
  const [companyMembersByUserId, setCompanyMembersByUserId] = useState<Record<string, CompanyMemberRow>>({});
  const [openingLineId, setOpeningLineId] = useState("");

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
      let effectiveCompanyId = String(savedCompanyId || "").trim();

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
        setReportingLines([]);
        setProfilesById({});
        setConversationByLineId({});
        setCompanyMembersByUserId({});
        setErrorText("No active company found.");
        return;
      }

      setActiveCompanyId(effectiveCompanyId);
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, effectiveCompanyId);

      const { data: lines, error: linesError } = await supabase
        .from("work_reporting_lines")
        .select(
          "id, company_id, employee_user_id, manager_user_id, relationship_type, is_active, created_at, updated_at"
        )
        .eq("company_id", effectiveCompanyId)
        .eq("is_active", true)
        .or(`employee_user_id.eq.${user.id},manager_user_id.eq.${user.id}`)
        .order("updated_at", { ascending: false });

      if (linesError) throw linesError;

      const safeLines = (lines as ReportingRow[]) || [];
      setReportingLines(safeLines);

      const userIds = Array.from(
        new Set(
          safeLines.flatMap((item) => [item.employee_user_id, item.manager_user_id]).filter(Boolean)
        )
      ) as string[];

      if (userIds.length > 0) {
        const { data: peopleRows, error: peopleError } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", userIds);

        if (peopleError) throw peopleError;

        const peopleMap: Record<string, ProfileRow> = {};
        for (const row of (peopleRows as ProfileRow[]) || []) {
          peopleMap[row.id] = row;
        }
        setProfilesById(peopleMap);

        const { data: memberRows, error: companyMembersError } = await supabase
          .from("company_members")
          .select("id, company_id, user_id, member_status")
          .eq("company_id", effectiveCompanyId)
          .in("user_id", userIds)
          .eq("member_status", "active");

        if (companyMembersError) throw companyMembersError;

        const memberMap: Record<string, CompanyMemberRow> = {};
        for (const row of (memberRows as CompanyMemberRow[]) || []) {
          memberMap[row.user_id] = row;
        }
        setCompanyMembersByUserId(memberMap);
      } else {
        setProfilesById({});
        setCompanyMembersByUserId({});
      }

      const lineIds = safeLines.map((item) => item.id);

      if (lineIds.length > 0) {
        const { data: convoRows, error: convoError } = await supabase
          .from("work_conversations")
          .select(
            "id, company_id, conversation_type, title, description, unit_id, reporting_line_id, manager_user_id, employee_user_id, related_task_id, related_request_id, related_order_id, is_active, is_archived, is_locked, allow_member_post, created_by, created_at, updated_at"
          )
          .eq("company_id", effectiveCompanyId)
          .eq("conversation_type", "reporting_thread")
          .in("reporting_line_id", lineIds);

        if (convoError) throw convoError;

        const convoMap: Record<string, ConversationRow> = {};
        for (const row of (convoRows as ConversationRow[]) || []) {
          if (row.reporting_line_id && !convoMap[row.reporting_line_id]) {
            convoMap[row.reporting_line_id] = row;
          }
        }

        setConversationByLineId(convoMap);
      } else {
        setConversationByLineId({});
      }
    } catch (error: any) {
      console.error("reporting index load error:", error);
      setErrorText(error?.message || "Failed to load reporting lines.");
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

  const sortedLines = useMemo(() => {
    return [...reportingLines].sort((a, b) => {
      const aTime = a.updated_at ? new Date(a.updated_at).getTime() : 0;
      const bTime = b.updated_at ? new Date(b.updated_at).getTime() : 0;
      return bTime - aTime;
    });
  }, [reportingLines]);

  const openLine = useCallback(
    async (line: ReportingRow) => {
      try {
        const existing = conversationByLineId[line.id];

        if (existing?.id) {
          router.push({
            pathname: "/company-stack/communication/reporting/[lineId]",
            params: {
              lineId: line.id,
              conversationId: existing.id,
            },
          });
          return;
        }

        if (!activeCompanyId) {
          Alert.alert("Missing company", "No active company found.");
          return;
        }

        const employeeCompanyMember = companyMembersByUserId[line.employee_user_id];
        const managerCompanyMember = companyMembersByUserId[line.manager_user_id];

        if (!employeeCompanyMember || !managerCompanyMember) {
          Alert.alert(
            "Member missing",
            "Could not create reporting thread because one company member record is missing."
          );
          return;
        }

        setOpeningLineId(line.id);

        const employeeName =
          profilesById[line.employee_user_id]?.full_name || "Employee";
        const managerName =
          profilesById[line.manager_user_id]?.full_name || "Manager";

        const { data: insertedConversation, error: insertConversationError } =
          await supabase
            .from("work_conversations")
            .insert({
              company_id: activeCompanyId,
              conversation_type: "reporting_thread",
              title: `${employeeName} → ${managerName}`,
              description: `${relationshipLabel(line.relationship_type)} reporting thread`,
              reporting_line_id: line.id,
              manager_user_id: line.manager_user_id,
              employee_user_id: line.employee_user_id,
              is_active: true,
              is_archived: false,
              is_locked: false,
              allow_member_post: true,
              created_by: currentUserId,
            })
            .select(
              "id, company_id, conversation_type, title, description, unit_id, reporting_line_id, manager_user_id, employee_user_id, related_task_id, related_request_id, related_order_id, is_active, is_archived, is_locked, allow_member_post, created_by, created_at, updated_at"
            )
            .single();

        if (insertConversationError) throw insertConversationError;

        const newConversation = insertedConversation as ConversationRow;

        const membershipRows = [
          {
            conversation_id: newConversation.id,
            company_id: activeCompanyId,
            user_id: line.employee_user_id,
            company_member_id: employeeCompanyMember.id,
            member_role: "employee",
            can_post: true,
            can_manage: false,
            is_muted: false,
            is_active: true,
          },
          {
            conversation_id: newConversation.id,
            company_id: activeCompanyId,
            user_id: line.manager_user_id,
            company_member_id: managerCompanyMember.id,
            member_role: "manager",
            can_post: true,
            can_manage: true,
            is_muted: false,
            is_active: true,
          },
        ];

        const { error: memberInsertError } = await supabase
          .from("work_conversation_members")
          .insert(membershipRows);

        if (memberInsertError) throw memberInsertError;

        setConversationByLineId((prev) => ({
          ...prev,
          [line.id]: newConversation,
        }));

        router.push({
          pathname: "/company-stack/communication/reporting/[lineId]",
          params: {
            lineId: line.id,
            conversationId: newConversation.id,
          },
        });
      } catch (error: any) {
        console.error("reporting open/create error:", error);
        Alert.alert("Open failed", error?.message || "Could not open reporting thread.");
      } finally {
        setOpeningLineId("");
      }
    },
    [
      conversationByLineId,
      activeCompanyId,
      companyMembersByUserId,
      profilesById,
      currentUserId,
    ]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading reporting lines...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => router.replace("/company-stack/communication")}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>REPORTING</Text>
          <Text style={styles.heroTitle}>Reporting Lines</Text>
          <Text style={styles.heroSub}>
            Private manager ↔ employee communication threads.
          </Text>

          <View style={styles.heroPillRow}>
            <MiniPill label="Direct" tone="blue" />
            <MiniPill label="Project" tone="green" />
            <MiniPill label="Acting" tone="yellow" />
            <MiniPill label="Escalation" tone="red" />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Reporting Threads ({sortedLines.length})</Text>
            <Text style={styles.cardRightText}>Line based</Text>
          </View>

          {sortedLines.length === 0 ? (
            <Text style={styles.emptyText}>No reporting lines yet.</Text>
          ) : (
            sortedLines.map((line) => {
              const employeeProfile = profilesById[line.employee_user_id];
              const managerProfile = profilesById[line.manager_user_id];

              const employeeName = employeeProfile?.full_name || "Employee";
              const managerName = managerProfile?.full_name || "Manager";

              return (
                <ReportingLineCard
                  key={line.id}
                  employeeName={employeeName}
                  employeeAvatarUrl={employeeProfile?.avatar_url || null}
                  managerName={managerName}
                  managerAvatarUrl={managerProfile?.avatar_url || null}
                  relationshipType={line.relationship_type}
                  updatedAt={line.updated_at || line.created_at}
                  hasThread={!!conversationByLineId[line.id]}
                  busy={openingLineId === line.id}
                  onPress={() => openLine(line)}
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

        <View style={{ height: 30 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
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

  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },

  heroCard: {
    backgroundColor: "rgba(230,240,255,0.76)",
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroSub: {
    color: "#475569",
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 12,
  },
  heroPillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },

  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12,
  },
  cardTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    flex: 1,
  },
  cardRightText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
  },

  rowWrap: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#e5eefc",
  },

  rowCard: {
    backgroundColor: "#ffffff",
    paddingVertical: 8,
  },
  rowCardPressed: {
    opacity: 0.82,
  },

  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  peopleRow: {
    flexDirection: "row",
    alignItems: "center",
  },

  peopleArrow: {
    color: "#94a3b8",
    fontSize: 20,
    fontWeight: "900",
    marginHorizontal: 10,
  },

  namesBlock: {
    marginTop: 10,
  },

  primaryName: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
  },

  middleLineRow: {
    marginTop: 2,
    marginBottom: 2,
  },

  secondaryLabel: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },

  secondaryName: {
    color: "#081534",
    fontSize: 16,
    fontWeight: "800",
  },

  openArrow: {
    color: "#94a3b8",
    fontSize: 24,
    fontWeight: "700",
    marginTop: -2,
  },

  rowFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 10,
  },
  rowMeta: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    flex: 1,
  },
  rowMetaRight: {
    textAlign: "right",
  },

  openThreadButton: {
    marginTop: 12,
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  openThreadButtonPressed: {
    opacity: 0.85,
  },
  openThreadButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },

  avatarImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#e5e7eb",
  },

  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  avatarBlue: {
    backgroundColor: "#e8f0ff",
    borderColor: "#c9dcff",
  },
  avatarGreen: {
    backgroundColor: "#ecfdf5",
    borderColor: "#86efac",
  },

  avatarFallbackText: {
    fontWeight: "900",
    fontSize: 14,
  },
  avatarTextBlue: {
    color: "#3556a8",
  },
  avatarTextGreen: {
    color: "#166534",
  },

  pillWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 10,
  },

  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    marginRight: 8,
    marginBottom: 8,
  },
  pillNeutral: {
    backgroundColor: "#ffffff",
    borderColor: "#d1d5db",
  },
  pillDark: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  pillBlue: {
    backgroundColor: "#eff6ff",
    borderColor: "#93c5fd",
  },
  pillGreen: {
    backgroundColor: "#ecfdf5",
    borderColor: "#86efac",
  },
  pillYellow: {
    backgroundColor: "#fffbeb",
    borderColor: "#fcd34d",
  },
  pillRed: {
    backgroundColor: "#fef2f2",
    borderColor: "#fca5a5",
  },
  pillPurple: {
    backgroundColor: "#f5f3ff",
    borderColor: "#c4b5fd",
  },

  pillText: {
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  pillTextNeutral: {
    color: "#111827",
  },
  pillTextDark: {
    color: "#ffffff",
  },
  pillTextBlue: {
    color: "#1d4ed8",
  },
  pillTextGreen: {
    color: "#166534",
  },
  pillTextYellow: {
    color: "#b45309",
  },
  pillTextRed: {
    color: "#b91c1c",
  },
  pillTextPurple: {
    color: "#6d28d9",
  },

  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    fontSize: 13,
    fontWeight: "600",
  },

  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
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
});