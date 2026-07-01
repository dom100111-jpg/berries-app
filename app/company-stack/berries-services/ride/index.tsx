// app/company-stack/berries-services/ride/index.tsx
// BERRIES RIDE HOME
// One stable Ride home screen with internal bottom tabs.
// Tabs use setMode only. They do not router.push/replace.
// Real screens such as the silver request map and dark provider map open only from action buttons.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const BG = "#f7fbff";
const CARD = "#ffffff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#16a34a";
const RED = "#dc2626";
const DARK_TAB = "rgba(15,23,42,0.74)";

type TabKey = "home" | "request" | "history" | "profile";

type ProviderState = {
  id: string;
  user_id?: string | null;
  full_name: string | null;
  name: string | null;
  display_name: string | null;
  phone: string | null;
  service_area: string | null;
  city: string | null;
  country: string | null;
  verification_status: string | null;
  status: string | null;
  can_receive_jobs: boolean | null;
  is_available: boolean | null;
  approved_at: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
};

type ProfileState = {
  id: string;
  user_id: string | null;
  full_name: string | null;
  display_name?: string | null;
  username: string | null;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
};

type TripRow = {
  id: string;
  status: string | null;
  pickup_address: string | null;
  dropoff_address: string | null;
  fare_amount: number | null;
  created_at: string | null;
};

type FeedPostRow = {
  id: string;
  user_id: string | null;
  service_type: string | null;
  title: string | null;
  caption: string | null;
  media_url: string | null;
  media_type: string | null;
  thumbnail_url: string | null;
  likes_count: number | null;
  comments_count: number | null;
  created_at: string | null;
};

function labelName(profile: ProfileState | null, provider: ProviderState | null) {
  return (
    provider?.display_name ||
    provider?.full_name ||
    provider?.name ||
    profile?.display_name ||
    profile?.full_name ||
    profile?.username ||
    profile?.email ||
    "Berries user"
  );
}

function rawAvatar(profile: ProfileState | null, provider: ProviderState | null) {
  return (
    profile?.avatar_url ||
    profile?.profile_image_url ||
    profile?.photo_url ||
    provider?.avatar_url ||
    provider?.profile_image_url ||
    provider?.photo_url ||
    ""
  );
}

function publicAvatarUrl(value?: string | null) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (
    raw.startsWith("http://") ||
    raw.startsWith("https://") ||
    raw.startsWith("file://") ||
    raw.startsWith("data:")
  ) {
    return raw;
  }

  const cleanPath = raw.replace(/^\/+/, "").replace(/^avatars\//, "");
  const { data } = supabase.storage.from("avatars").getPublicUrl(cleanPath);
  return data?.publicUrl || "";
}

function mediaIcon(type?: string | null) {
  const lower = String(type || "").toLowerCase();
  if (lower.includes("video")) return "play-circle-outline";
  if (lower.includes("audio")) return "volume-high";
  if (lower.includes("image") || lower.includes("photo")) return "image-outline";
  return "file-document-outline";
}

function shortDate(v?: string | null) {
  if (!v) return "No date";
  try {
    return new Date(v).toLocaleDateString();
  } catch {
    return "No date";
  }
}

function Money({ value }: { value?: number | null }) {
  return <Text style={styles.money}>TWD {Number(value || 0).toLocaleString()}</Text>;
}

function SmallIcon({
  name,
  color = BLUE,
}: {
  name: keyof typeof MaterialCommunityIcons.glyphMap;
  color?: string;
}) {
  return <MaterialCommunityIcons name={name} size={18} color={color} />;
}

