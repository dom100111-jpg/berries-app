import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyInfo = {
  id: string;
  name?: string | null;
  code?: string | null;
  description?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
  is_company_owner?: boolean | null;
  joined_at?: string | null;
  companies?: CompanyInfo | CompanyInfo[] | null;
};

function getCompanyInfo(
  companies?: CompanyInfo | CompanyInfo[] | null
): CompanyInfo | null {
  if (!companies) return null;
  if (Array.isArray(companies)) return companies[0] || null;
  return companies;
}

function ActionCard({
  title,
  subtitle,
  buttonText,
  onPress,
}: {
  title: string;
  subtitle: string;
  buttonText: string;
  onPress: () => void;
}) {
  return (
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
          fontSize: 22,
          fontWeight: "900",
          color: "#0f172a",
          marginBottom: 8,
        }}
      >
        {title}
      </Text>

      <Text
        style={{
          fontSize: 15,
          lineHeight: 22,
          color: "#6b7280",
          marginBottom: 16,
        }}
      >
        {subtitle}
      </Text>

      <Pressable
        onPress={onPress}
        style={{
          backgroundColor: "#081534",
          borderRadius: 16,
          paddingVertical: 14,
          alignItems: "center",
        }}
      >
        <Text
          style={{
            color: "#ffffff",
            fontSize: 16,
            fontWeight: "900",
          }}
        >
          {buttonText}
        </Text>
      </Pressable>
    </View>
  );
}

function CompanyCard({
  item,
  onPress,
}: {
  item: CompanyMemberRow;
  onPress: () => void;
}) {
  const company = getCompanyInfo(item.companies);
  const companyName = company?.name || "Unnamed Company";
  const companyCode = company?.code || "No Code";
  const role = item.role || "member";

  return (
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
          fontSize: 22,
          fontWeight: "900",
          color: "#0f172a",
          marginBottom: 8,
        }}
      >
        {companyName}
      </Text>

      <Text
        style={{
          fontSize: 15,
          lineHeight: 22,
          color: "#6b7280",
          marginBottom: 8,
          textTransform: "capitalize",
        }}
      >
        Role: {role}
      </Text>

      <Text
        style={{
          fontSize: 14,
          lineHeight: 22,
          color: "#64748b",
          marginBottom: 16,
        }}
      >
        Company Code: {companyCode}
      </Text>

      <Pressable
        onPress={onPress}
        style={{
          backgroundColor: "#081534",
          borderRadius: 16,
          paddingVertical: 14,
          alignItems: "center",
        }}
      >
        <Text
          style={{
            color: "#ffffff",
            fontSize: 16,
            fontWeight: "900",
          }}
        >
          Open Company
        </Text>
      </Pressable>
    </View>
  );
}

export default function CompanyEntryScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [memberships, setMemberships] = useState<CompanyMemberRow[]>([]);
  const [autoOpened, setAutoOpened] = useState(false);

  const openCompany = async (membership: CompanyMemberRow) => {
    try {
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, membership.company_id);
    } catch {}

    router.replace("/company/company");
  };

  const loadMemberships = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(authError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const user = authData.user;

      if (!user) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data, error } = await supabase
        .from("company_members")
        .select(`
          id,
          company_id,
          user_id,
          role,
          member_status,
          is_company_owner,
          joined_at,
          companies (
            id,
            name,
            code,
            description
          )
        `)
        .eq("user_id", user.id)
        .eq("member_status", "active")
        .order("joined_at", { ascending: true });

      if (error) {
        setErrorText(error.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const rows: CompanyMemberRow[] = ((data ?? []) as any[]).map((row) => ({
        id: String(row.id),
        company_id: String(row.company_id),
        user_id: String(row.user_id),
        role: String(row.role),
        member_status: row.member_status ?? null,
        is_company_owner: row.is_company_owner ?? null,
        joined_at: row.joined_at ?? null,
        companies: row.companies ?? null,
      }));

      setMemberships(rows);

      if (rows.length === 1 && !autoOpened) {
        setAutoOpened(true);
        setLoading(false);
        setRefreshing(false);
        await openCompany(rows[0]);
        return;
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Something went wrong.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [autoOpened]);

  useEffect(() => {
    loadMemberships();
  }, [loadMemberships]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadMemberships();
  }, [loadMemberships]);

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 24,
          }}
        >
          <ActivityIndicator size="large" color="#081534" />
          <Text
            style={{
              marginTop: 12,
              color: "#6b7280",
              fontSize: 15,
              fontWeight: "600",
            }}
          >
            Checking company access...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const hasCompanies = memberships.length > 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Text
          style={{
            fontSize: 34,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 8,
          }}
        >
          Company Access
        </Text>

        <Text
          style={{
            fontSize: 16,
            lineHeight: 24,
            color: "#6b7280",
            marginBottom: 20,
          }}
        >
          {hasCompanies
            ? "Choose which company you want to enter, or create or join another one."
            : "You are signed in, but you are not yet connected to a company. Create your own company or join an existing one with a company code."}
        </Text>

        <View
          style={{
            backgroundColor: "#081534",
            borderRadius: 28,
            padding: 20,
            marginBottom: 18,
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
            FIRST STEP
          </Text>

          <Text
            style={{
              color: "#ffffff",
              fontSize: 28,
              fontWeight: "900",
              marginBottom: 8,
            }}
          >
            Choose how to enter
          </Text>

          <Text
            style={{
              color: "#dbeafe",
              fontSize: 15,
              lineHeight: 22,
            }}
          >
            Founders create a company. Staff and invited users join with a
            company code and wait for approval.
          </Text>
        </View>

        {memberships.length > 1 ? (
          <>
            <Text
              style={{
                fontSize: 22,
                fontWeight: "900",
                color: "#0f172a",
                marginBottom: 14,
              }}
            >
              Your Companies
            </Text>

            {memberships.map((item) => (
              <CompanyCard
                key={item.id}
                item={item}
                onPress={() => openCompany(item)}
              />
            ))}
          </>
        ) : null}

        <ActionCard
          title="Create Company"
          subtitle="Start a new company inside the app. You will become the first CEO and receive a company code."
          buttonText="Open Create Company"
          onPress={() => router.push("/auth/create-company")}
        />

        <ActionCard
          title="Join Company"
          subtitle="Enter a company code and request access to an existing company. Approval will be required before entry."
          buttonText="Open Join Company"
          onPress={() => router.push("/auth/join-company")}
        />

        {!!errorText ? (
          <View
            style={{
              backgroundColor: "#fef2f2",
              borderColor: "#fecaca",
              borderWidth: 1,
              borderRadius: 20,
              padding: 16,
              marginTop: 6,
            }}
          >
            <Text
              style={{
                color: "#991b1b",
                fontSize: 14,
                lineHeight: 22,
                fontWeight: "700",
              }}
            >
              {errorText}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}