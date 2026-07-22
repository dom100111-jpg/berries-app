import { useVideoPlayer, VideoView } from "expo-video";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type {
  StudioCaptionTrack,
  StudioVideoClip,
  StudioVideoTimeline,
  StudioVideoTransitionType,
} from "./StudioTypes";
import StudioAudioMixer from "./StudioAudioMixer";
import {
  clipOutputDuration,
  clipTimelineOffset,
  sourceTimeToTimelineTime,
  videoClipFilterStyle,
} from "./StudioVideoTimeline";

export type StudioTimelineProgress = {
  clipId: string;
  clipIndex: number;
  sourceSeconds: number;
  clipOutputSeconds: number;
  timelineSeconds: number;
};

export default function StudioVideoTimelinePlayer({
  timeline,
  selectedClipId,
  playing,
  onPlayingChange,
  onSelectClip,
  onProgress,
  height = 340,
  showControls = true,
  mutedOverride,
  borderRadius = 14,
}: {
  timeline: StudioVideoTimeline;
  selectedClipId?: string | null;
  playing: boolean;
  onPlayingChange?: (playing: boolean) => void;
  onSelectClip: (clipId: string) => void;
  onProgress?: (progress: StudioTimelineProgress) => void;
  height?: number;
  showControls?: boolean;
  mutedOverride?: boolean;
  borderRadius?: number;
}) {
  const clips = timeline.clips;
  const selectedIndex = Math.max(
    0,
    clips.findIndex((clip) => clip.id === selectedClipId)
  );
  const clip = clips[selectedIndex] || clips[0];
  const [currentTimelineSeconds, setCurrentTimelineSeconds] = useState(0);
  const [transition, setTransition] = useState<{
    type: StudioVideoTransitionType;
    thumbnailUrl?: string | null;
    direction: 1 | -1;
  } | null>(null);
  const transitionValue = useRef(new Animated.Value(0)).current;

  const goToIndex = (nextIndex: number) => {
    if (!clips.length) return;
    const normalized = (nextIndex + clips.length) % clips.length;
    onSelectClip(clips[normalized].id);
  };

  const advance = () => {
    if (!clip || !clips.length) return;
    const nextIndex = (selectedIndex + 1) % clips.length;
    const next = clips[nextIndex];
    const transitionType =
      selectedIndex < clips.length - 1
        ? clip.transitionAfter?.type || "none"
        : "none";
    const durationMs = Math.max(
      100,
      Math.round(Number(clip.transitionAfter?.durationSeconds || 0.35) * 1000)
    );

    if (transitionType === "none" || clips.length === 1) {
      goToIndex(nextIndex);
      return;
    }

    setTransition({
      type: transitionType,
      thumbnailUrl: next.thumbnailUrl,
      direction: transitionType === "slide-right" ? -1 : 1,
    });
    transitionValue.setValue(0);
    Animated.timing(transitionValue, {
      toValue: 1,
      duration: Math.round(durationMs / 2),
      useNativeDriver: true,
    }).start(() => {
      goToIndex(nextIndex);
      Animated.timing(transitionValue, {
        toValue: 0,
        duration: Math.round(durationMs / 2),
        useNativeDriver: true,
      }).start(() => setTransition(null));
    });
  };

  if (!clip) {
    return (
      <View style={[styles.empty, { height }]}>
        <Text style={styles.emptyTitle}>Add a video clip</Text>
        <Text style={styles.emptyText}>Your timeline is empty.</Text>
      </View>
    );
  }

  const activeTextLayers = timeline.textLayers || [];

  return (
    <View style={[styles.shell, { height, borderRadius, backgroundColor: timeline.canvas.background || "#000" }]}>
      <ClipVideo
        key={`${clip.id}-${clip.trimStartSeconds}-${clip.trimEndSeconds}`}
        clip={clip}
        clipIndex={selectedIndex}
        timeline={timeline}
        playing={playing}
        mutedOverride={mutedOverride}
        onEnd={advance}
        onProgress={(next) => {
          setCurrentTimelineSeconds(next.timelineSeconds);
          onProgress?.(next);
        }}
      />

      <StudioAudioMixer
        tracks={timeline.audioTracks || []}
        playing={playing}
        timelineSeconds={currentTimelineSeconds}
      />

      <TimedTextLayers time={currentTimelineSeconds} layers={activeTextLayers} />
      <TimedCaptions
        time={currentTimelineSeconds}
        tracks={timeline.captionTracks || []}
      />

      {transition ? (
        <TransitionOverlay
          transition={transition}
          value={transitionValue}
        />
      ) : null}

      {showControls ? (
        <Pressable
          onPress={() => onPlayingChange?.(!playing)}
          style={styles.touchLayer}
          accessibilityLabel={playing ? "Pause timeline" : "Play timeline"}
        >
          {!playing ? (
            <View style={styles.playBadge}>
              <Text style={styles.playBadgeText}>▶</Text>
            </View>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

function ClipVideo({
  clip,
  clipIndex,
  timeline,
  playing,
  mutedOverride,
  onEnd,
  onProgress,
}: {
  clip: StudioVideoClip;
  clipIndex: number;
  timeline: StudioVideoTimeline;
  playing: boolean;
  mutedOverride?: boolean;
  onEnd: () => void;
  onProgress?: (progress: StudioTimelineProgress) => void;
}) {
  const endedRef = useRef(false);
  const clipRef = useRef(clip);
  const timelineRef = useRef(timeline);
  const onEndRef = useRef(onEnd);
  const onProgressRef = useRef(onProgress);
  useEffect(() => { clipRef.current = clip; }, [clip]);
  useEffect(() => { timelineRef.current = timeline; }, [timeline]);
  useEffect(() => { onEndRef.current = onEnd; }, [onEnd]);
  useEffect(() => { onProgressRef.current = onProgress; }, [onProgress]);

  const player = useVideoPlayer(clip.sourceUrl, (instance) => {
    instance.loop = false;
    instance.currentTime = clip.trimStartSeconds;
    instance.playbackRate = clip.playbackRate;
    instance.muted = mutedOverride ?? clip.muted;
    instance.volume = clip.volume;
    instance.preservesPitch = true;
  });

  useEffect(() => {
    player.playbackRate = clip.playbackRate;
    player.muted = mutedOverride ?? clip.muted;
    player.volume = clip.volume;
  }, [clip.muted, clip.playbackRate, clip.volume, mutedOverride, player]);

  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [player, playing]);

  useEffect(() => {
    endedRef.current = false;
    player.currentTime = clip.trimStartSeconds;
  }, [clip.id, clip.trimStartSeconds, player]);

  useEffect(() => {
    const timer = setInterval(() => {
      const currentClip = clipRef.current;
      const currentTimeline = timelineRef.current;
      const current = Number(player.currentTime || currentClip.trimStartSeconds);
      if (current < currentClip.trimStartSeconds) {
        player.currentTime = currentClip.trimStartSeconds;
        return;
      }
      const relativeOutput = Math.max(
        0,
        (current - currentClip.trimStartSeconds) / Math.max(0.1, currentClip.playbackRate)
      );
      onProgressRef.current?.({
        clipId: currentClip.id,
        clipIndex,
        sourceSeconds: current,
        clipOutputSeconds: Math.min(relativeOutput, clipOutputDuration(currentClip)),
        timelineSeconds: sourceTimeToTimelineTime(currentTimeline, currentClip, current),
      });
      if (current >= currentClip.trimEndSeconds - 0.035 && !endedRef.current) {
        endedRef.current = true;
        player.pause();
        onEndRef.current();
      }
    }, 90);
    return () => clearInterval(timer);
  }, [clipIndex, player]);

  const rotationScale = clip.rotation === 90 || clip.rotation === 270 ? 1.35 : 1;
  return (
    <View style={[StyleSheet.absoluteFill, { filter: videoClipFilterStyle(clip) } as any]}>
      <VideoView
        player={player}
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              { rotate: `${clip.rotation}deg` },
              { scaleX: clip.flipX ? -rotationScale : rotationScale },
              { scaleY: clip.flipY ? -rotationScale : rotationScale },
            ],
          },
        ]}
        contentFit={clip.fit}
        nativeControls={false}
        allowsFullscreen={false}
        allowsPictureInPicture={false}
      />
      {clip.filter === "warm" ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.warm]} /> : null}
      {clip.filter === "cool" ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.cool]} /> : null}
      {clip.filter === "cinematic" ? (
        <>
          <View pointerEvents="none" style={styles.letterboxTop} />
          <View pointerEvents="none" style={styles.letterboxBottom} />
        </>
      ) : null}
    </View>
  );
}

