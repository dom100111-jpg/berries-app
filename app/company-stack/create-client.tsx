import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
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

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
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
          color: "#111827",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function ClientCreateScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [employees, setEmployees] = useState<ProfileRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const [clientType, setClientType] = useState<"individual" | "company">(
    "individual"
  );
  const [status, setStatus] = useState<"active" | "inactive" | "blocked">(
    "active"
  );
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [phone, setPhone] = useState("");
  const [altPhone, setAltPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [website, setWebsite] = useState("");
  const [source, setSource] = useState("");
  const [notes, setNotes] = useState("");
  const [assignedTo, setAssignedTo] = useState("");

  const loadData = async () => {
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

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let membershipQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1);

      if (savedCompanyId) {
        membershipQuery = membershipQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRow, error: memberError } =
        await membershipQuery.maybeSingle();

      if (memberError || !memberRow) {
        setErrorText(
          memberError?.message || "No active company membership found."
        );
        setLoading(false);
        return;
      }

      const safeMembership = memberRow as CompanyMemberRow;
      setMembership(safeMembership);

      const { data: companyMembers } = await supabase
        .from("company_members")
        .select("user_id")
        .eq("company_id", safeMembership.company_id)
        .eq("member_status", "active");

      const userIds = [
        ...new Set(
          ((companyMembers ?? []) as any[])
            .map((row) => row.user_id)
            .filter(Boolean)
        ),
      ];

      if (userIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", userIds);

        setEmployees((profileRows as ProfileRow[]) ?? []);
      } else {
        setEmployees([]);
      }

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const titlePreview = useMemo(() => {
    return clientType === "company"
      ? companyName.trim() || "Unnamed Client"
      : fullName.trim() || "Unnamed Client";
  }, [clientType, companyName, fullName]);

  const normalizeWebsite = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (
      trimmed.startsWith("http://") ||
      trimmed.startsWith("https://")
    ) {
      return trimmed;
    }
    return `https://${trimmed}`;
  };

  const saveClient = async () => {
    if (!membership) {
      Alert.alert("Missing", "Company membership not found.");
      return;
    }

    const trimmedFullName = fullName.trim();
    const trimmedCompanyName = companyName.trim();
    const trimmedContactPerson = contactPerson.trim();
    const trimmedJobTitle = jobTitle.trim();
    const trimmedPhone = phone.trim();
    const trimmedAltPhone = altPhone.trim();
    const trimmedEmail = email.trim();
    const trimmedAddress = address.trim();
    const trimmedCity = city.trim();
    const trimmedCountry = country.trim();
    const trimmedSource = source.trim();
    const trimmedNotes = notes.trim();

    if (clientType === "individual" && !trimmedFullName) {
      Alert.alert("Missing name", "Please enter the client full name.");
      return;
    }

    if (clientType === "company" && !trimmedCompanyName) {
      Alert.alert("Missing company", "Please enter the company name.");
      return;
    }

    try {
      setSaving(true);

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        setSaving(false);
        Alert.alert("No user", "No logged in user found.");
        return;
      }

      const { data: insertedClient, error } = await supabase
        .from("work_clients")
        .insert({
          company_id: membership.company_id,
          created_by: uid,
          assigned_to: assignedTo || null,
          client_type: clientType,
          status,
          full_name: clientType === "individual" ? trimmedFullName : null,
          company_name: clientType === "company" ? trimmedCompanyName : null,
          phone: trimmedPhone || null,
          alt_phone: trimmedAltPhone || null,
          email: trimmedEmail || null,
          address: trimmedAddress || null,
          city: trimmedCity || null,
          country: trimmedCountry || null,
          website: normalizeWebsite(website),
          contact_person:
            clientType === "company" ? trimmedContactPerson || null : null,
          job_title:
            clientType === "company" ? trimmedJobTitle || null : null,
          source: trimmedSource || null,
          notes: trimmedNotes || null,
        })
        .select("id")
        .single();

      setSaving(false);

      if (error || !insertedClient) {
        Alert.alert(
          "Create failed",
          error?.message || "Could not create client."
        );
        return;
      }

      Alert.alert("Success", "Client created successfully.", [
        {
          text: "Open Client",
          onPress: () =>
            router.replace({
              pathname: "/company-stack/client/[clientId]",
              params: { clientId: insertedClient.id },
            }),
        },
        {
          text: "Back to Clients",
          onPress: () => router.replace("/company/clients"),
        },
      ]);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Something went wrong.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading client form...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company/clients");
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
            fontSize: 32,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Create Client
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Add a new client to the active company.
        </Text>

        <Card title="Client Type">
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable
              onPress={() => setClientType("individual")}
              style={{
                flex: 1,
                backgroundColor:
                  clientType === "individual" ? "#081534" : "#fff",
                borderWidth: 1,
                borderColor:
                  clientType === "individual" ? "#081534" : "#d1d5db",
                borderRadius: 16,
                paddingVertical: 14,
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  color: clientType === "individual" ? "#fff" : "#111827",
                  fontWeight: "800",
                }}
              >
                Individual
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setClientType("company")}
              style={{
                flex: 1,
                backgroundColor:
                  clientType === "company" ? "#081534" : "#fff",
                borderWidth: 1,
                borderColor:
                  clientType === "company" ? "#081534" : "#d1d5db",
                borderRadius: 16,
                paddingVertical: 14,
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  color: clientType === "company" ? "#fff" : "#111827",
                  fontWeight: "800",
                }}
              >
                Company
              </Text>
            </Pressable>
          </View>
        </Card>

        <Card title="Basic Information">
          {clientType === "individual" ? (
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="Full name"
              placeholderTextColor="#9ca3af"
              style={{
                borderWidth: 1,
                borderColor: "#d1d5db",
                borderRadius: 18,
                paddingHorizontal: 16,
                paddingVertical: 16,
                backgroundColor: "#fff",
                fontSize: 16,
                color: "#111827",
                marginBottom: 12,
              }}
            />
          ) : (
            <>
              <TextInput
                value={companyName}
                onChangeText={setCompanyName}
                placeholder="Company name"
                placeholderTextColor="#9ca3af"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                  marginBottom: 12,
                }}
              />

              <TextInput
                value={contactPerson}
                onChangeText={setContactPerson}
                placeholder="Contact person"
                placeholderTextColor="#9ca3af"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                  marginBottom: 12,
                }}
              />

              <TextInput
                value={jobTitle}
                onChangeText={setJobTitle}
                placeholder="Job title"
                placeholderTextColor="#9ca3af"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                  marginBottom: 12,
                }}
              />
            </>
          )}

          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="Phone"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={altPhone}
            onChangeText={setAltPhone}
            placeholder="Alternative phone"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            placeholderTextColor="#9ca3af"
            keyboardType="email-address"
            autoCapitalize="none"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={website}
            onChangeText={setWebsite}
            placeholder="Website"
            placeholderTextColor="#9ca3af"
            autoCapitalize="none"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />
        </Card>

        <Card title="Location">
          <TextInput
            value={address}
            onChangeText={setAddress}
            placeholder="Address"
            placeholderTextColor="#9ca3af"
            multiline
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              minHeight: 100,
              textAlignVertical: "top",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={city}
            onChangeText={setCity}
            placeholder="City"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={country}
            onChangeText={setCountry}
            placeholder="Country"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
            }}
          />
        </Card>

        <Card title="Assignment & Notes">
          <Text
            style={{
              fontSize: 15,
              fontWeight: "800",
              color: "#111827",
              marginBottom: 10,
            }}
          >
            Status
          </Text>

          <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
            {(["active", "inactive", "blocked"] as const).map((item) => (
              <Pressable
                key={item}
                onPress={() => setStatus(item)}
                style={{
                  flex: 1,
                  backgroundColor: status === item ? "#081534" : "#fff",
                  borderWidth: 1,
                  borderColor: status === item ? "#081534" : "#d1d5db",
                  borderRadius: 16,
                  paddingVertical: 14,
                  alignItems: "center",
                }}
              >
                <Text
                  style={{
                    color: status === item ? "#fff" : "#111827",
                    fontWeight: "800",
                    textTransform: "capitalize",
                  }}
                >
                  {item}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text
            style={{
              fontSize: 15,
              fontWeight: "800",
              color: "#111827",
              marginBottom: 10,
            }}
          >
            Assign To
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 8, marginBottom: 12 }}
          >
            <Pressable
              onPress={() => setAssignedTo("")}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: assignedTo === "" ? "#081534" : "#d1d5db",
                backgroundColor: assignedTo === "" ? "#081534" : "#fff",
                marginRight: 10,
              }}
            >
              <Text
                style={{
                  color: assignedTo === "" ? "#fff" : "#111827",
                  fontWeight: "800",
                }}
              >
                Unassigned
              </Text>
            </Pressable>

            {employees.map((employee) => (
              <Pressable
                key={employee.id}
                onPress={() => setAssignedTo(employee.id)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor:
                    assignedTo === employee.id ? "#081534" : "#d1d5db",
                  backgroundColor:
                    assignedTo === employee.id ? "#081534" : "#fff",
                  marginRight: 10,
                }}
              >
                <Text
                  style={{
                    color: assignedTo === employee.id ? "#fff" : "#111827",
                    fontWeight: "800",
                  }}
                >
                  {employee.full_name || "Unnamed"}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <TextInput
            value={source}
            onChangeText={setSource}
            placeholder="Source (walk-in, referral, website, ad...)"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Notes"
            placeholderTextColor="#9ca3af"
            multiline
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              minHeight: 120,
              textAlignVertical: "top",
            }}
          />
        </Card>

        <Card title="Preview">
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Display Name: {titlePreview}
          </Text>
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Type: {clientType}
          </Text>
          <Text style={{ color: "#374151" }}>Status: {status}</Text>
        </Card>

        <Pressable
          onPress={saveClient}
          disabled={saving}
          style={{
            backgroundColor: saving ? "#94a3b8" : "#081534",
            borderRadius: 18,
            paddingVertical: 16,
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
              Save Client
            </Text>
          )}
        </Pressable>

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
      </ScrollView>
    </SafeAreaView>
  );
}