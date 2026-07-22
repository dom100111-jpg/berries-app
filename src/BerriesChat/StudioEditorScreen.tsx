
import * as ImagePicker from "expo-image-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import { useVideoPlayer, VideoView } from "expo-video";
import { router, useLocalSearchParams } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import {
  ArrowLeft,
  Check,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Gauge,
  Image as ImageIcon,
  LayoutTemplate,
  Layers3,
  Shapes,
  Square,
  Circle,
  Minus,
  Trash2,
  Maximize2,
  Redo2,
  Replace,
  RotateCw,
  Save,
  Scissors,
  Send,
  Type,
  Undo2,
  Volume2,
  VolumeX,
} from "lucide-react-native";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
  ensureStudioSourceLocal,
  loadStudioProject,
  publishStudioProject,
  renderStudioImage,
  replaceStudioProjectSource,
  saveStudioProject,
} from "./StudioEngine";
import type {
  StudioCreateAsset,
  StudioEditManifest,
  StudioElementLayer,
  StudioImageAction,
  StudioProject,
  StudioProjectType,
  StudioTextOverlay,
} from "./StudioTypes";

type EditorTool = "edit" | "crop" | "text" | "video" | "layout" | "elements" | "layers" | "post";
type NormalizedRect = { x: number; y: number; width: number; height: number };

const DEFAULT_OVERLAY: StudioTextOverlay = {
  text: "",
  x: 0.5,
  y: 0.82,
  size: "medium",
  color: "#ffffff",
  background: true,
  align: "center",
  fontStyle: "bold",
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function inferMime(asset: ImagePicker.ImagePickerAsset) {
  if (asset.mimeType) return asset.mimeType;
  if (asset.type === "video") {
    return asset.uri.toLowerCase().endsWith(".mov")
      ? "video/quicktime"
      : "video/mp4";
  }
  return asset.uri.toLowerCase().endsWith(".png")
    ? "image/png"
    : "image/jpeg";
}

async function toStudioAsset(
  asset: ImagePicker.ImagePickerAsset
): Promise<StudioCreateAsset> {
  const type: StudioProjectType = asset.type === "video" ? "video" : "image";
  let thumbnailUri: string | null = type === "image" ? asset.uri : null;
  if (type === "video") {
    try {
      thumbnailUri = (
        await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 500 })
      ).uri;
    } catch {
      thumbnailUri = null;
    }
  }
  return {
    uri: asset.uri,
    type,
    mimeType: inferMime(asset),
    fileName: asset.fileName || `berries-studio-${Date.now()}`,
    width: asset.width || null,
    height: asset.height || null,
    durationMs: asset.duration == null ? null : Math.max(0, Math.round(Number(asset.duration))),
    thumbnailUri,
  };
}

function safeOverlay(raw: any): StudioTextOverlay | null {
  if (!raw?.text) return null;
  const legacyY =
    raw.position === "top" ? 0.18 : raw.position === "center" ? 0.5 : 0.82;
  return {
    text: String(raw.text || ""),
    x: typeof raw.x === "number" ? clamp(raw.x, 0.05, 0.95) : 0.5,
    y: typeof raw.y === "number" ? clamp(raw.y, 0.05, 0.95) : legacyY,
    size:
      raw.size === "small" || raw.size === "large" ? raw.size : "medium",
    color: raw.color || "#ffffff",
    background: raw.background !== false,
    align:
      raw.align === "left" || raw.align === "right" ? raw.align : "center",
    fontStyle:
      raw.fontStyle === "regular" ||
      raw.fontStyle === "serif" ||
      raw.fontStyle === "mono"
        ? raw.fontStyle
        : "bold",
  };
}

function safeManifest(project: StudioProject): StudioEditManifest {
  const raw = project.edit_manifest || ({} as StudioEditManifest);
  return {
    version: 1,
    templateId: raw.templateId || null,
    aspectRatio:
      typeof raw.aspectRatio === "number"
        ? raw.aspectRatio
        : project.width && project.height
          ? project.width / project.height
          : null,
    imageActions: raw.imageActions || [],
    textOverlay: safeOverlay(raw.textOverlay),
    elements: Array.isArray(raw.elements) ? raw.elements : [],
    canvas: {
      aspectRatio:
        typeof raw.canvas?.aspectRatio === "number"
          ? raw.canvas.aspectRatio
          : typeof raw.aspectRatio === "number"
            ? raw.aspectRatio
            : project.width && project.height
              ? project.width / project.height
              : null,
      fit: raw.canvas?.fit === "cover" ? "cover" : "contain",
      background: raw.canvas?.background === "#ffffff" ? "#ffffff" : "#000000",
    },
    video: {
      trimStartSeconds: raw.video?.trimStartSeconds || 0,
      trimEndSeconds:
        raw.video?.trimEndSeconds ??
        (project.duration_ms ? project.duration_ms / 1000 : null),
      playbackRate: raw.video?.playbackRate || 1,
      muted: Boolean(raw.video?.muted),
      coverTimeSeconds: raw.video?.coverTimeSeconds || 0,
    },
  };
}

function normalizedRectForRatio(
  imageWidth: number,
  imageHeight: number,
  ratio: number
): NormalizedRect {
  const imageRatio = imageWidth / imageHeight;
  let width = 1;
  let height = 1;
  if (imageRatio > ratio) {
    width = ratio / imageRatio;
  } else {
    height = imageRatio / ratio;
  }
  return {
    x: (1 - width) / 2,
    y: (1 - height) / 2,
    width,
    height,
  };
}

function getContainedRect(
  frame: { width: number; height: number },
  media: { width: number; height: number }
) {
  if (!frame.width || !frame.height || !media.width || !media.height) {
    return { left: 0, top: 0, width: frame.width, height: frame.height };
  }
  const scale = Math.min(
    frame.width / media.width,
    frame.height / media.height
  );
  const width = media.width * scale;
  const height = media.height * scale;
  return {
    left: (frame.width - width) / 2,
    top: (frame.height - height) / 2,
    width,
    height,
  };
}

