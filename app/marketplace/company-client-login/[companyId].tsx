import AsyncStorage from "@react-native-async-storage/async-storage";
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

const COMPANY_CLIENT_SESSION_KEY_PREFIX =
  "berries_marketplace_company_client_session_";

type CompanyRow = {
  id: string;
  name: string;
  description?: string | null;
  code?: string | null;
};

type WorkClientRow = {
  id: string;
  company_id: string;
  client_type?: string | null;
  status?: string | null;
  full_name?: string | null;
  company_name?: string | null;
  display_name?: string | null;
  contact_person?: string | null;
  email?: string | null;
  phone?: string | null;
};

type StoredCompanyClientSession = {
  clientId: string;
  companyId: string;
  buyerUserId: string;
  email: string;
  clientName: string;
  clientType: string;
  loggedInAt: string;
};

function getSessionKey(userId: string, companyId: string) {
  return `${COMPANY_CLIENT_SESSION_KEY_PREFIX}${userId}_${companyId}`;
}

function LabelLine({
  label,
  value,
}: {
  label: string;
  value?: string | number | null;
}) {
  const safe =
    value === null || value === undefined || String(value).trim() === ""
      ? "—"
      : String(value);

  return (
    <View style={styles.labelLine}>
      <View style={styles.verticalLine} />
      <View style={{ flex: 1 }}>
        <Text style={styles.labelText}>{label}</Text>
        <Text style={styles.valueText} numberOfLines={2}>
          {safe}
        </Text>
      </View>
    </View>
  );
}

