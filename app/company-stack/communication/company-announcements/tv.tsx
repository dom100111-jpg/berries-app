import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Video, ResizeMode } from "expo-av";
import { supabase } from "../../../../src/lib/supabase";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

type ConversationMembershipRow = {
  membership_id: string;
  conversation_id: string;
  company_id: string;
  user_id: string;
  can_manage?: boolean | null;
  can_post?: boolean | null;
  is_active?: boolean | null;
  conversation_type:
    | "company_announcement"
    | "company_group"
    | "unit_group"
    | "team_group"
    | "direct_message"
    | "reporting_thread"
    | "workflow_thread";
  title?: string | null;
  description?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type TVSettingsRow = {
  id: string;
  company_id: string;
  conversation_id: string;
  is_enabled: boolean;
  loop_mode: "loop_all" | "play_once";
  play_order: "sequential" | "random";
  text_duration_seconds: number;
  image_duration_seconds: number;
  video_mode: "play_full" | "limit_time";
  video_limit_seconds: number | null;
  mute_videos: boolean;
  is_paused: boolean;
  updated_at?: string | null;
};

type PlaylistRow = {
  tv_item_id: string;
  company_id: string;
  conversation_id: string;
  message_id: string;
  is_active: boolean;
  is_deleted: boolean;
  sort_order: number;
  display_title?: string | null;
  display_body?: string | null;
  show_on_notice_board: boolean;
  duration_override_seconds?: number | null;
  play_mode_override?: "text" | "image" | "video" | null;
  tv_item_created_at?: string | null;
  tv_item_updated_at?: string | null;

  message_body?: string | null;
  message_kind?: string | null;
  sender_user_id?: string | null;
  message_created_at?: string | null;

  conversation_title?: string | null;
  conversation_description?: string | null;

  attachment_id?: string | null;
  attachment_kind?: string | null;
  file_name?: string | null;
  mime_type?: string | null;
  storage_bucket?: string | null;
  storage_path?: string | null;
  public_url?: string | null;

  is_enabled?: boolean | null;
  is_paused?: boolean | null;
  loop_mode?: "loop_all" | "play_once" | null;
  play_order?: "sequential" | "random" | null;
  text_duration_seconds?: number | null;
  image_duration_seconds?: number | null;
  video_mode?: "play_full" | "limit_time" | null;
  video_limit_seconds?: number | null;
  mute_videos?: boolean | null;
};

type UserMode = "manager" | "public";

function formatDateShort(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function inferMediaType(row: PlaylistRow): "video" | "image" | "text" {
  const kind = String(row.message_kind || row.attachment_kind || "").trim().toLowerCase();
  const mime = String(row.mime_type || "").trim().toLowerCase();

  if (row.play_mode_override === "video") return "video";
  if (row.play_mode_override === "image") return "image";
  if (row.play_mode_override === "text") return "text";

  if (kind === "video" || mime.startsWith("video/")) return "video";
  if (kind === "image" || kind === "photo" || mime.startsWith("image/")) return "image";

  return "text";
}

function parseTransitionFromBody(messageBody?: string | null) {
  if (!messageBody) return "fade";
  const match = messageBody.match(/\[TV_TRANSITION:([a-z]+)\]/i);
  return match?.[1]?.toLowerCase() || "fade";
}

function stripTags(messageBody?: string | null) {
  if (!messageBody) return "";
  return messageBody
    .replace(/\[NOTICE\]/g, "")
    .replace(/\[VOICE_ANNOUNCEMENT\]/g, "")
    .replace(/\[TV_TRANSITION:[a-z]+\]/gi, "")
    .replace(/\[TV_VOLUME:\d+\]/gi, "")
    .trim();
}

function getPublicUrl(row: PlaylistRow) {
  if (row.public_url) return row.public_url;
  if (row.storage_bucket && row.storage_path) {
    const { data } = supabase.storage.from(row.storage_bucket).getPublicUrl(row.storage_path);
    return data?.publicUrl || "";
  }
  return "";
}

function AnimatedPlaylistItem({
  item,
  tvSettings,
  onFinished,
}: {
  item: PlaylistRow;
  tvSettings: TVSettingsRow;
  onFinished: () => void;
}) {
  const anim = useRef(new Animated.Value(0)).current;

  const mediaType = inferMediaType(item);
  const transition = parseTransitionFromBody(item.message_body);
  const publicUrl = getPublicUrl(item);

  const title =
    item.display_title?.trim() ||
    item.conversation_title?.trim() ||
    "Company Announcement";

  const bodyText =
    item.display_body?.trim() ||
    stripTags(item.message_body || "") ||
    "";

  const durationSeconds =
    item.duration_override_seconds ||
    (mediaType === "image"
      ? tvSettings.image_duration_seconds
      : mediaType === "text"
      ? tvSettings.text_duration_seconds
      : null);

  const animatedStyle = useMemo(() => {
    switch (transition) {
      case "slide":
        return {
          transform: [
            {
              translateX: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [SCREEN_W, 0],
              }),
            },
          ],
        };
      case "pop":
        return {
          opacity: anim,
          transform: [
            {
              scale: anim.interpolate({
                inputRange: [0, 0.6, 1],
                outputRange: [0.3, 1.05, 1],
              }),
            },
          ],
        };
      case "spin":
        return {
          opacity: anim,
          transform: [
            {
              rotate: anim.interpolate({
                inputRange: [0, 1],
                outputRange: ["180deg", "0deg"],
              }),
            },
            {
              scale: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [0.7, 1],
              }),
            },
          ],
        };
      case "none":
        return {};
      case "fade":
      default:
        return { opacity: anim };
    }
  }, [anim, transition]);

  useEffect(() => {
    Animated.spring(anim, {
      toValue: 1,
      useNativeDriver: true,
      tension: 60,
      friction: 8,
    }).start();

    if (mediaType !== "video" && durationSeconds) {
      const timer = setTimeout(() => {
        onFinished();
      }, durationSeconds * 1000);

      return () => clearTimeout(timer);
    }
  }, []);

  return (
    <Animated.View style={[StyleSheet.absoluteFillObject, animatedStyle]}>
      {mediaType === "video" && !!publicUrl && (
        <Video
          source={{ uri: publicUrl }}
          style={StyleSheet.absoluteFillObject}
          resizeMode={ResizeMode.COVER}
          shouldPlay
          isLooping={false}
          isMuted={tvSettings.mute_videos}
          onPlaybackStatusUpdate={(status: any) => {
            if (!status?.isLoaded) return;

            if (
              tvSettings.video_mode === "limit_time" &&
              tvSettings.video_limit_seconds &&
              status.positionMillis >= tvSettings.video_limit_seconds * 1000
            ) {
              onFinished();
              return;
            }

            if (status.didJustFinish) {
              onFinished();
            }
          }}
        />
      )}

      {mediaType === "image" && !!publicUrl && (
        <Image
          source={{ uri: publicUrl }}
          style={StyleSheet.absoluteFillObject}
          resizeMode="cover"
        />
      )}

      {(mediaType === "text" || !publicUrl) && (
        <View style={styles.textSlide}>
          <View style={styles.textCard}>
            <Text style={styles.textTag}>ANNOUNCEMENT</Text>
            <Text style={styles.textTitle}>{title}</Text>
            {!!bodyText && <Text style={styles.textBody}>{bodyText}</Text>}
          </View>
        </View>
      )}

      <View style={styles.overlayBar}>
        <Text style={styles.overlayTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.overlayMeta} numberOfLines={1}>
          {item.conversation_title?.trim() || "Company Announcements"}
        </Text>
      </View>
    </Animated.View>
  );
}