export default function StudioEditorScreen() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const [project, setProject] = useState<StudioProject | null>(null);
  const [manifest, setManifest] = useState<StudioEditManifest | null>(null);
  const [previewUri, setPreviewUri] = useState("");
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });
  const [previewFrame, setPreviewFrame] = useState({ width: 0, height: 0 });
  const [previewViewport, setPreviewViewport] = useState({ width: 0, height: 0 });
  const [redoActions, setRedoActions] = useState<StudioImageAction[]>([]);
  const [activeTool, setActiveTool] = useState<EditorTool>("edit");
  const [selectedElementId, setSelectedElementId] = useState("");
  const [cropRect, setCropRect] = useState<NormalizedRect>({
    x: 0.08,
    y: 0.08,
    width: 0.84,
    height: 0.84,
  });
  const [caption, setCaption] = useState("");
  const [visibility, setVisibility] = useState<"public" | "followers">(
    "public"
  );
  const [allowComments, setAllowComments] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const autosaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const loaded = await loadStudioProject(String(projectId || ""));
        const loadedManifest = safeManifest(loaded);
        setProject(loaded);
        setManifest(loadedManifest);
        if (loaded.project_type === "image") {
          const rendered = await renderStudioImage(loaded, loadedManifest);
          setPreviewUri(rendered.uri);
          setPreviewSize({
            width: rendered.width,
            height: rendered.height,
          });
        } else {
          setPreviewUri(await ensureStudioSourceLocal(loaded));
          setPreviewSize({
            width: loaded.width || 0,
            height: loaded.height || 0,
          });
        }
      } catch (error: any) {
        Alert.alert(
          "Berries Studio",
          error?.message || "Could not open this project.",
          [{ text: "Back", onPress: () => safeChatBack("/chat/create-post") }]
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [projectId]);

  useEffect(
    () => () => {
      if (autosaveRef.current) clearTimeout(autosaveRef.current);
    },
    []
  );

  const persistManifest = useCallback(
    (next: StudioEditManifest) => {
      setManifest(next);
      if (!project) return;
      if (autosaveRef.current) clearTimeout(autosaveRef.current);
      autosaveRef.current = setTimeout(() => {
        void saveStudioProject(project.id, {
          edit_manifest: next,
          title: project.title,
        }).catch(() => undefined);
      }, 650);
    },
    [project]
  );

  const renderImageActions = useCallback(
    async (nextActions: StudioImageAction[]) => {
      if (!project || !manifest) return;
      try {
        setBusy(true);
        setProgress("Applying edit…");
        const nextManifest = { ...manifest, imageActions: nextActions };
        const result = await renderStudioImage(project, nextManifest);
        persistManifest(nextManifest);
        setPreviewUri(result.uri);
        setPreviewSize({ width: result.width, height: result.height });
      } catch (error: any) {
        Alert.alert("Edit", error?.message || "Could not apply this edit.");
      } finally {
        setBusy(false);
        setProgress("");
      }
    },
    [manifest, persistManifest, project]
  );

  const applyImageAction = async (action: StudioImageAction) => {
    if (!manifest) return;
    setRedoActions([]);
    await renderImageActions([...(manifest.imageActions || []), action]);
  };

  const undo = async () => {
    if (!manifest?.imageActions?.length) return;
    const actions = [...manifest.imageActions];
    const removed = actions.pop();
    if (removed) setRedoActions((current) => [removed, ...current]);
    await renderImageActions(actions);
  };

  const redo = async () => {
    if (!manifest || !redoActions.length) return;
    const [next, ...remaining] = redoActions;
    setRedoActions(remaining);
    await renderImageActions([...(manifest.imageActions || []), next]);
  };

  const updateOverlay = (patch: Partial<StudioTextOverlay>) => {
    if (!manifest) return;
    const current = manifest.textOverlay || DEFAULT_OVERLAY;
    const next = { ...current, ...patch };
    persistManifest({
      ...manifest,
      textOverlay: next.text.trim() ? next : null,
    });
  };

  const updateElement = (elementId: string, patch: Partial<StudioElementLayer>) => {
    if (!manifest) return;
    persistManifest({
      ...manifest,
      elements: (manifest.elements || []).map((element) =>
        element.id === elementId ? { ...element, ...patch } : element
      ),
    });
  };

  const addElement = (kind: StudioElementLayer["kind"]) => {
    if (!manifest) return;
    const element: StudioElementLayer = {
      id: `element-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind,
      x: 0.5,
      y: 0.5,
      width: kind === "line" ? 0.42 : 0.28,
      height: kind === "line" ? 0.03 : 0.22,
      color: "#ffffff",
      strokeWidth: 3,
    };
    persistManifest({ ...manifest, elements: [...(manifest.elements || []), element] });
    setSelectedElementId(element.id);
  };

  const removeElement = (elementId: string) => {
    if (!manifest) return;
    persistManifest({
      ...manifest,
      elements: (manifest.elements || []).filter((element) => element.id !== elementId),
    });
    if (selectedElementId === elementId) setSelectedElementId("");
  };

  const updateCanvas = (patch: Partial<NonNullable<StudioEditManifest["canvas"]>>) => {
    if (!manifest) return;
    const current = manifest.canvas || {
      aspectRatio: manifest.aspectRatio || null,
      fit: "contain" as const,
      background: "#000000" as const,
    };
    const next = { ...current, ...patch };
    persistManifest({ ...manifest, aspectRatio: next.aspectRatio, canvas: next });
  };

  const setAspectCrop = (ratio: number) => {
    if (!previewSize.width || !previewSize.height) return;
    setCropRect(
      normalizedRectForRatio(previewSize.width, previewSize.height, ratio)
    );
  };

  const applyCrop = async () => {
    if (!previewSize.width || !previewSize.height) return;
    await applyImageAction({
      type: "crop",
      originX: Math.round(cropRect.x * previewSize.width),
      originY: Math.round(cropRect.y * previewSize.height),
      width: Math.max(1, Math.round(cropRect.width * previewSize.width)),
      height: Math.max(1, Math.round(cropRect.height * previewSize.height)),
    });
    setCropRect({ x: 0.08, y: 0.08, width: 0.84, height: 0.84 });
    setActiveTool("edit");
  };

  const replaceMedia = async () => {
    if (!project) return;
    const permission =
      await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Photos permission",
        "Allow Berries to choose replacement media."
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: false,
      quality: 1,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
    });
    if (result.canceled || !result.assets[0]) return;

    try {
      setBusy(true);
      setProgress("Replacing media…");
      const next = await replaceStudioProjectSource(
        project,
        await toStudioAsset(result.assets[0])
      );
      const nextManifest = safeManifest(next);
      setProject(next);
      setManifest(nextManifest);
      setRedoActions([]);
      if (next.project_type === "image") {
        const rendered = await renderStudioImage(next, nextManifest);
        setPreviewUri(rendered.uri);
        setPreviewSize({ width: rendered.width, height: rendered.height });
      } else {
        setPreviewUri(await ensureStudioSourceLocal(next));
        setPreviewSize({
          width: next.width || 0,
          height: next.height || 0,
        });
      }
      setActiveTool("edit");
    } catch (error: any) {
      Alert.alert(
        "Replace media",
        error?.message || "Could not replace this media."
      );
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const save = async () => {
    if (!project || !manifest) return;
    try {
      setBusy(true);
      setProgress("Saving draft…");
      const saved = await saveStudioProject(project.id, {
        title: project.title.trim() || "Untitled project",
        edit_manifest: manifest,
      });
      setProject(saved);
      Alert.alert("Saved", "Your Studio project is saved.");
    } catch (error: any) {
      Alert.alert("Save", error?.message || "Could not save this project.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const publish = async () => {
    if (!project || !manifest) return;
    try {
      setBusy(true);
      setProgress(
        project.project_type === "image"
          ? "Rendering photo…"
          : "Preparing video…"
      );
      const postId = await publishStudioProject({
        project,
        manifest,
        caption,
        visibility,
        allowComments,
        renderedImageUri:
          project.project_type === "image" ? previewUri : null,
      });
      Alert.alert(
        "Published",
        "Your Studio project is now on Berries Stream.",
        [
          { text: "Keep editing", style: "cancel" },
          {
            text: "View post",
            onPress: () =>
              router.replace({
                pathname: "/chat/stream" as any,
                params: { postId },
              }),
          },
        ]
      );
    } catch (error: any) {
      Alert.alert(
        "Publish",
        error?.message || "Could not publish this project."
      );
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  if (loading || !project || !manifest) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#fff" />
        <Text style={styles.loadingText}>Opening Studio…</Text>
      </View>
    );
  }

  const containedRect = getContainedRect(previewFrame, previewSize);
  const canvas = manifest.canvas || {
    aspectRatio: manifest.aspectRatio || null,
    fit: "contain" as const,
    background: "#000000" as const,
  };
  const stageSize = (() => {
    const viewport = previewViewport;
    const ratio = canvas.aspectRatio;
    if (!viewport.width || !viewport.height || !ratio) return viewport;
    let width = viewport.width;
    let height = width / ratio;
    if (height > viewport.height) {
      height = viewport.height;
      width = height * ratio;
    }
    return { width, height };
  })();
  const tools: Array<{
    key: EditorTool;
    label: string;
    icon: React.ReactNode;
  }> = project.project_type === "image"
    ? [
        { key: "edit", label: "Edit", icon: <ImageIcon size={18} color="#fff" /> },
        { key: "crop", label: "Crop", icon: <Crop size={18} color="#fff" /> },
        { key: "text", label: "Text", icon: <Type size={18} color="#fff" /> },
        { key: "layout", label: "Layout", icon: <LayoutTemplate size={18} color="#fff" /> },
        { key: "layers", label: "Layers", icon: <Layers3 size={18} color="#fff" /> },
        { key: "post", label: "Post", icon: <Send size={18} color="#fff" /> },
      ]
    : [
        { key: "video", label: "Trim", icon: <Scissors size={18} color="#fff" /> },
        { key: "edit", label: "Speed", icon: <Gauge size={18} color="#fff" /> },
        { key: "text", label: "Text", icon: <Type size={18} color="#fff" /> },
        { key: "layout", label: "Layout", icon: <LayoutTemplate size={18} color="#fff" /> },
        { key: "layers", label: "Layers", icon: <Layers3 size={18} color="#fff" /> },
        { key: "post", label: "Post", icon: <Send size={18} color="#fff" /> },
      ];

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Pressable onPress={() => safeChatBack("/chat/create-post")} style={styles.headerButton}>
            <ArrowLeft size={22} color="#fff" />
          </Pressable>
          <TextInput
            value={project.title}
            onChangeText={(title) => setProject({ ...project, title })}
            style={styles.titleInput}
            placeholder="Project title"
            placeholderTextColor="#6b7280"
          />
          <Pressable onPress={() => void save()} style={styles.headerButton}>
            <Save size={20} color="#fff" />
          </Pressable>
        </View>

        <View style={styles.previewArea}>
          <View style={styles.leftRail}>
            <RailButton icon={<Replace size={17} color="#fff" />} label="Media" onPress={() => void replaceMedia()} />
            <RailButton icon={<LayoutTemplate size={17} color="#fff" />} label="Templates" onPress={() => router.push("/chat/studio-templates" as any)} />
            <RailButton icon={<Shapes size={17} color="#fff" />} label="Elements" selected={activeTool === "elements"} onPress={() => setActiveTool("elements")} />
          </View>

          <View
            style={styles.previewShell}
            onLayout={(event) =>
              setPreviewViewport({
                width: event.nativeEvent.layout.width,
                height: event.nativeEvent.layout.height,
              })
            }
          >
            <View
              style={[
                styles.canvasStage,
                {
                  width: stageSize.width || "100%",
                  height: stageSize.height || "100%",
                  backgroundColor: canvas.background,
                },
              ]}
              onLayout={(event) =>
                setPreviewFrame({
                  width: event.nativeEvent.layout.width,
                  height: event.nativeEvent.layout.height,
                })
              }
            >
              {project.project_type === "image" ? (
                <Image source={{ uri: previewUri }} style={styles.preview} resizeMode={canvas.fit} />
              ) : (
                <StudioVideoPreview
                  uri={previewUri || project.source_url}
                  manifest={manifest}
                  contentFit={canvas.fit}
                />
              )}

              {manifest.textOverlay ? (
                <DraggableTextOverlay
                  overlay={manifest.textOverlay}
                  frame={previewFrame}
                  active={activeTool === "text"}
                  onChange={(position) => updateOverlay(position)}
                />
              ) : null}

              {(manifest.elements || []).map((element) => (
                <DraggableElementOverlay
                  key={element.id}
                  element={element}
                  frame={previewFrame}
                  active={activeTool === "elements"}
                  selected={selectedElementId === element.id}
                  onSelect={() => setSelectedElementId(element.id)}
                  onChange={(patch) => updateElement(element.id, patch)}
                />
              ))}

              {project.project_type === "image" && activeTool === "crop" && containedRect.width > 0 ? (
                <CropBox value={cropRect} imageRect={containedRect} onChange={setCropRect} />
              ) : null}
            </View>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bottomTools}>
          {tools.map((tool) => (
            <Pressable
              key={tool.key}
              onPress={() => {
                if (tool.key === "post") {
                  setActiveTool("post");
                } else {
                  setActiveTool(tool.key);
                }
              }}
              style={[
                styles.bottomTool,
                activeTool === tool.key && styles.bottomToolActive,
              ]}
            >
              {tool.icon}
              <Text style={styles.bottomToolText}>{tool.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <ScrollView
          style={styles.panelScroll}
          contentContainerStyle={styles.panelContent}
          keyboardShouldPersistTaps="handled"
        >
          {activeTool === "edit" ? (
            project.project_type === "image" ? (
              <ImageEditPanel
                canUndo={Boolean(manifest.imageActions?.length)}
                canRedo={Boolean(redoActions.length)}
                onUndo={() => void undo()}
                onRedo={() => void redo()}
                onRotate={() =>
                  void applyImageAction({ type: "rotate", degrees: 90 })
                }
                onFlipHorizontal={() =>
                  void applyImageAction({ type: "flip", axis: "horizontal" })
                }
                onFlipVertical={() =>
                  void applyImageAction({ type: "flip", axis: "vertical" })
                }
                onResize={(width) =>
                  void applyImageAction({ type: "resize", width })
                }
                onReplace={() => void replaceMedia()}
              />
            ) : (
              <VideoSpeedPanel
                manifest={manifest}
                onChange={persistManifest}
              />
            )
          ) : null}

          {activeTool === "crop" && project.project_type === "image" ? (
            <CropPanel
              onRatio={setAspectCrop}
              onReset={() =>
                setCropRect({
                  x: 0.08,
                  y: 0.08,
                  width: 0.84,
                  height: 0.84,
                })
              }
              onApply={() => void applyCrop()}
            />
          ) : null}

          {activeTool === "video" && project.project_type === "video" ? (
            <VideoTrimPanel
              manifest={manifest}
              onChange={persistManifest}
              durationSeconds={(project.duration_ms || 0) / 1000}
            />
          ) : null}

          {activeTool === "text" ? (
            <TextPanel
              overlay={manifest.textOverlay || DEFAULT_OVERLAY}
              onChange={updateOverlay}
            />
          ) : null}

          {activeTool === "layout" ? (
            <LayoutPanel canvas={canvas} onChange={updateCanvas} projectType={project.project_type} />
          ) : null}

          {activeTool === "elements" ? (
            <ElementsPanel
              elements={manifest.elements || []}
              selectedElementId={selectedElementId}
              onAdd={addElement}
              onSelect={setSelectedElementId}
              onChange={updateElement}
              onDelete={removeElement}
            />
          ) : null}

          {activeTool === "layers" ? (
            <LayersPanel
              projectType={project.project_type}
              hasText={Boolean(manifest.textOverlay)}
              elements={manifest.elements || []}
              selectedElementId={selectedElementId}
              onMedia={() => void replaceMedia()}
              onText={() => setActiveTool("text")}
              onSelectElement={(elementId) => {
                setSelectedElementId(elementId);
                setActiveTool("elements");
              }}
              onRemoveText={() =>
                persistManifest({ ...manifest, textOverlay: null })
              }
              onRemoveElement={removeElement}
            />
          ) : null}

          {activeTool === "post" ? (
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
          <Text style={styles.blockerText}>{progress || "Working…"}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function StudioVideoPreview({
  uri,
  manifest,
  contentFit,
}: {
  uri: string;
  manifest: StudioEditManifest;
  contentFit: "contain" | "cover";
}) {
  const settings = manifest.video!;
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.timeUpdateEventInterval = 0.2;
    instance.currentTime = settings.trimStartSeconds;
    instance.play();
  });

  useEffect(() => {
    player.muted = settings.muted;
    player.playbackRate = settings.playbackRate;
  }, [player, settings.muted, settings.playbackRate]);

  useEffect(() => {
    const timer = setInterval(() => {
      const end = settings.trimEndSeconds;
      if (end != null && player.currentTime >= end) {
        player.currentTime = settings.trimStartSeconds;
      }
      if (player.currentTime < settings.trimStartSeconds) {
        player.currentTime = settings.trimStartSeconds;
      }
    }, 180);
    return () => clearInterval(timer);
  }, [player, settings.trimEndSeconds, settings.trimStartSeconds]);

  return (
    <VideoView
      player={player}
      style={styles.preview}
      contentFit={contentFit}
      nativeControls
    />
  );
}

function DraggableTextOverlay({
  overlay,
  frame,
  active,
  onChange,
}: {
  overlay: StudioTextOverlay;
  frame: { width: number; height: number };
  active: boolean;
  onChange: (patch: Partial<StudioTextOverlay>) => void;
}) {
  const [position, setPosition] = useState({ x: overlay.x, y: overlay.y });
  const [textLayout, setTextLayout] = useState({ width: 0, height: 0 });
  const positionRef = useRef(position);
  const startRef = useRef(position);

  useEffect(() => {
    const next = { x: overlay.x, y: overlay.y };
    positionRef.current = next;
    setPosition(next);
  }, [overlay.x, overlay.y]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => active,
        onMoveShouldSetPanResponder: () => active,
        onPanResponderGrant: () => {
          startRef.current = positionRef.current;
        },
        onPanResponderMove: (_, gesture) => {
          if (!frame.width || !frame.height) return;
          const next = {
            x: clamp(startRef.current.x + gesture.dx / frame.width, 0.06, 0.94),
            y: clamp(startRef.current.y + gesture.dy / frame.height, 0.06, 0.94),
          };
          positionRef.current = next;
          setPosition(next);
        },
        onPanResponderRelease: () => {
          onChange(positionRef.current);
        },
      }),
    [active, frame.height, frame.width, onChange]
  );

  const fontSize =
    overlay.size === "small" ? 17 : overlay.size === "large" ? 32 : 24;
  const fontFamily =
    overlay.fontStyle === "serif"
      ? Platform.select({ ios: "Georgia", android: "serif" })
      : overlay.fontStyle === "mono"
        ? Platform.select({ ios: "Menlo", android: "monospace" })
        : undefined;
  const fontWeight =
    overlay.fontStyle === "regular" ? "600" : ("900" as const);

  return (
    <View
      {...responder.panHandlers}
      style={[
        styles.dragTextShell,
        {
          left: clamp(
            position.x * frame.width - textLayout.width / 2,
            4,
            Math.max(4, frame.width - textLayout.width - 4)
          ),
          top: clamp(
            position.y * frame.height - textLayout.height / 2,
            4,
            Math.max(4, frame.height - textLayout.height - 4)
          ),
        },
        active && styles.dragTextActive,
      ]}
    >
      <Text
        onLayout={(event) =>
          setTextLayout({
            width: event.nativeEvent.layout.width,
            height: event.nativeEvent.layout.height,
          })
        }
        style={[
          styles.dragText,
          {
            color: overlay.color,
            fontSize,
            fontFamily,
            fontWeight,
            textAlign: overlay.align || "center",
          },
          overlay.background && styles.dragTextBackground,
        ]}
      >
        {overlay.text}
      </Text>
    </View>
  );
}


type CropHandle =
  | "top-left" | "top" | "top-right" | "right"
  | "bottom-right" | "bottom" | "bottom-left" | "left";

function resizeCropRect(
  start: NormalizedRect,
  handle: CropHandle,
  dx: number,
  dy: number
): NormalizedRect {
  const minSize = 0.08;
  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;

  if (handle.includes("left")) left = clamp(left + dx, 0, right - minSize);
  if (handle.includes("right")) right = clamp(right + dx, left + minSize, 1);
  if (handle.includes("top")) top = clamp(top + dy, 0, bottom - minSize);
  if (handle.includes("bottom")) bottom = clamp(bottom + dy, top + minSize, 1);

  return { x: left, y: top, width: right - left, height: bottom - top };
}

function cropHandlePosition(handle: CropHandle) {
  const offset = -10;
  const center = "50%" as const;
  const positions: Record<CropHandle, any> = {
    "top-left": { left: offset, top: offset },
    top: { left: center, top: offset, marginLeft: -9 },
    "top-right": { right: offset, top: offset },
    right: { right: offset, top: center, marginTop: -9 },
    "bottom-right": { right: offset, bottom: offset },
    bottom: { left: center, bottom: offset, marginLeft: -9 },
    "bottom-left": { left: offset, bottom: offset },
    left: { left: offset, top: center, marginTop: -9 },
  };
  return positions[handle];
}

function CropBox({
  value,
  imageRect,
  onChange,
}: {
  value: NormalizedRect;
  imageRect: { left: number; top: number; width: number; height: number };
  onChange: (next: NormalizedRect) => void;
}) {
  const valueRef = useRef(value);
  const startRef = useRef(value);

  useEffect(() => { valueRef.current = value; }, [value]);

  const moveResponder = useMemo(
    () => PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { startRef.current = valueRef.current; },
      onPanResponderMove: (_, gesture) => {
        if (!imageRect.width || !imageRect.height) return;
        const next = {
          ...startRef.current,
          x: clamp(startRef.current.x + gesture.dx / imageRect.width, 0, 1 - startRef.current.width),
          y: clamp(startRef.current.y + gesture.dy / imageRect.height, 0, 1 - startRef.current.height),
        };
        valueRef.current = next;
        onChange(next);
      },
    }),
    [imageRect.height, imageRect.width, onChange]
  );

  const makeHandleResponder = (handle: CropHandle) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => { startRef.current = valueRef.current; },
      onPanResponderMove: (_, gesture) => {
        if (!imageRect.width || !imageRect.height) return;
        const next = resizeCropRect(
          startRef.current,
          handle,
          gesture.dx / imageRect.width,
          gesture.dy / imageRect.height
        );
        valueRef.current = next;
        onChange(next);
      },
    });

  const handles = useMemo(
    () => ([
      "top-left", "top", "top-right", "right",
      "bottom-right", "bottom", "bottom-left", "left",
    ] as CropHandle[]).map((handle) => ({ handle, responder: makeHandleResponder(handle) })),
    [imageRect.height, imageRect.width, onChange]
  );

  return (
    <View
      {...moveResponder.panHandlers}
      style={[
        styles.cropBox,
        {
          left: imageRect.left + value.x * imageRect.width,
          top: imageRect.top + value.y * imageRect.height,
          width: value.width * imageRect.width,
          height: value.height * imageRect.height,
        },
      ]}
    >
      <View style={styles.cropGridVerticalOne} />
      <View style={styles.cropGridVerticalTwo} />
      <View style={styles.cropGridHorizontalOne} />
      <View style={styles.cropGridHorizontalTwo} />
      {handles.map(({ handle, responder }) => (
        <View key={handle} {...responder.panHandlers} style={[styles.cropHandle, cropHandlePosition(handle)]} />
      ))}
    </View>
  );
}

function DraggableElementOverlay({
  element,
  frame,
  active,
  selected,
  onSelect,
  onChange,
}: {
  element: StudioElementLayer;
  frame: { width: number; height: number };
  active: boolean;
  selected: boolean;
  onSelect: () => void;
  onChange: (patch: Partial<StudioElementLayer>) => void;
}) {
  const startRef = useRef(element);
  const currentRef = useRef(element);
  useEffect(() => { currentRef.current = element; }, [element]);

  const moveResponder = useMemo(
    () => PanResponder.create({
      onStartShouldSetPanResponder: () => active,
      onMoveShouldSetPanResponder: () => active,
      onPanResponderGrant: () => { onSelect(); startRef.current = currentRef.current; },
      onPanResponderMove: (_, gesture) => {
        if (!frame.width || !frame.height) return;
        const next = {
          x: clamp(startRef.current.x + gesture.dx / frame.width, 0.02, 0.98),
          y: clamp(startRef.current.y + gesture.dy / frame.height, 0.02, 0.98),
        };
        currentRef.current = { ...currentRef.current, ...next };
        onChange(next);
      },
    }),
    [active, frame.height, frame.width, onChange, onSelect]
  );

  const resizeResponder = useMemo(
    () => PanResponder.create({
      onStartShouldSetPanResponder: () => active,
      onMoveShouldSetPanResponder: () => active,
      onPanResponderGrant: () => { onSelect(); startRef.current = currentRef.current; },
      onPanResponderMove: (_, gesture) => {
        if (!frame.width || !frame.height) return;
        const next = {
          width: clamp(startRef.current.width + gesture.dx / frame.width, 0.04, 0.9),
          height: clamp(startRef.current.height + gesture.dy / frame.height, 0.02, 0.9),
        };
        currentRef.current = { ...currentRef.current, ...next };
        onChange(next);
      },
    }),
    [active, frame.height, frame.width, onChange, onSelect]
  );

  const width = Math.max(10, element.width * frame.width);
  const height = Math.max(4, element.height * frame.height);
  const left = clamp(element.x * frame.width - width / 2, 0, Math.max(0, frame.width - width));
  const top = clamp(element.y * frame.height - height / 2, 0, Math.max(0, frame.height - height));

  return (
    <Pressable
      onPress={onSelect}
      {...moveResponder.panHandlers}
      style={[styles.elementShell, { left, top, width, height }, selected && active && styles.elementSelected]}
    >
      <View
        style={[
          styles.elementShape,
          element.kind === "circle" && { borderRadius: Math.min(width, height) / 2 },
          element.kind === "line"
            ? { height: Math.max(2, element.strokeWidth), top: Math.max(0, height / 2 - element.strokeWidth / 2), borderWidth: 0, backgroundColor: element.color }
            : { borderColor: element.color, borderWidth: element.strokeWidth },
        ]}
      />
      {selected && active ? <View {...resizeResponder.panHandlers} style={styles.elementResizeHandle} /> : null}
    </Pressable>
  );
}

function RailButton({
  icon,
  label,
  selected,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.railButton, selected && styles.railButtonActive]}
    >
      {icon}
      <Text style={styles.railText}>{label}</Text>
    </Pressable>
  );
}

function ImageEditPanel(props: {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onRotate: () => void;
  onFlipHorizontal: () => void;
  onFlipVertical: () => void;
  onResize: (width: number) => void;
  onReplace: () => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Edit</Text>
      <View style={styles.actionGrid}>
        <ActionButton icon={<Undo2 size={18} color="#111827" />} label="Undo" disabled={!props.canUndo} onPress={props.onUndo} />
        <ActionButton icon={<Redo2 size={18} color="#111827" />} label="Redo" disabled={!props.canRedo} onPress={props.onRedo} />
        <ActionButton icon={<RotateCw size={18} color="#111827" />} label="Rotate" onPress={props.onRotate} />
        <ActionButton icon={<FlipHorizontal2 size={18} color="#111827" />} label="Flip H" onPress={props.onFlipHorizontal} />
        <ActionButton icon={<FlipVertical2 size={18} color="#111827" />} label="Flip V" onPress={props.onFlipVertical} />
        <ActionButton icon={<Replace size={18} color="#111827" />} label="Replace" onPress={props.onReplace} />
      </View>
      <Text style={styles.panelLabel}>Resize</Text>
      <View style={styles.choiceRow}>
        <Choice label="720p" onPress={() => props.onResize(720)} />
        <Choice label="1080p" onPress={() => props.onResize(1080)} />
        <Choice label="1440p" onPress={() => props.onResize(1440)} />
      </View>
    </View>
  );
}

function CropPanel({
  onRatio,
  onReset,
  onApply,
}: {
  onRatio: (ratio: number) => void;
  onReset: () => void;
  onApply: () => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Crop</Text>
      <Text style={styles.panelHint}>
        Drag inside the frame to move it. Drag any corner or edge handle to resize freely.
      </Text>
      <View style={styles.choiceRow}>
        <Choice label="1:1" onPress={() => onRatio(1)} />
        <Choice label="4:5" onPress={() => onRatio(4 / 5)} />
        <Choice label="9:16" onPress={() => onRatio(9 / 16)} />
        <Choice label="16:9" onPress={() => onRatio(16 / 9)} />
        <Choice label="Reset" onPress={onReset} />
      </View>
      <Pressable onPress={onApply} style={styles.primaryButton}>
        <Check size={18} color="#fff" />
        <Text style={styles.primaryButtonText}>Apply crop</Text>
      </Pressable>
    </View>
  );
}

function TextPanel({
  overlay,
  onChange,
}: {
  overlay: StudioTextOverlay;
  onChange: (patch: Partial<StudioTextOverlay>) => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Text</Text>
      <TextInput
        value={overlay.text}
        onChangeText={(text) => onChange({ text })}
        placeholder="Type text"
        placeholderTextColor="#9ca3af"
        style={styles.textInput}
      />
      <Text style={styles.panelHint}>
        Drag the text directly on the media to position it.
      </Text>
      <View style={styles.choiceRow}>
        {(["small", "medium", "large"] as const).map((size) => (
          <Choice
            key={size}
            selected={overlay.size === size}
            label={size}
            onPress={() => onChange({ size })}
          />
        ))}
      </View>
      <View style={styles.choiceRow}>
        {(["regular", "bold", "serif", "mono"] as const).map((fontStyle) => (
          <Choice
            key={fontStyle}
            selected={overlay.fontStyle === fontStyle}
            label={fontStyle}
            onPress={() => onChange({ fontStyle })}
          />
        ))}
      </View>
      <View style={styles.choiceRow}>
        <Choice
          selected={overlay.color === "#ffffff"}
          label="White"
          onPress={() => onChange({ color: "#ffffff" })}
        />
        <Choice
          selected={overlay.color === "#111827"}
          label="Black"
          onPress={() => onChange({ color: "#111827" })}
        />
        <Choice
          selected={overlay.background}
          label="Background"
          onPress={() => onChange({ background: !overlay.background })}
        />
      </View>
    </View>
  );
}

function VideoSpeedPanel({
  manifest,
  onChange,
}: {
  manifest: StudioEditManifest;
  onChange: (next: StudioEditManifest) => void;
}) {
  const video = manifest.video!;
  const update = (patch: Partial<NonNullable<StudioEditManifest["video"]>>) =>
    onChange({ ...manifest, video: { ...video, ...patch } });
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Speed & sound</Text>
      <View style={styles.choiceRow}>
        {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
          <Choice
            key={rate}
            selected={video.playbackRate === rate}
            label={`${rate}×`}
            onPress={() => update({ playbackRate: rate })}
          />
        ))}
      </View>
      <Pressable
        onPress={() => update({ muted: !video.muted })}
        style={styles.secondaryButton}
      >
        {video.muted ? (
          <VolumeX size={18} color="#111827" />
        ) : (
          <Volume2 size={18} color="#111827" />
        )}
        <Text style={styles.secondaryButtonText}>
          {video.muted ? "Original audio off" : "Original audio on"}
        </Text>
      </Pressable>
    </View>
  );
}

function VideoTrimPanel({
  manifest,
  onChange,
  durationSeconds,
}: {
  manifest: StudioEditManifest;
  onChange: (next: StudioEditManifest) => void;
  durationSeconds: number;
}) {
  const video = manifest.video!;
  const end = video.trimEndSeconds ?? durationSeconds;
  const update = (patch: Partial<NonNullable<StudioEditManifest["video"]>>) =>
    onChange({ ...manifest, video: { ...video, ...patch } });
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Trim</Text>
      <Text style={styles.panelHint}>
        {video.trimStartSeconds.toFixed(1)}s – {end.toFixed(1)}s ·{" "}
        {Math.max(0, end - video.trimStartSeconds).toFixed(1)}s
      </Text>
      <View style={styles.actionGrid}>
        <StepButton
          label="Start −"
          onPress={() =>
            update({
              trimStartSeconds: Math.max(
                0,
                video.trimStartSeconds - 0.5
              ),
            })
          }
        />
        <StepButton
          label="Start +"
          onPress={() =>
            update({
              trimStartSeconds: Math.min(
                Math.max(0, end - 0.5),
                video.trimStartSeconds + 0.5
              ),
            })
          }
        />
        <StepButton
          label="End −"
          onPress={() =>
            update({
              trimEndSeconds: Math.max(
                video.trimStartSeconds + 0.5,
                end - 0.5
              ),
            })
          }
        />
        <StepButton
          label="End +"
          onPress={() =>
            update({
              trimEndSeconds: Math.min(
                durationSeconds || end + 0.5,
                end + 0.5
              ),
            })
          }
        />
      </View>
    </View>
  );
}

function LayoutPanel({
  canvas,
  onChange,
  projectType,
}: {
  canvas: NonNullable<StudioEditManifest["canvas"]>;
  onChange: (patch: Partial<NonNullable<StudioEditManifest["canvas"]>>) => void;
  projectType: StudioProjectType;
}) {
  const ratios = [
    { label: "Original", value: null },
    { label: "1:1", value: 1 },
    { label: "4:5", value: 4 / 5 },
    { label: "9:16", value: 9 / 16 },
    { label: "16:9", value: 16 / 9 },
  ];
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Layout</Text>
      <Text style={styles.panelHint}>
        Choose how the {projectType === "image" ? "photo" : "video"} fits inside the final post.
      </Text>
      <Text style={styles.panelLabel}>Canvas</Text>
      <View style={styles.choiceRow}>
        {ratios.map((ratio) => (
          <Choice
            key={ratio.label}
            label={ratio.label}
            selected={ratio.value == null ? canvas.aspectRatio == null : Math.abs((canvas.aspectRatio || 0) - ratio.value) < 0.001}
            onPress={() => onChange({ aspectRatio: ratio.value })}
          />
        ))}
      </View>
      <Text style={styles.panelLabel}>Media fit</Text>
      <View style={styles.choiceRow}>
        <Choice label="Fit" selected={canvas.fit === "contain"} onPress={() => onChange({ fit: "contain" })} />
        <Choice label="Fill" selected={canvas.fit === "cover"} onPress={() => onChange({ fit: "cover" })} />
      </View>
      <Text style={styles.panelLabel}>Background</Text>
      <View style={styles.choiceRow}>
        <Choice label="Black" selected={canvas.background === "#000000"} onPress={() => onChange({ background: "#000000" })} />
        <Choice label="White" selected={canvas.background === "#ffffff"} onPress={() => onChange({ background: "#ffffff" })} />
      </View>
    </View>
  );
}

function ElementsPanel({
  elements,
  selectedElementId,
  onAdd,
  onSelect,
  onChange,
  onDelete,
}: {
  elements: StudioElementLayer[];
  selectedElementId: string;
  onAdd: (kind: StudioElementLayer["kind"]) => void;
  onSelect: (elementId: string) => void;
  onChange: (elementId: string, patch: Partial<StudioElementLayer>) => void;
  onDelete: (elementId: string) => void;
}) {
  const selected = elements.find((element) => element.id === selectedElementId);
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Elements</Text>
      <Text style={styles.panelHint}>
        Add an outline shape, then drag it on the media. Use its corner handle to resize.
      </Text>
      <View style={styles.actionGrid}>
        <ActionButton icon={<Square size={18} color="#111827" />} label="Rectangle" onPress={() => onAdd("rectangle")} />
        <ActionButton icon={<Circle size={18} color="#111827" />} label="Circle" onPress={() => onAdd("circle")} />
        <ActionButton icon={<Minus size={18} color="#111827" />} label="Line" onPress={() => onAdd("line")} />
      </View>
      {selected ? (
        <>
          <Text style={styles.panelLabel}>Selected element</Text>
          <View style={styles.choiceRow}>
            <Choice label="White" selected={selected.color === "#ffffff"} onPress={() => onChange(selected.id, { color: "#ffffff" })} />
            <Choice label="Black" selected={selected.color === "#111111"} onPress={() => onChange(selected.id, { color: "#111111" })} />
            <Choice label="Thin" selected={selected.strokeWidth === 2} onPress={() => onChange(selected.id, { strokeWidth: 2 })} />
            <Choice label="Thick" selected={selected.strokeWidth === 5} onPress={() => onChange(selected.id, { strokeWidth: 5 })} />
          </View>
          <Pressable onPress={() => onDelete(selected.id)} style={styles.deleteElementButton}>
            <Trash2 size={17} color="#991b1b" />
            <Text style={styles.deleteElementText}>Delete selected element</Text>
          </Pressable>
        </>
      ) : elements.length ? (
        <Text style={styles.panelHint}>Tap an element on the preview to select it.</Text>
      ) : null}
      {elements.length ? (
        <View style={styles.elementList}>
          {elements.map((element, index) => (
            <Pressable
              key={element.id}
              onPress={() => onSelect(element.id)}
              style={[styles.elementListRow, element.id === selectedElementId && styles.elementListRowSelected]}
            >
              <Text style={styles.layerTitle}>{index + 1}. {element.kind}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function LayersPanel({
  projectType,
  hasText,
  elements,
  selectedElementId,
  onMedia,
  onText,
  onSelectElement,
  onRemoveText,
  onRemoveElement,
}: {
  projectType: StudioProjectType;
  hasText: boolean;
  elements: StudioElementLayer[];
  selectedElementId: string;
  onMedia: () => void;
  onText: () => void;
  onSelectElement: (elementId: string) => void;
  onRemoveText: () => void;
  onRemoveElement: (elementId: string) => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Layers</Text>
      <Pressable onPress={onMedia} style={styles.layerRow}>
        <ImageIcon size={19} color="#111827" />
        <View style={{ flex: 1 }}>
          <Text style={styles.layerTitle}>{projectType === "image" ? "Photo" : "Video"}</Text>
          <Text style={styles.layerText}>Base media</Text>
        </View>
      </Pressable>
      <Pressable onPress={onText} style={styles.layerRow}>
        <Type size={19} color="#111827" />
        <View style={{ flex: 1 }}>
          <Text style={styles.layerTitle}>Text</Text>
          <Text style={styles.layerText}>{hasText ? "Movable text layer" : "Add text layer"}</Text>
        </View>
        {hasText ? (
          <Pressable onPress={onRemoveText} style={styles.removeTextButton}>
            <Text style={styles.removeText}>Remove</Text>
          </Pressable>
        ) : null}
      </Pressable>
      {elements.map((element, index) => (
        <Pressable
          key={element.id}
          onPress={() => onSelectElement(element.id)}
          style={[styles.layerRow, selectedElementId === element.id && styles.layerRowSelected]}
        >
          <Shapes size={19} color="#111827" />
          <View style={{ flex: 1 }}>
            <Text style={styles.layerTitle}>{element.kind} {index + 1}</Text>
            <Text style={styles.layerText}>Movable element</Text>
          </View>
          <Pressable onPress={() => onRemoveElement(element.id)} style={styles.removeTextButton}>
            <Text style={styles.removeText}>Remove</Text>
          </Pressable>
        </Pressable>
      ))}
    </View>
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
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Post</Text>
      <TextInput
        value={caption}
        onChangeText={(value) => onCaption(value.slice(0, 2200))}
        multiline
        placeholder="Write a caption"
        placeholderTextColor="#9ca3af"
        style={[styles.textInput, styles.captionInput]}
      />
      <View style={styles.choiceRow}>
        <Choice
          selected={visibility === "public"}
          label="Everyone"
          onPress={() => onVisibility("public")}
        />
        <Choice
          selected={visibility === "followers"}
          label="Followers"
          onPress={() => onVisibility("followers")}
        />
      </View>
      <View style={styles.switchRow}>
        <Text style={styles.layerTitle}>Allow comments</Text>
        <Switch
          value={allowComments}
          onValueChange={onAllowComments}
          trackColor={{ false: "#d1d5db", true: "#111827" }}
        />
      </View>
      <Pressable onPress={onPublish} style={styles.primaryButton}>
        <Send size={18} color="#fff" />
        <Text style={styles.primaryButtonText}>Publish</Text>
      </Pressable>
    </View>
  );
}

function ActionButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[styles.actionButton, disabled && { opacity: 0.35 }]}
    >
      {icon}
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function StepButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.actionButton}>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function Choice({
  selected,
  label,
  onPress,
}: {
  selected?: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text
        style={[
          styles.choiceText,
          selected && styles.choiceTextSelected,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#0b0b0b" },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: "#0b0b0b",
  },
  loadingText: { color: "#fff", fontWeight: "800" },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#2a2a2a",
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
  titleInput: {
    flex: 1,
    color: "#fff",
    fontWeight: "900",
    fontSize: 14,
    paddingHorizontal: 8,
  },
  previewArea: {
    height: 410,
    flexDirection: "row",
    backgroundColor: "#0b0b0b",
    paddingBottom: 8,
  },
  leftRail: {
    width: 58,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 5,
  },
  railButton: {
    width: 50,
    minHeight: 50,
    borderWidth: 1,
    borderColor: "#3f3f46",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  railButtonActive: { borderColor: "#fff", backgroundColor: "#18181b" },
  railText: { color: "#fff", fontSize: 8, fontWeight: "800" },
  previewShell: {
    flex: 1,
    marginRight: 8,
    backgroundColor: "#050505",
    borderRadius: 12,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    padding: 6,
  },
  canvasStage: {
    position: "relative",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  preview: { width: "100%", height: "100%" },
  dragTextShell: {
    position: "absolute",
    maxWidth: "78%",
    padding: 5,
  },
  dragTextActive: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#fff",
    borderRadius: 8,
  },
  dragText: {
    textShadowColor: "rgba(0,0,0,0.72)",
    textShadowRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 7,
    overflow: "hidden",
  },
  dragTextBackground: { backgroundColor: "rgba(0,0,0,0.42)" },
  cropBox: {
    position: "absolute",
    borderWidth: 2,
    borderColor: "#fff",
    backgroundColor: "rgba(255,255,255,0.03)",
  },
  cropGridVerticalOne: {
    position: "absolute",
    left: "33.333%",
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.6)",
  },
  cropGridVerticalTwo: {
    position: "absolute",
    left: "66.666%",
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.6)",
  },
  cropGridHorizontalOne: {
    position: "absolute",
    top: "33.333%",
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.6)",
  },
  cropGridHorizontalTwo: {
    position: "absolute",
    top: "66.666%",
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.6)",
  },
  cropHandle: {
    position: "absolute",
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#fff",
    borderWidth: 3,
    borderColor: "#111827",
  },
  elementShell: {
    position: "absolute",
  },
  elementShape: {
    ...StyleSheet.absoluteFillObject,
  },
  elementSelected: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#ffffff",
  },
  elementResizeHandle: {
    position: "absolute",
    right: -9,
    bottom: -9,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#ffffff",
    borderWidth: 2,
    borderColor: "#111827",
  },
  bottomTools: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "stretch",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#2a2a2a",
    backgroundColor: "#0b0b0b",
  },
  bottomTool: {
    width: 66,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    opacity: 0.62,
  },
  bottomToolActive: { opacity: 1, borderBottomWidth: 2, borderBottomColor: "#fff" },
  bottomToolText: { color: "#fff", fontSize: 9, fontWeight: "800" },
  panelScroll: { flex: 1, backgroundColor: "#fff" },
  panelContent: { padding: 12, paddingBottom: 30 },
  panel: { gap: 10 },
  panelTitle: { color: "#111827", fontSize: 17, fontWeight: "900" },
  panelLabel: {
    color: "#475569",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 8,
  },
  panelHint: { color: "#6b7280", fontSize: 11, lineHeight: 16 },
  actionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actionButton: {
    width: "31%",
    minHeight: 52,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  actionText: { color: "#111827", fontSize: 10, fontWeight: "800" },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  choiceSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  choiceText: { color: "#4b5563", fontSize: 11, fontWeight: "800", textTransform: "capitalize" },
  choiceTextSelected: { color: "#fff" },
  textInput: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 10,
    color: "#111827",
    fontWeight: "700",
  },
  captionInput: { minHeight: 74, textAlignVertical: "top" },
  layerRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e5e7eb",
  },
  layerRowSelected: {
    borderColor: "#111827",
    backgroundColor: "#f1f5f9",
  },
  layerTitle: { color: "#111827", fontWeight: "900" },
  layerText: { color: "#6b7280", fontSize: 10, marginTop: 2 },
  removeTextButton: { paddingHorizontal: 8, paddingVertical: 5 },
  removeText: { color: "#b91c1c", fontSize: 10, fontWeight: "900" },
  deleteElementButton: {
    marginTop: 4,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fff1f2",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  deleteElementText: {
    color: "#991b1b",
    fontSize: 11,
    fontWeight: "900",
  },
  elementList: {
    marginTop: 5,
    gap: 6,
  },
  elementListRow: {
    minHeight: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#dbe1e8",
    backgroundColor: "#ffffff",
    justifyContent: "center",
    paddingHorizontal: 11,
  },
  elementListRowSelected: {
    borderColor: "#111827",
    backgroundColor: "#f1f5f9",
  },
  primaryButton: {
    height: 45,
    borderRadius: 13,
    backgroundColor: "#111827",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 3,
  },
  primaryButtonText: { color: "#fff", fontWeight: "900" },
  secondaryButton: {
    height: 43,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d1d5db",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  secondaryButtonText: { color: "#111827", fontWeight: "900" },
  switchRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  blocker: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.76)",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  blockerText: { color: "#fff", fontWeight: "900" },
});