function TimedTextLayers({
  layers,
  time,
}: {
  layers: StudioVideoTimeline["textLayers"];
  time: number;
}) {
  const visible = layers.filter(
    (layer) => time >= layer.startSeconds && time <= layer.endSeconds && layer.text.trim()
  );
  return (
    <>
      {visible.map((layer) => (
        <View
          key={layer.id}
          pointerEvents="none"
          style={[
            styles.textLayer,
            {
              left: `${Math.max(4, Math.min(96, layer.x * 100))}%`,
              top: `${Math.max(4, Math.min(96, layer.y * 100))}%`,
              backgroundColor: hexWithAlpha(layer.backgroundColor, layer.backgroundOpacity),
            },
          ]}
        >
          <Text
            style={{
              color: layer.color,
              fontSize: layer.fontSize,
              fontWeight: layer.fontWeight,
              textAlign: layer.align,
            }}
          >
            {layer.text}
          </Text>
        </View>
      ))}
    </>
  );
}

function TimedCaptions({
  tracks,
  time,
}: {
  tracks: StudioCaptionTrack[];
  time: number;
}) {
  const visible = tracks
    .filter((track) => track.visible)
    .map((track) => ({
      track,
      cue: track.cues.find(
        (cue) => time >= cue.startSeconds && time <= cue.endSeconds && cue.text.trim()
      ),
    }))
    .filter((entry) => Boolean(entry.cue));

  return (
    <>
      {visible.map(({ track, cue }, index) => {
        if (!cue) return null;
        const style = track.style;
        const verticalStyle =
          style.position === "top"
            ? { top: 24 + index * 42 }
            : style.position === "middle"
              ? { top: 138 + index * 42 }
              : { bottom: 24 + index * 42 };
        return (
          <View
            key={`${track.id}-${cue.id}`}
            pointerEvents="none"
            style={[
              styles.captionLayer,
              verticalStyle,
              {
                alignItems:
                  style.align === "left"
                    ? "flex-start"
                    : style.align === "right"
                      ? "flex-end"
                      : "center",
              },
            ]}
          >
            <View
              style={[
                styles.captionBubble,
                {
                  backgroundColor: hexWithAlpha(
                    style.backgroundColor,
                    style.backgroundOpacity
                  ),
                  borderRadius: style.preset === "bubble" ? 18 : 7,
                },
              ]}
            >
              <Text
                style={{
                  color: style.color,
                  fontSize: style.fontSize,
                  fontWeight: style.fontWeight,
                  textAlign: style.align,
                  fontFamily:
                    style.fontFamily === "serif"
                      ? "Georgia"
                      : style.fontFamily === "mono"
                        ? "Courier"
                        : undefined,
                  textShadowColor:
                    style.outlineWidth > 0 ? style.outlineColor : "transparent",
                  textShadowOffset: { width: 0, height: 0 },
                  textShadowRadius: style.outlineWidth * 1.4,
                }}
              >
                {style.uppercase ? cue.text.toUpperCase() : cue.text}
              </Text>
            </View>
          </View>
        );
      })}
    </>
  );
}

