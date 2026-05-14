import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id?: string | null;
  role: string;
  member_status?: string | null;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  department_id?: string | null;
  unit_id?: string | null;
  import_row_id?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
  city?: string | null;
  bio?: string | null;
};

function safeText(value: any) {
  return String(value ?? "").trim();
}

function formatRole(role: string) {
  return String(role || "")
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getMemberName(member: CompanyMemberRow, profile?: ProfileRow) {
  return (
    safeText(member.full_name) ||
    safeText(profile?.full_name) ||
    safeText(member.email) ||
    safeText(member.phone) ||
    "Unnamed employee"
  );
}

function Badge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "green" | "yellow" | "red" | "blue" | "dark";
}) {
  const colors =
    tone === "green"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : tone === "yellow"
      ? { bg: "#fffbeb", border: "#fcd34d", text: "#b45309" }
      : tone === "red"
      ? { bg: "#fef2f2", border: "#fca5a5", text: "#b91c1c" }
      : tone === "blue"
      ? { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" }
      : tone === "dark"
      ? { bg: "#081534", border: "#081534", text: "#ffffff" }
      : { bg: "#fff", border: "#d1d5db", text: "#111827" };

  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
        marginRight: 6,
      }}
    >
      <Text
        style={{
          color: colors.text,
          fontWeight: "800",
          fontSize: 10,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function roleTone(role: string): "neutral" | "dark" | "blue" {
  const r = String(role || "").toLowerCase();
  if (["ceo", "director", "admin", "owner", "founder"].includes(r)) return "dark";
  if (["manager", "hr", "payroll_admin"].includes(r)) return "blue";
  return "neutral";
}

function statusTone(status: string): "neutral" | "green" | "yellow" | "red" {
  const s = String(status || "").toLowerCase();
  if (s === "active") return "green";
  if (s === "pending" || s === "suspended") return "yellow";
  if (s === "fired") return "red";
  return "neutral";
}

const PROMOTION_ROLE_OPTIONS = [
  "manager",
  "director",
  "hr",
  "admin",
  "payroll_admin",
];

export default function CompanyEmployeesScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [members, setMembers] = useState<CompanyMemberRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [companyId, setCompanyId] = useState("");
  const [errorText, setErrorText] = useState("");
  const [activeMembership, setActiveMembership] = useState<CompanyMemberRow | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [showHistoryMenu, setShowHistoryMenu] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [openMemberId, setOpenMemberId] = useState<string | null>(null);

  const canPromote =
    !!activeMembership?.role &&
    ["ceo", "director", "admin"].includes(activeMembership.role.toLowerCase());

  const canSuspend =
    !!activeMembership?.role &&
    ["ceo", "director", "admin", "hr", "manager"].includes(
      activeMembership.role.toLowerCase()
    );

  const canFire =
    !!activeMembership?.role &&
    ["ceo", "director", "manager"].includes(activeMembership.role.toLowerCase());

  const canReactivate =
    !!activeMembership?.role &&
    ["ceo", "director", "admin", "hr", "manager"].includes(
      activeMembership.role.toLowerCase()
    );

  const activeCount = useMemo(
    () => members.filter((m) => (m.member_status || "active") === "active").length,
    [members]
  );

  const suspendedCount = useMemo(
    () => members.filter((m) => (m.member_status || "") === "suspended").length,
    [members]
  );

  const firedCount = useMemo(
    () => members.filter((m) => (m.member_status || "") === "fired").length,
    [members]
  );

  const filteredMembers = useMemo(() => {
    const q = searchText.trim().toLowerCase();

    if (!q) return members;

    return members.filter((member) => {
      const profile = member.user_id ? profilesById[member.user_id] : undefined;
      const name = getMemberName(member, profile).toLowerCase();
      const email = safeText(member.email).toLowerCase();
      const phone = safeText(member.phone).toLowerCase();
      const role = safeText(member.role).toLowerCase();

      return (
        name.includes(q) ||
        email.includes(q) ||
        phone.includes(q) ||
        role.includes(q)
      );
    });
  }, [members, profilesById, searchText]);

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: myMembership, error: myMembershipError } = await supabase
        .from("company_members")
        .select(
          "id, company_id, user_id, role, member_status, full_name, email, phone, department_id, unit_id, import_row_id"
        )
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (myMembershipError) throw myMembershipError;

      if (!myMembership) {
        setErrorText("No active company membership found for this user.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setActiveMembership(myMembership as CompanyMemberRow);
      setCompanyId(myMembership.company_id);

      const { data: companyMembers, error: membersError } = await supabase
        .from("company_members")
        .select(
          "id, company_id, user_id, role, member_status, full_name, email, phone, department_id, unit_id, import_row_id"
        )
        .eq("company_id", myMembership.company_id)
        .in("member_status", ["active", "suspended"])
        .order("created_at", { ascending: true });

      if (membersError) throw membersError;

      const safeMembers = (companyMembers ?? []) as CompanyMemberRow[];
      setMembers(safeMembers);

      const userIds = [
        ...new Set(safeMembers.map((m) => m.user_id).filter(Boolean) as string[]),
      ];

      if (userIds.length > 0) {
        const { data: profilesData } = await supabase
          .from("profiles")
          .select("id, full_name, city, bio")
          .in("id", userIds);

        const map: Record<string, ProfileRow> = {};
        for (const row of (profilesData ?? []) as ProfileRow[]) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const updateLocalMember = (
    memberId: string,
    updates: Partial<Pick<CompanyMemberRow, "role" | "member_status">>
  ) => {
    setMembers((prev) =>
      prev.map((member) => (member.id === memberId ? { ...member, ...updates } : member))
    );
  };

  const profileName = (member: CompanyMemberRow) => {
    const profile = member.user_id ? profilesById[member.user_id] : undefined;
    return getMemberName(member, profile);
  };

  const askForNoteAndRun = async ({
    title,
    message,
    onSubmit,
  }: {
    title: string;
    message: string;
    onSubmit: (note: string | null) => Promise<void>;
  }) => {
    const promptFn = (Alert as any).prompt;

    if (typeof promptFn === "function") {
      promptFn(title, message, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          onPress: async (note?: string) => {
            await onSubmit(note?.trim() ? note.trim() : null);
          },
        },
      ]);
      return;
    }

    Alert.alert(
      title,
      `${message}\n\nThis device does not support text prompt here, so it will continue without a note.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          onPress: async () => {
            await onSubmit(null);
          },
        },
      ]
    );
  };

  const openPromoteMenu = (member: CompanyMemberRow) => {
    if (!canPromote) {
      Alert.alert("Not allowed", "You do not have permission to promote employees.");
      return;
    }

    if ((member.member_status || "active") !== "active") {
      Alert.alert("Unavailable", "Only active employees can be promoted.");
      return;
    }

    const availableRoles = PROMOTION_ROLE_OPTIONS.filter(
      (role) => role.toLowerCase() !== String(member.role || "").toLowerCase()
    );

    Alert.alert(
      "Promote Employee",
      `Choose the new role for ${profileName(member)}.`,
      [
        ...availableRoles.map((role) => ({
          text: `Promote to ${formatRole(role)}`,
          onPress: () => promoteMember(member, role),
        })),
        { text: "Cancel", style: "cancel" as const },
      ]
    );
  };

  const promoteMember = async (member: CompanyMemberRow, newRole: string) => {
    Alert.alert("Confirm Promotion", `Promote ${profileName(member)} to ${formatRole(newRole)}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Promote",
        onPress: async () => {
          await askForNoteAndRun({
            title: "Promotion Note",
            message: "Add an optional note for this promotion.",
            onSubmit: async (note) => {
              try {
                setActingId(member.id);

                const { error } = await supabase.rpc("promote_company_member", {
                  p_company_member_id: member.id,
                  p_new_role: newRole,
                  p_note: note,
                });

                if (error) throw error;

                updateLocalMember(member.id, { role: newRole });
                Alert.alert("Promoted", `${profileName(member)} is now ${formatRole(newRole)}.`);
              } catch (err: any) {
                Alert.alert("Promote failed", err?.message || "Could not promote employee.");
              } finally {
                setActingId(null);
              }
            },
          });
        },
      },
    ]);
  };

  const suspendMember = async (member: CompanyMemberRow) => {
    Alert.alert("Suspend Employee", `Suspend ${profileName(member)}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Suspend",
        style: "destructive",
        onPress: async () => {
          await askForNoteAndRun({
            title: "Suspension Note",
            message: "Add an optional note for this suspension.",
            onSubmit: async (note) => {
              try {
                setActingId(member.id);

                const { error } = await supabase.rpc("suspend_company_member", {
                  p_company_member_id: member.id,
                  p_note: note,
                });

                if (error) throw error;

                updateLocalMember(member.id, { member_status: "suspended" });
                Alert.alert("Suspended", `${profileName(member)} was suspended.`);
              } catch (err: any) {
                Alert.alert("Suspend failed", err?.message || "Could not suspend employee.");
              } finally {
                setActingId(null);
              }
            },
          });
        },
      },
    ]);
  };

  const reactivateMember = async (member: CompanyMemberRow) => {
    Alert.alert("Reactivate Employee", `Reactivate ${profileName(member)}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Reactivate",
        onPress: async () => {
          await askForNoteAndRun({
            title: "Reactivation Note",
            message: "Add an optional note for this reactivation.",
            onSubmit: async (note) => {
              try {
                setActingId(member.id);

                const { error } = await supabase.rpc("reactivate_company_member", {
                  p_company_member_id: member.id,
                  p_note: note,
                });

                if (error) throw error;

                updateLocalMember(member.id, { member_status: "active" });
                Alert.alert("Reactivated", `${profileName(member)} is active again.`);
              } catch (err: any) {
                Alert.alert("Reactivate failed", err?.message || "Could not reactivate employee.");
              } finally {
                setActingId(null);
              }
            },
          });
        },
      },
    ]);
  };

  const fireMember = async (member: CompanyMemberRow) => {
    Alert.alert("Fire Employee", `Fire ${profileName(member)}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Fire",
        style: "destructive",
        onPress: async () => {
          await askForNoteAndRun({
            title: "Firing Note",
            message: "Add an optional note for this firing.",
            onSubmit: async (note) => {
              try {
                setActingId(member.id);

                const { error } = await supabase.rpc("fire_company_member", {
                  p_company_member_id: member.id,
                  p_note: note,
                });

                if (error) throw error;

                updateLocalMember(member.id, { member_status: "fired" });
                Alert.alert("Fired", `${profileName(member)} was fired.`);
              } catch (err: any) {
                Alert.alert("Fire failed", err?.message || "Could not fire employee.");
              } finally {
                setActingId(null);
              }
            },
          });
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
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
          paddingHorizontal: 14,
          paddingTop: 10,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company/company");
            }}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: "#ffffff",
              borderWidth: 1,
              borderColor: "#dbe7ff",
              marginRight: 8,
            }}
          >
            <Text style={{ fontWeight: "900", color: "#081534" }}>‹ Back</Text>
          </Pressable>

          <Text
            style={{
              flex: 1,
              fontSize: 17,
              fontWeight: "900",
              color: "#081534",
            }}
            numberOfLines={1}
          >
            Company Employees
          </Text>

          <Pressable
            onPress={() => setShowHistoryMenu((prev) => !prev)}
            style={{
              paddingHorizontal: 11,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: "#ffffff",
              borderWidth: 1,
              borderColor: "#dbe7ff",
            }}
          >
            <Text style={{ fontWeight: "900", color: "#081534" }}>
              {showHistoryMenu ? "▴" : "▾"}
            </Text>
          </Pressable>
        </View>

        <View
          style={{
            flexDirection: "row",
            gap: 8,
            marginBottom: 10,
          }}
        >
          <View style={miniStatStyle}>
            <Text style={miniStatNumberStyle}>{activeCount}</Text>
            <Text style={miniStatLabelStyle}>Active</Text>
          </View>

          <View style={miniStatStyle}>
            <Text style={miniStatNumberStyle}>{suspendedCount}</Text>
            <Text style={miniStatLabelStyle}>Suspended</Text>
          </View>

          <View style={miniStatStyle}>
            <Text style={miniStatNumberStyle}>{firedCount}</Text>
            <Text style={miniStatLabelStyle}>Fired</Text>
          </View>
        </View>

        <View
          style={{
            backgroundColor: "#ffffff",
            borderWidth: 1,
            borderColor: "#dbe7ff",
            borderRadius: 18,
            paddingHorizontal: 12,
            paddingVertical: 10,
            marginBottom: 10,
          }}
        >
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="🔎 Search employee by name, email, phone, role..."
            placeholderTextColor="#94a3b8"
            style={{
              color: "#081534",
              fontSize: 14,
              fontWeight: "700",
              padding: 0,
            }}
          />
        </View>

        {companyId ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/company-stack/add-company-member",
                params: { companyId },
              })
            }
            style={{
              backgroundColor: "#3556a8",
              borderRadius: 16,
              paddingVertical: 12,
              alignItems: "center",
              marginBottom: 10,
            }}
          >
            <Text style={{ color: "#fff", fontSize: 14, fontWeight: "900" }}>
              + Add Employee
            </Text>
          </Pressable>
        ) : null}

        {showHistoryMenu ? (
          <View
            style={{
              backgroundColor: "#ffffff",
              borderRadius: 18,
              padding: 10,
              borderWidth: 1,
              borderColor: "#dbe7ff",
              marginBottom: 10,
            }}
          >
            {[
              ["Invited", "/company-stack/invited-employees"],
              ["Suspended", "/company-stack/suspended-employees"],
              ["Fired", "/company-stack/fired-employees"],
              ["Lifecycle", "/company-stack/employee-lifecycle-history"],
            ].map(([label, path]) => (
              <Pressable
                key={label}
                onPress={() => router.push(path as any)}
                style={{
                  paddingVertical: 10,
                  borderBottomWidth: label === "Lifecycle" ? 0 : 1,
                  borderBottomColor: "#eef4ff",
                }}
              >
                <Text style={{ color: "#081534", fontSize: 14, fontWeight: "900" }}>
                  {label} ›
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
              Loading employees...
            </Text>
          </View>
        ) : (
          <>
            <Text
              style={{
                color: "#64748b",
                fontSize: 12,
                fontWeight: "900",
                marginBottom: 8,
                marginLeft: 4,
              }}
            >
              Employees ({filteredMembers.length})
            </Text>

            {filteredMembers.length === 0 ? (
              <View
                style={{
                  backgroundColor: "#ffffff",
                  borderRadius: 18,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#dbe7ff",
                }}
              >
                <Text style={{ color: "#64748b", fontWeight: "800" }}>
                  No employees found.
                </Text>
              </View>
            ) : (
              filteredMembers.map((member, index) => {
                const profile = member.user_id ? profilesById[member.user_id] : undefined;
                const name = getMemberName(member, profile);
                const status = member.member_status || "active";
                const isSelf = activeMembership?.id === member.id;
                const busy = actingId === member.id;
                const open = openMemberId === member.id;

                return (
                  <Pressable
                    key={member.id}
                    onPress={() => setOpenMemberId(open ? null : member.id)}
                    style={{
                      paddingVertical: 11,
                      borderBottomWidth: index === filteredMembers.length - 1 ? 0 : 1,
                      borderBottomColor: "#dbe7ff",
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
                      <View
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 21,
                          backgroundColor: "#eaf2ff",
                          alignItems: "center",
                          justifyContent: "center",
                          marginRight: 10,
                        }}
                      >
                        <Text style={{ color: "#3556a8", fontSize: 16, fontWeight: "900" }}>
                          {name.charAt(0).toUpperCase()}
                        </Text>
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            fontSize: 15,
                            fontWeight: "900",
                            color: "#081534",
                          }}
                          numberOfLines={1}
                        >
                          {name}
                        </Text>

                        <View
                          style={{
                            flexDirection: "row",
                            flexWrap: "wrap",
                            marginTop: 5,
                          }}
                        >
                          <Badge label={formatRole(member.role)} tone={roleTone(member.role)} />
                          <Badge label={status} tone={statusTone(status)} />
                          {isSelf ? <Badge label="You" tone="blue" /> : null}
                          {member.import_row_id ? <Badge label="Imported" tone="green" /> : null}
                        </View>

                        {open ? (
                          <View style={{ marginTop: 8 }}>
                            {member.email ? (
                              <Text style={detailTextStyle}>Email: {member.email}</Text>
                            ) : null}

                            {member.phone ? (
                              <Text style={detailTextStyle}>Phone: {member.phone}</Text>
                            ) : null}

                            {profile?.city ? (
                              <Text style={detailTextStyle}>City: {profile.city}</Text>
                            ) : null}

                            {profile?.bio ? (
                              <Text style={detailTextStyle}>Bio: {profile.bio}</Text>
                            ) : null}

                            <Text selectable style={detailTextStyle}>
                              Member ID: {member.id}
                            </Text>

                            {member.user_id ? (
                              <Text selectable style={detailTextStyle}>
                                User ID: {member.user_id}
                              </Text>
                            ) : (
                              <Text style={detailTextStyle}>User ID: Not joined app yet</Text>
                            )}

                            <Pressable
                              onPress={() =>
                                router.push({
                                  pathname: "/company-stack/edit-employee-profile",
                                  params: {
                                    userId: member.user_id || "",
                                    memberId: member.id,
                                    companyId: member.company_id,
                                  },
                                })
                              }
                              style={{
                                marginTop: 10,
                                alignSelf: "flex-start",
                                backgroundColor: "#eaf2ff",
                                borderWidth: 1,
                                borderColor: "#93c5fd",
                                paddingHorizontal: 12,
                                paddingVertical: 8,
                                borderRadius: 12,
                              }}
                            >
                              <Text style={{ color: "#1d4ed8", fontWeight: "900", fontSize: 12 }}>
                                Edit Profile
                              </Text>
                            </Pressable>

                            {!isSelf ? (
                              <View
                                style={{
                                  flexDirection: "row",
                                  flexWrap: "wrap",
                                  marginTop: 10,
                                }}
                              >
                                {canPromote && status === "active" ? (
                                  <SmallAction
                                    label="Promote"
                                    busy={busy}
                                    onPress={() => openPromoteMenu(member)}
                                  />
                                ) : null}

                                {canSuspend && status === "active" ? (
                                  <SmallAction
                                    label="Suspend"
                                    busy={busy}
                                    tone="orange"
                                    onPress={() => suspendMember(member)}
                                  />
                                ) : null}

                                {canReactivate && status === "suspended" ? (
                                  <SmallAction
                                    label="Reactivate"
                                    busy={busy}
                                    tone="green"
                                    onPress={() => reactivateMember(member)}
                                  />
                                ) : null}

                                {canFire && status !== "fired" ? (
                                  <SmallAction
                                    label="Fire"
                                    busy={busy}
                                    tone="red"
                                    onPress={() => fireMember(member)}
                                  />
                                ) : null}

                                {busy ? <ActivityIndicator style={{ marginLeft: 6 }} /> : null}
                              </View>
                            ) : null}
                          </View>
                        ) : (
                          <Text
                            style={{
                              color: "#64748b",
                              fontSize: 12,
                              fontWeight: "700",
                              marginTop: 2,
                            }}
                            numberOfLines={1}
                          >
                            {member.email || member.phone || profile?.city || "Tap to view details"}
                          </Text>
                        )}
                      </View>

                      <Text style={{ color: "#94a3b8", fontWeight: "900", marginLeft: 8 }}>
                        {open ? "▴" : "›"}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            )}

            {!!errorText ? (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  backgroundColor: "#fef2f2",
                  borderRadius: 18,
                  padding: 14,
                  marginTop: 14,
                }}
              >
                <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
                  Error
                </Text>
                <Text style={{ color: "#7f1d1d", fontSize: 13, lineHeight: 20 }}>
                  {errorText}
                </Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function SmallAction({
  label,
  onPress,
  busy,
  tone = "neutral",
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  tone?: "neutral" | "orange" | "red" | "green";
}) {
  const colors =
    tone === "orange"
      ? { bg: "#fff7ed", border: "#fdba74", text: "#c2410c" }
      : tone === "red"
      ? { bg: "#fff1f2", border: "#fda4af", text: "#be123c" }
      : tone === "green"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : { bg: "#ffffff", border: "#d1d5db", text: "#111827" };

  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={{
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 11,
        marginRight: 7,
        marginBottom: 7,
        opacity: busy ? 0.6 : 1,
      }}
    >
      <Text style={{ color: colors.text, fontWeight: "900", fontSize: 12 }}>
        {label}
      </Text>
    </Pressable>
  );
}

const miniStatStyle = {
  flex: 1,
  backgroundColor: "#ffffff",
  borderRadius: 16,
  paddingVertical: 10,
  alignItems: "center" as const,
  borderWidth: 1,
  borderColor: "#dbe7ff",
};

const miniStatNumberStyle = {
  color: "#081534",
  fontSize: 16,
  fontWeight: "900" as const,
};

const miniStatLabelStyle = {
  color: "#64748b",
  fontSize: 10,
  fontWeight: "800" as const,
  marginTop: 2,
};

const detailTextStyle = {
  color: "#475569",
  fontSize: 12,
  fontWeight: "700" as const,
  marginTop: 3,
};