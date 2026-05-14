import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const QUICK_CARD_WIDTH = 190;

type ProfileRow = {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type InternalTabKey =
  | "my_work"
  | "my_money"
  | "profile"
  | "benefits"
  | "profile_settings";

type QuickAccessItem = {
  key: string;
  title: string;
  onPress: () => void;
};

function isFullUrl(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  return safe.startsWith("http://") || safe.startsWith("https://");
}

function getPublicAvatarUrl(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return "";

  if (isFullUrl(safe)) return safe;

  const cleanPath = safe.replace(/^\/+/, "");
  const { data } = supabase.storage.from("avatars").getPublicUrl(cleanPath);
  return data?.publicUrl || "";
}

function SectionCard({
  title,
  children,
  transparent = false,
}: {
  title: string;
  children: React.ReactNode;
  transparent?: boolean;
}) {
  return (
    <View
      style={{
        backgroundColor: transparent ? "rgba(90,141,238,0.12)" : "#ffffff",
        borderRadius: 24,
        padding: 18,
        borderWidth: 1,
        borderColor: transparent ? "#c9dcff" : "#e5e7eb",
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

function WideRow({
  title,
  subtitle,
  onPress,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        backgroundColor: "#f8fafc",
        borderRadius: 18,
        padding: 16,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 10,
      }}
    >
      <Text
        style={{
          fontSize: 16,
          fontWeight: "800",
          color: "#111827",
          marginBottom: subtitle ? 4 : 0,
        }}
      >
        {title}
      </Text>

      {!!subtitle ? (
        <Text
          style={{
            fontSize: 13,
            lineHeight: 19,
            color: "#6b7280",
          }}
        >
          {subtitle}
        </Text>
      ) : null}
    </Pressable>
  );
}

function QuickAccessCard({
  title,
  onPress,
}: QuickAccessItem) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        width: QUICK_CARD_WIDTH,
        minHeight: 100,
        backgroundColor: "rgba(8,21,52,0.96)",
        borderRadius: 20,
        paddingHorizontal: 16,
        paddingVertical: 18,
        marginRight: 12,
        justifyContent: "center",
        borderWidth: 1,
        borderColor: "#28457d",
      }}
    >
      <Text
        style={{
          color: "#ffffff",
          fontSize: 20,
          fontWeight: "900",
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

function StatMiniCard({
  title,
  value,
}: {
  title: string;
  value: string | number;
}) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#ffffff",
        borderRadius: 18,
        padding: 14,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginHorizontal: 4,
      }}
    >
      <Text
        style={{
          fontSize: 22,
          fontWeight: "900",
          color: "#081534",
          marginBottom: 4,
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          color: "#6b7280",
          fontWeight: "700",
          fontSize: 12,
        }}
      >
        {title}
      </Text>
    </View>
  );
}