function hexWithAlpha(hex: string, opacity: number) {
  const clean = String(hex || "#000000").replace("#", "");
  const normalized = clean.length === 3
    ? clean.split("").map((value) => `${value}${value}`).join("")
    : clean.padEnd(6, "0").slice(0, 6);
  const alpha = Math.round(Math.max(0, Math.min(1, opacity)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `#${normalized}${alpha}`;
}

function TransitionOverlay({
  transition,
  value,
}: {
  transition: {
    type: StudioVideoTransitionType;
    thumbnailUrl?: string | null;
    direction: 1 | -1;
  };
  value: Animated.Value;
}) {
  if (transition.type === "fade") {
    return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.black, { opacity: value }]} />;
  }
  const translateX = value.interpolate({
    inputRange: [0, 1],
    outputRange: [transition.direction * 360, 0],
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          opacity: transition.type === "dissolve" ? value : 1,
          transform: transition.type.startsWith("slide") ? [{ translateX }] : [],
          backgroundColor: "#050505",
        },
      ]}
    >
      {transition.thumbnailUrl ? (
        <Animated.Image source={{ uri: transition.thumbnailUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shell: { width: "100%", overflow: "hidden", borderRadius: 14 },
  empty: { backgroundColor: "#111", alignItems: "center", justifyContent: "center" },
  emptyTitle: { color: "#fff", fontSize: 18, fontWeight: "900" },
  emptyText: { color: "#a1a1aa", marginTop: 5 },
  touchLayer: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  playBadge: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "rgba(0,0,0,0.58)",
    alignItems: "center",
    justifyContent: "center",
  },
  playBadgeText: { color: "#fff", fontSize: 28, marginLeft: 4 },
  warm: { backgroundColor: "rgba(255,126,35,0.10)" },
  cool: { backgroundColor: "rgba(45,126,255,0.10)" },
  letterboxTop: { position: "absolute", top: 0, left: 0, right: 0, height: "7%", backgroundColor: "#000" },
  letterboxBottom: { position: "absolute", bottom: 0, left: 0, right: 0, height: "7%", backgroundColor: "#000" },
  textLayer: {
    position: "absolute",
    maxWidth: "82%",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    transform: [{ translateX: -50 }, { translateY: -20 }],
  },
  captionLayer: {
    position: "absolute",
    left: "6%",
    right: "6%",
  },
  captionBubble: {
    maxWidth: "100%",
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  black: { backgroundColor: "#000" },
});
