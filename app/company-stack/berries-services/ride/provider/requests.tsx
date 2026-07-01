// app/company-stack/berries-services/ride/provider/requests.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import BerriesLoadingScreen from "../../../../../src/components/BerriesLoadingScreen";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const BG = "#f7fbff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type ProviderProfile = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  verification_status?: string | null;
};

type AdminRequest = {
  id: string;
  provider_id?: string | null;
  driver_id?: string | null;
  title?: string | null;
  type?: string | null;
  category?: string | null;
  message?: string | null;
  description?: string | null;
  status?: string | null;
  priority?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

const CATEGORIES = [
  "Wallet help",
  "Payout issue",
  "App problem",
  "GPS issue",
  "Vehicle update",
  "Customer problem",
  "Account support",
  "Other",
];

const PRIORITIES = ["normal", "high", "urgent"];

function displayName(provider?: ProviderProfile | null) {
  return provider?.display_name || provider?.full_name || "Driver";
}

function formatDate(date?: string | null) {
  if (!date) return "No date";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "No date";
  return d.toLocaleDateString();
}

function cleanStatus(status?: string | null) {
  return String(status || "open").replace(/_/g, " ");
}

function isClosed(status?: string | null) {
  return ["resolved", "closed", "completed"].includes(String(status || "").toLowerCase());
}

export default function RideProviderRequests() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [provider, setProvider] = useState<ProviderProfile | null>(null);
  const [requests, setRequests] = useState<AdminRequest[]>([]);

  const [category, setCategory] = useState(CATEGORIES[0]);
  const [priority, setPriority] = useState("normal");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");

  const loadData = useCallback(async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login" as any);
        return;
      }

      const { data: providerData, error: providerError } = await supabase
        .from("transport_provider_profiles")
        .select("id,user_id,full_name,display_name,phone,email,verification_status")
        .eq("user_id", user.id)
        .maybeSingle();

      if (providerError) throw providerError;

      if (!providerData) {
        setProvider(null);
        setRequests([]);
        return;
      }

      const safeProvider = providerData as ProviderProfile;
      setProvider(safeProvider);

      const { data: requestData, error: requestError } = await supabase
        .from("transport_admin_requests")
        .select("*")
        .eq("provider_id", safeProvider.id)
        .order("created_at", { ascending: false })
        .limit(100);

      if (requestError) throw requestError;

      setRequests((requestData || []) as AdminRequest[]);
    } catch (error: any) {
      Alert.alert("Requests error", error?.message || "Could not load driver requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summary = useMemo(() => {
    return {
      total: requests.length,
      open: requests.filter((r) => !isClosed(r.status)).length,
      closed: requests.filter((r) => isClosed(r.status)).length,
      urgent: requests.filter((r) => String(r.priority || "").toLowerCase() === "urgent").length,
    };
  }, [requests]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  async function submitRequest() {
    try {
      if (!provider?.id) {
        Alert.alert("Driver profile needed", "Create your driver profile first.");
        return;
      }

      if (!title.trim()) {
        Alert.alert("Title needed", "Add a short title for your admin request.");
        return;
      }

      if (!message.trim()) {
        Alert.alert("Message needed", "Explain what you need admin to help with.");
        return;
      }

      setSaving(true);

      const { error } = await supabase.from("transport_admin_requests").insert({
        provider_id: provider.id,
        title: title.trim(),
        type: "driver_support",
        category,
        message: message.trim(),
        description: message.trim(),
        priority,
        status: "open",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      if (error) throw error;

      setTitle("");
      setMessage("");
      setCategory(CATEGORIES[0]);
      setPriority("normal");

      await loadData();

      Alert.alert("Sent", "Your request was sent to Ride Admin.");
    } catch (error: any) {
      Alert.alert("Send failed", error?.message || "Could not send admin request.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
  return (
    <BerriesLoadingScreen
      text="Loading verification..."
    />
  );
}

  if (!provider) {
    return (
      <SafeAreaView style={styles.safe}>
        <Header title="Driver Requests" subtitle="Driver profile needed" />
        <View style={styles.emptyPage}>
          <MaterialCommunityIcons name="account-tie-outline" size={34} color={BLUE} />
          <Text style={styles.emptyTitle}>No driver profile</Text>
          <Text style={styles.emptyText}>
            Register as a Ride driver before sending admin requests.
          </Text>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => router.push("/company-stack/berries-services/ride/provider/register" as any)}
          >
            <Text style={styles.primaryText}>Register driver</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <Header title="Driver Requests" subtitle={displayName(provider)} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.customerRideCard}>
          <View style={styles.customerIcon}>
            <MaterialCommunityIcons name="car-clock" size={18} color={BLUE} />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.customerTitle}>Need a ride as a customer?</Text>
            <Text style={styles.customerText}>
              You are a driver, but you can still request a ride when you are not driving.
            </Text>
          </View>

          <Pressable
            style={styles.smallBlueBtn}
            onPress={() => router.push("/company-stack/berries-services/ride/request" as any)}
          >
            <Text style={styles.smallBlueText}>Request</Text>
          </Pressable>
        </View>

        <View style={styles.grid}>
          <Summary icon="clipboard-text-outline" label="Total" value={summary.total} />
          <Summary icon="folder-open-outline" label="Open" value={summary.open} />
          <Summary icon="check-circle-outline" label="Closed" value={summary.closed} />
          <Summary icon="alert-octagon-outline" label="Urgent" value={summary.urgent} />
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <MaterialCommunityIcons name="message-alert-outline" size={17} color={BLUE} />
            <Text style={styles.sectionTitle}>Send Admin Request</Text>
          </View>

          <Text style={styles.label}>Category</Text>
          <View style={styles.choiceWrap}>
            {CATEGORIES.map((item) => (
              <Pressable
                key={item}
                style={[styles.choice, category === item && styles.choiceActive]}
                onPress={() => setCategory(item)}
              >
                <Text style={[styles.choiceText, category === item && styles.choiceTextActive]}>
                  {item}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Priority</Text>
          <View style={styles.choiceWrap}>
            {PRIORITIES.map((item) => (
              <Pressable
                key={item}
                style={[styles.choice, priority === item && styles.choiceActive]}
                onPress={() => setPriority(item)}
              >
                <Text style={[styles.choiceText, priority === item && styles.choiceTextActive]}>
                  {item}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Title</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Short title"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Text style={styles.label}>Message</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="Explain the issue for admin"
            placeholderTextColor="#94a3b8"
            multiline
            style={[styles.input, styles.messageInput]}
          />

          <Pressable
            style={[styles.submitBtn, saving && { opacity: 0.6 }]}
            disabled={saving}
            onPress={submitRequest}
          >
            <MaterialCommunityIcons name="send-check-outline" size={17} color="#ffffff" />
            <Text style={styles.submitText}>{saving ? "Sending..." : "Send to Admin"}</Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <MaterialCommunityIcons name="format-list-bulleted" size={17} color={BLUE} />
            <Text style={styles.sectionTitle}>My Admin Requests</Text>
          </View>

          {requests.length === 0 ? (
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons name="check-circle-outline" size={24} color={BLUE} />
              <Text style={styles.emptyTitle}>No admin requests yet</Text>
              <Text style={styles.emptyText}>Your support requests will appear here.</Text>
            </View>
          ) : (
            requests.map((item) => <RequestCard key={item.id} item={item} />)
          )}
        </View>

        <View style={{ height: 26 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Header({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.header}>
      <Pressable style={styles.backBtn} onPress={() => router.back()}>
        <MaterialCommunityIcons name="chevron-left" size={22} color={TEXT} />
      </Pressable>

      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle}>{title}</Text>
        <Text style={styles.headerSub}>{subtitle}</Text>
      </View>

      <MaterialCommunityIcons name="clipboard-text-outline" size={20} color={BLUE} />
    </View>
  );
}

function Summary({
  icon,
  label,
  value,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.summaryCard}>
      <View style={styles.summaryIcon}>
        <MaterialCommunityIcons name={icon} size={16} color={BLUE} />
      </View>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function RequestCard({ item }: { item: AdminRequest }) {
  const closed = isClosed(item.status);

  return (
    <View style={styles.requestCard}>
      <View style={styles.requestTop}>
        <View style={styles.requestIcon}>
          <MaterialCommunityIcons
            name={closed ? "check-circle-outline" : "message-alert-outline"}
            size={17}
            color={BLUE}
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.requestTitle} numberOfLines={1}>
            {item.title || item.category || "Admin request"}
          </Text>
          <Text style={styles.requestSub} numberOfLines={1}>
            {item.category || "General"} • {formatDate(item.created_at)}
          </Text>
        </View>

        <View style={closed ? styles.closedBadge : styles.openBadge}>
          <Text style={closed ? styles.closedText : styles.openText}>{cleanStatus(item.status)}</Text>
        </View>
      </View>

      <Text style={styles.requestMessage} numberOfLines={3}>
        {item.message || item.description || "No message saved."}
      </Text>

      <View style={styles.priorityLine}>
        <MaterialCommunityIcons name="alert-circle-outline" size={13} color={MUTED} />
        <Text style={styles.priorityText}>Priority: {item.priority || "normal"}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: {
    flex: 1,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: { marginTop: 8, fontSize: 11, fontWeight: "800", color: MUTED },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 15, fontWeight: "900", color: TEXT },
  headerSub: { marginTop: 1, fontSize: 10, fontWeight: "700", color: MUTED },
  content: { padding: 12 },
  customerRideCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  customerIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  customerTitle: { fontSize: 12, fontWeight: "900", color: TEXT },
  customerText: { marginTop: 2, fontSize: 9, lineHeight: 13, fontWeight: "700", color: MUTED },
  smallBlueBtn: {
    backgroundColor: "#eff6ff",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  smallBlueText: { fontSize: 9, fontWeight: "900", color: BLUE },
  grid: { marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  summaryCard: {
    width: "48.8%",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
  },
  summaryIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 7,
  },
  summaryValue: { fontSize: 15, fontWeight: "900", color: TEXT },
  summaryLabel: { marginTop: 1, fontSize: 9, fontWeight: "800", color: MUTED },
  section: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  label: {
    marginTop: 9,
    marginBottom: 5,
    fontSize: 9,
    fontWeight: "900",
    color: MUTED,
    textTransform: "uppercase",
  },
  choiceWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  choice: {
    borderRadius: 999,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#e5efff",
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  choiceActive: { backgroundColor: BLUE, borderColor: BLUE },
  choiceText: { fontSize: 9, fontWeight: "800", color: MUTED, textTransform: "capitalize" },
  choiceTextActive: { color: "#ffffff" },
  input: {
    backgroundColor: "#f8fbff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e5efff",
    minHeight: 42,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 11,
    fontWeight: "800",
    color: TEXT,
  },
  messageInput: { minHeight: 95, textAlignVertical: "top" },
  submitBtn: {
    marginTop: 12,
    minHeight: 42,
    borderRadius: 14,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  submitText: { fontSize: 11, fontWeight: "900", color: "#ffffff" },
  emptyPage: { flex: 1, alignItems: "center", justifyContent: "center", padding: 22 },
  emptyBox: { alignItems: "center", paddingVertical: 18 },
  emptyTitle: { marginTop: 8, fontSize: 13, fontWeight: "900", color: TEXT },
  emptyText: {
    marginTop: 4,
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "700",
    color: MUTED,
    textAlign: "center",
  },
  primaryBtn: {
    marginTop: 14,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  primaryText: { fontSize: 10, fontWeight: "900", color: "#ffffff" },
  requestCard: {
    marginTop: 9,
    backgroundColor: "#f8fbff",
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#e5efff",
    padding: 11,
  },
  requestTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  requestIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  requestTitle: { fontSize: 11, fontWeight: "900", color: TEXT },
  requestSub: { marginTop: 2, fontSize: 9, fontWeight: "700", color: MUTED },
  requestMessage: {
    marginTop: 8,
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "700",
    color: "#475569",
  },
  priorityLine: { marginTop: 8, flexDirection: "row", alignItems: "center", gap: 5 },
  priorityText: { fontSize: 9, fontWeight: "700", color: MUTED, textTransform: "capitalize" },
  openBadge: {
    backgroundColor: "#fff7ed",
    borderColor: "#fed7aa",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  openText: { fontSize: 8.5, fontWeight: "900", color: "#c2410c", textTransform: "capitalize" },
  closedBadge: {
    backgroundColor: "#eff6ff",
    borderColor: "#bfdbfe",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  closedText: { fontSize: 8.5, fontWeight: "900", color: BLUE, textTransform: "capitalize" },
});