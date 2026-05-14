import { supabase } from "../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const PHOTO_BUCKET = "job-profile-photos";
const CV_BUCKET = "job-cvs";

type JobProfileRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  profile_photo_path?: string | null;
  gender?: string | null;
  age?: number | null;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  region?: string | null;
  city?: string | null;
  address?: string | null;
  preferred_job_title?: string | null;
  preferred_job_type?: string | null;
  preferred_work_style?: string | null;
  qualifications?: string | null;
  skills?: string | null;
  experience_summary?: string | null;
  highest_education?: string | null;
  school_name?: string | null;
  major?: string | null;
  years_of_experience?: number | null;
  cv_generated?: boolean | null;
  cv_file_path?: string | null;
  profile_completed?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProfileTab =
  | "basic"
  | "location"
  | "preference"
  | "education"
  | "experience";

type BottomTab = "profile" | "feeds" | "cv" | "store" | "qa";

function getPublicFileUrl(
  bucket: string,
  path?: string | null,
  updatedAt?: string | null
) {
  if (!path) return "";

  const clean = String(path).trim();
  if (!clean) return "";

  if (clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean;
  }

  const normalized = clean.replace(/^\/+/, "");
  const { data } = supabase.storage.from(bucket).getPublicUrl(normalized);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(normalized);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function splitLines(value?: string | null) {
  if (!value) return [];
  return String(value)
    .split(/[\n,•]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function InfoItem({
  label,
  value,
}: {
  label: string;
  value?: string | number | null;
}) {
  if (value === null || value === undefined || String(value).trim() === "") return null;

  return (
    <View style={styles.infoItem}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{String(value)}</Text>
    </View>
  );
}

function TabChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.tabChip, active && styles.tabChipActive]}
    >
      <Text style={[styles.tabChipText, active && styles.tabChipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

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
      <Text style={[styles.bottomMiniTabIcon, active && styles.bottomMiniTabIconActive]}>
        {icon}
      </Text>
      <Text style={[styles.bottomMiniTabText, active && styles.bottomMiniTabTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function JobSeekerProfileViewScreen() {
  const params = useLocalSearchParams<{
    userId?: string | string[];
    profileId?: string | string[];
  }>();

  const userId = Array.isArray(params.userId) ? params.userId[0] : params.userId;
  const profileId = Array.isArray(params.profileId) ? params.profileId[0] : params.profileId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [openingCv, setOpeningCv] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [activeTab, setActiveTab] = useState<ProfileTab>("basic");
  const [activeBottomTab, setActiveBottomTab] = useState<BottomTab>("profile");
  const [profile, setProfile] = useState<JobProfileRow | null>(null);

  const loadProfile = useCallback(async () => {
    if (!userId && !profileId) {
      setErrorText("Missing user id or profile id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      let query = supabase.from("job_profiles").select("*").limit(1);

      if (profileId) {
        query = query.eq("id", profileId);
      } else if (userId) {
        query = query.eq("user_id", userId);
      }

      const { data, error } = await query.maybeSingle();

      if (error) throw error;

      const safeProfile = (data as JobProfileRow | null) || null;

      if (!safeProfile) {
        setProfile(null);
        setErrorText("Job seeker profile not found.");
      } else {
        setProfile(safeProfile);
      }
    } catch (error: any) {
      console.error("job seeker profile load error:", error);
      setProfile(null);
      setErrorText(error?.message || "Failed to load job seeker profile.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId, profileId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadProfile();
  }, [loadProfile]);

  const photoUrl = useMemo(() => {
    return getPublicFileUrl(
      PHOTO_BUCKET,
      profile?.profile_photo_path,
      profile?.updated_at || profile?.created_at || null
    );
  }, [profile?.profile_photo_path, profile?.updated_at, profile?.created_at]);

  const locationLine = useMemo(() => {
    return [profile?.city, profile?.region, profile?.country]
      .filter(Boolean)
      .join(", ");
  }, [profile?.city, profile?.region, profile?.country]);

  const readiness = useMemo(() => {
    if (!profile) return 0;

    const checks = [
      profile.full_name,
      profile.profile_photo_path,
      profile.gender,
      profile.age,
      profile.phone,
      profile.email,
      profile.country,
      profile.city,
      profile.preferred_job_title,
      profile.qualifications,
      profile.skills,
      profile.highest_education,
      profile.major,
    ];

    const filled = checks.filter(
      (item) => item !== null && item !== undefined && String(item).trim() !== ""
    ).length;

    return Math.round((filled / checks.length) * 100);
  }, [profile]);

  const openCvFile = useCallback(async () => {
    try {
      if (!profile?.cv_file_path) {
        Alert.alert("No CV yet", "This profile does not have a generated CV file yet.");
        return;
      }

      setOpeningCv(true);

      router.push({
        pathname: "/company-stack/jobs/cv-viewer",
        params: { userId: profile.user_id, profileId: profile.id },
      });
    } catch (error: any) {
      Alert.alert("Open CV failed", error?.message || "Could not open CV.");
    } finally {
      setOpeningCv(false);
    }
  }, [profile?.cv_file_path, profile?.user_id, profile?.id]);

  const qualificationItems = useMemo(
    () => splitLines(profile?.qualifications),
    [profile?.qualifications]
  );

  const skillItems = useMemo(() => splitLines(profile?.skills), [profile?.skills]);

  const handleBottomTabPress = useCallback(
    (tab: BottomTab) => {
      setActiveBottomTab(tab);

      if (!profile?.user_id && tab === "profile") return;

      if (tab === "profile") {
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
        Alert.alert("Store", "Store screen is next. We need to build that file.");
        return;
      }

      router.push("/job-seeker/qa");
    },
    [profile?.user_id]
  );

  const renderTabContent = () => {
    if (!profile) return null;

    if (activeTab === "basic") {
      return (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Basic Information</Text>
          <InfoItem label="Full name" value={profile.full_name} />
          <InfoItem label="Gender" value={profile.gender} />
          <InfoItem label="Age" value={profile.age} />
          <InfoItem label="Phone" value={profile.phone} />
          <InfoItem label="Email" value={profile.email} />
        </View>
      );
    }

    if (activeTab === "location") {
      return (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Location</Text>
          <InfoItem label="Country" value={profile.country} />
          <InfoItem label="Region" value={profile.region} />
          <InfoItem label="City" value={profile.city} />
          <InfoItem label="Address" value={profile.address} />
        </View>
      );
    }

    if (activeTab === "preference") {
      return (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Preferences</Text>
          <InfoItem label="Preferred job title" value={profile.preferred_job_title} />
          <InfoItem label="Preferred job type" value={profile.preferred_job_type} />
          <InfoItem label="Preferred work style" value={profile.preferred_work_style} />
        </View>
      );
    }

    if (activeTab === "education") {
      return (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Education</Text>
          <InfoItem label="Highest education" value={profile.highest_education} />
          <InfoItem label="School name" value={profile.school_name} />
          <InfoItem label="Major" value={profile.major} />
        </View>
      );
    }

    return (
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Experience</Text>
        <InfoItem
          label="Years of experience"
          value={profile.years_of_experience}
        />

        <Text style={styles.blockTitle}>Qualifications</Text>
        {qualificationItems.length ? (
          qualificationItems.map((item, index) => (
            <View key={`${item}-${index}`} style={styles.bulletRow}>
              <View style={styles.bulletDot} />
              <Text style={styles.bulletText}>{item}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.emptyText}>No qualifications added yet.</Text>
        )}

        <Text style={[styles.blockTitle, { marginTop: 14 }]}>Skills</Text>
        {skillItems.length ? (
          skillItems.map((item, index) => (
            <View key={`${item}-${index}`} style={styles.bulletRow}>
              <View style={styles.bulletDot} />
              <Text style={styles.bulletText}>{item}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.emptyText}>No skills added yet.</Text>
        )}

        <Text style={[styles.blockTitle, { marginTop: 14 }]}>Experience summary</Text>
        <Text style={styles.summaryText}>
          {profile.experience_summary || "No experience summary added yet."}
        </Text>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading profile...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/job-seeker/feed");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Profile not found</Text>
            <Text style={styles.errorText}>
              {errorText || "This job seeker profile could not be found."}
            </Text>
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
              else router.replace("/job-seeker/feed");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.profileTopCard}>
            <View style={styles.profileTopRow}>
              {photoUrl ? (
                <Image
                  source={{ uri: photoUrl }}
                  style={styles.avatar}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarFallbackText}>
                    {String(profile.full_name || "J").trim().charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}

              <View style={styles.profileIdentity}>
                <Text numberOfLines={1} style={styles.profileName}>
                  {profile.full_name || "Job Seeker"}
                </Text>
                <Text numberOfLines={1} style={styles.profileMeta}>
                  {profile.phone || "No phone"}
                </Text>
                <Text numberOfLines={1} style={styles.profileMeta}>
                  {locationLine || "No location"}
                </Text>
                {!!profile.preferred_job_title ? (
                  <Text numberOfLines={1} style={styles.profileMeta}>
                    {profile.preferred_job_title}
                  </Text>
                ) : null}
              </View>

              <View style={styles.readyBadge}>
                <Text style={styles.readyBadgeValue}>{readiness}%</Text>
                <Text style={styles.readyBadgeLabel}>Ready</Text>
              </View>
            </View>

            <View style={styles.profileActionsRow}>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/job-seeker/profile-create",
                  })
                }
                style={styles.ghostButton}
              >
                <Text style={styles.ghostButtonText}>Edit Profile</Text>
              </Pressable>

              <Pressable
                onPress={openCvFile}
                disabled={openingCv}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>
                  {openingCv ? "Opening..." : "Open CV"}
                </Text>
              </Pressable>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsRow}
          >
            <TabChip
              label="basic info"
              active={activeTab === "basic"}
              onPress={() => setActiveTab("basic")}
            />
            <View style={styles.separator} />
            <TabChip
              label="location"
              active={activeTab === "location"}
              onPress={() => setActiveTab("location")}
            />
            <View style={styles.separator} />
            <TabChip
              label="preference"
              active={activeTab === "preference"}
              onPress={() => setActiveTab("preference")}
            />
            <View style={styles.separator} />
            <TabChip
              label="education"
              active={activeTab === "education"}
              onPress={() => setActiveTab("education")}
            />
            <View style={styles.separator} />
            <TabChip
              label="experience"
              active={activeTab === "experience"}
              onPress={() => setActiveTab("experience")}
            />
          </ScrollView>

          {renderTabContent()}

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
            active={activeBottomTab === "profile"}
            onPress={() => handleBottomTabPress("profile")}
          />
          <BottomMiniTab
            icon="📰"
            label="Feeds"
            active={activeBottomTab === "feeds"}
            onPress={() => handleBottomTabPress("feeds")}
          />
          <BottomMiniTab
            icon="📄"
            label="CV"
            active={activeBottomTab === "cv"}
            onPress={() => handleBottomTabPress("cv")}
          />
          <BottomMiniTab
            icon="🗂️"
            label="Store"
            active={activeBottomTab === "store"}
            onPress={() => handleBottomTabPress("store")}
          />
          <BottomMiniTab
            icon="❓"
            label="Q&A"
            active={activeBottomTab === "qa"}
            onPress={() => handleBottomTabPress("qa")}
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
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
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

  profileTopCard: {
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 14,
    marginBottom: 14,
  },
  profileTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
  },
  avatarFallback: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: "#23408e",
    fontSize: 26,
    fontWeight: "900",
  },
  profileIdentity: {
    flex: 1,
  },
  profileName: {
    color: "#111827",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 4,
  },
  profileMeta: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 2,
  },
  readyBadge: {
    minWidth: 72,
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  readyBadgeValue: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 20,
    lineHeight: 22,
  },
  readyBadgeLabel: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 11,
    marginTop: 2,
  },
  profileActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 14,
  },
  ghostButton: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  ghostButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
  },

  tabsRow: {
    alignItems: "center",
    paddingVertical: 4,
    marginBottom: 14,
  },
  separator: {
    width: 2,
    height: 16,
    borderRadius: 999,
    backgroundColor: "#f0a15d",
    marginHorizontal: 4,
  },
  tabChip: {
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 10,
  },
  tabChipActive: {
    backgroundColor: "rgba(230,240,255,0.9)",
  },
  tabChipText: {
    color: "#1f2937",
    fontSize: 13,
    fontWeight: "800",
    textTransform: "lowercase",
  },
  tabChipTextActive: {
    color: "#23408e",
  },

  sectionCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 12,
  },
  infoItem: {
    marginBottom: 12,
  },
  infoLabel: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 6,
  },
  infoValue: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "600",
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },

  blockTitle: {
    color: "#334155",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 8,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 8,
  },
  bulletDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#3556a8",
    marginTop: 7,
  },
  bulletText: {
    flex: 1,
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 21,
  },
  summaryText: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 22,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  emptyText: {
    color: "#64748b",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 21,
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
  bottomMiniTabIconActive: {
    transform: [{ scale: 1.02 }],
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