import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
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

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type RelationshipType = "direct" | "dotted" | "project" | "acting" | "escalation";

type ReportingRow = {
  id: string;
  company_id: string;
  employee_user_id: string;
  manager_user_id: string;
  unit_id: string | null;
  relationship_type: RelationshipType;
  priority_no: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
};

const TYPES: { key: RelationshipType; label: string }[] = [
  { key: "direct", label: "Direct" },
  { key: "dotted", label: "Dotted" },
  { key: "project", label: "Project" },
  { key: "acting", label: "Acting" },
  { key: "escalation", label: "Escalating" },
];

export default function ReportingLineScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewerMembership, setViewerMembership] = useState<CompanyMemberRow | null>(null);
  const [reportingRows, setReportingRows] = useState<ReportingRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [activeType, setActiveType] = useState<RelationshipType>("direct");
  const [errorText, setErrorText] = useState("");

  const viewerRole = String(viewerMembership?.role || "").toLowerCase();

  const canManageReporting = [
    "ceo",
    "director",
    "admin",
    "owner",
    "hr",
    "manager",
  ].includes(viewerRole);

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user.id;

      const { data: membership, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (membershipError || !membership) {
        setErrorText(membershipError?.message || "No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembership = membership as CompanyMemberRow;
      setViewerMembership(safeMembership);

      const { data: rows, error: rowsError } = await supabase
        .from("work_reporting_lines")
        .select(
          "id, company_id, employee_user_id, manager_user_id, unit_id, relationship_type, priority_no, is_active, starts_at, ends_at, created_at, updated_at"
        )
        .eq("company_id", safeMembership.company_id)
        .eq("is_active", true)
        .order("priority_no", { ascending: true })
        .order("created_at", { ascending: false });

      if (rowsError) {
        setErrorText(rowsError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeRows = (rows as ReportingRow[]) || [];
      setReportingRows(safeRows);

      const profileIds = [
        ...new Set(
          safeRows
            .flatMap((row) => [row.employee_user_id, row.manager_user_id])
            .filter(Boolean)
        ),
      ] as string[];

      if (profileIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        const map: Record<string, ProfileRow> = {};
        for (const row of (profiles as ProfileRow[]) || []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Something went wrong.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const grouped = useMemo(() => {
    return {
      direct: reportingRows.filter((r) => r.relationship_type === "direct"),
      dotted: reportingRows.filter((r) => r.relationship_type === "dotted"),
      project: reportingRows.filter((r) => r.relationship_type === "project"),
      acting: reportingRows.filter((r) => r.relationship_type === "acting"),
      escalation: reportingRows.filter((r) => r.relationship_type === "escalation"),
    };
  }, [reportingRows]);

  const activeRows = grouped[activeType];

  const renderName = (id: string) => profilesById[id]?.full_name || "Unknown";

  const deactivateReportingLine = async (lineId: string) => {
  if (!canManageReporting) {
    Alert.alert("No permission", "You cannot remove reporting lines.");
    return;
  }

  Alert.alert("Remove line", "Do you want to remove this reporting line?", [
    { text: "Cancel", style: "cancel" },
    {
      text: "Remove",
      style: "destructive",
      onPress: async () => {
        try {
          const { error } = await supabase
            .from("work_reporting_lines")
            .update({
              is_active: false,
              ends_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", lineId);

          if (error) throw error;

          setReportingRows((prev) => prev.filter((row) => row.id !== lineId));
        } catch (err: any) {
          Alert.alert("Remove failed", err?.message || "Could not remove line.");
        }
      },
    },
  ]);
};

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
      <View
        style={{
          paddingHorizontal: 18,
          paddingTop: 10,
          paddingBottom: 10,
          backgroundColor: "#f6f9ff",
          borderBottomWidth: 1,
          borderBottomColor: "#dbe7ff",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Pressable
            onPress={() => router.back()}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(255,255,255,0.9)",
              borderWidth: 1,
              borderColor: "#c9dcff",
              marginRight: 10,
            }}
          >
            <Text style={{ fontSize: 25, fontWeight: "900", color: "#081534" }}>
              ‹
            </Text>
          </Pressable>

          <Text
            style={{
              flex: 1,
              fontSize: 28,
              fontWeight: "900",
              color: "#081534",
            }}
          >
            Reporting Lines
          </Text>

          {canManageReporting ? (
            <Pressable
              onPress={() => router.push("/company-stack/reporting-line-assign")}
              style={{
                width: 38,
                height: 38,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 31, fontWeight: "600", color: "#081534" }}>
                +
              </Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            paddingTop: 14,
            paddingBottom: 4,
          }}
        >
          {TYPES.map((item) => {
            const active = activeType === item.key;
            const count = grouped[item.key].length;

            return (
              <Pressable
                key={item.key}
                onPress={() => setActiveType(item.key)}
                style={{
                  marginRight: 10,
                  paddingHorizontal: 14,
                  paddingVertical: 9,
                  borderRadius: 999,
                  backgroundColor: active ? "#081534" : "rgba(255,255,255,0.88)",
                  borderWidth: 1,
                  borderColor: active ? "#081534" : "#c9dcff",
                  flexDirection: "row",
                  alignItems: "center",
                }}
              >
                <Text
                  style={{
                    color: active ? "#fff" : "#081534",
                    fontWeight: "900",
                    fontSize: 13,
                  }}
                >
                  {item.label}
                </Text>

                <Text
                  style={{
                    marginLeft: 7,
                    color: active ? "#dbeafe" : "#64748b",
                    fontWeight: "900",
                    fontSize: 12,
                  }}
                >
                  {count}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View
          style={{
            flexDirection: "row",
            justifyContent: "center",
            marginTop: 4,
          }}
        >
          {TYPES.map((item) => (
            <View
              key={`dot-${item.key}`}
              style={{
                width: activeType === item.key ? 18 : 7,
                height: 7,
                borderRadius: 99,
                backgroundColor: activeType === item.key ? "#081534" : "#cbd5e1",
                marginHorizontal: 3,
              }}
            />
          ))}
        </View>
      </View>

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
          paddingHorizontal: 18,
          paddingTop: 14,
          paddingBottom: 40,
        }}
        showsVerticalScrollIndicator={false}
      >
        {activeRows.length === 0 ? (
          <View
            style={{
              backgroundColor: "rgba(255,255,255,0.86)",
              borderWidth: 1,
              borderColor: "#c9dcff",
              borderRadius: 22,
              padding: 18,
            }}
          >
            <Text style={{ color: "#081534", fontWeight: "900", fontSize: 16 }}>
              No {TYPES.find((t) => t.key === activeType)?.label} lines
            </Text>
          </View>
        ) : (
         activeRows.map((row) => (
  <View
    key={row.id}
    style={{
      backgroundColor: "rgba(255,255,255,0.9)",
      borderWidth: 1,
      borderColor: "#c9dcff",
      borderRadius: 22,
      padding: 16,
      marginBottom: 12,
    }}
  >
    <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
      <View style={{ flex: 1 }}>
        <Text
          style={{
            color: "#081534",
            fontSize: 17,
            fontWeight: "900",
            marginBottom: 6,
          }}
        >
          {renderName(row.employee_user_id)}
        </Text>

        <Text
          style={{
            color: "#64748b",
            fontWeight: "800",
            fontSize: 13,
            marginBottom: 3,
          }}
        >
          Manager: {renderName(row.manager_user_id)}
        </Text>

        <Text
          style={{
            color: "#64748b",
            fontWeight: "700",
            fontSize: 13,
          }}
        >
          Priority {row.priority_no}
        </Text>
      </View>

      {canManageReporting ? (
        <Pressable
          onPress={() => deactivateReportingLine(row.id)}
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            backgroundColor: "#fee2e2",
            borderWidth: 1,
            borderColor: "#fecaca",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: "#b91c1c", fontWeight: "900", fontSize: 16 }}>
            ×
          </Text>
        </Pressable>
      ) : null}
    </View>
  </View>
))
        )}

        {!!errorText ? (
          <View
            style={{
              marginTop: 12,
              backgroundColor: "#fef2f2",
              borderWidth: 1,
              borderColor: "#fecaca",
              borderRadius: 18,
              padding: 14,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900" }}>Error</Text>
            <Text style={{ color: "#7f1d1d", marginTop: 5 }}>{errorText}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}