import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type ProfileRow = {
  id: string;
  full_name?: string | null;
  city?: string | null;
  bio?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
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

function Badge({
  label,
  color = "#081534",
}: {
  label: string;
  color?: string;
}) {
  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: color,
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12 }}>
        {label}
      </Text>
    </View>
  );
}

export default function MeProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [errorText, setErrorText] = useState("");

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) {
        setErrorText(authError.message);
        setLoading(false);
        return;
      }

      const uid = authData.user?.id;

      if (!uid) {
        setErrorText("No user found.");
        setLoading(false);
        return;
      }

      // PROFILE
      const { data: profileRow, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, city, bio")
        .eq("id", uid)
        .single();

      if (profileError) {
        setErrorText(profileError.message);
        setLoading(false);
        return;
      }

      setProfile(profileRow);

      // COMPANY MEMBERSHIP
      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .limit(1)
        .maybeSingle();

      if (memberError) {
        setErrorText(memberError.message);
        setLoading(false);
        return;
      }

      setMembership(memberRow);

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Error loading profile.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading profile...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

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
          paddingBottom: 28,
        }}
      >
        {/* BACK */}
        <Pressable
          onPress={() => router.back()}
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
          <Text style={{ fontWeight: "800" }}>← Back</Text>
        </Pressable>

        <Text style={{ fontSize: 34, fontWeight: "900", marginBottom: 6 }}>
          My Profile
        </Text>

        <Text style={{ color: "#6b7280", marginBottom: 18 }}>
          Your personal information and company identity.
        </Text>

        {/* PROFILE CARD */}
        <View
          style={{
            backgroundColor: "#081534",
            borderRadius: 28,
            padding: 20,
            marginBottom: 16,
          }}
        >
          <Text style={{ color: "#cbd5e1", fontWeight: "800", marginBottom: 8 }}>
            EMPLOYEE
          </Text>

          <Text style={{ color: "#fff", fontSize: 28, fontWeight: "900" }}>
            {profile?.full_name || "Unnamed"}
          </Text>

          <Text style={{ color: "#dbeafe", marginTop: 8 }}>
            User ID: {profile?.id}
          </Text>
        </View>

        {/* PERSONAL INFO */}
        <Card title="Personal Information">
          <Text style={{ marginBottom: 6 }}>
            <Text style={{ fontWeight: "800" }}>Full Name: </Text>
            {profile?.full_name || "None"}
          </Text>

          <Text style={{ marginBottom: 6 }}>
            <Text style={{ fontWeight: "800" }}>City: </Text>
            {profile?.city || "None"}
          </Text>

          <Text>
            <Text style={{ fontWeight: "800" }}>Bio: </Text>
            {profile?.bio || "None"}
          </Text>
        </Card>

        {/* COMPANY INFO */}
        <Card title="Company Membership">
          {membership ? (
            <>
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                <Badge label={membership.role} />
                <Badge label={membership.member_status || "active"} color="#16a34a" />
              </View>

              <Text style={{ marginTop: 8 }}>
                <Text style={{ fontWeight: "800" }}>Company ID: </Text>
                {membership.company_id}
              </Text>
            </>
          ) : (
            <Text style={{ color: "#6b7280" }}>
              No company membership found.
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
            <Text style={{ color: "#b91c1c", fontWeight: "900" }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d" }}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}