export default function CompanyAnnouncementsScreen() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [mode, setMode] = useState<UserMode>("public");
  const [canManage, setCanManage] = useState(false);

  const [companyId, setCompanyId] = useState("");
  const [conversationId, setConversationId] = useState("");

  const [tvSettings, setTvSettings] = useState<TVSettingsRow | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistRow[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [playDone, setPlayDone] = useState(false);

 const loadData = useCallback(async () => {
  try {
    setLoading(true);

    const { data: authData } = await supabase.auth.getUser();
    const uid = authData.user?.id;

    // ── Step 1: Get company_id from user profile (NOT from membership)
    // Replace 'work_company_members' with your actual company membership table name
    const { data: profileRow } = await supabase
      .from("work_company_members")        // <-- your actual table
      .select("company_id, role")
      .eq("user_id", uid)
      .eq("is_active", true)
      .maybeSingle();

    if (!profileRow?.company_id) {
      setPlaylist([]);
      setLoading(false);
      return;
    }

    const resolvedCompanyId = profileRow.company_id;

    // ── Step 2: Determine manager status from role — NOT from membership view
    const managerRoles = ["admin", "ceo", "director", "manager"];
    const isManagerRole = managerRoles.includes(
      String(profileRow.role || "").toLowerCase()
    );
    setCanManage(isManagerRole);
    setMode(isManagerRole ? "manager" : "public");
    setCompanyId(resolvedCompanyId);

    // ── Step 3: Get conversation_id for the company_announcement channel
    // (only managers need this; viewers can use company_id directly)
    let resolvedConversationId = "";

    if (isManagerRole) {
      const { data: membershipRows } = await supabase
        .from("work_conversation_current_memberships")
        .select("conversation_id, company_id")
        .eq("user_id", uid)
        .eq("conversation_type", "company_announcement")
        .eq("is_active", true)
        .eq("can_manage", true)
        .limit(1)
        .maybeSingle();

      resolvedConversationId = membershipRows?.conversation_id || "";
      if (resolvedConversationId) setConversationId(resolvedConversationId);
    }

    // ── Step 4: Load TV settings — by company_id alone if no conversationId
    const settingsQuery = supabase
      .from("work_announcement_tv_settings")
      .select("*")
      .eq("company_id", resolvedCompanyId);

    if (resolvedConversationId) {
      settingsQuery.eq("conversation_id", resolvedConversationId);
    }

    const { data: settingsRow } = await settingsQuery.maybeSingle();

    const normalizedSettings: TVSettingsRow = settingsRow || {
      id: "",
      company_id: resolvedCompanyId,
      conversation_id: resolvedConversationId,
      is_enabled: true,
      loop_mode: "loop_all",
      play_order: "sequential",
      text_duration_seconds: 6,
      image_duration_seconds: 6,
      video_mode: "play_full",
      video_limit_seconds: null,
      mute_videos: false,
      is_paused: false,
    };

    setTvSettings(normalizedSettings);

    // ── Step 5: Load playlist — by company_id alone (ALL employees can read)
    const playlistQuery = supabase
      .from("work_announcement_tv_playlist")
      .select("*")
      .eq("company_id", resolvedCompanyId)
      .eq("is_deleted", false)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("message_created_at", { ascending: true });

    if (resolvedConversationId) {
      playlistQuery.eq("conversation_id", resolvedConversationId);
    }

    const { data: playlistRows, error: playlistError } = await playlistQuery;
    if (playlistError) throw playlistError;

    const rows2 = (playlistRows as PlaylistRow[]) || [];
    let ordered = rows2;
    if (normalizedSettings.play_order === "random") {
      ordered = [...rows2].sort(() => Math.random() - 0.5);
    }

    setPlaylist(ordered);
    setCurrentIndex(0);
    setPlayDone(false);
  } catch (err) {
    console.error("TV load error:", err);
    setPlaylist([]);
  } finally {
    setLoading(false);
  }
}, []);


  useEffect(() => {
    loadData();
  }, [loadData]);

  const currentItem = playlist.length > 0 && !playDone ? playlist[currentIndex] : null;

  const handleItemFinished = useCallback(() => {
    setCurrentIndex((prev) => {
      const next = prev + 1;

      if (next >= playlist.length) {
        if (tvSettings?.loop_mode === "loop_all") {
          return 0;
        } else {
          setPlayDone(true);
          return prev;
        }
      }

      return next;
    });
  }, [playlist.length, tvSettings?.loop_mode]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#3556a8" />
          <Text style={styles.loadingText}>Loading announcement screen...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const disabled = !tvSettings?.is_enabled || tvSettings?.is_paused;
  const isManager = canManage || mode === "manager";

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* TOP BAR */}
        <View style={styles.topBar}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company/me");
            }}
            style={styles.backBtn}
          >
            <Text style={styles.backText}>‹</Text>
          </Pressable>

          <View style={{ flex: 1, alignItems: "center" }}>
            <Text style={styles.topLabel}>COMMUNICATION</Text>
            <Text style={styles.title}>Announcement Screen</Text>
          </View>

          {isManager ? (
            <Pressable
              onPress={() =>
                router.push("/company-stack/communication/company-announcements/tv-create")
              }
              style={styles.plusBtn}
            >
              <Text style={styles.plusText}>＋</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => setMenuOpen((v) => !v)}
              style={styles.dotsBtn}
            >
              <Text style={styles.dots}>⋮</Text>
            </Pressable>
          )}
        </View>

        {/* DROPDOWN MENU */}
        {!isManager && menuOpen && (
          <View style={styles.dropdown}>
            {[
              { label: "Company Chat", path: "/company-stack/communication/company" },
              { label: "My Units", path: "/company-stack/communication/unit" },
              { label: "My Team", path: "/company-stack/my-team" },
              { label: "Reporting Line", path: "/company-stack/communication/reporting-home" },
              { label: "DM", path: "/company-stack/communication/dm" },
            ].map((item) => (
              <Pressable
                key={item.label}
                onPress={() => {
                  setMenuOpen(false);
                  router.push(item.path as any);
                }}
                style={styles.menuItem}
              >
                <Text style={styles.menuText}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* MAIN TV AREA */}
        <View style={styles.tvBox}>
          {disabled ? (
            <View style={styles.disabledBox}>
              <Text style={styles.disabledTitle}>Billboard Paused</Text>
              <Text style={styles.disabledSub}>
                This announcement screen is currently disabled or paused.
              </Text>
            </View>
          ) : currentItem ? (
            <AnimatedPlaylistItem
              item={currentItem}
              tvSettings={tvSettings!}
              onFinished={handleItemFinished}
            />
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No announcements yet</Text>
              <Text style={styles.emptySub}>
                Managers can upload announcements here.
              </Text>
            </View>
          )}
        </View>

        {/* NOTICE BOARD */}
        <ScrollView style={styles.noticeBoard} contentContainerStyle={{ paddingBottom: 14 }}>
          <Text style={styles.noticeHeader}>NOTICE BOARD</Text>

          {playlist.length === 0 ? (
            <Text style={styles.noticeEmpty}>No active items available.</Text>
          ) : (
            playlist
              .filter((item) => item.show_on_notice_board)
              .slice(0, 8)
              .map((item) => (
                <View key={item.tv_item_id} style={styles.noticeRow}>
                  <View style={styles.noticeDot} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.noticeText} numberOfLines={1}>
                      {item.display_title?.trim() ||
                        item.conversation_title?.trim() ||
                        item.file_name ||
                        "Announcement"}
                    </Text>
                    <Text style={styles.noticeSub} numberOfLines={1}>
                      {formatDateShort(item.message_created_at)}
                    </Text>
                  </View>
                </View>
              ))
          )}
        </ScrollView>

        {/* BOTTOM BUTTONS */}
        <View style={styles.bottomRow}>
          <Pressable
            style={styles.bottomBtn}
            onPress={() => router.push("/company-stack/communication/reporting-home")}
          >
            <View style={styles.smallIcon} />
            <Text style={styles.bottomText}>Reporting Line</Text>
          </Pressable>

          <Pressable
            style={styles.bottomBtn}
            onPress={() => router.push("/company-stack/my-team")}
          >
            <View style={styles.smallIcon} />
            <Text style={styles.bottomText}>My Team</Text>
          </Pressable>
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
    flex: 1,
    padding: 14,
  },

  loadingBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  loadingText: {
    marginTop: 12,
    color: "#64748b",
    fontWeight: "700",
  },

  topBar: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
    gap: 10,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  backText: {
    fontSize: 20,
    fontWeight: "900",
    color: "#111827",
  },
  topLabel: {
    fontSize: 10,
    fontWeight: "900",
    color: "#3556a8",
    letterSpacing: 1,
  },
  title: {
    fontWeight: "900",
    fontSize: 17,
    color: "#081534",
  },
  dotsBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  dots: {
    fontSize: 22,
    fontWeight: "900",
    color: "#081534",
  },
  plusBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#3556a8",
  },
  plusText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 20,
    lineHeight: 20,
  },

  dropdown: {
    position: "absolute",
    right: 14,
    top: 58,
    backgroundColor: "#6b4f3a",
    borderRadius: 20,
    padding: 12,
    zIndex: 20,
  },
  menuItem: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    marginBottom: 8,
  },
  menuText: {
    color: "#fff",
    fontWeight: "800",
  },

  tvBox: {
    flex: 1,
    minHeight: SCREEN_H * 0.52,
    backgroundColor: "#000",
    borderRadius: 24,
    overflow: "hidden",
    marginTop: 8,
    position: "relative",
  },
  disabledBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    backgroundColor: "#0f172a",
  },
  disabledTitle: {
    color: "#fff",
    fontSize: 22,
    fontWeight: "900",
  },
  disabledSub: {
    color: "#cbd5e1",
    marginTop: 8,
    textAlign: "center",
    lineHeight: 20,
  },

  emptyBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    backgroundColor: "#111827",
  },
  emptyTitle: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "900",
  },
  emptySub: {
    color: "#cbd5e1",
    marginTop: 8,
    textAlign: "center",
  },

  textSlide: {
    flex: 1,
    backgroundColor: "#0f172a",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  textCard: {
    width: "100%",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 22,
    padding: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  textTag: {
    color: "#93c5fd",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 10,
  },
  textTitle: {
    color: "#fff",
    fontSize: 28,
    fontWeight: "900",
    lineHeight: 34,
  },
  textBody: {
    color: "#e2e8f0",
    fontSize: 16,
    lineHeight: 24,
    marginTop: 14,
    fontWeight: "600",
  },

  overlayBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  overlayTitle: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "900",
  },
  overlayMeta: {
    color: "#cbd5e1",
    fontSize: 11,
    marginTop: 2,
    fontWeight: "700",
  },

  noticeBoard: {
    marginTop: 10,
    maxHeight: 180,
  },
  noticeHeader: {
    fontSize: 12,
    fontWeight: "900",
    color: "#3556a8",
    marginBottom: 8,
    letterSpacing: 1,
  },
  noticeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  noticeDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#3556a8",
    marginRight: 10,
  },
  noticeText: {
    fontSize: 13,
    color: "#111827",
    fontWeight: "700",
  },
  noticeSub: {
    fontSize: 10,
    color: "#64748b",
    marginTop: 2,
  },
  noticeEmpty: {
    color: "#64748b",
    fontSize: 13,
  },

  bottomRow: {
    flexDirection: "row",
    marginTop: 12,
    gap: 10,
  },
  bottomBtn: {
    flex: 1,
    backgroundColor: "#081534",
    padding: 14,
    borderRadius: 16,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
  },
  bottomText: {
    color: "#fff",
    fontWeight: "900",
  },
  smallIcon: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#fff",
    marginRight: 6,
  },
});
