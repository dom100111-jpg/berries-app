import {
  Bookmark,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Send,
  Volume2,
  VolumeX,
} from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import type { StreamMedia, StreamPost } from "./StreamTypes";
import StudioVideoTimelinePlayer from "./StudioVideoTimelinePlayer";
import { normalizeVideoTimeline } from "./StudioVideoTimeline";
import type { StudioProject } from "./StudioTypes";

type StudioOverlay = {
  text?: string;
  x?: number;
  y?: number;
  position?: "top" | "center" | "bottom";
  size?: "small" | "medium" | "large";
  color?: string;
  background?: boolean;
  align?: "left" | "center" | "right";
  fontStyle?: "regular" | "bold" | "serif" | "mono";
};

type StudioVideoSettings = {
  trimStartSeconds?: number;
  trimEndSeconds?: number | null;
  playbackRate?: number;
  muted?: boolean;
};

type StudioCanvasSettings = {
  fit?: "contain" | "cover";
  background?: "#000000" | "#ffffff";
};

type StudioElement = {
  id?: string;
  kind?: "rectangle" | "circle" | "line";
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  color?: string;
  strokeWidth?: number;
};

function compactNumber(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`;
  return String(value || 0);
}

function displayName(post: StreamPost) {
  return post.profile?.full_name || post.profile?.username || "Berries creator";
}

function initials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "B";
}

function sortOrder(value: StreamMedia) {
  const order = Number(value.sort_order);
  return Number.isFinite(order) ? order : 0;
}

function formatPostDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function StreamVideo({
  media,
  active,
  contentFit,
}: {
  media: StreamMedia;
  active: boolean;
  contentFit: "contain" | "cover";
}) {
  const settings = (media.edit_manifest?.video || {}) as StudioVideoSettings;
  const start = Math.max(0, Number(settings.trimStartSeconds || 0));
  const end = settings.trimEndSeconds == null ? null : Math.max(start, Number(settings.trimEndSeconds));
  const [muted, setMuted] = useState(Boolean(settings.muted));
  const [pausedByUser, setPausedByUser] = useState(false);
  const player = useVideoPlayer(media.media_url, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = Boolean(settings.muted);
    videoPlayer.playbackRate = Number(settings.playbackRate || 1);
    videoPlayer.currentTime = start;
  });

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    player.playbackRate = Number(settings.playbackRate || 1);
  }, [player, settings.playbackRate]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (player.currentTime < start) player.currentTime = start;
      if (end != null && player.currentTime >= end) player.currentTime = start;
    }, 180);
    return () => clearInterval(timer);
  }, [end, player, start]);

  useEffect(() => {
    if (active && !pausedByUser) {
      if (player.currentTime < start || (end != null && player.currentTime >= end)) player.currentTime = start;
      player.play();
    } else {
      player.pause();
    }
  }, [active, end, pausedByUser, player, start]);

  return (
    <Pressable
      onPress={() => setPausedByUser((current) => !current)}
      style={StyleSheet.absoluteFill}
    >
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit={contentFit}
        nativeControls={false}
        allowsFullscreen={false}
        allowsPictureInPicture={false}
      />
      <Pressable
        accessibilityLabel={muted ? "Turn sound on" : "Mute video"}
        onPress={() => setMuted((current) => !current)}
        style={styles.soundButton}
      >
        {muted ? <VolumeX size={18} color="#fff" /> : <Volume2 size={18} color="#fff" />}
      </Pressable>
      {pausedByUser ? (
        <View pointerEvents="none" style={styles.pausedBadge}>
          <Text style={styles.pausedText}>Paused</Text>
        </View>
      ) : null}
    </Pressable>
  );
}


function StreamTimelineVideo({
  media,
  active,
  height,
}: {
  media: StreamMedia;
  active: boolean;
  height: number;
}) {
  const timeline = useMemo(() => {
    const project = {
      id: media.studio_project_id || media.id,
      user_id: "",
      title: "Stream video",
      project_type: "video",
      source_url: media.media_url,
      source_storage_path: media.storage_path || null,
      rendered_url: null,
      rendered_storage_path: null,
      thumbnail_url: media.thumbnail_url || null,
      mime_type: media.mime_type || "video/mp4",
      width: media.width || null,
      height: media.height || null,
      duration_ms: media.duration_ms || null,
      edit_manifest: media.edit_manifest || {},
      status: "published",
      published_post_id: media.post_id,
      created_at: media.created_at || new Date().toISOString(),
      updated_at: media.created_at || new Date().toISOString(),
    } as StudioProject;
    return normalizeVideoTimeline(project, project.edit_manifest);
  }, [media]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    timeline.clips[0]?.id || null
  );
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(Boolean(timeline.clips[0]?.muted));

  useEffect(() => {
    setSelectedClipId(timeline.clips[0]?.id || null);
    setPaused(false);
    setMuted(Boolean(timeline.clips[0]?.muted));
  }, [media.id, timeline.clips]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <StudioVideoTimelinePlayer
        timeline={timeline}
        selectedClipId={selectedClipId}
        playing={active && !paused}
        onPlayingChange={(value) => setPaused(!value)}
        onSelectClip={setSelectedClipId}
        height={height}
        showControls
        mutedOverride={muted}
        borderRadius={0}
      />
      <Pressable
        accessibilityLabel={muted ? "Turn sound on" : "Mute video"}
        onPress={() => setMuted((current) => !current)}
        style={styles.soundButton}
      >
        {muted ? <VolumeX size={18} color="#fff" /> : <Volume2 size={18} color="#fff" />}
      </Pressable>
    </View>
  );
}

function StudioTextOverlay({
  media,
  width,
  height,
}: {
  media: StreamMedia;
  width: number;
  height: number;
}) {
  const overlay = (media.edit_manifest?.textOverlay || null) as StudioOverlay | null;
  const [textSize, setTextSize] = useState({ width: 0, height: 0 });
  if (!overlay?.text?.trim()) return null;

  const legacyY =
    overlay.position === "top" ? 0.18 : overlay.position === "center" ? 0.5 : 0.82;
  const x = typeof overlay.x === "number" ? Math.max(0.04, Math.min(0.96, overlay.x)) : 0.5;
  const y = typeof overlay.y === "number" ? Math.max(0.04, Math.min(0.96, overlay.y)) : legacyY;
  const fontSize = overlay.size === "small" ? 18 : overlay.size === "large" ? 34 : 25;
  const fontFamily =
    overlay.fontStyle === "serif"
      ? "serif"
      : overlay.fontStyle === "mono"
        ? "monospace"
        : undefined;
  const fontWeight = overlay.fontStyle === "regular" ? "600" : "900";

  return (
    <View
      pointerEvents="none"
      style={[
        styles.studioOverlay,
        {
          left: Math.max(8, Math.min(width - textSize.width - 8, x * width - textSize.width / 2)),
          top: Math.max(8, Math.min(height - textSize.height - 8, y * height - textSize.height / 2)),
        },
      ]}
    >
      <Text
        onLayout={(event) =>
          setTextSize({
            width: event.nativeEvent.layout.width,
            height: event.nativeEvent.layout.height,
          })
        }
        style={[
          styles.studioOverlayText,
          {
            color: overlay.color || "#ffffff",
            fontSize,
            fontFamily,
            fontWeight,
            textAlign: overlay.align || "center",
          },
          overlay.background !== false && styles.studioOverlayBackground,
        ]}
      >
        {overlay.text}
      </Text>
    </View>
  );
}

function StudioElementsOverlay({
  media,
  width,
  height,
}: {
  media: StreamMedia;
  width: number;
  height: number;
}) {
  const elements = Array.isArray(media.edit_manifest?.elements)
    ? (media.edit_manifest?.elements as StudioElement[])
    : [];
  return (
    <>
      {elements.map((element, index) => {
        const elementWidth = Math.max(8, Number(element.width || 0.2) * width);
        const elementHeight = Math.max(3, Number(element.height || 0.15) * height);
        const left = Math.max(0, Math.min(width - elementWidth, Number(element.x || 0.5) * width - elementWidth / 2));
        const top = Math.max(0, Math.min(height - elementHeight, Number(element.y || 0.5) * height - elementHeight / 2));
        const color = element.color || "#ffffff";
        const strokeWidth = Math.max(1, Number(element.strokeWidth || 3));
        return (
          <View
            key={element.id || `element-${index}`}
            pointerEvents="none"
            style={{ position: "absolute", left, top, width: elementWidth, height: elementHeight }}
          >
            <View
              style={[
                StyleSheet.absoluteFill,
                element.kind === "circle" && { borderRadius: Math.min(elementWidth, elementHeight) / 2 },
                element.kind === "line"
                  ? { top: elementHeight / 2 - strokeWidth / 2, height: strokeWidth, backgroundColor: color }
                  : { borderWidth: strokeWidth, borderColor: color },
              ]}
            />
          </View>
        );
      })}
    </>
  );
}

function StreamMediaPage({
  media,
  active,
  width,
  height,
}: {
  media: StreamMedia;
  active: boolean;
  width: number;
  height: number;
}) {
  const canvas = (media.edit_manifest?.canvas || {}) as StudioCanvasSettings;
  const contentFit = canvas.fit === "contain" ? "contain" : "cover";
  const backgroundColor = canvas.background === "#ffffff" ? "#ffffff" : "#050505";
  const validUrl = typeof media.media_url === "string" && /^(https?:|file:|content:)/.test(media.media_url);

  return (
    <View style={{ width, height, backgroundColor }}>
      {!validUrl ? (
        <View style={styles.mediaUnavailable}>
          <Text style={styles.mediaUnavailableTitle}>Media unavailable</Text>
          <Text style={styles.mediaUnavailableText}>This post is missing a valid photo or video file.</Text>
        </View>
      ) : media.media_type === "video" ? (
        media.edit_manifest?.videoTimeline?.clips?.length &&
        !media.edit_manifest?.export?.useRenderedFile ? (
          <StreamTimelineVideo media={media} active={active} height={height} />
        ) : (
          <StreamVideo media={media} active={active} contentFit={contentFit} />
        )
      ) : (
        <Image source={{ uri: media.media_url }} style={StyleSheet.absoluteFill} resizeMode={contentFit} />
      )}
      <StudioTextOverlay media={media} width={width} height={height} />
      <StudioElementsOverlay media={media} width={width} height={height} />
    </View>
  );
}

export default function StreamPostCard({
  post,
  active,
  height,
  currentUserId,
  onOpenComments,
  onShare,
  onProfile,
  onToggleLike,
  onToggleSave,
  onToggleFollow,
  onMore,
}: {
  post: StreamPost;
  active: boolean;
  height: number;
  currentUserId: string;
  onOpenComments: () => void;
  onShare: () => void;
  onProfile: () => void;
  onToggleLike: () => void;
  onToggleSave: () => void;
  onToggleFollow: () => void;
  onMore: () => void;
}) {
  const { width } = useWindowDimensions();
  const [mediaIndex, setMediaIndex] = useState(0);
  const name = displayName(post);
  const ownPost = post.user_id === currentUserId;
  const avatar = post.profile?.avatar_url || "";
  const username = post.profile?.username ? `@${post.profile.username}` : name;

  const media = useMemo(
    () => (Array.isArray(post.media) ? post.media : [])
      .filter((item) => item && typeof item.media_url === "string" && (item.media_type === "image" || item.media_type === "video"))
      .slice()
      .sort((a, b) => sortOrder(a) - sortOrder(b)),
    [post.media]
  );
  const createdAt = formatPostDate(post.created_at);

  return (
    <View style={[styles.card, { height }]}>
      {media.length ? (
        <FlatList
        data={media}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <StreamMediaPage
            media={item}
            active={active && mediaIndex === index}
            width={width}
            height={height}
          />
        )}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) => {
          const next = Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1));
          setMediaIndex(next);
        }}
      />
      ) : (
        <View style={styles.mediaUnavailable}>
          <Text style={styles.mediaUnavailableTitle}>Post unavailable</Text>
          <Text style={styles.mediaUnavailableText}>No media was attached to this post.</Text>
        </View>
      )}

      <View pointerEvents="box-none" style={styles.darkOverlay} />

      {media.length > 1 ? (
        <View pointerEvents="none" style={styles.pageDots}>
          {media.map((item, index) => (
            <View key={item.id} style={[styles.pageDot, index === mediaIndex && styles.pageDotActive]} />
          ))}
        </View>
      ) : null}

      <View style={styles.actionRail}>
        <Pressable accessibilityLabel={`Open ${name}'s profile`} onPress={onProfile} style={styles.avatarShell}>
          {avatar ? (
            <Image source={{ uri: avatar }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarInitials}>{initials(name)}</Text>
            </View>
          )}
          {!ownPost && !post.viewer_is_following ? (
            <Pressable accessibilityLabel={`Follow ${name}`} onPress={onToggleFollow} style={styles.followPlus}>
              <Plus size={16} strokeWidth={3} color="#fff" />
            </Pressable>
          ) : null}
        </Pressable>

        <RailButton
          label={compactNumber(post.likes_count)}
          onPress={onToggleLike}
          icon={<Heart size={30} color="#fff" fill={post.viewer_has_liked ? "#ff2d55" : "transparent"} />}
        />
        <RailButton
          label={compactNumber(post.comments_count)}
          onPress={onOpenComments}
          icon={<MessageCircle size={30} color="#fff" />}
        />
        <RailButton
          label={compactNumber(post.shares_count)}
          onPress={onShare}
          icon={<Send size={29} color="#fff" />}
        />
        <RailButton
          label={post.viewer_has_saved ? "Saved" : "Save"}
          onPress={onToggleSave}
          icon={<Bookmark size={29} color="#fff" fill={post.viewer_has_saved ? "#fff" : "transparent"} />}
        />
        <RailButton label="" onPress={onMore} icon={<MoreHorizontal size={29} color="#fff" />} />
      </View>

      <View pointerEvents="box-none" style={styles.captionArea}>
        <Pressable onPress={onProfile}>
          <Text style={styles.creatorName}>{username}</Text>
        </Pressable>
        {post.caption ? <Text style={styles.caption}>{post.caption}</Text> : null}
        {createdAt ? <Text style={styles.createdAt}>{createdAt}</Text> : null}
      </View>
    </View>
  );
}

