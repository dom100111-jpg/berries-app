
import * as ImagePicker from "expo-image-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import { router } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import {
  ArrowLeft,
  ChevronDown,
  Film,
  Image as ImageIcon,
  Play,
  Search,
  Scissors,
  Sparkles,
} from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { createStudioProject } from "./StudioEngine";
import {
  STUDIO_TEMPLATES,
  loadStudioTemplateCatalog,
  type StudioTemplateCategory,
  type StudioTemplateDefinition,
} from "./StudioTemplateCatalog";
import type {
  StudioCreateAsset,
  StudioImageAction,
  StudioProjectType,
} from "./StudioTypes";

const CATEGORIES: Array<"All" | StudioTemplateCategory> = [
  "All",
  "For you",
  "Story",
  "Social",
  "Product",
  "Education",
  "Vlog",
];

const TEMPLATE_USAGE = [
  "1.6M",
  "842K",
  "129.4K",
  "77.2K",
  "48.6K",
  "25.8K",
  "12.1K",
];

function ratioLabel(ratio: number) {
  if (Math.abs(ratio - 1) < 0.001) return "1:1";
  if (ratio < 0.7) return "9:16";
  if (ratio > 1.5) return "16:9";
  return "4:5";
}

function templateUsage(template: StudioTemplateDefinition, index: number) {
  const score = template.id.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return TEMPLATE_USAGE[(score + index) % TEMPLATE_USAGE.length];
}

function templateCreator(template: StudioTemplateDefinition) {
  switch (template.category) {
    case "Education":
      return "Learning Templates";
    case "Product":
      return "Marketing Templates";
    case "Vlog":
      return "Vlog Templates";
    case "Story":
      return "Story Templates";
    case "Social":
      return "Social Templates";
    default:
      return "Berries Templates";
  }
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
    fileName: asset.fileName || `berries-template-${Date.now()}`,
    width: asset.width || null,
    height: asset.height || null,
    durationMs: asset.duration == null ? null : Math.max(0, Math.round(Number(asset.duration))),
    thumbnailUri,
  };
}

function cropActionForRatio(
  width: number | null | undefined,
  height: number | null | undefined,
  ratio: number
): StudioImageAction | null {
  if (!width || !height || width <= 0 || height <= 0) return null;
  let cropWidth = width;
  let cropHeight = Math.round(width / ratio);
  if (cropHeight > height) {
    cropHeight = height;
    cropWidth = Math.round(height * ratio);
  }
  return {
    type: "crop",
    originX: Math.max(0, Math.round((width - cropWidth) / 2)),
    originY: Math.max(0, Math.round((height - cropHeight) / 2)),
    width: Math.max(1, cropWidth),
    height: Math.max(1, cropHeight),
  };
}

