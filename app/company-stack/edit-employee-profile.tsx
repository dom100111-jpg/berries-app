import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string | null;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  role: string | null;
  member_status?: string | null;
};

export default function EditEmployeeProfileScreen() {
  const params = useLocalSearchParams<{
    userId?: string;
    memberId?: string;
    companyId?: string;
  }>();

  const userId = String(params.userId || "");
  const memberId = String(params.memberId || "");
  const companyId = String(params.companyId || "");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [viewerMembership, setViewerMembership] = useState<CompanyMemberRow | null>(null);
  const [employeeMembership, setEmployeeMembership] = useState<CompanyMemberRow | null>(null);
  const [fullName, setFullName] = useState("");
  const [errorText, setErrorText] = useState("");

  const canEditRole = (role: string) => {
    const r = role.toLowerCase();
    return ["ceo", "director", "admin", "owner", "hr", "payroll_admin"].includes(r);
  };

  const loadData = async () => {
    try {
      setErrorText("");

      if (!companyId || (!userId && !memberId)) {
        setErrorText("Missing employee or company information.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const viewerId = authData.user?.id;

      if (!viewerId) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: viewerMember, error: viewerMemberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, full_name, email, phone, role, member_status")
        .eq("company_id", companyId)
        .eq("user_id", viewerId)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (viewerMemberError) {
        setErrorText(`Membership error: ${viewerMemberError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!viewerMember) {
        setErrorText("You are not an active member of this company.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!canEditRole(viewerMember.role || "")) {
        setErrorText("Only CEO / Admin / HR can edit employee profiles.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setViewerMembership(viewerMember);

      let query = supabase
        .from("company_members")
        .select("id, company_id, user_id, full_name, email, phone, role, member_status")
        .eq("company_id", companyId)
        .limit(1);

      if (memberId) {
        query = query.eq("id", memberId);
      } else {
        query = query.eq("user_id", userId);
      }

      const { data: employeeMember, error: employeeMemberError } =
        await query.maybeSingle();

      if (employeeMemberError) {
        setErrorText(`Employee membership error: ${employeeMemberError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!employeeMember) {
        setErrorText("Employee membership not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setEmployeeMembership(employeeMember);

      if (employeeMember.user_id) {
        const { data: profileRow, error: profileError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .eq("id", employeeMember.user_id)
          .limit(1)
          .maybeSingle();

        if (profileError) {
          setErrorText(`Profile error: ${profileError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        setFullName(profileRow?.full_name || employeeMember.full_name || "");
      } else {
        setFullName(employeeMember.full_name || "");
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
  }, [userId, memberId, companyId]);

  const handleSave = async () => {
    if (!employeeMembership) {
      Alert.alert("Missing employee", "Employee membership is missing.");
      return;
    }

    if (!fullName.trim()) {
      Alert.alert("Missing name", "Please enter the employee name.");
      return;
    }

    try {
      setSaving(true);

      const cleanName = fullName.trim();

      const { error: memberUpdateError } = await supabase
        .from("company_members")
        .update({
          full_name: cleanName,
          updated_at: new Date().toISOString(),
        })
        .eq("id", employeeMembership.id)
        .eq("company_id", employeeMembership.company_id);

      if (memberUpdateError) {
        setSaving(false);
        Alert.alert("Save failed", memberUpdateError.message);
        return;
      }

      if (employeeMembership.user_id) {
        const { error: profileError } = await supabase.from("profiles").upsert(
          {
            id: employeeMembership.user_id,
            full_name: cleanName,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );

        if (profileError) {
          setSaving(false);
          Alert.alert("Profile save failed", profileError.message);
          return;
        }
      }

      setSaving(false);
      Alert.alert("Saved", "Employee profile name updated successfully.", [
        {
          text: "OK",
          onPress: () => router.back(),
        },
      ]);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Could not save employee profile.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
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
            Edit Employee Profile
          </Text>

          <Text
            style={{
              fontSize: 15,
              lineHeight: 22,
              color: "#6b7280",
              marginBottom: 18,
            }}
          >
            CEO, Admin, and HR can rename imported and claimed employee profiles.
          </Text>

          {loading ? (
            <View style={{ paddingTop: 40, alignItems: "center" }}>
              <ActivityIndicator />
              <Text style={{ marginTop: 10, color: "#6b7280" }}>
                Loading employee profile...
              </Text>
            </View>
          ) : (
            <>
              <View
                style={{
                  backgroundColor: "#081534",
                  borderRadius: 28,
                  padding: 20,
                  marginBottom: 16,
                }}
              >
                <Text
                  style={{
                    color: "#cbd5e1",
                    fontSize: 13,
                    fontWeight: "800",
                    marginBottom: 10,
                    letterSpacing: 0.6,
                  }}
                >
                  EMPLOYEE DETAILS
                </Text>

                <Text
                  style={{
                    color: "#fff",
                    fontSize: 28,
                    fontWeight: "900",
                    marginBottom: 8,
                  }}
                >
                  {fullName.trim() || "Unnamed Employee"}
                </Text>

                <Text style={{ color: "#dbeafe", fontSize: 15, lineHeight: 24 }}>
                  Role: {employeeMembership?.role || "Unknown"}
                </Text>

                <Text style={{ color: "#dbeafe", fontSize: 14, lineHeight: 22, marginTop: 8 }}>
                  Member ID: {employeeMembership?.id || "None"}
                </Text>

                <Text style={{ color: "#dbeafe", fontSize: 14, lineHeight: 22 }}>
                  User ID: {employeeMembership?.user_id || "Not joined app yet"}
                </Text>
              </View>

              <View
                style={{
                  backgroundColor: "#ffffff",
                  borderRadius: 24,
                  padding: 20,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  marginBottom: 16,
                }}
              >
                <Text
                  style={{
                    fontSize: 16,
                    fontWeight: "800",
                    color: "#111827",
                    marginBottom: 8,
                  }}
                >
                  Full Name
                </Text>

                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Enter employee full name"
                  placeholderTextColor="#9ca3af"
                  style={{
                    borderWidth: 1,
                    borderColor: "#d1d5db",
                    borderRadius: 18,
                    paddingHorizontal: 16,
                    paddingVertical: 18,
                    backgroundColor: "#fff",
                    fontSize: 18,
                    color: "#111827",
                    marginBottom: 16,
                  }}
                />

                <Pressable
                  onPress={handleSave}
                  disabled={saving}
                  style={{
                    backgroundColor: "#081534",
                    paddingVertical: 16,
                    borderRadius: 18,
                    alignItems: "center",
                    opacity: saving ? 0.7 : 1,
                  }}
                >
                  {saving ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: "#fff", fontSize: 16, fontWeight: "900" }}>
                      Save Profile Name
                    </Text>
                  )}
                </Pressable>
              </View>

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
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}