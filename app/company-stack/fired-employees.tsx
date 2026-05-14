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
  city?: string | null;
  bio?: string | null;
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
  tone?: "neutral" | "red" | "blue" | "dark";
}) {
  const colors =
    tone === "red"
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

function roleTone(role: string): "neutral" | "dark" | "blue" {
  const r = String(role || "").toLowerCase();
  if (["ceo", "director", "admin"].includes(r)) return "dark";
  if (["manager", "hr", "payroll_admin"].includes(r)) return "blue";
  return "neutral";
}

export default function FiredEmployeesScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [members, setMembers] = useState<CompanyMemberRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [viewerMembership, setViewerMembership] = useState<CompanyMemberRow | null>(null);
  const [errorText, setErrorText] = useState("");

  const canView =
    !!viewerMembership?.role &&
    ["ceo", "director", "admin", "hr", "manager"].includes(
      viewerMembership.role.toLowerCase()
    );

  const firedMembers = useMemo(
    () => members.filter((m) => (m.member_status || "") === "fired"),
    [members]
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

      const { data: companyMembers, error: membersError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("company_id", myMembership.company_id)
        .eq("member_status", "fired")
        .order("created_at", { ascending: true });

      if (membersError) {
        setErrorText(membersError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembers = (companyMembers ?? []) as CompanyMemberRow[];
      setMembers(safeMembers);

      const userIds = [...new Set(safeMembers.map((m) => m.user_id).filter(Boolean))];

      if (userIds.length > 0) {
        const { data: profilesData, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name, city, bio")
          .in("id", userIds);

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
            You do not have permission to view fired employee history.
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
          Fired Employees
        </Text>

        <Text
          style={{
            fontSize: 16,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 16,
          }}
        >
          Historical record of employees whose company status is fired.
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading fired employee history...
            </Text>
          </View>
        ) : (
          <>
            <Card title={`Fired Employees (${firedMembers.length})`}>
              {firedMembers.length === 0 ? (
                <Text style={{ fontSize: 16, color: "#6b7280" }}>
                  No fired employees found.
                </Text>
              ) : (
                firedMembers.map((member, index) => {
                  const profile = profilesById[member.user_id];

                  return (
                    <View
                      key={member.id}
                      style={{
                        paddingVertical: 12,
                        borderBottomWidth: index === firedMembers.length - 1 ? 0 : 1,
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
                        {profile?.full_name || "Unnamed employee"}
                      </Text>

                      <View
                        style={{
                          flexDirection: "row",
                          flexWrap: "wrap",
                          marginTop: 8,
                          marginBottom: 4,
                        }}
                      >
                        <Badge label={member.role} tone={roleTone(member.role)} />
                        <Badge label="fired" tone="red" />
                      </View>

                      {!!profile?.city && (
                        <Text style={{ marginTop: 2, fontSize: 15, color: "#374151" }}>
                          City: {profile.city}
                        </Text>
                      )}

                      {!!profile?.bio && (
                        <Text style={{ marginTop: 2, fontSize: 15, color: "#374151" }}>
                          Bio: {profile.bio}
                        </Text>
                      )}

                      <Text selectable style={{ marginTop: 4, fontSize: 12, color: "#6b7280" }}>
                        User ID: {member.user_id}
                      </Text>

                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/company-stack/edit-employee-profile",
                            params: {
                              userId: member.user_id,
                              companyId: member.company_id,
                            },
                          })
                        }
                        style={{
                          marginTop: 10,
                          alignSelf: "flex-start",
                          backgroundColor: "#fff",
                          borderWidth: 1,
                          borderColor: "#d1d5db",
                          paddingHorizontal: 14,
                          paddingVertical: 10,
                          borderRadius: 14,
                        }}
                      >
                        <Text style={{ color: "#111827", fontWeight: "800" }}>
                          View Profile
                        </Text>
                      </Pressable>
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