export default function StudioTemplatesScreen() {
  const [allTemplates, setAllTemplates] = useState(STUDIO_TEMPLATES);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const [query, setQuery] = useState("");
  const [creatingId, setCreatingId] = useState("");
  const [loadingTemplates, setLoadingTemplates] = useState(false);

  const loadTemplates = async (showLoading = false) => {
    try {
      if (showLoading) setLoadingTemplates(true);
      setAllTemplates(await loadStudioTemplateCatalog());
    } finally {
      if (showLoading) setLoadingTemplates(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    setLoadingTemplates(true);
    void loadStudioTemplateCatalog()
      .then((items) => {
        if (mounted) setAllTemplates(items);
      })
      .finally(() => {
        if (mounted) setLoadingTemplates(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const templates = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return allTemplates.filter((template) => {
      const matchesCategory =
        category === "All" || template.category === category;
      const matchesQuery =
        !normalized ||
        template.title.toLowerCase().includes(normalized) ||
        template.description.toLowerCase().includes(normalized) ||
        template.category.toLowerCase().includes(normalized) ||
        (template.creator_label || "").toLowerCase().includes(normalized) ||
        (template.tags || []).some((tag) => tag.toLowerCase().includes(normalized));
      return matchesCategory && matchesQuery;
    });
  }, [allTemplates, category, query]);

  const useTemplate = async (template: StudioTemplateDefinition) => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Photos permission",
        "Allow Berries to choose media for this template."
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes:
        template.projectType === "video" ? ["videos"] : ["images"],
      allowsMultipleSelection: false,
      quality: 1,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.High,
    });
    if (result.canceled || !result.assets[0]) return;

    try {
      setCreatingId(template.id);
      const asset = await toStudioAsset(result.assets[0]);
      const crop =
        template.projectType === "image"
          ? cropActionForRatio(asset.width, asset.height, template.aspectRatio)
          : null;
      const manifest = {
        ...template.manifest,
        templateId: template.id,
        aspectRatio: template.aspectRatio,
        imageActions: crop ? [crop] : [],
      };
      const project = await createStudioProject(asset, {
        title: template.title,
        templateId: template.id,
        aspectRatio: template.aspectRatio,
        manifest,
      });
      router.push({
        pathname: "/chat/studio/[projectId]" as any,
        params: { projectId: project.id },
      });
    } catch (error: any) {
      Alert.alert(
        "Template",
        error?.message || "Could not create this template project."
      );
    } finally {
      setCreatingId("");
    }
  };

  const featured = useMemo(
    () =>
      allTemplates.find((template) => template.is_featured) ||
      allTemplates.find((template) => template.id === "weekend-vlog") ||
      allTemplates.find((template) => template.projectType === "video") ||
      allTemplates[0],
    [allTemplates]
  );

  const renderTemplate = ({
    item,
    index,
  }: {
    item: StudioTemplateDefinition;
    index: number;
  }) => {
    const previewUri = item.preview_thumbnail_url || item.preview_url || "";
    const usage = item.usage_count
      ? item.usage_count >= 1_000_000
        ? `${(item.usage_count / 1_000_000).toFixed(1)}M`
        : item.usage_count >= 1_000
          ? `${Math.round(item.usage_count / 100) / 10}K`
          : String(item.usage_count)
      : templateUsage(item, index);

    return (
      <Pressable
        disabled={Boolean(creatingId)}
        onPress={() => void useTemplate(item)}
        style={styles.card}
      >
        <View style={[styles.marketPreview, { backgroundColor: item.accent }]}>
          {previewUri ? (
            <>
              <Image
                source={{ uri: previewUri }}
                style={styles.previewImage}
                resizeMode="cover"
              />
              <View style={styles.previewImageShade} />
            </>
          ) : null}
          <View style={styles.standardBadge}>
            <Sparkles size={11} color="#22d3ee" />
            <Text style={styles.standardText}>Standard</Text>
          </View>
          {previewUri ? (
            <Text style={styles.previewHeadlineOnImage} numberOfLines={2}>
              {item.manifest.textOverlay?.text || item.title}
            </Text>
          ) : (
            <View style={styles.previewScene}>
              <View style={styles.previewPanelLarge} />
              <View style={styles.previewPanelSmall} />
              <Text style={styles.previewHeadline} numberOfLines={2}>
                {item.manifest.textOverlay?.text || item.title}
              </Text>
            </View>
          )}
          <View style={styles.previewFooter}>
            {item.projectType === "video" ? (
              <Play size={13} color="#fff" fill="#fff" />
            ) : (
              <ImageIcon size={13} color="#fff" />
            )}
            <Text style={styles.usageText}>{usage}</Text>
            <Text style={styles.previewRatio}>{ratioLabel(item.aspectRatio)}</Text>
          </View>
          {creatingId === item.id ? (
            <View style={styles.creating}>
              <ActivityIndicator size="small" color="#111827" />
            </View>
          ) : null}
        </View>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={styles.creatorRow}>
          <Film size={13} color="#6b7280" />
          <Text style={styles.cardCategory} numberOfLines={1}>
            {item.creator_label || templateCreator(item)}
          </Text>
        </View>
      </Pressable>
    );
  };

  const featuredPreviewUri =
    featured?.preview_thumbnail_url || featured?.preview_url || "";

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable onPress={() => safeChatBack("/chat/create-post")} style={styles.iconButton}>
          <ArrowLeft size={22} color="#111827" />
        </Pressable>
        <Text style={styles.title}>Templates</Text>
      </View>

      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Search size={20} color="#111827" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search Berries"
            placeholderTextColor="#a1a1aa"
            style={styles.searchInput}
          />
        </View>
        <Pressable
          onPress={() => {
            setCategory("Vlog");
            setQuery("recap");
          }}
          style={styles.autoCutButton}
        >
          <Scissors size={18} color="#111827" />
          <Text style={styles.autoCutText}>AutoCut</Text>
        </Pressable>
      </View>

      <FlatList
        horizontal
        data={CATEGORIES}
        keyExtractor={(item) => item}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categories}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => setCategory(item)}
            style={[
              styles.categoryButton,
              category === item && styles.categoryButtonSelected,
            ]}
          >
            <Text
              style={[
                styles.categoryText,
                category === item && styles.categoryTextSelected,
              ]}
            >
              {item}
            </Text>
          </Pressable>
        )}
      />

      <FlatList
        data={templates}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.column}
        contentContainerStyle={styles.grid}
        refreshControl={
          <RefreshControl
            refreshing={loadingTemplates}
            onRefresh={() => void loadTemplates(true)}
            tintColor="#111827"
          />
        }
        renderItem={renderTemplate}
        ListHeaderComponent={
          <View style={styles.feedHeader}>
            <Pressable
              onPress={() => featured && void useTemplate(featured)}
              disabled={!featured || Boolean(creatingId)}
              style={styles.heroCard}
            >
              {featuredPreviewUri ? (
                <>
                  <Image
                    source={{ uri: featuredPreviewUri }}
                    style={styles.heroImage}
                    resizeMode="cover"
                  />
                  <View style={styles.heroImageShade} />
                </>
              ) : null}
              <View style={styles.heroCopy}>
                <Text style={styles.heroEyebrow}>Trending template</Text>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {featured?.title || "Create with Berries"}
                </Text>
                <Text style={styles.heroSubtitle} numberOfLines={2}>
                  Pick a clip, open the Studio room, add audio, captions and effects.
                </Text>
              </View>
              <View style={styles.heroPreview}>
                <View style={styles.heroPreviewCard} />
                <View style={styles.heroPreviewCardSmall} />
                <View style={styles.heroPlay}>
                  <Play size={18} color="#111827" fill="#111827" />
                </View>
              </View>
            </Pressable>

            <View style={styles.feedTitleRow}>
              <View>
                <Text style={styles.feedTitle}>For you</Text>
                <Text style={styles.feedSubtitle}>Ready styles for Stream posts</Text>
              </View>
              <Pressable style={styles.filterButton}>
                <Text style={styles.filterText}>
                  {category === "All" ? "All" : category}
                </Text>
                <ChevronDown size={16} color="#111827" />
              </Pressable>
            </View>
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>No matching templates.</Text>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#fff" },
  header: {
    height: 54,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    gap: 8,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: "#111827", fontSize: 24, fontWeight: "900" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
  },
  searchBox: {
    flex: 1,
    height: 52,
    backgroundColor: "#f1f5f9",
    borderRadius: 16,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  searchInput: { flex: 1, color: "#111827", fontWeight: "800", fontSize: 16 },
  autoCutButton: {
    width: 86,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  autoCutText: { color: "#111827", fontSize: 12, fontWeight: "900" },
  categories: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 10, gap: 8 },
  categoryButton: {
    height: 39,
    borderWidth: 1,
    borderColor: "#d4d7dd",
    borderRadius: 13,
    justifyContent: "center",
    paddingHorizontal: 17,
    backgroundColor: "#fff",
  },
  categoryButtonSelected: { backgroundColor: "#111827", borderColor: "#111827" },
  categoryText: { color: "#5b6371", fontSize: 14, fontWeight: "900" },
  categoryTextSelected: { color: "#fff" },
  grid: { paddingHorizontal: 14, paddingBottom: 34 },
  feedHeader: { marginBottom: 10 },
  heroCard: {
    minHeight: 178,
    borderRadius: 22,
    backgroundColor: "#d9f7ff",
    overflow: "hidden",
    flexDirection: "row",
    padding: 18,
    marginBottom: 18,
  },
  heroImage: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  heroImageShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(217,247,255,0.72)",
  },
  heroCopy: { flex: 1.08, justifyContent: "center", gap: 6 },
  heroEyebrow: { color: "#0891b2", fontSize: 12, fontWeight: "900" },
  heroTitle: { color: "#07111f", fontSize: 28, fontWeight: "900" },
  heroSubtitle: { color: "#475569", fontSize: 13, lineHeight: 18, fontWeight: "800" },
  heroPreview: { flex: 0.92, justifyContent: "center", alignItems: "center" },
  heroPreviewCard: {
    width: 108,
    height: 136,
    borderRadius: 18,
    backgroundColor: "#111827",
    transform: [{ rotate: "-5deg" }],
  },
  heroPreviewCardSmall: {
    position: "absolute",
    width: 82,
    height: 108,
    borderRadius: 16,
    backgroundColor: "#67e8f9",
    right: 6,
    bottom: 12,
    transform: [{ rotate: "7deg" }],
  },
  heroPlay: {
    position: "absolute",
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  feedTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  feedTitle: { color: "#111827", fontSize: 24, fontWeight: "900" },
  feedSubtitle: { color: "#6b7280", fontSize: 12, fontWeight: "800", marginTop: 2 },
  filterButton: {
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#d4d7dd",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  filterText: { color: "#111827", fontSize: 12, fontWeight: "900" },
  column: { gap: 14 },
  card: { flex: 1, marginBottom: 18, position: "relative" },
  marketPreview: {
    aspectRatio: 0.72,
    borderRadius: 13,
    overflow: "hidden",
    padding: 10,
    justifyContent: "space-between",
  },
  previewImage: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  previewImageShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.22)",
  },
  standardBadge: {
    alignSelf: "flex-start",
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 7,
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  standardText: { color: "#0f172a", fontSize: 9, fontWeight: "900" },
  previewScene: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 4,
  },
  previewPanelLarge: {
    width: "82%",
    height: "62%",
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.2)",
    transform: [{ rotate: "-4deg" }],
  },
  previewPanelSmall: {
    position: "absolute",
    width: "56%",
    height: "42%",
    borderRadius: 15,
    backgroundColor: "rgba(255,255,255,0.16)",
    right: 8,
    bottom: "16%",
    transform: [{ rotate: "6deg" }],
  },
  previewHeadline: {
    position: "absolute",
    left: 12,
    right: 12,
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 18,
    textAlign: "center",
  },
  previewHeadlineOnImage: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 18,
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.65)",
    textShadowRadius: 6,
    paddingHorizontal: 4,
  },
  previewFooter: {
    minHeight: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  usageText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  previewRatio: {
    marginLeft: "auto",
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
  },
  preview: {
    aspectRatio: 0.8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d1d5db",
    padding: 14,
    justifyContent: "space-between",
  },
  previewText: { color: "#fff", fontWeight: "900", fontSize: 20, textAlign: "center" },
  ratioText: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  cardTitle: { color: "#111827", fontSize: 17, fontWeight: "900", marginTop: 9, lineHeight: 21 },
  creatorRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  cardCategory: { flex: 1, color: "#6b7280", fontSize: 12, fontWeight: "800" },
  creating: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { color: "#6b7280", textAlign: "center", paddingVertical: 40 },
});
