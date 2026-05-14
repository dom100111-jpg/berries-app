import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const MODULE_KEY = "finance_payments";

type MemberRow = {
  id: string;
  company_id: string;
  user_id: string | null;
  full_name?: string | null;
  email?: string | null;
  role?: string | null;
  member_status?: string | null;
};

type PermissionRow = {
  id?: string;
  company_id: string;
  user_id: string;
  module_key: string;
  can_view?: boolean | null;
  can_create?: boolean | null;
  can_update?: boolean | null;
  can_delete?: boolean | null;
  can_approve?: boolean | null;
  can_manage?: boolean | null;
};

type FinanceLevel = "viewer" | "creator" | "approver" | "manager";

function isLeader(role?: string | null) {
  const safe = String(role || "").toLowerCase();
  return ["ceo", "coo", "owner"].includes(safe);
}

function getName(member?: MemberRow | null) {
  return member?.full_name || member?.email || "Unnamed";
}

function roleLabel(role?: string | null) {
  return String(role || "member").toLowerCase();
}

function getAccessLabel(member: MemberRow, permission?: PermissionRow | null) {
  if (isLeader(member.role)) return "FULL";
  if (permission?.can_manage) return "FULL";
  if (permission?.can_approve) return "APPROVE";
  if (permission?.can_create) return "CREATE";
  if (permission?.can_view) return "VIEW";
  return "NO ACCESS";
}

