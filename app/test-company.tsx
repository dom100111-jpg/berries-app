import { supabase } from "../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type CompanyRow = {
  id: string;
  name: string | null;
  code?: string | null;
  description?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
};

type DepartmentRow = {
  id: string;
  company_id: string;
  name: string;
};

export default function TestCompanyScreen() {
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    const run = async () => {
      try {
        setLoading(true);
        setErrorText("");

        const { data: authData, error: authError } = await supabase.auth.getUser();

        if (authError) {
          setErrorText(`Auth error: ${authError.message}`);
          setLoading(false);
          return;
        }

        const uid = authData.user?.id ?? null;
        setUserId(uid);

        if (!uid) {
          setErrorText("No logged in user found.");
          setLoading(false);
          return;
        }

        const { data: memberData, error: memberError } = await supabase
          .from("company_members")
          .select("id, company_id, user_id, role")
          .eq("user_id", uid)
          .limit(1)
          .maybeSingle();

        if (memberError) {
          setErrorText(`Membership error: ${memberError.message}`);
          setLoading(false);
          return;
        }

        if (!memberData) {
          setErrorText("No company membership found for this user.");
          setLoading(false);
          return;
        }

        setMembership(memberData);

        const { data: companyData, error: companyError } = await supabase
          .from("companies")
          .select("id, name, code, description")
          .eq("id", memberData.company_id)
          .limit(1)
          .maybeSingle();

        if (companyError) {
          setErrorText(`Company error: ${companyError.message}`);
          setLoading(false);
          return;
        }

        setCompany(companyData ?? null);

        const { data: deptData, error: deptError } = await supabase
          .from("departments")
          .select("id, company_id, name")
          .eq("company_id", memberData.company_id)
          .order("name", { ascending: true });

        if (deptError) {
          setErrorText(`Departments error: ${deptError.message}`);
          setLoading(false);
          return;
        }

        setDepartments(deptData ?? []);
        setLoading(false);
      } catch (err: any) {
        setErrorText(err?.message ?? "Unknown error");
        setLoading(false);
      }
    };

    run();
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 32,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) {
                router .back();
          } else {
            router.replace("/auth/login");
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

        <Text
          style={{
            fontSize: 28,
            fontWeight: "900",
            color: "#111",
            marginBottom: 8,
          }}
        >
          Test Company
        </Text>

        <Text
          style={{
            color: "#666",
            marginBottom: 20,
            fontSize: 16,
            lineHeight: 22,
          }}
        >
          This screen checks whether your app can read the real company data from Supabase.
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10 }}>Loading company data...</Text>
          </View>
        ) : (
          <>
            <View
              style={{
                borderWidth: 1,
                borderColor: "#e5e7eb",
                borderRadius: 24,
                padding: 20,
                marginBottom: 16,
                backgroundColor: "#fff",
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: "800", marginBottom: 10 }}>
                Auth
              </Text>
              <Text selectable style={{ fontSize: 16, lineHeight: 24 }}>
                User ID: {userId ?? "None"}
              </Text>
            </View>

            <View
              style={{
                borderWidth: 1,
                borderColor: "#e5e7eb",
                borderRadius: 24,
                padding: 20,
                marginBottom: 16,
                backgroundColor: "#fff",
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: "800", marginBottom: 10 }}>
                Membership
              </Text>
              <Text style={{ fontSize: 16, lineHeight: 24 }}>
                Role: {membership?.role ?? "None"}
              </Text>
              <Text selectable style={{ fontSize: 16, lineHeight: 24 }}>
                Company ID: {membership?.company_id ?? "None"}
              </Text>
            </View>

            <View
              style={{
                borderWidth: 1,
                borderColor: "#e5e7eb",
                borderRadius: 24,
                padding: 20,
                marginBottom: 16,
                backgroundColor: "#fff",
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: "800", marginBottom: 10 }}>
                Company
              </Text>
              <Text style={{ fontSize: 16, lineHeight: 24 }}>
                Name: {company?.name ?? "None"}
              </Text>
              <Text style={{ fontSize: 16, lineHeight: 24 }}>
                Code: {company?.code ?? "None"}
              </Text>
              <Text style={{ fontSize: 16, lineHeight: 24 }}>
                Description: {company?.description ?? "None"}
              </Text>
            </View>

            <View
              style={{
                borderWidth: 1,
                borderColor: "#e5e7eb",
                borderRadius: 24,
                padding: 20,
                marginBottom: 16,
                backgroundColor: "#fff",
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: "800", marginBottom: 10 }}>
                Departments ({departments.length})
              </Text>

              {departments.length === 0 ? (
                <Text style={{ fontSize: 16 }}>No departments found.</Text>
              ) : (
                departments.map((dept) => (
                  <View
                    key={dept.id}
                    style={{
                      paddingVertical: 10,
                      borderBottomWidth: 1,
                      borderBottomColor: "#f1f5f9",
                    }}
                  >
                    <Text style={{ fontWeight: "700", fontSize: 16 }}>{dept.name}</Text>
                    <Text selectable style={{ color: "#666", fontSize: 12 }}>
                      {dept.id}
                    </Text>
                  </View>
                ))
              )}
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
                <Text style={{ color: "#b91c1c", fontWeight: "800", marginBottom: 6 }}>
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