export default function MeScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [companyMember, setCompanyMember] = useState<CompanyMemberRow | null>(null);
  const [memberships, setMemberships] = useState<CompanyMemberRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const [activeTab, setActiveTab] = useState<InternalTabKey>("my_work");
  const [activeQuickIndex, setActiveQuickIndex] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  const quickScrollRef = useRef<ScrollView | null>(null);

  const role = String(companyMember?.role || "").toLowerCase();

  const canSeeEmployeeDirectory = ["ceo", "director", "admin", "owner", "manager", "hr"].includes(role);

  const openPlaceholder = (label: string) => {
    Alert.alert(label, `${label} screen will be built next.`);
  };

  const openProfileEditor = () => {
    router.push("/auth/create-profile");
  };

  const quickAccessItems: QuickAccessItem[] = useMemo(
    () => [
      {
        key: "tasks",
        title: "My Tasks",
        onPress: () => router.push("/company-stack/me-tasks"),
      },
      {
        key: "clock",
        title: "My Clock",
        onPress: () => router.push("/company-stack/me-clock"),
      },
      {
        key: "shifts",
        title: "My Shifts",
        onPress: () => router.push("/company-stack/me-shifts"),
      },
      {
        key: "manager",
        title: "My Manager",
        onPress: () => router.push("/company-stack/my-manager"),
      },
      {
        key: "membership",
        title: "Role & Membership",
        onPress: () => router.push("/company-stack/role-and-membership"),
      },
      {
        key: "documents",
        title: "My Documents",
        onPress: () => router.push("/company-stack/me-documents"),
      },
      {
        key: "profile",
        title: "Edit Profile",
        onPress: openProfileEditor,
      },
    ],
    []
  );

  const initials = useMemo(() => {
    const name = profile?.full_name?.trim();
    if (!name) return "ME";
    const parts = name.split(" ").filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }, [profile?.full_name]);

  const avatarPreviewUrl = useMemo(() => {
    const base = getPublicAvatarUrl(profile?.avatar_url);
    if (!base) return "";
    return `${base}${base.includes("?") ? "&" : "?"}v=${encodeURIComponent(
      String(profile?.avatar_url || "")
    )}`;
  }, [profile?.avatar_url]);

  const loadMe = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: profileRow, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url")
        .eq("id", uid)
        .limit(1)
        .maybeSingle();

      if (profileError) {
        setErrorText(`Profile error: ${profileError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setProfile((profileRow as ProfileRow | null) ?? null);

      const { data: membershipRows, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .order("id", { ascending: true });

      if (membershipError) {
        setErrorText(`Membership error: ${membershipError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMemberships = (membershipRows ?? []) as CompanyMemberRow[];
      setMemberships(safeMemberships);

      if (safeMemberships.length === 0) {
        setCompanyMember(null);
        setErrorText("No company membership found for this user.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const activeMembership =
        safeMemberships.find((row) => row.company_id === savedCompanyId) ||
        safeMemberships[0];

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeMembership.company_id);
      setCompanyMember(activeMembership);

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown me screen error.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  const switchActiveCompany = async (companyId: string) => {
    try {
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, companyId);
      setLoading(true);
      await loadMe();
    } catch (err: any) {
      setErrorText(err?.message ?? "Could not switch active company.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadMe();
  }, []);

  const onQuickScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    const index = Math.round(x / (QUICK_CARD_WIDTH + 12));
    if (index >= 0 && index < quickAccessItems.length) {
      setActiveQuickIndex(index);
    }
  };

  const renderTabContent = () => {
    if (activeTab === "my_work") {
      return (
        <SectionCard title="My Work" transparent>
          <WideRow
            title="My Tasks"
            subtitle="Assigned tasks"
            onPress={() => router.push("/company-stack/me-tasks")}
          />
          <WideRow
            title="My Clock"
            subtitle="Smart clock"
            onPress={() => router.push("/company-stack/me-clock")}
          />
          <WideRow
            title="My Shifts"
            subtitle="Assigned shifts"
            onPress={() => router.push("/company-stack/me-shifts")}
          />
          <WideRow
            title="My Schedule"
            subtitle="Work days and time"
            onPress={() => router.push("/company-stack/me-schedule")}
          />
         <WideRow
  title="My Attendance"
  subtitle="Attendance history"
  onPress={() => router.push("/company-stack/me-attendance")}
/>

<WideRow
  title="My Requests"
  subtitle="Requests and reviews"
  onPress={() => router.push("/company-stack/me-requests")}
/>
        </SectionCard>
      );
    }

    if (activeTab === "my_money") {
      return (
        <SectionCard title="My Money" transparent>

          <WideRow
  title="My Payments"
  subtitle="Payments sent to me"
  onPress={() => router.push("/company-stack/me-payments")}
/>
         <WideRow
  title="My Payslips"
  subtitle="Salary slips"
  onPress={() => router.push("/company-stack/me-payslips")}
/>

<WideRow
  title="My Payroll History"
  subtitle="Payroll history"
  onPress={() => router.push("/company-stack/me-payroll")}
/>
        </SectionCard>
      );
    }

    if (activeTab === "profile") {
      return (
        <SectionCard title="My Profile" transparent>
          <WideRow
            title="Edit My Profile"
            subtitle="Update details"
            onPress={openProfileEditor}
          />
          <WideRow
            title="Profile Picture"
            subtitle="Change picture"
            onPress={openProfileEditor}
          />
          <WideRow
            title="My Manager"
            subtitle="Reporting lines"
            onPress={() => router.push("/company-stack/my-manager")}
          />
          <WideRow
            title="Role & Membership"
            subtitle="Role and units"
            onPress={() => router.push("/company-stack/role-and-membership")}
          />
          <WideRow
            title="My Documents"
            subtitle="Files and records"
            onPress={() => router.push("/company-stack/me-documents")}
          />
        </SectionCard>
      );
    }

    if (activeTab === "benefits") {
  return (
    <SectionCard title="My Benefits" transparent>
      <WideRow
        title="Company Car"
        subtitle="Vehicle benefit"
        onPress={() =>
          router.push({
            pathname: "/company-stack/benefit-detail",
            params: { type: "company_car" },
          })
        }
      />

      <WideRow
        title="Company House"
        subtitle="Housing benefit"
        onPress={() =>
          router.push({
            pathname: "/company-stack/benefit-detail",
            params: { type: "company_house" },
          })
        }
      />

      <WideRow
        title="Loan Application"
        subtitle="Loan support"
        onPress={() =>
          router.push({
            pathname: "/company-stack/benefit-detail",
            params: { type: "loan" },
          })
        }
      />

      <WideRow
        title="Family Support"
        subtitle="Family support"
        onPress={() =>
          router.push({
            pathname: "/company-stack/benefit-detail",
            params: { type: "family_support" },
          })
        }
      />

      <WideRow
        title="Funeral Cover"
        subtitle="Protection benefit"
        onPress={() =>
          router.push({
            pathname: "/company-stack/benefit-detail",
            params: { type: "funeral_cover" },
          })
        }
      />

      <WideRow
        title="Insurance"
        subtitle="Insurance benefit"
        onPress={() =>
          router.push({
            pathname: "/company-stack/benefit-detail",
            params: { type: "insurance" },
          })
        }
      />

      <WideRow
        title="My Benefit Applications"
        subtitle="Track requests"
        onPress={() => router.push("/company-stack/benefit-history")}
      />
    </SectionCard>
  );
}

    return (
      <SectionCard title="Profile Settings" transparent>
        <WideRow
          title="Edit My Profile"
          subtitle="Change account details"
          onPress={openProfileEditor}
        />
        <WideRow
          title="Profile Picture"
          subtitle="Upload or change picture"
          onPress={openProfileEditor}
        />
        <WideRow
          title="Theme & Appearance"
          subtitle="Screen look"
          onPress={() => openPlaceholder("Theme & Appearance")}
        />
        <WideRow
          title="My Preferences"
          subtitle="Personal settings"
          onPress={() => openPlaceholder("My Preferences")}
        />
      </SectionCard>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 20,
          }}
        >
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>Loading me...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        stickyHeaderIndices={[0]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadMe();
            }}
          />
        }
        contentContainerStyle={{
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            backgroundColor: "#f3f4f6",
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: menuOpen ? 12 : 10,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(203,213,225,0.45)",
          }}
        >
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <Text
              style={{
                fontSize: 34,
                fontWeight: "900",
                color: "#0f172a",
              }}
            >
              Me
            </Text>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Pressable
                onPress={() => openPlaceholder("Search")}
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 23,
                  backgroundColor: "#ffffff",
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  alignItems: "center",
                  justifyContent: "center",
                  marginRight: 8,
                }}
              >
                <Text style={{ fontSize: 18 }}>⌕</Text>
              </Pressable>

              <Pressable
                onPress={() => setMenuOpen((prev) => !prev)}
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 23,
                  backgroundColor: "#ffffff",
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 18 }}>{menuOpen ? "×" : "☰"}</Text>
              </Pressable>
            </View>
          </View>

          {menuOpen ? (
            <View
              style={{
                marginTop: 12,
                backgroundColor: "#17306a",
                borderRadius: 22,
                padding: 14,
                borderWidth: 1,
                borderColor: "#3556a8",
              }}
            >
              {[
                { key: "my_work", label: "My Work" },
                { key: "my_money", label: "My Money" },
                { key: "profile", label: "My Profile" },
                { key: "benefits", label: "My Benefits" },
                { key: "profile_settings", label: "Profile Settings" },
              ].map((item) => {
                const isActive = activeTab === item.key;

                return (
                  <Pressable
                    key={item.key}
                    onPress={() => {
                      setActiveTab(item.key as InternalTabKey);
                      setMenuOpen(false);
                    }}
                    style={{
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      borderRadius: 16,
                      backgroundColor: isActive ? "rgba(255,255,255,0.16)" : "transparent",
                      borderWidth: 1,
                      borderColor: isActive ? "rgba(255,255,255,0.25)" : "transparent",
                      marginBottom: item.key === "profile_settings" ? 0 : 8,
                    }}
                  >
                    <Text
                      style={{
                        color: "#ffffff",
                        fontSize: 15,
                        fontWeight: "800",
                      }}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: 20, paddingTop: 14 }}>
          <View
            style={{
              backgroundColor: "#081534",
              borderRadius: 24,
              paddingHorizontal: 16,
              paddingVertical: 14,
              marginBottom: 16,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              {avatarPreviewUrl ? (
                <Image
                  source={{ uri: avatarPreviewUrl }}
                  resizeMode="cover"
                  onError={(e) => {
                    console.log("me screen avatar load error:", e.nativeEvent);
                    console.log("me screen avatar raw value:", profile?.avatar_url);
                    console.log("me screen avatar public url:", avatarPreviewUrl);
                  }}
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 28,
                    marginRight: 12,
                    backgroundColor: "#dbeafe",
                    borderWidth: 2,
                    borderColor: "rgba(255,255,255,0.18)",
                  }}
                />
              ) : (
                <View
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 28,
                    backgroundColor: "#dbeafe",
                    alignItems: "center",
                    justifyContent: "center",
                    marginRight: 12,
                  }}
                >
                  <Text
                    style={{
                      color: "#081534",
                      fontWeight: "900",
                      fontSize: 20,
                    }}
                  >
                    {initials}
                  </Text>
                </View>
              )}

              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: "#fff",
                    fontSize: 24,
                    fontWeight: "900",
                    marginBottom: 4,
                  }}
                >
                  {profile?.full_name || "Employee"}
                </Text>

                <Text
                  style={{
                    color: "#dbeafe",
                    fontSize: 13,
                    lineHeight: 18,
                  }}
                >
                  {companyMember?.role || "Not assigned"}
                </Text>
              </View>

              <Pressable
                onPress={openProfileEditor}
                style={{
                  backgroundColor: "#ffffff",
                  borderRadius: 14,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}
              >
                <Text
                  style={{
                    color: "#081534",
                    fontWeight: "900",
                    fontSize: 13,
                  }}
                >
                  Edit
                </Text>
              </Pressable>
            </View>
          </View>

          {memberships.length > 1 ? (
            <SectionCard title="Switch Company">
              <Text
                style={{
                  fontSize: 14,
                  lineHeight: 21,
                  color: "#6b7280",
                  marginBottom: 12,
                }}
              >
                Choose the company you want to work inside right now.
              </Text>

              {memberships.map((row, index) => {
                const isActive = row.company_id === companyMember?.company_id;

                return (
                  <Pressable
                    key={row.id}
                    onPress={() => switchActiveCompany(row.company_id)}
                    style={{
                      paddingVertical: 14,
                      paddingHorizontal: 14,
                      borderRadius: 18,
                      borderWidth: 1,
                      borderColor: isActive ? "#081534" : "#e5e7eb",
                      backgroundColor: isActive ? "#eef4ff" : "#fff",
                      marginBottom: index === memberships.length - 1 ? 0 : 10,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 16,
                        fontWeight: "900",
                        color: "#111827",
                      }}
                    >
                      Company ID: {row.company_id}
                    </Text>

                    <Text
                      style={{
                        marginTop: 4,
                        fontSize: 13,
                        color: "#6b7280",
                      }}
                    >
                      Role: {row.role}
                    </Text>

                    <Text
                      style={{
                        marginTop: 6,
                        fontSize: 13,
                        fontWeight: "800",
                        color: isActive ? "#081534" : "#374151",
                      }}
                    >
                      {isActive ? "Active company" : "Switch to this company"}
                    </Text>
                  </Pressable>
                );
              })}
            </SectionCard>
          ) : null}

          <SectionCard title="Quick Access" transparent>
            <ScrollView
              ref={quickScrollRef}
              horizontal
              pagingEnabled={false}
              snapToInterval={QUICK_CARD_WIDTH + 12}
              decelerationRate="fast"
              showsHorizontalScrollIndicator={false}
              onScroll={onQuickScroll}
              scrollEventThrottle={16}
              contentContainerStyle={{ paddingRight: 8 }}
            >
              {quickAccessItems.map((item) => (
                <QuickAccessCard
                  key={item.key}
                  title={item.title}
                  onPress={item.onPress}
                />
              ))}
            </ScrollView>

            <View
              style={{
                flexDirection: "row",
                justifyContent: "center",
                marginTop: 14,
              }}
            >
              {quickAccessItems.map((_, index) => (
                <View
                  key={`dot-${index}`}
                  style={{
                    width: activeQuickIndex === index ? 16 : 7,
                    height: 7,
                    borderRadius: 999,
                    backgroundColor:
                      activeQuickIndex === index ? "#3556a8" : "#cbd5e1",
                    marginHorizontal: 4,
                  }}
                />
              ))}
            </View>
          </SectionCard>

          <View style={{ flexDirection: "row", marginHorizontal: -4, marginBottom: 16 }}>
            <StatMiniCard title="Quick Cards" value={quickAccessItems.length} />
            <StatMiniCard title="Companies" value={memberships.length} />
            <StatMiniCard title="Role" value={companyMember?.role || "--"} />
          </View>

          {renderTabContent()}

          {canSeeEmployeeDirectory ? (
            <SectionCard title="Leadership Access">
              <WideRow
                title="Employees"
                subtitle="Employee directory"
                onPress={() => router.push("/company-stack/employees")}
              />
              <WideRow
                title="My Team"
                subtitle="Team members"
                onPress={() => router.push("/company-stack/my-team")}
              />
              <WideRow
                title="Reporting Lines"
                subtitle="Company structure"
                onPress={() => router.push("/company-stack/reporting-line")}
              />

         <WideRow
  title="Benefit Approvals"
  subtitle="Approve or reject employee benefit requests"
  onPress={() => router.push("/company-stack/benefit-approval")}
/>

<WideRow
  title="Create Benefit"
  subtitle="Add company benefit"
  onPress={() => router.push("/company-stack/benefit-create")}
/>

              <WideRow
  title="Assigned Requests"
  subtitle="Review requests assigned to you"
  onPress={() => router.push("/company-stack/manager-requests")}
/>
            </SectionCard>
          ) : null}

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
              <Text
                style={{
                  color: "#b91c1c",
                  fontWeight: "900",
                  marginBottom: 6,
                }}
              >
                Error
              </Text>
              <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
                {errorText}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}