import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role?: string | null;
  member_status?: string | null;
};

type ConversationRow = {
  id: string;
  company_id: string;
  conversation_type?:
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

function normalizeMemberRole(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();

  if (safe === "ceo" || safe === "director" || safe === "admin") return "admin";
  if (safe === "manager") return "manager";
  return "member";
}

function canManageAnnouncements(role?: string | null) {
  const normalized = normalizeMemberRole(role);
  return normalized === "admin" || normalized === "manager";
}

export default function CompanyAnnouncementsIndexScreen() {
  const [loading, setLoading] = useState(true);
  const [workingText, setWorkingText] = useState("Opening announcements...");
  const [errorText, setErrorText] = useState("");

  const openConversation = useCallback((conversationId: string) => {
    router.replace({
      pathname: "/company-stack/communication/chat/[conversationId]",
      params: { conversationId },
    });
  }, []);

  const loadAndOpen = useCallback(async () => {
    try {
      setErrorText("");
      setLoading(true);
      setWorkingText("Checking account...");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      let companyId = String((await AsyncStorage.getItem(ACTIVE_COMPANY_KEY)) || "").trim();

      let myCompanyMember: CompanyMemberRow | null = null;

      if (!companyId) {
        setWorkingText("Finding active company...");

        const { data: memberRow, error: memberError } = await supabase
          .from("company_members")
          .select("id, company_id, user_id, role, member_status")
          .eq("user_id", user.id)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

        if (memberError) throw memberError;

        myCompanyMember = (memberRow as CompanyMemberRow | null) || null;
        companyId = String(myCompanyMember?.company_id || "").trim();
      }

      if (!companyId) {
        throw new Error("No active company found.");
      }

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, companyId);

      if (!myCompanyMember) {
        const { data: ownMemberRow, error: ownMemberError } = await supabase
          .from("company_members")
          .select("id, company_id, user_id, role, member_status")
          .eq("company_id", companyId)
          .eq("user_id", user.id)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

        if (ownMemberError) throw ownMemberError;
        myCompanyMember = (ownMemberRow as CompanyMemberRow | null) || null;
      }

      if (!myCompanyMember?.id) {
        throw new Error("Your active company membership was not found.");
      }

      setWorkingText("Checking announcement channel...");

      const { data: existingConversation, error: existingConversationError } = await supabase
        .from("work_conversations")
        .select(
          "id, company_id, conversation_type, title, description, unit_id, reporting_line_id, manager_user_id, employee_user_id, related_task_id, related_request_id, related_order_id, is_active, is_archived, is_locked, allow_member_post, created_by, created_at, updated_at"
        )
        .eq("company_id", companyId)
        .eq("conversation_type", "company_announcement")
        .eq("is_archived", false)
        .limit(1)
        .maybeSingle();

      if (existingConversationError) throw existingConversationError;

      let conversation = (existingConversation as ConversationRow | null) || null;

      if (!conversation?.id) {
        setWorkingText("Creating announcement channel...");

        const { data: insertedConversation, error: insertConversationError } = await supabase
          .from("work_conversations")
          .insert({
            company_id: companyId,
            conversation_type: "company_announcement",
            title: "Company Announcements",
            description: "Official company notices and broadcast updates",
            is_active: true,
            is_archived: false,
            is_locked: false,
            allow_member_post: false,
            created_by: user.id,
          })
          .select(
            "id, company_id, conversation_type, title, description, unit_id, reporting_line_id, manager_user_id, employee_user_id, related_task_id, related_request_id, related_order_id, is_active, is_archived, is_locked, allow_member_post, created_by, created_at, updated_at"
          )
          .single();

        if (insertConversationError) throw insertConversationError;
        conversation = insertedConversation as ConversationRow;
      }

      if (!conversation?.id) {
        throw new Error("Could not prepare company announcements.");
      }

      setWorkingText("Loading company members...");

      const { data: memberRows, error: membersError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("company_id", companyId)
        .eq("member_status", "active");

      if (membersError) throw membersError;

      const activeMembers = ((memberRows as CompanyMemberRow[]) || []).filter(
        (item) => item.id && item.user_id
      );

      if (activeMembers.length === 0) {
        throw new Error("No active company members found.");
      }

      setWorkingText("Checking announcement members...");

      const { data: existingMembershipRows, error: existingMembershipsError } = await supabase
        .from("work_conversation_members")
        .select("user_id")
        .eq("conversation_id", conversation.id)
        .eq("company_id", companyId);

      if (existingMembershipsError) throw existingMembershipsError;

      const existingUserIds = new Set(
        ((existingMembershipRows as Array<{ user_id?: string | null }>) || [])
          .map((item) => String(item.user_id || "").trim())
          .filter(Boolean)
      );

      const membersToInsert = activeMembers
        .filter((member) => !existingUserIds.has(member.user_id))
        .map((member) => ({
          conversation_id: conversation!.id,
          company_id: companyId,
          user_id: member.user_id,
          company_member_id: member.id,
          member_role: normalizeMemberRole(member.role),
          can_post: canManageAnnouncements(member.role),
          can_manage: canManageAnnouncements(member.role),
          is_muted: false,
          is_active: true,
        }));

      if (membersToInsert.length > 0) {
        setWorkingText("Adding members...");

        const { error: insertMembersError } = await supabase
          .from("work_conversation_members")
          .insert(membersToInsert);

        if (insertMembersError) throw insertMembersError;
      }

      setWorkingText("Opening announcements...");
      openConversation(conversation.id);
    } catch (error: any) {
      console.error("company announcements index error:", error);
      setErrorText(error?.message || "Could not open announcements.");
    } finally {
      setLoading(false);
    }
  }, [openConversation]);

  useEffect(() => {
    loadAndOpen();
  }, [loadAndOpen]);

  const subtitle = useMemo(() => {
    if (loading) return "Preparing official company announcement space...";
    if (errorText) return "Something stopped announcements from opening.";
    return "Redirecting...";
  }, [loading, errorText]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Pressable
          onPress={() => router.replace("/company-stack/communication/announcements")}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Text style={styles.iconText}>🎤</Text>
          </View>

          <Text style={styles.title}>Company Announcements</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          <View style={styles.microphoneNote}>
            <Text style={styles.microphoneNoteText}>
              Official notices will appear here like microphone broadcasts.
            </Text>
          </View>

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color="#081534" />
              <Text style={styles.statusText}>{workingText}</Text>
            </View>
          ) : errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Open failed</Text>
              <Text style={styles.errorText}>{errorText}</Text>

              <Pressable onPress={loadAndOpen} style={styles.retryButton}>
                <Text style={styles.retryButtonText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.centerBox}>
              <ActivityIndicator color="#081534" />
              <Text style={styles.statusText}>Redirecting...</Text>
            </View>
          )}
        </View>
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
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 18,
  },
  iconWrap: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#fdba74",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  iconText: {
    fontSize: 26,
  },
  title: {
    color: "#081534",
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 6,
  },
  subtitle: {
    color: "#475569",
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 8,
  },
  microphoneNote: {
    backgroundColor: "#fffaf0",
    borderWidth: 1,
    borderColor: "#fed7aa",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 4,
    marginBottom: 6,
  },
  microphoneNoteText: {
    color: "#9a3412",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "700",
  },
  centerBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 28,
  },
  statusText: {
    marginTop: 12,
    color: "#64748b",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 14,
    marginTop: 12,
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
  retryButton: {
    marginTop: 12,
    alignSelf: "flex-start",
    backgroundColor: "#081534",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  retryButtonText: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 13,
  },
});