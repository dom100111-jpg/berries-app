import { supabase } from "../../src/lib/supabase";
import {
  canAccessCompanyModule,
  canAccessUnit,
} from "../../src/lib/permissions";
import { router, useLocalSearchParams } from "expo-router";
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

type UnitMemberRow = {
  id: string;
  user_id: string;
  assignment_role?: string | null;
  assignment_type?: string | null;
  member_status?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type AttendanceRow = {
  id: string;
  user_id: string;
  company_id?: string | null;
  clock_in_at?: string | null;
  clock_out_at?: string | null;
  status?: string | null;
  created_at?: string | null;
};

function initials(name: string) {
  return name
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function statusColor(status?: string | null) {
  const safe = String(status || "").toLowerCase();

  if (safe.includes("clocked") || safe.includes("present")) {
    return { bg: "#dcfce7", text: "#166534", border: "#86efac" };
  }

  if (safe.includes("late")) {
    return { bg: "#fef3c7", text: "#92400e", border: "#fcd34d" };
  }

  if (safe.includes("absent")) {
    return { bg: "#fee2e2", text: "#991b1b", border: "#fca5a5" };
  }

  return { bg: "#eff6ff", text: "#1d4ed8", border: "#bfdbfe" };
}

export default function UnitAttendanceScreen() {
  const params = useLocalSearchParams<{
    unitId?: string | string[];
    unitName?: string | string[];
  }>();

  const unitId = Array.isArray(params.unitId) ? params.unitId[0] : params.unitId;
  const unitName = Array.isArray(params.unitName)
    ? params.unitName[0]
    : params.unitName;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [hasAccess, setHasAccess] = useState(false);

  const [members, setMembers] = useState<UnitMemberRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ProfileRow>>({});
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);

  const todayText = useMemo(() => {
    return new Date().toLocaleDateString();
  }, []);

  const loadData = async () => {
    try {
      setErrorText("");

      if (!unitId) {
        setErrorText("Missing unit.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user.id;

      const { data: member, error: memberError } = await supabase
        .from("company_members")
        .select("company_id")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError || !member?.company_id) {
        setErrorText(memberError?.message || "No active company found.");
        setHasAccess(false);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const allowedModule = await canAccessCompanyModule(
        "attendance",
        "view",
        member.company_id
      );

      const allowedUnit = await canAccessUnit(
        String(unitId),
        "attendance",
        member.company_id
      );

      const allowed = allowedModule && allowedUnit;
      setHasAccess(allowed);

      if (!allowed) {
        setErrorText("No permission for attendance.");
        setMembers([]);
        setProfiles({});
        setAttendance([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: unitMembers, error: membersError } = await supabase
        .from("company_unit_members")
        .select("id, user_id, assignment_role, assignment_type, member_status")
        .eq("unit_id", unitId)
        .eq("member_status", "active");

      if (membersError) throw membersError;

      const safeMembers = (unitMembers || []) as UnitMemberRow[];
      setMembers(safeMembers);

      const userIds = safeMembers.map((m) => m.user_id).filter(Boolean);

      if (userIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", userIds);

        const profileMap: Record<string, ProfileRow> = {};
        (profileRows || []).forEach((p: any) => {
          profileMap[p.id] = p;
        });
        setProfiles(profileMap);

        const start = new Date();
        start.setHours(0, 0, 0, 0);

        const { data: attendanceRows } = await supabase
          .from("work_attendance_sessions")
          .select("*")
          .in("user_id", userIds)
          .gte("created_at", start.toISOString())
          .order("created_at", { ascending: false });

        setAttendance((attendanceRows || []) as AttendanceRow[]);
      } else {
        setProfiles({});
        setAttendance([]);
      }
    } catch (err: any) {
      setErrorText(err?.message || "Could not load attendance.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [unitId]);

  const latestByUser = useMemo(() => {
    const map: Record<string, AttendanceRow> = {};
    attendance.forEach((row) => {
      if (!map[row.user_id]) map[row.user_id] = row;
    });
    return map;
  }, [attendance]);

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
            Loading...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!hasAccess) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 24 }}>
          <Text style={{ fontSize: 20, fontWeight: "900", color: "#081534" }}>
            Access Restricted
          </Text>
          <Text style={{ marginTop: 8, color: "#64748b", textAlign: "center", fontWeight: "700" }}>
            {errorText || "You do not have permission to view attendance."}
          </Text>

          <Pressable
            onPress={() => router.back()}
            style={{
              marginTop: 18,
              backgroundColor: "#081534",
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderRadius: 16,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900" }}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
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
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
          <Pressable
            onPress={() => router.back()}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: "#fff",
              borderWidth: 1,
              borderColor: "#c9dcff",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 10,
            }}
          >
            <Text style={{ fontSize: 24, fontWeight: "900", color: "#081534" }}>‹</Text>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={{ color: "#3556a8", fontSize: 11, fontWeight: "900" }}>
              UNIT ATTENDANCE
            </Text>
            <Text style={{ color: "#081534", fontSize: 24, fontWeight: "900" }}>
              {unitName || "Unit"}
            </Text>
          </View>
        </View>

        <View
          style={{
            backgroundColor: "rgba(255,255,255,0.82)",
            borderRadius: 24,
            padding: 16,
            borderWidth: 1,
            borderColor: "#c9dcff",
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "#64748b", fontWeight: "900", fontSize: 12 }}>
            TODAY
          </Text>
          <Text style={{ color: "#081534", fontWeight: "900", fontSize: 22, marginTop: 4 }}>
            {todayText}
          </Text>

          <View style={{ flexDirection: "row", marginTop: 14 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#081534", fontWeight: "900", fontSize: 22 }}>
                {members.length}
              </Text>
              <Text style={{ color: "#64748b", fontWeight: "700" }}>Members</Text>
            </View>

            <View style={{ flex: 1 }}>
              <Text style={{ color: "#081534", fontWeight: "900", fontSize: 22 }}>
                {Object.keys(latestByUser).length}
              </Text>
              <Text style={{ color: "#64748b", fontWeight: "700" }}>Checked</Text>
            </View>
          </View>
        </View>

        <View
          style={{
            backgroundColor: "rgba(255,255,255,0.82)",
            borderRadius: 24,
            padding: 16,
            borderWidth: 1,
            borderColor: "#c9dcff",
          }}
        >
          <Text style={{ color: "#081534", fontSize: 16, fontWeight: "900", marginBottom: 10 }}>
            Members
          </Text>

          {members.length === 0 ? (
            <Text style={{ color: "#64748b", fontWeight: "700" }}>
              No members in this unit.
            </Text>
          ) : (
            members.map((member, index) => {
              const name = profiles[member.user_id]?.full_name || "User";
              const row = latestByUser[member.user_id];
              const status = row?.status || (row ? "present" : "not checked");
              const colors = statusColor(status);

              return (
                <View
                  key={member.id}
                  style={{
                    paddingVertical: 12,
                    borderBottomWidth: index === members.length - 1 ? 0 : 1,
                    borderBottomColor: "#d7e6fd",
                    flexDirection: "row",
                    alignItems: "center",
                  }}
                >
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      backgroundColor: "#e8f0ff",
                      alignItems: "center",
                      justifyContent: "center",
                      marginRight: 12,
                    }}
                  >
                    <Text style={{ color: "#3556a8", fontWeight: "900" }}>
                      {initials(name)}
                    </Text>
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={{ color: "#111827", fontWeight: "900", fontSize: 16 }}>
                      {name}
                    </Text>
                    <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 2 }}>
                      {member.assignment_role || member.assignment_type || "member"}
                    </Text>
                  </View>

                  <View
                    style={{
                      backgroundColor: colors.bg,
                      borderWidth: 1,
                      borderColor: colors.border,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 999,
                    }}
                  >
                    <Text style={{ color: colors.text, fontWeight: "900", fontSize: 11 }}>
                      {status}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {!!errorText ? (
          <View
            style={{
              marginTop: 14,
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 22,
              padding: 16,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900" }}>Error</Text>
            <Text style={{ color: "#7f1d1d", marginTop: 6 }}>{errorText}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}