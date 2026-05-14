import AsyncStorage from "@react-native-async-storage/async-storage";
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
import { supabase } from "../../../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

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

type ProfileRow = {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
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

function relationshipLabel(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  if (safe === "direct") return "Direct";
  if (safe === "dotted") return "Dotted";
  if (safe === "project") return "Project";
  if (safe === "acting") return "Acting";
  if (safe === "escalation") return "Escalation";
  return "Reporting";
}

export default function ReportingLineOpenScreen() {
  const params = useLocalSearchParams<{
    lineId?: string | string[];
    conversationId?: string | string[];
  }>();

  const lineId = Array.isArray(params.lineId) ? params.lineId[0] : params.lineId;
  const incomingConversationId = Array.isArray(params.conversationId)
    ? params.conversationId[0]
    : params.conversationId;

  const [loading, setLoading] = useState(true);
  const [workingText, setWorkingText] = useState("Opening reporting thread...");
  const [errorText, setErrorText] = useState("");

  const [line, setLine] = useState<ReportingRow | null>(null);
  const [employeeProfile, setEmployeeProfile] = useState<ProfileRow | null>(null);
  const [managerProfile, setManagerProfile] = useState<ProfileRow | null>(null);

  const goToConversation = useCallback((conversationId: string) => {
    router.replace({
      pathname: "/company-stack/communication/chat/[conversationId]",
      params: { conversationId },
    });
  }, []);

  const loadAndOpen = useCallback(async () => {
    try {
      setErrorText("");

      if (!lineId) {
        throw new Error("Missing reporting line id.");
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      if (incomingConversationId) {
        goToConversation(incomingConversationId);
        return;
      }

      let companyId = String((await AsyncStorage.getItem(ACTIVE_COMPANY_KEY)) || "").trim();

      if (!companyId) {
        const { data: memberRow, error: memberError } = await supabase
          .from("company_members")
          .select("company_id")
          .eq("user_id", user.id)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

        if (memberError) throw memberError;
        companyId = String((memberRow as any)?.company_id || "");
      }

      if (!companyId) {
        throw new Error("No active company found.");
      }

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, companyId);

      setWorkingText("Loading reporting line...");

      const { data: lineRow, error: lineError } = await supabase
        .from("work_reporting_lines")
        .select(
          "id, company_id, employee_user_id, manager_user_id, relationship_type, is_active, created_at, updated_at"
        )
        .eq("id", lineId)
        .eq("company_id", companyId)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();

      if (lineError) throw lineError;
      if (!lineRow) throw new Error("Reporting line not found.");

      const safeLine = lineRow as ReportingRow;
      setLine(safeLine);

      const profileIds = [safeLine.employee_user_id, safeLine.manager_user_id];

      const { data: profileRows, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url")
        .in("id", profileIds);

      if (profileError) throw profileError;

      const profileMap: Record<string, ProfileRow> = {};
      for (const row of (profileRows as ProfileRow[]) || []) {
        profileMap[row.id] = row;
      }

      setEmployeeProfile(profileMap[safeLine.employee_user_id] || null);
      setManagerProfile(profileMap[safeLine.manager_user_id] || null);

      setWorkingText("Checking existing thread...");

      const { data: existingConversation, error: existingConversationError } = await supabase
        .from("work_conversations")
        .select(
          "id, company_id, conversation_type, title, description, unit_id, reporting_line_id, manager_user_id, employee_user_id, related_task_id, related_request_id, related_order_id, is_active, is_archived, is_locked, allow_member_post, created_by, created_at, updated_at"
        )
        .eq("company_id", companyId)
        .eq("conversation_type", "reporting_thread")
        .eq("reporting_line_id", lineId)
        .limit(1)
        .maybeSingle();

      if (existingConversationError) throw existingConversationError;

      if (existingConversation?.id) {
        goToConversation(existingConversation.id);
        return;
      }

      setWorkingText("Preparing members...");

      const { data: memberRows, error: membersError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, member_status")
        .eq("company_id", companyId)
        .in("user_id", [safeLine.employee_user_id, safeLine.manager_user_id])
        .eq("member_status", "active");

      if (membersError) throw membersError;

      const membersByUserId: Record<string, CompanyMemberRow> = {};
      for (const row of (memberRows as CompanyMemberRow[]) || []) {
        membersByUserId[row.user_id] = row;
      }

      const employeeCompanyMember = membersByUserId[safeLine.employee_user_id];
      const managerCompanyMember = membersByUserId[safeLine.manager_user_id];

      if (!employeeCompanyMember || !managerCompanyMember) {
        throw new Error("Could not create reporting thread because company member records are missing.");
      }

      const employeeName =
        String(profileMap[safeLine.employee_user_id]?.full_name || "").trim() || "Employee";
      const managerName =
        String(profileMap[safeLine.manager_user_id]?.full_name || "").trim() || "Manager";

      setWorkingText("Creating reporting thread...");

      const { data: insertedConversation, error: insertConversationError } = await supabase
        .from("work_conversations")
        .insert({
          company_id: companyId,
          conversation_type: "reporting_thread",
          title: `${employeeName} → ${managerName}`,
          description: `${relationshipLabel(safeLine.relationship_type)} reporting thread`,
          reporting_line_id: safeLine.id,
          manager_user_id: safeLine.manager_user_id,
          employee_user_id: safeLine.employee_user_id,
          is_active: true,
          is_archived: false,
          is_locked: false,
          allow_member_post: true,
          created_by: user.id,
        })
        .select(
          "id, company_id, conversation_type, title, description, unit_id, reporting_line_id, manager_user_id, employee_user_id, related_task_id, related_request_id, related_order_id, is_active, is_archived, is_locked, allow_member_post, created_by, created_at, updated_at"
        )
        .single();

      if (insertConversationError) throw insertConversationError;

      const newConversation = insertedConversation as ConversationRow;

      setWorkingText("Adding conversation members...");

      const membershipRows = [
        {
          conversation_id: newConversation.id,
          company_id: companyId,
          user_id: safeLine.employee_user_id,
          company_member_id: employeeCompanyMember.id,
          member_role: "employee",
          can_post: true,
          can_manage: false,
          is_muted: false,
          is_active: true,
        },
        {
          conversation_id: newConversation.id,
          company_id: companyId,
          user_id: safeLine.manager_user_id,
          company_member_id: managerCompanyMember.id,
          member_role: "manager",
          can_post: true,
          can_manage: true,
          is_muted: false,
          is_active: true,
        },
      ];

      const { error: insertMembersError } = await supabase
        .from("work_conversation_members")
        .insert(membershipRows);

      if (insertMembersError) throw insertMembersError;

      setWorkingText("Opening conversation...");
      goToConversation(newConversation.id);
    } catch (error: any) {
      console.error("reporting line open error:", error);
      setErrorText(error?.message || "Could not open reporting thread.");
    } finally {
      setLoading(false);
    }
  }, [goToConversation, incomingConversationId, lineId]);

  useEffect(() => {
    loadAndOpen();
  }, [loadAndOpen]);

  const subtitle = useMemo(() => {
    const employeeName = employeeProfile?.full_name || "Employee";
    const managerName = managerProfile?.full_name || "Manager";
    if (!line) return "";
    return `${employeeName} → ${managerName}`;
  }, [employeeProfile?.full_name, managerProfile?.full_name, line]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Pressable
          onPress={() => router.replace("/company-stack/communication/reporting")}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.card}>
          <Text style={styles.title}>Reporting Thread</Text>
          {!!subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          {!!line?.relationship_type ? (
            <Text style={styles.meta}>Type: {relationshipLabel(line.relationship_type)}</Text>
          ) : null}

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
  meta: {
    color: "#3556a8",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 4,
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