
import * as ImagePicker from "expo-image-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import { router, useFocusEffect } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import {
  ArrowLeft,
  Camera,
  ChevronRight,
  Clock,
  FileVideo2,
  Image as ImageIcon,
  LayoutTemplate,
  PenLine,
  Plus,
  Radio,
  Scissors,
  Sparkles,
  Trash2,
  WandSparkles,
} from "lucide-react-native";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  createStudioProject,
  deleteStudioProject,
  loadStudioProjects,
  saveStudioProject,
  uploadStudioVideoClip,
} from "./StudioEngine";
import type {
  StudioCreateAsset,
  StudioProject,
  StudioProjectSeed,
  StudioProjectType,
} from "./StudioTypes";
import { normalizeVideoTimeline } from "./StudioVideoTimeline";

type StudioHomeMode = "autocut" | "design" | "ai";

function formatUpdatedAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently edited";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function projectStatusLabel(project: StudioProject) {
  if (project.status === "published") return "Published";
  if (project.published_post_id) return "Posted";
  return "Draft";
}

function projectKindLabel(project: StudioProject) {
  return project.project_type === "video" ? "Video edit" : "Photo design";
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

function studioHomeSeed(mode: StudioHomeMode, asset: StudioCreateAsset): StudioProjectSeed {
  const naturalAspect =
    asset.width && asset.height ? Number(asset.width) / Number(asset.height) : null;
  const title =
    mode === "autocut"
      ? "AutoCut draft"
      : mode === "design"
        ? "Design draft"
        : "AI Lab draft";
  return {
    title,
    templateId: `studio-${mode}`,
    aspectRatio: naturalAspect,
    manifest: {
      version: 4,
      templateId: `studio-${mode}`,
      aspectRatio: naturalAspect,
      canvas: {
        aspectRatio: naturalAspect,
        fit: mode === "autocut" ? "cover" : "contain",
        background: mode === "design" ? "#ffffff" : "#000000",
      },
      export:
        asset.type === "video"
          ? {
              settings: {
                resolution: "1080p",
                frameRate: 30,
                bitrateMbps: 10,
                includeCaptions: true,
                normalizeAudio: true,
                format: "mp4",
              },
            }
          : undefined,
    },
  };
}

export default function StudioHomeScreen() {
  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setProjects(await loadStudioProjects());
    } catch (error: any) {
      Alert.alert(
        "Berries Studio",
        error?.message || "Could not load your projects."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => void load(), [load]));

  const openAsset = async (
    asset: ImagePicker.ImagePickerAsset,
    mode?: StudioHomeMode
  ) => {
    try {
      setCreating(true);
      const studioAsset = await toStudioAsset(asset);
      const project = await createStudioProject(
        studioAsset,
        mode ? studioHomeSeed(mode, studioAsset) : undefined
      );
      router.push({
        pathname: "/chat/studio/[projectId]" as any,
        params: { projectId: project.id },
      });
    } catch (error: any) {
      Alert.alert(
        "Berries Studio",
        error?.message || "Could not create this project."
      );
    } finally {
      setCreating(false);
    }
  };

  const pick = async (type: StudioProjectType, mode?: StudioHomeMode) => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Photos permission", "Allow Berries to open media for Studio projects.");
        return;
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: type === "video" ? ["videos"] : ["images"],
        allowsMultipleSelection: type === "video",
        selectionLimit: type === "video" ? 20 : 1,
        quality: 1,
      };
      if (type === "video") {
        options.videoQuality = ImagePicker.UIImagePickerControllerQualityType.High;
      }
      const result = await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets[0]) return;

      if (type !== "video" || result.assets.length === 1) {
        await openAsset(result.assets[0], mode);
        return;
      }

      setCreating(true);
      const firstAsset = await toStudioAsset(result.assets[0]);
      const project = await createStudioProject(
        firstAsset,
        mode ? studioHomeSeed(mode, firstAsset) : undefined
      );
      let timeline = normalizeVideoTimeline(project);
      for (let index = 1; index < result.assets.length; index += 1) {
        const clip = await uploadStudioVideoClip(project.id, await toStudioAsset(result.assets[index]));
        timeline = { ...timeline, clips: [...timeline.clips, clip] };
      }
      const manifest = { ...project.edit_manifest, version: 4 as const, videoTimeline: timeline };
      await saveStudioProject(project.id, {
        edit_manifest: manifest,
        thumbnail_url: timeline.clips[0]?.thumbnailUrl || project.thumbnail_url,
      });
      router.push({ pathname: "/chat/studio/[projectId]" as any, params: { projectId: project.id } });
    } catch (error: any) {
      Alert.alert("Open media", error?.message || "The photo or video picker could not be opened.");
    } finally {
      setCreating(false);
    }
  };

  const capture = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Camera permission",
        "Allow Berries to record photos and videos."
      );
      return;
    }
    Alert.alert("Create", "Choose media type.", [
      { text: "Cancel", style: "cancel" },
      { text: "Photo", onPress: () => void launchCamera("image") },
      { text: "Video", onPress: () => void launchCamera("video") },
    ]);
  };

  const launchCamera = async (type: StudioProjectType) => {
    try {
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: type === "video" ? ["videos"] : ["images"],
        quality: 1,
      };
      if (type === "video") {
        options.videoMaxDuration = 600;
        options.videoQuality = ImagePicker.UIImagePickerControllerQualityType.High;
      }
      const result = await ImagePicker.launchCameraAsync(options);
      if (!result.canceled && result.assets[0]) await openAsset(result.assets[0]);
    } catch (error: any) {
      Alert.alert("Camera", error?.message || "The camera could not be opened.");
    }
  };

  const remove = (project: StudioProject) => {
    Alert.alert("Delete project?", project.title, [
      { text: "Keep", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteStudioProject(project.id);
            setProjects((current) =>
              current.filter((item) => item.id !== project.id)
            );
          } catch (error: any) {
            Alert.alert(
              "Delete",
              error?.message || "Could not delete this project."
            );
          }
        },
      },
    ]);
  };

  const primaryTools = [
    {
      key: "autocut",
      label: "AutoCut",
      text: "Timeline, clips, music, captions, export",
      icon: <Scissors size={24} color="#ffffff" />,
      onPress: () => void pick("video", "autocut"),
    },
    {
      key: "design",
      label: "Design",
      text: "Canvas-style photo posts, layers, text",
      icon: <ImageIcon size={24} color="#ffffff" />,
      onPress: () => void pick("image", "design"),
    },
    {
      key: "ai",
      label: "AI Lab",
      text: "Retouch, remove background, restyle",
      icon: <WandSparkles size={24} color="#ffffff" />,
      onPress: () => void pick("image", "ai"),
    },
  ];

  const quickTools = [
    {
      key: "camera",
      label: "Camera",
      text: "Record fresh media",
      icon: <Camera size={21} color="#0f172a" />,
      onPress: () => void capture(),
    },
    {
      key: "templates",
      label: "Templates",
      text: "Start from a layout",
      icon: <LayoutTemplate size={21} color="#0f172a" />,
      onPress: () => router.push("/chat/studio-templates" as any),
    },
    {
      key: "quick",
      label: "Quick post",
      text: "Post without editing",
      icon: <Plus size={21} color="#0f172a" />,
      onPress: () => router.push("/chat/quick-post" as any),
    },
    {
      key: "live",
      label: "Go Live",
      text: "Set up a stream",
      icon: <Radio size={21} color="#0f172a" />,
      onPress: () => router.push("/chat/live/create" as any),
    },
  ];

  const latestProject = projects[0] || null;

  const renderProject = ({ item }: { item: StudioProject }) => (
    <Pressable
      onPress={() =>
        router.push({
          pathname: "/chat/studio/[projectId]" as any,
          params: { projectId: item.id },
        })
      }
      style={styles.projectCard}
    >
      {item.thumbnail_url ? (
        <Image
          source={{ uri: item.thumbnail_url }}
          style={styles.projectImage}
        />
      ) : (
        <View style={styles.projectFallback}>
          {item.project_type === "video" ? (
            <FileVideo2 size={27} color="#0f172a" />
          ) : (
            <ImageIcon size={27} color="#0f172a" />
          )}
        </View>
      )}
      <View style={styles.projectBody}>
        <View style={styles.projectTitleRow}>
          <Text style={styles.projectTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <View
            style={[
              styles.statusPill,
              item.status === "published" && styles.statusPillPublished,
            ]}
          >
            <Text
              style={[
                styles.statusText,
                item.status === "published" && styles.statusTextPublished,
              ]}
            >
              {projectStatusLabel(item)}
            </Text>
          </View>
        </View>
        <Text style={styles.projectMeta}>{projectKindLabel(item)}</Text>
        <View style={styles.projectDateRow}>
          <Clock size={13} color="#64748b" />
          <Text style={styles.projectDate}>{formatUpdatedAt(item.updated_at)}</Text>
        </View>
      </View>
      <Pressable
        accessibilityLabel={`Delete ${item.title}`}
        onPress={() => remove(item)}
        style={styles.deleteButton}
      >
        <Trash2 size={17} color="#475569" />
      </Pressable>
    </Pressable>
  );

  const listHeader = (
    <>
      <View style={styles.createBand}>
        <View style={styles.createBandTop}>
          <View>
            <Text style={styles.eyebrowDark}>BERRIES STUDIO</Text>
            <Text style={styles.createTitle}>Create for Stream</Text>
          </View>
          <View style={styles.sparkBadge}>
            <Sparkles size={18} color="#ffffff" />
          </View>
        </View>
        <Text style={styles.createText}>
          Pick the workflow first, then publish to Stream when it is ready.
        </Text>

        <View style={styles.primaryGrid}>
          {primaryTools.map((tool) => (
            <Pressable
              key={tool.key}
              onPress={tool.onPress}
              style={styles.primaryTool}
            >
              <View style={styles.primaryIcon}>{tool.icon}</View>
              <View style={{ flex: 1 }}>
                <Text style={styles.primaryLabel}>{tool.label}</Text>
                <Text style={styles.primaryText}>{tool.text}</Text>
              </View>
              <ChevronRight size={18} color="#ffffff" />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.quickGrid}>
        {quickTools.map((tool) => (
          <Pressable key={tool.key} onPress={tool.onPress} style={styles.quickTool}>
            <View style={styles.quickIcon}>{tool.icon}</View>
            <Text style={styles.quickLabel}>{tool.label}</Text>
            <Text style={styles.quickText}>{tool.text}</Text>
          </Pressable>
        ))}
      </View>

      {latestProject ? (
        <Pressable
          onPress={() =>
            router.push({
              pathname: "/chat/studio/[projectId]" as any,
              params: { projectId: latestProject.id },
            })
          }
          style={styles.continueBand}
        >
          <View style={styles.continueIcon}>
            <PenLine size={20} color="#0f172a" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.continueLabel}>Continue editing</Text>
            <Text style={styles.continueTitle} numberOfLines={1}>
              {latestProject.title}
            </Text>
          </View>
          <ChevronRight size={21} color="#0f172a" />
        </Pressable>
      ) : null}

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Drafts</Text>
        <Text style={styles.sectionHint}>{projects.length} saved</Text>
      </View>
    </>
  );

  const emptyProjects = loading ? (
    <View style={styles.loadingProjects}>
      <ActivityIndicator color="#0f172a" />
      <Text style={styles.loadingProjectsText}>Loading drafts…</Text>
    </View>
  ) : (
    <View style={styles.emptyProjects}>
      <View style={styles.emptyIcon}>
        <FileVideo2 size={30} color="#0f172a" />
      </View>
      <Text style={styles.emptyTitle}>No drafts yet</Text>
      <Text style={styles.emptyText}>Start with a video edit, photo design, or template.</Text>
      <Pressable onPress={() => router.push("/chat/studio-templates" as any)} style={styles.emptyButton}>
        <LayoutTemplate size={18} color="#ffffff" />
        <Text style={styles.emptyButtonText}>Browse templates</Text>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable onPress={() => safeChatBack("/chat/stream")} style={styles.iconButton}>
          <ArrowLeft size={22} color="#0f172a" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>BERRIES CREATE</Text>
          <Text style={styles.title}>Studio & Stream</Text>
        </View>
        <Pressable
          onPress={() => router.push("/chat/live" as any)}
          style={styles.iconButton}
          accessibilityLabel="Open Berries Live"
        >
          <Radio size={20} color="#0f172a" />
        </Pressable>
      </View>

      <FlatList
        data={projects}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={listHeader}
        renderItem={renderProject}
        ListEmptyComponent={emptyProjects}
      />

      {creating ? (
        <View style={styles.blocker}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.blockerText}>Preparing project…</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    height: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    backgroundColor: "#ffffff",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e2e8f0",
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
  },
  eyebrow: {
    color: "#64748b",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  title: { color: "#0f172a", fontSize: 22, fontWeight: "900" },
  content: { padding: 14, paddingBottom: 42 },
  createBand: {
    borderRadius: 22,
    padding: 16,
    backgroundColor: "#0f172a",
  },
  createBandTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  eyebrowDark: {
    color: "rgba(255,255,255,0.62)",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.3,
  },
  createTitle: { color: "#ffffff", fontSize: 26, fontWeight: "900", marginTop: 3 },
  sparkBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2563eb",
  },
  createText: {
    color: "rgba(255,255,255,0.74)",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
  },
  primaryGrid: { gap: 10, marginTop: 16 },
  primaryTool: {
    minHeight: 74,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  primaryIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2563eb",
  },
  primaryLabel: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
  primaryText: { color: "rgba(255,255,255,0.64)", fontSize: 11, lineHeight: 16, marginTop: 3 },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 12,
  },
  quickTool: {
    width: "48.4%",
    minHeight: 108,
    borderRadius: 18,
    padding: 13,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  quickIcon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e0f2fe",
  },
  quickLabel: { color: "#0f172a", fontWeight: "900", marginTop: 10 },
  quickText: { color: "#64748b", fontSize: 11, lineHeight: 16, marginTop: 3 },
  continueBand: {
    minHeight: 70,
    marginTop: 14,
    borderRadius: 18,
    paddingHorizontal: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#e0f2fe",
    borderWidth: 1,
    borderColor: "#bae6fd",
  },
  continueIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
  },
  continueLabel: { color: "#0369a1", fontSize: 11, fontWeight: "900" },
  continueTitle: { color: "#0f172a", fontSize: 15, fontWeight: "900", marginTop: 2 },
  sectionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 22,
    marginBottom: 8,
  },
  sectionTitle: { color: "#0f172a", fontSize: 18, fontWeight: "900" },
  sectionHint: { color: "#64748b", fontSize: 11, fontWeight: "800" },
  projectCard: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 86,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 9,
    marginBottom: 9,
  },
  projectImage: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: "#e2e8f0",
  },
  projectFallback: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  projectBody: { flex: 1, paddingHorizontal: 11 },
  projectTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  projectTitle: { flex: 1, color: "#0f172a", fontSize: 14, fontWeight: "900" },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "#f1f5f9",
  },
  statusPillPublished: { backgroundColor: "#dcfce7" },
  statusText: { color: "#475569", fontSize: 9, fontWeight: "900" },
  statusTextPublished: { color: "#166534" },
  projectMeta: {
    color: "#334155",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 5,
  },
  projectDateRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 5 },
  projectDate: { color: "#64748b", fontSize: 11, fontWeight: "700" },
  deleteButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingProjects: { paddingVertical: 34, alignItems: "center", gap: 10 },
  loadingProjectsText: { color: "#64748b", fontWeight: "800" },
  emptyProjects: { alignItems: "center", paddingVertical: 34, paddingHorizontal: 28 },
  emptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e0f2fe",
  },
  emptyTitle: { color: "#0f172a", fontSize: 19, fontWeight: "900", marginTop: 13 },
  emptyText: { color: "#64748b", textAlign: "center", marginTop: 5, lineHeight: 19 },
  emptyButton: {
    marginTop: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: "#2563eb",
  },
  emptyButtonText: { color: "#ffffff", fontWeight: "900" },
  blocker: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15,23,42,0.72)",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  blockerText: { color: "#fff", fontWeight: "800" },
});
