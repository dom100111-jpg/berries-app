import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type EmployeeOption = {
  company_member_id: string;
  user_id: string;
  full_name: string;
  role: string;
  member_status: string;
};

type ExistingMembershipRow = {
  conversation_id: string;
  user_id: string;
  company_id: string;
  conversation_type: string;
  manager_user_id?: string | null;
  employee_user_id?: string | null;
  title?: string | null;
};

function normalizeName(value?: string | null) {
  return String(value || "").trim();
}

function isManagementRole(role?: string | null) {
  const safe = String(role || "").toLowerCase();
  return ["owner", "founder", "ceo", "director", "admin", "manager", "hr"].includes(safe);
}

function roleTone(role?: string | null) {
  const safe = String(role || "").toLowerCase();

  if (["owner", "founder", "ceo", "director"].includes(safe)) {
    return {
      bg: "#081534",
      border: "#081534",
      text: "#ffffff",
    };
  }

  if (["admin", "manager", "hr"].includes(safe)) {
    return {
      bg: "#eff6ff",
      border: "#93c5fd",
      text: "#1d4ed8",
    };
  }

  return {
    bg: "#ffffff",
    border: "#d1d5db",
    text: "#111827",
  };
}

function statusTone(status?: string | null) {
  const safe = String(status || "active").toLowerCase();

  if (safe === "active") {
    return {
      bg: "#ecfdf5",
      border: "#86efac",
      text: "#166534",
    };
  }

  if (safe === "pending" || safe === "suspended") {
    return {
      bg: "#fffbeb",
      border: "#fcd34d",
      text: "#b45309",
    };
  }

  return {
    bg: "#fef2f2",
    border: "#fca5a5",
    text: "#b91c1c",
  };
}

