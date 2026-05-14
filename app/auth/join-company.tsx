import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type CompanyRow = {
  id: string;
  name: string | null;
  code: string | null;
  description: string | null;
};

type ClaimedMemberRow = {
  member_id: string;
  company_id: string;
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  member_status: string | null;
};

export default function JoinCompanyScreen() {
  const [companyCode, setCompanyCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [foundCompany, setFoundCompany] = useState<CompanyRow | null>(null);

  const normalizeCode = (value: string) => value.trim().toUpperCase();

  const handleFindCompany = async () => {
    const cleanCode = normalizeCode(companyCode);

    if (!cleanCode) {
      Alert.alert("Missing code", "Please enter a company code.");
      return;
    }

    try {
      setLoading(true);
      setFoundCompany(null);

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setLoading(false);
        Alert.alert("Error", authError.message);
        return;
      }

      const user = authData.user;

      if (!user) {
        setLoading(false);
        Alert.alert("Error", "You must be logged in.");
        return;
      }

      const { data: company, error } = await supabase
        .from("companies")
        .select("id, name, code, description")
        .eq("code", cleanCode)
        .limit(1)
        .maybeSingle();

      if (error) {
        setLoading(false);
        Alert.alert("Error", error.message);
        return;
      }

      if (!company) {
        setLoading(false);
        Alert.alert("Not found", "No company was found with that code.");
        return;
      }

      const { data: existingMembership, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", user.id)
        .eq("company_id", company.id)
        .limit(1)
        .maybeSingle();

      if (membershipError) {
        setLoading(false);
        Alert.alert("Error", membershipError.message);
        return;
      }

      if (existingMembership) {
        const status = String(existingMembership.member_status || "active").toLowerCase();

        setLoading(false);

        if (status === "active") {
          Alert.alert("Already linked", "You already belong to this company.");
          return;
        }

        if (status === "pending") {
          Alert.alert(
            "Request pending",
            "Your request to join this company is still pending review."
          );
          return;
        }

        if (status === "suspended") {
          router.replace("/company-stack/suspended-access");
          return;
        }

        if (status === "fired") {
          router.replace("/company-stack/fired-access");
          return;
        }

        Alert.alert(
          "Already linked",
          `You already have a membership record in this company with status: ${status}.`
        );
        return;
      }

      setFoundCompany(company);
      setLoading(false);
    } catch (err: any) {
      setLoading(false);
      Alert.alert("Error", err?.message || "Something went wrong.");
    }
  };

  const handleJoinRequest = async () => {
    if (!foundCompany) {
      Alert.alert("No company", "Please find a company first.");
      return;
    }

    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setLoading(false);
        Alert.alert("Error", authError.message);
        return;
      }

      const user = authData.user;

      if (!user) {
        setLoading(false);
        Alert.alert("Error", "You must be logged in.");
        return;
      }

      const userEmail = user.email?.trim();

      if (!userEmail) {
        setLoading(false);
        Alert.alert("Missing email", "Your account does not have an email address.");
        return;
      }

      const { data: existingMembership, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", user.id)
        .eq("company_id", foundCompany.id)
        .limit(1)
        .maybeSingle();

      if (membershipError) {
        setLoading(false);
        Alert.alert("Error", membershipError.message);
        return;
      }

      if (existingMembership) {
        const status = String(existingMembership.member_status || "active").toLowerCase();

        setLoading(false);

        if (status === "active") {
          Alert.alert("Already linked", "You already belong to this company.");
          return;
        }

        if (status === "pending") {
          Alert.alert("Pending", "Your join request is already pending.");
          return;
        }

        if (status === "suspended") {
          router.replace("/company-stack/suspended-access");
          return;
        }

        if (status === "fired") {
          router.replace("/company-stack/fired-access");
          return;
        }

        Alert.alert(
          "Already linked",
          `You already have a membership record in this company with status: ${status}.`
        );
        return;
      }

      /*
        IMPORTANT:
        This checks imported staff first.
        If the company already added this email in company_members
        and user_id is NULL, this will link the current logged-in user.
      */
      const { data: claimedRows, error: claimError } = await supabase.rpc(
        "claim_company_member_account",
        {
          input_email: userEmail,
          input_company_code: normalizeCode(foundCompany.code || companyCode),
        }
      );

      if (claimError) {
        setLoading(false);
        Alert.alert("Claim failed", claimError.message);
        return;
      }

      const claimedMember = Array.isArray(claimedRows)
        ? (claimedRows[0] as ClaimedMemberRow | undefined)
        : undefined;

      if (claimedMember) {
        setLoading(false);

        const status = String(claimedMember.member_status || "active").toLowerCase();

        if (status === "suspended") {
          router.replace("/company-stack/suspended-access");
          return;
        }

        if (status === "fired") {
          router.replace("/company-stack/fired-access");
          return;
        }

        Alert.alert(
          "Account linked",
          "Your imported company profile has been linked to your app account.",
          [
            {
              text: "Continue",
              onPress: () => router.replace("/auth/company-entry"),
            },
          ]
        );
        return;
      }

      /*
        If no imported staff row was found,
        keep your original normal join request flow.
      */
      const { data: existingRequest, error: requestCheckError } = await supabase
        .from("company_join_requests")
        .select("id, status")
        .eq("company_id", foundCompany.id)
        .eq("user_id", user.id)
        .in("status", ["pending", "approved"])
        .limit(1)
        .maybeSingle();

      if (requestCheckError) {
        setLoading(false);
        Alert.alert("Error", requestCheckError.message);
        return;
      }

      if (existingRequest) {
        setLoading(false);
        Alert.alert(
          "Request exists",
          `You already have a ${existingRequest.status} request for this company.`
        );
        return;
      }

      const { error: insertError } = await supabase
        .from("company_join_requests")
        .insert({
          company_id: foundCompany.id,
          user_id: user.id,
          company_code: foundCompany.code,
          status: "pending",
        });

      if (insertError) {
        setLoading(false);
        Alert.alert("Join failed", insertError.message);
        return;
      }

      setLoading(false);

      Alert.alert(
        "Request sent",
        "Your join request has been sent. Wait for company approval before you can enter.",
        [
          {
            text: "OK",
            onPress: () => router.replace("/auth/company-entry"),
          },
        ]
      );
    } catch (err: any) {
      setLoading(false);
      Alert.alert("Error", err?.message || "Something went wrong.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Text
          style={{
            fontSize: 34,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 8,
          }}
        >
          Join Company
        </Text>

        <Text
          style={{
            fontSize: 16,
            lineHeight: 24,
            color: "#6b7280",
            marginBottom: 20,
          }}
        >
          Enter the company code given to you by your company. If your company
          already imported you, your account will be linked automatically. If
          not, your request will be sent for review.
        </Text>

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
            Company Code
          </Text>

          <TextInput
            value={companyCode}
            onChangeText={(text) => setCompanyCode(text.toUpperCase())}
            placeholder="Enter company code"
            placeholderTextColor="#9ca3af"
            autoCapitalize="characters"
            autoCorrect={false}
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
            onPress={handleFindCompany}
            disabled={loading}
            style={{
              backgroundColor: "#081534",
              paddingVertical: 16,
              borderRadius: 18,
              alignItems: "center",
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text
                style={{
                  color: "#fff",
                  fontWeight: "900",
                  fontSize: 16,
                }}
              >
                Find Company
              </Text>
            )}
          </Pressable>
        </View>

        {!!foundCompany && (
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
                fontSize: 13,
                fontWeight: "800",
                color: "#64748b",
                marginBottom: 10,
                letterSpacing: 0.6,
              }}
            >
              COMPANY FOUND
            </Text>

            <Text
              style={{
                fontSize: 26,
                fontWeight: "900",
                color: "#0f172a",
                marginBottom: 8,
              }}
            >
              {foundCompany.name || "Unnamed Company"}
            </Text>

            <Text
              style={{
                fontSize: 15,
                lineHeight: 22,
                color: "#475569",
                marginBottom: 6,
              }}
            >
              Code: {foundCompany.code || "None"}
            </Text>

            <Text
              style={{
                fontSize: 15,
                lineHeight: 22,
                color: "#475569",
                marginBottom: 16,
              }}
            >
              Description: {foundCompany.description || "No description"}
            </Text>

            <Pressable
              onPress={handleJoinRequest}
              disabled={loading}
              style={{
                backgroundColor: "#16a34a",
                paddingVertical: 16,
                borderRadius: 18,
                alignItems: "center",
                opacity: loading ? 0.7 : 1,
              }}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text
                  style={{
                    color: "#fff",
                    fontWeight: "900",
                    fontSize: 16,
                  }}
                >
                  Continue
                </Text>
              )}
            </Pressable>
          </View>
        )}

        <Pressable
          onPress={() => router.back()}
          style={{
            backgroundColor: "#fff",
            borderWidth: 1,
            borderColor: "#d1d5db",
            borderRadius: 18,
            paddingVertical: 15,
            alignItems: "center",
          }}
        >
          <Text
            style={{
              color: "#111827",
              fontSize: 15,
              fontWeight: "800",
            }}
          >
            Back
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}