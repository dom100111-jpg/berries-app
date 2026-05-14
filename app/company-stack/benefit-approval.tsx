import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type BenefitApplicationRow = {
  id: string;
  company_id: string;
  benefit_id?: string | null;
  employee_user_id: string;
  benefit_type?: string | null;
  request_title?: string | null;
  request_reason?: string | null;
  requested_amount?: number | string | null;
  status?: string | null;
  manager_note?: string | null;
  created_at?: string | null;
};

export default function BenefitApprovalScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [applications, setApplications] = useState<BenefitApplicationRow[]>([]);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [managerNoteById, setManagerNoteById] = useState<Record<string, string>>(
    {}
  );

  const loadApplications = async () => {
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        router.replace("/auth/login");
        return;
      }

      const { data: member, error: memberError } = await supabase
        .from("company_members")
        .select("company_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;

      if (!member?.company_id) {
        Alert.alert("No company", "You are not inside an active company.");
        setApplications([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompanyId(member.company_id);

      const role = String(member.role || "").toLowerCase();
      const allowedRoles = ["ceo", "director", "admin", "owner", "manager", "hr"];

      if (!allowedRoles.includes(role)) {
        Alert.alert(
          "Not allowed",
          "Only managers, HR, admins, directors, or CEO can review benefit applications."
        );
        setApplications([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data, error } = await supabase
        .from("employee_benefit_applications")
        .select(
          "id, company_id, benefit_id, employee_user_id, benefit_type, request_title, request_reason, requested_amount, status, manager_note, created_at"
        )
        .eq("company_id", member.company_id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setApplications((data || []) as BenefitApplicationRow[]);
    } catch (err: any) {
      Alert.alert("Load failed", err?.message || "Could not load applications.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadApplications();
  }, []);

  const reviewApplication = async (
    application: BenefitApplicationRow,
    nextStatus: "approved" | "rejected"
  ) => {
    try {
      setActionLoading(true);

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        Alert.alert("Login required", "Please log in again.");
        return;
      }

      const note = managerNoteById[application.id]?.trim() || null;
      const now = new Date().toISOString();

      const updatePayload =
        nextStatus === "approved"
          ? {
              status: "approved",
              manager_note: note,
              approved_by: uid,
              approved_at: now,
              updated_at: now,
            }
          : {
              status: "rejected",
              manager_note: note,
              rejected_by: uid,
              rejected_at: now,
              updated_at: now,
            };

      const { error: updateError } = await supabase
        .from("employee_benefit_applications")
        .update(updatePayload)
        .eq("id", application.id);

      if (updateError) throw updateError;

      await supabase.from("employee_benefit_application_history").insert({
        application_id: application.id,
        company_id: application.company_id,
        actor_user_id: uid,
        action: nextStatus,
        note,
        old_status: application.status || "pending",
        new_status: nextStatus,
        created_at: now,
      });

      Alert.alert(
        nextStatus === "approved" ? "Approved" : "Rejected",
        `Benefit application has been ${nextStatus}.`
      );

      await loadApplications();
    } catch (err: any) {
      Alert.alert("Action failed", err?.message || "Could not update application.");
    } finally {
      setActionLoading(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadApplications();
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
            Loading benefit applications...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        contentContainerStyle={{
          padding: 20,
          paddingBottom: 40,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => router.back()}
          style={{
            alignSelf: "flex-start",
            backgroundColor: "rgba(255,255,255,0.86)",
            borderWidth: 1,
            borderColor: "#c9dcff",
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 10,
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "#111827", fontWeight: "900" }}>← Back</Text>
        </Pressable>

        <View
          style={{
            backgroundColor: "#081534",
            borderRadius: 28,
            padding: 20,
            marginBottom: 16,
          }}
        >
          <Text
            style={{
              color: "#cbd5e1",
              fontSize: 12,
              fontWeight: "900",
              letterSpacing: 0.8,
              marginBottom: 8,
            }}
          >
            COMPANY BENEFITS
          </Text>

          <Text
            style={{
              color: "#fff",
              fontSize: 30,
              fontWeight: "900",
              marginBottom: 8,
            }}
          >
            Approval Desk
          </Text>

          <Text
            style={{
              color: "#dbeafe",
              fontSize: 14,
              lineHeight: 21,
              fontWeight: "700",
            }}
          >
            Review employee benefit requests, approve or reject, and keep history.
          </Text>
        </View>

        <View
          style={{
            backgroundColor: "rgba(90,141,238,0.12)",
            borderWidth: 1,
            borderColor: "#c9dcff",
            borderRadius: 24,
            padding: 16,
            marginBottom: 16,
          }}
        >
          <Text style={{ color: "#081534", fontSize: 22, fontWeight: "900" }}>
            Applications
          </Text>

          <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 4 }}>
            Company ID: {companyId || "--"}
          </Text>

          <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 4 }}>
            Total: {applications.length}
          </Text>
        </View>

        {applications.length === 0 ? (
          <View
            style={{
              backgroundColor: "#fff",
              borderRadius: 24,
              padding: 18,
              borderWidth: 1,
              borderColor: "#e5e7eb",
            }}
          >
            <Text
              style={{
                color: "#111827",
                fontSize: 18,
                fontWeight: "900",
                marginBottom: 6,
              }}
            >
              No benefit applications yet
            </Text>

            <Text style={{ color: "#64748b", lineHeight: 21 }}>
              When employees apply for benefits, their requests will appear here.
            </Text>
          </View>
        ) : (
          applications.map((item) => {
            const status = String(item.status || "pending").toLowerCase();
            const isPending = status === "pending";

            return (
              <View
                key={item.id}
                style={{
                  backgroundColor: "#fff",
                  borderRadius: 24,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  marginBottom: 14,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    gap: 10,
                    marginBottom: 10,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: "#111827",
                        fontSize: 18,
                        fontWeight: "900",
                      }}
                    >
                      {item.request_title || "Benefit Request"}
                    </Text>

                    <Text
                      style={{
                        color: "#64748b",
                        fontWeight: "800",
                        marginTop: 4,
                      }}
                    >
                      {item.benefit_type || "benefit"}
                    </Text>
                  </View>

                  <View
                    style={{
                      backgroundColor:
                        status === "approved"
                          ? "#dcfce7"
                          : status === "rejected"
                          ? "#fee2e2"
                          : "#fef9c3",
                      borderRadius: 999,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      alignSelf: "flex-start",
                    }}
                  >
                    <Text
                      style={{
                        color:
                          status === "approved"
                            ? "#166534"
                            : status === "rejected"
                            ? "#991b1b"
                            : "#854d0e",
                        fontWeight: "900",
                        fontSize: 11,
                        textTransform: "uppercase",
                      }}
                    >
                      {status}
                    </Text>
                  </View>
                </View>

                <Text
                  style={{
                    color: "#475569",
                    lineHeight: 21,
                    fontWeight: "600",
                    marginBottom: 8,
                  }}
                >
                  {item.request_reason || "No reason provided."}
                </Text>

                <Text
                  style={{
                    color: "#081534",
                    fontWeight: "900",
                    marginBottom: 10,
                  }}
                >
                  Amount: {item.requested_amount || "N/A"}
                </Text>

                <Text
                  style={{
                    color: "#64748b",
                    fontSize: 12,
                    fontWeight: "700",
                    marginBottom: 12,
                  }}
                >
                  Employee User ID: {item.employee_user_id}
                </Text>

                {isPending ? (
                  <>
                    <TextInput
                      value={managerNoteById[item.id] || ""}
                      onChangeText={(text) =>
                        setManagerNoteById((prev) => ({
                          ...prev,
                          [item.id]: text,
                        }))
                      }
                      placeholder="Manager note optional"
                      placeholderTextColor="#94a3b8"
                      multiline
                      style={{
                        backgroundColor: "#f8fafc",
                        borderWidth: 1,
                        borderColor: "#dbe7ff",
                        borderRadius: 16,
                        padding: 12,
                        minHeight: 76,
                        color: "#111827",
                        fontWeight: "700",
                        textAlignVertical: "top",
                        marginBottom: 12,
                      }}
                    />

                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <Pressable
                        disabled={actionLoading}
                        onPress={() => reviewApplication(item, "approved")}
                        style={{
                          flex: 1,
                          backgroundColor: "#16a34a",
                          borderRadius: 14,
                          paddingVertical: 13,
                          alignItems: "center",
                          opacity: actionLoading ? 0.6 : 1,
                        }}
                      >
                        <Text style={{ color: "#fff", fontWeight: "900" }}>
                          Approve
                        </Text>
                      </Pressable>

                      <Pressable
                        disabled={actionLoading}
                        onPress={() => reviewApplication(item, "rejected")}
                        style={{
                          flex: 1,
                          backgroundColor: "#dc2626",
                          borderRadius: 14,
                          paddingVertical: 13,
                          alignItems: "center",
                          opacity: actionLoading ? 0.6 : 1,
                        }}
                      >
                        <Text style={{ color: "#fff", fontWeight: "900" }}>
                          Reject
                        </Text>
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <View
                    style={{
                      backgroundColor: "#f8fafc",
                      borderWidth: 1,
                      borderColor: "#e2e8f0",
                      borderRadius: 16,
                      padding: 12,
                    }}
                  >
                    <Text style={{ color: "#111827", fontWeight: "900" }}>
                      Manager Note
                    </Text>

                    <Text
                      style={{
                        color: "#64748b",
                        marginTop: 5,
                        fontWeight: "700",
                        lineHeight: 20,
                      }}
                    >
                      {item.manager_note || "No note saved."}
                    </Text>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}