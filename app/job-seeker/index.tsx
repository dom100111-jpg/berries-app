import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

type BottomTab = "profile" | "feeds" | "cv" | "store" | "qa";

type JobProfileRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  phone?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  preferred_job_title?: string | null;
  profile_completed?: boolean | null;
  cv_generated?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function BottomMiniTab({
  icon,
  label,
  active,
  onPress,
}: {
  icon: string;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.bottomMiniTab, active && styles.bottomMiniTabActive]}
    >
      <Text style={styles.bottomMiniTabIcon}>{icon}</Text>
      <Text style={[styles.bottomMiniTabText, active && styles.bottomMiniTabTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function SmallStat({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.smallStat}>
      <Text style={styles.smallStatValue}>{value}</Text>
      <Text style={styles.smallStatLabel}>{label}</Text>
    </View>
  );
}

export default function JobSeekerIndexScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [activeTab, setActiveTab] = useState<BottomTab>("feeds");
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  const [profile, setProfile] = useState<JobProfileRow | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const { data: profileData, error: profileError } = await supabase
        .from("job_profiles")
        .select(
          "id, user_id, full_name, phone, city, region, country, preferred_job_title, profile_completed, cv_generated, created_at, updated_at"
        )
        .eq("user_id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      setProfile((profileData as JobProfileRow | null) || null);
    } catch (error: any) {
      console.error("job seeker workspace error:", error);
      setErrorText(error?.message || "Failed to open job seeker workspace.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadWorkspace();
  }, [loadWorkspace]);

  const locationLine = useMemo(() => {
    return [profile?.city, profile?.region, profile?.country].filter(Boolean).join(", ");
  }, [profile?.city, profile?.region, profile?.country]);

  const readiness = useMemo(() => {
    if (!profile) return 0;

    const checks = [
      profile.full_name,
      profile.phone,
      profile.city,
      profile.country,
      profile.preferred_job_title,
      profile.profile_completed ? "yes" : "",
    ];

    const done = checks.filter(
      (item) => item !== null && item !== undefined && String(item).trim() !== ""
    ).length;

    return Math.round((done / checks.length) * 100);
  }, [profile]);

  const handleTabPress = useCallback((tab: BottomTab) => {
    setActiveTab(tab);

    if (tab === "profile") {
      router.push("/job-seeker/profile-create");
      return;
    }

    if (tab === "feeds") {
      router.push("/job-seeker/feed");
      return;
    }

    if (tab === "cv") {
      router.push("/job-seeker/cv-generator");
      return;
    }

    if (tab === "store") {
      router.push("/job-seeker/store");
      return;
    }

    if (tab === "qa") {
      router.push("/job-seeker/qa");
      return;
    }
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <View style={styles.heroCard}>
            <Text style={styles.heroMini}>MY JOB SPACE</Text>
            <Text style={styles.heroTitle}>Opening your workspace...</Text>

            <View style={styles.loaderWrap}>
              <ActivityIndicator color="#081534" />
              <Text style={styles.loadingText}>Checking profile...</Text>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.container}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/choose-space");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.heroCard}>
            <Text style={styles.heroMini}>MY JOB SPACE</Text>
            <Text style={styles.heroTitle}>My Job Space</Text>

            <View style={styles.heroStatsRow}>
              <SmallStat label="Ready" value={`${readiness}%`} />
              <SmallStat label="CV" value={profile?.cv_generated ? "Yes" : "No"} />
              <SmallStat label="Profile" value={profile?.profile_completed ? "Done" : "Start"} />
            </View>
          </View>

          <View style={styles.sectionCard}>
            <Pressable
              onPress={() => setWorkspaceOpen((prev) => !prev)}
              style={styles.workspaceHeader}
            >
              <Text style={styles.sectionTitle}>Job Seeker Workspace</Text>
              <Text style={styles.workspaceArrow}>{workspaceOpen ? "▴" : "▾"}</Text>
            </Pressable>

            {workspaceOpen ? (
              profile ? (
                <View style={styles.workspaceBody}>
                  <Text style={styles.infoLine}>
                    Name: {profile.full_name || "No name yet"}
                  </Text>
                  <Text style={styles.infoLine}>
                    Phone: {profile.phone || "No phone yet"}
                  </Text>
                  <Text style={styles.infoLine}>
                    Location: {locationLine || "No location yet"}
                  </Text>
                  <Text style={styles.infoLine}>
                    Preferred Job: {profile.preferred_job_title || "Not set yet"}
                  </Text>
                </View>
              ) : (
                <View style={styles.workspaceBody}>
                  <Text style={styles.infoLine}>No job seeker profile yet.</Text>
                  <Text style={styles.emptyText}>
                    Start with Profile to create your job seeker information.
                  </Text>
                </View>
              )
            ) : null}
          </View>

          {!!errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}

          <View style={{ height: 90 }} />
        </ScrollView>

        <View style={styles.bottomTabsWrap}>
          <BottomMiniTab
            icon="👤"
            label="Profile"
            active={activeTab === "profile"}
            onPress={() => handleTabPress("profile")}
          />
          <BottomMiniTab
            icon="📰"
            label="Feeds"
            active={activeTab === "feeds"}
            onPress={() => handleTabPress("feeds")}
          />
          <BottomMiniTab
            icon="📄"
            label="CV"
            active={activeTab === "cv"}
            onPress={() => handleTabPress("cv")}
          />
          <BottomMiniTab
            icon="🗂️"
            label="Store"
            active={activeTab === "store"}
            onPress={() => handleTabPress("store")}
          />
          <BottomMiniTab
            icon="❓"
            label="Q&A"
            active={activeTab === "qa"}
            onPress={() => handleTabPress("qa")}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 16,
  },

  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },

  heroCard: {
    backgroundColor: "rgba(230,240,255,0.72)",
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: "#c9dcff",
    marginBottom: 14,
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 14,
  },
  loaderWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  loadingText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 14,
  },

  heroStatsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  smallStat: {
    minWidth: 82,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  smallStatValue: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 2,
  },
  smallStatLabel: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },

  sectionCard: {
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  workspaceHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  workspaceArrow: {
    color: "#23408e",
    fontSize: 18,
    fontWeight: "900",
  },
  workspaceBody: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#dbe7ff",
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    flex: 1,
  },
  infoLine: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 6,
    fontWeight: "600",
  },
  emptyText: {
    color: "#64748b",
    fontSize: 13,
    lineHeight: 21,
    fontWeight: "600",
  },

  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    lineHeight: 20,
  },

  bottomTabsWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingTop: 10,
    paddingBottom: 14,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderTopWidth: 1,
    borderTopColor: "#c9dcff",
  },
  bottomMiniTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    marginHorizontal: 2,
    borderRadius: 14,
  },
  bottomMiniTabActive: {
    backgroundColor: "rgba(230,240,255,0.92)",
  },
  bottomMiniTabIcon: {
    fontSize: 16,
    marginBottom: 3,
  },
  bottomMiniTabText: {
    color: "#475569",
    fontSize: 10,
    fontWeight: "800",
  },
  bottomMiniTabTextActive: {
    color: "#23408e",
  },
});