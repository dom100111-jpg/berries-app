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
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type CompanyRow = {
  id: string;
  name: string | null;
  code: string | null;
};

type CompanyEmployeeInviteRow = {
  id: string;
  company_id: string;
  full_name: string;
  city: string | null;
  note: string | null;
  intended_role: string;
  invite_status: string;
  invited_email: string | null;
  invited_phone: string | null;
  linked_user_id: string | null;
  invited_by: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
};

function SectionCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "#ffffff",
        borderRadius: 24,
        padding: 18,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 16,
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#0f172a",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function InfoPill({
  text,
  bg,
  color,
}: {
  text: string;
  bg: string;
  color: string;
}) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        backgroundColor: bg,
      }}
    >
      <Text
        style={{
          color,
          fontSize: 12,
          fontWeight: "900",
          textTransform: "capitalize",
        }}
      >
        {text}
      </Text>
    </View>
  );
}

export default function InvitedEmployeesScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewerMember, setViewerMember] = useState<CompanyMemberRow | null>(null);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [invites, setInvites] = useState<CompanyEmployeeInviteRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const canManage = (role: string) => {
    const r = role.toLowerCase();
    return ["ceo", "director", "admin", "owner", "hr", "payroll_admin"].includes(r);
  };

  const getStatusStyle = (status: string) => {
    const s = (status || "").toLowerCase();

    if (s === "approved") return { bg: "#dcfce7", color: "#166534" };
    if (s === "claimed") return { bg: "#dbeafe", color: "#1d4ed8" };
    if (s === "rejected") return { bg: "#fee2e2", color: "#b91c1c" };
    if (s === "cancelled") return { bg: "#e5e7eb", color: "#374151" };
    return { bg: "#fef3c7", color: "#92400e" };
  };

  const formatDateTime = (value: string | null) => {
    if (!value) return "--";
    try {
      return new Date(value).toLocaleString();
    } catch {
      return value;
    }
  };

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user?.id;

      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) {
        setErrorText(`Membership error: ${memberError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!memberRow) {
        setErrorText("No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!canManage(memberRow.role || "")) {
        setErrorText("Only CEO / Admin / HR can view invited employees.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setViewerMember(memberRow);

      const { data: companyRow, error: companyError } = await supabase
        .from("companies")
        .select("id, name, code")
        .eq("id", memberRow.company_id)
        .limit(1)
        .maybeSingle();

      if (companyError) {
        setErrorText(`Company error: ${companyError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompany(companyRow ?? null);

      const { data: inviteRows, error: invitesError } = await supabase
        .from("company_employee_invites")
        .select(
          "id, company_id, full_name, city, note, intended_role, invite_status, invited_email, invited_phone, linked_user_id, invited_by, approved_by, created_at, updated_at"
        )
        .eq("company_id", memberRow.company_id)
        .order("created_at", { ascending: false });

      if (invitesError) {
        setErrorText(`Invites error: ${invitesError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setInvites((inviteRows ?? []) as CompanyEmployeeInviteRow[]);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const updateInviteStatus = async (inviteId: string, nextStatus: string) => {
    try {
      const { error } = await supabase
        .from("company_employee_invites")
        .update({
          invite_status: nextStatus,
          approved_by: viewerMember?.user_id || null,
        })
        .eq("id", inviteId);

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      Alert.alert("Updated", `Invite marked as ${nextStatus}.`);
      await loadData();
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update invite.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/employees");
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 16,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "#fff",
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
        </Pressable>

        <Text
          style={{
            fontSize: 34,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Invited Employees
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          View and manage people who were pre-registered before full onboarding.
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading invited employees...
            </Text>
          </View>
        ) : (
          <>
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
                  fontSize: 13,
                  fontWeight: "800",
                  marginBottom: 10,
                  letterSpacing: 0.6,
                }}
              >
                COMPANY INVITES
              </Text>

              <Text
                style={{
                  color: "#fff",
                  fontSize: 28,
                  fontWeight: "900",
                  marginBottom: 8,
                }}
              >
                {company?.name || "Company"}
              </Text>

              <Text style={{ color: "#dbeafe", fontSize: 15, lineHeight: 24 }}>
                Company Code: {company?.code || "None"}
              </Text>

              <Text style={{ color: "#dbeafe", fontSize: 14, lineHeight: 22, marginTop: 8 }}>
                Invites: {invites.length}
              </Text>
            </View>

            <SectionCard title={`Invited Employees (${invites.length})`}>
              {invites.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No invited employees yet.
                </Text>
              ) : (
                invites.map((invite, index) => {
                  const statusStyle = getStatusStyle(invite.invite_status);

                  return (
                    <View
                      key={invite.id}
                      style={{
                        paddingVertical: 14,
                        borderBottomWidth: index === invites.length - 1 ? 0 : 1,
                        borderBottomColor: "#eef2f7",
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          marginBottom: 8,
                        }}
                      >
                        <View style={{ flex: 1, paddingRight: 10 }}>
                          <Text
                            style={{
                              fontSize: 20,
                              fontWeight: "900",
                              color: "#111827",
                              marginBottom: 6,
                            }}
                          >
                            {invite.full_name}
                          </Text>

                          <Text style={{ color: "#374151", lineHeight: 22 }}>
                            Intended Role: {invite.intended_role}
                          </Text>

                          {!!invite.city && (
                            <Text style={{ color: "#374151", lineHeight: 22 }}>
                              City: {invite.city}
                            </Text>
                          )}

                          {!!invite.invited_email && (
                            <Text style={{ color: "#374151", lineHeight: 22 }}>
                              Email: {invite.invited_email}
                            </Text>
                          )}

                          {!!invite.invited_phone && (
                            <Text style={{ color: "#374151", lineHeight: 22 }}>
                              Phone: {invite.invited_phone}
                            </Text>
                          )}

                          {!!invite.note && (
                            <Text style={{ color: "#374151", lineHeight: 22 }}>
                              Note: {invite.note}
                            </Text>
                          )}

                          <Text style={{ color: "#6b7280", lineHeight: 22, marginTop: 4 }}>
                            Created: {formatDateTime(invite.created_at)}
                          </Text>

                          <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                            Invite ID: {invite.id}
                          </Text>

                          {!!invite.linked_user_id && (
                            <Text style={{ color: "#6b7280", lineHeight: 22 }}>
                              Linked User: {invite.linked_user_id}
                            </Text>
                          )}
                        </View>

                        <InfoPill
                          text={invite.invite_status}
                          bg={statusStyle.bg}
                          color={statusStyle.color}
                        />
                      </View>

                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          marginTop: 8,
                        }}
                      >
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: "/company-stack/edit-employee-profile",
                              params: {
                                userId: invite.linked_user_id || "",
                                companyId: invite.company_id,
                              },
                            })
                          }
                          disabled={!invite.linked_user_id}
                          style={{
                            marginRight: 10,
                            marginBottom: 10,
                            backgroundColor: invite.linked_user_id ? "#081534" : "#cbd5e1",
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            borderRadius: 14,
                          }}
                        >
                          <Text style={{ color: "#fff", fontWeight: "800" }}>
                            Edit Linked Profile
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => updateInviteStatus(invite.id, "claimed")}
                          style={{
                            marginRight: 10,
                            marginBottom: 10,
                            backgroundColor: "#2563eb",
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            borderRadius: 14,
                          }}
                        >
                          <Text style={{ color: "#fff", fontWeight: "800" }}>
                            Mark Claimed
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => updateInviteStatus(invite.id, "approved")}
                          style={{
                            marginRight: 10,
                            marginBottom: 10,
                            backgroundColor: "#16a34a",
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            borderRadius: 14,
                          }}
                        >
                          <Text style={{ color: "#fff", fontWeight: "800" }}>
                            Mark Approved
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => updateInviteStatus(invite.id, "rejected")}
                          style={{
                            marginRight: 10,
                            marginBottom: 10,
                            backgroundColor: "#ef4444",
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            borderRadius: 14,
                          }}
                        >
                          <Text style={{ color: "#fff", fontWeight: "800" }}>
                            Reject
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </SectionCard>

            {!!errorText && (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  backgroundColor: "#fef2f2",
                  borderRadius: 24,
                  padding: 20,
                }}
              >
                <Text
                  style={{
                    color: "#b91c1c",
                    fontWeight: "900",
                    marginBottom: 6,
                  }}
                >
                  Error
                </Text>
                <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
                  {errorText}
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}