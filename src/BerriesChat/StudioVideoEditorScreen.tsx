import * as ImagePicker from "expo-image-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import { router } from "expo-router";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Copy,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Gauge,
  LayoutTemplate,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Scissors,
  Send,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  Type,
  Undo2,
  Volume2,
  VolumeX,
  Download,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  publishStudioProject,
  saveStudioProject,
  loadStudioProject,
  uploadStudioVideoClip,
  videoProjectNeedsFinalRender,
} from "./StudioEngine";
import StudioVideoTimelinePlayer, {
  type StudioTimelineProgress,
} from "./StudioVideoTimelinePlayer";
import StudioAudioPanel from "./StudioAudioPanel";
import StudioCaptionsPanel from "./StudioCaptionsPanel";
import StudioExportPanel from "./StudioExportPanel";
import { DEFAULT_VIDEO_EXPORT_SETTINGS } from "./StudioRenderEngine";
import { safeChatBack } from "./ChatNavigation";
import type {
  StudioCreateAsset,
  StudioEditManifest,
  StudioProject,
  StudioVideoClip,
  StudioVideoFilterId,
  StudioVideoTextLayer,
  StudioVideoExportSettings,
  StudioVideoTimeline,
  StudioVideoTransitionType,
} from "./StudioTypes";
import {
  clipOutputDuration,
  clipSourceDurationSeconds,
  clampVideoValue,
  createVideoClipId,
  duplicateTimelineClip,
  moveTimelineClip,
  normalizeVideoTimeline,
  removeTimelineClip,
  splitTimelineClip,
  timelineDuration,
} from "./StudioVideoTimeline";

type Tool =
  | "clips"
  | "trim"
  | "speed"
  | "transform"
  | "filter"
  | "transition"
  | "audio"
  | "captions"
  | "text"
  | "canvas"
  | "export"
  | "post";

function inferMime(asset: ImagePicker.ImagePickerAsset) {
  if (asset.mimeType) return asset.mimeType;
  return asset.uri.toLowerCase().endsWith(".mov")
    ? "video/quicktime"
    : "video/mp4";
}

async function toStudioAsset(
  asset: ImagePicker.ImagePickerAsset
): Promise<StudioCreateAsset> {
  let thumbnailUri: string | null = null;
  try {
    thumbnailUri = (
      await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 500 })
    ).uri;
  } catch {
    thumbnailUri = null;
  }
  return {
    uri: asset.uri,
    type: "video",
    mimeType: inferMime(asset),
    fileName: asset.fileName || `berries-clip-${Date.now()}`,
    width: asset.width || null,
    height: asset.height || null,
    durationMs:
      asset.duration == null
        ? null
        : Math.max(0, Math.round(Number(asset.duration))),
    thumbnailUri,
  };
}