export default function CompanyClientLoginScreen() {
  const { companyId } = useLocalSearchParams<{ companyId?: string | string[] }>();
  const resolvedCompanyId = Array.isArray(companyId) ? companyId[0] : companyId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [existingSession, setExistingSession] =
    useState<StoredCompanyClientSession | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const loadData = useCallback(async () => {
    if (!resolvedCompanyId) {
      setErrorText("Missing company id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id || null;

      if (!uid) {
        setErrorText("Please log in to Berries first.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCurrentUserId(uid);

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

      const rawSession = await AsyncStorage.getItem(
        getSessionKey(uid, resolvedCompanyId)
      );

      if (rawSession) {
        try {
          const parsed = JSON.parse(rawSession) as StoredCompanyClientSession;

          if (
            parsed.companyId === resolvedCompanyId &&
            parsed.buyerUserId === uid
          ) {
            setExistingSession(parsed);
            if (parsed.email) setEmail(parsed.email);
          } else {
            await AsyncStorage.removeItem(getSessionKey(uid, resolvedCompanyId));
            setExistingSession(null);
          }
        } catch {
          await AsyncStorage.removeItem(getSessionKey(uid, resolvedCompanyId));
          setExistingSession(null);
        }
      } else {
        setExistingSession(null);
      }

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

  const companyName = useMemo(() => company?.name || "Company", [company]);

  const goToPrivateSpace = () => {
    if (!resolvedCompanyId) return;

    router.replace({
      pathname: "/marketplace/company-private-space/[companyId]",
      params: { companyId: resolvedCompanyId },
    });
  };

  const handleLogin = async () => {
    if (!resolvedCompanyId) {
      Alert.alert("Missing", "Company id not found.");
      return;
    }

    const safeEmail = email.trim().toLowerCase();
    const safePassword = password.trim();

    if (!safeEmail) {
      Alert.alert("Missing email", "Please enter your company client email.");
      return;
    }

    if (!safePassword) {
      Alert.alert("Missing password", "Please enter your password.");
      return;
    }

    try {
      setLoggingIn(true);

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id || null;

      if (!uid) {
        setLoggingIn(false);
        Alert.alert("Login required", "Please log in to Berries first.");
        return;
      }

      const { data: matchedClient, error: clientError } = await supabase
        .from("work_clients")
        .select(
          "id, company_id, client_type, status, full_name, company_name, display_name, contact_person, email, phone"
        )
        .eq("company_id", resolvedCompanyId)
        .eq("email", safeEmail)
        .eq("client_type", "company")
        .maybeSingle();

      if (clientError) {
        setLoggingIn(false);
        Alert.alert("Login failed", clientError.message);
        return;
      }

      if (!matchedClient) {
        setLoggingIn(false);
        Alert.alert(
          "Client not found",
          "No company client profile was found with this email."
        );
        return;
      }

      const safeClient = matchedClient as WorkClientRow;
      const safeStatus = String(safeClient.status || "active").toLowerCase();

      if (safeStatus !== "active") {
        setLoggingIn(false);
        Alert.alert(
          "Access blocked",
          `This client profile is currently ${safeStatus}.`
        );
        return;
      }

      const clientName =
        safeClient.display_name ||
        safeClient.company_name ||
        safeClient.contact_person ||
        safeClient.full_name ||
        "Company Client";

      const sessionPayload: StoredCompanyClientSession = {
        clientId: safeClient.id,
        companyId: resolvedCompanyId,
        buyerUserId: uid,
        email: safeEmail,
        clientName,
        clientType: safeClient.client_type || "company",
        loggedInAt: new Date().toISOString(),
      };

      await AsyncStorage.setItem(
        getSessionKey(uid, resolvedCompanyId),
        JSON.stringify(sessionPayload)
      );

      setCurrentUserId(uid);
      setExistingSession(sessionPayload);
      setLoggingIn(false);

      router.replace({
        pathname: "/marketplace/company-private-space/[companyId]",
        params: { companyId: resolvedCompanyId },
      });
    } catch (err: any) {
      setLoggingIn(false);
      Alert.alert("Error", err?.message || "Something went wrong.");
    }
  };

  const handleLogoutSession = async () => {
    if (!resolvedCompanyId) return;

    try {
      const uid = currentUserId;

      if (uid) {
        await AsyncStorage.removeItem(getSessionKey(uid, resolvedCompanyId));
      }

      setExistingSession(null);
      setPassword("");
      Alert.alert("Removed", "Saved private access was removed.");
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not remove saved session.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading login...</Text>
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
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <View style={styles.topHeader}>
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
          </View>

          <View style={styles.hero}>
            <Text style={styles.smallKicker}>PRIVATE CLIENT LOGIN</Text>
            <Text style={styles.heroTitle}>{companyName}</Text>
            <View style={styles.shortLine} />
            <Text style={styles.heroText}>
              Enter with your approved company client profile.
            </Text>
          </View>

          <View style={styles.infoSection}>
            <LabelLine label="Company" value={company.name} />
            <LabelLine label="Code" value={company.code || "—"} />
          </View>

          <View style={styles.formSection}>
            <Text style={styles.sectionTitle}>Login</Text>

            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Company client email"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />

            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Password"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />

            <Pressable
              style={[styles.primaryAction, loggingIn && { opacity: 0.7 }]}
              onPress={handleLogin}
              disabled={loggingIn}
            >
              <Text style={styles.primaryActionText}>
                {loggingIn ? "Please wait..." : "Enter Private Space"}
              </Text>
            </Pressable>
          </View>

          {existingSession ? (
            <View style={styles.savedSection}>
              <Text style={styles.sectionTitle}>Saved Access</Text>

              <LabelLine label="Client" value={existingSession.clientName} />
              <LabelLine label="Email" value={existingSession.email} />

              <View style={styles.savedRow}>
                <Pressable style={styles.smallDarkButton} onPress={goToPrivateSpace}>
                  <Text style={styles.smallDarkButtonText}>Continue</Text>
                </Pressable>

                <Pressable style={styles.smallLightButton} onPress={handleLogoutSession}>
                  <Text style={styles.smallLightButtonText}>Remove</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          <Pressable
            style={styles.createLink}
            onPress={() =>
              router.push({
                pathname: "/marketplace/company-client-create/[companyId]",
                params: { companyId: resolvedCompanyId },
              })
            }
          >
            <Text style={styles.createLinkText}>Create client profile</Text>
          </Pressable>

          {!!errorText && <Text style={styles.errorText}>{errorText}</Text>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "rgba(234,246,255,0.86)",
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 32,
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
    fontWeight: "700",
  },
  topHeader: {
    marginBottom: 10,
  },
  backButton: {
    alignSelf: "flex-start",
    paddingVertical: 8,
    paddingHorizontal: 2,
  },
  backButtonText: {
    color: "#0f172a",
    fontWeight: "900",
    fontSize: 14,
  },
  hero: {
    paddingVertical: 10,
    marginBottom: 18,
  },
  smallKicker: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 5,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 31,
    fontWeight: "900",
    marginBottom: 10,
  },
  shortLine: {
    width: 42,
    height: 3,
    borderRadius: 99,
    backgroundColor: "rgba(8,21,52,0.22)",
    marginBottom: 12,
  },
  heroText: {
    color: "#475569",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
  },
  infoSection: {
    gap: 12,
    marginBottom: 20,
  },
  formSection: {
    marginBottom: 22,
  },
  savedSection: {
    marginBottom: 18,
  },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 22,
    fontWeight: "900",
    marginBottom: 12,
  },
  labelLine: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
  },
  verticalLine: {
    width: 3,
    minHeight: 38,
    borderRadius: 99,
    backgroundColor: "rgba(8,21,52,0.22)",
    marginTop: 3,
  },
  labelText: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 12,
  },
  valueText: {
    color: "#0f172a",
    fontWeight: "900",
    fontSize: 16,
    marginTop: 2,
    lineHeight: 21,
  },
  input: {
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.28)",
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 15,
    backgroundColor: "rgba(255,255,255,0.46)",
    fontSize: 16,
    color: "#0f172a",
    marginBottom: 12,
  },
  primaryAction: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 2,
  },
  primaryActionText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
  savedRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  smallDarkButton: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
  },
  smallDarkButtonText: {
    color: "#fff",
    fontWeight: "900",
  },
  smallLightButton: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.46)",
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
  },
  smallLightButtonText: {
    color: "#081534",
    fontWeight: "900",
  },
  createLink: {
    alignSelf: "center",
    paddingVertical: 12,
    paddingHorizontal: 18,
  },
  createLinkText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  errorText: {
    color: "#b91c1c",
    fontWeight: "700",
    lineHeight: 21,
    textAlign: "center",
    marginTop: 10,
  },
});