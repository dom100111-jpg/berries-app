import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type TeamType = "direct" | "dotted" | "project" | "acting" | "escalation";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type ReportingRow = {
  id: string;
  company_id: string;
  employee_user_id: string;
  manager_user_id: string;
  unit_id?: string | null;
  relationship_type: TeamType;
  priority_no?: number | null;
  is_active?: boolean | null;
};

type ConversationRow = {
  id: string;
  company_id: string;
  conversation_type: string;
  title?: string | null;
  description?: string | null;
};

function normalizeTeamType(value?: string | string[]): TeamType {
  const raw = Array.isArray(value) ? value[0] : value;
  const safe = String(raw || "").toLowerCase().trim();

  if (
    safe === "direct" ||
    safe === "dotted" ||
    safe === "project" ||
    safe === "acting" ||
    safe === "escalation"
  ) {
    return safe;
  }

  return "direct";
}

function titleForType(type: TeamType) {
  if (type === "direct") return "Direct Team Chat";
  if (type === "dotted") return "Dotted Team Chat";
  if (type === "project") return "Project Team Chat";
  if (type === "acting") return "Acting Team Chat";
  return "Escalation Team Chat";
}

function descriptionForType(type: TeamType) {
  if (type === "direct") return "Main reporting team conversation";
  if (type === "dotted") return "Secondary reporting team conversation";
  if (type === "project") return "Project assignment team conversation";
  if (type === "acting") return "Acting authority team conversation";
  return "Escalation chain team conversation";
}

export default function OpenTeamConversationScreen() {
  const params = useLocalSearchParams<{ type?: string | string[] }>();
  const teamType = useMemo(() => normalizeTeamType(params.type), [params.type]);

  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    openTeamConversation();
  }, [teamType]);

  const openTeamConversation = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        return;
      }

      const uid = authData.user.id;

      const { data: membershipRows, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .order("id", { ascending: true });

      if (membershipError) throw membershipError;

      const safeMemberships = (membershipRows as CompanyMemberRow[]) || [];

      if (safeMemberships.length === 0) {
        setErrorText("No active company membership found.");
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const activeMembership =
        safeMemberships.find((row) => row.company_id === savedCompanyId) ||
        safeMemberships[0];

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeMembership.company_id);

      const { data: existingConversations, error: existingError } = await supabase
        .from("work_conversations")
        .select("id, company_id, conversation_type, title, description")
        .eq("company_id", activeMembership.company_id)
        .eq("conversation_type", "team_group")
        .eq("manager_user_id", uid)
        .eq("description", descriptionForType(teamType))
        .eq("is_archived", false)
        .limit(1);

      if (existingError) throw existingError;

      let conversationId = String(
        ((existingConversations as ConversationRow[]) || [])[0]?.id || ""
      );

      if (!conversationId) {
        const { data: insertedConversation, error: insertConversationError } =
          await supabase
            .from("work_conversations")
            .insert({
              company_id: activeMembership.company_id,
              conversation_type: "team_group",
              title: titleForType(teamType),
              description: descriptionForType(teamType),
              manager_user_id: uid,
              employee_user_id: null,
              unit_id: null,
              reporting_line_id: null,
              is_locked: false,
              is_archived: false,
              allow_member_post: true,
              created_by: uid,
            } as any)
            .select("id")
            .single();

        if (insertConversationError) throw insertConversationError;

        conversationId = String(insertedConversation?.id || "");
      }

      if (!conversationId) {
        throw new Error("Team conversation was not created.");
      }

      const { data: teamRows, error: teamError } = await supabase
        .from("work_reporting_current")
        .select(
          "id, company_id, employee_user_id, manager_user_id, unit_id, relationship_type, priority_no, is_active"
        )
        .eq("company_id", activeMembership.company_id)
        .eq("manager_user_id", uid)
        .eq("relationship_type", teamType)
        .eq("is_active", true);

      if (teamError) throw teamError;

      const safeTeamRows = (teamRows as ReportingRow[]) || [];

      const userIds = Array.from(
        new Set([
          uid,
          ...safeTeamRows.map((row) => row.employee_user_id).filter(Boolean),
        ])
      );

      if (userIds.length > 0) {
        const { data: memberRows, error: memberRowsError } = await supabase
          .from("company_members")
          .select("id, company_id, user_id, role, member_status")
          .eq("company_id", activeMembership.company_id)
          .eq("member_status", "active")
          .in("user_id", userIds);

        if (memberRowsError) throw memberRowsError;

        const companyMembers = (memberRows as CompanyMemberRow[]) || [];

        const memberPayloads = companyMembers.map((member) => ({
          conversation_id: conversationId,
          company_id: activeMembership.company_id,
          user_id: member.user_id,
          company_member_id: member.id,
          unit_member_id: null,
          member_role: member.user_id === uid ? "manager" : "member",
          can_post: true,
          can_manage: member.user_id === uid,
          is_muted: false,
          is_active: true,
        }));

        if (memberPayloads.length > 0) {
          const { error: membersInsertError } = await supabase
            .from("work_conversation_members")
            .upsert(memberPayloads as any, {
              onConflict: "conversation_id,user_id",
              ignoreDuplicates: false,
            });

          if (membersInsertError) throw membersInsertError;
        }
      }

      await supabase
        .from("work_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversationId);

      router.replace({
        pathname: "/company-stack/communication/chat/[conversationId]",
        params: { conversationId },
      });
    } catch (error: any) {
      console.log("OPEN TEAM CONVERSATION ERROR:", error);
      setErrorText(error?.message || "Could not open team conversation.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f7fbff" }}>
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 24,
        }}
      >
        {!errorText ? (
          <>
            <ActivityIndicator color="#3556a8" />
            <Text style={{ marginTop: 12, color: "#64748b", fontWeight: "800" }}>
              Opening {titleForType(teamType)}...
            </Text>
          </>
        ) : (
          <>
            <Text
              style={{
                color: "#b91c1c",
                fontSize: 18,
                fontWeight: "900",
                textAlign: "center",
                marginBottom: 10,
              }}
            >
              Team chat failed
            </Text>

            <Text
              style={{
                color: "#7f1d1d",
                fontSize: 14,
                fontWeight: "700",
                textAlign: "center",
                lineHeight: 21,
                marginBottom: 18,
              }}
            >
              {errorText}
            </Text>

            <Pressable
              onPress={() => router.back()}
              style={{
                backgroundColor: "#081534",
                paddingHorizontal: 18,
                paddingVertical: 12,
                borderRadius: 14,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "900" }}>Go Back</Text>
            </Pressable>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}