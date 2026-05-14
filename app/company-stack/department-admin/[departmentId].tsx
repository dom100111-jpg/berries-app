import { supabase } from "../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type DepartmentRow = {
  id: string;
  company_id: string;
  name: string;
};

type DepartmentMemberRow = {
  role: string | null;
};

type CompanyMemberRow = {
  role: string;
};

type DepartmentSettingsRow = {
  id: string;
  department_id: string;
  can_manager_add_members: boolean;
  can_staff_add_members: boolean;
  can_manager_post_tv: boolean;
  can_staff_post_tv: boolean;
  can_manager_chat: boolean;
  can_staff_chat: boolean;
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

function PermissionRow({
  label,
  value,
  onChange,
  description,
  disabled = false,
}: {
  label: string;
  value: boolean;
  onChange: (next: boolean) => void;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <View
      style={{
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: "#eef2f7",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text
            style={{
              fontSize: 16,
              fontWeight: "800",
              color: "#111827",
            }}
          >
            {label}
          </Text>

          {!!description && (
            <Text
              style={{
                marginTop: 4,
                color: "#6b7280",
                fontSize: 14,
                lineHeight: 20,
              }}
            >
              {description}
            </Text>
          )}
        </View>

        <Switch value={value} onValueChange={onChange} disabled={disabled} />
      </View>
    </View>
  );
}

export default function DepartmentAdminScreen() {
  const { departmentId } = useLocalSearchParams<{ departmentId: string }>();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [department, setDepartment] = useState<DepartmentRow | null>(null);
  const [companyRole, setCompanyRole] = useState<string>("");
  const [departmentRole, setDepartmentRole] = useState<string>("");
  const [settingsId, setSettingsId] = useState<string>("");

  const [canManagerAddMembers, setCanManagerAddMembers] = useState(true);
  const [canStaffAddMembers, setCanStaffAddMembers] = useState(false);
  const [canManagerPostTv, setCanManagerPostTv] = useState(true);
  const [canStaffPostTv, setCanStaffPostTv] = useState(false);
  const [canManagerChat, setCanManagerChat] = useState(true);
  const [canStaffChat, setCanStaffChat] = useState(true);

  const [errorText, setErrorText] = useState("");

  const canEdit =
    ["ceo", "director", "admin", "owner", "manager"].includes(
      (companyRole || "").toLowerCase()
    ) || (departmentRole || "").toLowerCase() === "manager";

  const loadData = async () => {
    if (!departmentId) {
      setErrorText("Missing department ID.");
      setLoading(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        return;
      }

      const { data: deptData, error: deptError } = await supabase
        .from("departments")
        .select("id, company_id, name")
        .eq("id", departmentId)
        .limit(1)
        .maybeSingle();

      if (deptError) {
        setErrorText(`Department error: ${deptError.message}`);
        setLoading(false);
        return;
      }

      if (!deptData) {
        setErrorText("Department not found.");
        setLoading(false);
        return;
      }

      setDepartment(deptData);

      const { data: companyMember, error: companyMemberError } = await supabase
        .from("company_members")
        .select("role")
        .eq("company_id", deptData.company_id)
        .eq("user_id", uid)
        .limit(1)
        .maybeSingle();

      if (companyMemberError) {
        setErrorText(`Company role error: ${companyMemberError.message}`);
        setLoading(false);
        return;
      }

      setCompanyRole((companyMember as CompanyMemberRow | null)?.role ?? "");

      const { data: deptMember, error: deptMemberError } = await supabase
        .from("department_members")
        .select("role")
        .eq("department_id", departmentId)
        .eq("user_id", uid)
        .limit(1)
        .maybeSingle();

      if (deptMemberError) {
        setErrorText(`Department role error: ${deptMemberError.message}`);
        setLoading(false);
        return;
      }

      setDepartmentRole((deptMember as DepartmentMemberRow | null)?.role ?? "");

      const { data: settingsData, error: settingsError } = await supabase
        .from("department_settings")
        .select(
          "id, department_id, can_manager_add_members, can_staff_add_members, can_manager_post_tv, can_staff_post_tv, can_manager_chat, can_staff_chat"
        )
        .eq("department_id", departmentId)
        .limit(1)
        .maybeSingle();

      if (settingsError) {
        setErrorText(`Settings error: ${settingsError.message}`);
        setLoading(false);
        return;
      }

      if (settingsData) {
        const row = settingsData as DepartmentSettingsRow;
        setSettingsId(row.id);
        setCanManagerAddMembers(row.can_manager_add_members);
        setCanStaffAddMembers(row.can_staff_add_members);
        setCanManagerPostTv(row.can_manager_post_tv);
        setCanStaffPostTv(row.can_staff_post_tv);
        setCanManagerChat(row.can_manager_chat);
        setCanStaffChat(row.can_staff_chat);
      } else {
        const { data: inserted, error: insertError } = await supabase
          .from("department_settings")
          .insert({
            department_id: departmentId,
            can_manager_add_members: true,
            can_staff_add_members: false,
            can_manager_post_tv: true,
            can_staff_post_tv: false,
            can_manager_chat: true,
            can_staff_chat: true,
          })
          .select(
            "id, department_id, can_manager_add_members, can_staff_add_members, can_manager_post_tv, can_staff_post_tv, can_manager_chat, can_staff_chat"
          )
          .single();

        if (insertError) {
          setErrorText(`Create settings error: ${insertError.message}`);
          setLoading(false);
          return;
        }

        const row = inserted as DepartmentSettingsRow;
        setSettingsId(row.id);
        setCanManagerAddMembers(row.can_manager_add_members);
        setCanStaffAddMembers(row.can_staff_add_members);
        setCanManagerPostTv(row.can_manager_post_tv);
        setCanStaffPostTv(row.can_staff_post_tv);
        setCanManagerChat(row.can_manager_chat);
        setCanStaffChat(row.can_staff_chat);
      }

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [departmentId]);

  const saveSettings = async () => {
    if (!settingsId) {
      Alert.alert("Missing settings", "Department settings record is missing.");
      return;
    }

    if (!canEdit) {
      Alert.alert(
        "No permission",
        "You do not have permission to edit department settings."
      );
      return;
    }

    try {
      setSaving(true);

      const { error } = await supabase
        .from("department_settings")
        .update({
          can_manager_add_members: canManagerAddMembers,
          can_staff_add_members: canStaffAddMembers,
          can_manager_post_tv: canManagerPostTv,
          can_staff_post_tv: canStaffPostTv,
          can_manager_chat: canManagerChat,
          can_staff_chat: canStaffChat,
          updated_at: new Date().toISOString(),
        })
        .eq("id", settingsId);

      setSaving(false);

      if (error) {
        Alert.alert("Save failed", error.message);
        return;
      }

      Alert.alert("Success", "Department permissions updated.");
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Something went wrong.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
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
            else {
              router.replace({
                pathname: "/company-stack/department/[departmentId]",
                params: { departmentId: departmentId ?? "" },
              });
            }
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
              Loading department admin...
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
                marginBottom: 6,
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
                marginBottom: 18,
              }}
            >
              Department Admin / Permissions
            </Text>

            <Card title="Access Summary">
              <Text style={{ fontSize: 16, lineHeight: 26 }}>
                <Text style={{ fontWeight: "800" }}>Company Role: </Text>
                {companyRole || "None"}
              </Text>
              <Text style={{ fontSize: 16, lineHeight: 26 }}>
                <Text style={{ fontWeight: "800" }}>Department Role: </Text>
                {departmentRole || "None"}
              </Text>
              <Text style={{ fontSize: 16, lineHeight: 26 }}>
                <Text style={{ fontWeight: "800" }}>Can Edit: </Text>
                {canEdit ? "Yes" : "No"}
              </Text>
            </Card>

            <Card title="Department Team Permissions">
              <PermissionRow
                label="Managers can add members"
                value={canManagerAddMembers}
                onChange={setCanManagerAddMembers}
                description="Allow department managers to assign company employees into this department."
                disabled={!canEdit}
              />

              <PermissionRow
                label="Staff can add members"
                value={canStaffAddMembers}
                onChange={setCanStaffAddMembers}
                description="Allow regular department staff to assign company employees into this department."
                disabled={!canEdit}
              />

              <PermissionRow
                label="Managers can post to Department TV"
                value={canManagerPostTv}
                onChange={setCanManagerPostTv}
                description="Allow managers to publish notices, announcements, adverts, and recruitment posts."
                disabled={!canEdit}
              />

              <PermissionRow
                label="Staff can post to Department TV"
                value={canStaffPostTv}
                onChange={setCanStaffPostTv}
                description="Allow staff members to post on the Department TV."
                disabled={!canEdit}
              />

              <PermissionRow
                label="Managers can chat"
                value={canManagerChat}
                onChange={setCanManagerChat}
                description="Allow managers to send messages in department chat."
                disabled={!canEdit}
              />

              <View style={{ borderBottomWidth: 0 }}>
                <PermissionRow
                  label="Staff can chat"
                  value={canStaffChat}
                  onChange={setCanStaffChat}
                  description="Allow staff members to send messages in department chat."
                  disabled={!canEdit}
                />
              </View>
            </Card>

            <Card title="Admin Actions">
              <Pressable
                onPress={saveSettings}
                disabled={saving || !canEdit}
                style={{
                  backgroundColor: saving || !canEdit ? "#94a3b8" : "#081534",
                  borderRadius: 20,
                  paddingVertical: 16,
                  alignItems: "center",
                }}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 17 }}>
                    Save Department Permissions
                  </Text>
                )}
              </Pressable>

              {!canEdit && (
                <Text
                  style={{
                    marginTop: 12,
                    color: "#b91c1c",
                    fontSize: 14,
                    lineHeight: 20,
                  }}
                >
                  You can view these settings, but only department managers or
                  higher company roles can change them.
                </Text>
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