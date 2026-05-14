import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
  city?: string | null;
  bio?: string | null;
};

type ExistingDepartmentMemberRow = {
  user_id: string;
};

const ROLE_OPTIONS = ["manager", "staff"];

export default function AddDepartmentMemberScreen() {
  const { departmentId, companyId, departmentName } = useLocalSearchParams<{
    departmentId: string;
    companyId: string;
    departmentName: string;
  }>();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canAdd, setCanAdd] = useState(false);

  const [companyMembers, setCompanyMembers] = useState<CompanyMemberRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>(
    {}
  );
  const [existingDepartmentUserIds, setExistingDepartmentUserIds] = useState<
    string[]
  >([]);

  const [selectedUserId, setSelectedUserId] = useState("");
  const [role, setRole] = useState("staff");
  const [title, setTitle] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const loadData = async () => {
      if (!companyId || !departmentId) {
        Alert.alert("Missing data", "Company or department details are missing.");
        setLoading(false);
        return;
      }

      try {
        const { data: membersData, error: membersError } = await supabase
          .from("company_members")
          .select("id, company_id, user_id, role")
          .eq("company_id", companyId);

        if (membersError) {
          Alert.alert("Error", membersError.message);
          setLoading(false);
          return;
        }

        const safeMembers = membersData ?? [];
        setCompanyMembers(safeMembers);

        const { data: deptMembersData, error: deptMembersError } =
          await supabase
            .from("department_members")
            .select("user_id")
            .eq("department_id", departmentId);

        if (deptMembersError) {
          Alert.alert("Error", deptMembersError.message);
          setLoading(false);
          return;
        }

        const existingIds = (deptMembersData ?? []).map(
          (row: ExistingDepartmentMemberRow) => row.user_id
        );
        setExistingDepartmentUserIds(existingIds);

        const userIds = [
          ...new Set(safeMembers.map((m) => m.user_id).filter(Boolean)),
        ];

        if (userIds.length > 0) {
          const { data: profilesData } = await supabase
            .from("profiles")
            .select("id, full_name, city, bio")
            .in("id", userIds);

          const map: Record<string, ProfileRow> = {};
          for (const row of profilesData ?? []) {
            map[row.id] = row;
          }
          setProfilesById(map);
        }

        // current user roles
        const { data: auth } = await supabase.auth.getUser();
        const uid = auth.user?.id;

        if (uid) {
          const { data: companyMember } = await supabase
            .from("company_members")
            .select("role")
            .eq("company_id", companyId)
            .eq("user_id", uid)
            .maybeSingle();

          const { data: deptMember } = await supabase
            .from("department_members")
            .select("role")
            .eq("department_id", departmentId)
            .eq("user_id", uid)
            .maybeSingle();

          // load permissions
          const { data: settings } = await supabase
            .from("department_settings")
            .select("*")
            .eq("department_id", departmentId)
            .maybeSingle();

          const companyRole = companyMember?.role?.toLowerCase() || "";
          const deptRole = deptMember?.role?.toLowerCase() || "";

          let allowed = false;

          if (["ceo", "director", "admin", "owner"].includes(companyRole)) {
            allowed = true;
          } else if (
            deptRole === "manager" &&
            settings?.can_manager_add_members
          ) {
            allowed = true;
          } else if (deptRole === "staff" && settings?.can_staff_add_members) {
            allowed = true;
          }

          setCanAdd(allowed);
        } else {
          setCanAdd(false);
        }

        setLoading(false);
      } catch (err: any) {
        Alert.alert("Error", err?.message ?? "Something went wrong.");
        setLoading(false);
      }
    };

    loadData();
  }, [companyId, departmentId]);

  const availableMembers = useMemo(() => {
    return companyMembers.filter(
      (member) => !existingDepartmentUserIds.includes(member.user_id)
    );
  }, [companyMembers, existingDepartmentUserIds]);

  const filteredMembers = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return availableMembers;

    return availableMembers.filter((member) => {
      const profile = profilesById[member.user_id];
      const fullName = profile?.full_name?.toLowerCase() ?? "";
      const city = profile?.city?.toLowerCase() ?? "";
      const companyRole = member.role?.toLowerCase() ?? "";
      const userId = member.user_id.toLowerCase();

      return (
        fullName.includes(term) ||
        city.includes(term) ||
        companyRole.includes(term) ||
        userId.includes(term)
      );
    });
  }, [availableMembers, profilesById, search]);

  const saveMember = async () => {
    if (!canAdd) {
      Alert.alert(
        "No permission",
        "You do not have permission to add members to this department."
      );
      return;
    }

    if (!departmentId) {
      Alert.alert("Missing department", "Department ID is missing.");
      return;
    }

    if (!selectedUserId) {
      Alert.alert(
        "Missing company employee",
        "Please choose a company employee."
      );
      return;
    }

    try {
      setSaving(true);

      const payload: Record<string, any> = {
        department_id: departmentId,
        user_id: selectedUserId,
        role,
      };

      if (title.trim()) {
        payload.title = title.trim();
      }

      const { error } = await supabase.from("department_members").insert(payload);

      setSaving(false);

      if (error) {
        Alert.alert("Save failed", error.message);
        return;
      }

      Keyboard.dismiss();
      Alert.alert("Success", "Department member added successfully.", [
        {
          text: "OK",
          onPress: () =>
            router.replace({
              pathname: "/company-stack/department/[departmentId]",
              params: { departmentId },
            }),
        },
      ]);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Something went wrong.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 12,
              paddingBottom: 28,
              flexGrow: 1,
            }}
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              onPress={() => {
                if (router.canGoBack()) router.back();
                else
                  router.replace({
                    pathname: "/company-stack/department/[departmentId]",
                    params: { departmentId },
                  });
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

            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: 24,
                padding: 20,
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <Text
                style={{
                  fontSize: 32,
                  fontWeight: "900",
                  color: "#111827",
                  marginBottom: 8,
                }}
              >
                Add Department Member
              </Text>

              <Text
                style={{
                  color: "#6b7280",
                  fontSize: 16,
                  lineHeight: 22,
                  marginBottom: 10,
                }}
              >
                Choose from company employees already inside{" "}
                {departmentName || "this department"}’s company.
              </Text>

              <View
                style={{
                  backgroundColor: "#f8fafc",
                  borderRadius: 16,
                  padding: 14,
                  marginTop: 6,
                  marginBottom: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                }}
              >
                <Text
                  style={{
                    fontSize: 14,
                    lineHeight: 21,
                    color: "#475569",
                  }}
                >
                  Company role stays the same. This screen only adds a department
                  assignment for a company employee.
                </Text>
              </View>

              {!canAdd && !loading && (
                <View
                  style={{
                    backgroundColor: "#fef2f2",
                    borderColor: "#fecaca",
                    borderWidth: 1,
                    borderRadius: 16,
                    padding: 14,
                    marginBottom: 18,
                  }}
                >
                  <Text
                    style={{
                      color: "#b91c1c",
                      fontWeight: "800",
                      marginBottom: 4,
                    }}
                  >
                    No permission
                  </Text>
                  <Text style={{ color: "#7f1d1d", lineHeight: 20 }}>
                    You do not have permission to add members to this department.
                  </Text>
                </View>
              )}

              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "800",
                  color: "#111827",
                  marginBottom: 8,
                  marginTop: 4,
                }}
              >
                Search Company Employees
              </Text>

              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search by name, city, company role, or user id"
                placeholderTextColor="#9ca3af"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  marginBottom: 18,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                }}
              />

              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "800",
                  color: "#111827",
                  marginBottom: 10,
                }}
              >
                Select Company Employee
              </Text>

              {loading ? (
                <View style={{ paddingVertical: 20, alignItems: "center" }}>
                  <ActivityIndicator />
                </View>
              ) : filteredMembers.length === 0 ? (
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: "#e5e7eb",
                    borderRadius: 18,
                    padding: 16,
                    marginBottom: 18,
                    backgroundColor: "#fafafa",
                  }}
                >
                  <Text style={{ color: "#6b7280", fontSize: 15 }}>
                    No available company employees to add to this department.
                  </Text>
                </View>
              ) : (
                <View style={{ marginBottom: 18 }}>
                  {filteredMembers.map((member) => {
                    const profile = profilesById[member.user_id];
                    const selected = selectedUserId === member.user_id;

                    return (
                      <Pressable
                        key={member.id}
                        onPress={() => canAdd && setSelectedUserId(member.user_id)}
                        style={{
                          borderWidth: 1,
                          borderColor: selected ? "#081534" : "#e5e7eb",
                          backgroundColor: selected ? "#eef2ff" : "#fff",
                          borderRadius: 18,
                          padding: 16,
                          marginBottom: 10,
                          opacity: canAdd ? 1 : 0.6,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 16,
                            fontWeight: "800",
                            color: "#111827",
                          }}
                        >
                          {profile?.full_name || "Unnamed employee"}
                        </Text>

                        <Text style={{ marginTop: 4, color: "#4b5563" }}>
                          Company Role: {member.role}
                        </Text>

                        {!!profile?.city && (
                          <Text style={{ marginTop: 2, color: "#4b5563" }}>
                            City: {profile.city}
                          </Text>
                        )}

                        <Text
                          selectable
                          style={{
                            marginTop: 4,
                            fontSize: 12,
                            color: "#6b7280",
                          }}
                        >
                          User ID: {member.user_id}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "800",
                  color: "#111827",
                  marginBottom: 10,
                }}
              >
                Department Role
              </Text>

              <View style={{ flexDirection: "row", gap: 10, marginBottom: 18 }}>
                {ROLE_OPTIONS.map((option) => {
                  const selected = role === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => canAdd && setRole(option)}
                      style={{
                        flex: 1,
                        paddingVertical: 14,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: selected ? "#081534" : "#d1d5db",
                        backgroundColor: selected ? "#081534" : "#fff",
                        alignItems: "center",
                        opacity: canAdd ? 1 : 0.6,
                      }}
                    >
                      <Text
                        style={{
                          color: selected ? "#fff" : "#111827",
                          fontWeight: "800",
                          fontSize: 16,
                        }}
                      >
                        {option}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "800",
                  color: "#111827",
                  marginBottom: 8,
                }}
              >
                Title (optional)
              </Text>

              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. HR Officer, Team Lead, Floor Support"
                placeholderTextColor="#9ca3af"
                editable={canAdd}
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  marginBottom: 22,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                  opacity: canAdd ? 1 : 0.6,
                }}
              />

              <Pressable
                onPress={saveMember}
                disabled={!canAdd || saving}
                style={{
                  backgroundColor: !canAdd || saving ? "#94a3b8" : "#081534",
                  paddingVertical: 18,
                  borderRadius: 20,
                  alignItems: "center",
                }}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text
                    style={{
                      color: "#fff",
                      fontWeight: "900",
                      fontSize: 18,
                    }}
                  >
                    Save Department Member
                  </Text>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}