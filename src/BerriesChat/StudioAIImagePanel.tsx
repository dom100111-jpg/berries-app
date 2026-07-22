import {
  Eraser,
  Image as ImageIcon,
  Maximize2,
  Palette,
  Sparkles,
  UserRound,
  WandSparkles,
} from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  runStudioAIImage,
  type StudioAIImageAction,
  type StudioAIImagePlacement,
  type StudioAIImageQuality,
  type StudioAIImageResult,
  type StudioAIImageSize,
} from "./StudioAIImageEngine";

const ACTIONS: Array<{
  id: StudioAIImageAction;
  label: string;
  hint: string;
  icon: (color: string) => React.ReactNode;
  needsSource: boolean;
}> = [
  {
    id: "remove-background",
    label: "Remove BG",
    hint: "Isolate the main subject on transparency.",
    icon: (color) => <Eraser size={18} color={color} />,
    needsSource: true,
  },
  {
    id: "remove-object",
    label: "AI Remove",
    hint: "Describe the unwanted person or object.",
    icon: (color) => <WandSparkles size={18} color={color} />,
    needsSource: true,
  },
  {
    id: "replace-background",
    label: "New BG",
    hint: "Replace only the background from your prompt.",
    icon: (color) => <ImageIcon size={18} color={color} />,
    needsSource: true,
  },
  {
    id: "expand",
    label: "AI Expand",
    hint: "Extend the scene into a wider or taller frame.",
    icon: (color) => <Maximize2 size={18} color={color} />,
    needsSource: true,
  },
  {
    id: "avatar",
    label: "AI Avatar",
    hint: "Create a polished avatar from the selected photo.",
    icon: (color) => <UserRound size={18} color={color} />,
    needsSource: true,
  },
  {
    id: "restyle",
    label: "Restyle",
    hint: "Transform the selected photo while preserving its subject.",
    icon: (color) => <Palette size={18} color={color} />,
    needsSource: true,
  },
  {
    id: "retouch",
    label: "AI Retouch",
    hint: "Natural cleanup without changing identity.",
    icon: (color) => <Sparkles size={18} color={color} />,
    needsSource: true,
  },
  {
    id: "generate",
    label: "Generate",
    hint: "Create a new image from text.",
    icon: (color) => <ImageIcon size={18} color={color} />,
    needsSource: false,
  },
];

const STYLE_PRESETS = [
  "Photorealistic",
  "3D character",
  "Anime",
  "Watercolor",
  "Pencil sketch",
  "Cinematic",
  "Clean product",
];

function promptCopy(action: StudioAIImageAction) {
  if (action === "generate") return "Describe the image you want to create";
  if (action === "remove-object") return "Describe exactly what should be removed";
  if (action === "replace-background") return "Describe the new background";
  if (action === "expand") return "Describe what should continue beyond the edges (optional)";
  if (action === "avatar") return "Describe clothing, background or avatar mood (optional)";
  if (action === "restyle") return "Add style details (optional)";
  if (action === "retouch") return "Add retouch instructions (optional)";
  return "No prompt is required";
}

function mustHavePrompt(action: StudioAIImageAction) {
  return ["generate", "remove-object", "replace-background"].includes(action);
}