export default function SettingsFinanceAccessScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [selectedMember, setSelectedMember] = useState<MemberRow | null>(null);

  const [currentMember, setCurrentMember] = useState<MemberRow | null>(null);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [permissions, setPermissions] = useState<PermissionRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const permissionByUserId = useMemo(() => {
    const map: Record<string, PermissionRow> = {};
    permissions.forEach((p) => {
      if (p.user_id) map[p.user_id] = p;
    });
    return map;
  }, [permissions]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();

    return members.filter((m) => {
      if (!m.user_id) return false;
      if (!q) return true;

      return (
        String(m.full_name || "").toLowerCase().includes(q) ||
        String(m.email || "").toLowerCase().includes(q) ||
        String(m.role || "").toLowerCase().includes(q)
      );
    });
  }, [members, search]);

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

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let memberQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, full_name, email, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active");

      if (savedCompanyId) memberQuery = memberQuery.eq("company_id", savedCompanyId);

      const { data: memberRow, error: memberError } = await memberQuery
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!memberRow) throw new Error("No active company membership found.");

      const activeMember = memberRow as MemberRow;
      setCurrentMember(activeMember);
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeMember.company_id);

      if (!isLeader(activeMember.role)) {
        throw new Error("You do not have permission to manage finance access.");
      }

      const { data: memberRows, error: membersError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, full_name, email, role, member_status")
        .eq("company_id", activeMember.company_id)
        .eq("member_status", "active")
        .not("user_id", "is", null)
        .order("full_name", { ascending: true });

      if (membersError) throw membersError;
      setMembers((memberRows || []) as MemberRow[]);

      const { data: permissionRows, error: permissionError } = await supabase
        .from("company_module_permissions")
        .select("*")
        .eq("company_id", activeMember.company_id)
        .eq("module_key", MODULE_KEY);

      if (permissionError) throw permissionError;
      setPermissions((permissionRows || []) as PermissionRow[]);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load finance access.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const saveFinanceAccess = async (member: MemberRow, level: FinanceLevel) => {
    try {
      if (!currentMember?.company_id || !member.user_id) return;

      if (isLeader(member.role)) {
        Alert.alert("Already allowed", "This person has full access through their role.");
        return;
      }

      setSavingUserId(member.user_id);

      const flags = {
        viewer: {
          can_view: true,
          can_create: false,
          can_update: false,
          can_delete: false,
          can_approve: false,
          can_manage: false,
        },
        creator: {
          can_view: true,
          can_create: true,
          can_update: false,
          can_delete: false,
          can_approve: false,
          can_manage: false,
        },
        approver: {
          can_view: true,
          can_create: true,
          can_update: true,
          can_delete: false,
          can_approve: true,
          can_manage: false,
        },
        manager: {
          can_view: true,
          can_create: true,
          can_update: true,
          can_delete: true,
          can_approve: true,
          can_manage: true,
        },
      }[level];

      const { error } = await supabase.from("company_module_permissions").upsert(
        {
          company_id: currentMember.company_id,
          user_id: member.user_id,
          module_key: MODULE_KEY,
          ...flags,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "company_id,user_id,module_key" }
      );

      if (error) throw error;

      setSelectedMember(null);
      await loadData();
    } catch (err: any) {
      Alert.alert("Save failed", err?.message || "Could not update access.");
    } finally {
      setSavingUserId(null);
    }
  };

  const removeFinanceAccess = async (member: MemberRow) => {
    try {
      if (!currentMember?.company_id || !member.user_id) return;

      if (isLeader(member.role)) {
        Alert.alert("Cannot remove", "Leadership access is automatic.");
        return;
      }

      setSavingUserId(member.user_id);

      const { error } = await supabase
        .from("company_module_permissions")
        .delete()
        .eq("company_id", currentMember.company_id)
        .eq("user_id", member.user_id)
        .eq("module_key", MODULE_KEY);

      if (error) throw error;

      setSelectedMember(null);
      await loadData();
    } catch (err: any) {
      Alert.alert("Remove failed", err?.message || "Could not remove access.");
    } finally {
      setSavingUserId(null);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#eef7ff" }}>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: -78,
          right: -70,
          width: 210,
          height: 210,
          borderRadius: 105,
          backgroundColor: "rgba(147,197,253,0.30)",
        }}
      />

      <View
        style={{
          paddingHorizontal: 14,
          paddingTop: 8,
          paddingBottom: 8,
          backgroundColor: "rgba(238,247,255,0.96)",
          borderBottomWidth: 1,
          borderBottomColor: "rgba(147,197,253,0.22)",
          zIndex: 20,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/settings");
            }}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "rgba(255,255,255,0.70)",
              borderWidth: 1,
              borderColor: "rgba(147,197,253,0.45)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 20, fontWeight: "900", color: "#0f172a" }}>
              ‹
            </Text>
          </Pressable>

          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              textAlign: "center",
              fontSize: 18,
              fontWeight: "900",
              color: "#0f172a",
              marginHorizontal: 8,
            }}
          >
            Finance Access
          </Text>

          <Pressable
            onPress={() => setShowSearch((v) => !v)}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "rgba(255,255,255,0.70)",
              borderWidth: 1,
              borderColor: "rgba(147,197,253,0.45)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: "900", color: "#0f172a" }}>
              🔍
            </Text>
          </Pressable>
        </View>

        {showSearch ? (
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search employee..."
            placeholderTextColor="#94a3b8"
            autoFocus
            style={{
              marginTop: 8,
              backgroundColor: "rgba(255,255,255,0.74)",
              borderWidth: 1,
              borderColor: "rgba(147,197,253,0.55)",
              borderRadius: 16,
              paddingHorizontal: 14,
              paddingVertical: 10,
              color: "#0f172a",
              fontWeight: "800",
            }}
          />
        ) : null}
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
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 12,
          paddingBottom: 36,
        }}
      >
        {loading ? (
          <View style={{ paddingTop: 80, alignItems: "center" }}>
            <ActivityIndicator color="#2563eb" />
            <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "800" }}>
              Loading...
            </Text>
          </View>
        ) : errorText ? (
          <Text style={{ color: "#b91c1c", fontWeight: "800", lineHeight: 20 }}>
            {errorText}
          </Text>
        ) : (
          <>
            <Text
              style={{
                color: "#334155",
                fontWeight: "900",
                fontSize: 12,
                marginBottom: 10,
                paddingHorizontal: 2,
              }}
            >
              Current admin: {getName(currentMember)} • {roleLabel(currentMember?.role)}
            </Text>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
              {filteredMembers.map((member) => {
                const permission = member.user_id
                  ? permissionByUserId[member.user_id]
                  : null;

                const label = getAccessLabel(member, permission);
                const saving = savingUserId === member.user_id;

                return (
                  <Pressable
                    key={member.id}
                    onPress={() => setSelectedMember(member)}
                    style={{
                      width: "31.8%",
                      minHeight: 104,
                      backgroundColor: "rgba(255,255,255,0.52)",
                      borderWidth: 1,
                      borderColor: "rgba(147,197,253,0.42)",
                      borderRadius: 17,
                      padding: 9,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        color: "#0f172a",
                        fontSize: 12,
                        fontWeight: "900",
                      }}
                    >
                      {getName(member)}
                    </Text>

                    <Text
                      numberOfLines={1}
                      style={{
                        color: "#64748b",
                        fontSize: 10,
                        fontWeight: "800",
                        marginTop: 2,
                      }}
                    >
                      {roleLabel(member.role)}
                    </Text>

                    <Text
                      numberOfLines={1}
                      style={{
                        color: label === "NO ACCESS" ? "#94a3b8" : "#2563eb",
                        fontSize: 9,
                        fontWeight: "900",
                        marginTop: 8,
                      }}
                    >
                      {label}
                    </Text>

                    <View
                      style={{
                        marginTop: "auto",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingTop: 7,
                      }}
                    >
                      <Text
                        style={{
                          color: "#334155",
                          fontSize: 10,
                          fontWeight: "900",
                        }}
                      >
                        Role
                      </Text>

                      {saving ? (
                        <ActivityIndicator size="small" color="#2563eb" />
                      ) : (
                        <Text
                          style={{
                            color: "#2563eb",
                            fontSize: 18,
                            fontWeight: "900",
                            marginTop: -6,
                          }}
                        >
                          ...
                        </Text>
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {filteredMembers.length === 0 ? (
              <Text
                style={{
                  textAlign: "center",
                  color: "#64748b",
                  fontWeight: "800",
                  marginTop: 24,
                }}
              >
                No employees found.
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>

      <Modal
        visible={!!selectedMember}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMember(null)}
      >
        <Pressable
          onPress={() => setSelectedMember(null)}
          style={{
            flex: 1,
            backgroundColor: "rgba(15,23,42,0.20)",
            justifyContent: "center",
            padding: 28,
          }}
        >
          <Pressable
            onPress={() => {}}
            style={{
              backgroundColor: "rgba(255,255,255,0.96)",
              borderRadius: 24,
              padding: 18,
              borderWidth: 1,
              borderColor: "rgba(147,197,253,0.45)",
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: "900", color: "#0f172a" }}>
              {getName(selectedMember)}
            </Text>

            <Text
              style={{
                color: "#64748b",
                fontWeight: "800",
                marginTop: 4,
                marginBottom: 14,
              }}
            >
              Current:{" "}
              {selectedMember
                ? getAccessLabel(
                    selectedMember,
                    selectedMember.user_id
                      ? permissionByUserId[selectedMember.user_id]
                      : null
                  )
                : ""}
            </Text>

            {selectedMember && isLeader(selectedMember.role) ? (
              <Text style={{ color: "#2563eb", fontWeight: "900" }}>
                This person has automatic full access.
              </Text>
            ) : (
              <>
                {[
                  { label: "View", value: "viewer" as FinanceLevel },
                  { label: "Create", value: "creator" as FinanceLevel },
                  { label: "Approve", value: "approver" as FinanceLevel },
                  { label: "Full", value: "manager" as FinanceLevel },
                ].map((item) => (
                  <Pressable
                    key={item.value}
                    onPress={() =>
                      selectedMember && saveFinanceAccess(selectedMember, item.value)
                    }
                    style={{
                      paddingVertical: 13,
                      borderBottomWidth: 1,
                      borderBottomColor: "rgba(203,213,225,0.55)",
                    }}
                  >
                    <Text
                      style={{
                        color: "#0f172a",
                        fontSize: 15,
                        fontWeight: "900",
                      }}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                ))}

                {selectedMember &&
                selectedMember.user_id &&
                permissionByUserId[selectedMember.user_id] ? (
                  <Pressable
                    onPress={() => removeFinanceAccess(selectedMember)}
                    style={{ paddingVertical: 13 }}
                  >
                    <Text
                      style={{
                        color: "#dc2626",
                        fontSize: 15,
                        fontWeight: "900",
                      }}
                    >
                      Remove access
                    </Text>
                  </Pressable>
                ) : null}
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}