function formatTime(value: number) {
  const safe = Math.max(0, Number(value || 0));
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${minutes}:${String(seconds).padStart(2, "0")}.${tenths}`;
}

function timelineManifest(
  manifest: StudioEditManifest,
  timeline: StudioVideoTimeline,
  exportSettings: StudioVideoExportSettings,
  useRenderedFile = false
): StudioEditManifest {
  const previousExport = manifest.export;
  return {
    ...manifest,
    version: 4,
    aspectRatio: timeline.canvas.aspectRatio,
    canvas: {
      ...(manifest.canvas || {
        fit: "contain",
        background: "#000000",
        aspectRatio: timeline.canvas.aspectRatio,
      }),
      aspectRatio: timeline.canvas.aspectRatio,
      background: timeline.canvas.background,
    },
    videoTimeline: timeline,
    export: {
      ...(previousExport || {}),
      settings: exportSettings,
      lastJobId: useRenderedFile ? previousExport?.lastJobId || null : null,
      lastRenderedAt: useRenderedFile ? previousExport?.lastRenderedAt || null : null,
      useRenderedFile,
    },
  };
}

export default function StudioVideoEditorScreen({
  initialProject,
}: {
  initialProject: StudioProject;
}) {
  const [project, setProject] = useState(initialProject);
  const [manifest, setManifest] = useState<StudioEditManifest>(() => ({
    ...initialProject.edit_manifest,
    version: 4,
  }));
  const [timeline, setTimeline] = useState<StudioVideoTimeline>(() =>
    normalizeVideoTimeline(initialProject)
  );
  const [tool, setTool] = useState<Tool>("clips");
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState<StudioTimelineProgress | null>(null);
  const [caption, setCaption] = useState("");
  const [visibility, setVisibility] = useState<"public" | "followers">("public");
  const [allowComments, setAllowComments] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyText, setBusyText] = useState("");
  const [undoStack, setUndoStack] = useState<StudioVideoTimeline[]>([]);
  const [redoStack, setRedoStack] = useState<StudioVideoTimeline[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [exportSettings, setExportSettings] = useState<StudioVideoExportSettings>(() =>
    initialProject.edit_manifest.export?.settings || DEFAULT_VIDEO_EXPORT_SETTINGS
  );
  const autosaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedClip = useMemo(
    () =>
      timeline.clips.find((clip) => clip.id === timeline.selectedClipId) ||
      timeline.clips[0],
    [timeline]
  );
  const selectedClipIndex = Math.max(
    0,
    timeline.clips.findIndex((clip) => clip.id === selectedClip?.id)
  );
  const duration = timelineDuration(timeline);
  const selectedText = timeline.textLayers.find(
    (layer) => layer.id === selectedTextId
  );
  const isAutoCutProject = useMemo(() => {
    const templateId = String(
      manifest.templateId || project.edit_manifest.templateId || ""
    ).toLowerCase();
    return templateId.includes("autocut") || project.title.toLowerCase().includes("autocut");
  }, [manifest.templateId, project.edit_manifest.templateId, project.title]);

  useEffect(
    () => () => {
      if (autosaveRef.current) clearTimeout(autosaveRef.current);
    },
    []
  );

  const saveTimeline = useCallback(
    (next: StudioVideoTimeline, showError = false) => {
      setTimeline(next);
      const nextManifest = timelineManifest(manifest, next, exportSettings);
      setManifest(nextManifest);
      if (autosaveRef.current) clearTimeout(autosaveRef.current);
      autosaveRef.current = setTimeout(() => {
        void saveStudioProject(project.id, {
          title: project.title,
          edit_manifest: nextManifest,
          thumbnail_url: next.clips[0]?.thumbnailUrl || project.thumbnail_url,
        })
          .then((saved) => setProject(saved))
          .catch((error: any) => {
            if (showError) {
              Alert.alert(
                "Save",
                error?.message || "Could not save the video timeline."
              );
            }
          });
      }, 650);
    },
    [exportSettings, manifest, project]
  );

  const commit = useCallback(
    (next: StudioVideoTimeline) => {
      setUndoStack((current) => [...current.slice(-39), timeline]);
      setRedoStack([]);
      saveTimeline(next);
    },
    [saveTimeline, timeline]
  );

  const updateClip = (patch: Partial<StudioVideoClip>) => {
    if (!selectedClip) return;
    commit({
      ...timeline,
      clips: timeline.clips.map((clip) =>
        clip.id === selectedClip.id ? { ...clip, ...patch } : clip
      ),
    });
  };

  const undo = () => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous) return;
    setUndoStack((current) => current.slice(0, -1));
    setRedoStack((current) => [timeline, ...current].slice(0, 40));
    saveTimeline(previous);
  };

  const redo = () => {
    const next = redoStack[0];
    if (!next) return;
    setRedoStack((current) => current.slice(1));
    setUndoStack((current) => [...current.slice(-39), timeline]);
    saveTimeline(next);
  };

  const selectClip = (clipId: string) => {
    saveTimeline({ ...timeline, selectedClipId: clipId });
    setProgress(null);
  };

  const addClips = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Photos permission", "Allow Berries to add videos to this timeline.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsMultipleSelection: true,
        selectionLimit: 20,
        quality: 1,
        videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
      });
      if (result.canceled || !result.assets.length) return;

      setBusy(true);
      const uploaded: StudioVideoClip[] = [];
      for (let index = 0; index < result.assets.length; index += 1) {
        setBusyText(`Uploading clip ${index + 1} of ${result.assets.length}…`);
        uploaded.push(await uploadStudioVideoClip(project.id, await toStudioAsset(result.assets[index])));
      }
      const next = {
        ...timeline,
        clips: [...timeline.clips, ...uploaded],
        selectedClipId: uploaded[0]?.id || timeline.selectedClipId,
      };
      commit(next);
      setTool("clips");
    } catch (error: any) {
      Alert.alert("Add clips", error?.message || "Could not open or add these videos.");
    } finally {
      setBusy(false);
      setBusyText("");
    }
  };

  const split = () => {
    if (!selectedClip || progress?.clipId !== selectedClip.id) {
      Alert.alert("Split clip", "Play or scrub inside the selected clip first.");
      return;
    }
    const next = splitTimelineClip(
      timeline,
      selectedClip.id,
      progress.sourceSeconds
    );
    if (next === timeline) {
      Alert.alert("Split clip", "Move the playhead farther from the clip edges.");
      return;
    }
    commit(next);
  };

  const remove = () => {
    if (!selectedClip) return;
    if (timeline.clips.length <= 1) {
      Alert.alert("Timeline", "A video project must keep at least one clip.");
      return;
    }
    Alert.alert("Delete clip?", "This removes the clip from the timeline.", [
      { text: "Keep", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => commit(removeTimelineClip(timeline, selectedClip.id)),
      },
    ]);
  };

  const saveNow = async () => {
    try {
      setBusy(true);
      setBusyText("Saving timeline…");
      const nextManifest = timelineManifest(manifest, timeline, exportSettings);
      const saved = await saveStudioProject(project.id, {
        title: project.title.trim() || "Video project",
        edit_manifest: nextManifest,
        thumbnail_url: timeline.clips[0]?.thumbnailUrl || project.thumbnail_url,
      });
      setProject(saved);
      setManifest(nextManifest);
      Alert.alert("Saved", "Your multi-clip timeline is saved.");
    } catch (error: any) {
      Alert.alert("Save", error?.message || "Could not save this timeline.");
    } finally {
      setBusy(false);
      setBusyText("");
    }
  };

  const prepareRender = useCallback(async () => {
    const nextManifest = timelineManifest(manifest, timeline, exportSettings);
    const saved = await saveStudioProject(project.id, {
      title: project.title.trim() || "Video project",
      edit_manifest: nextManifest,
      thumbnail_url: timeline.clips[0]?.thumbnailUrl || project.thumbnail_url,
    });
    setProject(saved);
    setManifest(nextManifest);
    return saved;
  }, [exportSettings, manifest, project, timeline]);

  const refreshRenderedProject = useCallback(async () => {
    const refreshed = await loadStudioProject(project.id);
    setProject(refreshed);
    setManifest(refreshed.edit_manifest);
    setExportSettings(
      refreshed.edit_manifest.export?.settings || DEFAULT_VIDEO_EXPORT_SETTINGS
    );
  }, [project.id]);

  const publish = async () => {
    try {
      setBusy(true);
      setBusyText("Publishing timeline…");
      const hasRenderedFile = Boolean(
        manifest.export?.useRenderedFile && project.rendered_url
      );
      const nextManifest = timelineManifest(
        manifest,
        timeline,
        exportSettings,
        hasRenderedFile
      );
      if (videoProjectNeedsFinalRender(project, nextManifest)) {
        setTool("export");
        Alert.alert(
          "Render final MP4",
          "This timeline has edits, audio, captions or layout changes. Render the final MP4 in Export before publishing."
        );
        return;
      }
      const postId = await publishStudioProject({
        project,
        manifest: nextManifest,
        caption,
        visibility,
        allowComments,
      });
      Alert.alert("Published", "Your multi-clip video is on Berries Stream.", [
        { text: "Keep editing", style: "cancel" },
        {
          text: "View post",
          onPress: () =>
            router.replace({
              pathname: "/chat/stream" as any,
              params: { postId },
            }),
        },
      ]);
    } catch (error: any) {
      Alert.alert(
        "Publish",
        error?.message || "Could not publish this video."
      );
    } finally {
      setBusy(false);
      setBusyText("");
    }
  };

  const addText = () => {
    const start = clampVideoValue(progress?.timelineSeconds || 0, 0, duration);
    const layer: StudioVideoTextLayer = {
      id: createVideoClipId("text"),
      text: "Your text",
      startSeconds: start,
      endSeconds: Math.min(duration, start + Math.min(3, Math.max(1, duration - start))),
      x: 0.5,
      y: 0.82,
      color: "#ffffff",
      backgroundColor: "#000000",
      backgroundOpacity: 0.45,
      fontSize: 28,
      fontWeight: "bold",
      align: "center",
    };
    setSelectedTextId(layer.id);
    commit({ ...timeline, textLayers: [...timeline.textLayers, layer] });
  };

  const updateText = (patch: Partial<StudioVideoTextLayer>) => {
    if (!selectedText) return;
    commit({
      ...timeline,
      textLayers: timeline.textLayers.map((layer) =>
        layer.id === selectedText.id ? { ...layer, ...patch } : layer
      ),
    });
  };

  const deleteText = () => {
    if (!selectedText) return;
    commit({
      ...timeline,
      textLayers: timeline.textLayers.filter(
        (layer) => layer.id !== selectedText.id
      ),
    });
    setSelectedTextId(null);
  };

  const tools: Array<{ key: Tool; label: string; icon: React.ReactNode }> = [
    { key: "clips", label: "Clips", icon: <Film size={19} color="#fff" /> },
    { key: "trim", label: "Trim", icon: <Scissors size={19} color="#fff" /> },
    { key: "speed", label: "Speed", icon: <Gauge size={19} color="#fff" /> },
    { key: "transform", label: "Transform", icon: <RotateCw size={19} color="#fff" /> },
    { key: "filter", label: "Filters", icon: <SlidersHorizontal size={19} color="#fff" /> },
    { key: "transition", label: "Transition", icon: <Shuffle size={19} color="#fff" /> },
    { key: "audio", label: "Audio", icon: <Volume2 size={19} color="#fff" /> },
    { key: "captions", label: "Captions", icon: <Type size={19} color="#fff" /> },
    { key: "text", label: "Text", icon: <Type size={19} color="#fff" /> },
    { key: "canvas", label: "Canvas", icon: <LayoutTemplate size={19} color="#fff" /> },
    { key: "export", label: "Export", icon: <Download size={19} color="#fff" /> },
    { key: "post", label: "Post", icon: <Send size={19} color="#fff" /> },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Pressable onPress={() => safeChatBack("/chat/create-post")} style={styles.headerButton}>
            <ArrowLeft size={21} color="#fff" />
          </Pressable>
          <TextInput
            value={project.title}
            onChangeText={(title) => setProject((current) => ({ ...current, title }))}
            style={styles.titleInput}
            placeholder="Video project"
            placeholderTextColor="#71717a"
          />
          <Pressable disabled={!undoStack.length} onPress={undo} style={styles.headerButton}>
            <Undo2 size={18} color={undoStack.length ? "#fff" : "#52525b"} />
          </Pressable>
          <Pressable disabled={!redoStack.length} onPress={redo} style={styles.headerButton}>
            <Redo2 size={18} color={redoStack.length ? "#fff" : "#52525b"} />
          </Pressable>
          <Pressable onPress={() => void saveNow()} style={styles.saveButton}>
            <Save size={17} color="#111827" />
            <Text style={styles.saveText}>Save</Text>
          </Pressable>
        </View>

        <View style={styles.previewArea}>
          <StudioVideoTimelinePlayer
            timeline={timeline}
            selectedClipId={timeline.selectedClipId}
            playing={playing}
            onPlayingChange={setPlaying}
            onSelectClip={selectClip}
            onProgress={setProgress}
            height={330}
          />
        </View>

        <View style={styles.transport}>
          <Pressable onPress={() => setPlaying((current) => !current)} style={styles.transportButton}>
            {playing ? <Pause size={19} color="#fff" /> : <Play size={19} color="#fff" />}
          </Pressable>
          <Text style={styles.transportTime}>
            {formatTime(progress?.timelineSeconds || 0)} / {formatTime(duration)}
          </Text>
          <Pressable onPress={split} style={styles.splitButton}>
            <Scissors size={17} color="#fff" />
            <Text style={styles.splitText}>Split</Text>
          </Pressable>
        </View>

        {isAutoCutProject ? (
          <AutoCutStrip
            onAddClips={() => void addClips()}
            onOpenTool={setTool}
          />
        ) : null}

        <TimelineStrip
          timeline={timeline}
          selectedClipId={selectedClip?.id || ""}
          progress={progress}
          onSelect={selectClip}
          onAdd={() => void addClips()}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tools}
        >
          {tools.map((item) => (
            <Pressable
              key={item.key}
              onPress={() => setTool(item.key)}
              style={[styles.tool, tool === item.key && styles.toolSelected]}
            >
              {item.icon}
              <Text style={styles.toolText}>{item.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <ScrollView
          style={styles.panelScroll}
          contentContainerStyle={styles.panelContent}
          keyboardShouldPersistTaps="handled"
        >
          {tool === "clips" && selectedClip ? (
            <ClipsPanel
              clip={selectedClip}
              index={selectedClipIndex}
              total={timeline.clips.length}
              onAdd={() => void addClips()}
              onDuplicate={() => commit(duplicateTimelineClip(timeline, selectedClip.id))}
              onDelete={remove}
              onMoveLeft={() => commit(moveTimelineClip(timeline, selectedClip.id, -1))}
              onMoveRight={() => commit(moveTimelineClip(timeline, selectedClip.id, 1))}
            />
          ) : null}

          {tool === "trim" && selectedClip ? (
            <TrimPanel clip={selectedClip} onChange={updateClip} />
          ) : null}

          {tool === "speed" && selectedClip ? (
            <SpeedPanel clip={selectedClip} onChange={updateClip} />
          ) : null}

          {tool === "transform" && selectedClip ? (
            <TransformPanel clip={selectedClip} onChange={updateClip} />
          ) : null}

          {tool === "filter" && selectedClip ? (
            <FilterPanel clip={selectedClip} onChange={updateClip} />
          ) : null}

          {tool === "transition" && selectedClip ? (
            <TransitionPanel clip={selectedClip} onChange={updateClip} />
          ) : null}

          {tool === "audio" ? (
            <StudioAudioPanel
              projectId={project.id}
              timeline={timeline}
              selectedClip={selectedClip || null}
              playheadSeconds={progress?.timelineSeconds || 0}
              onCommit={commit}
              onBusy={(nextBusy, label) => {
                setBusy(nextBusy);
                setBusyText(nextBusy ? label || "Working…" : "");
              }}
            />
          ) : null}

          {tool === "captions" ? (
            <StudioCaptionsPanel
              projectId={project.id}
              timeline={timeline}
              onCommit={commit}
              onBusy={(nextBusy, label) => {
                setBusy(nextBusy);
                setBusyText(nextBusy ? label || "Working…" : "");
              }}
            />
          ) : null}

          {tool === "text" ? (
            <TextPanel
              timeline={timeline}
              selected={selectedText || null}
              selectedId={selectedTextId}
              onSelect={setSelectedTextId}
              onAdd={addText}
              onChange={updateText}
              onDelete={deleteText}
            />
          ) : null}

          {tool === "canvas" ? (
            <CanvasPanel
              timeline={timeline}
              onChange={(patch) =>
                commit({ ...timeline, canvas: { ...timeline.canvas, ...patch } })
              }
            />
          ) : null}

          {tool === "export" ? (
            <StudioExportPanel
              project={project}
              timeline={timeline}
              settings={exportSettings}
              onSettingsChange={(next) => {
                setExportSettings(next);
                const nextManifest = timelineManifest(manifest, timeline, next);
                setManifest(nextManifest);
                void saveStudioProject(project.id, { edit_manifest: nextManifest }).catch(() => undefined);
              }}
              onPrepareRender={prepareRender}
              onProjectRendered={refreshRenderedProject}
            />
          ) : null}

          {tool === "post" ? (
            <PostPanel
              caption={caption}
              onCaption={setCaption}
              visibility={visibility}
              onVisibility={setVisibility}
              allowComments={allowComments}
              onAllowComments={setAllowComments}
              onPublish={() => void publish()}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      {busy ? (
        <View style={styles.blocker}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.blockerText}>{busyText || "Working…"}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function AutoCutStrip({
  onAddClips,
  onOpenTool,
}: {
  onAddClips: () => void;
  onOpenTool: (tool: Tool) => void;
}) {
  const actions: Array<{
    label: string;
    hint: string;
    icon: React.ReactNode;
    onPress: () => void;
  }> = [
    {
      label: "Clips",
      hint: "Add or reorder",
      icon: <Plus size={18} color="#111827" />,
      onPress: onAddClips,
    },
    {
      label: "Music",
      hint: "Library and voice",
      icon: <Volume2 size={18} color="#111827" />,
      onPress: () => onOpenTool("audio"),
    },
    {
      label: "Captions",
      hint: "Auto or manual",
      icon: <Type size={18} color="#111827" />,
      onPress: () => onOpenTool("captions"),
    },
    {
      label: "Effects",
      hint: "Filters and color",
      icon: <SlidersHorizontal size={18} color="#111827" />,
      onPress: () => onOpenTool("filter"),
    },
    {
      label: "Export",
      hint: "Quality settings",
      icon: <Download size={18} color="#111827" />,
      onPress: () => onOpenTool("export"),
    },
    {
      label: "Post",
      hint: "Stream publish",
      icon: <Send size={18} color="#111827" />,
      onPress: () => onOpenTool("post"),
    },
  ];

  return (
    <View style={styles.autoCutStrip}>
      <View style={styles.autoCutHeader}>
        <Text style={styles.autoCutTitle}>AutoCut room</Text>
        <Text style={styles.autoCutHint}>Build a Stream-ready video without leaving Studio.</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.autoCutActions}
      >
        {actions.map((action) => (
          <Pressable key={action.label} onPress={action.onPress} style={styles.autoCutAction}>
            <View style={styles.autoCutIcon}>{action.icon}</View>
            <Text style={styles.autoCutActionText}>{action.label}</Text>
            <Text style={styles.autoCutActionHint} numberOfLines={1}>
              {action.hint}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function TimelineStrip({
  timeline,
  selectedClipId,
  progress,
  onSelect,
  onAdd,
}: {
  timeline: StudioVideoTimeline;
  selectedClipId: string;
  progress: StudioTimelineProgress | null;
  onSelect: (clipId: string) => void;
  onAdd: () => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.timelineScroll}
      contentContainerStyle={styles.timelineContent}
    >
      {timeline.clips.map((clip, index) => {
        const width = Math.max(88, Math.min(220, clipOutputDuration(clip) * 32));
        const selected = clip.id === selectedClipId;
        const localProgress =
          progress?.clipId === clip.id
            ? clampVideoValue(
                progress.clipOutputSeconds / Math.max(clipOutputDuration(clip), 0.01),
                0,
                1
              )
            : 0;
        return (
          <Pressable
            key={clip.id}
            onPress={() => onSelect(clip.id)}
            style={[
              styles.timelineClip,
              { width },
              selected && styles.timelineClipSelected,
            ]}
          >
            {clip.thumbnailUrl ? (
              <Image source={{ uri: clip.thumbnailUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : (
              <View style={styles.timelineFallback}>
                <Film size={24} color="#d4d4d8" />
              </View>
            )}
            <View style={styles.timelineShade} />
            <Text style={styles.timelineIndex}>{index + 1}</Text>
            <Text style={styles.timelineDuration}>{formatTime(clipOutputDuration(clip))}</Text>
            {selected ? (
              <View style={[styles.timelineProgress, { width: `${localProgress * 100}%` }]} />
            ) : null}
          </Pressable>
        );
      })}
      <Pressable onPress={onAdd} style={styles.addClipCard}>
        <Plus size={25} color="#fff" />
        <Text style={styles.addClipText}>Add</Text>
      </Pressable>
    </ScrollView>
  );
}

function ClipsPanel({
  clip,
  index,
  total,
  onAdd,
  onDuplicate,
  onDelete,
  onMoveLeft,
  onMoveRight,
}: {
  clip: StudioVideoClip;
  index: number;
  total: number;
  onAdd: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMoveLeft: () => void;
  onMoveRight: () => void;
}) {
  return (
    <Panel title={`Clip ${index + 1} of ${total}`} hint={`${formatTime(clipOutputDuration(clip))} after trim and speed`}>
      <View style={styles.actionGrid}>
        <Action icon={<Plus size={18} color="#111827" />} label="Add clips" onPress={onAdd} />
        <Action icon={<Copy size={18} color="#111827" />} label="Duplicate" onPress={onDuplicate} />
        <Action icon={<ChevronLeft size={18} color="#111827" />} label="Move left" onPress={onMoveLeft} disabled={index === 0} />
        <Action icon={<ChevronRight size={18} color="#111827" />} label="Move right" onPress={onMoveRight} disabled={index === total - 1} />
        <Action icon={<Trash2 size={18} color="#b91c1c" />} label="Delete" onPress={onDelete} danger />
      </View>
    </Panel>
  );
}

function TrimPanel({
  clip,
  onChange,
}: {
  clip: StudioVideoClip;
  onChange: (patch: Partial<StudioVideoClip>) => void;
}) {
  return (
    <Panel
      title="Trim clip"
      hint={`${formatTime(clip.trimStartSeconds)} – ${formatTime(clip.trimEndSeconds)} · ${formatTime(clipOutputDuration(clip))} output`}
    >
      <TrimRangeBar clip={clip} onChange={onChange} />
      <View style={styles.stepRow}>
        <Step label="Start −0.1" onPress={() => onChange({ trimStartSeconds: Math.max(0, clip.trimStartSeconds - 0.1) })} />
        <Step label="Start +0.1" onPress={() => onChange({ trimStartSeconds: Math.min(clip.trimEndSeconds - 0.25, clip.trimStartSeconds + 0.1) })} />
        <Step label="End −0.1" onPress={() => onChange({ trimEndSeconds: Math.max(clip.trimStartSeconds + 0.25, clip.trimEndSeconds - 0.1) })} />
        <Step label="End +0.1" onPress={() => onChange({ trimEndSeconds: Math.min(clipSourceDurationSeconds(clip), clip.trimEndSeconds + 0.1) })} />
      </View>
    </Panel>
  );
}

function TrimRangeBar({
  clip,
  onChange,
}: {
  clip: StudioVideoClip;
  onChange: (patch: Partial<StudioVideoClip>) => void;
}) {
  const [width, setWidth] = useState(1);
  const sourceDuration = clipSourceDurationSeconds(clip);
  const startRef = useRef(clip.trimStartSeconds);
  const endRef = useRef(clip.trimEndSeconds);
  useEffect(() => {
    startRef.current = clip.trimStartSeconds;
    endRef.current = clip.trimEndSeconds;
  }, [clip.trimEndSeconds, clip.trimStartSeconds]);

  const leftResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startRef.current = clip.trimStartSeconds;
        },
        onPanResponderMove: (_, gesture) => {
          const next = clampVideoValue(
            startRef.current + (gesture.dx / width) * sourceDuration,
            0,
            clip.trimEndSeconds - 0.25
          );
          onChange({ trimStartSeconds: next });
        },
      }),
    [clip.trimEndSeconds, clip.trimStartSeconds, onChange, sourceDuration, width]
  );
  const rightResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          endRef.current = clip.trimEndSeconds;
        },
        onPanResponderMove: (_, gesture) => {
          const next = clampVideoValue(
            endRef.current + (gesture.dx / width) * sourceDuration,
            clip.trimStartSeconds + 0.25,
            sourceDuration
          );
          onChange({ trimEndSeconds: next });
        },
      }),
    [clip.trimEndSeconds, clip.trimStartSeconds, onChange, sourceDuration, width]
  );
  const left = (clip.trimStartSeconds / sourceDuration) * width;
  const right = (clip.trimEndSeconds / sourceDuration) * width;
  return (
    <View
      style={styles.trimTrack}
      onLayout={(event) => setWidth(Math.max(1, event.nativeEvent.layout.width))}
    >
      <View style={[styles.trimInactive, { left: 0, width: left }]} />
      <View style={[styles.trimSelected, { left, width: Math.max(1, right - left) }]} />
      <View style={[styles.trimInactive, { left: right, right: 0 }]} />
      <View {...leftResponder.panHandlers} style={[styles.trimHandle, { left: Math.max(0, left - 10) }]} />
      <View {...rightResponder.panHandlers} style={[styles.trimHandle, { left: Math.max(0, right - 10) }]} />
    </View>
  );
}

function SpeedPanel({ clip, onChange }: { clip: StudioVideoClip; onChange: (patch: Partial<StudioVideoClip>) => void }) {
  return (
    <Panel title="Speed & sound" hint="Speed changes the clip duration while preserving voice pitch.">
      <View style={styles.choiceRow}>
        {[0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((rate) => (
          <Choice key={rate} label={`${rate}×`} selected={clip.playbackRate === rate} onPress={() => onChange({ playbackRate: rate })} />
        ))}
      </View>
      <View style={styles.switchRow}>
        <View>
          <Text style={styles.rowTitle}>Original audio</Text>
          <Text style={styles.rowHint}>{clip.muted ? "Muted" : `${Math.round(clip.volume * 100)}% volume`}</Text>
        </View>
        <Switch value={!clip.muted} onValueChange={(value) => onChange({ muted: !value })} />
      </View>
      <View style={styles.stepRow}>
        <Step label="Volume −" onPress={() => onChange({ volume: clampVideoValue(clip.volume - 0.1, 0, 1) })} />
        <Step label="Volume +" onPress={() => onChange({ volume: clampVideoValue(clip.volume + 0.1, 0, 1) })} />
      </View>
    </Panel>
  );
}

function TransformPanel({ clip, onChange }: { clip: StudioVideoClip; onChange: (patch: Partial<StudioVideoClip>) => void }) {
  return (
    <Panel title="Transform" hint="These changes are stored per clip and appear in the preview and Stream.">
      <View style={styles.actionGrid}>
        <Action icon={<RotateCw size={18} color="#111827" />} label="Rotate 90°" onPress={() => onChange({ rotation: ((clip.rotation + 90) % 360) as 0 | 90 | 180 | 270 })} />
        <Action icon={<FlipHorizontal2 size={18} color="#111827" />} label="Flip X" onPress={() => onChange({ flipX: !clip.flipX })} />
        <Action icon={<FlipVertical2 size={18} color="#111827" />} label="Flip Y" onPress={() => onChange({ flipY: !clip.flipY })} />
      </View>
      <View style={styles.choiceRow}>
        <Choice label="Fit" selected={clip.fit === "contain"} onPress={() => onChange({ fit: "contain" })} />
        <Choice label="Fill" selected={clip.fit === "cover"} onPress={() => onChange({ fit: "cover" })} />
      </View>
    </Panel>
  );
}

function FilterPanel({ clip, onChange }: { clip: StudioVideoClip; onChange: (patch: Partial<StudioVideoClip>) => void }) {
  const filters: StudioVideoFilterId[] = ["original", "vivid", "warm", "cool", "mono", "fade", "cinematic"];
  return (
    <Panel title="Filters & adjustments" hint="The selected filter and adjustments are applied live to this clip.">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {filters.map((filter) => (
          <Choice key={filter} label={filter} selected={clip.filter === filter} onPress={() => onChange({ filter })} />
        ))}
      </ScrollView>
      <Adjustment label="Brightness" value={clip.brightness} onChange={(brightness) => onChange({ brightness })} />
      <Adjustment label="Contrast" value={clip.contrast} onChange={(contrast) => onChange({ contrast })} />
      <Adjustment label="Saturation" value={clip.saturation} onChange={(saturation) => onChange({ saturation })} />
      <Pressable onPress={() => onChange({ filter: "original", brightness: 0, contrast: 0, saturation: 0 })} style={styles.secondaryButton}>
        <Text style={styles.secondaryText}>Reset clip colour</Text>
      </Pressable>
    </Panel>
  );
}

function Adjustment({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <View style={styles.adjustmentRow}>
      <Text style={styles.adjustmentLabel}>{label}</Text>
      <Pressable onPress={() => onChange(clampVideoValue(value - 0.1, -1, 1))} style={styles.smallStep}><Text style={styles.smallStepText}>−</Text></Pressable>
      <Text style={styles.adjustmentValue}>{Math.round(value * 100)}</Text>
      <Pressable onPress={() => onChange(clampVideoValue(value + 0.1, -1, 1))} style={styles.smallStep}><Text style={styles.smallStepText}>+</Text></Pressable>
    </View>
  );
}

function TransitionPanel({ clip, onChange }: { clip: StudioVideoClip; onChange: (patch: Partial<StudioVideoClip>) => void }) {
  const transitions: StudioVideoTransitionType[] = ["none", "fade", "dissolve", "slide-left", "slide-right"];
  return (
    <Panel title="Transition after clip" hint="The transition plays between this clip and the next clip.">
      <View style={styles.choiceRow}>
        {transitions.map((type) => (
          <Choice key={type} label={type.replace("-", " ")} selected={clip.transitionAfter.type === type} onPress={() => onChange({ transitionAfter: { ...clip.transitionAfter, type } })} />
        ))}
      </View>
      <Text style={styles.rowTitle}>Duration</Text>
      <View style={styles.choiceRow}>
        {[0.2, 0.35, 0.5, 0.75, 1].map((durationSeconds) => (
          <Choice key={durationSeconds} label={`${durationSeconds}s`} selected={Math.abs(clip.transitionAfter.durationSeconds - durationSeconds) < 0.01} onPress={() => onChange({ transitionAfter: { ...clip.transitionAfter, durationSeconds } })} />
        ))}
      </View>
    </Panel>
  );
}

function TextPanel({
  timeline,
  selected,
  selectedId,
  onSelect,
  onAdd,
  onChange,
  onDelete,
}: {
  timeline: StudioVideoTimeline;
  selected: StudioVideoTextLayer | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onChange: (patch: Partial<StudioVideoTextLayer>) => void;
  onDelete: () => void;
}) {
  return (
    <Panel title="Timed text overlays" hint="Each text layer appears only between its start and end time.">
      <Pressable onPress={onAdd} style={styles.primaryButton}>
        <Plus size={18} color="#fff" />
        <Text style={styles.primaryText}>Add text at playhead</Text>
      </Pressable>
      {timeline.textLayers.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.textLayerList}>
          {timeline.textLayers.map((layer, index) => (
            <Pressable key={layer.id} onPress={() => onSelect(layer.id)} style={[styles.textLayerChip, selectedId === layer.id && styles.textLayerChipSelected]}>
              <Text style={[styles.textLayerChipText, selectedId === layer.id && { color: "#fff" }]} numberOfLines={1}>{index + 1}. {layer.text}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {selected ? (
        <>
          <TextInput value={selected.text} onChangeText={(text) => onChange({ text })} style={styles.input} placeholder="Text" placeholderTextColor="#9ca3af" />
          <Text style={styles.rowHint}>{formatTime(selected.startSeconds)} – {formatTime(selected.endSeconds)}</Text>
          <View style={styles.stepRow}>
            <Step label="Start −" onPress={() => onChange({ startSeconds: Math.max(0, selected.startSeconds - 0.25) })} />
            <Step label="Start +" onPress={() => onChange({ startSeconds: Math.min(selected.endSeconds - 0.25, selected.startSeconds + 0.25) })} />
            <Step label="End −" onPress={() => onChange({ endSeconds: Math.max(selected.startSeconds + 0.25, selected.endSeconds - 0.25) })} />
            <Step label="End +" onPress={() => onChange({ endSeconds: Math.min(timelineDuration(timeline), selected.endSeconds + 0.25) })} />
          </View>
          <View style={styles.choiceRow}>
            <Choice label="Top" selected={selected.y < 0.35} onPress={() => onChange({ y: 0.18 })} />
            <Choice label="Center" selected={selected.y >= 0.35 && selected.y <= 0.65} onPress={() => onChange({ y: 0.5 })} />
            <Choice label="Bottom" selected={selected.y > 0.65} onPress={() => onChange({ y: 0.82 })} />
          </View>
          <View style={styles.choiceRow}>
            {[20, 28, 36, 48].map((fontSize) => <Choice key={fontSize} label={`${fontSize}`} selected={selected.fontSize === fontSize} onPress={() => onChange({ fontSize })} />)}
            <Choice label="Bold" selected={selected.fontWeight === "bold"} onPress={() => onChange({ fontWeight: selected.fontWeight === "bold" ? "normal" : "bold" })} />
          </View>
          <View style={styles.choiceRow}>
            <Choice label="White" selected={selected.color === "#ffffff"} onPress={() => onChange({ color: "#ffffff" })} />
            <Choice label="Black" selected={selected.color === "#111827"} onPress={() => onChange({ color: "#111827" })} />
            <Choice label="Yellow" selected={selected.color === "#facc15"} onPress={() => onChange({ color: "#facc15" })} />
          </View>
          <Pressable onPress={onDelete} style={styles.deleteButton}>
            <Trash2 size={17} color="#b91c1c" />
            <Text style={styles.deleteText}>Delete text layer</Text>
          </Pressable>
        </>
      ) : null}
    </Panel>
  );
}

function CanvasPanel({ timeline, onChange }: { timeline: StudioVideoTimeline; onChange: (patch: Partial<StudioVideoTimeline["canvas"]>) => void }) {
  const ratios = [
    { label: "Original", value: null },
    { label: "1:1", value: 1 },
    { label: "4:5", value: 4 / 5 },
    { label: "9:16", value: 9 / 16 },
    { label: "16:9", value: 16 / 9 },
  ];
  return (
    <Panel title="Canvas" hint="Set the final post shape and background around fitted clips.">
      <View style={styles.choiceRow}>
        {ratios.map((ratio) => <Choice key={ratio.label} label={ratio.label} selected={ratio.value == null ? timeline.canvas.aspectRatio == null : Math.abs((timeline.canvas.aspectRatio || 0) - ratio.value) < 0.001} onPress={() => onChange({ aspectRatio: ratio.value })} />)}
      </View>
      <View style={styles.choiceRow}>
        {["#000000", "#ffffff", "#111827", "#1d4ed8", "#7c3aed"].map((background) => <ColorChoice key={background} color={background} selected={timeline.canvas.background === background} onPress={() => onChange({ background })} />)}
      </View>
    </Panel>
  );
}

function PostPanel({
  caption,
  onCaption,
  visibility,
  onVisibility,
  allowComments,
  onAllowComments,
  onPublish,
}: {
  caption: string;
  onCaption: (value: string) => void;
  visibility: "public" | "followers";
  onVisibility: (value: "public" | "followers") => void;
  allowComments: boolean;
  onAllowComments: (value: boolean) => void;
  onPublish: () => void;
}) {
  return (
    <Panel title="Post to Stream" hint="The timeline remains editable after publishing.">
      <TextInput value={caption} onChangeText={onCaption} placeholder="Write a caption" placeholderTextColor="#9ca3af" multiline style={[styles.input, styles.captionInput]} />
      <View style={styles.choiceRow}>
        <Choice label="Public" selected={visibility === "public"} onPress={() => onVisibility("public")} />
        <Choice label="Followers" selected={visibility === "followers"} onPress={() => onVisibility("followers")} />
      </View>
      <View style={styles.switchRow}>
        <Text style={styles.rowTitle}>Allow comments</Text>
        <Switch value={allowComments} onValueChange={onAllowComments} />
      </View>
      <Pressable onPress={onPublish} style={styles.primaryButton}>
        <Send size={18} color="#fff" />
        <Text style={styles.primaryText}>Publish video</Text>
      </Pressable>
    </Panel>
  );
}

function Panel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>{title}</Text>
      {hint ? <Text style={styles.panelHint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

function Choice({ label, selected = false, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.choice, selected && styles.choiceSelected]}>
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function ColorChoice({ color, selected, onPress }: { color: string; selected: boolean; onPress: () => void }) {
  return <Pressable onPress={onPress} style={[styles.colorChoice, { backgroundColor: color }, selected && styles.colorChoiceSelected]} />;
}

function Action({ icon, label, onPress, disabled = false, danger = false }: { icon: React.ReactNode; label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[styles.action, disabled && { opacity: 0.35 }]}>
      {icon}
      <Text style={[styles.actionText, danger && { color: "#b91c1c" }]}>{label}</Text>
    </Pressable>
  );
}

function Step({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable onPress={onPress} style={styles.step}><Text style={styles.stepText}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#09090b" },
  header: {
    height: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#27272a",
  },
  headerButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: "#3f3f46",
    alignItems: "center",
    justifyContent: "center",
  },
  titleInput: { flex: 1, color: "#fff", fontWeight: "900", paddingHorizontal: 7 },
  saveButton: { height: 38, borderRadius: 19, paddingHorizontal: 12, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", gap: 5 },
  saveText: { color: "#111827", fontWeight: "900", fontSize: 12 },
  previewArea: { padding: 8, paddingBottom: 2 },
  transport: { height: 48, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12 },
  transportButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#27272a", alignItems: "center", justifyContent: "center" },
  transportTime: { flex: 1, color: "#d4d4d8", fontSize: 12, fontWeight: "800" },
  splitButton: { height: 36, borderRadius: 18, paddingHorizontal: 12, backgroundColor: "#27272a", flexDirection: "row", alignItems: "center", gap: 5 },
  splitText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  autoCutStrip: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#27272a",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#27272a",
    backgroundColor: "#0f0f12",
    paddingTop: 10,
    paddingBottom: 9,
  },
  autoCutHeader: {
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
  },
  autoCutTitle: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
  autoCutHint: { flex: 1, color: "#a1a1aa", fontSize: 10, fontWeight: "800", textAlign: "right" },
  autoCutActions: { paddingHorizontal: 10, paddingTop: 9, gap: 8 },
  autoCutAction: {
    width: 94,
    minHeight: 70,
    borderRadius: 14,
    backgroundColor: "#18181b",
    borderWidth: 1,
    borderColor: "#27272a",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    gap: 3,
  },
  autoCutIcon: {
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: "#22d3ee",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  autoCutActionText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  autoCutActionHint: { color: "#a1a1aa", fontSize: 9, fontWeight: "800" },
  timelineScroll: { maxHeight: 92, backgroundColor: "#111113" },
  timelineContent: { paddingHorizontal: 10, paddingVertical: 9, gap: 7 },
  timelineClip: { height: 72, borderRadius: 9, overflow: "hidden", borderWidth: 2, borderColor: "transparent", backgroundColor: "#27272a" },
  timelineClipSelected: { borderColor: "#38bdf8" },
  timelineFallback: { flex: 1, alignItems: "center", justifyContent: "center" },
  timelineShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.22)" },
  timelineIndex: { position: "absolute", top: 5, left: 6, color: "#fff", fontWeight: "900", fontSize: 11 },
  timelineDuration: { position: "absolute", right: 5, bottom: 5, color: "#fff", fontWeight: "900", fontSize: 10 },
  timelineProgress: { position: "absolute", left: 0, bottom: 0, height: 4, backgroundColor: "#38bdf8" },
  addClipCard: { width: 70, height: 72, borderRadius: 9, borderWidth: 1, borderColor: "#52525b", alignItems: "center", justifyContent: "center", gap: 3 },
  addClipText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  tools: { height: 66, paddingHorizontal: 6, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "#27272a" },
  tool: { width: 72, alignItems: "center", justifyContent: "center", gap: 3, opacity: 0.58 },
  toolSelected: { opacity: 1, borderBottomWidth: 2, borderBottomColor: "#38bdf8" },
  toolText: { color: "#fff", fontSize: 9, fontWeight: "900" },
  panelScroll: { flex: 1, backgroundColor: "#fff" },
  panelContent: { padding: 14, paddingBottom: 42 },
  panel: { gap: 11 },
  panelTitle: { color: "#111827", fontSize: 18, fontWeight: "900" },
  panelHint: { color: "#6b7280", fontSize: 11, lineHeight: 17 },
  actionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { width: "31%", minHeight: 58, borderWidth: 1, borderColor: "#d1d5db", borderRadius: 12, alignItems: "center", justifyContent: "center", gap: 5 },
  actionText: { color: "#111827", fontSize: 10, fontWeight: "900", textAlign: "center" },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  filterRow: { gap: 7, paddingVertical: 2 },
  choice: { minHeight: 35, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: "#d1d5db", alignItems: "center", justifyContent: "center" },
  choiceSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  choiceText: { color: "#4b5563", fontSize: 11, fontWeight: "900", textTransform: "capitalize" },
  choiceTextSelected: { color: "#fff" },
  colorChoice: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: "#d1d5db" },
  colorChoiceSelected: { borderColor: "#38bdf8", borderWidth: 4 },
  stepRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  step: { minHeight: 36, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: "#d1d5db", alignItems: "center", justifyContent: "center" },
  stepText: { color: "#111827", fontSize: 10, fontWeight: "900" },
  trimTrack: { height: 58, borderRadius: 10, backgroundColor: "#d4d4d8", overflow: "visible", marginHorizontal: 9 },
  trimInactive: { position: "absolute", top: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.58)" },
  trimSelected: { position: "absolute", top: 0, bottom: 0, backgroundColor: "#93c5fd" },
  trimHandle: { position: "absolute", top: -5, width: 20, height: 68, borderRadius: 7, backgroundColor: "#0ea5e9", borderWidth: 2, borderColor: "#fff" },
  switchRow: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowTitle: { color: "#111827", fontWeight: "900" },
  rowHint: { color: "#6b7280", fontSize: 11, marginTop: 2 },
  adjustmentRow: { minHeight: 43, flexDirection: "row", alignItems: "center", gap: 8 },
  adjustmentLabel: { flex: 1, color: "#111827", fontWeight: "800" },
  adjustmentValue: { width: 42, color: "#111827", textAlign: "center", fontWeight: "900" },
  smallStep: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#e5e7eb", alignItems: "center", justifyContent: "center" },
  smallStepText: { color: "#111827", fontSize: 18, fontWeight: "900" },
  secondaryButton: { height: 42, borderRadius: 12, borderWidth: 1, borderColor: "#d1d5db", alignItems: "center", justifyContent: "center" },
  secondaryText: { color: "#111827", fontWeight: "900" },
  primaryButton: { height: 46, borderRadius: 13, backgroundColor: "#111827", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  primaryText: { color: "#fff", fontWeight: "900" },
  input: { borderWidth: 1, borderColor: "#d1d5db", borderRadius: 12, paddingHorizontal: 11, paddingVertical: 10, color: "#111827", fontWeight: "700" },
  captionInput: { minHeight: 80, textAlignVertical: "top" },
  textLayerList: { gap: 7 },
  textLayerChip: { maxWidth: 150, minHeight: 34, borderRadius: 17, borderWidth: 1, borderColor: "#d1d5db", paddingHorizontal: 11, justifyContent: "center" },
  textLayerChipSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  textLayerChipText: { color: "#111827", fontSize: 10, fontWeight: "800" },
  deleteButton: { height: 42, borderRadius: 12, borderWidth: 1, borderColor: "#fecaca", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  deleteText: { color: "#b91c1c", fontWeight: "900" },
  blocker: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.78)", alignItems: "center", justifyContent: "center", gap: 12 },
  blockerText: { color: "#fff", fontWeight: "900" },
});