function RailButton({
  icon,
  label,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.railButton}>
      <View style={styles.railIcon}>{icon}</View>
      {label ? <Text style={styles.railLabel}>{label}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { width: "100%", backgroundColor: "#050505", overflow: "hidden" },
  mediaUnavailable: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 30,
    backgroundColor: "#111111",
  },
  mediaUnavailableTitle: { color: "#ffffff", fontSize: 18, fontWeight: "900" },
  mediaUnavailableText: { color: "#a1a1aa", fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 6 },
  darkOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "transparent",
    borderBottomWidth: 170,
    borderBottomColor: "rgba(0,0,0,0.32)",
  },
  soundButton: {
    position: "absolute",
    top: 88,
    right: 16,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  pausedBadge: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "48%",
    alignItems: "center",
  },
  pausedText: {
    color: "#fff",
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    fontSize: 13,
    fontWeight: "800",
  },
  studioOverlay: { position: "absolute", maxWidth: "82%" },
  studioOverlayTop: { top: 125 },
  studioOverlayCenter: { top: "45%" },
  studioOverlayBottom: { bottom: 220 },
  studioOverlayText: { fontWeight: "900", textAlign: "center", textShadowColor: "rgba(0,0,0,0.75)", textShadowRadius: 6 },
  studioOverlayBackground: { backgroundColor: "rgba(0,0,0,0.42)", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, overflow: "hidden" },
  pageDots: {
    position: "absolute",
    top: 73,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    gap: 5,
  },
  pageDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.45)" },
  pageDotActive: { width: 16, backgroundColor: "#fff" },
  actionRail: {
    position: "absolute",
    right: 10,
    bottom: 74,
    alignItems: "center",
    gap: 13,
  },
  avatarShell: { width: 52, height: 60, alignItems: "center" },
  avatar: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: "#fff" },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: "#fff",
    backgroundColor: "#1d4ed8",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitials: { color: "#fff", fontWeight: "900", fontSize: 15 },
  followPlus: {
    position: "absolute",
    bottom: 1,
    width: 23,
    height: 23,
    borderRadius: 12,
    backgroundColor: "#ff2d55",
    alignItems: "center",
    justifyContent: "center",
  },
  railButton: { width: 58, alignItems: "center" },
  railIcon: {
    width: 44,
    height: 39,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 5,
  },
  railLabel: { color: "#fff", fontSize: 11, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 5 },
  captionArea: { position: "absolute", left: 15, right: 78, bottom: 78 },
  creatorName: { color: "#fff", fontSize: 16, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 6 },
  caption: { color: "#fff", fontSize: 14, lineHeight: 19, marginTop: 7, fontWeight: "600", textShadowColor: "#000", textShadowRadius: 5 },
  createdAt: { color: "rgba(255,255,255,0.78)", fontSize: 11, fontWeight: "700", marginTop: 7 },
});
