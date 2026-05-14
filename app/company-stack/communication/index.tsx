import AsyncStorage from "@react-native-async-storage/async-storage";
import { useIsFocused } from "@react-navigation/native";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { VideoView, useVideoPlayer } from "expo-video";
import { Audio } from "expo-av";
import { WebView } from "react-native-webview";
import { supabase } from "../../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const { width: SCREEN_WIDTH } = Dimensions.get("window");

type ProfileRow = {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
};

type ConversationType =
  | "company_announcement"
  | "company_group"
  | "unit_group"
  | "team_group"
  | "direct_message"
  | "reporting_thread"
  | "workflow_thread";

type ConversationMembershipRow = {
  membership_id: string;
  conversation_id: string;
  company_id: string;
  user_id: string;
  company_member_id?: string | null;
  unit_member_id?: string | null;
  member_role?: string | null;
  can_post?: boolean | null;
  can_manage?: boolean | null;
  is_muted?: boolean | null;
  is_active?: boolean | null;
  conversation_type: ConversationType;
  title?: string | null;
  description?: string | null;
  unit_id?: string | null;
  reporting_line_id?: string | null;
  manager_user_id?: string | null;
  employee_user_id?: string | null;
  related_task_id?: string | null;
  related_request_id?: string | null;
  related_order_id?: string | null;
  is_locked?: boolean | null;
  is_archived?: boolean | null;
  allow_member_post?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ConversationInfoRow = {
  id: string;
  company_id: string;
  conversation_type: ConversationType;
  title?: string | null;
  description?: string | null;
  manager_user_id?: string | null;
  employee_user_id?: string | null;
  unit_id?: string | null;
  reporting_line_id?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type UnitRow = {
  id: string;
  unit_name?: string | null;
  unit_code?: string | null;
  unit_type?: string | null;
  structure_type?: string | null;
};

type ReportingRow = {
  id: string;
  employee_user_id: string;
  manager_user_id: string;
  relationship_type?: "direct" | "dotted" | "project" | "acting" | "escalation" | null;
};

type LastMessageRow = {
  conversation_id: string;
  body?: string | null;
  created_at?: string | null;
  sender_user_id?: string | null;
  message_kind?: string | null;
};

type ConversationMemberRow = {
  conversation_id: string;
  user_id: string;
};

type AttachmentRow = {
  id: string;
  message_id: string;
  conversation_id: string;
  company_id: string;
  attachment_kind?: string | null;
  file_name?: string | null;
  mime_type?: string | null;
  storage_bucket?: string | null;
  storage_path?: string | null;
  public_url?: string | null;
  created_at?: string | null;
};

type AnnouncementSlide = {
  id: string;
  conversationId: string;
  messageId: string;
  title: string;
  subtitle: string;
  date: string;
  mediaUrl?: string;
  mediaKind: "video" | "image" | "audio" | "document" | "text";
  durationSeconds?: number | null;
};

type TVSettingsRow = {
  id: string;
  company_id: string;
  conversation_id: string;
  is_enabled?: boolean | null;
  loop_mode?: "loop_all" | "play_once" | null;
  play_order?: "sequential" | "random" | null;
  text_duration_seconds?: number | null;
  image_duration_seconds?: number | null;
  document_duration_seconds?: number | null;
  video_mode?: "play_full" | "limit_time" | null;
  video_limit_seconds?: number | null;
  audio_mode?: "play_full" | "limit_time" | null;
  audio_limit_seconds?: number | null;
  mute_videos?: boolean | null;
  is_paused?: boolean | null;
};

type TVPlaylistRow = {
  tv_item_id: string;
  company_id: string;
  conversation_id: string;
  message_id: string;
  is_active?: boolean | null;
  is_deleted?: boolean | null;
  sort_order?: number | null;
  display_title?: string | null;
  display_body?: string | null;
  show_on_notice_board?: boolean | null;
  duration_override_seconds?: number | null;
  play_mode_override?: "text" | "image" | "video" | "audio" | "document" | null;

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
  document_duration_seconds?: number | null;
  video_mode?: "play_full" | "limit_time" | null;
  video_limit_seconds?: number | null;
  audio_mode?: "play_full" | "limit_time" | null;
  audio_limit_seconds?: number | null;
  mute_videos?: boolean | null;
};

type MenuListType = "units" | "teams" | "chats" | null;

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

function groupSortValue(type: ConversationType) {
  if (type === "company_announcement") return 1;
  if (type === "company_group") return 2;
  if (type === "unit_group") return 3;
  if (type === "team_group") return 4;
  if (type === "direct_message") return 5;
  if (type === "reporting_thread") return 6;
  return 7;
}

function getInitials(name?: string | null) {
  const safe = String(name || "").trim();
  if (!safe) return "U";
  const parts = safe.split(" ").filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

function getMessagePreview(row?: LastMessageRow | null, currentUserId?: string) {
  if (!row) return "No messages yet.";

  const body = String(row.body || "").trim();
  const prefix =
    row.sender_user_id && currentUserId && row.sender_user_id === currentUserId
      ? "You: "
      : "";

  if (body) return `${prefix}${body}`;

  const kind = String(row.message_kind || "").trim().toLowerCase();
  if (kind === "photo" || kind === "image") return `${prefix}Image`;
  if (kind === "video") return `${prefix}Video`;
  if (kind === "document" || kind === "file") return `${prefix}Document`;
  if (kind === "audio") return `${prefix}Audio`;

  return "New message";
}

function normalizeAvatarUrl(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return null;

  if (safe.startsWith("http://") || safe.startsWith("https://")) {
    return safe;
  }

  const cleanPath = safe.replace(/^\/+/, "");
  const { data } = supabase.storage.from("avatars").getPublicUrl(cleanPath);
  return data?.publicUrl || null;
}

function resolveStorageUrl(attachment?: AttachmentRow | null) {
  if (!attachment) return "";

  const direct = String(attachment.public_url || "").trim();
  if (direct) return direct;

  const bucket = String(attachment.storage_bucket || "").trim();
  const path = String(attachment.storage_path || "").trim();
  if (!bucket || !path) return "";

  try {
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return data?.publicUrl || "";
  } catch {
    return "";
  }
}

function shuffleSlides<T>(items: T[]) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function cleanTvText(value?: string | null) {
  return String(value || "")
    .replace(/\[NOTICE\]/gi, "")
    .replace(/\[VOICE_ANNOUNCEMENT\]/gi, "")
    .trim();
}
function Avatar({
  name,
  avatarUrl,
  size = 44,
}: {
  name?: string;
  avatarUrl?: string | null;
  size?: number;
}) {
  const normalizedAvatar = normalizeAvatarUrl(avatarUrl);

  if (normalizedAvatar) {
    return (
      <Image
        source={{ uri: normalizedAvatar }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: "#e5e7eb",
        }}
      />
    );
  }

  return (
    <View
      style={[
        styles.avatarFallback,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
      ]}
    >
      <Text style={[styles.avatarFallbackText, { fontSize: size >= 40 ? 12 : 10 }]}>
        {getInitials(name)}
      </Text>
    </View>
  );
}

function Divider() {
  return <View style={styles.divider} />;
}

function BackLineIcon() {
  return <Text style={styles.iconLineText}>‹</Text>;
}

function ReportingLineIcon() {
  return (
    <View style={styles.lineIconRow}>
      <View style={styles.smallNode} />
      <View style={styles.lineHorizontal} />
      <View style={styles.smallNode} />
      <View style={styles.lineVerticalShort} />
    </View>
  );
}

function TeamLineIcon() {
  return (
    <View style={styles.teamIconWrap}>
      <View style={styles.teamHead} />
      <View style={styles.teamHeadSmallLeft} />
      <View style={styles.teamHeadSmallRight} />
      <View style={styles.teamBodyMain} />
      <View style={styles.teamBodySmallLeft} />
      <View style={styles.teamBodySmallRight} />
    </View>
  );
}

function PickerListRow({
  title,
  preview,
  time,
  avatarName,
  avatarUrl,
  onPress,
}: {
  title: string;
  preview: string;
  time?: string;
  avatarName?: string;
  avatarUrl?: string | null;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.pickerRow}>
      <Avatar name={avatarName || title} avatarUrl={avatarUrl || null} size={40} />

      <View style={styles.pickerTextWrap}>
        <Text numberOfLines={1} style={styles.pickerTitle}>
          {title}
        </Text>
        <Text numberOfLines={1} style={styles.pickerPreview}>
          {preview}
        </Text>
      </View>

      <Text style={styles.pickerTime}>{time || ""}</Text>
    </Pressable>
  );
}

function BillboardVideoPlayer({
  uri,
  isActive,
  onVideoEnd,
  maxSeconds,
  muted = false,
}: {
  uri: string;
  isActive: boolean;
  onVideoEnd: () => void;
  maxSeconds?: number | null;
  muted?: boolean;
}) {
  const endedRef = useRef(false);

  const player = useVideoPlayer(uri ? { uri } : null, (instance) => {
    try {
      instance.loop = false;
      instance.muted = muted;

      if (isActive) {
        instance.currentTime = 0;
        instance.play();
      }
    } catch {}
  });

  useEffect(() => {
    endedRef.current = false;

    try {
      player.loop = false;
      player.muted = muted;

      if (isActive) {
        player.currentTime = 0;
        player.play();
      } else {
        player.pause();
        player.currentTime = 0;
      }
    } catch {}
  }, [isActive, uri, muted, player]);

  useEffect(() => {
    if (!isActive) return;

    const fallbackSeconds =
      maxSeconds && maxSeconds > 0 ? maxSeconds : 18;

    const fallbackTimer = setTimeout(() => {
      if (!endedRef.current) {
        endedRef.current = true;
        onVideoEnd();
      }
    }, fallbackSeconds * 1000);

    const interval = setInterval(() => {
      try {
        const current = Number(player.currentTime || 0);
        const duration = Number(player.duration || 0);

        if (duration > 0 && current >= duration - 0.3 && !endedRef.current) {
          endedRef.current = true;
          onVideoEnd();
        }

        if (
          maxSeconds &&
          maxSeconds > 0 &&
          current >= maxSeconds &&
          !endedRef.current
        ) {
          endedRef.current = true;
          onVideoEnd();
        }
      } catch {}
    }, 300);

    return () => {
      clearTimeout(fallbackTimer);
      clearInterval(interval);
    };
  }, [isActive, player, onVideoEnd, uri, maxSeconds]);

  return (
    <VideoView
      player={player}
      style={styles.tvMedia}
      nativeControls={false}
      contentFit="cover"
      allowsFullscreen={false}
    />
  );
}

function AudioPlayerSlide({
  uri,
  isActive,
  onEnd,
  maxSeconds,
}: {
  uri: string;
  isActive: boolean;
  onEnd: () => void;
  maxSeconds?: number | null;
}) {
  useEffect(() => {
    let sound: Audio.Sound | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ended = false;

    async function playAudio() {
      if (!uri || !isActive) return;

      try {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
          shouldDuckAndroid: true,
          playThroughEarpieceAndroid: false,
        });

        const created = await Audio.Sound.createAsync(
          { uri },
          { shouldPlay: true, isMuted: false }
        );

        sound = created.sound;

        sound.setOnPlaybackStatusUpdate((status: any) => {
          if (status?.didJustFinish && !ended) {
            ended = true;
            onEnd();
          }
        });

        if (maxSeconds && maxSeconds > 0) {
          timer = setTimeout(() => {
            if (!ended) {
              ended = true;
              onEnd();
            }
          }, maxSeconds * 1000);
        }
      } catch (error) {
        console.log("audio play error:", error);
        if (!ended) {
          ended = true;
          setTimeout(onEnd, 6000);
        }
      }
    }

    playAudio();

    return () => {
      ended = true;
      if (timer) clearTimeout(timer);
      if (sound) {
        sound.unloadAsync().catch(() => {});
      }
    };
  }, [uri, isActive, maxSeconds, onEnd]);

  return null;
}

