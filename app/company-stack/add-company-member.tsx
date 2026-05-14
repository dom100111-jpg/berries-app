import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  Text,
  TextInput,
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

type CompanyRow = {
  id: string;
  name: string | null;
  code: string | null;
};

function RoleChip({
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
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 999,
        backgroundColor: active ? "#081534" : "#ffffff",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#d1d5db",
        marginRight: 10,
        marginBottom: 10,
      }}
    >
      <Text
        style={{
          color: active ? "#ffffff" : "#111827",
          fontWeight: "800",
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function readParam(value?: string | string[]) {
  if (Array.isArray(value)) return value[0] || "";
  return value || "";
}

export default function AddCompanyMemberScreen() {
  const params = useLocalSearchParams<{
    fullName?: string | string[];
    city?: string | string[];
    email?: string | string[];
    phone?: string | string[];
    note?: string | string[];
    role?: string | string[];
    applicantUserId?: string | string[];
    applicationId?: string | string[];
    jobId?: string | string[];
    hired?: string | string[];
  }>();

  const hiredFullName = readParam(params.fullName);
  const hiredCity = readParam(params.city);
  const hiredEmail = readParam(params.email);
  const hiredPhone = readParam(params.phone);
  const hiredNote = readParam(params.note);
  const hiredRole = readParam(params.role);
  const hiredApplicantUserId = readParam(params.applicantUserId);
  const hiredApplicationId = readParam(params.applicationId);
  const hiredJobId = readParam(params.jobId);
  const hiredFlag = readParam(params.hired);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [viewerMember, setViewerMember] = useState<CompanyMemberRow | null>(null);
  const [errorText, setErrorText] = useState("");

  const [fullName, setFullName] = useState("");
  const [city, setCity] = useState("");
  const [note, setNote] = useState("");
  const [invitedEmail, setInvitedEmail] = useState("");
  const [invitedPhone, setInvitedPhone] = useState("");
  const [selectedRole, setSelectedRole] = useState("staff");

  const roles = ["ceo", "director", "manager", "staff", "admin", "hr", "payroll_admin"];

  const cameFromHiredFlow = useMemo(() => {
    return (
      hiredFlag === "1" ||
      !!hiredFullName ||
      !!hiredEmail ||
      !!hiredPhone ||
      !!hiredApplicantUserId ||
      !!hiredApplicationId
    );
  }, [
    hiredFlag,
    hiredFullName,
    hiredEmail,
    hiredPhone,
    hiredApplicantUserId,
    hiredApplicationId,
  ]);

  const canManage = (role: string) => {
    const r = role.toLowerCase();
    return ["ceo", "director", "admin", "owner", "hr", "payroll_admin"].includes(r);
  };

  useEffect(() => {
    if (hiredFullName) setFullName(hiredFullName);
    if (hiredCity) setCity(hiredCity);
    if (hiredNote) setNote(hiredNote);
    if (hiredEmail) setInvitedEmail(hiredEmail);
    if (hiredPhone) setInvitedPhone(hiredPhone);

    if (hiredRole && roles.includes(hiredRole.toLowerCase())) {
      setSelectedRole(hiredRole.toLowerCase());
    } else if (cameFromHiredFlow) {
      setSelectedRole("staff");
    }
  }, [
    hiredFullName,
    hiredCity,
    hiredNote,
    hiredEmail,
    hiredPhone,
    hiredRole,
    cameFromHiredFlow,
  ]);

  const buildInviteMessage = () => {
    const personName = fullName.trim() || "Employee";
    const companyName = company?.name || "your company";
    const code = company?.code || "";
    const appLink = "DOWNLOAD_APP_LINK_HERE";

    return [
      `Hello ${personName},`,
      "",
      `Congratulations. You have been hired to join ${companyName}.`,
      "",
      "Next steps:",
      "1. Download the Berries app using this link:",
      appLink,
      "",
      "2. Log in using your existing Berries account.",
      invitedEmail.trim()
        ? `Use this email if needed: ${invitedEmail.trim()}`
        : "Use the same account you used when applying.",
      "",
      "3. Open the company join flow and enter this company code:",
      code,
      "",
      "4. Your company invitation has already been prepared inside the company system.",
      "",
      `Role prepared for you: ${selectedRole}`,
      "",
      "Welcome to the team.",
    ]
      .filter(Boolean)
      .join("\n");
  };

  const shareInviteMessage = async () => {
    try {
      const message = buildInviteMessage();
      await Share.share({
        title: "Company Invitation",
        message,
      });
    } catch (err: any) {
      Alert.alert("Share failed", err?.message || "Could not open share options.");
    }
  };

  const showSavedInviteOptions = () => {
    Alert.alert(
      "Employee saved",
      "The hired employee details were saved. You can now share the join message with company code and app instructions.",
      [
        {
          text: "Copy / Share Invite",
          onPress: async () => {
            await shareInviteMessage();
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/employees");
          },
        },
        {
          text: "Back",
          onPress: () => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/employees");
          },
          style: "cancel",
        },
      ]
    );
  };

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

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) {
        setErrorText(`Membership error: ${memberError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!memberRow) {
        setErrorText("No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!canManage(memberRow.role || "")) {
        setErrorText("Only CEO / Admin / HR can add company employees.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setViewerMember(memberRow);

      const { data: companyRow, error: companyError } = await supabase
        .from("companies")
        .select("id, name, code")
        .eq("id", memberRow.company_id)
        .limit(1)
        .maybeSingle();

      if (companyError) {
        setErrorText(`Company error: ${companyError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompany(companyRow ?? null);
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

  const handleSave = async () => {
    if (!viewerMember?.company_id) {
      Alert.alert("Missing company", "Company information is missing.");
      return;
    }

    if (!fullName.trim()) {
      Alert.alert("Missing name", "Please enter employee full name.");
      return;
    }

    try {
      setSaving(true);

      const payload: Record<string, any> = {
        company_id: viewerMember.company_id,
        full_name: fullName.trim(),
        city: city.trim() || null,
        note: note.trim() || null,
        intended_role: selectedRole,
        invite_status: "pending",
        invited_email: invitedEmail.trim().toLowerCase() || null,
        invited_phone: invitedPhone.trim() || null,
        invited_by: viewerMember.user_id,
      };

      const { error } = await supabase.from("company_employee_invites").insert(payload);

      if (error) {
        setSaving(false);
        Alert.alert("Save failed", error.message);
        return;
      }

      setSaving(false);
      showSavedInviteOptions();

      if (!cameFromHiredFlow) {
        setFullName("");
        setCity("");
        setNote("");
        setInvitedEmail("");
        setInvitedPhone("");
        setSelectedRole("staff");
      }
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Could not save employee.");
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
            Add Company Employee
          </Text>

          <Text
            style={{
              fontSize: 15,
              lineHeight: 22,
              color: "#6b7280",
              marginBottom: 18,
            }}
          >
            Save an invited employee outside the app first, then share the company invitation message with app link and company code.
          </Text>

          {cameFromHiredFlow ? (
            <View
              style={{
                backgroundColor: "#eef4ff",
                borderWidth: 1,
                borderColor: "#c9dcff",
                borderRadius: 22,
                padding: 16,
                marginBottom: 16,
              }}
            >
              <Text
                style={{
                  color: "#23408e",
                  fontSize: 12,
                  fontWeight: "900",
                  letterSpacing: 1,
                  marginBottom: 8,
                }}
              >
                HIRED APPLICANT LINKED
              </Text>

              <Text
                style={{
                  color: "#081534",
                  fontSize: 15,
                  fontWeight: "800",
                  lineHeight: 22,
                }}
              >
                This screen was opened from a hired applicant. Check the details below, then save the employee invite.
              </Text>

              {!!hiredApplicantUserId ? (
                <Text style={{ color: "#475569", marginTop: 10, fontWeight: "600" }}>
                  Applicant User ID: {hiredApplicantUserId}
                </Text>
              ) : null}

              {!!hiredApplicationId ? (
                <Text style={{ color: "#475569", marginTop: 4, fontWeight: "600" }}>
                  Application ID: {hiredApplicationId}
                </Text>
              ) : null}

              {!!hiredJobId ? (
                <Text style={{ color: "#475569", marginTop: 4, fontWeight: "600" }}>
                  Job ID: {hiredJobId}
                </Text>
              ) : null}
            </View>
          ) : null}

          {loading ? (
            <View style={{ paddingTop: 40, alignItems: "center" }}>
              <ActivityIndicator />
              <Text style={{ marginTop: 10, color: "#6b7280" }}>
                Loading company...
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
                  COMPANY INVITATION
                </Text>

                <Text
                  style={{
                    color: "#fff",
                    fontSize: 28,
                    fontWeight: "900",
                    marginBottom: 8,
                  }}
                >
                  {company?.name || "Company"}
                </Text>

                <Text style={{ color: "#dbeafe", fontSize: 15, lineHeight: 24 }}>
                  Company Code: {company?.code || "None"}
                </Text>

                <Text style={{ color: "#dbeafe", fontSize: 14, lineHeight: 22, marginTop: 8 }}>
                  Your role: {viewerMember?.role || "Unknown"}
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
                <Text style={{ fontSize: 16, fontWeight: "800", color: "#111827", marginBottom: 8 }}>
                  Full Name
                </Text>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Enter full name"
                  placeholderTextColor="#9ca3af"
                  style={{
                    borderWidth: 1,
                    borderColor: "#d1d5db",
                    borderRadius: 18,
                    paddingHorizontal: 16,
                    paddingVertical: 16,
                    marginBottom: 16,
                    backgroundColor: "#fff",
                    fontSize: 16,
                    color: "#111827",
                  }}
                />

                <Text style={{ fontSize: 16, fontWeight: "800", color: "#111827", marginBottom: 8 }}>
                  City
                </Text>
                <TextInput
                  value={city}
                  onChangeText={setCity}
                  placeholder="Enter city"
                  placeholderTextColor="#9ca3af"
                  style={{
                    borderWidth: 1,
                    borderColor: "#d1d5db",
                    borderRadius: 18,
                    paddingHorizontal: 16,
                    paddingVertical: 16,
                    marginBottom: 16,
                    backgroundColor: "#fff",
                    fontSize: 16,
                    color: "#111827",
                  }}
                />

                <Text style={{ fontSize: 16, fontWeight: "800", color: "#111827", marginBottom: 8 }}>
                  Email
                </Text>
                <TextInput
                  value={invitedEmail}
                  onChangeText={setInvitedEmail}
                  placeholder="Enter employee email"
                  placeholderTextColor="#9ca3af"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={{
                    borderWidth: 1,
                    borderColor: "#d1d5db",
                    borderRadius: 18,
                    paddingHorizontal: 16,
                    paddingVertical: 16,
                    marginBottom: 16,
                    backgroundColor: "#fff",
                    fontSize: 16,
                    color: "#111827",
                  }}
                />

                <Text style={{ fontSize: 16, fontWeight: "800", color: "#111827", marginBottom: 8 }}>
                  Phone
                </Text>
                <TextInput
                  value={invitedPhone}
                  onChangeText={setInvitedPhone}
                  placeholder="Enter phone"
                  placeholderTextColor="#9ca3af"
                  style={{
                    borderWidth: 1,
                    borderColor: "#d1d5db",
                    borderRadius: 18,
                    paddingHorizontal: 16,
                    paddingVertical: 16,
                    marginBottom: 16,
                    backgroundColor: "#fff",
                    fontSize: 16,
                    color: "#111827",
                  }}
                />

                <Text style={{ fontSize: 16, fontWeight: "800", color: "#111827", marginBottom: 8 }}>
                  Bio / Note
                </Text>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Optional note"
                  placeholderTextColor="#9ca3af"
                  multiline
                  style={{
                    borderWidth: 1,
                    borderColor: "#d1d5db",
                    borderRadius: 18,
                    paddingHorizontal: 16,
                    paddingVertical: 16,
                    minHeight: 110,
                    marginBottom: 16,
                    backgroundColor: "#fff",
                    fontSize: 16,
                    color: "#111827",
                    textAlignVertical: "top",
                  }}
                />

                <Text style={{ fontSize: 16, fontWeight: "800", color: "#111827", marginBottom: 10 }}>
                  Company Role
                </Text>

                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    marginBottom: 16,
                  }}
                >
                  {roles.map((role) => (
                    <RoleChip
                      key={role}
                      label={role}
                      active={selectedRole === role}
                      onPress={() => setSelectedRole(role)}
                    />
                  ))}
                </View>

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
                      Save Company Employee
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