export default function StudioAIImagePanel({
  projectId,
  sourceLabel,
  hasSource,
  resolveSource,
  aspectRatio,
  onBusy,
  onApply,
}: {
  projectId: string;
  sourceLabel: string;
  hasSource: boolean;
  resolveSource: () => Promise<{
    sourceStoragePath: string;
    sourceUrl: string;
  }>;
  aspectRatio: number;
  onBusy: (busy: boolean, message?: string) => void;
  onApply: (
    result: StudioAIImageResult,
    placement: StudioAIImagePlacement
  ) => void;
}) {
  const [action, setAction] = useState<StudioAIImageAction>("remove-background");
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("Photorealistic");
  const [quality, setQuality] = useState<StudioAIImageQuality>("medium");
  const [size, setSize] = useState<StudioAIImageSize>("1024x1024");
  const [placement, setPlacement] =
    useState<StudioAIImagePlacement>("replace");

  useEffect(() => {
    setSize(
      aspectRatio > 1.12
        ? "1536x1024"
        : aspectRatio < 0.88
          ? "1024x1536"
          : "1024x1024"
    );
  }, [aspectRatio]);

  useEffect(() => {
    setPlacement(action === "generate" ? "layer" : "replace");
    setPrompt("");
  }, [action]);

  const selected = useMemo(
    () => ACTIONS.find((item) => item.id === action) || ACTIONS[0],
    [action]
  );
  const run = async () => {
    if (selected.needsSource && !hasSource) {
      Alert.alert("Select a photo", "Choose a photo layer before using this AI tool.");
      return;
    }
    if (mustHavePrompt(action) && !prompt.trim()) {
      Alert.alert("Add instructions", promptCopy(action));
      return;
    }

    onBusy(true, `${selected.label} is processing…`);
    try {
      const source = selected.needsSource
        ? await resolveSource()
        : { sourceStoragePath: null, sourceUrl: null };
      const result = await runStudioAIImage({
        projectId,
        action,
        prompt,
        style,
        size,
        quality,
        sourceStoragePath: source.sourceStoragePath,
        sourceUrl: source.sourceUrl,
      });
      onApply(result, placement);
    } catch (error: any) {
      Alert.alert(
        "Studio Image AI",
        error?.message || "The image could not be processed."
      );
    } finally {
      onBusy(false);
    }
  };

  return (
    <View style={styles.panel}>
      <View style={styles.headingRow}>
        <View style={styles.headingIcon}>
          <Sparkles size={18} color="#ffffff" />
        </View>
        <View style={styles.headingCopy}>
          <Text style={styles.title}>AI Edit</Text>
          <Text style={styles.hint} numberOfLines={2}>
            Source: {action === "generate" ? "New image" : sourceLabel}
          </Text>
        </View>
      </View>

      <View style={styles.actionGrid}>
        {ACTIONS.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => setAction(item.id)}
            style={[
              styles.actionButton,
              action === item.id && styles.actionButtonSelected,
            ]}
          >
            {item.icon(action === item.id ? "#ffffff" : "#111827")}
            <Text
              style={[
                styles.actionLabel,
                action === item.id && styles.actionLabelSelected,
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.descriptionBox}>
        <Text style={styles.descriptionTitle}>{selected.label}</Text>
        <Text style={styles.descriptionText}>{selected.hint}</Text>
      </View>

      {action !== "remove-background" ? (
        <TextInput
          value={prompt}
          onChangeText={setPrompt}
          placeholder={promptCopy(action)}
          placeholderTextColor="#9ca3af"
          multiline
          maxLength={3500}
          style={styles.input}
        />
      ) : null}

      {action === "avatar" || action === "restyle" ? (
        <>
          <Text style={styles.sectionLabel}>Style</Text>
          <View style={styles.choiceRow}>
            {STYLE_PRESETS.map((item) => (
              <Pressable
                key={item}
                onPress={() => setStyle(item)}
                style={[styles.choice, style === item && styles.choiceSelected]}
              >
                <Text
                  style={[
                    styles.choiceText,
                    style === item && styles.choiceTextSelected,
                  ]}
                >
                  {item}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <Text style={styles.sectionLabel}>Output frame</Text>
      <View style={styles.choiceRow}>
        {(
          [
            ["1024x1024", "Square"],
            ["1024x1536", "Portrait"],
            ["1536x1024", "Landscape"],
          ] as Array<[StudioAIImageSize, string]>
        ).map(([value, label]) => (
          <Pressable
            key={value}
            onPress={() => setSize(value)}
            style={[styles.choice, size === value && styles.choiceSelected]}
          >
            <Text
              style={[
                styles.choiceText,
                size === value && styles.choiceTextSelected,
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.sectionLabel}>Quality</Text>
      <View style={styles.choiceRow}>
        {(["low", "medium", "high"] as StudioAIImageQuality[]).map(
          (value) => (
            <Pressable
              key={value}
              onPress={() => setQuality(value)}
              style={[styles.choice, quality === value && styles.choiceSelected]}
            >
              <Text
                style={[
                  styles.choiceText,
                  quality === value && styles.choiceTextSelected,
                ]}
              >
                {value}
              </Text>
            </Pressable>
          )
        )}
      </View>

      <Text style={styles.sectionLabel}>Place result</Text>
      <View style={styles.choiceRow}>
        <Pressable
          onPress={() => setPlacement("replace")}
          style={[styles.choice, placement === "replace" && styles.choiceSelected]}
        >
          <Text
            style={[
              styles.choiceText,
              placement === "replace" && styles.choiceTextSelected,
            ]}
          >
            Replace selected
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setPlacement("layer")}
          style={[styles.choice, placement === "layer" && styles.choiceSelected]}
        >
          <Text
            style={[
              styles.choiceText,
              placement === "layer" && styles.choiceTextSelected,
            ]}
          >
            New layer
          </Text>
        </Pressable>
      </View>

      <Pressable style={styles.primaryButton} onPress={() => void run()}>
        <Sparkles size={18} color="#ffffff" />
        <Text style={styles.primaryText}>Run {selected.label}</Text>
      </Pressable>
      <Text style={styles.creditNote}>
        AI image processing uses the OpenAI API key stored in Supabase and may consume API credits.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12 },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  headingIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
  },
  headingCopy: { flex: 1 },
  title: { color: "#111827", fontSize: 18, fontWeight: "900" },
  hint: { color: "#6b7280", fontSize: 11, marginTop: 2 },
  actionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actionButton: {
    width: "23%",
    minWidth: 72,
    minHeight: 60,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 4,
  },
  actionButtonSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  actionLabel: { color: "#111827", fontSize: 9, fontWeight: "900", textAlign: "center" },
  actionLabelSelected: { color: "#ffffff" },
  descriptionBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    backgroundColor: "#f8fafc",
    padding: 10,
  },
  descriptionTitle: { color: "#111827", fontWeight: "900", fontSize: 12 },
  descriptionText: { color: "#6b7280", fontSize: 11, lineHeight: 16, marginTop: 2 },
  input: {
    minHeight: 88,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#111827",
    fontWeight: "700",
    textAlignVertical: "top",
  },
  sectionLabel: { color: "#374151", fontSize: 11, fontWeight: "900" },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: {
    minHeight: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  choiceSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  choiceText: { color: "#374151", fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  choiceTextSelected: { color: "#ffffff" },
  primaryButton: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: "#111827",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryText: { color: "#ffffff", fontWeight: "900" },
  creditNote: { color: "#6b7280", fontSize: 10, lineHeight: 15, textAlign: "center" },
});
