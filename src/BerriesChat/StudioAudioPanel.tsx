import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import React, { useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  addBuiltInStudioAudio,
  extractStudioClipAudio,
  generateStudioTtsTrack,
  importStudioAudioTrack,
  uploadStudioVoiceRecording,
} from "./StudioAudioEngine";
import { STUDIO_BUILT_IN_AUDIO } from "./StudioAudioLibrary";
import type {
  StudioAudioTrack,
  StudioVideoClip,
  StudioVideoTimeline,
} from "./StudioTypes";
import { clampVideoValue, timelineDuration } from "./StudioVideoTimeline";

const TTS_VOICES = ["coral", "nova", "alloy", "sage", "onyx", "shimmer"];
type AudioTab = "library" | "voice" | "tts" | "tracks";
const AUDIO_TABS: Array<{ key: AudioTab; label: string }> = [
  { key: "library", label: "Library" },
  { key: "voice", label: "Voice" },
  { key: "tts", label: "TTS" },
  { key: "tracks", label: "Tracks" },
];

function formatTime(value: number) {
  const safe = Math.max(0, Number(value || 0));
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function audioOutputDuration(track: StudioAudioTrack) {
  return Math.max(
    0.05,
    (track.trimEndSeconds - track.trimStartSeconds) /
      Math.max(0.1, track.playbackRate)
  );
}

export default function StudioAudioPanel({
  projectId,
  timeline,
  selectedClip,
  playheadSeconds,
  onCommit,
  onBusy,
}: {
  projectId: string;
  timeline: StudioVideoTimeline;
  selectedClip: StudioVideoClip | null;
  playheadSeconds: number;
  onCommit: (timeline: StudioVideoTimeline) => void;
  onBusy: (busy: boolean, label?: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(
    timeline.selectedAudioTrackId || timeline.audioTracks[0]?.id || null
  );
  const [audioTab, setAudioTab] = useState<AudioTab>("library");
  const [audioQuery, setAudioQuery] = useState("");
  const [ttsText, setTtsText] = useState("");
  const [ttsVoice, setTtsVoice] = useState("coral");
  const [ttsLanguage, setTtsLanguage] = useState("English");
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 200);
  const selected = useMemo(
    () => timeline.audioTracks.find((track) => track.id === selectedId) || null,
    [selectedId, timeline.audioTracks]
  );
  const libraryItems = useMemo(() => {
    const normalized = audioQuery.trim().toLowerCase();
    if (!normalized) return STUDIO_BUILT_IN_AUDIO;
    return STUDIO_BUILT_IN_AUDIO.filter(
      (item) =>
        item.title.toLowerCase().includes(normalized) ||
        item.kind.toLowerCase().includes(normalized)
    );
  }, [audioQuery]);

  const commitTracks = (
    audioTracks: StudioAudioTrack[],
    nextSelectedId: string | null = selectedId
  ) => {
    setSelectedId(nextSelectedId);
    onCommit({
      ...timeline,
      version: 2,
      audioTracks,
      selectedAudioTrackId: nextSelectedId,
    });
  };

  const addTrack = (track: StudioAudioTrack) => {
    setAudioTab("tracks");
    commitTracks([...timeline.audioTracks, track], track.id);
  };

  const run = async (label: string, action: () => Promise<void>) => {
    try {
      onBusy(true, label);
      await action();
    } catch (error: any) {
      Alert.alert("Studio audio", error?.message || "The audio action failed.");
    } finally {
      onBusy(false);
    }
  };

  const importTrack = (kind: "music" | "sound-effect" | "voiceover") =>
    run(
      kind === "music"
        ? "Adding music…"
        : kind === "voiceover"
          ? "Adding voiceover…"
          : "Adding sound effect…",
      async () => {
      const track = await importStudioAudioTrack({
        projectId,
        kind,
        startSeconds: playheadSeconds,
      });
      if (track) addTrack(track);
    });

  const addLibraryTrack = (itemId: string) => {
    const item = STUDIO_BUILT_IN_AUDIO.find((entry) => entry.id === itemId);
    if (!item) return;
    void run("Adding Studio sound…", async () => {
      addTrack(
        await addBuiltInStudioAudio({
          projectId,
          item,
          startSeconds: playheadSeconds,
        })
      );
    });
  };

  const extract = () => {
    if (!selectedClip) {
      Alert.alert("Extract audio", "Select a video clip first.");
      return;
    }
    const existing = timeline.audioTracks.find(
      (track) => track.kind === "extracted" && track.sourceClipId === selectedClip.id
    );
    if (existing) {
      setSelectedId(existing.id);
      Alert.alert("Extract audio", "This clip already has an extracted audio track.");
      return;
    }
    const track = extractStudioClipAudio(timeline, selectedClip);
    setSelectedId(track.id);
    setAudioTab("tracks");
    onCommit({
      ...timeline,
      version: 2,
      clips: timeline.clips.map((clip) =>
        clip.id === selectedClip.id ? { ...clip, muted: true } : clip
      ),
      audioTracks: [...timeline.audioTracks, track],
      selectedAudioTrackId: track.id,
    });
  };

  const startRecording = async () => {
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Microphone permission",
          "Allow Berries Studio to record a voice track."
        );
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (error: any) {
      Alert.alert("Voice recording", error?.message || "Recording could not start.");
    }
  };

  const stopRecording = async () => {
    const durationMs = Math.max(100, recorderState.durationMillis || 0);
    try {
      await recorder.stop();
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      const uri = recorder.uri;
      if (!uri) throw new Error("The recorded audio file was not created.");
      await run("Uploading voice recording…", async () => {
        addTrack(
          await uploadStudioVoiceRecording({
            projectId,
            uri,
            durationMs,
            startSeconds: playheadSeconds,
          })
        );
      });
    } catch (error: any) {
      Alert.alert(
        "Voice recording",
        error?.message || "The recording could not be saved."
      );
    }
  };

  const createTts = () =>
    run("Generating voice track…", async () => {
      const track = await generateStudioTtsTrack({
        projectId,
        text: ttsText,
        voice: ttsVoice,
        language: ttsLanguage.trim() || "English",
        startSeconds: playheadSeconds,
      });
      addTrack(track);
      setTtsText("");
    });

  const updateSelected = (patch: Partial<StudioAudioTrack>) => {
    if (!selected) return;
    commitTracks(
      timeline.audioTracks.map((track) =>
        track.id === selected.id ? { ...track, ...patch } : track
      ),
      selected.id
    );
  };

  const removeSelected = () => {
    if (!selected) return;
    const remaining = timeline.audioTracks.filter((track) => track.id !== selected.id);
    commitTracks(remaining, remaining[0]?.id || null);
  };

  const projectDuration = timelineDuration(timeline);
  const musicItems = libraryItems.filter((item) => item.kind === "music");
  const effectItems = libraryItems.filter((item) => item.kind === "sound-effect");

  return (
    <View style={styles.panel}>
      <View style={styles.audioHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Audio room</Text>
          <Text style={styles.hint}>
            Music, effects, voiceover and generated speech stay on independent lanes.
          </Text>
        </View>
        <View style={styles.trackCountPill}>
          <Text style={styles.trackCountText}>{timeline.audioTracks.length} tracks</Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.audioTabs}
      >
        {AUDIO_TABS.map((item) => (
          <Pressable
            key={item.key}
            onPress={() => setAudioTab(item.key)}
            style={[styles.audioTab, audioTab === item.key && styles.audioTabSelected]}
          >
            <Text
              style={[
                styles.audioTabText,
                audioTab === item.key && styles.audioTabTextSelected,
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {audioTab === "library" ? (
        <>
          <TextInput
            value={audioQuery}
            onChangeText={setAudioQuery}
            placeholder="Search music or effects"
            placeholderTextColor="#9ca3af"
            style={styles.searchInput}
          />
          <Text style={styles.section}>MUSIC AT {formatTime(playheadSeconds)}</Text>
          <View style={styles.chipRow}>
            {musicItems.length ? (
              musicItems.map((item) => (
                <SmallButton
                  key={item.id}
                  label={item.title}
                  onPress={() => addLibraryTrack(item.id)}
                />
              ))
            ) : (
              <Text style={styles.empty}>No matching music.</Text>
            )}
          </View>
          <Text style={styles.section}>SOUND EFFECTS</Text>
          <View style={styles.chipRow}>
            {effectItems.length ? (
              effectItems.map((item) => (
                <SmallButton
                  key={item.id}
                  label={item.title}
                  onPress={() => addLibraryTrack(item.id)}
                />
              ))
            ) : (
              <Text style={styles.empty}>No matching sound effects.</Text>
            )}
          </View>
          <View style={styles.actionRow}>
            <SmallButton label="Import music file" onPress={() => void importTrack("music")} />
            <SmallButton label="Import sound file" onPress={() => void importTrack("sound-effect")} />
          </View>
        </>
      ) : null}

      {audioTab === "voice" ? (
        <>
          <Text style={styles.section}>VOICEOVER AT {formatTime(playheadSeconds)}</Text>
          <Pressable
            style={[styles.recordButton, recorderState.isRecording && styles.recordButtonActive]}
            onPress={() =>
              void (recorderState.isRecording ? stopRecording() : startRecording())
            }
          >
            <Text style={styles.recordText}>
              {recorderState.isRecording
                ? `Stop recording ${formatTime(recorderState.durationMillis / 1000)}`
                : "Record voiceover"}
            </Text>
            <Text style={styles.recordSubText}>
              Records from the current playhead position.
            </Text>
          </Pressable>
          <View style={styles.actionRow}>
            <SmallButton label="Extract selected clip audio" onPress={extract} />
            <SmallButton label="Import voice file" onPress={() => void importTrack("voiceover")} />
          </View>
        </>
      ) : null}

      {audioTab === "tts" ? (
        <>
          <Text style={styles.section}>TEXT TO SPEECH</Text>
          <TextInput
            value={ttsText}
            onChangeText={setTtsText}
            placeholder="Type narration"
            placeholderTextColor="#9ca3af"
            multiline
            style={[styles.input, styles.ttsInput]}
          />
          <TextInput
            value={ttsLanguage}
            onChangeText={setTtsLanguage}
            placeholder="Language"
            placeholderTextColor="#9ca3af"
            style={styles.input}
          />
          <View style={styles.chipRow}>
            {TTS_VOICES.map((voice) => (
              <SmallButton
                key={voice}
                label={voice}
                selected={ttsVoice === voice}
                onPress={() => setTtsVoice(voice)}
              />
            ))}
          </View>
          <Pressable
            disabled={!ttsText.trim()}
            onPress={() => void createTts()}
            style={[styles.primary, !ttsText.trim() && styles.disabled]}
          >
            <Text style={styles.primaryText}>Generate voice track</Text>
          </Pressable>
        </>
      ) : null}

      {audioTab === "tracks" ? (
        <>
          <Text style={styles.section}>TRACKS</Text>
          {timeline.audioTracks.length ? (
            <View style={styles.trackList}>
              {timeline.audioTracks.map((track) => (
                <Pressable
                  key={track.id}
                  onPress={() => setSelectedId(track.id)}
                  style={[
                    styles.track,
                    track.id === selectedId && styles.trackSelected,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.trackTitle,
                      track.id === selectedId && styles.trackTitleSelected,
                    ]}
                  >
                    {track.title}
                  </Text>
                  <Text
                    style={[
                      styles.trackMeta,
                      track.id === selectedId && styles.trackTitleSelected,
                    ]}
                  >
                    {track.kind} · {formatTime(track.startSeconds)} · {formatTime(audioOutputDuration(track))}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={styles.empty}>No extra audio tracks yet.</Text>
          )}

          {selected ? (
            <View style={styles.editor}>
              <TextInput
                value={selected.title}
                onChangeText={(title) => updateSelected({ title })}
                style={styles.input}
              />
              <AdjustRow
                label="Start"
                value={`${selected.startSeconds.toFixed(1)}s`}
                onMinus={() =>
                  updateSelected({
                    startSeconds: clampVideoValue(
                      selected.startSeconds - 0.1,
                      0,
                      projectDuration
                    ),
                  })
                }
                onPlus={() =>
                  updateSelected({
                    startSeconds: clampVideoValue(
                      selected.startSeconds + 0.1,
                      0,
                      projectDuration
                    ),
                  })
                }
              />
              <AdjustRow
                label="Volume"
                value={`${Math.round(selected.volume * 100)}%`}
                onMinus={() =>
                  updateSelected({ volume: clampVideoValue(selected.volume - 0.05, 0, 1) })
                }
                onPlus={() =>
                  updateSelected({ volume: clampVideoValue(selected.volume + 0.05, 0, 1) })
                }
              />
              <AdjustRow
                label="Fade in"
                value={`${selected.fadeInSeconds.toFixed(1)}s`}
                onMinus={() =>
                  updateSelected({
                    fadeInSeconds: clampVideoValue(selected.fadeInSeconds - 0.1, 0, 5),
                  })
                }
                onPlus={() =>
                  updateSelected({
                    fadeInSeconds: clampVideoValue(selected.fadeInSeconds + 0.1, 0, 5),
                  })
                }
              />
              <AdjustRow
                label="Fade out"
                value={`${selected.fadeOutSeconds.toFixed(1)}s`}
                onMinus={() =>
                  updateSelected({
                    fadeOutSeconds: clampVideoValue(selected.fadeOutSeconds - 0.1, 0, 5),
                  })
                }
                onPlus={() =>
                  updateSelected({
                    fadeOutSeconds: clampVideoValue(selected.fadeOutSeconds + 0.1, 0, 5),
                  })
                }
              />
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Muted</Text>
                <Switch
                  value={selected.muted}
                  onValueChange={(muted) => updateSelected({ muted })}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Loop</Text>
                <Switch
                  value={selected.loop}
                  onValueChange={(loop) => updateSelected({ loop })}
                />
              </View>
              <Pressable onPress={removeSelected} style={styles.deleteButton}>
                <Text style={styles.deleteText}>Delete selected track</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function SmallButton({
  label,
  selected = false,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.smallButton, selected && styles.smallButtonSelected]}
    >
      <Text
        style={[
          styles.smallButtonText,
          selected && styles.smallButtonTextSelected,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function AdjustRow({
  label,
  value,
  onMinus,
  onPlus,
}: {
  label: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
}) {
  return (
    <View style={styles.adjustRow}>
      <Text style={styles.adjustLabel}>{label}</Text>
      <Pressable onPress={onMinus} style={styles.roundButton}>
        <Text style={styles.roundText}>−</Text>
      </Pressable>
      <Text style={styles.adjustValue}>{value}</Text>
      <Pressable onPress={onPlus} style={styles.roundButton}>
        <Text style={styles.roundText}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 10 },
  audioHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  title: { color: "#111827", fontSize: 18, fontWeight: "900" },
  hint: { color: "#6b7280", fontSize: 11, lineHeight: 17 },
  trackCountPill: {
    minHeight: 30,
    borderRadius: 15,
    paddingHorizontal: 10,
    backgroundColor: "#ecfeff",
    alignItems: "center",
    justifyContent: "center",
  },
  trackCountText: { color: "#0e7490", fontSize: 10, fontWeight: "900" },
  audioTabs: { gap: 7, paddingVertical: 2 },
  audioTab: {
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  audioTabSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  audioTabText: { color: "#4b5563", fontSize: 11, fontWeight: "900" },
  audioTabTextSelected: { color: "#ffffff" },
  section: {
    color: "#4b5563",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginTop: 4,
  },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  smallButton: {
    minHeight: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  smallButtonSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  smallButtonText: { color: "#111827", fontSize: 10, fontWeight: "900" },
  smallButtonTextSelected: { color: "#ffffff" },
  input: {
    minHeight: 41,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
    color: "#111827",
    fontWeight: "700",
  },
  searchInput: {
    minHeight: 42,
    borderRadius: 13,
    backgroundColor: "#f3f4f6",
    paddingHorizontal: 12,
    color: "#111827",
    fontWeight: "800",
  },
  ttsInput: { minHeight: 72, textAlignVertical: "top" },
  recordButton: {
    minHeight: 82,
    borderRadius: 16,
    backgroundColor: "#111827",
    paddingHorizontal: 16,
    paddingVertical: 14,
    justifyContent: "center",
    gap: 5,
  },
  recordButtonActive: { backgroundColor: "#dc2626" },
  recordText: { color: "#ffffff", fontSize: 16, fontWeight: "900" },
  recordSubText: { color: "rgba(255,255,255,0.76)", fontSize: 11, fontWeight: "800" },
  primary: {
    height: 43,
    borderRadius: 12,
    backgroundColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#ffffff", fontWeight: "900" },
  disabled: { opacity: 0.35 },
  trackList: { gap: 6 },
  track: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  trackSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  trackTitle: { color: "#111827", fontSize: 11, fontWeight: "900" },
  trackMeta: { color: "#6b7280", fontSize: 9, marginTop: 2 },
  trackTitleSelected: { color: "#ffffff" },
  empty: { color: "#9ca3af", fontSize: 11 },
  editor: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#d1d5db",
    paddingTop: 10,
    gap: 8,
  },
  adjustRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  adjustLabel: { flex: 1, color: "#111827", fontSize: 11, fontWeight: "800" },
  adjustValue: { width: 58, textAlign: "center", color: "#111827", fontSize: 10, fontWeight: "900" },
  roundButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  roundText: { color: "#111827", fontSize: 17, fontWeight: "900" },
  switchRow: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  switchLabel: { color: "#111827", fontSize: 11, fontWeight: "900" },
  deleteButton: {
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#fecaca",
    alignItems: "center",
    justifyContent: "center",
  },
  deleteText: { color: "#b91c1c", fontSize: 11, fontWeight: "900" },
});
