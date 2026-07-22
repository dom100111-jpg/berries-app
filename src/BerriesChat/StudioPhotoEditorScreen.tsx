import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import {
  useCanvasRef,
} from "@shopify/react-native-skia";
import { router } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Blend,
  BringToFront,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Crop,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Frame,
  Image as ImageIcon,
  Layers3,
  Lock,
  Maximize2,
  Mic,
  Palette,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Send,
  Share2,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sticker,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  WandSparkles,
  X,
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
  Image as RNImage,
  KeyboardAvoidingView,
  Modal,
  Platform,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import {
  ensureStudioSourceLocal,
  loadStudioProject,
  publishStudioProject,
  saveStudioProject,
  uploadStudioFile,
} from "./StudioEngine";
import StudioAIImagePanel from "./StudioAIImagePanel";
import {
  runStudioAIImage,
  type StudioAIImageAction,
} from "./StudioAIImageEngine";
import type {
  StudioAIImagePlacement,
  StudioAIImageResult,
} from "./StudioAIImageEngine";
import StudioPhotoCanvas from "./StudioPhotoCanvas";
import type {
  StudioEditManifest,
  StudioPhotoAdjustments,
  StudioPhotoFilterId,
  StudioPhotoImageLayer,
  StudioPhotoLayer,
  StudioPhotoShapeKind,
  StudioPhotoShapeLayer,
  StudioPhotoStickerLayer,
  StudioPhotoTextLayer,
  StudioProject,
} from "./StudioTypes";
import {
  autoEnhanceAdjustments,
  BACKGROUND_COLORS,
  cloneLayer,
  COLLAGE_LAYOUTS,
  createBasePhotoLayer,
  LAYER_COLORS,
  nextZIndex,
  normalizePhotoManifest,
  PHOTO_FILTERS,
  reorderLayers,
  STICKER_EMOJIS,
} from "./StudioPhotoUtils";

type PhotoTool =
  | "adjust"
  | "filters"
  | "text"
  | "elements"
  | "photos"
  | "collage"
  | "background"
  | "ai"
  | "layers"
  | "export";

type AIRoomTab = "filters" | "retouch" | "edit" | "elements" | "ai";

type Props = {
  initialProject: StudioProject;
};

type CropRect = { x: number; y: number; width: number; height: number };

const PHOTO_TOOLS: Array<{
  id: PhotoTool;
  label: string;
  icon: React.ReactNode;
}> = [
  {
    id: "adjust",
    label: "Adjust",
    icon: <SlidersHorizontal size={19} color="#ffffff" />,
  },
  {
    id: "filters",
    label: "Filters",
    icon: <Blend size={19} color="#ffffff" />,
  },
  {
    id: "text",
    label: "Text",
    icon: <Type size={19} color="#ffffff" />,
  },
  {
    id: "elements",
    label: "Elements",
    icon: <Shapes size={19} color="#ffffff" />,
  },
  {
    id: "photos",
    label: "Photos",
    icon: <ImageIcon size={19} color="#ffffff" />,
  },
  {
    id: "collage",
    label: "Collage",
    icon: <Maximize2 size={19} color="#ffffff" />,
  },
  {
    id: "background",
    label: "Canvas",
    icon: <Palette size={19} color="#ffffff" />,
  },
  {
    id: "ai",
    label: "AI Edit",
    icon: <Sparkles size={19} color="#ffffff" />,
  },
  {
    id: "layers",
    label: "Layers",
    icon: <Layers3 size={19} color="#ffffff" />,
  },
  {
    id: "export",
    label: "Export",
    icon: <Send size={19} color="#ffffff" />,
  },
];

const AI_ROOM_TABS: Array<{
  id: AIRoomTab;
  label: string;
  icon: (color: string) => React.ReactNode;
}> = [
  {
    id: "filters",
    label: "Filters",
    icon: (color) => <Blend size={22} color={color} />,
  },
  {
    id: "retouch",
    label: "Retouch",
    icon: (color) => <Frame size={22} color={color} />,
  },
  {
    id: "edit",
    label: "Edit",
    icon: (color) => <SlidersHorizontal size={22} color={color} />,
  },
  {
    id: "elements",
    label: "Elements",
    icon: (color) => <Palette size={22} color={color} />,
  },
  {
    id: "ai",
    label: "AI edit",
    icon: (color) => <Sparkles size={22} color={color} />,
  },
];

const AI_PROMPT_CHIPS: Array<{
  label: string;
  action: StudioAIImageAction;
  prompt: string;
}> = [
  {
    label: "Make it shine",
    action: "retouch",
    prompt: "Make this photo brighter, cleaner, and more polished while keeping it natural.",
  },
  {
    label: "Remove background",
    action: "remove-background",
    prompt: "",
  },
  {
    label: "Remove unwanted objects",
    action: "remove-object",
    prompt: "Remove the unwanted object and fill the scene naturally.",
  },
  {
    label: "Spring pixel 3D",
    action: "restyle",
    prompt: "Restyle this photo as a clean spring pixel 3D scene with soft lighting.",
  },
  {
    label: "Add a pop of color",
    action: "restyle",
    prompt: "Add a tasteful pop of color while preserving the subject and composition.",
  },
];

const AI_FILTER_PRESETS: Array<{
  id: StudioPhotoFilterId;
  label: string;
  category: string;
}> = [
  { id: "original", label: "Original", category: "For you" },
  { id: "film", label: "Soft Luxe", category: "For you" },
  { id: "vivid", label: "Ocean Glow", category: "Hits" },
  { id: "warm", label: "Peach Glow", category: "Life" },
  { id: "cool", label: "Night Scene", category: "Landscape" },
  { id: "sepia", label: "Moody", category: "Movie" },
];

const AI_RETOUCH_PRESETS: Array<{
  label: string;
  subtitle: string;
  adjustments: Partial<StudioPhotoAdjustments>;
  filter?: StudioPhotoFilterId;
}> = [
  {
    label: "None",
    subtitle: "Original",
    adjustments: {},
    filter: "original",
  },
  {
    label: "Cherry Snow",
    subtitle: "Auto style",
    filter: "pastel",
    adjustments: { brightness: 8, exposure: 4, saturation: 8, warmth: -4, shadows: 12 },
  },
  {
    label: "Dolly Classic",
    subtitle: "Face",
    filter: "warm",
    adjustments: { brightness: 10, contrast: 4, saturation: 5, highlights: -8, sharpness: 10 },
  },
  {
    label: "Retro Contrast",
    subtitle: "Body",
    filter: "film",
    adjustments: { contrast: 16, saturation: -4, fade: 8, vignette: 10 },
  },
];

const ADJUSTMENTS: Array<{
  key: keyof StudioPhotoAdjustments;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: "brightness", label: "Brightness", min: -100, max: 100, step: 1 },
  { key: "contrast", label: "Contrast", min: -100, max: 100, step: 1 },
  { key: "saturation", label: "Saturation", min: -100, max: 100, step: 1 },
  { key: "exposure", label: "Exposure", min: -80, max: 80, step: 1 },
  { key: "warmth", label: "Warmth", min: -100, max: 100, step: 1 },
  { key: "tint", label: "Tint", min: -100, max: 100, step: 1 },
  { key: "highlights", label: "Highlights", min: -100, max: 100, step: 1 },
  { key: "shadows", label: "Shadows", min: -100, max: 100, step: 1 },
  { key: "fade", label: "Fade", min: 0, max: 100, step: 1 },
  { key: "blur", label: "Blur", min: 0, max: 40, step: 1 },
  { key: "sharpness", label: "Sharpness", min: 0, max: 100, step: 1 },
  { key: "vignette", label: "Vignette", min: 0, max: 100, step: 1 },
];

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function inferImageMime(asset: ImagePicker.ImagePickerAsset) {
  if (asset.mimeType?.startsWith("image/")) return asset.mimeType;
  const lower = asset.uri.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".heic") || lower.endsWith(".heif")) return "image/heic";
  return "image/jpeg";
}

function readImageSize(uri: string) {
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    RNImage.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      reject
    );
  });
}

