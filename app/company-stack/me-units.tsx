import AsyncStorage from "@react-native-async-storage/async-storage";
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

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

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

type UnitMembershipRow = {
  id: string;
  unit_id: string;
  company_member_id: string;
  user_id: string;
  assignment_role: string;
  assignment_type: "primary" | "secondary" | "project" | string;
  is_primary: boolean;
  member_status: string;
  created_at?: string | null;
  unit_name?: string;
  unit_code?: string | null;
  unit_type?: string;
  structure_type?: string;
  hierarchy_code?: string | null;
  level_no?: number | null;
  parent_unit_id?: string | null;
};

type UnitRow = {
  id: string;
  unit_name: string;
  unit_code?: string | null;
  unit_type: string;
  structure_type: string;
  hierarchy_code?: string | null;
  level_no?: number | null;
  parent_unit_id?: string | null;
};

function cleanLabel(value?: string | null) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .trim();
}

function shortCompanyId(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return "None";
  if (safe.length <= 12) return safe;
  return `${safe.slice(0, 8)}…${safe.slice(-4)}`;
}

function Chip({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "blue" | "green" | "yellow" | "dark";
}) {
  const colors =
    tone === "blue"
      ? { bg: "rgba(239,246,255,0.92)", border: "#93c5fd", text: "#1d4ed8" }
      : tone === "green"
      ? { bg: "rgba(236,253,245,0.92)", border: "#86efac", text: "#166534" }
      : tone === "yellow"
      ? { bg: "rgba(255,251,235,0.92)", border: "#fcd34d", text: "#92400e" }
      : tone === "dark"
      ? { bg: "#081534", border: "#081534", text: "#ffffff" }
      : { bg: "rgba(255,255,255,0.75)", border: "#d7e6fd", text: "#111827" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 999,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
        marginRight: 7,
        marginBottom: 7,
      }}
    >
      <Text
        style={{
          color: colors.text,
          fontWeight: "900",
          fontSize: 11,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function CountPill({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "dark" | "blue" | "yellow";
}) {
  const color =
    tone === "blue" ? "#1d4ed8" : tone === "yellow" ? "#92400e" : "#081534";

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: "rgba(255,255,255,0.72)",
        borderWidth: 1,
        borderColor: "#d7e6fd",
      }}
    >
      <Text style={{ color, fontSize: 13, fontWeight: "900", marginRight: 5 }}>
        {value}
      </Text>
      <Text style={{ color: "#64748b", fontSize: 11, fontWeight: "900" }}>
        {label}
      </Text>
    </View>
  );
}

function SectionCard({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "rgba(255,255,255,0.52)",
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: "#d7e6fd",
        paddingVertical: 14,
        marginHorizontal: -16,
        paddingHorizontal: 16,
        marginBottom: 14,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 10,
        }}
      >
        <Text
          style={{
            fontSize: 19,
            fontWeight: "900",
            color: "#0f172a",
          }}
        >
          {title}
        </Text>

        <Chip label={String(count)} tone="neutral" />
      </View>

      {children}
    </View>
  );
}

