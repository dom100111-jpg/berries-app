import { supabase } from "../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type DepartmentRow = {
  id: string;
  company_id: string;
  name: string;
};

type DepartmentMemberRow = {
  id: string;
  department_id: string;
  user_id: string;
  role: string | null;
  title?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
  city?: string | null;
  bio?: string | null;
};

type WorkspaceTab = "add" | "tasks" | "important" | "admin" | "chat";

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

function ActionTab({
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
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: active ? "#081534" : "#d1d5db",
        backgroundColor: active ? "#081534" : "#fff",
        marginRight: 10,
      }}
    >
      <Text
        style={{
          color: active ? "#fff" : "#111827",
          fontWeight: "800",
          fontSize: 15,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function DepartmentWorkspaceScreen() {
  const { departmentId } = useLocalSearchParams<{ departmentId: string }>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [department, setDepartment] = useState<DepartmentRow | null>(null);
  const [allDepartments, setAllDepartments] = useState<DepartmentRow[]>([]);
  const [members, setMembers] = useState<DepartmentMemberRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [errorText, setErrorText] = useState("");

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("important");
  const [memberSearch, setMemberSearch] = useState("");

  const loadData = async () => {
    if (!departmentId) {
      setErrorText("Missing department ID.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: deptData, error: deptError } = await supabase
        .from("departments")
        .select("id, company_id, name")
        .eq("id", departmentId)
        .limit(1)
        .maybeSingle();

      if (deptError) {
        setErrorText(`Department error: ${deptError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!deptData) {
        setErrorText("Department not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setDepartment(deptData);

      const { data: allDeptData, error: allDeptError } = await supabase
        .from("departments")
        .select("id, company_id, name")
        .eq("company_id", deptData.company_id)
        .order("name", { ascending: true });

      if (allDeptError) {
        setErrorText(`Departments list error: ${allDeptError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setAllDepartments(allDeptData ?? []);

      const { data: memberData, error: memberError } = await supabase
        .from("department_members")
        .select("id, department_id, user_id, role, title")
        .eq("department_id", departmentId);

      if (memberError) {
        setErrorText(`Department members error: ${memberError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembers = memberData ?? [];
      setMembers(safeMembers);

      const userIds = [...new Set(safeMembers.map((m) => m.user_id).filter(Boolean))];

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
      } else {
        setProfilesById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [departmentId]);

  const filteredMembers = useMemo(() => {
    const term = memberSearch.trim().toLowerCase();
    if (!term) return members;

    return members.filter((member) => {
      const profile = profilesById[member.user_id];
      const fullName = profile?.full_name?.toLowerCase() ?? "";
      const city = profile?.city?.toLowerCase() ?? "";
      const role = member.role?.toLowerCase() ?? "";
      const title = member.title?.toLowerCase() ?? "";
      const userId = member.user_id.toLowerCase();

      return (
        fullName.includes(term) ||
        city.includes(term) ||
        role.includes(term) ||
        title.includes(term) ||
        userId.includes(term)
      );
    });
  }, [memberSearch, members, profilesById]);

  const renderMembersList = () => {
    if (filteredMembers.length === 0) {
      return (
        <Card title={`Department Members (${members.length})`}>
          <Text style={{ color: "#6b7280", fontSize: 16 }}>
            {members.length === 0
              ? "No department members yet."
              : "No members match your search."}
          </Text>
        </Card>
      );
    }

    return (
      <Card title={`Department Members (${members.length})`}>
        {filteredMembers.map((member, index) => {
          const profile = profilesById[member.user_id];
          return (
            <View
              key={member.id}
              style={{
                paddingVertical: 12,
                borderBottomWidth: index === filteredMembers.length - 1 ? 0 : 1,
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

              <Text style={{ marginTop: 4, fontSize: 15, color: "#374151" }}>
                Department Role: {member.role ?? "None"}
              </Text>

              {!!member.title && (
                <Text style={{ marginTop: 2, fontSize: 15, color: "#374151" }}>
                  Title: {member.title}
                </Text>
              )}

              {!!profile?.city && (
                <Text style={{ marginTop: 2, fontSize: 15, color: "#374151" }}>
                  City: {profile.city}
                </Text>
              )}

              <Text selectable style={{ marginTop: 4, fontSize: 12, color: "#6b7280" }}>
                User ID: {member.user_id}
              </Text>
            </View>
          );
        })}
      </Card>
    );
  };

  const renderActiveWorkspace = () => {
    if (!department) return null;

    if (activeTab === "add") {
      return (
        <>
          <Card title="Add Department Member">
            <Text
              style={{
                color: "#6b7280",
                fontSize: 16,
                lineHeight: 22,
                marginBottom: 16,
              }}
            >
              Recruit from company employees already inside the company, then assign a role for this department.
            </Text>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/add-department-member",
                  params: {
                    departmentId: department.id,
                    companyId: department.company_id,
                    departmentName: department.name,
                  },
                })
              }
              style={{
                backgroundColor: "#081534",
                borderRadius: 20,
                paddingVertical: 16,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17 }}>
                + Add Department Member
              </Text>
            </Pressable>
          </Card>

          {renderMembersList()}
        </>
      );
    }

  if (activeTab === "tasks") {
  return (
    <Card title="Unit Tasks">
      <Text
        style={{
          color: "#6b7280",
          fontSize: 16,
          lineHeight: 24,
          marginBottom: 16,
        }}
      >
        Tasks are now managed under Units only. Open the unit task engine from here.
      </Text>

      <Pressable
        onPress={() =>
          router.push({
            pathname: "/company-stack/department-tasks/[departmentId]",
            params: { departmentId: department.id },
          })
        }
        style={{
          backgroundColor: "#081534",
          borderRadius: 20,
          paddingVertical: 16,
          alignItems: "center",
        }}
      >
        <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17 }}>
          Open Unit Task Engine
        </Text>
      </Pressable>
    </Card>
  );
}

   if (activeTab === "important") {
  return (
    <Card title="Important Things">
      <Pressable
        onPress={() =>
          router.push({
            pathname: "/company-stack/department-posts/[departmentId]",
            params: { departmentId: department.id },
          })
        }
        style={{
          backgroundColor: "#081534",
          padding: 16,
          borderRadius: 16,
        }}
      >
        <Text style={{ color: "#fff", textAlign: "center" }}>
          Open Department Important Board
        </Text>
      </Pressable>
    </Card>
  );
}

    if (activeTab === "admin") {
  return (
    <Card title="Department Admin / Permissions">
      <Text
        style={{
          color: "#6b7280",
          fontSize: 16,
          lineHeight: 24,
          marginBottom: 16,
        }}
      >
        Open department rules, admin settings, and permission controls.
      </Text>

      <Pressable
        onPress={() =>
          router.push({
            pathname: "/company-stack/department-admin/[departmentId]",
            params: { departmentId: department.id },
          })
        }
        style={{
          backgroundColor: "#081534",
          borderRadius: 20,
          paddingVertical: 16,
          alignItems: "center",
        }}
      >
        <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17 }}>
          Open Department Admin
        </Text>
      </Pressable>
    </Card>
  );
}

    if (activeTab === "chat") {
  return (
    <Card title="Department Chat">
      <Text
        style={{
          color: "#6b7280",
          fontSize: 16,
          lineHeight: 24,
          marginBottom: 16,
        }}
      >
        Open the live department chat for everyone in {department.name}.
      </Text>

      <Pressable
        onPress={() =>
          router.push({
            pathname: "/company-stack/department-chat/[departmentId]",
            params: { departmentId: department.id },
          })
        }
        style={{
          backgroundColor: "#081534",
          borderRadius: 20,
          paddingVertical: 16,
          alignItems: "center",
        }}
      >
        <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17 }}>
          Open Department Chat
        </Text>
      </Pressable>
    </Card>
  );
}

    return null;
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
          paddingBottom: 32,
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

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading department workspace...
            </Text>
          </View>
        ) : (
          <>
            <Text
              style={{
                fontSize: 32,
                fontWeight: "900",
                color: "#0f172a",
                textAlign: "center",
                marginBottom: 8,
              }}
            >
              {department?.name ?? "Department"}
            </Text>

            <Text
              style={{
                fontSize: 15,
                lineHeight: 22,
                color: "#6b7280",
                textAlign: "center",
                marginBottom: 16,
              }}
            >
              Department workspace
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 6, marginBottom: 12 }}
            >
              {allDepartments.map((item) => {
                const active = item.id === department?.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() =>
                      router.replace({
                        pathname: "/company-stack/department/[departmentId]",
                        params: { departmentId: item.id },
                      })
                    }
                    style={{
                      paddingVertical: 12,
                      paddingHorizontal: 18,
                      borderRadius: 18,
                      borderWidth: 1,
                      borderColor: active ? "#081534" : "#d1d5db",
                      backgroundColor: active ? "#081534" : "#fff",
                      marginRight: 10,
                    }}
                  >
                    <Text
                      style={{
                        color: active ? "#fff" : "#111827",
                        fontWeight: "800",
                        fontSize: 15,
                      }}
                    >
                      {item.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 4, marginBottom: 16 }}
            >
              <ActionTab
                label="+ Add Member"
                active={activeTab === "add"}
                onPress={() => setActiveTab("add")}
              />
              <ActionTab
  label="Tasks"
  active={activeTab === "tasks"}
  onPress={() => setActiveTab("tasks")}
/>
              <ActionTab
                label="Important"
                active={activeTab === "important"}
                onPress={() => setActiveTab("important")}
              />
              <ActionTab
                label="Admin"
                active={activeTab === "admin"}
                onPress={() => setActiveTab("admin")}
              />
              <ActionTab
                label="Chat"
                active={activeTab === "chat"}
                onPress={() => setActiveTab("chat")}
              />
            </ScrollView>

            {renderActiveWorkspace()}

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