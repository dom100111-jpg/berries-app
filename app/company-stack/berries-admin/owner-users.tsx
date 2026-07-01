// app/company-stack/berries-admin/owner-users.tsx
// BERRIES ADMIN - OWNER USERS
// Owner-only user and permission management.
// Manage owner accounts, global admins, service admins, country admins and blocked roles.
// This screen does not expose customer private data.

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

import { router } from "expo-router";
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

import { supabase } from "../../../src/lib/supabase";
import { safeInsertAuditLog } from "../../../src/lib/auditLogger";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

type OwnerUserRow = {
  id: string;
  user_id?: string | null;
  email?: string | null;
  full_name?: string | null;
  role?: string | null;
  service_type?: string | null;
  country_code?: string | null;
  city?: string | null;
  active?: boolean | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type CountryRow = {
  id: string;
  country_name?: string | null;
  country_code?: string | null;
  currency_code?: string | null;
  currency_symbol?: string | null;
};

type AuditLogRow = {
  id: string;
  action_type?: string | null;
  actor_id?: string | null;
  actor_role?: string | null;
  target_id?: string | null;
  target_type?: string | null;
  notes?: string | null;
  created_at?: string | null;
};

const ROLE_OPTIONS = [
  "owner",
  "global_admin",
  "country_admin",
  "service_admin",
  "finance_admin",
  "support_admin",
  "safety_admin",
];

const SERVICE_OPTIONS = [
  "all",
  "ride",
  "delivery",
  "towing",
  "ambulance",
  "logistics",
  "truck",
  "bus",
  "motorcycle",
  "electrician",
  "plumbing",
  "cleaning",
  "mechanic",
  "gardening",
  "education",
  "babysitting",
];

function clean(value?: string | null) {
  return String(value || "unknown")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function dateText(value?: string | null) {
  if (!value) return "No date";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "No date";
  return d.toLocaleDateString();
}

function roleColor(role?: string | null) {
  const safe = String(role || "").toLowerCase();
  if (safe === "owner") return DARK;
  if (safe === "global_admin") return BLUE;
  if (safe === "country_admin") return GREEN;
  if (safe === "service_admin") return AMBER;
  if (safe.includes("finance")) return "#7c3aed";
  if (safe.includes("safety")) return RED;
  return "#64748b";
}

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

export default function OwnerUsersScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [users, setUsers] = useState<OwnerUserRow[]>([]);
  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  const [activeTab, setActiveTab] = useState<"active" | "disabled" | "create">("active");

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("service_admin");
  const [serviceType, setServiceType] = useState("ride");
  const [countryCode, setCountryCode] = useState("");
  const [city, setCity] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [userResult, countryResult, auditResult] = await Promise.all([
        supabase
          .from("berries_owner_users")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500),

        supabase
          .from("berries_countries")
          .select("*")
          .order("country_name", { ascending: true }),

        supabase
          .from("berries_audit_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

      if (userResult.error) throw userResult.error;
      if (countryResult.error) throw countryResult.error;
      if (auditResult.error) {
        setAuditLogs([]);
      } else {
        setAuditLogs((auditResult.data || []) as AuditLogRow[]);
      }

      setUsers((userResult.data || []) as OwnerUserRow[]);
      setCountries((countryResult.data || []) as CountryRow[]);
    } catch (error: any) {
      Alert.alert("Owner Users", error?.message || "Could not load owner users.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel("berries-owner-users-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_owner_users" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const stats = useMemo(() => {
    return {
      active: users.filter((item) => item.active !== false).length,
      disabled: users.filter((item) => item.active === false).length,
      owners: users.filter((item) => String(item.role || "").toLowerCase() === "owner").length,
      serviceAdmins: users.filter((item) => String(item.role || "").toLowerCase() === "service_admin").length,
    };
  }, [users]);

  const filtered = useMemo(() => {
    if (activeTab === "active") return users.filter((item) => item.active !== false);
    if (activeTab === "disabled") return users.filter((item) => item.active === false);
    return [];
  }, [activeTab, users]);

  const writeAudit = useCallback(async (actionType: string, targetId: string, notes: string) => {
    try {
      const { data: authData } = await supabase.auth.getUser();

      await safeInsertAuditLog({
        action_type: actionType,
        actor_id: authData.user?.id || null,
        actor_role: "owner",
        target_id: targetId,
        target_type: "owner_user",
        notes,
      });
    } catch {}
  }, []);

  const saveUser = useCallback(async () => {
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = fullName.trim();
      const cleanUserId = userId.trim();
      const cleanCountry = countryCode.trim().toUpperCase();
      const cleanCity = city.trim();

      if (!cleanEmail && !cleanUserId) {
        Alert.alert("Missing user", "Add the user's email or user ID.");
        return;
      }

      if (!role) {
        Alert.alert("Missing role", "Choose a role.");
        return;
      }

      setSaving(true);

      const { data: authData } = await supabase.auth.getUser();

      const { data, error } = await supabase
        .from("berries_owner_users")
        .insert({
          user_id: cleanUserId || null,
          email: cleanEmail || null,
          full_name: cleanName || null,
          role,
          service_type: serviceType || "all",
          country_code: cleanCountry || null,
          city: cleanCity || null,
          active: true,
          created_by: authData.user?.id || null,
          updated_at: new Date().toISOString(),
        })
        .select()
        .maybeSingle();

      if (error) throw error;

      await writeAudit(
        "owner_user_created",
        data?.id || cleanUserId || cleanEmail,
        `Created ${clean(role)} permission for ${cleanName || cleanEmail || cleanUserId}`
      );

      setEmail("");
      setFullName("");
      setUserId("");
      setRole("service_admin");
      setServiceType("ride");
      setCountryCode("");
      setCity("");
      setActiveTab("active");

      Alert.alert("User saved", "Owner permission user was created.");
      loadData();
    } catch (error: any) {
      Alert.alert("Save user", error?.message || "Could not save owner user.");
    } finally {
      setSaving(false);
    }
  }, [city, countryCode, email, fullName, loadData, role, serviceType, userId, writeAudit]);

  const toggleUser = useCallback(
    async (item: OwnerUserRow) => {
      try {
        const nextActive = item.active === false;

        const { error } = await supabase
          .from("berries_owner_users")
          .update({
            active: nextActive,
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.id);

        if (error) throw error;

        await writeAudit(
          nextActive ? "owner_user_enabled" : "owner_user_disabled",
          item.id,
          `${nextActive ? "Enabled" : "Disabled"} ${item.email || item.full_name || item.user_id}`
        );

        loadData();
      } catch (error: any) {
        Alert.alert("Update user", error?.message || "Could not update user.");
      }
    },
    [loadData, writeAudit]
  );

  const removeUser = useCallback(
    async (item: OwnerUserRow) => {
      Alert.alert(
        "Remove user",
        "This removes the permission row, not the auth account. Continue?",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Remove",
            style: "destructive",
            onPress: async () => {
              try {
                const { error } = await supabase
                  .from("berries_owner_users")
                  .delete()
                  .eq("id", item.id);

                if (error) throw error;

                await writeAudit(
                  "owner_user_removed",
                  item.id,
                  `Removed permission for ${item.email || item.full_name || item.user_id}`
                );

                loadData();
              } catch (error: any) {
                Alert.alert("Remove user", error?.message || "Could not remove user.");
              }
            },
          },
        ]
      );
    },
    [loadData, writeAudit]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading owner users...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Owner Users</Text>
          <Text style={styles.subtitle}>Global permissions and owner access</Text>
        </View>

        <Pressable
          style={styles.refreshBtn}
          onPress={() => {
            setRefreshing(true);
            loadData();
          }}
        >
          <Icon name="refresh" size={18} color="#ffffff" />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Icon name="shield-account" size={27} color="#ffffff" />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Owner Permission Center</Text>
            <Text style={styles.heroText}>
              Manage who can access Berries owner tools, country control, service administration, finance, safety and support.
            </Text>
          </View>
        </View>

        <View style={styles.warningBox}>
          <Icon name="lock-alert-outline" size={18} color={RED} />
          <Text style={styles.warningText}>
            Only owner accounts should access this page. Never give owner role to service admins unless they are trusted platform owners.
          </Text>
        </View>

        <View style={styles.grid}>
          <StatCard icon="account-check" label="Active" value={`${stats.active}`} color={GREEN} />
          <StatCard icon="account-off" label="Disabled" value={`${stats.disabled}`} color={RED} />
          <StatCard icon="shield-crown" label="Owners" value={`${stats.owners}`} color={DARK} />
          <StatCard icon="account-tie" label="Service Admins" value={`${stats.serviceAdmins}`} color={BLUE} />
        </View>

        <View style={styles.tabs}>
          <Tab title="Active" active={activeTab === "active"} onPress={() => setActiveTab("active")} />
          <Tab title="Disabled" active={activeTab === "disabled"} onPress={() => setActiveTab("disabled")} />
          <Tab title="Create" active={activeTab === "create"} onPress={() => setActiveTab("create")} />
        </View>

        {activeTab === "create" ? (
          <View style={styles.section}>
            <SectionTitle icon="account-plus" title="Create Permission User" />

            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="Full name"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />

            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              placeholderTextColor="#94a3b8"
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />

            <TextInput
              value={userId}
              onChangeText={setUserId}
              placeholder="User ID if known"
              placeholderTextColor="#94a3b8"
              autoCapitalize="none"
              style={styles.input}
            />

            <Text style={styles.smallLabel}>Role</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
              {ROLE_OPTIONS.map((option) => (
                <Pressable
                  key={option}
                  style={[styles.optionChip, role === option && styles.optionChipActive]}
                  onPress={() => setRole(option)}
                >
                  <Text style={[styles.optionText, role === option && styles.optionTextActive]}>
                    {clean(option)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.smallLabel}>Service Type</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
              {SERVICE_OPTIONS.map((option) => (
                <Pressable
                  key={option}
                  style={[styles.optionChip, serviceType === option && styles.optionChipActive]}
                  onPress={() => setServiceType(option)}
                >
                  <Text style={[styles.optionText, serviceType === option && styles.optionTextActive]}>
                    {clean(option)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.inputRow}>
              <TextInput
                value={countryCode}
                onChangeText={setCountryCode}
                placeholder="Country code"
                placeholderTextColor="#94a3b8"
                autoCapitalize="characters"
                style={[styles.input, styles.inputHalf]}
              />

              <TextInput
                value={city}
                onChangeText={setCity}
                placeholder="City"
                placeholderTextColor="#94a3b8"
                style={[styles.input, styles.inputHalf]}
              />
            </View>

            <Pressable
              style={[styles.saveBtn, saving && { opacity: 0.5 }]}
              onPress={saveUser}
              disabled={saving}
            >
              <Icon name="content-save" size={16} color="#ffffff" />
              <Text style={styles.saveText}>{saving ? "Saving..." : "Save Permission User"}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.section}>
            <SectionTitle
              icon={activeTab === "active" ? "account-check" : "account-off"}
              title={activeTab === "active" ? "Active Permission Users" : "Disabled Permission Users"}
            />

            {filtered.length === 0 ? (
              <Empty text={`No ${activeTab} users.`} />
            ) : (
              filtered.map((item) => (
                <View key={item.id} style={styles.userCard}>
                  <View style={styles.userTop}>
                    <View style={[styles.avatar, { backgroundColor: roleColor(item.role) }]}>
                      <Icon name="account" size={20} color="#ffffff" />
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.userName}>
                        {item.full_name || item.email || `User ${shortId(item.user_id)}`}
                      </Text>
                      <Text style={styles.userSub}>
                        {item.email || shortId(item.user_id)} • {dateText(item.created_at)}
                      </Text>
                    </View>

                    <View style={[styles.rolePill, { backgroundColor: roleColor(item.role) }]}>
                      <Text style={styles.roleText}>{clean(item.role)}</Text>
                    </View>
                  </View>

                  <View style={styles.detailGrid}>
                    <Info label="Service" value={clean(item.service_type || "all")} />
                    <Info label="Country" value={item.country_code || "Global"} />
                    <Info label="City" value={item.city || "All cities"} />
                    <Info label="Status" value={item.active === false ? "Disabled" : "Active"} />
                  </View>

                  <View style={styles.actions}>
                    <Pressable
                      style={[
                        styles.actionBtn,
                        { backgroundColor: item.active === false ? GREEN : AMBER },
                      ]}
                      onPress={() => toggleUser(item)}
                    >
                      <Icon
                        name={item.active === false ? "account-check" : "account-off"}
                        size={15}
                        color="#ffffff"
                      />
                      <Text style={styles.actionText}>
                        {item.active === false ? "Enable" : "Disable"}
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[styles.actionBtn, { backgroundColor: RED }]}
                      onPress={() => removeUser(item)}
                    >
                      <Icon name="trash-can-outline" size={15} color="#ffffff" />
                      <Text style={styles.actionText}>Remove</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        <View style={styles.section}>
          <SectionTitle icon="clipboard-text-clock-outline" title="Recent Permission Activity" />

          {auditLogs.length === 0 ? (
            <Empty text="No audit activity yet." />
          ) : (
            auditLogs.slice(0, 10).map((log) => (
              <View key={log.id} style={styles.auditRow}>
                <View style={styles.auditIcon}>
                  <Icon name="history" size={15} color="#ffffff" />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.auditTitle}>{clean(log.action_type)}</Text>
                  <Text style={styles.auditSub}>{log.notes || "No notes"}</Text>
                </View>

                <Text style={styles.auditDate}>{dateText(log.created_at)}</Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: string;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: color }]}>
        <Icon name={icon} size={17} color="#ffffff" />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Tab({
  title,
  active,
  onPress,
}: {
  title: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.tab, active && styles.tabActive]} onPress={onPress}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{title}</Text>
    </Pressable>
  );
}

function SectionTitle({ icon, title }: { icon: string; title: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Icon name={icon} size={18} color={BLUE} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoBox}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View style={styles.emptyBox}>
      <Icon name="inbox-outline" size={25} color={MUTED} />
      <Text style={styles.emptyText}>{text}</Text>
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
  loadingText: { color: MUTED, marginTop: 8, fontSize: 11, fontWeight: "800" },
  header: {
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  content: { padding: 12, paddingBottom: 36 },
  hero: {
    backgroundColor: DARK,
    borderRadius: 24,
    padding: 15,
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
  },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: { color: "#ffffff", fontSize: 17, fontWeight: "900" },
  heroText: { color: "#cbd5e1", fontSize: 10, fontWeight: "800", lineHeight: 15, marginTop: 4 },
  warningBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 18,
    padding: 11,
    flexDirection: "row",
    gap: 8,
    marginTop: 11,
  },
  warningText: { flex: 1, color: "#991b1b", fontSize: 10, fontWeight: "800", lineHeight: 15 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 11 },
  statCard: {
    width: "48.8%",
    backgroundColor: CARD,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 11,
  },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  statValue: { color: DARK, fontSize: 17, fontWeight: "900" },
  statLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginTop: 2 },
  tabs: {
    backgroundColor: "#e2e8f0",
    borderRadius: 999,
    padding: 3,
    flexDirection: "row",
    marginTop: 12,
  },
  tab: { flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: DARK },
  tabText: { color: MUTED, fontSize: 10, fontWeight: "900" },
  tabTextActive: { color: "#ffffff" },
  section: {
    backgroundColor: CARD,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginTop: 12,
  },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  sectionTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  input: {
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 10,
    color: DARK,
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 8,
  },
  inputRow: { flexDirection: "row", gap: 8 },
  inputHalf: { flex: 1 },
  smallLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginBottom: 6, marginTop: 4 },
  optionRow: { gap: 7, paddingBottom: 8 },
  optionChip: {
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  optionChipActive: { backgroundColor: BLUE, borderColor: BLUE },
  optionText: { color: DARK, fontSize: 9, fontWeight: "900" },
  optionTextActive: { color: "#ffffff" },
  saveBtn: {
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
    marginTop: 4,
  },
  saveText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  userCard: {
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 11,
    paddingBottom: 10,
  },
  userTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  userName: { color: DARK, fontSize: 13, fontWeight: "900" },
  userSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  rolePill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6 },
  roleText: { color: "#ffffff", fontSize: 8, fontWeight: "900" },
  detailGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  infoBox: {
    width: "48%",
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 9,
  },
  infoLabel: { color: MUTED, fontSize: 8, fontWeight: "900" },
  infoValue: { color: DARK, fontSize: 10, fontWeight: "900", marginTop: 2 },
  actions: { flexDirection: "row", gap: 8, marginTop: 10 },
  actionBtn: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  actionText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  auditRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 10,
  },
  auditIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  auditTitle: { color: DARK, fontSize: 11, fontWeight: "900" },
  auditSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  auditDate: { color: MUTED, fontSize: 8, fontWeight: "900" },
  emptyBox: { alignItems: "center", paddingVertical: 28 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8, textAlign: "center" },
});
