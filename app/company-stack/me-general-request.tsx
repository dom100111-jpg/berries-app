import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type MemberRow = {
  id: string;
  company_id: string;
  user_id: string | null;
  full_name?: string | null;
  role?: string | null;
  member_status?: string | null;
};

const REQUEST_TYPES = [
  { label: "Paid Leave", category: "leave" },
  { label: "Unpaid Leave", category: "leave" },
  { label: "Sick Leave", category: "leave" },
  { label: "Emergency Leave", category: "leave" },
  { label: "Salary / Payslip Issue", category: "hr" },
  { label: "Document Request", category: "admin" },
  { label: "Uniform / Equipment Request", category: "operations" },
  { label: "Other Request", category: "general" },
];

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function getValue(row: any, keys: string[]) {
  for (const key of keys) {
    if (row?.[key]) return row[key];
  }
  return null;
}

export default function MeGeneralRequestScreen() {
  const [requestType, setRequestType] = useState(REQUEST_TYPES[0].label);
  const [startDate, setStartDate] = useState(todayString());
  const [endDate, setEndDate] = useState(todayString());
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  const selectedMeta = useMemo(() => {
    return REQUEST_TYPES.find((item) => item.label === requestType) || REQUEST_TYPES[0];
  }, [requestType]);

  const findDirectManager = async (
    companyId: string,
    employeeMember: MemberRow,
    employeeUserId: string
  ) => {
    try {
      const { data: lines, error } = await supabase
        .from("reporting_lines")
        .select("*")
        .eq("company_id", companyId);

      if (!error && Array.isArray(lines)) {
        const directLines = lines.filter((line: any) => {
          const employeeMemberId = getValue(line, [
            "employee_member_id",
            "member_id",
            "report_member_id",
            "subordinate_member_id",
            "staff_member_id",
          ]);

          const employeeLineUserId = getValue(line, [
            "employee_user_id",
            "user_id",
            "report_user_id",
            "subordinate_user_id",
            "staff_user_id",
          ]);

          const type = String(
            getValue(line, ["line_type", "relationship_type", "reporting_type", "type"]) ||
              "direct"
          ).toLowerCase();

          const activeValue = line?.is_active;
          const isActive = activeValue === undefined || activeValue === null || activeValue === true;

          return (
            isActive &&
            type === "direct" &&
            (employeeMemberId === employeeMember.id || employeeLineUserId === employeeUserId)
          );
        });

        directLines.sort((a: any, b: any) => Number(a.priority || 1) - Number(b.priority || 1));

        const firstLine = directLines[0];

        if (firstLine) {
          const managerMemberId = getValue(firstLine, [
            "manager_member_id",
            "reports_to_member_id",
            "supervisor_member_id",
            "assigned_manager_member_id",
          ]);

          const managerUserId = getValue(firstLine, [
            "manager_user_id",
            "reports_to_user_id",
            "supervisor_user_id",
            "assigned_manager_user_id",
          ]);

          let managerQuery = supabase
            .from("company_members")
            .select("id, company_id, user_id, full_name, role, member_status")
            .eq("company_id", companyId)
            .eq("member_status", "active")
            .limit(1);

          if (managerMemberId) {
            managerQuery = managerQuery.eq("id", managerMemberId);
          } else if (managerUserId) {
            managerQuery = managerQuery.eq("user_id", managerUserId);
          }

          if (managerMemberId || managerUserId) {
            const { data: managerMember } = await managerQuery.maybeSingle();

            if (managerMember?.user_id) {
              return managerMember as MemberRow;
            }
          }
        }
      }
    } catch {
      // Fall back below.
    }

    const { data: fallbackManagers, error: fallbackError } = await supabase
      .from("company_members")
      .select("id, company_id, user_id, full_name, role, member_status")
      .eq("company_id", companyId)
      .eq("member_status", "active");

    if (fallbackError) throw fallbackError;

    const manager = (fallbackManagers || []).find((m: any) => {
      const role = String(m.role || "").toLowerCase();
      return (
        m.user_id &&
        m.id !== employeeMember.id &&
        ["manager", "hr", "admin", "director", "ceo", "owner"].includes(role)
      );
    });

    return manager || null;
  };

  const submitRequest = async () => {
    if (!reason.trim()) {
      Alert.alert("Missing reason", "Please write your reason.");
      return;
    }

    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        throw new Error("You must be logged in.");
      }

      const { data: member, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, full_name, role, member_status")
        .eq("user_id", user.id)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;

      if (!member) {
        throw new Error("Your company membership was not found.");
      }

      const { data: reviewerUserId, error: reviewerError } = await supabase.rpc(
  "get_request_reviewer",
  {
    p_company_id: member.company_id,
    p_user_id: user.id,
  }
);

if (reviewerError) throw reviewerError;

if (!reviewerUserId) {
  throw new Error("No direct manager found. Ask admin to assign your reporting line first.");
}

const { data: manager, error: managerError } = await supabase
  .from("company_members")
  .select("id, company_id, user_id, full_name, role, member_status")
  .eq("company_id", member.company_id)
  .eq("user_id", reviewerUserId)
  .eq("member_status", "active")
  .limit(1)
  .maybeSingle();

if (managerError) throw managerError;

if (!manager || !manager.user_id) {
  throw new Error("Assigned manager profile was not found.");
}

      const { error: insertError } = await supabase.from("work_general_requests").insert({
        company_id: member.company_id,

        requested_by_user_id: user.id,
        requested_by_member_id: member.id,

        assigned_to_user_id: manager.user_id,
        assigned_to_member_id: manager.id,

        request_type: requestType,
        category: selectedMeta.category,

        start_date: startDate || null,
        end_date: endDate || null,

        reason: reason.trim(),
        status: "pending",
      });

      if (insertError) throw insertError;

      setLoading(false);

      Alert.alert("Request sent", `Your request was sent to ${manager.full_name || "your manager"}.`, [
        {
          text: "OK",
          onPress: () => router.replace("/company-stack/me-general-requests"),
        },
      ]);
    } catch (err: any) {
      setLoading(false);
      Alert.alert("Submit failed", err?.message || "Could not submit request.");
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backText}>← Back</Text>
          </Pressable>

          <Text style={styles.title}>General Request</Text>
          <Text style={styles.subtitle}>
            Send leave, document, salary, equipment, or other company requests to your manager.
          </Text>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Request Type</Text>

            <View style={styles.typeWrap}>
              {REQUEST_TYPES.map((item) => {
                const active = requestType === item.label;

                return (
                  <Pressable
                    key={item.label}
                    onPress={() => setRequestType(item.label)}
                    style={[styles.typePill, active && styles.typePillActive]}
                  >
                    <Text style={[styles.typeText, active && styles.typeTextActive]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Start Date</Text>
            <TextInput
              value={startDate}
              onChangeText={setStartDate}
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
              style={styles.input}
            />

            <Text style={styles.label}>End Date</Text>
            <TextInput
              value={endDate}
              onChangeText={setEndDate}
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
              style={styles.input}
            />

            <Text style={styles.label}>Reason</Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="Write your request reason here..."
              multiline
              textAlignVertical="top"
              style={[styles.input, styles.textArea]}
            />
          </View>

          <Pressable
            onPress={submitRequest}
            disabled={loading}
            style={[styles.submitButton, { opacity: loading ? 0.65 : 1 }]}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitText}>Submit Request</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f8f4ff",
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 36,
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 14,
    marginBottom: 14,
  },
  backText: {
    fontWeight: "800",
    color: "#111827",
  },
  title: {
    fontSize: 34,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 15,
    color: "#6b7280",
    lineHeight: 21,
    marginBottom: 18,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.78)",
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: "rgba(209,213,219,0.75)",
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 12,
  },
  typeWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  typePill: {
    backgroundColor: "#fff",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  typePillActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  typeText: {
    fontWeight: "800",
    color: "#374151",
    fontSize: 13,
  },
  typeTextActive: {
    color: "#fff",
  },
  label: {
    fontSize: 15,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginBottom: 14,
    color: "#111827",
    fontSize: 15,
  },
  textArea: {
    minHeight: 120,
  },
  submitButton: {
    backgroundColor: "#3556d8",
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: "center",
  },
  submitText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
  },
});