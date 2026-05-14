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

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type JoinRequestRow = {
  id: string;
  company_id: string;
  user_id: string;
  company_code: string | null;
  status: string;
  review_note: string | null;
  created_at?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type PendingRequestCardRow = JoinRequestRow & {
  requester_name: string;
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

function RoleChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 999,
        backgroundColor: active ? "#081534" : "#f8fafc",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#d1d5db",
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color: active ? "#ffffff" : "#334155",
          fontWeight: "800",
          fontSize: 13,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </Pressable>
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

export default function PendingRequestsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actingRequestId, setActingRequestId] = useState<string | null>(null);

  const [companyMember, setCompanyMember] = useState<CompanyMemberRow | null>(null);
  const [requests, setRequests] = useState<PendingRequestCardRow[]>([]);
  const [roleSelections, setRoleSelections] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [errorText, setErrorText] = useState("");

  const allowedRoles = ["director", "manager", "staff", "hr", "payroll_admin"];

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
        setErrorText("No active company membership found for this user.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const role = (memberRow.role || "").toLowerCase();

      if (!["ceo", "director", "admin", "owner", "hr", "payroll_admin"].includes(role)) {
        setCompanyMember(memberRow);
        setErrorText("You do not have permission to review join requests.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompanyMember(memberRow);

      const { data: requestRows, error: requestsError } = await supabase
        .from("company_join_requests")
        .select("id, company_id, user_id, company_code, status, review_note, created_at")
        .eq("company_id", memberRow.company_id)
        .eq("status", "pending")
        .order("created_at", { ascending: true });

      if (requestsError) {
        setErrorText(`Requests error: ${requestsError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const pendingRows = (requestRows ?? []) as JoinRequestRow[];

      const userIds = [...new Set(pendingRows.map((row) => row.user_id).filter(Boolean))];

      let profilesMap: Record<string, string> = {};

      if (userIds.length > 0) {
        const { data: profileRows, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", userIds);

        if (profilesError) {
          setErrorText(`Profiles error: ${profilesError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        profilesMap = (profileRows ?? []).reduce((acc: Record<string, string>, row: ProfileRow) => {
          acc[row.id] = row.full_name?.trim() || "Unknown User";
          return acc;
        }, {});
      }

      const mergedRows: PendingRequestCardRow[] = pendingRows.map((row) => ({
        ...row,
        requester_name: profilesMap[row.user_id] || "Unknown User",
      }));

      setRequests(mergedRows);

      const initialRoleSelections: Record<string, string> = {};
      mergedRows.forEach((row) => {
        initialRoleSelections[row.id] = roleSelections[row.id] || "staff";
      });
      setRoleSelections(initialRoleSelections);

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

  const approveRequest = async (requestId: string) => {
    try {
      setActingRequestId(requestId);

      const selectedRole = roleSelections[requestId] || "staff";
      const note = reviewNotes[requestId] || null;

      const { data, error } = await supabase.rpc("approve_company_join_request", {
        p_request_id: requestId,
        p_role: selectedRole,
        p_review_note: note,
      });

      if (error) {
        setActingRequestId(null);
        Alert.alert("Approval failed", error.message);
        return;
      }

      setActingRequestId(null);
      Alert.alert("Approved", `Request approved as ${selectedRole}.`);
      await loadData();
    } catch (err: any) {
      setActingRequestId(null);
      Alert.alert("Approval error", err?.message || "Could not approve request.");
    }
  };

  const rejectRequest = async (requestId: string) => {
    try {
      setActingRequestId(requestId);

      const note = reviewNotes[requestId] || null;

      const { data, error } = await supabase.rpc("reject_company_join_request", {
        p_request_id: requestId,
        p_review_note: note,
      });

      if (error) {
        setActingRequestId(null);
        Alert.alert("Reject failed", error.message);
        return;
      }

      setActingRequestId(null);
      Alert.alert("Rejected", "Join request has been rejected.");
      await loadData();
    } catch (err: any) {
      setActingRequestId(null);
      Alert.alert("Reject error", err?.message || "Could not reject request.");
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
            else router.replace("/company/company");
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
          Pending Requests
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Review company join requests and decide who can enter the company.
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading requests...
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
                APPROVAL BOARD
              </Text>

              <Text
                style={{
                  color: "#fff",
                  fontSize: 26,
                  fontWeight: "900",
                  marginBottom: 8,
                }}
              >
                {requests.length} Pending Request{requests.length === 1 ? "" : "s"}
              </Text>

              <Text
                style={{
                  color: "#dbeafe",
                  fontSize: 14,
                  lineHeight: 22,
                }}
              >
                Company role: {companyMember?.role || "Unknown"}
              </Text>
            </View>

            <SectionCard title={`Requests (${requests.length})`}>
              {requests.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No pending requests right now.
                </Text>
              ) : (
                requests.map((request, index) => {
                  const currentRole = roleSelections[request.id] || "staff";
                  const currentNote = reviewNotes[request.id] || "";
                  const isBusy = actingRequestId === request.id;

                  return (
                    <View
                      key={request.id}
                      style={{
                        paddingBottom: 18,
                        marginBottom: index === requests.length - 1 ? 0 : 18,
                        borderBottomWidth: index === requests.length - 1 ? 0 : 1,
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
                        <View style={{ flex: 1, paddingRight: 12 }}>
                          <Text
                            style={{
                              fontSize: 19,
                              fontWeight: "900",
                              color: "#111827",
                              marginBottom: 6,
                            }}
                          >
                            {request.requester_name}
                          </Text>

                          <Text style={{ color: "#475569", lineHeight: 22 }}>
                            User ID: {request.user_id}
                          </Text>

                          <Text style={{ color: "#475569", lineHeight: 22 }}>
                            Company Code: {request.company_code || "None"}
                          </Text>

                          <Text style={{ color: "#475569", lineHeight: 22 }}>
                            Requested: {request.created_at || "Unknown"}
                          </Text>
                        </View>

                        <InfoPill
                          text={request.status}
                          bg="#fef3c7"
                          color="#92400e"
                        />
                      </View>

                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "800",
                          color: "#111827",
                          marginTop: 10,
                          marginBottom: 8,
                        }}
                      >
                        Approve As
                      </Text>

                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          marginBottom: 10,
                        }}
                      >
                        {allowedRoles.map((role) => (
                          <RoleChip
                            key={`${request.id}-${role}`}
                            label={role}
                            active={currentRole === role}
                            onPress={() =>
                              setRoleSelections((prev) => ({
                                ...prev,
                                [request.id]: role,
                              }))
                            }
                          />
                        ))}
                      </View>

                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "800",
                          color: "#111827",
                          marginBottom: 8,
                        }}
                      >
                        Review Note
                      </Text>

                      <TextInput
                        value={currentNote}
                        onChangeText={(text) =>
                          setReviewNotes((prev) => ({
                            ...prev,
                            [request.id]: text,
                          }))
                        }
                        placeholder="Optional note"
                        placeholderTextColor="#9ca3af"
                        multiline
                        style={{
                          borderWidth: 1,
                          borderColor: "#d1d5db",
                          borderRadius: 16,
                          paddingHorizontal: 14,
                          paddingVertical: 14,
                          minHeight: 90,
                          backgroundColor: "#fff",
                          fontSize: 15,
                          color: "#111827",
                          textAlignVertical: "top",
                          marginBottom: 12,
                        }}
                      />

                      <View style={{ flexDirection: "row", gap: 10 }}>
                        <Pressable
                          onPress={() => approveRequest(request.id)}
                          disabled={isBusy}
                          style={{
                            flex: 1,
                            backgroundColor: "#16a34a",
                            borderRadius: 18,
                            paddingVertical: 15,
                            alignItems: "center",
                            opacity: isBusy ? 0.7 : 1,
                          }}
                        >
                          {isBusy ? (
                            <ActivityIndicator color="#fff" />
                          ) : (
                            <Text
                              style={{
                                color: "#fff",
                                fontWeight: "900",
                                fontSize: 15,
                              }}
                            >
                              Approve
                            </Text>
                          )}
                        </Pressable>

                        <Pressable
                          onPress={() => rejectRequest(request.id)}
                          disabled={isBusy}
                          style={{
                            flex: 1,
                            backgroundColor: "#ef4444",
                            borderRadius: 18,
                            paddingVertical: 15,
                            alignItems: "center",
                            opacity: isBusy ? 0.7 : 1,
                          }}
                        >
                          {isBusy ? (
                            <ActivityIndicator color="#fff" />
                          ) : (
                            <Text
                              style={{
                                color: "#fff",
                                fontWeight: "900",
                                fontSize: 15,
                              }}
                            >
                              Reject
                            </Text>
                          )}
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