function BottomTabs({
  tab,
  setTab,
}: {
  tab: TabKey;
  setTab: (next: TabKey) => void;
}) {
  const tabs: Array<{
    key: TabKey;
    title: string;
    icon: keyof typeof MaterialCommunityIcons.glyphMap;
  }> = [
    { key: "home", title: "Home", icon: "home-outline" },
    { key: "request", title: "Request", icon: "map-marker-path" },
    { key: "history", title: "History", icon: "history" },
    { key: "profile", title: "Profile", icon: "account-circle-outline" },
  ];

  return (
    <View pointerEvents="box-none" style={styles.bottomWrap}>
      <View style={styles.bottomTabs}>
        {tabs.map((item) => {
          const active = tab === item.key;

          return (
            <Pressable
              key={item.key}
              style={[styles.bottomTab, active && styles.bottomTabActive]}
              onPress={() => setTab(item.key)}
            >
              <MaterialCommunityIcons
                name={item.icon}
                size={18}
                color={active ? "#ffffff" : "#dbeafe"}
              />
              <Text style={[styles.bottomLabel, active && styles.bottomLabelActive]}>
                {item.title}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function BerriesRideHome() {
  const params = useLocalSearchParams<{
    mode?: string;
    providerId?: string;
    source?: string;
    returnTo?: string;
    postId?: string;
  }>();

  const mode = String(params.mode || "");
  const requestProviderId = String(params.providerId || "");

  const [tab, setTab] = useState<TabKey>("home");
  const [refreshing, setRefreshing] = useState(false);
  const [checking, setChecking] = useState(true);
  const [userId, setUserId] = useState("");
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const [provider, setProvider] = useState<ProviderState | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [trips, setTrips] = useState<TripRow[]>([]);
  const [myPosts, setMyPosts] = useState<FeedPostRow[]>([]);
  const [postText, setPostText] = useState("");

  const isProvider = !!provider?.id;
  const currentAvatar = publicAvatarUrl(rawAvatar(profile, provider));
  const serviceTitle = isProvider ? "Ride" : "Timeline";
  const serviceSubTitle = isProvider
    ? "Your ride timeline and service tools"
    : "Your personal Berries timeline";
  const providerApproved =
    provider?.verification_status === "approved" ||
    provider?.status === "approved" ||
    provider?.can_receive_jobs === true;

  const loadData = useCallback(
    async (showRefresh = false) => {
      try {
        if (showRefresh) setRefreshing(true);
        else setChecking(true);

        const { data: authData } = await supabase.auth.getUser();
        const uid = authData.user?.id || "";
        setUserId(uid);

        if (!uid) {
          setProfile(null);
          setProvider(null);
          setIsAdmin(false);
          setTrips([]);
          setMyPosts([]);
          return;
        }

        // Request pipeline must always open customer request map.
        // This only happens when another screen intentionally enters Ride with mode=request.
        if (mode === "request") {
          router.replace({
            pathname: "/company-stack/berries-services/ride/request" as any,
            params: {
              providerId: requestProviderId,
              source: String(params.source || "ride_request"),
              returnTo: String(params.returnTo || "/company-stack/berries-services/ride"),
              postId: String(params.postId || ""),
            },
          });
          return;
        }

        const [{ data: profileData }, { data: providerData }, { data: adminData }] =
          await Promise.all([
            supabase
              .from("berries_public_profiles_view")
              .select("id,user_id,full_name,display_name,username,email,phone,avatar_url,profile_image_url,photo_url")
              .or(`user_id.eq.${uid},id.eq.${uid}`)
              .maybeSingle(),

            supabase
              .from("transport_provider_profiles")
              .select(
                "id,user_id,full_name,name,display_name,phone,service_area,city,country,verification_status,status,can_receive_jobs,is_available,approved_at,avatar_url,profile_image_url,photo_url"
              )
              .eq("user_id", uid)
              .maybeSingle(),

            supabase
              .from("transport_admins")
              .select("id,role,is_active")
              .eq("user_id", uid)
              .eq("is_active", true)
              .maybeSingle(),
          ]);

        setProfile((profileData as ProfileState) || null);
        setProvider((providerData as ProviderState) || null);
        setIsAdmin(!!adminData);

        const { data: tripData } = await supabase
          .from("berries_ride_requests")
          .select("id,status,pickup_address,dropoff_address,fare_amount,created_at")
          .or(`customer_id.eq.${uid}${providerData?.id ? `,provider_id.eq.${providerData.id}` : ""}`)
          .order("created_at", { ascending: false })
          .limit(5);

        setTrips((tripData as TripRow[]) || []);

        const { data: postData } = await supabase
          .from("berries_service_feed_posts")
          .select("id,user_id,service_type,title,caption,media_url,media_type,thumbnail_url,likes_count,comments_count,created_at")
          .eq("user_id", uid)
          .order("created_at", { ascending: false })
          .limit(20);

        setMyPosts((postData as FeedPostRow[]) || []);
      } finally {
        setChecking(false);
        setRefreshing(false);
      }
    },
    [mode, params.postId, params.returnTo, params.source, requestProviderId]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const statusText = useMemo(() => {
    if (!isProvider) return "Customer account";
    if (providerApproved) return "Approved provider";
    return "Provider pending";
  }, [isProvider, providerApproved]);

  const openRequestMap = () => {
    router.push("/company-stack/berries-services/ride/request" as any);
  };

  const openProviderMap = () => {
    if (!isProvider) {
      router.push("/company-stack/berries-services/ride/provider/register" as any);
      return;
    }

    router.push("/company-stack/berries-services/ride/provider/dashboard" as any);
  };

  const openProviderRegister = () => {
    router.push("/company-stack/berries-services/ride/provider/register" as any);
  };

  const openAdmin = () => {
    router.push("/company-stack/berries-services/ride/admin" as any);
  };

  const submitPost = async () => {
    // The public feed/post backend can be connected later.
    // For now keep this screen stable and do not navigate/load.
    setPostText("");
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.top}>
        <Pressable
          style={styles.backBtn}
          onPress={() => router.replace("/company-stack/berries-services" as any)}
        >
          <MaterialCommunityIcons name="chevron-left" size={22} color={TEXT} />
        </Pressable>

        <View style={styles.topText}>
          <Text style={styles.title}>{serviceTitle}</Text>
          <Text style={styles.sub}>{serviceSubTitle}</Text>
        </View>

        <Pressable style={styles.badge} onPress={() => loadData(true)}>
          {refreshing ? (
            <ActivityIndicator size="small" color={BLUE} />
          ) : (
            <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
          )}
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} />
        }
      >
        {checking ? (
          <View style={styles.inlineLoading}>
            <ActivityIndicator color={BLUE} />
            <Text style={styles.inlineLoadingText}>Checking your ride account...</Text>
          </View>
        ) : null}

        {tab === "home" ? (
          <View>
            <View style={styles.heroCard}>
              <View style={styles.heroIcon}>
                <MaterialCommunityIcons name="car-connected" size={22} color="#ffffff" />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.heroTitle}>{isProvider ? "Berries Ride" : "Timeline"}</Text>
                <Text style={styles.heroText}>
                  {isProvider
                    ? "This is your Ride home. Share ride updates, open request tools, and manage your service without duplicated buttons."
                    : "This is your personal timeline. Your public posts stay here without mixing with other people's posts."}
                </Text>
              </View>
            </View>

            <View style={styles.profileStrip}>
              <View style={styles.avatar}>
                {currentAvatar ? (
                  <Image source={{ uri: currentAvatar }} style={styles.avatarImage} />
                ) : (
                  <MaterialCommunityIcons name="account" size={24} color="#ffffff" />
                )}
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>
                  {labelName(profile, provider)}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {statusText}
                  {provider?.service_area ? ` • ${provider.service_area}` : ""}
                </Text>
              </View>

              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: isProvider ? "#dcfce7" : "#eff6ff" },
                ]}
              >
                <Text style={[styles.statusText, { color: isProvider ? GREEN : BLUE }]}>
                  {isProvider ? "Provider" : "Timeline"}
                </Text>
              </View>
            </View>

            <View style={styles.postCard}>
              <View style={styles.cardHeader}>
                <SmallIcon name="timeline-text-outline" />
                <Text style={styles.cardTitle}>My Timeline</Text>
              </View>

              <Text style={styles.helpText}>
                These are your own public posts. They appear here as your timeline record.
              </Text>

              <Pressable
                style={styles.primaryFullBtn}
                onPress={() => router.push("/company-stack/berries-services/create-post" as any)}
              >
                <MaterialCommunityIcons name="plus" size={17} color="#ffffff" />
                <Text style={styles.primaryText}>Create Post</Text>
              </Pressable>

              {myPosts.length ? (
                <View style={styles.timelineList}>
                  {myPosts.map((post) => {
                    const preview = post.thumbnail_url || post.media_url || "";
                    return (
                      <View key={post.id} style={styles.timelinePost}>
                        <View style={styles.timelineMedia}>
                          {preview && String(post.media_type || "").toLowerCase().includes("image") ? (
                            <Image source={{ uri: preview }} style={styles.timelineImage} />
                          ) : (
                            <View style={styles.timelinePlaceholder}>
                              <MaterialCommunityIcons name={mediaIcon(post.media_type) as any} size={22} color={BLUE} />
                            </View>
                          )}
                        </View>

                        <View style={{ flex: 1 }}>
                          <Text style={styles.timelineTitle} numberOfLines={1}>
                            {post.title || "Post"}
                          </Text>
                          <Text style={styles.timelineText} numberOfLines={2}>
                            {post.caption || cleanServiceName(post.service_type || "public post")}
                          </Text>
                          <Text style={styles.timelineMeta}>
                            {shortDate(post.created_at)} • {Number(post.likes_count || 0)} likes • {Number(post.comments_count || 0)} comments
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View style={styles.emptyBox}>
                  <MaterialCommunityIcons name="image-outline" size={26} color={MUTED} />
                  <Text style={styles.emptyTitle}>No posts yet</Text>
                  <Text style={styles.emptyText}>Create a post and it will appear here.</Text>
                </View>
              )}
            </View>

            <View style={styles.infoSection}>
              <View style={styles.infoIcon}>
                <MaterialCommunityIcons name="information-outline" size={18} color={BLUE} />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>{isProvider ? "Ride Service" : "Timeline"}</Text>
                <Text style={styles.infoText}>
                  {isProvider
                    ? "Customer requests happen on the silver map. Driver work happens on the dark map. This home stays stable while tabs change the content."
                    : "Register as a provider if you want to post under a specific service. Normal posts stay on your timeline."}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {tab === "request" ? (
          <View>
            <View style={styles.pageCard}>
              <View style={styles.cardHeader}>
                <SmallIcon name="map-marker-path" />
                <Text style={styles.cardTitle}>Request Ride</Text>
              </View>

              <Text style={styles.helpText}>
                Open the silver customer map to book a ride. This is for customers and providers
                who came to request.
              </Text>

              <Pressable style={styles.bigBlueBtn} onPress={openRequestMap}>
                <MaterialCommunityIcons name="car-clock" size={18} color="#ffffff" />
                <Text style={styles.bigBlueText}>Open Request Map</Text>
              </Pressable>
            </View>

            <View style={styles.pageCard}>
              <View style={styles.cardHeader}>
                <SmallIcon name="view-dashboard-outline" />
                <Text style={styles.cardTitle}>Provider Dashboard</Text>
              </View>

              <Text style={styles.helpText}>
                Open the dark driver map only when you want to provide ride service.
              </Text>

              <Pressable style={styles.bigDarkBtn} onPress={openProviderMap}>
                <MaterialCommunityIcons name="steering" size={18} color="#ffffff" />
                <Text style={styles.bigBlueText}>
                  {isProvider ? "Open Driver Map" : "Register as Driver"}
                </Text>
              </Pressable>
            </View>

            {isAdmin ? (
              <Pressable style={styles.adminBtn} onPress={openAdmin}>
                <MaterialCommunityIcons name="shield-account-outline" size={18} color="#ffffff" />
                <Text style={styles.bigBlueText}>Open Ride Admin</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {tab === "history" ? (
          <View>
            <View style={styles.pageCard}>
              <View style={styles.cardHeader}>
                <SmallIcon name="history" />
                <Text style={styles.cardTitle}>Recent Trips</Text>
              </View>

              {trips.length ? (
                trips.map((trip) => (
                  <View key={trip.id} style={styles.tripRow}>
                    <View style={styles.tripIcon}>
                      <MaterialCommunityIcons name="car" size={16} color={BLUE} />
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.tripTitle} numberOfLines={1}>
                        {trip.pickup_address || "Pickup"} → {trip.dropoff_address || "Drop-off"}
                      </Text>
                      <Text style={styles.tripSub}>
                        {trip.status || "trip"} • {shortDate(trip.created_at)}
                      </Text>
                    </View>

                    <Money value={trip.fare_amount} />
                  </View>
                ))
              ) : (
                <View style={styles.emptyBox}>
                  <MaterialCommunityIcons name="map-marker-off-outline" size={28} color={MUTED} />
                  <Text style={styles.emptyTitle}>No trips yet</Text>
                  <Text style={styles.emptyText}>Your ride history will show here.</Text>
                </View>
              )}
            </View>
          </View>
        ) : null}

        {tab === "profile" ? (
          <View>
            <View style={styles.profileCard}>
              <View style={styles.bigAvatar}>
                {currentAvatar ? (
                  <Image source={{ uri: currentAvatar }} style={styles.bigAvatarImage} />
                ) : (
                  <MaterialCommunityIcons name="account" size={32} color="#ffffff" />
                )}
              </View>

              <Text style={styles.profileName}>{labelName(profile, provider)}</Text>
              <Text style={styles.profileEmail}>{profile?.email || "No email saved"}</Text>

              <View style={styles.statusPillLarge}>
                <MaterialCommunityIcons
                  name={isProvider ? "briefcase-check-outline" : "account-outline"}
                  size={15}
                  color={isProvider ? GREEN : BLUE}
                />
                <Text style={[styles.statusText, { color: isProvider ? GREEN : BLUE }]}>
                  {statusText}
                </Text>
              </View>
            </View>

            <View style={styles.pageCard}>
              <View style={styles.cardHeader}>
                <SmallIcon name="account-details-outline" />
                <Text style={styles.cardTitle}>Account Details</Text>
              </View>

              <InfoLine label="Name" value={labelName(profile, provider)} icon="account-outline" />
              <InfoLine label="Phone" value={provider?.phone || profile?.phone || "Not saved"} icon="phone-outline" />
              <InfoLine label="Service Area" value={isProvider ? provider?.service_area || "Not saved" : "Timeline only"} icon="map-marker-outline" />
              <InfoLine label="Approved" value={provider?.approved_at ? shortDate(provider.approved_at) : "Not approved"} icon="shield-check-outline" />
            </View>

            {!isProvider ? (
              <View style={styles.pageCard}>
                <Text style={styles.cardTitle}>Provider Tools</Text>
                <Text style={styles.helpText}>
                  Register as a ride provider to receive jobs and build ratings.
                </Text>

                <Pressable style={styles.bigBlueBtn} onPress={openProviderRegister}>
                  <MaterialCommunityIcons name="account-plus-outline" size={18} color="#ffffff" />
                  <Text style={styles.bigBlueText}>Register as Driver</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <BottomTabs tab={tab} setTab={setTab} />
    </SafeAreaView>
  );
}

function cleanServiceName(value?: string | null) {
  return String(value || "post")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function InfoLine({
  icon,
  label,
  value,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.infoLine}>
      <MaterialCommunityIcons name={icon} size={16} color={BLUE} />
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: BG,
  },
  top: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5efff",
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  topText: {
    flex: 1,
    marginLeft: 9,
  },
  title: {
    fontSize: 17,
    fontWeight: "900",
    color: TEXT,
  },
  sub: {
    marginTop: 1,
    fontSize: 10,
    color: MUTED,
    fontWeight: "700",
  },
  badge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    padding: 10,
    paddingBottom: 106,
  },
  inlineLoading: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 10,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  inlineLoadingText: {
    color: MUTED,
    fontSize: 10,
    fontWeight: "800",
  },
  heroCard: {
    backgroundColor: BLUE,
    borderRadius: 18,
    padding: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    marginBottom: 10,
  },
  heroIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
  heroText: {
    marginTop: 3,
    color: "#dbeafe",
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "700",
  },
  profileStrip: {
    backgroundColor: CARD,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    color: TEXT,
    fontSize: 13,
    fontWeight: "900",
  },
  meta: {
    color: MUTED,
    fontSize: 9.5,
    fontWeight: "700",
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 9,
    fontWeight: "900",
  },
  postCard: {
    backgroundColor: CARD,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginBottom: 10,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 7,
  },
  cardTitle: {
    color: TEXT,
    fontSize: 13,
    fontWeight: "900",
  },
  helpText: {
    color: MUTED,
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "700",
    marginBottom: 10,
  },
  postInput: {
    minHeight: 86,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
    color: TEXT,
    fontSize: 11,
    fontWeight: "700",
    textAlignVertical: "top",
  },
  postActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  secondaryBtn: {
    flex: 1,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  secondaryText: {
    color: BLUE,
    fontSize: 11,
    fontWeight: "900",
  },
  primaryBtn: {
    flex: 1,
    height: 42,
    borderRadius: 14,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  primaryText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },
  infoSection: {
    backgroundColor: CARD,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: "row",
    gap: 10,
  },
  infoIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
  },
  infoText: {
    marginTop: 4,
    fontSize: 10,
    lineHeight: 15,
    color: MUTED,
    fontWeight: "700",
  },
  pageCard: {
    backgroundColor: CARD,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginBottom: 10,
  },
  bigBlueBtn: {
    height: 46,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  bigDarkBtn: {
    height: 46,
    borderRadius: 16,
    backgroundColor: "#0f172a",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  bigBlueText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },
  adminBtn: {
    height: 46,
    borderRadius: 16,
    backgroundColor: "#7c3aed",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  tripRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#eef4ff",
  },
  tripIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  tripTitle: {
    color: TEXT,
    fontSize: 10.5,
    fontWeight: "900",
  },
  tripSub: {
    color: MUTED,
    fontSize: 9,
    fontWeight: "700",
    marginTop: 2,
  },
  money: {
    color: TEXT,
    fontSize: 10,
    fontWeight: "900",
  },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 26,
  },
  emptyTitle: {
    color: TEXT,
    fontSize: 13,
    fontWeight: "900",
    marginTop: 8,
  },
  emptyText: {
    color: MUTED,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 2,
  },
  profileCard: {
    backgroundColor: CARD,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
    marginBottom: 10,
    alignItems: "center",
  },
  bigAvatar: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 9,
  },
  profileName: {
    fontSize: 15,
    fontWeight: "900",
    color: TEXT,
  },
  profileEmail: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: "700",
    color: MUTED,
  },
  statusPillLarge: {
    marginTop: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#f0fdf4",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  infoLine: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 38,
    borderTopWidth: 1,
    borderTopColor: "#eef4ff",
    gap: 8,
  },
  infoLabel: {
    width: 82,
    fontSize: 10,
    color: MUTED,
    fontWeight: "800",
  },
  infoValue: {
    flex: 1,
    fontSize: 10,
    color: TEXT,
    fontWeight: "900",
    textAlign: "right",
  },
  bottomWrap: {
    position: "absolute",
    left: 18,
    right: 18,
    bottom: 10,
    alignItems: "center",
  },
  bottomTabs: {
    width: "100%",
    minHeight: 62,
    borderRadius: 24,
    backgroundColor: DARK_TAB,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  bottomTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    borderRadius: 18,
  },
  bottomTabActive: {
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  bottomLabel: {
    marginTop: 3,
    fontSize: 9,
    color: "#dbeafe",
    fontWeight: "900",
  },
  bottomLabelActive: {
    color: "#ffffff",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 22,
  },
  bigAvatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 38,
  },
  primaryFullBtn: {
    backgroundColor: BLUE,
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
    marginTop: 10,
  },
  timelineList: {
    marginTop: 12,
    gap: 9,
  },
  timelinePost: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e5efff",
    borderRadius: 16,
    padding: 9,
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
  },
  timelineMedia: {
    width: 58,
    height: 58,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#eff6ff",
  },
  timelineImage: {
    width: "100%",
    height: "100%",
  },
  timelinePlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  timelineTitle: {
    color: TEXT,
    fontSize: 12,
    fontWeight: "800",
  },
  timelineText: {
    color: MUTED,
    fontSize: 10,
    fontWeight: "600",
    lineHeight: 14,
    marginTop: 2,
  },
  timelineMeta: {
    color: "#94a3b8",
    fontSize: 9,
    fontWeight: "700",
    marginTop: 4,
  },
});
