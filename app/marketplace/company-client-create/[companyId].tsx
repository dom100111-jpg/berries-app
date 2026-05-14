import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

type CompanyRow = {
  id: string;
  name: string;
  description?: string | null;
  code?: string | null;
};

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

export default function CompanyClientCreateScreen() {
  const { companyId } = useLocalSearchParams<{ companyId?: string | string[] }>();

  const resolvedCompanyId = Array.isArray(companyId) ? companyId[0] : companyId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);

  const [companyName, setCompanyName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [altPhone, setAltPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [website, setWebsite] = useState("");
  const [notes, setNotes] = useState("");

  const loadData = useCallback(async () => {
    if (!resolvedCompanyId) {
      setErrorText("Missing company id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: companyRow, error: companyError } = await supabase
        .from("companies")
        .select("id, name, description, code")
        .eq("id", resolvedCompanyId)
        .maybeSingle();

      if (companyError) {
        setErrorText(companyError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!companyRow) {
        setErrorText("Company not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompany(companyRow as CompanyRow);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [resolvedCompanyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const normalizeWebsite = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      return trimmed;
    }
    return `https://${trimmed}`;
  };

  const previewName = useMemo(() => {
    return companyName.trim() || "Unnamed Client Company";
  }, [companyName]);

  const handleSave = async () => {
    if (!resolvedCompanyId) {
      Alert.alert("Missing", "Company id not found.");
      return;
    }

    const safeCompanyName = companyName.trim();
    const safeContactPerson = contactPerson.trim();
    const safeJobTitle = jobTitle.trim();
    const safeEmail = email.trim().toLowerCase();
    const safePhone = phone.trim();
    const safeAltPhone = altPhone.trim();
    const safeAddress = address.trim();
    const safeCity = city.trim();
    const safeCountry = country.trim();
    const safeNotes = notes.trim();

    if (!safeCompanyName) {
      Alert.alert("Missing company name", "Please enter your company name.");
      return;
    }

    if (!safeEmail) {
      Alert.alert("Missing email", "Please enter your company email.");
      return;
    }

    try {
      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setSaving(false);
        Alert.alert("Auth error", authError.message);
        return;
      }

      const uid = authData.user?.id;

      if (!uid) {
        setSaving(false);
        Alert.alert(
          "Login required",
          "You must be logged in before creating a client profile."
        );
        return;
      }

      const { data: existingClient, error: existingError } = await supabase
        .from("work_clients")
        .select("id")
        .eq("company_id", resolvedCompanyId)
        .eq("email", safeEmail)
        .eq("client_type", "company")
        .maybeSingle();

      if (existingError) {
        setSaving(false);
        Alert.alert("Check failed", existingError.message);
        return;
      }

      if (existingClient) {
        setSaving(false);
        Alert.alert(
          "Already exists",
          "A company client profile with this email already exists. Please log in instead.",
          [
            {
              text: "Go to Login",
              onPress: () =>
                router.replace({
                  pathname: "/marketplace/company-client-login/[companyId]",
                  params: { companyId: resolvedCompanyId },
                }),
            },
            { text: "OK" },
          ]
        );
        return;
      }

      const { data: insertedClient, error: insertError } = await supabase
        .from("work_clients")
        .insert({
          company_id: resolvedCompanyId,
          created_by: uid,
          assigned_to: null,
          client_type: "company",
          status: "active",
          full_name: null,
          company_name: safeCompanyName,
          contact_person: safeContactPerson || null,
          job_title: safeJobTitle || null,
          email: safeEmail,
          phone: safePhone || null,
          alt_phone: safeAltPhone || null,
          address: safeAddress || null,
          city: safeCity || null,
          country: safeCountry || null,
          website: normalizeWebsite(website),
          source: "marketplace_public_create_client",
          notes: safeNotes || null,
        })
        .select("id")
        .single();

      if (insertError || !insertedClient) {
        setSaving(false);
        Alert.alert(
          "Create failed",
          insertError?.message || "Could not create client profile."
        );
        return;
      }

      setSaving(false);

      Alert.alert(
        "Profile created",
        "Your company client profile was created. Now continue to login.",
        [
          {
            text: "Go to Login",
            onPress: () =>
              router.replace({
                pathname: "/marketplace/company-client-login/[companyId]",
                params: { companyId: resolvedCompanyId },
              }),
          },
          {
            text: "Back to Access",
            onPress: () =>
              router.replace({
                pathname: "/marketplace/company-client-access/[companyId]",
                params: { companyId: resolvedCompanyId },
              }),
          },
        ]
      );
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Something went wrong.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading client profile form...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!company) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Company not found</Text>
          {!!errorText && <Text style={styles.errorText}>{errorText}</Text>}

          <Pressable
            style={styles.backButton}
            onPress={() => router.replace("/marketplace/company-market")}
          >
            <Text style={styles.backButtonText}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          <Pressable
            onPress={() =>
              router.replace({
                pathname: "/marketplace/company-client-access/[companyId]",
                params: { companyId: resolvedCompanyId },
              })
            }
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <Text style={styles.pageTitle}>Create Client Profile</Text>
          <Text style={styles.pageSubtitle}>
            Create your company client profile for {company.name}.
          </Text>

          <View style={styles.heroBox}>
            <Text style={styles.heroMiniTitle}>NEW COMPANY CLIENT</Text>
            <Text style={styles.heroTitle}>{company.name}</Text>
            <Text style={styles.heroText}>
              After creating your company client profile, you will return to login so you can enter the private company buying space.
            </Text>
          </View>

          <Card title="Your Company">
            <TextInput
              value={companyName}
              onChangeText={setCompanyName}
              placeholder="Your company name"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={contactPerson}
              onChangeText={setContactPerson}
              placeholder="Contact person"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={jobTitle}
              onChangeText={setJobTitle}
              placeholder="Job title"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />
          </Card>

          <Card title="Contact Information">
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Company email"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="Phone"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={altPhone}
              onChangeText={setAltPhone}
              placeholder="Alternative phone"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={website}
              onChangeText={setWebsite}
              autoCapitalize="none"
              placeholder="Website"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />
          </Card>

          <Card title="Location">
            <TextInput
              value={address}
              onChangeText={setAddress}
              placeholder="Address"
              placeholderTextColor="#9ca3af"
              multiline
              style={styles.inputMultiline}
            />

            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="City"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={country}
              onChangeText={setCountry}
              placeholder="Country"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />
          </Card>

          <Card title="Notes">
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Notes"
              placeholderTextColor="#9ca3af"
              multiline
              style={styles.inputMultiline}
            />
          </Card>

          <Card title="Preview">
            <Text style={styles.previewText}>Client Name: {previewName}</Text>
            <Text style={styles.previewText}>Email: {email.trim() || "—"}</Text>
            <Text style={styles.previewText}>Type: company</Text>
            <Text style={styles.previewText}>Status: active</Text>
          </Card>

          <Pressable
            onPress={handleSave}
            disabled={saving}
            style={[styles.primarySaveButton, saving && { opacity: 0.7 }]}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primarySaveButtonText}>Create Client Profile</Text>
            )}
          </Pressable>

          <Pressable
            onPress={() =>
              router.replace({
                pathname: "/marketplace/company-client-access/[companyId]",
                params: { companyId: resolvedCompanyId },
              })
            }
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Back to Company Access</Text>
          </Pressable>

          {!!errorText && (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 30,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "600",
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  pageTitle: {
    fontSize: 32,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 6,
  },
  pageSubtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: "#6b7280",
    marginBottom: 18,
  },
  heroBox: {
    backgroundColor: "#081534",
    borderRadius: 28,
    padding: 20,
    marginBottom: 16,
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroText: {
    color: "#dbeafe",
    fontSize: 15,
    lineHeight: 22,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "#fff",
    fontSize: 16,
    color: "#111827",
    marginBottom: 12,
  },
  inputMultiline: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "#fff",
    fontSize: 16,
    color: "#111827",
    minHeight: 110,
    textAlignVertical: "top",
  },
  previewText: {
    color: "#374151",
    marginBottom: 6,
    lineHeight: 22,
  },
  primarySaveButton: {
    backgroundColor: "#081534",
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: "center",
    marginBottom: 12,
  },
  primarySaveButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
  },
  secondaryButton: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: "center",
    marginBottom: 12,
  },
  secondaryButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 15,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 24,
    padding: 18,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    lineHeight: 21,
  },
});