function UnitRowCard({
  item,
  openingChat,
  onOpen,
  onOpenChat,
}: {
  item: UnitMembershipRow;
  openingChat: boolean;
  onOpen: () => void;
  onOpenChat: () => void;
}) {
  const assignmentTone =
    item.assignment_type === "primary"
      ? "dark"
      : item.assignment_type === "secondary"
      ? "blue"
      : "yellow";

  return (
    <View
      style={{
        backgroundColor: "rgba(255,255,255,0.56)",
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: "#dbeafe",
        paddingVertical: 16,
        marginBottom: 10,
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#111827",
          marginBottom: 8,
        }}
      >
        {item.unit_name || "Unnamed Unit"}
      </Text>

      <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 6 }}>
        <Chip label={cleanLabel(item.assignment_type) || "membership"} tone={assignmentTone as any} />
        <Chip label={cleanLabel(item.assignment_role) || "member"} tone="neutral" />
        {item.is_primary ? <Chip label="home" tone="green" /> : null}
      </View>

      <View style={{ marginTop: 2, marginBottom: 12 }}>
        <Text style={{ fontSize: 13, color: "#334155", lineHeight: 20, fontWeight: "700" }}>
          Type: {cleanLabel(item.unit_type) || "None"}
        </Text>
        <Text style={{ fontSize: 13, color: "#334155", lineHeight: 20, fontWeight: "700" }}>
          Structure: {cleanLabel(item.structure_type) || "None"}
        </Text>
        <Text style={{ fontSize: 13, color: "#334155", lineHeight: 20, fontWeight: "700" }}>
          Code: {item.hierarchy_code || "None"}
        </Text>
        <Text style={{ fontSize: 13, color: "#334155", lineHeight: 20, fontWeight: "700" }}>
          Level: {item.level_no || 1} • Unit: {item.unit_code || "None"}
        </Text>
      </View>

      <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
        <Pressable
          onPress={onOpen}
          style={{
            backgroundColor: "#081534",
            paddingHorizontal: 14,
            paddingVertical: 9,
            borderRadius: 999,
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}>
            Open Unit
          </Text>
        </Pressable>

        <Pressable
          onPress={onOpenChat}
          disabled={openingChat}
          style={{
            backgroundColor: "rgba(255,255,255,0.76)",
            paddingHorizontal: 14,
            paddingVertical: 9,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: "#93c5fd",
            opacity: openingChat ? 0.6 : 1,
          }}
        >
          {openingChat ? (
            <ActivityIndicator size="small" color="#3556a8" />
          ) : (
            <Text style={{ color: "#1d4ed8", fontWeight: "900", fontSize: 12 }}>
              Unit Chat
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

export default function MyUnitsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [companyMember, setCompanyMember] = useState<CompanyMemberRow | null>(null);
  const [memberships, setMemberships] = useState<UnitMembershipRow[]>([]);
  const [openingChatUnitId, setOpeningChatUnitId] = useState("");
  const [showOverview, setShowOverview] = useState(false);

  const primaryUnits = useMemo(
    () => memberships.filter((m) => m.assignment_type === "primary"),
    [memberships]
  );

  const secondaryUnits = useMemo(
    () => memberships.filter((m) => m.assignment_type === "secondary"),
    [memberships]
  );

  const projectUnits = useMemo(
    () => memberships.filter((m) => m.assignment_type === "project"),
    [memberships]
  );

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

      const { data: profileRow } = await supabase
        .from("profiles")
        .select("id, full_name")
        .eq("id", uid)
        .limit(1)
        .maybeSingle();

      setProfile((profileRow as ProfileRow) ?? null);

      const { data: membershipRows, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .order("id", { ascending: true });

      if (membershipError) {
        setErrorText(`Membership error: ${membershipError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMemberships = (membershipRows as CompanyMemberRow[]) ?? [];

      if (safeMemberships.length === 0) {
        setCompanyMember(null);
        setMemberships([]);
        setErrorText("No active company membership found for this user.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const activeMembership =
        safeMemberships.find((row) => row.company_id === savedCompanyId) ||
        safeMemberships[0];

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeMembership.company_id);
      setCompanyMember(activeMembership);

      const { data: memberUnitRows, error: memberUnitError } = await supabase
        .from("company_unit_members")
        .select(
          "id, unit_id, company_member_id, user_id, assignment_role, assignment_type, is_primary, member_status, created_at"
        )
        .eq("company_member_id", activeMembership.id)
        .eq("member_status", "active")
        .order("created_at", { ascending: true });

      if (memberUnitError) {
        setErrorText(`Unit membership error: ${memberUnitError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeUnitMemberships = (memberUnitRows as UnitMembershipRow[]) ?? [];

      if (safeUnitMemberships.length === 0) {
        setMemberships([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const unitIds = [
        ...new Set(safeUnitMemberships.map((row) => row.unit_id).filter(Boolean)),
      ];

      const { data: unitRows, error: unitsError } = await supabase
        .from("company_units")
        .select(
          "id, unit_name, unit_code, unit_type, structure_type, hierarchy_code, level_no, parent_unit_id"
        )
        .in("id", unitIds);

      if (unitsError) {
        setErrorText(`Units error: ${unitsError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const unitsMap = new Map<string, UnitRow>();
      ((unitRows as UnitRow[]) ?? []).forEach((row) => {
        unitsMap.set(row.id, row);
      });

      const mergedRows: UnitMembershipRow[] = safeUnitMemberships.map((row) => {
        const unit = unitsMap.get(row.unit_id);
        return {
          ...row,
          unit_name: unit?.unit_name || "Unnamed Unit",
          unit_code: unit?.unit_code || null,
          unit_type: unit?.unit_type || "unit",
          structure_type: unit?.structure_type || "functional",
          hierarchy_code: unit?.hierarchy_code || null,
          level_no: unit?.level_no || 1,
          parent_unit_id: unit?.parent_unit_id || null,
        };
      });

      setMemberships(mergedRows);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openUnitDetails = (unitId: string) => {
    router.push({
      pathname: "/company-stack/unit/[unitId]",
      params: { unitId },
    });
  };

  const openUnitChat = async (item: UnitMembershipRow) => {
    try {
      if (!companyMember?.company_id) {
        Alert.alert("No company", "No active company found.");
        return;
      }

      if (!item.unit_id) {
        Alert.alert("No unit", "This unit is missing its ID.");
        return;
      }

      setOpeningChatUnitId(item.unit_id);

      const { data, error } = await supabase.rpc(
        "get_or_create_unit_group_conversation",
        {
          p_company_id: companyMember.company_id,
          p_unit_id: item.unit_id,
        }
      );

      if (error) throw error;

      const conversationId = String(data || "").trim();

      if (!conversationId) {
        throw new Error("Unit conversation was not created.");
      }

      router.push({
        pathname: "/company-stack/communication/chat/[conversationId]",
        params: { conversationId },
      });
    } catch (error: any) {
      Alert.alert("Unit chat failed", error?.message || "Could not open unit chat.");
    } finally {
      setOpeningChatUnitId("");
    }
  };

  const renderUnitSection = (
    title: string,
    items: UnitMembershipRow[],
    emptyText: string
  ) => {
    return (
      <SectionCard title={title} count={items.length}>
        {items.length === 0 ? (
          <Text style={{ color: "#64748b", fontSize: 14, fontWeight: "800" }}>
            {emptyText}
          </Text>
        ) : (
          items.map((item) => (
            <UnitRowCard
              key={item.id}
              item={item}
              openingChat={openingChatUnitId === item.unit_id}
              onOpen={() => openUnitDetails(item.unit_id)}
              onOpenChat={() => openUnitChat(item)}
            />
          ))
        )}
      </SectionCard>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f7fbff" }}>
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
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company/me");
            }}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: "rgba(255,255,255,0.78)",
              borderWidth: 1,
              borderColor: "#d7e6fd",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 10,
            }}
          >
            <Text style={{ fontWeight: "900", color: "#081534", fontSize: 22 }}>‹</Text>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text
              style={{
                fontSize: 20,
                fontWeight: "900",
                color: "#0f172a",
              }}
            >
              My Units
            </Text>
          </View>

          <Pressable
            onPress={() => setShowOverview((prev) => !prev)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.78)",
              borderWidth: 1,
              borderColor: "#d7e6fd",
            }}
          >
            <Text style={{ color: "#3556a8", fontWeight: "900", fontSize: 13 }}>
              {showOverview ? "⌃" : "⌄"}
            </Text>
          </Pressable>
        </View>

        {showOverview ? (
          <View
            style={{
              backgroundColor: "rgba(255,255,255,0.5)",
              borderTopWidth: 1,
              borderBottomWidth: 1,
              borderColor: "#d7e6fd",
              paddingVertical: 14,
              marginHorizontal: -16,
              paddingHorizontal: 16,
              marginBottom: 14,
            }}
          >
            <Text
              style={{
                color: "#3556a8",
                fontSize: 11,
                fontWeight: "900",
                letterSpacing: 1,
                marginBottom: 6,
              }}
            >
              UNIT OVERVIEW
            </Text>

            <Text
              style={{
                color: "#0f172a",
                fontSize: 21,
                fontWeight: "900",
                marginBottom: 5,
              }}
            >
              {profile?.full_name || "Employee"}
            </Text>

            <Text style={{ color: "#475569", fontSize: 13, lineHeight: 20, fontWeight: "800" }}>
              Role: {companyMember?.role || "Unknown"}
            </Text>

            <Text style={{ color: "#64748b", fontSize: 12, lineHeight: 20, fontWeight: "700" }}>
              Company: {shortCompanyId(companyMember?.company_id)}
            </Text>
          </View>
        ) : null}

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>Loading my units...</Text>
          </View>
        ) : (
          <>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                marginBottom: 14,
                flexWrap: "wrap",
              }}
            >
              <CountPill label="Primary" value={primaryUnits.length} tone="dark" />
              <View style={{ width: 1, height: 16, backgroundColor: "#cfe0ff" }} />
              <CountPill label="Secondary" value={secondaryUnits.length} tone="blue" />
              <View style={{ width: 1, height: 16, backgroundColor: "#cfe0ff" }} />
              <CountPill label="Project" value={projectUnits.length} tone="yellow" />
            </View>

            {renderUnitSection("Primary Unit", primaryUnits, "No primary unit yet.")}
            {renderUnitSection("Secondary Units", secondaryUnits, "No secondary units yet.")}
            {renderUnitSection("Project Units", projectUnits, "No project units yet.")}

            {!!errorText && (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  backgroundColor: "#fef2f2",
                  borderRadius: 20,
                  padding: 16,
                }}
              >
                <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
                  Error
                </Text>
                <Text style={{ color: "#7f1d1d", fontSize: 14, lineHeight: 20 }}>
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