function Pill({
  label,
  colors,
}: {
  label: string;
  colors: { bg: string; border: string; text: string };
}) {
  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
        },
      ]}
    >
      <Text style={[styles.pillText, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

function EmployeeRow({
  item,
  onPress,
}: {
  item: EmployeeOption;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.employeeCard}>
      <View style={styles.avatarFallback}>
        <Text style={styles.avatarFallbackText}>
          {(item.full_name || "U").charAt(0).toUpperCase()}
        </Text>
      </View>

      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={styles.employeeName}>
          {item.full_name || "Unnamed employee"}
        </Text>

        <View style={styles.rowPillsWrap}>
          <Pill label={item.role || "staff"} colors={roleTone(item.role)} />
          <Pill
            label={item.member_status || "active"}
            colors={statusTone(item.member_status)}
          />
        </View>
      </View>

      <Text style={styles.openArrow}>›</Text>
    </Pressable>
  );
}

export default function NewDirectMessageScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creatingForUserId, setCreatingForUserId] = useState("");
  const [errorText, setErrorText] = useState("");

  const [currentUserId, setCurrentUserId] = useState("");
  const [activeCompanyId, setActiveCompanyId] = useState("");
  const [viewerMembership, setViewerMembership] = useState<CompanyMemberRow | null>(null);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [search, setSearch] = useState("");

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      let companyId = (await AsyncStorage.getItem(ACTIVE_COMPANY_KEY)) || "";

      if (!companyId) {
        const { data: firstMembership, error: firstMembershipError } = await supabase
          .from("company_members")
          .select("id, company_id, user_id, role, member_status")
          .eq("user_id", user.id)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

        if (firstMembershipError) throw firstMembershipError;

        companyId = String((firstMembership as CompanyMemberRow | null)?.company_id || "");
      }

      if (!companyId) {
        setActiveCompanyId("");
        setViewerMembership(null);
        setEmployees([]);
        setErrorText("No active company found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setActiveCompanyId(companyId);
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, companyId);

      const { data: myMembershipRow, error: myMembershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("company_id", companyId)
        .eq("user_id", user.id)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (myMembershipError) throw myMembershipError;

      const safeViewerMembership = (myMembershipRow as CompanyMemberRow | null) || null;
      setViewerMembership(safeViewerMembership);

      const { data: membershipRows, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("company_id", companyId)
        .in("member_status", ["active", "suspended"])
        .order("id", { ascending: true });

      if (membershipError) throw membershipError;

      const safeMembershipRows = (membershipRows as CompanyMemberRow[]) || [];

      const otherMemberships = safeMembershipRows.filter((row) => row.user_id !== user.id);

      const profileIds = Array.from(new Set(otherMemberships.map((row) => row.user_id)));

      let profilesMap: Record<string, ProfileRow> = {};
      if (profileIds.length > 0) {
        const { data: profileRows, error: profileError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        if (profileError) throw profileError;

        profilesMap = {};
        for (const row of (profileRows as ProfileRow[]) || []) {
          profilesMap[row.id] = row;
        }
      }

      const mergedEmployees: EmployeeOption[] = otherMemberships.map((row) => ({
        company_member_id: row.id,
        user_id: row.user_id,
        full_name:
          normalizeName(profilesMap[row.user_id]?.full_name) || "Unnamed employee",
        role: row.role || "staff",
        member_status: row.member_status || "active",
      }));

      mergedEmployees.sort((a, b) => {
        const managementDiff =
          Number(isManagementRole(b.role)) - Number(isManagementRole(a.role));
        if (managementDiff !== 0) return managementDiff;

        return a.full_name.localeCompare(b.full_name);
      });

      setEmployees(mergedEmployees);
    } catch (error: any) {
      console.error("new dm load error:", error);
      setErrorText(error?.message || "Failed to load employees.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;

    return employees.filter((item) => {
      return (
        item.full_name.toLowerCase().includes(q) ||
        String(item.role || "").toLowerCase().includes(q) ||
        String(item.member_status || "").toLowerCase().includes(q)
      );
    });
  }, [employees, search]);

  const createOrOpenDm = useCallback(
    async (target: EmployeeOption) => {
      try {
        if (!currentUserId || !activeCompanyId) return;
        if (!target?.user_id) return;

        setCreatingForUserId(target.user_id);

        const { data: existingRows, error: existingError } = await supabase
          .from("work_conversation_current_memberships")
          .select(
            "conversation_id, user_id, company_id, conversation_type, manager_user_id, employee_user_id, title"
          )
          .eq("company_id", activeCompanyId)
          .eq("conversation_type", "direct_message")
          .in("user_id", [currentUserId, target.user_id]);

        if (existingError) throw existingError;

        const safeExistingRows = (existingRows as ExistingMembershipRow[]) || [];

        const conversationCounts: Record<string, Set<string>> = {};
        for (const row of safeExistingRows) {
          if (!conversationCounts[row.conversation_id]) {
            conversationCounts[row.conversation_id] = new Set<string>();
          }
          conversationCounts[row.conversation_id].add(row.user_id);
        }

        const existingConversationId = Object.entries(conversationCounts).find(
          ([, users]) => users.has(currentUserId) && users.has(target.user_id)
        )?.[0];

        if (existingConversationId) {
          router.push({
            pathname: "/company-stack/communication/chat/[conversationId]",
            params: { conversationId: existingConversationId },
          });
          return;
        }

        const title = target.full_name || "Direct chat";

        const { data: insertedConversation, error: conversationError } = await supabase
          .from("work_conversations")
          .insert({
            company_id: activeCompanyId,
            conversation_type: "direct_message",
            title,
            description: "Private direct message",
            manager_user_id: currentUserId,
            employee_user_id: target.user_id,
            is_locked: false,
            is_archived: false,
            allow_member_post: true,
          })
          .select("id")
          .single();

        if (conversationError) throw conversationError;

        const conversationId = insertedConversation?.id;
        if (!conversationId) {
          throw new Error("Could not create conversation.");
        }

        const memberInsertPayload = [
          {
            conversation_id: conversationId,
            company_id: activeCompanyId,
            user_id: currentUserId,
            company_member_id: viewerMembership?.id || null,
            member_role: "member",
            can_post: true,
            can_manage: true,
            is_muted: false,
            is_active: true,
          },
          {
            conversation_id: conversationId,
            company_id: activeCompanyId,
            user_id: target.user_id,
            company_member_id: target.company_member_id,
            member_role: "member",
            can_post: true,
            can_manage: false,
            is_muted: false,
            is_active: true,
          },
        ];

        const { error: membershipInsertError } = await supabase
          .from("work_conversation_members")
          .insert(memberInsertPayload);

        if (membershipInsertError) throw membershipInsertError;

        router.push({
          pathname: "/company-stack/communication/chat/[conversationId]",
          params: { conversationId },
        });
      } catch (error: any) {
        Alert.alert("DM failed", error?.message || "Could not create direct message.");
      } finally {
        setCreatingForUserId("");
      }
    },
    [currentUserId, activeCompanyId, viewerMembership?.id]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading people...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => {
          setRefreshing(true);
          loadData();
        }} />}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/communication");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>NEW DIRECT MESSAGE</Text>
          <Text style={styles.heroTitle}>Choose a person</Text>
          <Text style={styles.heroSub}>
            Start a private conversation with someone inside the active company.
          </Text>

          <View style={styles.heroPillRow}>
            <Pill label="Private" colors={{ bg: "#081534", border: "#081534", text: "#ffffff" }} />
            <Pill label="Company only" colors={{ bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" }} />
          </View>
        </View>

        <View style={styles.searchCard}>
          <Text style={styles.searchLabel}>Search people</Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by name or role..."
            placeholderTextColor="#94a3b8"
            style={styles.searchInput}
          />
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>
              People ({filteredEmployees.length})
            </Text>
            <Text style={styles.sectionRightText}>
              Active company
            </Text>
          </View>

          {filteredEmployees.length === 0 ? (
            <Text style={styles.emptyText}>
              No people found for this search.
            </Text>
          ) : (
            filteredEmployees.map((item) => (
              <View key={item.company_member_id}>
                <EmployeeRow
                  item={item}
                  onPress={() => createOrOpenDm(item)}
                />

                {creatingForUserId === item.user_id ? (
                  <View style={styles.creatingRow}>
                    <ActivityIndicator size="small" color="#081534" />
                    <Text style={styles.creatingText}>Opening direct message...</Text>
                  </View>
                ) : null}
              </View>
            ))
          )}
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <View style={{ height: 30 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },

  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },

  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },

  heroCard: {
    backgroundColor: "rgba(230,240,255,0.76)",
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroSub: {
    color: "#475569",
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 12,
    lineHeight: 21,
  },
  heroPillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },

  searchCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  searchLabel: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 8,
  },
  searchInput: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
  },

  sectionCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    flex: 1,
  },
  sectionRightText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
  },

  employeeCard: {
    backgroundColor: "#f8fbff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    padding: 14,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: "#23408e",
    fontSize: 18,
    fontWeight: "900",
  },
  employeeName: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 8,
  },
  rowPillsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  openArrow: {
    color: "#94a3b8",
    fontSize: 24,
    fontWeight: "700",
  },

  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    marginRight: 8,
    marginBottom: 8,
  },
  pillText: {
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },

  creatingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: -2,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  creatingText: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "700",
  },

  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    fontSize: 13,
    fontWeight: "600",
  },

  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  errorTitle: {
    color: "#b91c1c",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 4,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },
});