async function ensureLocalImage(uri: string) {
  if (!/^https?:\/\//i.test(uri)) return uri;
  const cache = FileSystem.cacheDirectory;
  if (!cache) throw new Error("The device cache is unavailable.");
  const extension = uri.toLowerCase().includes(".png") ? "png" : "jpg";
  const destination = `${cache}berries-photo-crop-${Date.now()}.${extension}`;
  const result = await FileSystem.downloadAsync(uri, destination);
  return result.uri;
}

function normalizeLayerOrder(layers: StudioPhotoLayer[]) {
  return [...layers]
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((layer, index) => ({ ...layer, zIndex: index }));
}

function createTextLayer(zIndex: number): StudioPhotoTextLayer {
  return {
    id: `text-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "text",
    text: "Double tap to edit",
    x: 0.5,
    y: 0.78,
    width: 0.72,
    height: 0.18,
    rotation: 0,
    opacity: 1,
    zIndex,
    visible: true,
    locked: false,
    color: "#ffffff",
    backgroundColor: "#000000",
    backgroundOpacity: 0.35,
    fontFamily: "sans",
    fontWeight: "bold",
    fontStyle: "normal",
    fontSize: 54,
    align: "center",
    letterSpacing: 0,
    lineHeight: 1.12,
  };
}

function createShapeLayer(
  shape: StudioPhotoShapeKind,
  zIndex: number
): StudioPhotoShapeLayer {
  return {
    id: `shape-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "shape",
    shape,
    x: 0.5,
    y: 0.5,
    width: shape === "line" ? 0.52 : 0.3,
    height: shape === "line" ? 0.04 : 0.24,
    rotation: 0,
    opacity: 1,
    zIndex,
    visible: true,
    locked: false,
    fillColor: shape === "line" ? "transparent" : "#ffffff",
    strokeColor: "#ffffff",
    strokeWidth: shape === "line" ? 8 : 0,
    cornerRadius: 0.08,
  };
}

function createStickerLayer(
  emoji: string,
  zIndex: number
): StudioPhotoStickerLayer {
  return {
    id: `sticker-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "sticker",
    emoji,
    x: 0.5,
    y: 0.5,
    width: 0.22,
    height: 0.22,
    rotation: 0,
    opacity: 1,
    zIndex,
    visible: true,
    locked: false,
    backgroundColor: "transparent",
  };
}

function createAIImageLayer(
  result: StudioAIImageResult,
  zIndex: number
): StudioPhotoImageLayer {
  const ratio = Math.max(0.2, result.width / Math.max(1, result.height));
  const width = ratio >= 1 ? 0.82 : Math.min(0.82, 0.82 * ratio);
  const height = ratio >= 1 ? Math.min(0.82, 0.82 / ratio) : 0.82;
  return {
    id: `ai-image-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: "image",
    sourceUrl: result.sourceUrl,
    sourceStoragePath: result.storagePath,
    pixelWidth: result.width,
    pixelHeight: result.height,
    x: 0.5,
    y: 0.5,
    width,
    height,
    rotation: 0,
    opacity: 1,
    zIndex,
    visible: true,
    locked: false,
    fit: "contain",
    flipX: false,
    flipY: false,
    filter: "original",
    adjustments: {},
    mask: "none",
    borderColor: "#ffffff",
    borderWidth: 0,
    cornerRadius: 0,
  };
}

export default function StudioPhotoEditorScreen({ initialProject }: Props) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const opensAsAIEditRoom = String(
    initialProject.edit_manifest?.templateId || ""
  ).includes("ai");
  const [project, setProject] = useState(initialProject);
  const [manifest, setManifest] = useState<StudioEditManifest>(() =>
    normalizePhotoManifest(initialProject)
  );
  const [sourceUri, setSourceUri] = useState("");
  const [activeTool, setActiveTool] = useState<PhotoTool>(
    opensAsAIEditRoom ? "ai" : "adjust"
  );
  const [aiRoomTab, setAiRoomTab] = useState<AIRoomTab>(
    opensAsAIEditRoom ? "ai" : "edit"
  );
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiPromptAction, setAiPromptAction] =
    useState<StudioAIImageAction>("retouch");
  const [selectedLayerId, setSelectedLayerId] = useState("base-photo");
  const [past, setPast] = useState<StudioEditManifest[]>([]);
  const [future, setFuture] = useState<StudioEditManifest[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [caption, setCaption] = useState("");
  const [cropTarget, setCropTarget] = useState<StudioPhotoImageLayer | null>(null);
  const [visibility, setVisibility] = useState<"public" | "followers">("public");
  const [allowComments, setAllowComments] = useState(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transientHistoryRef = useRef<StudioEditManifest | null>(null);
  const canvasRef = useCanvasRef();
  const exportCanvasRef = useCanvasRef();

  const photo = manifest.photo!;
  const layers = photo.layers;
  const selectedLayer =
    layers.find((layer) => layer.id === selectedLayerId) || null;
  const selectedImageLayer =
    selectedLayer?.kind === "image" ? selectedLayer : null;
  const selectedTextLayer =
    selectedLayer?.kind === "text" ? selectedLayer : null;
  const baseImageLayer =
    layers.find(
      (layer): layer is StudioPhotoImageLayer =>
        layer.kind === "image" && layer.id === "base-photo"
    ) || null;
  const aiTargetLayer = selectedImageLayer || baseImageLayer;
  const editingMainPhoto =
    !selectedImageLayer || selectedImageLayer.id === "base-photo";
  const activeAdjustments = editingMainPhoto
    ? photo.adjustments
    : { ...photo.adjustments, ...(selectedImageLayer.adjustments || {}) };
  const activeFilter = editingMainPhoto
    ? photo.filter
    : selectedImageLayer.filter || photo.filter;

  useEffect(() => {
    let active = true;
    ensureStudioSourceLocal(initialProject)
      .then((uri) => {
        if (active) setSourceUri(uri);
      })
      .catch((error: any) => {
        Alert.alert(
          "Photo unavailable",
          error?.message || "Could not open this Studio photo."
        );
      });
    return () => {
      active = false;
    };
  }, [initialProject]);

  useEffect(() => {
    if (!project.id || busy) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveStudioProject(project.id, {
        title: project.title,
        edit_manifest: manifest,
      })
        .then((saved) => setProject(saved))
        .catch((error) => console.log("STUDIO PHOTO AUTOSAVE", error));
    }, 900);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [busy, manifest, project.id, project.title]);

  const aspectRatio =
    manifest.canvas?.aspectRatio ||
    manifest.aspectRatio ||
    (project.width && project.height
      ? project.width / project.height
      : 1);
  const isAIRoom = String(
    manifest.templateId || project.edit_manifest?.templateId || ""
  ).includes("ai");
  const maxPreviewWidth = Math.max(220, screenWidth - 24);
  const maxPreviewHeight = Math.min(440, screenHeight * 0.48);
  const previewSize = useMemo(() => {
    let width = maxPreviewWidth;
    let height = width / Math.max(0.2, aspectRatio);
    if (height > maxPreviewHeight) {
      height = maxPreviewHeight;
      width = height * aspectRatio;
    }
    return {
      width: Math.max(160, width),
      height: Math.max(160, height),
    };
  }, [aspectRatio, maxPreviewHeight, maxPreviewWidth]);
  const aiPreviewSize = useMemo(() => {
    const maxWidth = Math.max(220, screenWidth - 24);
    const maxHeight = Math.max(280, screenHeight * 0.57);
    let width = maxWidth;
    let height = width / Math.max(0.2, aspectRatio);
    if (height > maxHeight) {
      height = maxHeight;
      width = height * aspectRatio;
    }
    return {
      width: Math.max(160, width),
      height: Math.max(160, height),
    };
  }, [aspectRatio, screenHeight, screenWidth]);

  const exportSize = useMemo(() => {
    const ratio = Math.max(0.2, aspectRatio);
    if (ratio <= 1) {
      return { width: 1080, height: Math.min(2400, Math.round(1080 / ratio)) };
    }
    return { width: Math.min(2400, Math.round(1080 * ratio)), height: 1080 };
  }, [aspectRatio]);

  const commitManifest = useCallback(
    (next: StudioEditManifest, record = true) => {
      if (!record) {
        if (!transientHistoryRef.current) {
          transientHistoryRef.current = manifest;
        }
        setManifest(next);
        return;
      }

      const historyBase = transientHistoryRef.current || manifest;
      transientHistoryRef.current = null;
      setPast((items) => [...items.slice(-39), historyBase]);
      setFuture([]);
      setManifest(next);
    },
    [manifest]
  );

  const commitPhoto = useCallback(
    (
      updater:
        | typeof photo
        | ((current: typeof photo) => typeof photo),
      record = true
    ) => {
      const nextPhoto =
        typeof updater === "function"
          ? updater(manifest.photo!)
          : updater;
      commitManifest({ ...manifest, version: 2, photo: nextPhoto }, record);
    },
    [commitManifest, manifest]
  );

  const updateLayer = useCallback(
    (layerId: string, patch: Partial<StudioPhotoLayer>, record = false) => {
      commitPhoto(
        (current) => ({
          ...current,
          layers: current.layers.map((layer) =>
            layer.id === layerId ? ({ ...layer, ...patch } as StudioPhotoLayer) : layer
          ),
        }),
        record
      );
    },
    [commitPhoto]
  );

  const undo = () => {
    transientHistoryRef.current = null;
    const previous = past[past.length - 1];
    if (!previous) return;
    setPast((items) => items.slice(0, -1));
    setFuture((items) => [manifest, ...items.slice(0, 39)]);
    setManifest(previous);
  };

  const redo = () => {
    transientHistoryRef.current = null;
    const next = future[0];
    if (!next) return;
    setFuture((items) => items.slice(1));
    setPast((items) => [...items.slice(-39), manifest]);
    setManifest(next);
  };

  const addLayer = (layer: StudioPhotoLayer, tool: PhotoTool) => {
    commitPhoto((current) => ({
      ...current,
      layers: normalizeLayerOrder([...current.layers, layer]),
    }));
    setSelectedLayerId(layer.id);
    setActiveTool(tool);
  };

  const applyAIImageResult = (
    result: StudioAIImageResult,
    placement: StudioAIImagePlacement
  ) => {
    if (placement === "replace" && aiTargetLayer) {
      updateLayer(
        aiTargetLayer.id,
        {
          sourceUrl: result.sourceUrl,
          sourceStoragePath: result.storagePath,
          pixelWidth: result.width,
          pixelHeight: result.height,
          fit: result.transparent ? "contain" : aiTargetLayer.fit,
          filter: "original",
          adjustments: {},
          flipX: false,
          flipY: false,
        } as Partial<StudioPhotoImageLayer>,
        true
      );
      setSelectedLayerId(aiTargetLayer.id);
      return;
    }

    const layer = createAIImageLayer(result, nextZIndex(layers));
    addLayer(layer, "ai");
  };

  const applyTargetLook = (
    adjustments: Partial<StudioPhotoAdjustments>,
    filter?: StudioPhotoFilterId
  ) => {
    const nextAdjustments = {
      ...activeAdjustments,
      ...adjustments,
    };
    if (editingMainPhoto) {
      commitPhoto((current) => ({
        ...current,
        filter: filter || current.filter,
        adjustments: nextAdjustments,
      }));
      return;
    }
    if (selectedImageLayer) {
      updateLayer(
        selectedImageLayer.id,
        {
          filter: filter || selectedImageLayer.filter || activeFilter,
          adjustments: nextAdjustments,
        } as Partial<StudioPhotoImageLayer>,
        true
      );
    }
  };

  const applyFilterPreset = (filter: StudioPhotoFilterId) => {
    if (editingMainPhoto) {
      commitPhoto((current) => ({ ...current, filter }));
      return;
    }
    if (selectedImageLayer) {
      updateLayer(
        selectedImageLayer.id,
        { filter } as Partial<StudioPhotoImageLayer>,
        true
      );
    }
  };

  const applySmartLighting = () => {
    applyTargetLook({
      brightness: 7,
      exposure: 4,
      highlights: -12,
      shadows: 18,
      contrast: 5,
      sharpness: 8,
    });
  };

  const applyAIEnhance = () => {
    applyTargetLook(autoEnhanceAdjustments());
  };

  const inferAIAction = (text: string): StudioAIImageAction => {
    const normalized = text.toLowerCase();
    if (normalized.includes("remove background") || normalized.includes("remove bg")) {
      return "remove-background";
    }
    if (normalized.includes("background")) return "replace-background";
    if (normalized.includes("remove") || normalized.includes("erase")) return "remove-object";
    if (normalized.includes("expand")) return "expand";
    if (normalized.includes("avatar")) return "avatar";
    if (normalized.includes("style") || normalized.includes("3d") || normalized.includes("anime")) {
      return "restyle";
    }
    return aiPromptAction;
  };

  const runAIEdit = async (
    action: StudioAIImageAction,
    promptText = aiPrompt,
    placement: StudioAIImagePlacement = "replace"
  ) => {
    const prompt = promptText.trim();
    if (
      ["generate", "remove-object", "replace-background"].includes(action) &&
      !prompt
    ) {
      Alert.alert("Describe your edit", "Type an instruction or choose one of the AI suggestions.");
      return;
    }

    try {
      setBusy(true);
      setProgress("Processing AI edit…");
      const size =
        aspectRatio > 1.12
          ? "1536x1024"
          : aspectRatio < 0.88
            ? "1024x1536"
            : "1024x1024";
      const source =
        action === "generate"
          ? { sourceStoragePath: null, sourceUrl: null }
          : await prepareAIImageSource();
      const result = await runStudioAIImage({
        projectId: project.id,
        action,
        prompt,
        style: action === "restyle" ? "Photorealistic" : "",
        size,
        quality: "medium",
        sourceStoragePath: source.sourceStoragePath,
        sourceUrl: source.sourceUrl,
      });
      applyAIImageResult(result, placement);
      setAiPrompt("");
    } catch (error: any) {
      Alert.alert("AI edit", error?.message || "Could not process this AI edit.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const runTypedAIEdit = () => {
    const action = inferAIAction(aiPrompt);
    setAiPromptAction(action);
    void runAIEdit(action);
  };

  const selectAIRoomTab = (tab: AIRoomTab) => {
    setAiRoomTab(tab);
    if (tab === "filters") setActiveTool("filters");
    if (tab === "retouch" || tab === "edit") setActiveTool("adjust");
    if (tab === "elements") setActiveTool("elements");
    if (tab === "ai") setActiveTool("ai");
  };

  const addAIRoomTextLayer = (text = "New text") => {
    const layer = { ...createTextLayer(nextZIndex(layers)), text };
    commitPhoto((current) => ({
      ...current,
      layers: normalizeLayerOrder([...current.layers, layer]),
    }));
    setSelectedLayerId(layer.id);
    setActiveTool("text");
  };

  const prepareAIImageSource = async () => {
    const source = aiTargetLayer?.sourceUrl || sourceUri;
    if (!source) throw new Error("Select a photo layer before using AI Edit.");
    const localSource = await ensureLocalImage(source);
    const normalized = await manipulateAsync(localSource, [], {
      compress: 1,
      format: SaveFormat.PNG,
    });
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error("Sign in before using Studio Image AI.");
    const uploaded = await uploadStudioFile(
      normalized.uri,
      data.user.id,
      "image/png",
      `${project.id}/ai-input`
    );
    return {
      sourceStoragePath: uploaded.path,
      sourceUrl: uploaded.publicUrl,
    };
  };

  const deleteSelected = () => {
    if (!selectedLayer || selectedLayer.id === "base-photo") {
      Alert.alert("Base photo", "The main photo cannot be deleted.");
      return;
    }
    commitPhoto((current) => ({
      ...current,
      layers: normalizeLayerOrder(
        current.layers.filter((layer) => layer.id !== selectedLayer.id)
      ),
    }));
    setSelectedLayerId("base-photo");
  };

  const duplicateSelected = () => {
    if (!selectedLayer) return;
    const copy = cloneLayer(selectedLayer);
    commitPhoto((current) => ({
      ...current,
      layers: normalizeLayerOrder([...current.layers, copy]),
    }));
    setSelectedLayerId(copy.id);
  };

  const moveSelected = (
    direction: "forward" | "backward" | "front" | "back"
  ) => {
    if (!selectedLayer) return;
    commitPhoto((current) => ({
      ...current,
      layers: reorderLayers(current.layers, selectedLayer.id, direction),
    }));
  };

  const pickOverlayPhotos = async (limit = 6) => {
    const permission =
      await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Photos permission",
        "Allow Berries to add photos to your Studio design."
      );
      return [] as StudioPhotoImageLayer[];
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: limit,
      quality: 1,
    });
    if (result.canceled) return [] as StudioPhotoImageLayer[];

    const { data } = await supabase.auth.getUser();
    if (!data.user) throw new Error("Sign in before adding photos.");

    const created: StudioPhotoImageLayer[] = [];
    for (const asset of result.assets) {
      const uploaded = await uploadStudioFile(
        asset.uri,
        data.user.id,
        inferImageMime(asset),
        `${project.id}/photo-layers`
      );
      created.push({
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind: "image",
        sourceUrl: uploaded.publicUrl,
        sourceStoragePath: uploaded.path,
        pixelWidth: asset.width || null,
        pixelHeight: asset.height || null,
        x: 0.5,
        y: 0.5,
        width: 0.46,
        height: 0.46,
        rotation: 0,
        opacity: 1,
        zIndex: nextZIndex([
          ...layers,
          ...created,
        ]),
        visible: true,
        locked: false,
        fit: "cover",
        flipX: false,
        flipY: false,
        mask: "rounded",
        borderColor: "#ffffff",
        borderWidth: 0,
        cornerRadius: 0.06,
      });
    }
    return created;
  };

  const replaceMainPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Photos permission", "Allow Berries to choose a replacement photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: false,
      quality: 1,
    });
    if (result.canceled || !result.assets[0]) return;

    try {
      setBusy(true);
      setProgress("Replacing main photo…");
      const asset = result.assets[0];
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("Sign in before replacing the photo.");
      const uploaded = await uploadStudioFile(
        asset.uri,
        data.user.id,
        inferImageMime(asset),
        `${project.id}/main-photo`
      );
      updateLayer(
        "base-photo",
        {
          sourceUrl: uploaded.publicUrl,
          sourceStoragePath: uploaded.path,
          pixelWidth: asset.width || null,
          pixelHeight: asset.height || null,
        } as Partial<StudioPhotoImageLayer>,
        true
      );
      setSelectedLayerId("base-photo");
    } catch (error: any) {
      Alert.alert("Replace photo", error?.message || "Could not replace the main photo.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const applyFreeCrop = async (layer: StudioPhotoImageLayer, rect: CropRect) => {
    try {
      setCropTarget(null);
      setBusy(true);
      setProgress("Applying crop…");
      const uri = layer.sourceUrl || sourceUri;
      if (!uri) throw new Error("This photo is unavailable.");
      const localUri = await ensureLocalImage(uri);
      const dimensions =
        layer.pixelWidth && layer.pixelHeight
          ? { width: layer.pixelWidth, height: layer.pixelHeight }
          : await readImageSize(uri);
      const originX = Math.max(0, Math.round(rect.x * dimensions.width));
      const originY = Math.max(0, Math.round(rect.y * dimensions.height));
      const cropWidth = Math.max(
        1,
        Math.min(dimensions.width - originX, Math.round(rect.width * dimensions.width))
      );
      const cropHeight = Math.max(
        1,
        Math.min(dimensions.height - originY, Math.round(rect.height * dimensions.height))
      );
      const rendered = await manipulateAsync(
        localUri,
        [
          {
            crop: {
              originX,
              originY,
              width: cropWidth,
              height: cropHeight,
            },
          },
        ],
        { compress: 0.96, format: SaveFormat.JPEG }
      );
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("Sign in before editing photos.");
      const uploaded = await uploadStudioFile(
        rendered.uri,
        data.user.id,
        "image/jpeg",
        `${project.id}/cropped-layers`
      );
      const cropAspect = cropWidth / cropHeight;
      const nextHeight = clamp(
        (layer.width * previewSize.width) /
          Math.max(1, cropAspect * previewSize.height),
        0.04,
        1.5
      );
      updateLayer(
        layer.id,
        {
          sourceUrl: uploaded.publicUrl,
          sourceStoragePath: uploaded.path,
          pixelWidth: rendered.width,
          pixelHeight: rendered.height,
          height: nextHeight,
          fit: "cover",
        } as Partial<StudioPhotoImageLayer>,
        true
      );
    } catch (error: any) {
      Alert.alert("Crop photo", error?.message || "Could not crop this photo.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const addPhotos = async () => {
    try {
      setBusy(true);
      setProgress("Adding photos…");
      const created = await pickOverlayPhotos();
      if (!created.length) return;
      commitPhoto((current) => ({
        ...current,
        layers: normalizeLayerOrder([...current.layers, ...created]),
      }));
      setSelectedLayerId(created[created.length - 1].id);
      setActiveTool("photos");
    } catch (error: any) {
      Alert.alert("Add photos", error?.message || "Could not add these photos.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const applyCollage = async (
    layout: (typeof COLLAGE_LAYOUTS)[number]
  ) => {
    try {
      setBusy(true);
      setProgress("Preparing collage…");
      let imageLayers = layers.filter(
        (layer): layer is StudioPhotoImageLayer => layer.kind === "image"
      );
      const missing = Math.max(0, layout.slots.length - imageLayers.length);
      if (missing > 0) {
        const added = await pickOverlayPhotos(missing);
        imageLayers = [...imageLayers, ...added];
      }
      if (imageLayers.length < layout.slots.length) {
        Alert.alert(
          "More photos needed",
          `Choose ${layout.slots.length - imageLayers.length} more photo(s) for this collage.`
        );
        return;
      }

      const used = imageLayers.slice(0, layout.slots.length);
      const usedIds = new Set(used.map((layer) => layer.id));
      commitPhoto((current) => ({
        ...current,
        layers: normalizeLayerOrder(
          current.layers.map((layer) => {
            const slotIndex = used.findIndex((item) => item.id === layer.id);
            if (slotIndex < 0) return layer;
            const slot = layout.slots[slotIndex];
            return {
              ...layer,
              ...slot,
              rotation: 0,
              fit: "cover",
              mask: "rounded",
              borderWidth: 3,
              borderColor: "#ffffff",
              visible: true,
            } as StudioPhotoLayer;
          }).map((layer) =>
            layer.kind === "image" && !usedIds.has(layer.id)
              ? { ...layer, visible: false }
              : layer
          )
        ),
      }));
      setSelectedLayerId(used[0].id);
    } catch (error: any) {
      Alert.alert("Collage", error?.message || "Could not create the collage.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const snapshot = async () => {
    const image = await exportCanvasRef.current?.makeImageSnapshotAsync();
    if (!image) throw new Error("The photo preview is not ready.");
    const cache = FileSystem.cacheDirectory;
    if (!cache) throw new Error("The device cache is unavailable.");
    const uri = `${cache}berries-studio-${project.id}-${Date.now()}.png`;
    await FileSystem.writeAsStringAsync(uri, image.encodeToBase64(), {
      encoding: FileSystem.EncodingType.Base64,
    });
    const width =
      typeof (image as any).width === "function"
        ? Number((image as any).width())
        : Math.round(exportSize.width);
    const height =
      typeof (image as any).height === "function"
        ? Number((image as any).height())
        : Math.round(exportSize.height);
    return { uri, width, height };
  };

  const saveDraft = async (showAlert = true) => {
    try {
      setBusy(true);
      setProgress("Saving project…");
      const saved = await saveStudioProject(project.id, {
        title: project.title.trim() || "Photo project",
        edit_manifest: manifest,
      });
      setProject(saved);
      if (showAlert) Alert.alert("Saved", "Your Berries Studio project is saved.");
    } catch (error: any) {
      Alert.alert("Save project", error?.message || "Could not save this project.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const saveToPhone = async () => {
    try {
      setBusy(true);
      setProgress("Rendering photo…");
      const rendered = await snapshot();
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        throw new Error("Allow Berries to save photos to your library.");
      }
      await MediaLibrary.saveToLibraryAsync(rendered.uri);
      Alert.alert("Saved", "The finished photo was saved to your device.");
    } catch (error: any) {
      Alert.alert("Save photo", error?.message || "Could not save the photo.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const sharePhoto = async () => {
    try {
      setBusy(true);
      setProgress("Rendering photo…");
      const rendered = await snapshot();
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error("Sharing is not available on this device.");
      }
      await Sharing.shareAsync(rendered.uri, {
        mimeType: "image/png",
        UTI: "public.png",
        dialogTitle: "Share from Berries Studio",
      });
    } catch (error: any) {
      Alert.alert("Share photo", error?.message || "Could not share the photo.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const publish = async () => {
    try {
      setBusy(true);
      setProgress("Rendering and posting…");
      const rendered = await snapshot();
      await saveStudioProject(project.id, {
        title: project.title.trim() || "Photo project",
        edit_manifest: manifest,
      });
      const postId = await publishStudioProject({
        project,
        manifest,
        caption,
        visibility,
        allowComments,
        renderedImageUri: rendered.uri,
        renderedWidth: rendered.width,
        renderedHeight: rendered.height,
        renderedMimeType: "image/png",
      });
      Alert.alert("Posted", "Your finished photo is now on Berries Stream.", [
        {
          text: "Open Stream",
          onPress: () =>
            router.replace({
              pathname: "/chat/stream",
              params: { postId },
            } as any),
        },
      ]);
    } catch (error: any) {
      Alert.alert("Post photo", error?.message || "Could not publish this photo.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  if (isAIRoom) {
    return (
      <SafeAreaView style={styles.aiRoomSafeArea}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.aiRoomTopBar}>
            <Pressable
              style={styles.aiRoomCloseButton}
              onPress={() => safeChatBack("/chat/create-post")}
            >
              <X size={30} color="#ffffff" />
            </Pressable>
            <Pressable
              style={styles.aiRoomSaveButton}
              onPress={() => void saveDraft()}
            >
              <Text style={styles.aiRoomSaveText}>Save</Text>
            </Pressable>
          </View>

          <View style={styles.aiRoomPreviewArea}>
            {sourceUri ? (
              <StudioPhotoCanvas
                sourceUri={sourceUri}
                photo={photo}
                size={aiPreviewSize}
                canvasRef={canvasRef}
                selectedLayerId={selectedLayerId}
                onSelectLayer={setSelectedLayerId}
                onChangeLayer={updateLayer}
              />
            ) : (
              <View style={[styles.aiRoomLoadingPreview, aiPreviewSize]}>
                <ActivityIndicator color="#ffffff" />
                <Text style={styles.aiRoomMutedText}>Opening photo…</Text>
              </View>
            )}
          </View>

          {sourceUri ? (
            <View
              pointerEvents="none"
              style={[
                styles.exportCanvasHost,
                {
                  width: exportSize.width,
                  height: exportSize.height,
                  left: -exportSize.width - 40,
                },
              ]}
            >
              <StudioPhotoCanvas
                sourceUri={sourceUri}
                photo={photo}
                size={exportSize}
                canvasRef={exportCanvasRef}
                selectedLayerId=""
                interactive={false}
              />
            </View>
          ) : null}

          <View style={styles.aiRoomBottomTray}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.aiRoomChipRow}
            >
              {AI_PROMPT_CHIPS.map((chip) => (
                <Pressable
                  key={chip.label}
                  style={styles.aiRoomPromptChip}
                  onPress={() => {
                    setAiPrompt(chip.prompt);
                    setAiPromptAction(chip.action);
                    selectAIRoomTab("ai");
                    void runAIEdit(chip.action, chip.prompt);
                  }}
                >
                  <Text style={styles.aiRoomPromptChipText}>{chip.label}</Text>
                </Pressable>
              ))}
            </ScrollView>

            {aiRoomTab === "filters" ? (
              <AIRoomFiltersPanel
                sourceUri={aiTargetLayer?.sourceUrl || sourceUri}
                selected={activeFilter}
                onSelect={applyFilterPreset}
              />
            ) : null}

            {aiRoomTab === "retouch" ? (
              <AIRoomRetouchPanel
                selected={activeFilter}
                onApply={(preset) =>
                  applyTargetLook(preset.adjustments, preset.filter)
                }
              />
            ) : null}

            {aiRoomTab === "edit" ? (
              <AIRoomEditPanel
                onAddPhoto={() => void addPhotos()}
                onEnhance={applyAIEnhance}
                onCrop={() => aiTargetLayer && setCropTarget(aiTargetLayer)}
                onSmartLighting={applySmartLighting}
                onAdjust={() => applyTargetLook({ contrast: 8, sharpness: 8 })}
              />
            ) : null}

            {aiRoomTab === "elements" ? (
              <AIRoomElementsPanel
                selectedText={selectedTextLayer}
                onAddPhoto={() => void addPhotos()}
                onAddText={() => addAIRoomTextLayer("New text")}
                onTextChange={(text) => {
                  if (selectedTextLayer) {
                    updateLayer(
                      selectedTextLayer.id,
                      { text } as Partial<StudioPhotoTextLayer>,
                      false
                    );
                  } else if (text.trim()) {
                    addAIRoomTextLayer(text);
                  }
                }}
                onTextCommit={() =>
                  selectedTextLayer &&
                  updateLayer(
                    selectedTextLayer.id,
                    {} as Partial<StudioPhotoTextLayer>,
                    true
                  )
                }
                onAddSticker={() =>
                  addLayer(
                    createStickerLayer("✨", nextZIndex(layers)),
                    "elements"
                  )
                }
                onBackground={(color) =>
                  commitPhoto((current) => ({
                    ...current,
                    background: { ...current.background, color },
                  }))
                }
              />
            ) : null}

            {aiRoomTab === "ai" ? (
              <AIRoomPromptPanel
                prompt={aiPrompt}
                onPrompt={setAiPrompt}
                action={aiPromptAction}
                onAction={setAiPromptAction}
                onRun={runTypedAIEdit}
              />
            ) : null}

            <View style={styles.aiRoomBottomNav}>
              {AI_ROOM_TABS.map((tab) => {
                const selected = aiRoomTab === tab.id;
                const color = selected ? "#ffffff" : "#8b8d97";
                return (
                  <Pressable
                    key={tab.id}
                    style={styles.aiRoomNavItem}
                    onPress={() => selectAIRoomTab(tab.id)}
                  >
                    {tab.icon(color)}
                    <Text
                      style={[
                        styles.aiRoomNavLabel,
                        selected && styles.aiRoomNavLabelActive,
                      ]}
                    >
                      {tab.label}
                    </Text>
                    <View
                      style={[
                        styles.aiRoomNavIndicator,
                        selected && styles.aiRoomNavIndicatorActive,
                      ]}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>

          {busy ? (
            <View style={styles.blocker}>
              <ActivityIndicator size="large" color="#ffffff" />
              <Text style={styles.blockerText}>{progress || "Working…"}</Text>
            </View>
          ) : null}

          <FreeCropModal
            visible={Boolean(cropTarget)}
            uri={cropTarget?.sourceUrl || sourceUri}
            onCancel={() => setCropTarget(null)}
            onApply={(rect) =>
              cropTarget ? void applyFreeCrop(cropTarget, rect) : undefined
            }
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Pressable style={styles.headerButton} onPress={() => safeChatBack("/chat/create-post")}>
            <ArrowLeft size={21} color="#ffffff" />
          </Pressable>
          <TextInput
            value={project.title}
            onChangeText={(title) =>
              setProject((current) => ({ ...current, title }))
            }
            style={styles.titleInput}
            placeholder="Photo project"
            placeholderTextColor="#71717a"
          />
          <Pressable
            style={[styles.headerButton, !past.length && styles.disabled]}
            disabled={!past.length}
            onPress={undo}
          >
            <Undo2 size={19} color="#ffffff" />
          </Pressable>
          <Pressable
            style={[styles.headerButton, !future.length && styles.disabled]}
            disabled={!future.length}
            onPress={redo}
          >
            <Redo2 size={19} color="#ffffff" />
          </Pressable>
          <Pressable style={styles.headerButton} onPress={() => void saveDraft()}>
            <Save size={19} color="#ffffff" />
          </Pressable>
        </View>

        <View style={styles.previewSection}>
          {sourceUri ? (
            <StudioPhotoCanvas
              sourceUri={sourceUri}
              photo={photo}
              size={previewSize}
              canvasRef={canvasRef}
              selectedLayerId={selectedLayerId}
              onSelectLayer={setSelectedLayerId}
              onChangeLayer={updateLayer}
            />
          ) : (
            <View style={[styles.previewLoading, previewSize]}>
              <ActivityIndicator color="#ffffff" />
              <Text style={styles.previewLoadingText}>Opening photo…</Text>
            </View>
          )}
        </View>

        {sourceUri ? (
          <View
            pointerEvents="none"
            style={[
              styles.exportCanvasHost,
              {
                width: exportSize.width,
                height: exportSize.height,
                left: -exportSize.width - 40,
              },
            ]}
          >
            <StudioPhotoCanvas
              sourceUri={sourceUri}
              photo={photo}
              size={exportSize}
              canvasRef={exportCanvasRef}
              selectedLayerId=""
              interactive={false}
            />
          </View>
        ) : null}

        <SelectedLayerBar
          layer={selectedLayer}
          onRotate={(degrees) =>
            selectedLayer &&
            updateLayer(
              selectedLayer.id,
              { rotation: selectedLayer.rotation + degrees },
              true
            )
          }
          onDuplicate={duplicateSelected}
          onDelete={deleteSelected}
          onLock={() =>
            selectedLayer &&
            updateLayer(
              selectedLayer.id,
              { locked: !selectedLayer.locked },
              true
            )
          }
          onForward={() => moveSelected("forward")}
          onBackward={() => moveSelected("backward")}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.toolStrip}
          contentContainerStyle={styles.toolStripContent}
        >
          {PHOTO_TOOLS.map((tool) => (
            <Pressable
              key={tool.id}
              onPress={() => setActiveTool(tool.id)}
              style={[
                styles.toolButton,
                activeTool === tool.id && styles.toolButtonActive,
              ]}
            >
              {tool.icon}
              <Text style={styles.toolLabel}>{tool.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <ScrollView
          style={styles.panelScroll}
          contentContainerStyle={styles.panelContent}
          keyboardShouldPersistTaps="handled"
        >
          {activeTool === "adjust" ? (
            <AdjustPanel
              targetLabel={
                editingMainPhoto ? "Main photo" : "Selected photo layer"
              }
              values={activeAdjustments}
              onChange={(key, value, complete) => {
                if (editingMainPhoto) {
                  commitPhoto(
                    (current) => ({
                      ...current,
                      adjustments: {
                        ...current.adjustments,
                        [key]: value,
                      },
                    }),
                    complete
                  );
                } else if (selectedImageLayer) {
                  updateLayer(
                    selectedImageLayer.id,
                    {
                      adjustments: {
                        ...activeAdjustments,
                        [key]: value,
                      },
                    } as Partial<StudioPhotoImageLayer>,
                    complete
                  );
                }
              }}
              onAuto={() => {
                const adjustments = autoEnhanceAdjustments();
                if (editingMainPhoto) {
                  commitPhoto((current) => ({ ...current, adjustments }));
                } else if (selectedImageLayer) {
                  updateLayer(
                    selectedImageLayer.id,
                    { adjustments } as Partial<StudioPhotoImageLayer>,
                    true
                  );
                }
              }}
              onRetouch={() => {
                const adjustments = {
                  ...activeAdjustments,
                  brightness: 6,
                  exposure: 3,
                  contrast: 4,
                  saturation: 4,
                  warmth: 3,
                  highlights: -8,
                  shadows: 14,
                  sharpness: 12,
                  blur: 0.6,
                };
                if (editingMainPhoto) {
                  commitPhoto((current) => ({ ...current, adjustments }));
                } else if (selectedImageLayer) {
                  updateLayer(
                    selectedImageLayer.id,
                    { adjustments } as Partial<StudioPhotoImageLayer>,
                    true
                  );
                }
              }}
              onReset={() => {
                const adjustments = {
                  brightness: 0,
                  contrast: 0,
                  saturation: 0,
                  exposure: 0,
                  warmth: 0,
                  tint: 0,
                  highlights: 0,
                  shadows: 0,
                  fade: 0,
                  blur: 0,
                  sharpness: 0,
                  vignette: 0,
                };
                if (editingMainPhoto) {
                  commitPhoto((current) => ({ ...current, adjustments }));
                } else if (selectedImageLayer) {
                  updateLayer(
                    selectedImageLayer.id,
                    { adjustments } as Partial<StudioPhotoImageLayer>,
                    true
                  );
                }
              }}
            />          ) : null}

          {activeTool === "filters" ? (
            <FiltersPanel
              targetLabel={
                editingMainPhoto ? "Main photo" : "Selected photo layer"
              }
              selected={activeFilter}
              onSelect={(filter) => {
                if (editingMainPhoto) {
                  commitPhoto((current) => ({ ...current, filter }));
                } else if (selectedImageLayer) {
                  updateLayer(
                    selectedImageLayer.id,
                    { filter } as Partial<StudioPhotoImageLayer>,
                    true
                  );
                }
              }}
            />
          ) : null}

          {activeTool === "text" ? (
            <TextPanel
              layers={layers.filter(
                (layer): layer is StudioPhotoTextLayer => layer.kind === "text"
              )}
              selected={
                selectedLayer?.kind === "text" ? selectedLayer : null
              }
              onSelect={setSelectedLayerId}
              onAdd={() =>
                addLayer(createTextLayer(nextZIndex(layers)), "text")
              }
              onChange={(patch, complete) =>
                selectedLayer?.kind === "text" &&
                updateLayer(selectedLayer.id, patch, complete)
              }
            />
          ) : null}

          {activeTool === "elements" ? (
            <ElementsPanel
              selected={
                selectedLayer?.kind === "shape" ||
                selectedLayer?.kind === "sticker"
                  ? selectedLayer
                  : null
              }
              onAddShape={(shape) =>
                addLayer(
                  createShapeLayer(shape, nextZIndex(layers)),
                  "elements"
                )
              }
              onAddSticker={(emoji) =>
                addLayer(
                  createStickerLayer(emoji, nextZIndex(layers)),
                  "elements"
                )
              }
              onChange={(patch, complete) =>
                selectedLayer &&
                (selectedLayer.kind === "shape" ||
                  selectedLayer.kind === "sticker") &&
                updateLayer(selectedLayer.id, patch, complete)
              }
            />
          ) : null}

          {activeTool === "photos" ? (
            <PhotosPanel
              selected={
                selectedLayer?.kind === "image" ? selectedLayer : null
              }
              onAdd={() => void addPhotos()}
              onReplaceMain={() => void replaceMainPhoto()}
              onCrop={() =>
                selectedLayer?.kind === "image" && setCropTarget(selectedLayer)
              }
              onChange={(patch, complete) =>
                selectedLayer?.kind === "image" &&
                updateLayer(selectedLayer.id, patch, complete)
              }
            />
          ) : null}

          {activeTool === "collage" ? (
            <CollagePanel
              onApply={(layout) => void applyCollage(layout)}
              onAdd={() => void addPhotos()}
            />
          ) : null}

          {activeTool === "background" ? (
            <BackgroundPanel
              photo={photo}
              canvas={manifest.canvas!}
              onChange={(next) => commitPhoto(next)}
              onCanvasChange={(patch) =>
                commitManifest({
                  ...manifest,
                  aspectRatio:
                    patch.aspectRatio === undefined
                      ? manifest.aspectRatio
                      : patch.aspectRatio,
                  canvas: { ...manifest.canvas!, ...patch },
                })
              }
            />
          ) : null}

          {activeTool === "ai" ? (
            <StudioAIImagePanel
              projectId={project.id}
              sourceLabel={
                aiTargetLayer?.id === "base-photo"
                  ? "Main photo"
                  : "Selected photo layer"
              }
              hasSource={Boolean(aiTargetLayer && (aiTargetLayer.sourceUrl || sourceUri))}
              resolveSource={prepareAIImageSource}
              aspectRatio={aspectRatio}
              onBusy={(isBusy, message) => {
                setBusy(isBusy);
                setProgress(isBusy ? message || "Processing AI image…" : "");
              }}
              onApply={applyAIImageResult}
            />
          ) : null}

          {activeTool === "layers" ? (
            <LayersPanel
              layers={layers}
              selectedId={selectedLayerId}
              onSelect={setSelectedLayerId}
              onToggle={(layer) =>
                updateLayer(layer.id, { visible: !layer.visible }, true)
              }
              onMove={moveSelected}
              onDuplicate={duplicateSelected}
              onDelete={deleteSelected}
            />
          ) : null}

          {activeTool === "export" ? (
            <ExportPanel
              caption={caption}
              onCaption={setCaption}
              visibility={visibility}
              onVisibility={setVisibility}
              allowComments={allowComments}
              onAllowComments={setAllowComments}
              onSave={() => void saveToPhone()}
              onShare={() => void sharePhoto()}
              onPost={() => void publish()}
            />
          ) : null}
        </ScrollView>

        {busy ? (
          <View style={styles.blocker}>
            <ActivityIndicator size="large" color="#ffffff" />
            <Text style={styles.blockerText}>{progress || "Working…"}</Text>
          </View>
        ) : null}

        <FreeCropModal
          visible={Boolean(cropTarget)}
          uri={cropTarget?.sourceUrl || sourceUri}
          onCancel={() => setCropTarget(null)}
          onApply={(rect) =>
            cropTarget ? void applyFreeCrop(cropTarget, rect) : undefined
          }
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function AIRoomFiltersPanel({
  sourceUri,
  selected,
  onSelect,
}: {
  sourceUri: string;
  selected: StudioPhotoFilterId;
  onSelect: (filter: StudioPhotoFilterId) => void;
}) {
  return (
    <View style={styles.aiRoomPanel}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.aiRoomCategoryRow}
      >
        {["For you", "Hits", "Life", "Landscape", "Movie"].map((item, index) => (
          <Text
            key={item}
            style={[
              styles.aiRoomCategory,
              index === 0 && styles.aiRoomCategoryActive,
            ]}
          >
            {item}
          </Text>
        ))}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.aiRoomPresetRow}
      >
        {AI_FILTER_PRESETS.map((preset) => (
          <Pressable
            key={`${preset.id}-${preset.label}`}
            style={[
              styles.aiRoomFilterCard,
              selected === preset.id && styles.aiRoomCardSelected,
            ]}
            onPress={() => onSelect(preset.id)}
          >
            {sourceUri ? (
              <RNImage source={{ uri: sourceUri }} style={styles.aiRoomFilterImage} />
            ) : (
              <View style={styles.aiRoomFilterFallback} />
            )}
            <View style={styles.aiRoomFilterShade} />
            <Text style={styles.aiRoomFilterLabel} numberOfLines={1}>
              {preset.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function AIRoomRetouchPanel({
  selected,
  onApply,
}: {
  selected: StudioPhotoFilterId;
  onApply: (preset: (typeof AI_RETOUCH_PRESETS)[number]) => void;
}) {
  return (
    <View style={styles.aiRoomPanel}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.aiRoomCategoryRow}
      >
        {["Presets", "Auto styles", "Face", "Body"].map((item, index) => (
          <Text
            key={item}
            style={[
              styles.aiRoomCategory,
              index === 1 && styles.aiRoomCategoryActive,
            ]}
          >
            {item}
          </Text>
        ))}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.aiRoomPresetRow}
      >
        {AI_RETOUCH_PRESETS.map((preset) => (
          <Pressable
            key={preset.label}
            style={[
              styles.aiRoomRetouchCard,
              selected === preset.filter && styles.aiRoomCardSelected,
            ]}
            onPress={() => onApply(preset)}
          >
            <View style={styles.aiRoomRetouchFace}>
              <Sparkles size={22} color="#d4d4d8" />
            </View>
            <Text style={styles.aiRoomRetouchLabel} numberOfLines={1}>
              {preset.label}
            </Text>
            <Text style={styles.aiRoomRetouchSub} numberOfLines={1}>
              {preset.subtitle}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function AIRoomEditPanel({
  onAddPhoto,
  onEnhance,
  onCrop,
  onAdjust,
  onSmartLighting,
}: {
  onAddPhoto: () => void;
  onEnhance: () => void;
  onCrop: () => void;
  onAdjust: () => void;
  onSmartLighting: () => void;
}) {
  const items = [
    {
      label: "Add photo",
      icon: <ImageIcon size={26} color="#b7bac4" />,
      onPress: onAddPhoto,
    },
    {
      label: "Enhance",
      icon: <WandSparkles size={26} color="#b7bac4" />,
      onPress: onEnhance,
    },
    {
      label: "Crop",
      icon: <Crop size={26} color="#b7bac4" />,
      onPress: onCrop,
    },
    {
      label: "Adjust",
      icon: <SlidersHorizontal size={26} color="#b7bac4" />,
      onPress: onAdjust,
    },
    {
      label: "Smart lighting",
      icon: <Frame size={26} color="#b7bac4" />,
      onPress: onSmartLighting,
    },
  ];
  return (
    <View style={styles.aiRoomPanel}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.aiRoomRoundToolRow}
      >
        {items.map((item) => (
          <Pressable key={item.label} style={styles.aiRoomRoundTool} onPress={item.onPress}>
            <View style={styles.aiRoomRoundToolIcon}>{item.icon}</View>
            <Text style={styles.aiRoomRoundToolLabel} numberOfLines={2}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function AIRoomElementsPanel({
  selectedText,
  onAddPhoto,
  onAddText,
  onTextChange,
  onTextCommit,
  onAddSticker,
  onBackground,
}: {
  selectedText: StudioPhotoTextLayer | null;
  onAddPhoto: () => void;
  onAddText: () => void;
  onTextChange: (text: string) => void;
  onTextCommit: () => void;
  onAddSticker: () => void;
  onBackground: (color: string) => void;
}) {
  return (
    <View style={styles.aiRoomPanel}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.aiRoomCategoryRow}
      >
        <Pressable onPress={onAddPhoto}>
          <Text style={styles.aiRoomCategory}>Add photo</Text>
        </Pressable>
        <Pressable onPress={onAddText}>
          <Text style={styles.aiRoomCategoryActive}>Text</Text>
        </Pressable>
        <Pressable onPress={onAddSticker}>
          <Text style={styles.aiRoomCategory}>Stickers</Text>
        </Pressable>
        <Text style={styles.aiRoomCategory}>Background</Text>
      </ScrollView>
      <TextInput
        value={selectedText?.text || ""}
        onChangeText={onTextChange}
        onEndEditing={onTextCommit}
        placeholder="Enter text"
        placeholderTextColor="#777985"
        style={styles.aiRoomTextInput}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.aiRoomPresetRow}
      >
        {["Default", "Exclusive Jewelry", "Today", "Shop now"].map((item) => (
          <Pressable
            key={item}
            style={styles.aiRoomTextPreset}
            onPress={() => onTextChange(item)}
          >
            <Text style={styles.aiRoomTextPresetText} numberOfLines={2}>
              {item}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.aiRoomColorRow}
      >
        {BACKGROUND_COLORS.map((color) => (
          <Pressable
            key={color}
            onPress={() => onBackground(color)}
            style={[styles.aiRoomColorDot, { backgroundColor: color }]}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function AIRoomPromptPanel({
  prompt,
  action,
  onPrompt,
  onAction,
  onRun,
}: {
  prompt: string;
  action: StudioAIImageAction;
  onPrompt: (text: string) => void;
  onAction: (action: StudioAIImageAction) => void;
  onRun: () => void;
}) {
  const actions: Array<[StudioAIImageAction, string]> = [
    ["retouch", "Retouch"],
    ["remove-background", "Remove BG"],
    ["remove-object", "AI remove"],
    ["replace-background", "Background"],
    ["expand", "AI expand"],
  ];
  return (
    <View style={styles.aiRoomPanel}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.aiRoomRoundToolRow}
      >
        {actions.map(([value, label]) => (
          <Pressable
            key={value}
            style={[
              styles.aiRoomActionBubble,
              action === value && styles.aiRoomActionBubbleActive,
            ]}
            onPress={() => onAction(value)}
          >
            <Sparkles size={20} color={action === value ? "#ffffff" : "#a8abb5"} />
            <Text
              style={[
                styles.aiRoomActionBubbleText,
                action === value && styles.aiRoomActionBubbleTextActive,
              ]}
              numberOfLines={2}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.aiRoomPromptInputRow}>
        <Sparkles size={23} color="#ffffff" />
        <TextInput
          value={prompt}
          onChangeText={onPrompt}
          placeholder="Describe your edit"
          placeholderTextColor="#737681"
          style={styles.aiRoomPromptInput}
          returnKeyType="send"
          onSubmitEditing={onRun}
        />
        <Pressable style={styles.aiRoomRunButton} onPress={onRun}>
          <Mic size={28} color="#09090b" />
        </Pressable>
      </View>
    </View>
  );
}


type CropHandleName = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

function cropHandlePosition(name: CropHandleName) {
  const half = -18;
  const center = "50%" as const;
  if (name === "nw") return { left: half, top: half };
  if (name === "n") return { left: center, marginLeft: half, top: half };
  if (name === "ne") return { right: half, top: half };
  if (name === "e") return { right: half, top: center, marginTop: half };
  if (name === "se") return { right: half, bottom: half };
  if (name === "s") return { left: center, marginLeft: half, bottom: half };
  if (name === "sw") return { left: half, bottom: half };
  return { left: half, top: center, marginTop: half };
}

function FreeCropModal({
  visible,
  uri,
  onCancel,
  onApply,
}: {
  visible: boolean;
  uri: string;
  onCancel: () => void;
  onApply: (rect: CropRect) => void;
}) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [imageSize, setImageSize] = useState({ width: 1, height: 1 });
  const [rect, setRect] = useState<CropRect>({
    x: 0.08,
    y: 0.08,
    width: 0.84,
    height: 0.84,
  });

  useEffect(() => {
    if (!visible || !uri) return;
    setRect({ x: 0.08, y: 0.08, width: 0.84, height: 0.84 });
    readImageSize(uri)
      .then(setImageSize)
      .catch(() => setImageSize({ width: 1, height: 1 }));
  }, [uri, visible]);

  const stageSize = useMemo(() => {
    const maxWidth = Math.max(220, screenWidth - 32);
    const maxHeight = Math.max(260, screenHeight * 0.62);
    const ratio = Math.max(0.05, imageSize.width / imageSize.height);
    let width = maxWidth;
    let height = width / ratio;
    if (height > maxHeight) {
      height = maxHeight;
      width = height * ratio;
    }
    return { width, height };
  }, [imageSize.height, imageSize.width, screenHeight, screenWidth]);

  const setRatio = (ratio: number | null) => {
    if (!ratio) {
      setRect({ x: 0.08, y: 0.08, width: 0.84, height: 0.84 });
      return;
    }
    const displayedRatio = ratio * (stageSize.height / stageSize.width);
    const maxWidth = 0.88;
    const maxHeight = 0.88;
    let width = maxWidth;
    let height = width / Math.max(0.05, displayedRatio);
    if (height > maxHeight) {
      height = maxHeight;
      width = height * displayedRatio;
    }
    setRect({
      x: (1 - width) / 2,
      y: (1 - height) / 2,
      width,
      height,
    });
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onCancel}
    >
      <SafeAreaView style={styles.cropModal}>
        <View style={styles.cropHeader}>
          <Pressable style={styles.cropHeaderButton} onPress={onCancel}>
            <ArrowLeft size={21} color="#ffffff" />
          </Pressable>
          <View style={styles.cropHeaderCopy}>
            <Text style={styles.cropHeaderTitle}>Free crop</Text>
            <Text style={styles.cropHeaderHint}>
              Move the frame or drag any edge and corner.
            </Text>
          </View>
          <Pressable
            style={styles.cropApplyButton}
            onPress={() => onApply(rect)}
          >
            <Check size={18} color="#111827" />
            <Text style={styles.cropApplyText}>Apply</Text>
          </Pressable>
        </View>

        <View style={styles.cropWorkspace}>
          <View
            style={[
              styles.cropImageStage,
              { width: stageSize.width, height: stageSize.height },
            ]}
          >
            <RNImage
              source={{ uri }}
              resizeMode="stretch"
              style={StyleSheet.absoluteFill}
            />
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <View
                style={[
                  styles.cropShade,
                  {
                    left: 0,
                    top: 0,
                    right: 0,
                    height: rect.y * stageSize.height,
                  },
                ]}
              />
              <View
                style={[
                  styles.cropShade,
                  {
                    left: 0,
                    top: (rect.y + rect.height) * stageSize.height,
                    right: 0,
                    bottom: 0,
                  },
                ]}
              />
              <View
                style={[
                  styles.cropShade,
                  {
                    left: 0,
                    top: rect.y * stageSize.height,
                    width: rect.x * stageSize.width,
                    height: rect.height * stageSize.height,
                  },
                ]}
              />
              <View
                style={[
                  styles.cropShade,
                  {
                    left: (rect.x + rect.width) * stageSize.width,
                    right: 0,
                    top: rect.y * stageSize.height,
                    height: rect.height * stageSize.height,
                  },
                ]}
              />
            </View>
            <CropSelectionBox
              rect={rect}
              stageSize={stageSize}
              onChange={setRect}
            />
          </View>
        </View>

        <View style={styles.cropPresetPanel}>
          <Text style={styles.cropPresetTitle}>Aspect ratio</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cropPresetRow}
          >
            <Choice label="Free" onPress={() => setRatio(null)} />
            <Choice label="1:1" onPress={() => setRatio(1)} />
            <Choice label="4:5" onPress={() => setRatio(4 / 5)} />
            <Choice label="3:4" onPress={() => setRatio(3 / 4)} />
            <Choice label="9:16" onPress={() => setRatio(9 / 16)} />
            <Choice label="16:9" onPress={() => setRatio(16 / 9)} />
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function CropSelectionBox({
  rect,
  stageSize,
  onChange,
}: {
  rect: CropRect;
  stageSize: { width: number; height: number };
  onChange: (rect: CropRect) => void;
}) {
  const currentRef = useRef(rect);
  const startRef = useRef(rect);
  currentRef.current = rect;

  const moveResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startRef.current = currentRef.current;
        },
        onPanResponderMove: (_, gesture) => {
          const start = startRef.current;
          onChange({
            ...start,
            x: clamp(
              start.x + gesture.dx / Math.max(1, stageSize.width),
              0,
              1 - start.width
            ),
            y: clamp(
              start.y + gesture.dy / Math.max(1, stageSize.height),
              0,
              1 - start.height
            ),
          });
        },
      }),
    [onChange, stageSize.height, stageSize.width]
  );

  return (
    <View
      {...moveResponder.panHandlers}
      style={[
        styles.cropSelection,
        {
          left: rect.x * stageSize.width,
          top: rect.y * stageSize.height,
          width: rect.width * stageSize.width,
          height: rect.height * stageSize.height,
        },
      ]}
    >
      <View style={styles.cropGridLineV1} pointerEvents="none" />
      <View style={styles.cropGridLineV2} pointerEvents="none" />
      <View style={styles.cropGridLineH1} pointerEvents="none" />
      <View style={styles.cropGridLineH2} pointerEvents="none" />
      {(["nw", "n", "ne", "e", "se", "s", "sw", "w"] as CropHandleName[]).map(
        (name) => (
          <CropResizeHandle
            key={name}
            name={name}
            rect={rect}
            stageSize={stageSize}
            onChange={onChange}
          />
        )
      )}
    </View>
  );
}

function CropResizeHandle({
  name,
  rect,
  stageSize,
  onChange,
}: {
  name: CropHandleName;
  rect: CropRect;
  stageSize: { width: number; height: number };
  onChange: (rect: CropRect) => void;
}) {
  const currentRef = useRef(rect);
  const startRef = useRef(rect);
  currentRef.current = rect;
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startRef.current = currentRef.current;
        },
        onPanResponderMove: (_, gesture) => {
          const start = startRef.current;
          const dx = gesture.dx / Math.max(1, stageSize.width);
          const dy = gesture.dy / Math.max(1, stageSize.height);
          let left = start.x;
          let right = start.x + start.width;
          let top = start.y;
          let bottom = start.y + start.height;
          if (name.includes("w")) left = clamp(start.x + dx, 0, right - 0.06);
          if (name.includes("e")) right = clamp(start.x + start.width + dx, left + 0.06, 1);
          if (name.includes("n")) top = clamp(start.y + dy, 0, bottom - 0.06);
          if (name.includes("s")) bottom = clamp(start.y + start.height + dy, top + 0.06, 1);
          onChange({
            x: left,
            y: top,
            width: right - left,
            height: bottom - top,
          });
        },
      }),
    [name, onChange, stageSize.height, stageSize.width]
  );

  return (
    <View
      {...responder.panHandlers}
      style={[styles.cropResizeTouch, cropHandlePosition(name)]}
    >
      <View style={styles.cropResizeDot} />
    </View>
  );
}

function SelectedLayerBar({
  layer,
  onRotate,
  onDuplicate,
  onDelete,
  onLock,
  onForward,
  onBackward,
}: {
  layer: StudioPhotoLayer | null;
  onRotate: (degrees: number) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onLock: () => void;
  onForward: () => void;
  onBackward: () => void;
}) {
  return (
    <View style={styles.selectedBar}>
      <Text style={styles.selectedLabel}>
        {layer
          ? layer.id === "base-photo"
            ? "Main photo"
            : layer.kind
          : "Select a layer"}
      </Text>
      {layer ? (
        <>
          <IconButton icon={<RotateCcw size={16} color="#ffffff" />} onPress={() => onRotate(-15)} />
          <IconButton icon={<RotateCw size={16} color="#ffffff" />} onPress={() => onRotate(15)} />
          <IconButton icon={<ChevronDown size={16} color="#ffffff" />} onPress={onBackward} />
          <IconButton icon={<ChevronUp size={16} color="#ffffff" />} onPress={onForward} />
          <IconButton
            icon={
              layer.locked ? (
                <Unlock size={16} color="#ffffff" />
              ) : (
                <Lock size={16} color="#ffffff" />
              )
            }
            onPress={onLock}
          />
          <IconButton icon={<Copy size={16} color="#ffffff" />} onPress={onDuplicate} />
          {layer.id !== "base-photo" ? (
            <IconButton icon={<Trash2 size={16} color="#fda4af" />} onPress={onDelete} />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function AdjustPanel({
  targetLabel,
  values,
  onChange,
  onAuto,
  onRetouch,
  onReset,
}: {
  targetLabel: string;
  values: StudioPhotoAdjustments;
  onChange: (
    key: keyof StudioPhotoAdjustments,
    value: number,
    complete: boolean
  ) => void;
  onAuto: () => void;
  onRetouch: () => void;
  onReset: () => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Photo adjustments</Text>
      <Text style={styles.panelHint}>
        Editing {targetLabel.toLowerCase()}. Every slider changes the real rendered photo and is included when you save, share, or post.
      </Text>
      <View style={styles.actionRow}>
        <PanelButton
          icon={<WandSparkles size={18} color="#111827" />}
          label="Auto enhance"
          onPress={onAuto}
        />
        <PanelButton
          icon={<Sparkles size={18} color="#111827" />}
          label="Retouch"
          onPress={onRetouch}
        />
        <PanelButton
          icon={<RotateCcw size={18} color="#111827" />}
          label="Reset"
          onPress={onReset}
        />
      </View>
      {ADJUSTMENTS.map((item) => (
        <ValueSlider
          key={item.key}
          label={item.label}
          value={values[item.key]}
          min={item.min}
          max={item.max}
          step={item.step}
          onChange={(value, complete) =>
            onChange(item.key, value, complete)
          }
        />
      ))}
    </View>
  );
}

function FiltersPanel({
  targetLabel,
  selected,
  onSelect,
}: {
  targetLabel: string;
  selected: string;
  onSelect: (filter: any) => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Filters</Text>
      <Text style={styles.panelHint}>
        Editing {targetLabel.toLowerCase()}. Filters are non-destructive and can be changed at any time.
      </Text>
      <View style={styles.filterGrid}>
        {PHOTO_FILTERS.map((filter) => (
          <Pressable
            key={filter.id}
            onPress={() => onSelect(filter.id)}
            style={[
              styles.filterCard,
              selected === filter.id && styles.filterCardSelected,
            ]}
          >
            <View
              style={[
                styles.filterSwatch,
                { backgroundColor: filter.swatch },
              ]}
            >
              {selected === filter.id ? (
                <Check size={18} color="#111827" />
              ) : null}
            </View>
            <Text style={styles.filterLabel}>{filter.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function TextPanel({
  layers,
  selected,
  onSelect,
  onAdd,
  onChange,
}: {
  layers: StudioPhotoTextLayer[];
  selected: StudioPhotoTextLayer | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onChange: (patch: Partial<StudioPhotoTextLayer>, complete: boolean) => void;
}) {
  return (
    <View style={styles.panel}>
      <View style={styles.panelTitleRow}>
        <Text style={styles.panelTitle}>Text layers</Text>
        <Pressable style={styles.smallPrimary} onPress={onAdd}>
          <Type size={16} color="#ffffff" />
          <Text style={styles.smallPrimaryText}>Add text</Text>
        </Pressable>
      </View>
      {layers.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.choiceRow}>
            {layers.map((layer) => (
              <Choice
                key={layer.id}
                label={layer.text.slice(0, 16) || "Text"}
                selected={selected?.id === layer.id}
                onPress={() => onSelect(layer.id)}
              />
            ))}
          </View>
        </ScrollView>
      ) : (
        <Text style={styles.panelHint}>Add as many independent text boxes as you need.</Text>
      )}

      {selected ? (
        <>
          <TextInput
            value={selected.text}
            onChangeText={(text) => onChange({ text }, false)}
            onEndEditing={() => onChange({}, true)}
            multiline
            style={[styles.input, styles.multilineInput]}
            placeholder="Write text"
            placeholderTextColor="#9ca3af"
          />
          <Text style={styles.subheading}>Font</Text>
          <View style={styles.choiceRow}>
            {(["sans", "serif", "mono"] as const).map((fontFamily) => (
              <Choice
                key={fontFamily}
                label={fontFamily}
                selected={selected.fontFamily === fontFamily}
                onPress={() => onChange({ fontFamily }, true)}
              />
            ))}
            <Choice
              label="Bold"
              selected={selected.fontWeight === "bold"}
              onPress={() =>
                onChange(
                  {
                    fontWeight:
                      selected.fontWeight === "bold" ? "normal" : "bold",
                  },
                  true
                )
              }
            />
            <Choice
              label="Italic"
              selected={selected.fontStyle === "italic"}
              onPress={() =>
                onChange(
                  {
                    fontStyle:
                      selected.fontStyle === "italic" ? "normal" : "italic",
                  },
                  true
                )
              }
            />
          </View>
          <Text style={styles.subheading}>Alignment</Text>
          <View style={styles.choiceRow}>
            <ChoiceIcon
              selected={selected.align === "left"}
              icon={<AlignLeft size={18} color={selected.align === "left" ? "#ffffff" : "#111827"} />}
              onPress={() => onChange({ align: "left" }, true)}
            />
            <ChoiceIcon
              selected={selected.align === "center"}
              icon={<AlignCenter size={18} color={selected.align === "center" ? "#ffffff" : "#111827"} />}
              onPress={() => onChange({ align: "center" }, true)}
            />
            <ChoiceIcon
              selected={selected.align === "right"}
              icon={<AlignRight size={18} color={selected.align === "right" ? "#ffffff" : "#111827"} />}
              onPress={() => onChange({ align: "right" }, true)}
            />
          </View>
          <ColorPicker
            label="Text colour"
            selected={selected.color}
            onSelect={(color) => onChange({ color }, true)}
          />
          <ColorPicker
            label="Text background"
            selected={selected.backgroundColor}
            onSelect={(backgroundColor) =>
              onChange({ backgroundColor }, true)
            }
          />
          <ValueSlider
            label="Background opacity"
            value={selected.backgroundOpacity * 100}
            min={0}
            max={100}
            step={1}
            onChange={(value, complete) =>
              onChange({ backgroundOpacity: value / 100 }, complete)
            }
          />
          <ValueSlider
            label="Font size"
            value={selected.fontSize}
            min={12}
            max={160}
            step={1}
            onChange={(fontSize, complete) =>
              onChange({ fontSize }, complete)
            }
          />
          <ValueSlider
            label="Letter spacing"
            value={selected.letterSpacing}
            min={-3}
            max={18}
            step={0.5}
            onChange={(letterSpacing, complete) =>
              onChange({ letterSpacing }, complete)
            }
          />
          <ValueSlider
            label="Opacity"
            value={selected.opacity * 100}
            min={0}
            max={100}
            step={1}
            onChange={(value, complete) =>
              onChange({ opacity: value / 100 }, complete)
            }
          />
          <ValueSlider
            label="Rotation"
            value={selected.rotation}
            min={-180}
            max={180}
            step={1}
            onChange={(rotation, complete) =>
              onChange({ rotation }, complete)
            }
          />
        </>
      ) : null}
    </View>
  );
}

function ElementsPanel({
  selected,
  onAddShape,
  onAddSticker,
  onChange,
}: {
  selected: StudioPhotoShapeLayer | StudioPhotoStickerLayer | null;
  onAddShape: (shape: StudioPhotoShapeKind) => void;
  onAddSticker: (emoji: string) => void;
  onChange: (
    patch: Partial<StudioPhotoShapeLayer | StudioPhotoStickerLayer>,
    complete: boolean
  ) => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Shapes and stickers</Text>
      <Text style={styles.subheading}>Shapes</Text>
      <View style={styles.actionGrid}>
        {(
          [
            ["rectangle", "Rectangle"],
            ["circle", "Circle"],
            ["line", "Line"],
            ["triangle", "Triangle"],
            ["star", "Star"],
            ["heart", "Heart"],
          ] as Array<[StudioPhotoShapeKind, string]>
        ).map(([shape, label]) => (
          <PanelButton
            key={shape}
            icon={
              shape === "circle" ? (
                <Circle size={18} color="#111827" />
              ) : (
                <Square size={18} color="#111827" />
              )
            }
            label={label}
            onPress={() => onAddShape(shape)}
          />
        ))}
      </View>
      <Text style={styles.subheading}>Stickers</Text>
      <View style={styles.stickerGrid}>
        {STICKER_EMOJIS.map((emoji) => (
          <Pressable
            key={emoji}
            onPress={() => onAddSticker(emoji)}
            style={styles.stickerButton}
          >
            <Text style={styles.stickerText}>{emoji}</Text>
          </Pressable>
        ))}
      </View>
      {selected?.kind === "shape" ? (
        <>
          <Text style={styles.subheading}>Selected shape</Text>
          <ColorPicker
            label="Fill"
            selected={selected.fillColor}
            onSelect={(fillColor) => onChange({ fillColor }, true)}
          />
          <ColorPicker
            label="Outline"
            selected={selected.strokeColor}
            onSelect={(strokeColor) => onChange({ strokeColor }, true)}
          />
          <ValueSlider
            label="Outline width"
            value={selected.strokeWidth}
            min={0}
            max={24}
            step={1}
            onChange={(strokeWidth, complete) =>
              onChange({ strokeWidth }, complete)
            }
          />
          <ValueSlider
            label="Opacity"
            value={selected.opacity * 100}
            min={0}
            max={100}
            step={1}
            onChange={(value, complete) =>
              onChange({ opacity: value / 100 }, complete)
            }
          />
          <ValueSlider
            label="Rotation"
            value={selected.rotation}
            min={-180}
            max={180}
            step={1}
            onChange={(rotation, complete) =>
              onChange({ rotation }, complete)
            }
          />
        </>
      ) : selected?.kind === "sticker" ? (
        <>
          <Text style={styles.subheading}>Selected sticker</Text>
          <ValueSlider
            label="Opacity"
            value={selected.opacity * 100}
            min={0}
            max={100}
            step={1}
            onChange={(value, complete) =>
              onChange({ opacity: value / 100 }, complete)
            }
          />
          <ValueSlider
            label="Rotation"
            value={selected.rotation}
            min={-180}
            max={180}
            step={1}
            onChange={(rotation, complete) =>
              onChange({ rotation }, complete)
            }
          />
        </>
      ) : null}
    </View>
  );
}

function PhotosPanel({
  selected,
  onAdd,
  onReplaceMain,
  onCrop,
  onChange,
}: {
  selected: StudioPhotoImageLayer | null;
  onAdd: () => void;
  onReplaceMain: () => void;
  onCrop: () => void;
  onChange: (patch: Partial<StudioPhotoImageLayer>, complete: boolean) => void;
}) {
  return (
    <View style={styles.panel}>
      <View style={styles.panelTitleRow}>
        <Text style={styles.panelTitle}>Photo layers</Text>
        <Pressable style={styles.smallPrimary} onPress={onAdd}>
          <Upload size={16} color="#ffffff" />
          <Text style={styles.smallPrimaryText}>Add photos</Text>
        </Pressable>
      </View>
      <Text style={styles.panelHint}>
        Added photos become independent movable layers and can also be arranged as collages.
      </Text>
      <View style={styles.actionRow}>
        <PanelButton
          icon={<Crop size={18} color="#111827" />}
          label="Free crop"
          onPress={onCrop}
        />
        <PanelButton
          icon={<ImageIcon size={18} color="#111827" />}
          label="Replace main"
          onPress={onReplaceMain}
        />
      </View>
      {selected ? (
        <>
          <Text style={styles.subheading}>Fit</Text>
          <View style={styles.choiceRow}>
            <Choice
              label="Fill frame"
              selected={selected.fit === "cover"}
              onPress={() => onChange({ fit: "cover" }, true)}
            />
            <Choice
              label="Show all"
              selected={selected.fit === "contain"}
              onPress={() => onChange({ fit: "contain" }, true)}
            />
          </View>
          <Text style={styles.subheading}>Mirror</Text>
          <View style={styles.choiceRow}>
            <Choice
              label="Flip horizontal"
              selected={selected.flipX}
              onPress={() => onChange({ flipX: !selected.flipX }, true)}
            />
            <Choice
              label="Flip vertical"
              selected={selected.flipY}
              onPress={() => onChange({ flipY: !selected.flipY }, true)}
            />
          </View>
          <Text style={styles.subheading}>Mask</Text>
          <View style={styles.choiceRow}>
            {(["none", "rounded", "circle", "squircle", "diamond"] as const).map(
              (mask) => (
                <Choice
                  key={mask}
                  label={mask}
                  selected={selected.mask === mask}
                  onPress={() => onChange({ mask }, true)}
                />
              )
            )}
          </View>
          <ColorPicker
            label="Border colour"
            selected={selected.borderColor}
            onSelect={(borderColor) => onChange({ borderColor }, true)}
          />
          <ValueSlider
            label="Border width"
            value={selected.borderWidth}
            min={0}
            max={30}
            step={1}
            onChange={(borderWidth, complete) =>
              onChange({ borderWidth }, complete)
            }
          />
          <ValueSlider
            label="Opacity"
            value={selected.opacity * 100}
            min={0}
            max={100}
            step={1}
            onChange={(value, complete) =>
              onChange({ opacity: value / 100 }, complete)
            }
          />
          <ValueSlider
            label="Rotation"
            value={selected.rotation}
            min={-180}
            max={180}
            step={1}
            onChange={(rotation, complete) =>
              onChange({ rotation }, complete)
            }
          />
        </>
      ) : (
        <Text style={styles.panelHint}>Select a photo layer on the canvas or in Layers.</Text>
      )}
    </View>
  );
}

function CollagePanel({
  onApply,
  onAdd,
}: {
  onApply: (layout: (typeof COLLAGE_LAYOUTS)[number]) => void;
  onAdd: () => void;
}) {
  return (
    <View style={styles.panel}>
      <View style={styles.panelTitleRow}>
        <Text style={styles.panelTitle}>Collages</Text>
        <Pressable style={styles.smallPrimary} onPress={onAdd}>
          <ImageIcon size={16} color="#ffffff" />
          <Text style={styles.smallPrimaryText}>Add photos</Text>
        </Pressable>
      </View>
      <Text style={styles.panelHint}>
        Choose a layout. Berries will ask for any additional photos the layout needs.
      </Text>
      <View style={styles.collageGrid}>
        {COLLAGE_LAYOUTS.map((layout) => (
          <Pressable
            key={layout.id}
            style={styles.collageCard}
            onPress={() => onApply(layout)}
          >
            <View style={styles.collagePreview}>
              {layout.slots.map((slot, index) => (
                <View
                  key={index}
                  style={[
                    styles.collageSlot,
                    {
                      left: `${(slot.x - slot.width / 2) * 100}%`,
                      top: `${(slot.y - slot.height / 2) * 100}%`,
                      width: `${slot.width * 100}%`,
                      height: `${slot.height * 100}%`,
                    },
                  ]}
                />
              ))}
            </View>
            <Text style={styles.collageLabel}>{layout.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function BackgroundPanel({
  photo,
  canvas,
  onChange,
  onCanvasChange,
}: {
  photo: NonNullable<StudioEditManifest["photo"]>;
  canvas: NonNullable<StudioEditManifest["canvas"]>;
  onChange: (next: NonNullable<StudioEditManifest["photo"]>) => void;
  onCanvasChange: (
    patch: Partial<NonNullable<StudioEditManifest["canvas"]>>
  ) => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Canvas, background and frame</Text>
      <Text style={styles.subheading}>Canvas size</Text>
      <View style={styles.choiceRow}>
        {([
          ["Original", null],
          ["1:1", 1],
          ["4:5", 4 / 5],
          ["3:4", 3 / 4],
          ["9:16", 9 / 16],
          ["16:9", 16 / 9],
        ] as Array<[string, number | null]>).map(([label, ratio]) => (
          <Choice
            key={label}
            label={label}
            selected={
              ratio == null
                ? canvas.aspectRatio == null
                : Math.abs((canvas.aspectRatio || 0) - ratio) < 0.001
            }
            onPress={() => onCanvasChange({ aspectRatio: ratio })}
          />
        ))}
      </View>
      <Text style={styles.subheading}>Background</Text>
      <View style={styles.choiceRow}>
        <Choice
          label="Solid colour"
          selected={photo.background.type === "solid"}
          onPress={() =>
            onChange({
              ...photo,
              background: { ...photo.background, type: "solid" },
            })
          }
        />
        <Choice
          label="Blurred photo"
          selected={photo.background.type === "blurred-photo"}
          onPress={() =>
            onChange({
              ...photo,
              background: {
                ...photo.background,
                type: "blurred-photo",
              },
            })
          }
        />
      </View>
      <ColorPicker
        label="Canvas colour"
        selected={photo.background.color}
        colors={BACKGROUND_COLORS}
        onSelect={(color) =>
          onChange({
            ...photo,
            background: { ...photo.background, color },
          })
        }
      />
      {photo.background.type === "blurred-photo" ? (
        <ValueSlider
          label="Background blur"
          value={photo.background.blur}
          min={4}
          max={40}
          step={1}
          onChange={(blur, complete) => {
            if (complete || blur !== photo.background.blur) {
              onChange({
                ...photo,
                background: { ...photo.background, blur },
              });
            }
          }}
        />
      ) : null}
      <Text style={styles.subheading}>Frame</Text>
      <View style={styles.choiceRow}>
        {(["none", "simple", "polaroid", "film", "neon"] as const).map(
          (style) => (
            <Choice
              key={style}
              label={style}
              selected={photo.frame.style === style}
              onPress={() =>
                onChange({
                  ...photo,
                  frame: { ...photo.frame, style },
                })
              }
            />
          )
        )}
      </View>
      <ColorPicker
        label="Frame colour"
        selected={photo.frame.color}
        onSelect={(color) =>
          onChange({
            ...photo,
            frame: { ...photo.frame, color },
          })
        }
      />
      <ValueSlider
        label="Frame width"
        value={photo.frame.width}
        min={0}
        max={50}
        step={1}
        onChange={(width, complete) => {
          if (complete || width !== photo.frame.width) {
            onChange({
              ...photo,
              frame: { ...photo.frame, width },
            });
          }
        }}
      />
    </View>
  );
}

function LayersPanel({
  layers,
  selectedId,
  onSelect,
  onToggle,
  onMove,
  onDuplicate,
  onDelete,
}: {
  layers: StudioPhotoLayer[];
  selectedId: string;
  onSelect: (id: string) => void;
  onToggle: (layer: StudioPhotoLayer) => void;
  onMove: (direction: "forward" | "backward" | "front" | "back") => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const sorted = [...layers].sort((a, b) => b.zIndex - a.zIndex);
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Layers</Text>
      <Text style={styles.panelHint}>
        The top item appears in front. Select a layer, then change its order or visibility.
      </Text>
      {sorted.map((layer) => (
        <Pressable
          key={layer.id}
          onPress={() => onSelect(layer.id)}
          style={[
            styles.layerRow,
            selectedId === layer.id && styles.layerRowSelected,
          ]}
        >
          <View style={styles.layerIcon}>
            {layer.kind === "image" ? (
              <ImageIcon size={17} color="#111827" />
            ) : layer.kind === "text" ? (
              <Type size={17} color="#111827" />
            ) : layer.kind === "sticker" ? (
              <Sticker size={17} color="#111827" />
            ) : (
              <Shapes size={17} color="#111827" />
            )}
          </View>
          <View style={styles.layerCopy}>
            <Text style={styles.layerTitle}>
              {layer.id === "base-photo"
                ? "Main photo"
                : layer.kind === "text"
                  ? layer.text.slice(0, 28) || "Text"
                  : layer.kind === "sticker"
                    ? `${layer.emoji} Sticker`
                    : layer.kind === "shape"
                      ? `${layer.shape} shape`
                      : "Photo"}
            </Text>
            <Text style={styles.layerMeta}>
              {layer.visible ? "Visible" : "Hidden"} · {Math.round(layer.opacity * 100)}%
            </Text>
          </View>
          <Pressable
            hitSlop={10}
            onPress={() => onToggle(layer)}
            style={styles.layerAction}
          >
            {layer.visible ? (
              <Eye size={18} color="#111827" />
            ) : (
              <EyeOff size={18} color="#6b7280" />
            )}
          </Pressable>
        </Pressable>
      ))}
      <View style={styles.actionGrid}>
        <PanelButton
          icon={<BringToFront size={18} color="#111827" />}
          label="To front"
          onPress={() => onMove("front")}
        />
        <PanelButton
          icon={<ArrowUp size={18} color="#111827" />}
          label="Forward"
          onPress={() => onMove("forward")}
        />
        <PanelButton
          icon={<ArrowDown size={18} color="#111827" />}
          label="Backward"
          onPress={() => onMove("backward")}
        />
        <PanelButton
          icon={<Copy size={18} color="#111827" />}
          label="Duplicate"
          onPress={onDuplicate}
        />
        <PanelButton
          icon={<Trash2 size={18} color="#b91c1c" />}
          label="Delete"
          onPress={onDelete}
        />
      </View>
    </View>
  );
}

function ExportPanel({
  caption,
  onCaption,
  visibility,
  onVisibility,
  allowComments,
  onAllowComments,
  onSave,
  onShare,
  onPost,
}: {
  caption: string;
  onCaption: (value: string) => void;
  visibility: "public" | "followers";
  onVisibility: (value: "public" | "followers") => void;
  allowComments: boolean;
  onAllowComments: (value: boolean) => void;
  onSave: () => void;
  onShare: () => void;
  onPost: () => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>Export finished photo</Text>
      <Text style={styles.panelHint}>
        All adjustments, filters, text, photos, stickers, shapes, masks, collages, backgrounds, and frames are flattened into the final image.
      </Text>
      <TextInput
        value={caption}
        onChangeText={onCaption}
        placeholder="Write a Stream caption"
        placeholderTextColor="#9ca3af"
        multiline
        style={[styles.input, styles.captionInput]}
      />
      <View style={styles.choiceRow}>
        <Choice
          label="Public"
          selected={visibility === "public"}
          onPress={() => onVisibility("public")}
        />
        <Choice
          label="Followers"
          selected={visibility === "followers"}
          onPress={() => onVisibility("followers")}
        />
      </View>
      <View style={styles.switchRow}>
        <View>
          <Text style={styles.switchTitle}>Allow comments</Text>
          <Text style={styles.switchHint}>People can respond to this post.</Text>
        </View>
        <Switch value={allowComments} onValueChange={onAllowComments} />
      </View>
      <Pressable style={styles.primaryButton} onPress={onPost}>
        <Send size={18} color="#ffffff" />
        <Text style={styles.primaryButtonText}>Post directly to Berries</Text>
      </Pressable>
      <View style={styles.actionRow}>
        <PanelButton
          icon={<Download size={18} color="#111827" />}
          label="Save to phone"
          onPress={onSave}
        />
        <PanelButton
          icon={<Share2 size={18} color="#111827" />}
          label="Share"
          onPress={onShare}
        />
      </View>
    </View>
  );
}

function ColorPicker({
  label,
  selected,
  onSelect,
  colors = LAYER_COLORS,
}: {
  label: string;
  selected: string;
  onSelect: (color: string) => void;
  colors?: string[];
}) {
  return (
    <View style={styles.colorSection}>
      <Text style={styles.subheading}>{label}</Text>
      <View style={styles.colorRow}>
        {colors.map((color) => (
          <Pressable
            key={color}
            onPress={() => onSelect(color)}
            style={[
              styles.colorButton,
              { backgroundColor: color },
              selected === color && styles.colorButtonSelected,
            ]}
          >
            {selected === color ? (
              <Check
                size={14}
                color={color === "#ffffff" || color === "#f8fafc" ? "#111827" : "#ffffff"}
              />
            ) : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function ValueSlider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number, complete: boolean) => void;
}) {
  const widthRef = useRef(1);
  const update = (locationX: number, complete: boolean) => {
    const ratio = clamp(locationX / Math.max(1, widthRef.current), 0, 1);
    const raw = min + ratio * (max - min);
    const next = Math.round(raw / step) * step;
    onChange(Number(next.toFixed(step < 1 ? 1 : 0)), complete);
  };
  const ratio = clamp((value - min) / (max - min), 0, 1);

  return (
    <View style={styles.sliderBlock}>
      <View style={styles.sliderHeader}>
        <Text style={styles.sliderLabel}>{label}</Text>
        <Text style={styles.sliderValue}>
          {Number.isInteger(value) ? value : value.toFixed(1)}
        </Text>
      </View>
      <View
        style={styles.sliderTouch}
        onLayout={(event) => {
          widthRef.current = event.nativeEvent.layout.width;
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(event) =>
          update(event.nativeEvent.locationX, false)
        }
        onResponderMove={(event) =>
          update(event.nativeEvent.locationX, false)
        }
        onResponderRelease={(event) =>
          update(event.nativeEvent.locationX, true)
        }
      >
        <View style={styles.sliderTrack}>
          <View
            style={[styles.sliderFill, { width: `${ratio * 100}%` }]}
          />
          <View
            style={[styles.sliderThumb, { left: `${ratio * 100}%` }]}
          />
        </View>
      </View>
    </View>
  );
}

function Choice({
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

function ChoiceIcon({
  icon,
  selected,
  onPress,
}: {
  icon: React.ReactNode;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.choiceIcon, selected && styles.choiceSelected]}
    >
      {icon}
    </Pressable>
  );
}

function PanelButton({
  icon,
  label,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.panelButton} onPress={onPress}>
      {icon}
      <Text style={styles.panelButtonText}>{label}</Text>
    </Pressable>
  );
}

function IconButton({
  icon,
  onPress,
}: {
  icon: React.ReactNode;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.iconButton} onPress={onPress}>
      {icon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#09090b" },
  flex: { flex: 1 },
  header: {
    minHeight: 54,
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
  disabled: { opacity: 0.3 },
  titleInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
    paddingHorizontal: 7,
  },
  aiRoomSafeArea: { flex: 1, backgroundColor: "#151515" },
  aiRoomTopBar: {
    minHeight: 76,
    paddingHorizontal: 28,
    paddingTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  aiRoomCloseButton: {
    width: 55,
    height: 55,
    borderRadius: 28,
    backgroundColor: "#101010",
    alignItems: "center",
    justifyContent: "center",
  },
  aiRoomSaveButton: {
    height: 52,
    minWidth: 104,
    borderRadius: 16,
    backgroundColor: "#22c7dc",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  aiRoomSaveText: { color: "#020617", fontSize: 20, fontWeight: "900" },
  aiRoomPreviewArea: {
    flex: 1,
    minHeight: 260,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  aiRoomLoadingPreview: {
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#101010",
  },
  aiRoomMutedText: { color: "#9ca3af", fontWeight: "800" },
  aiRoomBottomTray: {
    backgroundColor: "#101113",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#24262b",
    paddingTop: 10,
  },
  aiRoomPanel: {
    minHeight: 142,
    paddingBottom: 8,
  },
  aiRoomChipRow: {
    gap: 10,
    paddingHorizontal: 22,
    paddingBottom: 10,
  },
  aiRoomPromptChip: {
    minHeight: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: "#3b3d45",
    backgroundColor: "#1d1f25",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  aiRoomPromptChipText: {
    color: "#f8fafc",
    fontSize: 17,
    fontWeight: "900",
  },
  aiRoomCategoryRow: {
    gap: 26,
    alignItems: "center",
    paddingHorizontal: 28,
    paddingVertical: 8,
  },
  aiRoomCategory: {
    color: "#858894",
    fontSize: 17,
    fontWeight: "900",
  },
  aiRoomCategoryActive: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "900",
  },
  aiRoomPresetRow: {
    gap: 12,
    paddingHorizontal: 28,
    paddingVertical: 10,
  },
  aiRoomFilterCard: {
    width: 112,
    height: 126,
    borderRadius: 13,
    overflow: "hidden",
    backgroundColor: "#1b1c20",
    borderWidth: 1,
    borderColor: "#292b31",
  },
  aiRoomCardSelected: {
    borderColor: "#22d3ee",
    borderWidth: 2,
  },
  aiRoomFilterImage: {
    width: "100%",
    height: "100%",
    resizeMode: "cover",
  },
  aiRoomFilterFallback: {
    flex: 1,
    backgroundColor: "#27272a",
  },
  aiRoomFilterShade: {
    ...StyleSheet.absoluteFillObject,
    borderBottomWidth: 34,
    borderBottomColor: "rgba(0,0,0,0.42)",
  },
  aiRoomFilterLabel: {
    position: "absolute",
    left: 8,
    right: 8,
    bottom: 8,
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
    textAlign: "center",
  },
  aiRoomRetouchCard: {
    width: 116,
    minHeight: 126,
    borderRadius: 14,
    backgroundColor: "#1b1c20",
    borderWidth: 1,
    borderColor: "#292b31",
    padding: 9,
  },
  aiRoomRetouchFace: {
    flex: 1,
    minHeight: 68,
    borderRadius: 11,
    backgroundColor: "#282a30",
    alignItems: "center",
    justifyContent: "center",
  },
  aiRoomRetouchLabel: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
    marginTop: 8,
  },
  aiRoomRetouchSub: {
    color: "#858894",
    fontSize: 10,
    fontWeight: "800",
    marginTop: 2,
  },
  aiRoomRoundToolRow: {
    gap: 14,
    paddingHorizontal: 24,
    paddingVertical: 10,
    alignItems: "flex-start",
  },
  aiRoomRoundTool: {
    width: 92,
    alignItems: "center",
    gap: 8,
  },
  aiRoomRoundToolIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#1d1f24",
    alignItems: "center",
    justifyContent: "center",
  },
  aiRoomRoundToolLabel: {
    minHeight: 34,
    color: "#b7bac4",
    fontSize: 13,
    fontWeight: "900",
    textAlign: "center",
  },
  aiRoomTextInput: {
    minHeight: 54,
    marginHorizontal: 24,
    marginTop: 5,
    borderRadius: 14,
    backgroundColor: "#1b1c20",
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "800",
    paddingHorizontal: 16,
  },
  aiRoomTextPreset: {
    width: 130,
    height: 98,
    borderRadius: 12,
    backgroundColor: "#1b1c20",
    borderWidth: 1,
    borderColor: "#30323a",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  aiRoomTextPresetText: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "900",
    textAlign: "center",
  },
  aiRoomColorRow: {
    gap: 10,
    paddingHorizontal: 28,
    paddingBottom: 10,
  },
  aiRoomColorDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#3f3f46",
  },
  aiRoomActionBubble: {
    width: 92,
    alignItems: "center",
    gap: 8,
  },
  aiRoomActionBubbleActive: {},
  aiRoomActionBubbleText: {
    color: "#a8abb5",
    fontSize: 12,
    fontWeight: "900",
    textAlign: "center",
  },
  aiRoomActionBubbleTextActive: { color: "#ffffff" },
  aiRoomPromptInputRow: {
    minHeight: 68,
    marginHorizontal: 24,
    marginTop: 4,
    borderRadius: 34,
    backgroundColor: "#24262c",
    borderWidth: 1,
    borderColor: "#363942",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: 20,
    paddingRight: 8,
  },
  aiRoomPromptInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "800",
    paddingVertical: 12,
  },
  aiRoomRunButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  aiRoomBottomNav: {
    minHeight: 86,
    flexDirection: "row",
    alignItems: "stretch",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#24262b",
    backgroundColor: "#101113",
  },
  aiRoomNavItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    position: "relative",
  },
  aiRoomNavLabel: {
    color: "#8b8d97",
    fontSize: 12,
    fontWeight: "900",
    textAlign: "center",
  },
  aiRoomNavLabelActive: { color: "#ffffff" },
  aiRoomNavIndicator: {
    position: "absolute",
    bottom: 11,
    width: 28,
    height: 4,
    borderRadius: 2,
    backgroundColor: "transparent",
  },
  aiRoomNavIndicatorActive: { backgroundColor: "#22d3ee" },
  previewSection: {
    minHeight: 220,
    maxHeight: 452,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    backgroundColor: "#09090b",
  },
  previewLoading: {
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    backgroundColor: "#18181b",
    borderRadius: 10,
  },
  previewLoadingText: { color: "#ffffff", fontWeight: "800" },
  exportCanvasHost: {
    position: "absolute",
    top: 0,
    zIndex: -1,
  },
  selectedBar: {
    height: 43,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#27272a",
  },
  selectedLabel: {
    flex: 1,
    color: "#d4d4d8",
    textTransform: "capitalize",
    fontSize: 11,
    fontWeight: "800",
  },
  iconButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#3f3f46",
    alignItems: "center",
    justifyContent: "center",
  },
  toolStrip: {
    flexGrow: 0,
    height: 66,
    backgroundColor: "#111113",
  },
  toolStripContent: {
    paddingHorizontal: 6,
    alignItems: "stretch",
  },
  toolButton: {
    width: 68,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    opacity: 0.55,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  toolButtonActive: {
    opacity: 1,
    borderBottomColor: "#22d3ee",
  },
  toolLabel: {
    color: "#ffffff",
    fontSize: 9,
    fontWeight: "800",
  },
  panelScroll: { flex: 1, backgroundColor: "#ffffff" },
  panelContent: { padding: 14, paddingBottom: 44 },
  panel: { gap: 12 },
  panelTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  panelTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
  },
  panelHint: {
    color: "#6b7280",
    fontSize: 12,
    lineHeight: 18,
  },
  subheading: {
    color: "#374151",
    fontSize: 12,
    fontWeight: "900",
    marginTop: 3,
  },
  actionRow: {
    flexDirection: "row",
    gap: 8,
  },
  actionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  panelButton: {
    minWidth: "30%",
    flexGrow: 1,
    minHeight: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 8,
  },
  panelButtonText: {
    color: "#111827",
    fontSize: 10,
    fontWeight: "800",
    textAlign: "center",
  },
  smallPrimary: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: "#111827",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  smallPrimaryText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },
  choiceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  choice: {
    minHeight: 35,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
  },
  choiceSelected: {
    backgroundColor: "#111827",
    borderColor: "#111827",
  },
  choiceText: {
    color: "#374151",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  choiceTextSelected: { color: "#ffffff" },
  choiceIcon: {
    width: 42,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#111827",
    fontWeight: "700",
  },
  multilineInput: {
    minHeight: 84,
    textAlignVertical: "top",
  },
  captionInput: {
    minHeight: 90,
    textAlignVertical: "top",
  },
  sliderBlock: { gap: 4 },
  sliderHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sliderLabel: {
    color: "#374151",
    fontSize: 11,
    fontWeight: "800",
  },
  sliderValue: {
    minWidth: 44,
    textAlign: "right",
    color: "#111827",
    fontSize: 11,
    fontWeight: "900",
  },
  sliderTouch: {
    height: 30,
    justifyContent: "center",
  },
  sliderTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "#d1d5db",
    position: "relative",
  },
  sliderFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "#111827",
  },
  sliderThumb: {
    position: "absolute",
    top: -7,
    marginLeft: -9,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: "#ffffff",
    backgroundColor: "#111827",
  },
  filterGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  filterCard: {
    width: "30%",
    minHeight: 82,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 7,
    gap: 5,
  },
  filterCardSelected: {
    borderColor: "#111827",
    borderWidth: 2,
  },
  filterSwatch: {
    flex: 1,
    minHeight: 45,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  filterLabel: {
    color: "#111827",
    fontSize: 10,
    fontWeight: "800",
    textAlign: "center",
  },
  colorSection: { gap: 6 },
  colorRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  colorButton: {
    width: 31,
    height: 31,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
  },
  colorButtonSelected: {
    borderWidth: 3,
    borderColor: "#22d3ee",
  },
  stickerGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  stickerButton: {
    width: 45,
    height: 45,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  stickerText: { fontSize: 25 },
  collageGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  collageCard: {
    width: "47%",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 12,
    padding: 8,
    gap: 6,
  },
  collagePreview: {
    height: 100,
    borderRadius: 8,
    backgroundColor: "#e5e7eb",
    position: "relative",
    overflow: "hidden",
  },
  collageSlot: {
    position: "absolute",
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#ffffff",
    backgroundColor: "#94a3b8",
  },
  collageLabel: {
    color: "#111827",
    fontSize: 11,
    fontWeight: "900",
    textAlign: "center",
  },
  layerRow: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  layerRowSelected: {
    borderColor: "#111827",
    backgroundColor: "#f8fafc",
  },
  layerIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  layerCopy: { flex: 1 },
  layerTitle: {
    color: "#111827",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  layerMeta: {
    color: "#6b7280",
    fontSize: 10,
    marginTop: 2,
  },
  layerAction: { padding: 8 },
  switchRow: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  switchTitle: { color: "#111827", fontWeight: "900" },
  switchHint: { color: "#6b7280", fontSize: 10, marginTop: 2 },
  primaryButton: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: "#111827",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryButtonText: {
    color: "#ffffff",
    fontWeight: "900",
  },
  cropModal: { flex: 1, backgroundColor: "#09090b" },
  cropHeader: {
    minHeight: 62, flexDirection: "row", alignItems: "center", gap: 10,
    paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#27272a",
  },
  cropHeaderButton: {
    width: 40, height: 40, borderRadius: 20, alignItems: "center",
    justifyContent: "center", borderWidth: 1, borderColor: "#3f3f46",
  },
  cropHeaderCopy: { flex: 1 },
  cropHeaderTitle: { color: "#ffffff", fontSize: 17, fontWeight: "900" },
  cropHeaderHint: { color: "#a1a1aa", fontSize: 10, marginTop: 2 },
  cropApplyButton: {
    minHeight: 40, borderRadius: 20, paddingHorizontal: 14,
    backgroundColor: "#22d3ee", flexDirection: "row",
    alignItems: "center", gap: 6,
  },
  cropApplyText: { color: "#111827", fontWeight: "900" },
  cropWorkspace: {
    flex: 1, alignItems: "center", justifyContent: "center", padding: 16,
  },
  cropImageStage: {
    position: "relative", backgroundColor: "#18181b", overflow: "hidden",
  },
  cropShade: { position: "absolute", backgroundColor: "rgba(0,0,0,0.62)" },
  cropSelection: {
    position: "absolute", borderWidth: 2, borderColor: "#ffffff",
    backgroundColor: "rgba(255,255,255,0.02)",
  },
  cropGridLineV1: {
    position: "absolute", left: "33.333%", top: 0, bottom: 0,
    width: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.68)",
  },
  cropGridLineV2: {
    position: "absolute", left: "66.666%", top: 0, bottom: 0,
    width: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.68)",
  },
  cropGridLineH1: {
    position: "absolute", top: "33.333%", left: 0, right: 0,
    height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.68)",
  },
  cropGridLineH2: {
    position: "absolute", top: "66.666%", left: 0, right: 0,
    height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.68)",
  },
  cropResizeTouch: {
    position: "absolute", width: 36, height: 36,
    alignItems: "center", justifyContent: "center", zIndex: 20,
  },
  cropResizeDot: {
    width: 14, height: 14, borderRadius: 7, backgroundColor: "#ffffff",
    borderWidth: 2, borderColor: "#111827",
  },
  cropPresetPanel: {
    minHeight: 92, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#27272a", paddingTop: 10, paddingBottom: 12,
  },
  cropPresetTitle: {
    color: "#ffffff", fontSize: 12, fontWeight: "900",
    paddingHorizontal: 14, marginBottom: 8,
  },
  cropPresetRow: { paddingHorizontal: 12, gap: 8 },
  blocker: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5000,
    backgroundColor: "rgba(0,0,0,0.78)",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  blockerText: {
    color: "#ffffff",
    fontWeight: "900",
  },
});
