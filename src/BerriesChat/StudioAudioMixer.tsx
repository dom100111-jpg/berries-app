import { useAudioPlayer } from "expo-audio";
import React, { useEffect, useMemo, useRef } from "react";
import type { StudioAudioTrack } from "./StudioTypes";

function trackOutputDuration(track: StudioAudioTrack) {
  return Math.max(
    0.05,
    (Number(track.trimEndSeconds || 0) - Number(track.trimStartSeconds || 0)) /
      Math.max(0.1, Number(track.playbackRate || 1))
  );
}

function trackVolumeAtTime(track: StudioAudioTrack, timelineSeconds: number) {
  if (track.muted) return 0;
  const elapsed = Math.max(0, timelineSeconds - track.startSeconds);
  const duration = trackOutputDuration(track);
  const remaining = Math.max(0, duration - elapsed);
  const fadeIn = Math.max(0, Number(track.fadeInSeconds || 0));
  const fadeOut = Math.max(0, Number(track.fadeOutSeconds || 0));
  const inFactor = fadeIn > 0 ? Math.min(1, elapsed / fadeIn) : 1;
  const outFactor = !track.loop && fadeOut > 0 ? Math.min(1, remaining / fadeOut) : 1;
  return Math.max(0, Math.min(1, Number(track.volume || 0) * inFactor * outFactor));
}

export default function StudioAudioMixer({
  tracks,
  playing,
  timelineSeconds,
}: {
  tracks: StudioAudioTrack[];
  playing: boolean;
  timelineSeconds: number;
}) {
  return (
    <>
      {tracks.map((track) => (
        <StudioAudioTrackPlayer
          key={track.id}
          track={track}
          playing={playing}
          timelineSeconds={timelineSeconds}
        />
      ))}
    </>
  );
}

function StudioAudioTrackPlayer({
  track,
  playing,
  timelineSeconds,
}: {
  track: StudioAudioTrack;
  playing: boolean;
  timelineSeconds: number;
}) {
  const player = useAudioPlayer(track.sourceUrl, {
    updateInterval: 250,
    downloadFirst: true,
  });
  const activeRef = useRef(false);
  const outputDuration = useMemo(() => trackOutputDuration(track), [track]);
  const elapsed = timelineSeconds - track.startSeconds;
  const active =
    elapsed >= 0 &&
    (track.loop || elapsed <= outputDuration + 0.08) &&
    track.trimEndSeconds > track.trimStartSeconds;

  useEffect(() => {
    player.loop = Boolean(track.loop);
    player.playbackRate = Math.max(0.25, Math.min(4, Number(track.playbackRate || 1)));
    player.muted = Boolean(track.muted);
    player.volume = trackVolumeAtTime(track, timelineSeconds);
  }, [player, timelineSeconds, track]);

  useEffect(() => {
    if (!active || !playing || track.muted || track.volume <= 0) {
      if (activeRef.current) player.pause();
      activeRef.current = false;
      return;
    }

    const localElapsed = track.loop
      ? ((elapsed % outputDuration) + outputDuration) % outputDuration
      : Math.max(0, Math.min(outputDuration, elapsed));
    const expectedSource = Math.max(
      track.trimStartSeconds,
      Math.min(
        track.trimEndSeconds,
        track.trimStartSeconds + localElapsed * Math.max(0.1, track.playbackRate)
      )
    );
    const currentSource = Number(player.currentTime || 0);
    if (!activeRef.current || Math.abs(currentSource - expectedSource) > 0.32) {
      void player.seekTo(expectedSource);
    }
    player.play();
    activeRef.current = true;
  }, [active, elapsed, outputDuration, player, playing, track]);

  useEffect(
    () => () => {
      player.pause();
    },
    [player]
  );

  return null;
}
