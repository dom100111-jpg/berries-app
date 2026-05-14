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

type UnifiedRequestRow = {
  source: "clock" | "general";
  id: string;
  title: string;
  request_type: string;
  status: string;
  reason?: string | null;
  date?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  manager_note?: string | null;
  created_at?: string | null;
};

function formatType(type: string) {
  return String(type || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function statusColor(status: string) {
  if (status === "approved") return "#166534";
  if (status === "rejected") return "#b91c1c";
  return "#b45309";
}

export default function ManagerRequestsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [member, setMember] = useState<CompanyMemberRow | null>(null);
  const [requests, setRequests] = useState<UnifiedRequestRow[]>([]);
  const [openRequestId, setOpenRequestId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [errorText, setErrorText] = useState("");

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id;
      if (!uid) {
        router.replace("/auth/login");
        return;
      }

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!memberRow) throw new Error("No active company membership found.");

      setMember(memberRow as CompanyMemberRow);

      const { data: clockRows, error: clockError } = await supabase
        .from("work_requests")
        .select("*")
        .eq("assigned_to_user_id", uid)
        .order("created_at", { ascending: false });

      if (clockError) throw clockError;

      const { data: generalRows, error: generalError } = await supabase
        .from("work_general_requests")
        .select("*")
        .eq("assigned_to_user_id", uid)
        .order("created_at", { ascending: false });

      if (generalError) throw generalError;

      const clockRequests: UnifiedRequestRow[] = (clockRows || []).map((r: any) => ({
        source: "clock",
        id: r.id,
        title: r.title || formatType(r.request_type),
        request_type: r.request_type,
        status: r.request_status || "pending",
        reason: r.reason,
        date: r.request_date,
        manager_note: r.review_note,
        created_at: r.created_at,
      }));

      const generalRequests: UnifiedRequestRow[] = (generalRows || []).map((r: any) => ({
        source: "general",
        id: r.id,
        title: r.request_type,
        request_type: r.request_type,
        status: r.status || "pending",
        reason: r.reason,
        start_date: r.start_date,
        end_date: r.end_date,
        manager_note: r.manager_note,
        created_at: r.created_at,
      }));

      const merged = [...clockRequests, ...generalRequests].sort((a, b) => {
        return String(b.created_at || "").localeCompare(String(a.created_at || ""));
      });

      setRequests(merged);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load manager requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const reviewRequest = async (
    request: UnifiedRequestRow,
    nextStatus: "approved" | "rejected"
  ) => {
    try {
      if (!member) return;

      setWorkingId(request.id);

      if (request.source === "clock") {
        const { error } = await supabase
          .from("work_requests")
          .update({
            request_status: nextStatus,
            review_note: reviewNote.trim() || null,
            reviewed_by: member.user_id,
            reviewed_at: new Date().toISOString(),
          })
          .eq("id", request.id)
          .eq("assigned_to_user_id", member.user_id);

        if (error) throw error;

        if (nextStatus === "approved") {
          await supabase.rpc("apply_approved_work_request", {
            p_request_id: request.id,
          });
        }
      } else {
        const { error } = await supabase
          .from("work_general_requests")
          .update({
            status: nextStatus,
            manager_note: reviewNote.trim() || null,
            reviewed_by_user_id: member.user_id,
            reviewed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", request.id)
          .eq("assigned_to_user_id", member.user_id);

        if (error) throw error;
      }

      Alert.alert(
        nextStatus === "approved" ? "Approved" : "Rejected",
        `Request was ${nextStatus}.`
      );

      setReviewNote("");
      setOpenRequestId(null);
      await loadData();
    } catch (err: any) {
      Alert.alert("Review failed", err?.message || "Could not update request.");
    } finally {
      setWorkingId(null);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>Loading assigned requests...</Text>
        </View>
      </SafeAreaView>
    );
  }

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
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28 }}
      >
        <Pressable onPress={() => router.back()} style={{ marginBottom: 14 }}>
          <Text style={{ fontWeight: "900", color: "#081534" }}>‹ Back</Text>
        </Pressable>

        <View
          style={{
            backgroundColor: "rgba(90,141,238,0.12)",
            borderRadius: 24,
            padding: 16,
            borderWidth: 1,
            borderColor: "#c9dcff",
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "#081534", fontSize: 24, fontWeight: "900" }}>
            Manager Review
          </Text>
          <Text style={{ color: "#64748b", fontSize: 13, fontWeight: "700", marginTop: 6 }}>
            Clock requests and general requests assigned to you.
          </Text>
        </View>

        {!!errorText && (
          <View style={{ backgroundColor: "#fef2f2", padding: 14, borderRadius: 18 }}>
            <Text style={{ color: "#b91c1c", fontWeight: "900" }}>Error</Text>
            <Text style={{ color: "#7f1d1d" }}>{errorText}</Text>
          </View>
        )}

        <Text style={{ color: "#64748b", fontWeight: "900", marginBottom: 8 }}>
          Requests ({requests.length})
        </Text>

        {requests.length === 0 ? (
          <View style={{ backgroundColor: "#fff", borderRadius: 18, padding: 18 }}>
            <Text style={{ color: "#64748b", fontWeight: "800" }}>
              No assigned requests yet.
            </Text>
          </View>
        ) : (
          requests.map((request, index) => {
            const open = openRequestId === request.id;
            const busy = workingId === request.id;

            return (
              <Pressable
                key={`${request.source}-${request.id}`}
                onPress={() => {
                  setOpenRequestId(open ? null : request.id);
                  setReviewNote(request.manager_note || "");
                }}
                style={{
                  backgroundColor: "#fff",
                  borderRadius: 18,
                  padding: 14,
                  marginBottom: 12,
                  borderWidth: 1,
                  borderColor: "#dbe7ff",
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: "900", color: "#081534" }}>
                  {request.title}
                </Text>

                <Text
                  style={{
                    marginTop: 3,
                    fontSize: 12,
                    fontWeight: "900",
                    color: statusColor(request.status),
                    textTransform: "capitalize",
                  }}
                >
                  {request.status}
                </Text>

                <Text style={{ color: "#64748b", fontSize: 12, fontWeight: "700", marginTop: 2 }}>
                  {request.source === "clock" ? "Clock Request" : "General Request"}
                </Text>

                {open && (
                  <View style={{ marginTop: 10 }}>
                    <Text style={detailTextStyle}>
                      Type: {formatType(request.request_type)}
                    </Text>

                    {!!request.date && (
                      <Text style={detailTextStyle}>Date: {request.date}</Text>
                    )}

                    {!!request.start_date && (
                      <Text style={detailTextStyle}>
                        Dates: {request.start_date}
                        {request.end_date ? ` → ${request.end_date}` : ""}
                      </Text>
                    )}

                    <Text style={detailTextStyle}>
                      Reason: {request.reason || "No reason"}
                    </Text>

                    <TextInput
                      value={reviewNote}
                      onChangeText={setReviewNote}
                      placeholder="Manager note..."
                      multiline
                      textAlignVertical="top"
                      style={{
                        minHeight: 90,
                        backgroundColor: "#ffffff",
                        borderWidth: 1,
                        borderColor: "#c9dcff",
                        borderRadius: 14,
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        color: "#081534",
                        fontWeight: "700",
                        marginTop: 10,
                      }}
                    />

                    {request.status === "pending" ? (
                      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                        <Pressable
                          onPress={() => reviewRequest(request, "approved")}
                          disabled={busy}
                          style={{
                            flex: 1,
                            backgroundColor: "#ecfdf5",
                            borderWidth: 1,
                            borderColor: "#86efac",
                            borderRadius: 14,
                            minHeight: 44,
                            alignItems: "center",
                            justifyContent: "center",
                            opacity: busy ? 0.6 : 1,
                          }}
                        >
                          {busy ? (
                            <ActivityIndicator />
                          ) : (
                            <Text style={{ color: "#166534", fontWeight: "900" }}>Approve</Text>
                          )}
                        </Pressable>

                        <Pressable
                          onPress={() => reviewRequest(request, "rejected")}
                          disabled={busy}
                          style={{
                            flex: 1,
                            backgroundColor: "#fef2f2",
                            borderWidth: 1,
                            borderColor: "#fecaca",
                            borderRadius: 14,
                            minHeight: 44,
                            alignItems: "center",
                            justifyContent: "center",
                            opacity: busy ? 0.6 : 1,
                          }}
                        >
                          {busy ? (
                            <ActivityIndicator />
                          ) : (
                            <Text style={{ color: "#b91c1c", fontWeight: "900" }}>Reject</Text>
                          )}
                        </Pressable>
                      </View>
                    ) : (
                      <Text style={{ ...detailTextStyle, color: "#64748b" }}>
                        Already reviewed.
                      </Text>
                    )}
                  </View>
                )}
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const detailTextStyle = {
  color: "#475569",
  fontSize: 12,
  fontWeight: "700" as const,
  marginTop: 3,
  lineHeight: 18,
};