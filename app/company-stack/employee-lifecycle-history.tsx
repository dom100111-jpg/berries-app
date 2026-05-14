import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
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

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type LogRow = {
  id: string;
  company_id: string;
  company_member_id: string;
  target_user_id: string;
  action_type: string;
  old_role?: string | null;
  new_role?: string | null;
  old_status?: string | null;
  new_status?: string | null;
  note?: string | null;
  performed_by_user_id: string;
  created_at: string;
};

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "#fff",
        borderRadius: 24,
        padding: 20,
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

function Badge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "green" | "yellow" | "red" | "blue" | "dark";
}) {
  const colors =
    tone === "green"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : tone === "yellow"
      ? { bg: "#fffbeb", border: "#fcd34d", text: "#b45309" }
      : tone === "red"
      ? { bg: "#fef2f2", border: "#fca5a5", text: "#b91c1c" }
      : tone === "blue"
      ? { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" }
      : tone === "dark"
      ? { bg: "#081534", border: "#081534", text: "#ffffff" }
      : { bg: "#fff", border: "#d1d5db", text: "#111827" };

  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color: colors.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function actionTone(action: string): "neutral" | "green" | "yellow" | "red" | "blue" {
  const a = String(action || "").toLowerCase();
  if (a === "promoted") return "blue";
  if (a === "suspended") return "yellow";
  if (a === "reactivated") return "green";
  if (a === "fired") return "red";
  return "neutral";
}

export default function EmployeeLifecycleHistoryScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewerMembership, setViewerMembership] = useState<CompanyMemberRow | null>(null);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [errorText, setErrorText] = useState("");

  const canView =
    !!viewerMembership?.role &&
    ["ceo", "director", "admin", "hr", "manager"].includes(
      viewerMembership.role.toLowerCase()
    );

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(authError.message);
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

      const { data: myMembership, error: myMembershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (myMembershipError || !myMembership) {
        setErrorText(myMembershipError?.message || "No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setViewerMembership(myMembership);

      const { data: logsData, error: logsError } = await supabase
        .from("company_member_logs")
        .select(
          "id, company_id, company_member_id, target_user_id, action_type, old_role, new_role, old_status, new_status, note, performed_by_user_id, created_at"
        )
        .eq("company_id", myMembership.company_id)
        .order("created_at", { ascending: false });

      if (logsError) {
        setErrorText(logsError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeLogs = (logsData ?? []) as LogRow[];
      setLogs(safeLogs);

      const allUserIds = [
        ...new Set(
          safeLogs.flatMap((log) => [log.target_user_id, log.performed_by_user_id]).filter(Boolean)
        ),
      ];

      if (allUserIds.length > 0) {
        const { data: profilesData, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", allUserIds);

        if (profilesError) {
          setErrorText(profilesError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const map: Record<string, ProfileRow> = {};
        for (const row of (profilesData ?? []) as ProfileRow[]) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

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

  const groupedCount = useMemo(() => logs.length, [logs]);

  if (!loading && !canView) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Text
            style={{
              fontSize: 20,
              fontWeight: "900",
              color: "#111827",
              marginBottom: 10,
              textAlign: "center",
            }}
          >
            Access restricted
          </Text>
          <Text
            style={{
              fontSize: 16,
              lineHeight: 24,
              color: "#6b7280",
              textAlign: "center",
              marginBottom: 16,
            }}
          >
            You do not have permission to view lifecycle history.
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
          Lifecycle History
        </Text>

        <Text
          style={{
            fontSize: 16,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 16,
          }}
        >
          Audit trail for employee promotions, suspensions, reactivations, and firing.
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading lifecycle history...
            </Text>
          </View>
        ) : (
          <>
            <Card title={`Lifecycle Events (${groupedCount})`}>
              {logs.length === 0 ? (
                <Text style={{ fontSize: 16, color: "#6b7280" }}>
                  No lifecycle history found.
                </Text>
              ) : (
                logs.map((log, index) => {
                  const targetName =
                    profilesById[log.target_user_id]?.full_name || "Unknown employee";
                  const actorName =
                    profilesById[log.performed_by_user_id]?.full_name || "Unknown manager";

                  return (
                    <View
                      key={log.id}
                      style={{
                        paddingVertical: 12,
                        borderBottomWidth: index === logs.length - 1 ? 0 : 1,
                        borderBottomColor: "#eef2f7",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 17,
                          fontWeight: "800",
                          color: "#111827",
                        }}
                      >
                        {targetName}
                      </Text>

                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          marginTop: 8,
                          marginBottom: 4,
                        }}
                      >
                        <Badge label={log.action_type} tone={actionTone(log.action_type)} />
                        {log.new_role ? <Badge label={`role: ${log.new_role}`} tone="blue" /> : null}
                        {log.new_status ? (
                          <Badge label={`status: ${log.new_status}`} tone="neutral" />
                        ) : null}
                      </View>

                      <Text style={{ fontSize: 14, color: "#374151", marginTop: 2 }}>
                        Done by: {actorName}
                      </Text>

                      {!!log.old_role && (
                        <Text style={{ fontSize: 14, color: "#374151", marginTop: 2 }}>
                          Old Role: {log.old_role}
                        </Text>
                      )}

                      {!!log.new_role && (
                        <Text style={{ fontSize: 14, color: "#374151", marginTop: 2 }}>
                          New Role: {log.new_role}
                        </Text>
                      )}

                      {!!log.old_status && (
                        <Text style={{ fontSize: 14, color: "#374151", marginTop: 2 }}>
                          Old Status: {log.old_status}
                        </Text>
                      )}

                      {!!log.new_status && (
                        <Text style={{ fontSize: 14, color: "#374151", marginTop: 2 }}>
                          New Status: {log.new_status}
                        </Text>
                      )}

                      {!!log.note && (
                        <Text style={{ fontSize: 14, color: "#374151", marginTop: 2 }}>
                          Note: {log.note}
                        </Text>
                      )}

                      <Text style={{ fontSize: 12, color: "#6b7280", marginTop: 6 }}>
                        {new Date(log.created_at).toLocaleString()}
                      </Text>
                    </View>
                  );
                })
              )}
            </Card>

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
                <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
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