function BillboardMedia({
  slide,
  isFocused,
  onVideoEnd,
  maxSeconds,
  audioMaxSeconds,
  muted = false,
}: {
  slide: AnnouncementSlide;
  isFocused: boolean;
  onVideoEnd: () => void;
  maxSeconds?: number | null;
  audioMaxSeconds?: number | null;
  muted?: boolean;
}) {
  const pulse = useRef(new Animated.Value(1)).current;

  // 🔥 GLOBAL AUDIO OVERLAY (NEW)
  useEffect(() => {
    let sound: Audio.Sound | null = null;

    async function playAudioOverlay() {
      if (!isFocused) return;
      if (!slide.subtitle?.includes("[VOICE_ANNOUNCEMENT]")) return;

      try {
        const created = await Audio.Sound.createAsync(
          { uri: slide.mediaUrl || "" },
          { shouldPlay: true }
        );

        sound = created.sound;
      } catch (e) {
        console.log("overlay audio error", e);
      }
    }

    playAudioOverlay();

    return () => {
      if (sound) sound.unloadAsync().catch(() => {});
    };
  }, [isFocused, slide]);

  // 🔥 ANIMATION (unchanged)
  useEffect(() => {
    if (!isFocused) return;

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.15,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ])
    );

    animation.start();
    return () => animation.stop();
  }, [isFocused]);

  // 🎬 VIDEO
  if (slide.mediaKind === "video" && slide.mediaUrl) {
    return (
      <BillboardVideoPlayer
        key={`${slide.id}-${slide.mediaUrl || ""}`}
        uri={slide.mediaUrl}
        isActive={isFocused}
        onVideoEnd={onVideoEnd}
        maxSeconds={maxSeconds}
        muted={muted}
      />
    );
  }

  // 🖼 IMAGE
  if (slide.mediaKind === "image" && slide.mediaUrl) {
    return (
      <Image
        source={{ uri: slide.mediaUrl }}
        style={styles.tvMedia}
        resizeMode="cover"
      />
    );
  }

  // 📄 DOCUMENT (unchanged)
  if (slide.mediaKind === "document" && slide.mediaUrl) {
    const encodedUrl = encodeURIComponent(slide.mediaUrl);

    const viewerUrl = `https://docs.google.com/gview?embedded=true&url=${encodedUrl}`;

    return (
      <View style={styles.documentFullScreen}>
        <WebView
          source={{ uri: viewerUrl }}
          style={styles.documentWebView}
          originWhitelist={["*"]}
        />
      </View>
    );
  }

  // 🎤 AUDIO VISUAL SCREEN (still works)
  if (slide.mediaKind === "audio") {
  return (
    <View style={styles.audioScreen}>
      {slide.mediaUrl ? (
        <AudioPlayerSlide
          uri={slide.mediaUrl}
          isActive={isFocused}
          onEnd={onVideoEnd}
          maxSeconds={audioMaxSeconds}
        />
      ) : null}

      <Animated.View style={[styles.bigMicCircle, { transform: [{ scale: pulse }] }]}>
        <Text style={styles.bigMic}>🎤</Text>
      </Animated.View>

      <Text style={styles.audioTitle}>{slide.title}</Text>

      {!!slide.subtitle ? (
        <Text style={styles.audioSub}>{slide.subtitle}</Text>
      ) : null}
    </View>
  );
}

  return <View style={styles.tvFallbackMedia} />;
}
export default function CommunicationIndexScreen() {
  const isFocused = useIsFocused();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [currentUserId, setCurrentUserId] = useState("");
  const [currentUserName, setCurrentUserName] = useState("");

  const [conversations, setConversations] = useState<ConversationMembershipRow[]>([]);
  const [conversationInfoById, setConversationInfoById] = useState<
    Record<string, ConversationInfoRow>
  >({});
  const [unitsById, setUnitsById] = useState<Record<string, UnitRow>>({});
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [reportingById, setReportingById] = useState<Record<string, ReportingRow>>({});
  const [lastMessagesByConversation, setLastMessagesByConversation] = useState<
    Record<string, LastMessageRow>
  >({});
  const [membersByConversation, setMembersByConversation] = useState<
    Record<string, string[]>
  >({});
  const [announcementSlides, setAnnouncementSlides] = useState<AnnouncementSlide[]>([]);
  const [tvSettings, setTvSettings] = useState<TVSettingsRow | null>(null);

  const [showMenu, setShowMenu] = useState(false);
  const [listModalType, setListModalType] = useState<MenuListType>(null);
  const [currentSlide, setCurrentSlide] = useState(0);
  const [playbackCycle, setPlaybackCycle] = useState(0);

  const tickerX = useRef(new Animated.Value(SCREEN_WIDTH)).current;

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      const { data: profileRow, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;
      setCurrentUserName((profileRow as ProfileRow | null)?.full_name || "User");

      let effectiveCompanyId = String(savedCompanyId || "").trim();

      if (!effectiveCompanyId) {
        const { data: memberRow, error: memberError } = await supabase
          .from("company_members")
          .select("company_id")
          .eq("user_id", user.id)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

        if (memberError) throw memberError;
        effectiveCompanyId = String((memberRow as any)?.company_id || "");
      }

      if (!effectiveCompanyId) {
        setConversations([]);
        setConversationInfoById({});
        setUnitsById({});
        setProfilesById({});
        setReportingById({});
        setLastMessagesByConversation({});
        setMembersByConversation({});
        setAnnouncementSlides([]);
        setTvSettings(null);
        setErrorText("No active company found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, effectiveCompanyId);

      const { data: conversationRows, error: conversationError } = await supabase
        .from("work_conversation_current_memberships")
        .select("*")
        .eq("user_id", user.id)
        .eq("company_id", effectiveCompanyId)
        .order("updated_at", { ascending: false });

      if (conversationError) throw conversationError;

      const safeConversations = (conversationRows as ConversationMembershipRow[]) || [];
      setConversations(safeConversations);

      const conversationIds = Array.from(
        new Set(safeConversations.map((item) => item.conversation_id).filter(Boolean))
      ) as string[];

      const convoMap: Record<string, ConversationInfoRow> = {};

           setMembersByConversation({});


      setConversationInfoById(convoMap);

      const unitIds = Array.from(
        new Set(
          safeConversations
            .map((item) => item.unit_id || convoMap[item.conversation_id]?.unit_id)
            .filter(Boolean)
        )
      ) as string[];

      const reportingIds = Array.from(
        new Set(
          safeConversations
            .map(
              (item) =>
                item.reporting_line_id || convoMap[item.conversation_id]?.reporting_line_id
            )
            .filter(Boolean)
        )
      ) as string[];

      if (unitIds.length > 0) {
        const { data: unitRows, error: unitError } = await supabase
          .from("company_units")
          .select("id, unit_name, unit_code, unit_type, structure_type")
          .in("id", unitIds);

        if (unitError) throw unitError;

        const unitMap: Record<string, UnitRow> = {};
        for (const row of (unitRows as UnitRow[]) || []) {
          unitMap[row.id] = row;
        }
        setUnitsById(unitMap);
      } else {
        setUnitsById({});
      }

      let profileIdsToLoad = [user.id];

      const profileIdsFromConversations = Object.values(convoMap)
        .flatMap((item) => [item.manager_user_id, item.employee_user_id])
        .filter(Boolean) as string[];

      const profileIdsFromMemberships = safeConversations
        .flatMap((item) => [item.manager_user_id, item.employee_user_id])
        .filter(Boolean) as string[];

      profileIdsToLoad = Array.from(
        new Set([
          ...profileIdsToLoad,
          ...profileIdsFromConversations,
          ...profileIdsFromMemberships,
        ])
      );

      if (reportingIds.length > 0) {
        const { data: reportingRows, error: reportingError } = await supabase
          .from("work_reporting_lines")
          .select("id, employee_user_id, manager_user_id, relationship_type")
          .in("id", reportingIds)
          .eq("is_active", true);

        if (reportingError) throw reportingError;

        const reportingMap: Record<string, ReportingRow> = {};
        for (const row of (reportingRows as ReportingRow[]) || []) {
          reportingMap[row.id] = row;
        }
        setReportingById(reportingMap);

        const extraProfileIds = Array.from(
          new Set(
            ((reportingRows as ReportingRow[]) || []).flatMap((item) => [
              item.employee_user_id,
              item.manager_user_id,
            ])
          )
        ) as string[];

        profileIdsToLoad = Array.from(new Set([...profileIdsToLoad, ...extraProfileIds]));
      } else {
        setReportingById({});
      }

           setMembersByConversation({});


      if (profileIdsToLoad.length > 0) {
        const { data: profileRows, error: peopleError } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", profileIdsToLoad);

        if (peopleError) throw peopleError;

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) || []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      if (conversationIds.length > 0) {
        const { data: messageRows, error: messageError } = await supabase
          .from("work_messages")
          .select("conversation_id, body, created_at, sender_user_id, message_kind")
          .in("conversation_id", conversationIds)
          .order("created_at", { ascending: false });

        if (messageError) throw messageError;

        const latestMap: Record<string, LastMessageRow> = {};
        for (const row of (messageRows as LastMessageRow[]) || []) {
          if (!latestMap[row.conversation_id]) {
            latestMap[row.conversation_id] = row;
          }
        }

        setLastMessagesByConversation(latestMap);
      } else {
        setLastMessagesByConversation({});
      }

     let announcementConversationIds = safeConversations
  .filter((item) => item.conversation_type === "company_announcement")
  .map((item) => item.conversation_id)
  .filter(Boolean);

if (announcementConversationIds.length === 0) {
  const { data: fallbackAnnouncements, error: fallbackAnnouncementError } = await supabase
    .from("work_conversations")
    .select("id")
    .eq("company_id", effectiveCompanyId)
    .eq("conversation_type", "company_announcement")
    .eq("is_archived", false)
    .limit(1);

  if (fallbackAnnouncementError) throw fallbackAnnouncementError;

  announcementConversationIds =
    (fallbackAnnouncements || []).map((row: any) => row.id).filter(Boolean);
}

      if (announcementConversationIds.length > 0) {
        const selectedAnnouncementConversationId = announcementConversationIds[0];

        const { data: settingsRow, error: settingsError } = await supabase
          .from("work_announcement_tv_settings")
          .select("*")
          .eq("conversation_id", selectedAnnouncementConversationId)
          .maybeSingle();

        if (settingsError) {
          console.error("tv settings load error:", settingsError);
        }

        const safeSettings = (settingsRow as TVSettingsRow | null) || null;
        setTvSettings(safeSettings);

        const { data: playlistRows, error: playlistError } = await supabase
          .from("work_announcement_tv_playlist")
          .select("*")
          .eq("conversation_id", selectedAnnouncementConversationId)
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("message_created_at", { ascending: true });

        if (playlistError) throw playlistError;

        const rows = ((playlistRows as TVPlaylistRow[]) || []).filter(
          (item) => item.is_enabled !== false && item.is_paused !== true
        );

        const mappedSlides: AnnouncementSlide[] = rows.map((row, index) => {
          const mime = String(row.mime_type || "").toLowerCase();
          const kind = String(
            row.play_mode_override || row.message_kind || row.attachment_kind || ""
          )
            .trim()
            .toLowerCase();

          let mediaKind: AnnouncementSlide["mediaKind"] = "text";

          if (kind === "video" || mime.startsWith("video/")) {
            mediaKind = "video";
          } else if (kind === "audio" || mime.startsWith("audio/")) {
            mediaKind = "audio";
          } else if (
            kind === "image" ||
            kind === "photo" ||
            mime.startsWith("image/")
          ) {
            mediaKind = "image";
          } else if (
            kind === "document" ||
            kind === "file" ||
            mime.includes("pdf") ||
            mime.includes("word") ||
            mime.includes("application/")
          ) {
            mediaKind = "document";
          }

          const mediaUrl =
            String(row.public_url || "").trim() ||
            resolveStorageUrl({
              id: row.attachment_id || "",
              message_id: row.message_id,
              conversation_id: row.conversation_id,
              company_id: row.company_id,
              attachment_kind: row.attachment_kind,
              file_name: row.file_name,
              mime_type: row.mime_type,
              storage_bucket: row.storage_bucket,
              storage_path: row.storage_path,
              public_url: row.public_url,
            });

          return {
            id: row.tv_item_id || `${row.message_id}-${index}`,
            conversationId: row.conversation_id,
            messageId: row.message_id,
            title:
              cleanTvText(row.display_title) ||
              cleanTvText(row.conversation_title) ||
              "Company Announcement",
            subtitle:
              cleanTvText(row.display_body) ||
              cleanTvText(row.message_body) ||
              cleanTvText(row.conversation_description) ||
              "Announcement",
            date: formatDateShort(row.message_created_at),
            mediaUrl,
            mediaKind,
            durationSeconds: row.duration_override_seconds || null,
          };
        });

        const finalSlides = mappedSlides;

        setAnnouncementSlides(finalSlides);
      } else {
        setTvSettings(null);
        setAnnouncementSlides([]);
      }
    } catch (error: any) {
      console.error("communication index load error:", error);
      setErrorText(error?.message || "Failed to load communication.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const groupedSections = useMemo(() => {
    const sorted = [...conversations].sort((a, b) => {
      const typeSort =
        groupSortValue(a.conversation_type) - groupSortValue(b.conversation_type);
      if (typeSort !== 0) return typeSort;

      const aDate = a.updated_at ? new Date(a.updated_at).getTime() : 0;
      const bDate = b.updated_at ? new Date(b.updated_at).getTime() : 0;
      return bDate - aDate;
    });

    return {
      announcements: sorted.filter(
        (item) => item.conversation_type === "company_announcement"
      ),
      company: sorted.filter((item) => item.conversation_type === "company_group"),
      units: sorted.filter((item) => item.conversation_type === "unit_group"),
      teams: sorted.filter((item) => item.conversation_type === "team_group"),
      dms: sorted.filter((item) => item.conversation_type === "direct_message"),
      reporting: sorted.filter((item) => item.conversation_type === "reporting_thread"),
      workflow: sorted.filter((item) => item.conversation_type === "workflow_thread"),
    };
  }, [conversations]);

  const totalCount = conversations.length;

  const openConversation = useCallback((item: ConversationMembershipRow) => {
    if (item.conversation_type === "company_announcement") {
      if (item.can_manage) {
        router.push("/company-stack/communication/company-announcements/tv-create");
      } else {
        router.push("/company-stack/communication/company-announcements/tv-viewer");
      }
      return;
    }


    if (item.conversation_type === "company_group") {
      router.push("/company-stack/communication/company");
      return;
    }

    router.push({
      pathname: "/company-stack/communication/chat/[conversationId]",
      params: { conversationId: item.conversation_id },
    });
  }, []);

  const getOtherPersonId = useCallback(
    (item: ConversationMembershipRow) => {
      const convo = conversationInfoById[item.conversation_id];

      const candidateIds = [
        convo?.manager_user_id,
        convo?.employee_user_id,
        item.manager_user_id,
        item.employee_user_id,
      ].filter(Boolean) as string[];

      const uniqueIds = Array.from(new Set(candidateIds));
      return uniqueIds.find((id) => id !== currentUserId) || "";
    },
    [conversationInfoById, currentUserId]
  );

  const getOtherPersonName = useCallback(
    (item: ConversationMembershipRow) => {
      const otherId = getOtherPersonId(item);
      if (!otherId) return "Direct chat";
      return profilesById[otherId]?.full_name || "Direct chat";
    },
    [getOtherPersonId, profilesById]
  );

  const getOtherPersonAvatar = useCallback(
    (item: ConversationMembershipRow) => {
      const otherId = getOtherPersonId(item);
      if (!otherId) return null;
      return profilesById[otherId]?.avatar_url || null;
    },
    [getOtherPersonId, profilesById]
  );
    const canManageAnnouncements = useMemo(() => {
    return groupedSections.announcements.some((item) => !!item.can_manage);
  }, [groupedSections.announcements]);

  const heroSlides = useMemo<AnnouncementSlide[]>(() => {
    if (announcementSlides.length > 0) return announcementSlides;

    return [
      {
        id: "default-slide",
        conversationId: "",
        messageId: "",
        title: "",
        subtitle: "",
        date: "",
        mediaKind: "text",
      },
    ];
  }, [announcementSlides]);

  useEffect(() => {
    setCurrentSlide(0);
    setPlaybackCycle(0);
  }, [announcementSlides.length]);

  useEffect(() => {
    if (currentSlide > heroSlides.length - 1) setCurrentSlide(0);
  }, [heroSlides.length, currentSlide]);

  const currentHeroSlide = heroSlides[currentSlide] || heroSlides[0];

const goToNextSlide = useCallback(() => {
  setCurrentSlide((prev) => {
    const next = prev + 1;

    if (next < heroSlides.length) {
      return next;
    }

    setPlaybackCycle((cycle) => cycle + 1);
    return 0;
  });
}, [heroSlides.length]);

  useEffect(() => {
    if (!isFocused) return;
    if (!currentHeroSlide) return;
    if (currentHeroSlide.mediaKind === "video") return;
    if (currentHeroSlide.mediaKind === "audio") return;

    const textSeconds = Number(tvSettings?.text_duration_seconds || 6);
    const imageSeconds = Number(tvSettings?.image_duration_seconds || 6);
    const documentSeconds = Number(tvSettings?.document_duration_seconds || 12);

    let duration = textSeconds * 1000;
    if (currentHeroSlide.mediaKind === "image") duration = imageSeconds * 1000;
    if (currentHeroSlide.mediaKind === "document") duration = documentSeconds * 1000;

    if (currentHeroSlide.durationSeconds && currentHeroSlide.durationSeconds > 0) {
      duration = currentHeroSlide.durationSeconds * 1000;
    }

    const timer = setTimeout(() => {
      goToNextSlide();
    }, duration);

    return () => clearTimeout(timer);
  }, [
    currentHeroSlide,
    goToNextSlide,
    isFocused,
    tvSettings?.text_duration_seconds,
    tvSettings?.image_duration_seconds,
    tvSettings?.document_duration_seconds,
  ]);

  const tickerText = useMemo(() => {
    const valid = heroSlides.filter(
      (slide) => String(slide.title || "").trim() || String(slide.subtitle || "").trim()
    );

    if (!valid.length) return "";

    return valid
      .map((slide) => {
        const left = String(slide.title || "").trim();
        const right = String(slide.subtitle || "").trim();
        if (left && right) return `${left}: ${right}`;
        return left || right;
      })
      .join("     •     ");
  }, [heroSlides]);

  useEffect(() => {
    if (!isFocused || !tickerText) {
      tickerX.stopAnimation();
      return;
    }

    tickerX.stopAnimation();
    tickerX.setValue(SCREEN_WIDTH);

    const animation = Animated.loop(
      Animated.timing(tickerX, {
        toValue: -SCREEN_WIDTH * 2.4,
        duration: 15000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    animation.start();

    return () => animation.stop();
  }, [tickerText, tickerX, isFocused]);

  const openCompanyChatFromMenu = useCallback(() => {
    setShowMenu(false);

    if (groupedSections.company.length > 0) {
      openConversation(groupedSections.company[0]);
      return;
    }

    router.push("/company-stack/communication/company");
  }, [groupedSections.company, openConversation]);

 const openUnitsFromMenu = useCallback(() => {
  setShowMenu(false);

  router.push("/company-stack/me-units");
}, []);

  const openTeamsFromMenu = useCallback(() => {
    setShowMenu(false);

    if (groupedSections.teams.length === 1) {
      openConversation(groupedSections.teams[0]);
      return;
    }

    if (groupedSections.teams.length === 0) {
      router.push("/company-stack/my-team");
      return;
    }

    setListModalType("teams");
  }, [groupedSections.teams, openConversation]);

  const openChatsFromMenu = useCallback(() => {
    setShowMenu(false);
    setListModalType("chats");
  }, []);

  const menuListTitle = useMemo(() => {
    if (listModalType === "units") return "My Units";
    if (listModalType === "teams") return "My Team";
    if (listModalType === "chats") return "Chats";
    return "";
  }, [listModalType]);

  const menuListItems = useMemo(() => {
    if (listModalType === "units") return groupedSections.units;
    if (listModalType === "teams") return groupedSections.teams;
    if (listModalType === "chats") return groupedSections.dms;
    return [];
  }, [listModalType, groupedSections.units, groupedSections.teams, groupedSections.dms]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading communication...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const videoMaxSeconds =
    tvSettings?.video_mode === "limit_time"
      ? Number(tvSettings?.video_limit_seconds || 0)
      : null;

  const audioMaxSeconds =
    tvSettings?.audio_mode === "limit_time"
      ? Number(tvSettings?.audio_limit_seconds || 0)
      : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <Modal
        visible={showMenu}
        transparent
        animationType="fade"
        onRequestClose={() => setShowMenu(false)}
      >
        <Pressable style={styles.menuOverlay} onPress={() => setShowMenu(false)}>
          <View style={styles.menuCard}>
            <Pressable onPress={openCompanyChatFromMenu} style={styles.menuPill}>
              <Text style={styles.menuPillText}>Company Chat</Text>
            </Pressable>

            <Pressable onPress={openUnitsFromMenu} style={styles.menuPill}>
              <Text style={styles.menuPillText}>My Units</Text>
            </Pressable>

            <Pressable onPress={openTeamsFromMenu} style={styles.menuPill}>
              <Text style={styles.menuPillText}>My Team</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setShowMenu(false);
                router.push("/company-stack/communication/reporting-home");
              }}
              style={styles.menuPill}
            >
              <Text style={styles.menuPillText}>Reporting Line</Text>
            </Pressable>

            <Pressable onPress={openChatsFromMenu} style={styles.menuPill}>
              <Text style={styles.menuPillText}>Chats</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <Modal
        visible={!!listModalType}
        transparent
        animationType="slide"
        onRequestClose={() => setListModalType(null)}
      >
        <View style={styles.sheetOverlay}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{menuListTitle}</Text>
              <Pressable
                onPress={() => setListModalType(null)}
                style={styles.sheetCloseButton}
              >
                <Text style={styles.sheetCloseText}>✕</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {menuListItems.length === 0 ? (
                <View style={styles.sheetEmptyWrap}>
                  <Text style={styles.sheetEmptyText}>Nothing here yet.</Text>
                </View>
              ) : (
                menuListItems.map((item, index) => (
                  <View key={item.conversation_id}>
                    <PickerListRow
                      title={
                        item.conversation_type === "direct_message"
                          ? getOtherPersonName(item)
                          : item.title?.trim() ||
                            unitsById[item.unit_id || ""]?.unit_name ||
                            "Conversation"
                      }
                      preview={getMessagePreview(
                        lastMessagesByConversation[item.conversation_id],
                        currentUserId
                      )}
                      time={formatDateShort(
                        lastMessagesByConversation[item.conversation_id]?.created_at ||
                          item.updated_at
                      )}
                      avatarName={
                        item.conversation_type === "direct_message"
                          ? getOtherPersonName(item)
                          : item.title?.trim() || "Conversation"
                      }
                      avatarUrl={
                        item.conversation_type === "direct_message"
                          ? getOtherPersonAvatar(item)
                          : null
                      }
                      onPress={() => {
                        setListModalType(null);
                        openConversation(item);
                      }}
                    />
                    {index !== menuListItems.length - 1 ? <Divider /> : null}
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <View style={styles.screen}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.replace("/company/company")}
            style={styles.iconButton}
          >
            <BackLineIcon />
          </Pressable>

          <View style={styles.headerTextWrap}>
            <Text style={styles.heroMini}>COMMUNICATION</Text>
            <Text style={styles.screenTitle}>Announcements</Text>
            <Text style={styles.heroSub}>
              {currentUserName || "User"} • {totalCount} conversation
              {totalCount === 1 ? "" : "s"}
            </Text>
          </View>

          <Pressable onPress={() => setShowMenu(true)} style={styles.iconButton}>
            <Text style={styles.dotsText}>•••</Text>
          </Pressable>
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <View style={styles.tvFixedArea}>
          <View style={styles.tvScreenFull}>
            <BillboardMedia
              key={`${currentHeroSlide.id}-${currentSlide}-${playbackCycle}`}
              slide={currentHeroSlide}
              isFocused={isFocused}
              onVideoEnd={goToNextSlide}
              maxSeconds={videoMaxSeconds}
              audioMaxSeconds={audioMaxSeconds}
              muted={!!tvSettings?.mute_videos}
            />

            <View style={styles.tvOverlay} pointerEvents="none" />

            {canManageAnnouncements ? (
              <Pressable
                onPress={() =>
                  router.push(
                    "/company-stack/communication/company-announcements/tv-create"
                  )
                }
                style={styles.tvPlusButton}
              >
                <Text style={styles.tvPlusText}>+</Text>
              </Pressable>
            ) : null}

            {tickerText ? (
              <View style={styles.tickerWrap}>
                <Animated.Text
                  numberOfLines={1}
                  style={[styles.tickerText, { transform: [{ translateX: tickerX }] }]}
                >
                  {tickerText}
                </Animated.Text>
              </View>
            ) : null}
          </View>

          <View style={styles.bottomActionsRow}>
            <Pressable
              onPress={() => router.push("/company-stack/communication/reporting-home")}
              style={styles.bottomActionButton}
            >
              <ReportingLineIcon />
              <Text style={styles.bottomActionText}>Reporting Lines</Text>
            </Pressable>

            <Pressable
              onPress={() => router.push("/company-stack/my-team")}
              style={styles.bottomActionButton}
            >
              <TeamLineIcon />
              <Text style={styles.bottomActionText}>My Team</Text>
            </Pressable>
          </View>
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
  screen: {
    flex: 1,
    backgroundColor: "#f6f9ff",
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
  topBar: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 10,
    marginBottom: 10,
  },
  headerTextWrap: {
    flex: 1,
    paddingHorizontal: 10,
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 4,
  },
  screenTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 2,
  },
  heroSub: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "700",
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d7e6fd",
    alignItems: "center",
    justifyContent: "center",
  },
  iconLineText: {
    color: "#111827",
    fontSize: 26,
    fontWeight: "700",
    marginTop: -2,
  },
  dotsText: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: 1,
  },
  tvFixedArea: {
    flex: 1,
    justifyContent: "space-between",
  },
  tvScreenFull: {
    width: "100%",
    flex: 1,
    backgroundColor: "#05070d",
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  tvMedia: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  tvFallbackMedia: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#0b1220",
  },
  tvFallbackGlowOne: {
    position: "absolute",
    top: "12%",
    left: "8%",
    width: 220,
    height: 220,
    borderRadius: 120,
    backgroundColor: "rgba(59,130,246,0.16)",
  },
  tvFallbackGlowTwo: {
    position: "absolute",
    top: "35%",
    right: "4%",
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "rgba(234,179,8,0.14)",
  },
  tvFallbackGlowThree: {
    position: "absolute",
    bottom: "10%",
    left: "28%",
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: "rgba(168,85,247,0.16)",
  },
  tvOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.08)",
  },
  tvPlusButton: {
    position: "absolute",
    top: 14,
    right: 16,
    zIndex: 5,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  tvPlusText: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 24,
  },
  tickerWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 32,
    backgroundColor: "rgba(0,0,0,0.64)",
    justifyContent: "center",
    overflow: "hidden",
  },
  tickerText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
    paddingHorizontal: 14,
  },
  bottomActionsRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: "#f6f9ff",
  },
  bottomActionButton: {
    flex: 1,
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#d7e6fd",
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  bottomActionText: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900",
  },
  divider: {
    height: 1,
    backgroundColor: "#e6eefc",
    marginLeft: 64,
  },
  avatarFallback: {
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: "#3556a8",
    fontWeight: "900",
  },
  lineIconRow: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  smallNode: {
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.4,
    borderColor: "#3556a8",
    backgroundColor: "#ffffff",
  },
  lineHorizontal: {
    position: "absolute",
    width: 16,
    height: 1.4,
    backgroundColor: "#3556a8",
  },
  lineVerticalShort: {
    position: "absolute",
    top: 11,
    right: 3,
    width: 1.4,
    height: 8,
    backgroundColor: "#3556a8",
  },
  teamIconWrap: {
    width: 22,
    height: 22,
    position: "relative",
  },
  teamHead: {
    position: "absolute",
    left: 8,
    top: 2,
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.3,
    borderColor: "#3556a8",
  },
  teamHeadSmallLeft: {
    position: "absolute",
    left: 1,
    top: 6,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    borderWidth: 1.2,
    borderColor: "#3556a8",
  },
  teamHeadSmallRight: {
    position: "absolute",
    right: 1,
    top: 6,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    borderWidth: 1.2,
    borderColor: "#3556a8",
  },
  teamBodyMain: {
    position: "absolute",
    left: 6,
    bottom: 3,
    width: 10,
    height: 6,
    borderWidth: 1.3,
    borderColor: "#3556a8",
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },
  teamBodySmallLeft: {
    position: "absolute",
    left: 0,
    bottom: 4,
    width: 6,
    height: 4,
    borderWidth: 1.1,
    borderColor: "#3556a8",
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  teamBodySmallRight: {
    position: "absolute",
    right: 0,
    bottom: 4,
    width: 6,
    height: 4,
    borderWidth: 1.1,
    borderColor: "#3556a8",
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  menuOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.18)",
    justifyContent: "flex-start",
    alignItems: "flex-end",
    paddingTop: 70,
    paddingRight: 14,
  },
  menuCard: {
    width: 210,
    backgroundColor: "#7a5a46",
    borderRadius: 22,
    borderWidth: 2,
    borderColor: "#c9997c",
    padding: 14,
  },
  menuPill: {
    minHeight: 46,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.82)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
    backgroundColor: "transparent",
  },
  menuPillText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "800",
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.25)",
    justifyContent: "flex-end",
  },
  sheetCard: {
    maxHeight: "70%",
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 14,
    paddingBottom: 24,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  sheetTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
  },
  sheetCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetCloseText: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
  },
  sheetEmptyWrap: {
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  sheetEmptyText: {
    color: "#64748b",
    fontSize: 14,
    fontWeight: "700",
  },
  pickerRow: {
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  pickerTextWrap: {
    flex: 1,
    paddingHorizontal: 10,
  },
  pickerTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 4,
  },
  pickerPreview: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "600",
  },
  pickerTime: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "right",
  },
  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 12,
    marginHorizontal: 14,
    marginBottom: 12,
  },
  errorTitle: {
    color: "#b91c1c",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 4,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },
  audioScreen: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#07111f",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  bigMicCircle: {
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.25)",
  },
  bigMic: {
    fontSize: 72,
  },
  audioBars: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 28,
    marginBottom: 20,
  },
  audioBar: {
    width: 10,
    borderRadius: 99,
    backgroundColor: "rgba(255,255,255,0.75)",
  },
  audioTitle: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  audioSub: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 8,
  },
  documentScreen: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#0b1220",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 26,
  },
  documentIcon: {
    fontSize: 84,
    marginBottom: 16,
  },
  documentTitle: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "900",
    textAlign: "center",
  },
  documentSub: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 10,
  },
  documentFullScreen: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#ffffff",
  },
  documentWebView: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  documentLoading: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#0b1220",
    alignItems: "center",
    justifyContent: "center",
  },
  documentLoadingText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
    marginTop: 10,
  },
});