import React, { useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  CAPTION_STYLE_PRESETS,
  generateAutomaticStudioCaptions,
  translateStudioCaptionTrack,
} from "./StudioAudioEngine";
import type {
  StudioCaptionCue,
  StudioCaptionStyle,
  StudioCaptionTrack,
  StudioVideoTimeline,
} from "./StudioTypes";
import { clampVideoValue } from "./StudioVideoTimeline";

const TARGET_LANGUAGES = [
  "English",
  "Traditional Chinese",
  "Spanish",
  "French",
  "Zulu",
  "siSwati",
];

function formatTime(value: number) {
  const safe = Math.max(0, Number(value || 0));
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${minutes}:${String(seconds).padStart(2, "0")}.${tenths}`;
}

export default function StudioCaptionsPanel({
  projectId,
  timeline,
  onCommit,
  onBusy,
}: {
  projectId: string;
  timeline: StudioVideoTimeline;
  onCommit: (timeline: StudioVideoTimeline) => void;
  onBusy: (busy: boolean, label?: string) => void;
}) {
  const [sourceLanguage, setSourceLanguage] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("Traditional Chinese");
  const [selectedId, setSelectedId] = useState<string | null>(
    timeline.selectedCaptionTrackId || timeline.captionTracks[0]?.id || null
  );
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const selected = useMemo(
    () => timeline.captionTracks.find((track) => track.id === selectedId) || null,
    [selectedId, timeline.captionTracks]
  );
  const selectedCue = selected?.cues.find((cue) => cue.id === selectedCueId) || null;

  const commitTracks = (
    captionTracks: StudioCaptionTrack[],
    nextSelectedId: string | null = selectedId
  ) => {
    setSelectedId(nextSelectedId);
    onCommit({
      ...timeline,
      version: 2,
      captionTracks,
      selectedCaptionTrackId: nextSelectedId,
    });
  };

  const run = async (label: string, action: () => Promise<void>) => {
    try {
      onBusy(true, label);
      await action();
    } catch (error: any) {
      Alert.alert("Studio captions", error?.message || "The caption action failed.");
    } finally {
      onBusy(false);
    }
  };

  const generate = () =>
    run("Creating automatic captions…", async () => {
      const track = await generateAutomaticStudioCaptions({
        projectId,
        timeline,
        language: sourceLanguage.trim() || undefined,
      });
      commitTracks([...timeline.captionTracks, track], track.id);
      setSelectedCueId(track.cues[0]?.id || null);
    });

  const translate = () => {
    if (!selected) {
      Alert.alert("Translate captions", "Create or select a caption track first.");
      return;
    }
    void run("Translating captions…", async () => {
      const track = await translateStudioCaptionTrack({
        projectId,
        track: selected,
        targetLanguage: targetLanguage.trim() || "English",
      });
      commitTracks([...timeline.captionTracks, track], track.id);
      setSelectedCueId(track.cues[0]?.id || null);
    });
  };

  const updateTrack = (patch: Partial<StudioCaptionTrack>) => {
    if (!selected) return;
    commitTracks(
      timeline.captionTracks.map((track) =>
        track.id === selected.id ? { ...track, ...patch } : track
      ),
      selected.id
    );
  };

  const updateStyle = (patch: Partial<StudioCaptionStyle>) => {
    if (!selected) return;
    updateTrack({ style: { ...selected.style, ...patch } });
  };

  const applyPreset = (preset: StudioCaptionStyle["preset"]) => {
    if (!selected) return;
    updateStyle({
      preset,
      ...CAPTION_STYLE_PRESETS[preset],
    });
  };

  const updateCue = (patch: Partial<StudioCaptionCue>) => {
    if (!selected || !selectedCue) return;
    updateTrack({
      cues: selected.cues.map((cue) =>
        cue.id === selectedCue.id ? { ...cue, ...patch } : cue
      ),
    });
  };

  const deleteTrack = () => {
    if (!selected) return;
    const remaining = timeline.captionTracks.filter((track) => track.id !== selected.id);
    commitTracks(remaining, remaining[0]?.id || null);
    setSelectedCueId(null);
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Captions</Text>
      <Text style={styles.hint}>
        Generate timed captions from every clip, translate them, then style each language independently.
      </Text>

      <Text style={styles.section}>AUTOMATIC CAPTIONS</Text>
      <TextInput
        value={sourceLanguage}
        onChangeText={setSourceLanguage}
        placeholder="Spoken language (leave blank for auto)"
        placeholderTextColor="#9ca3af"
        style={styles.input}
      />
      <Pressable onPress={() => void generate()} style={styles.primary}>
        <Text style={styles.primaryText}>Generate captions</Text>
      </Pressable>

      <Text style={styles.section}>CAPTION TRACKS · {timeline.captionTracks.length}</Text>
      {timeline.captionTracks.length ? (
        <View style={styles.trackList}>
          {timeline.captionTracks.map((track) => (
            <Pressable
              key={track.id}
              onPress={() => {
                setSelectedId(track.id);
                setSelectedCueId(track.cues[0]?.id || null);
              }}
              style={[styles.track, track.id === selectedId && styles.trackSelected]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.trackTitle,
                  track.id === selectedId && styles.selectedText,
                ]}
              >
                {track.name}
              </Text>
              <Text
                style={[
                  styles.trackMeta,
                  track.id === selectedId && styles.selectedText,
                ]}
              >
                {track.language} · {track.cues.length} lines · {track.source}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text style={styles.empty}>No caption tracks yet.</Text>
      )}

      {selected ? (
        <>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Show this caption track</Text>
            <Switch
              value={selected.visible}
              onValueChange={(visible) => updateTrack({ visible })}
            />
          </View>

          <Text style={styles.section}>TRANSLATE</Text>
          <TextInput
            value={targetLanguage}
            onChangeText={setTargetLanguage}
            placeholder="Target language"
            placeholderTextColor="#9ca3af"
            style={styles.input}
          />
          <View style={styles.chipRow}>
            {TARGET_LANGUAGES.map((language) => (
              <Chip
                key={language}
                label={language}
                selected={targetLanguage === language}
                onPress={() => setTargetLanguage(language)}
              />
            ))}
          </View>
          <Pressable onPress={translate} style={styles.secondary}>
            <Text style={styles.secondaryText}>Create translated track</Text>
          </Pressable>

          <Text style={styles.section}>STYLE</Text>
          <View style={styles.chipRow}>
            {(["classic", "bold", "bubble", "minimal", "karaoke"] as const).map(
              (preset) => (
                <Chip
                  key={preset}
                  label={preset}
                  selected={selected.style.preset === preset}
                  onPress={() => applyPreset(preset)}
                />
              )
            )}
          </View>
          <View style={styles.chipRow}>
            {(["top", "middle", "bottom"] as const).map((position) => (
              <Chip
                key={position}
                label={position}
                selected={selected.style.position === position}
                onPress={() => updateStyle({ position })}
              />
            ))}
          </View>
          <View style={styles.chipRow}>
            {(["left", "center", "right"] as const).map((align) => (
              <Chip
                key={align}
                label={align}
                selected={selected.style.align === align}
                onPress={() => updateStyle({ align })}
              />
            ))}
          </View>
          <View style={styles.colorRow}>
            {[
              ["#ffffff", "White"],
              ["#fde047", "Yellow"],
              ["#86efac", "Green"],
              ["#93c5fd", "Blue"],
              ["#f9a8d4", "Pink"],
            ].map(([color, label]) => (
              <Pressable
                key={color}
                onPress={() => updateStyle({ color })}
                accessibilityLabel={label}
                style={[
                  styles.color,
                  { backgroundColor: color },
                  selected.style.color === color && styles.colorSelected,
                ]}
              />
            ))}
          </View>
          <AdjustRow
            label="Size"
            value={`${Math.round(selected.style.fontSize)}px`}
            onMinus={() =>
              updateStyle({
                fontSize: clampVideoValue(selected.style.fontSize - 2, 14, 60),
              })
            }
            onPlus={() =>
              updateStyle({
                fontSize: clampVideoValue(selected.style.fontSize + 2, 14, 60),
              })
            }
          />
          <AdjustRow
            label="Background"
            value={`${Math.round(selected.style.backgroundOpacity * 100)}%`}
            onMinus={() =>
              updateStyle({
                backgroundOpacity: clampVideoValue(
                  selected.style.backgroundOpacity - 0.1,
                  0,
                  1
                ),
              })
            }
            onPlus={() =>
              updateStyle({
                backgroundOpacity: clampVideoValue(
                  selected.style.backgroundOpacity + 0.1,
                  0,
                  1
                ),
              })
            }
          />
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Uppercase</Text>
            <Switch
              value={selected.style.uppercase}
              onValueChange={(uppercase) => updateStyle({ uppercase })}
            />
          </View>

          <Text style={styles.section}>EDIT LINES</Text>
          <View style={styles.cueList}>
            {selected.cues.slice(0, 100).map((cue) => (
              <Pressable
                key={cue.id}
                onPress={() => setSelectedCueId(cue.id)}
                style={[
                  styles.cue,
                  cue.id === selectedCueId && styles.cueSelected,
                ]}
              >
                <Text style={styles.cueTime}>
                  {formatTime(cue.startSeconds)}–{formatTime(cue.endSeconds)}
                </Text>
                <Text numberOfLines={2} style={styles.cueText}>
                  {cue.text}
                </Text>
              </Pressable>
            ))}
          </View>
          {selectedCue ? (
            <View style={styles.cueEditor}>
              <TextInput
                value={selectedCue.text}
                onChangeText={(text) => updateCue({ text })}
                multiline
                style={[styles.input, styles.cueInput]}
              />
              <AdjustRow
                label="Start"
                value={`${selectedCue.startSeconds.toFixed(1)}s`}
                onMinus={() =>
                  updateCue({
                    startSeconds: Math.max(0, selectedCue.startSeconds - 0.1),
                  })
                }
                onPlus={() =>
                  updateCue({
                    startSeconds: Math.min(
                      selectedCue.endSeconds - 0.05,
                      selectedCue.startSeconds + 0.1
                    ),
                  })
                }
              />
              <AdjustRow
                label="End"
                value={`${selectedCue.endSeconds.toFixed(1)}s`}
                onMinus={() =>
                  updateCue({
                    endSeconds: Math.max(
                      selectedCue.startSeconds + 0.05,
                      selectedCue.endSeconds - 0.1
                    ),
                  })
                }
                onPlus={() =>
                  updateCue({ endSeconds: selectedCue.endSeconds + 0.1 })
                }
              />
            </View>
          ) : null}

          <Pressable onPress={deleteTrack} style={styles.deleteButton}>
            <Text style={styles.deleteText}>Delete selected caption track</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

function Chip({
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
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.selectedText]}>{label}</Text>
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
  title: { color: "#111827", fontSize: 18, fontWeight: "900" },
  hint: { color: "#6b7280", fontSize: 11, lineHeight: 17 },
  section: {
    color: "#4b5563",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginTop: 4,
  },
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
  primary: {
    height: 43,
    borderRadius: 12,
    backgroundColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#ffffff", fontWeight: "900" },
  secondary: {
    height: 41,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: { color: "#111827", fontSize: 11, fontWeight: "900" },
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
  selectedText: { color: "#ffffff" },
  empty: { color: "#9ca3af", fontSize: 11 },
  switchRow: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  switchLabel: { color: "#111827", fontSize: 11, fontWeight: "900" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: {
    minHeight: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  chipSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  chipText: { color: "#111827", fontSize: 10, fontWeight: "900", textTransform: "capitalize" },
  colorRow: { flexDirection: "row", gap: 9 },
  color: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: "#d1d5db" },
  colorSelected: { borderColor: "#111827", borderWidth: 4 },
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
  cueList: { gap: 6 },
  cue: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  cueSelected: { borderColor: "#111827", borderWidth: 2 },
  cueTime: { color: "#6b7280", fontSize: 8, fontWeight: "800" },
  cueText: { color: "#111827", fontSize: 11, fontWeight: "700", marginTop: 2 },
  cueEditor: { gap: 8 },
  cueInput: { minHeight: 66, textAlignVertical: "top" },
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
