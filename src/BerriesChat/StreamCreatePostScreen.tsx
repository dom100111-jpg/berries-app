import { decode } from "base64-arraybuffer";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import { router } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Film,
  ImagePlus,
  LayoutTemplate,
  LockKeyhole,
  Play,
  Scissors,
  Send,
  Sparkles,
  Trash2,
  Users,
  WandSparkles,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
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
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from "../lib/supabase";
import {
  createStudioProject,
  saveStudioProject,
  uploadStudioVideoClip,
} from "./StudioEngine";
import type { StudioCreateAsset, StudioProjectSeed } from "./StudioTypes";
import { normalizeVideoTimeline } from "./StudioVideoTimeline";
import type { StreamPickedMedia, StreamProfile } from "./StreamTypes";

const BUCKET = "berries-stream-media";
const MAX_MEDIA = 10;
const DIRECT_UPLOAD_THRESHOLD = 8 * 1024 * 1024;
type StreamEditMode = "autocut" | "design" | "tiktok" | "ai";

function extensionFromMime(mime: string) {
  const normalized = mime.toLowerCase();
  if (normalized === "image/png") return "png";
  if (normalized === "image/webp") return "webp";
  if (normalized === "image/heic") return "heic";
  if (normalized === "image/heif") return "heif";
  if (normalized === "video/quicktime") return "mov";
  if (normalized.startsWith("video/")) return normalized.split("/")[1] || "mp4";
  return normalized.split("/")[1] || "jpg";
}

function inferMime(asset: ImagePicker.ImagePickerAsset) {
  if (asset.mimeType) return asset.mimeType;
  if (asset.type === "video") return "video/mp4";
  const uri = asset.uri.toLowerCase();
  if (uri.endsWith(".png")) return "image/png";
  if (uri.endsWith(".heic")) return "image/heic";
  if (uri.endsWith(".webp")) return "image/webp";
  if (uri.endsWith(".mov")) return "video/quicktime";
  return "image/jpeg";
}

async function makePickedMedia(
  asset: ImagePicker.ImagePickerAsset,
  index: number
): Promise<StreamPickedMedia> {
  const mediaType: "image" | "video" = asset.type === "video" ? "video" : "image";
  const mimeType = inferMime(asset);
  let previewUri: string | null = mediaType === "image" ? asset.uri : null;

  if (mediaType === "video") {
    try {
      const thumbnail = await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 500 });
      previewUri = thumbnail.uri;
    } catch {
      previewUri = null;
    }
  }

  return {
    uri: asset.uri,
    media_type: mediaType,
    mime_type: mimeType,
    file_name:
      asset.fileName ||
      `berries-stream-${Date.now()}-${index}.${extensionFromMime(mimeType)}`,
    width: asset.width || null,
    height: asset.height || null,
    duration_ms: asset.duration == null ? null : Math.max(0, Math.round(Number(asset.duration))),
    preview_uri: previewUri,
  };
}

async function uploadLocalFile(
  uri: string,
  userId: string,
  mimeType: string,
  folder: string
) {
  const extension = extensionFromMime(mimeType);
  const path = `${userId}/${folder}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}.${extension}`;

  const info = await FileSystem.getInfoAsync(uri);
  const size = info.exists && "size" in info ? Number(info.size || 0) : 0;
  const useDirectBinary = mimeType.startsWith("video/") || size >= DIRECT_UPLOAD_THRESHOLD;

  if (useDirectBinary) {
    await uploadBinaryFile(uri, path, mimeType);
  } else {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const arrayBuffer = decode(base64);

    const upload = await supabase.storage.from(BUCKET).upload(path, arrayBuffer, {
      contentType: mimeType,
      upsert: false,
    });
    if (upload.error) throw upload.error;
  }

  const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  return { path, publicUrl };
}

async function uploadBinaryFile(
  uri: string,
  path: string,
  mimeType: string
): Promise<void> {
  const session = await supabase.auth.getSession();
  const accessToken = session.data.session?.access_token;
  if (!accessToken) throw new Error("Your session expired. Sign in again.");

  const encodedPath = path
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const endpoint = `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encodedPath}`;

  const response = await FileSystem.uploadAsync(endpoint, uri, {
    httpMethod: "POST",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": mimeType,
      "x-upsert": "false",
    },
  });

  if (response.status < 200 || response.status >= 300) {
    let message = `Upload failed (${response.status}).`;
    try {
      const parsed = JSON.parse(response.body || "{}");
      message = parsed.message || parsed.error || message;
    } catch {
      if (response.body) message = response.body;
    }
    throw new Error(message);
  }
}

function toStudioAssetFromPicked(item: StreamPickedMedia): StudioCreateAsset {
  return {
    uri: item.uri,
    type: item.media_type === "video" ? "video" : "image",
    mimeType: item.mime_type,
    fileName: item.file_name,
    width: item.width || null,
    height: item.height || null,
    durationMs: item.duration_ms || null,
    thumbnailUri: item.preview_uri || null,
  };
}

function selectStudioMedia(mode: StreamEditMode, items: StreamPickedMedia[]) {
  if (!items.length) return [];
  const preferred =
    mode === "design"
      ? items.find((item) => item.media_type === "image")
      : mode === "autocut" || mode === "tiktok"
        ? items.find((item) => item.media_type === "video")
        : null;
  const primary = preferred || items[0];
  return [primary, ...items.filter((item) => item !== primary)];
}

function studioSeedForMode(
  mode: StreamEditMode,
  item: StreamPickedMedia,
  caption: string
): StudioProjectSeed {
  const naturalAspect =
    item.width && item.height ? Number(item.width) / Number(item.height) : null;
  const titlePrefix =
    mode === "autocut"
      ? "AutoCut"
      : mode === "design"
        ? "Design"
        : mode === "tiktok"
          ? "Short video"
          : "AI edit";
  const title = caption.trim() || `${titlePrefix} Stream draft`;
  const verticalAspect = 9 / 16;
  const aspectRatio = mode === "tiktok" ? verticalAspect : naturalAspect;
  const isVideoRoom = item.media_type === "video";

  return {
    title,
    templateId: `stream-${mode}`,
    aspectRatio,
    manifest: {
      version: 4,
      templateId: `stream-${mode}`,
      aspectRatio,
      canvas: {
        aspectRatio,
        fit: mode === "tiktok" || mode === "autocut" ? "cover" : "contain",
        background: mode === "design" ? "#ffffff" : "#000000",
      },
      export: isVideoRoom
        ? {
            settings: {
              resolution: "1080p",
              frameRate: 30,
              bitrateMbps: mode === "tiktok" ? 12 : 10,
              includeCaptions: true,
              normalizeAudio: true,
              format: "mp4",
            },
          }
        : undefined,
    },
  };
}

export default function StreamCreatePostScreen() {
  const [userId, setUserId] = useState("");
  const [profile, setProfile] = useState<StreamProfile | null>(null);
  const [caption, setCaption] = useState("");
  const [visibility, setVisibility] = useState<"public" | "followers">("public");
  const [allowComments, setAllowComments] = useState(true);
  const [media, setMedia] = useState<StreamPickedMedia[]>([]);
  const [posting, setPosting] = useState(false);
  const [openingStudioMode, setOpeningStudioMode] = useState<StreamEditMode | null>(null);
  const [progress, setProgress] = useState("");
  const openingStudio = openingStudioMode !== null;

  useEffect(() => {
    void (async () => {
      const auth = await supabase.auth.getUser();
      const currentUser = auth.data.user;
      if (!currentUser) {
        router.replace("/auth/login" as any);
        return;
      }
      setUserId(currentUser.id);
      const result = await supabase
        .from("profiles")
        .select("id, full_name, username, avatar_url, bio")
        .eq("id", currentUser.id)
        .maybeSingle();
      if (!result.error) setProfile((result.data as StreamProfile | null) || null);
    })();
  }, []);

  const addAssets = useCallback(async (assets: ImagePicker.ImagePickerAsset[]) => {
    const room = Math.max(0, MAX_MEDIA - media.length);
    if (!room) {
      Alert.alert("Media limit", `A Stream post can contain up to ${MAX_MEDIA} items.`);
      return;
    }
    const picked = await Promise.all(assets.slice(0, room).map(makePickedMedia));
    setMedia((current) => [...current, ...picked].slice(0, MAX_MEDIA));
  }, [media.length]);

  const openLibrary = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Photos permission", "Allow Berries to select photos and videos for Stream.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"],
        allowsMultipleSelection: true,
        selectionLimit: Math.max(1, MAX_MEDIA - media.length),
        quality: 0.9,
      });
      if (!result.canceled) await addAssets(result.assets);
    } catch (error: any) {
      Alert.alert("Open media", error?.message || "The media picker could not be opened.");
    }
  };

  const openCamera = () => {
    Alert.alert("Create with camera", "Choose what you want to record.", [
      { text: "Cancel", style: "cancel" },
      { text: "Photo", onPress: () => void capture("photo") },
      { text: "Video", onPress: () => void capture("video") },
    ]);
  };

  const capture = async (kind: "photo" | "video") => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Camera permission", "Allow Berries to use the camera for Stream posts.");
        return;
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: kind === "video" ? ["videos"] : ["images"],
        quality: 0.9,
      };
      if (kind === "video") {
        options.videoMaxDuration = 180;
        options.videoQuality = ImagePicker.UIImagePickerControllerQualityType.High;
      }
      const result = await ImagePicker.launchCameraAsync(options);
      if (!result.canceled) await addAssets(result.assets);
    } catch (error: any) {
      Alert.alert("Camera", error?.message || "The camera could not be opened.");
    }
  };

  const removeMedia = (index: number) => {
    setMedia((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const moveMedia = (index: number, direction: -1 | 1) => {
    setMedia((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.length) return current;
      const next = current.slice();
      const [item] = next.splice(index, 1);
      next.splice(nextIndex, 0, item);
      return next;
    });
  };

  const openMediaInStudio = async (mode: StreamEditMode) => {
    if (!media.length) {
      Alert.alert(
        "Add media first",
        "Choose from Gallery or Camera, then open AutoCut, Design, Short, or AI Lab."
      );
      return;
    }
    if (
      (mode === "autocut" || mode === "tiktok") &&
      !media.some((item) => item.media_type === "video")
    ) {
      Alert.alert(
        "Video needed",
        "AutoCut and Short open the video timeline. Choose a video first, or use Design or AI Lab for photos."
      );
      return;
    }
    try {
      setOpeningStudioMode(mode);
      const orderedMedia = selectStudioMedia(mode, media);
      const primary = orderedMedia[0];
      setProgress(
        mode === "autocut"
          ? "Building AutoCut timeline…"
          : mode === "design"
            ? "Opening Design editor…"
            : mode === "tiktok"
              ? "Preparing short-form editor…"
              : "Opening AI edit room…"
      );
      const project = await createStudioProject(
        toStudioAssetFromPicked(primary),
        studioSeedForMode(mode, primary, caption)
      );

      if (primary.media_type === "video") {
        const extraVideos = orderedMedia
          .slice(1)
          .filter((item) => item.media_type === "video");
        if (extraVideos.length) {
          let timeline = normalizeVideoTimeline(project);
          for (let index = 0; index < extraVideos.length; index += 1) {
            setProgress(`Adding clip ${index + 2} of ${extraVideos.length + 1}…`);
            const clip = await uploadStudioVideoClip(
              project.id,
              toStudioAssetFromPicked(extraVideos[index])
            );
            timeline = {
              ...timeline,
              clips: [...timeline.clips, clip],
              selectedClipId: timeline.selectedClipId || timeline.clips[0]?.id || clip.id,
            };
          }
          await saveStudioProject(project.id, {
            edit_manifest: {
              ...project.edit_manifest,
              version: 4,
              videoTimeline: timeline,
            },
            thumbnail_url: timeline.clips[0]?.thumbnailUrl || project.thumbnail_url,
          });
        }
      }

      router.push({
        pathname: "/chat/studio/[projectId]" as any,
        params: { projectId: project.id },
      });
    } catch (error: any) {
      Alert.alert("Open Studio", error?.message || "Could not open this media in Studio.");
    } finally {
      setOpeningStudioMode(null);
      setProgress("");
    }
  };

  const publish = async () => {
    if (posting || openingStudio) return;
    if (!userId) return;
    if (!media.length) {
      Alert.alert("Add media", "Choose at least one photo or video for this Stream post.");
      return;
    }

    let createdPostId = "";
    try {
      setPosting(true);
      setProgress("Preparing post…");

      const postResult = await supabase
        .from("berries_stream_posts")
        .insert({
          user_id: userId,
          caption: caption.trim() || null,
          visibility,
          allow_comments: allowComments,
          status: "draft",
        })
        .select("id")
        .single();
      if (postResult.error) throw postResult.error;
      createdPostId = String(postResult.data.id);

      const rows: Array<Record<string, unknown>> = [];
      for (let index = 0; index < media.length; index += 1) {
        const item = media[index];
        setProgress(`Uploading ${index + 1} of ${media.length}…`);
        const uploaded = await uploadLocalFile(
          item.uri,
          userId,
          item.mime_type,
          createdPostId
        );

        let thumbnailUrl: string | null =
          item.media_type === "image" ? uploaded.publicUrl : null;
        if (item.media_type === "video" && item.preview_uri) {
          const thumbnail = await uploadLocalFile(
            item.preview_uri,
            userId,
            "image/jpeg",
            `${createdPostId}/thumbnails`
          );
          thumbnailUrl = thumbnail.publicUrl;
        }

        rows.push({
          post_id: createdPostId,
          media_type: item.media_type,
          media_url: uploaded.publicUrl,
          storage_path: uploaded.path,
          thumbnail_url: thumbnailUrl,
          mime_type: item.mime_type,
          width: item.width || null,
          height: item.height || null,
          duration_ms: item.duration_ms == null ? null : Math.max(0, Math.round(Number(item.duration_ms))),
          sort_order: index,
        });
      }

      const mediaResult = await supabase.from("berries_stream_media").insert(rows);
      if (mediaResult.error) throw mediaResult.error;

      setProgress("Publishing…");
      const publishResult = await supabase
        .from("berries_stream_posts")
        .update({ status: "published", updated_at: new Date().toISOString() })
        .eq("id", createdPostId)
        .eq("user_id", userId);
      if (publishResult.error) throw publishResult.error;

      Alert.alert("Posted", "Your photo or video is now live on Berries Stream.", [
        { text: "Stay", style: "cancel" },
        {
          text: "View post",
          onPress: () =>
            router.replace({
              pathname: "/chat/stream" as any,
              params: { postId: String(createdPostId) },
            }),
        },
      ]);
    } catch (error: any) {
      if (createdPostId) {
        await supabase
          .from("berries_stream_posts")
          .update({ status: "deleted" })
          .eq("id", createdPostId)
          .eq("user_id", userId);
      }
      Alert.alert("Post failed", error?.message || "Could not publish this Stream post.");
    } finally {
      setPosting(false);
      setProgress("");
    }
  };

  const characterCount = useMemo(() => `${caption.length}/2200`, [caption.length]);
  const canPublish = Boolean(userId && media.length && !posting && !openingStudio);
  const readiness = useMemo(
    () => [
      {
        key: "media",
        done: media.length > 0,
        label: media.length ? `${media.length} media item${media.length === 1 ? "" : "s"}` : "Add media",
      },
      {
        key: "caption",
        done: caption.trim().length > 0,
        label: caption.trim() ? "Caption ready" : "Caption optional",
      },
      {
        key: "audience",
        done: true,
        label: visibility === "public" ? "Everyone can view" : "Followers only",
      },
      {
        key: "comments",
        done: true,
        label: allowComments ? "Comments on" : "Comments off",
      },
    ],
    [allowComments, caption, media.length, visibility]
  );
  const primaryMedia = media[0] || null;
  const displayName = profile?.full_name || profile?.username || "Your Berries profile";

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <Pressable onPress={() => safeChatBack("/chat/create-post")} style={styles.iconButton}>
            <ArrowLeft size={23} color="#0f172a" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>BERRIES STREAM</Text>
            <Text style={styles.headerTitle}>Create post</Text>
          </View>
          <Pressable disabled={!canPublish} onPress={() => void publish()} style={[styles.postButton, !canPublish && { opacity: 0.55 }]}>
            {posting ? <ActivityIndicator size="small" color="#fff" /> : <Send size={17} color="#fff" />}
            <Text style={styles.postButtonText}>Post</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.profileRow}>
            {profile?.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.profileAvatar} />
            ) : (
              <View style={styles.profileAvatarFallback}>
                <Text style={styles.profileInitial}>{displayName[0]?.toUpperCase() || "B"}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.profileName}>{displayName}</Text>
              <Text style={styles.profileHint}>Share something with the Berries community</Text>
            </View>
          </View>

          <TextInput
            value={caption}
            onChangeText={(value) => setCaption(value.slice(0, 2200))}
            multiline
            placeholder="Write a caption…"
            placeholderTextColor="#94a3b8"
            style={styles.captionInput}
          />
          <Text style={styles.characterCount}>{characterCount}</Text>

          {primaryMedia ? (
            <View style={styles.primaryPreview}>
              {primaryMedia.preview_uri ? (
                <Image source={{ uri: primaryMedia.preview_uri }} style={styles.primaryPreviewImage} />
              ) : (
                <View style={styles.primaryVideoFallback}>
                  <Play size={42} color="#ffffff" fill="#ffffff" />
                </View>
              )}
              <View style={styles.primaryPreviewShade} />
              <View style={styles.primaryPreviewLabel}>
                <Clapperboard size={16} color="#ffffff" />
                <Text style={styles.primaryPreviewText}>Opening frame</Text>
              </View>
              <View style={styles.primaryPreviewMeta}>
                <Text style={styles.primaryPreviewTitle}>
                  {primaryMedia.media_type === "video" ? "Video" : "Photo"}
                </Text>
                <Text style={styles.primaryPreviewSub}>
                  {media.length === 1 ? "1 item selected" : `${media.length} items selected`}
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.emptyMedia}>
              <ImagePlus size={36} color="#1d4ed8" />
              <Text style={styles.emptyMediaTitle}>Add photos or videos</Text>
              <Text style={styles.emptyMediaText}>The first item becomes the opening frame of your post.</Text>
            </View>
          )}

          {media.length ? (
            <FlatList
              data={media}
              horizontal
              keyExtractor={(item, index) => `${item.uri}-${index}`}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.mediaList}
              renderItem={({ item, index }) => (
                <View style={styles.mediaCard}>
                  {item.preview_uri ? (
                    <Image source={{ uri: item.preview_uri }} style={styles.mediaPreview} />
                  ) : (
                    <View style={styles.videoFallback}>
                      <Play size={30} color="#fff" fill="#fff" />
                    </View>
                  )}
                  <View style={styles.mediaShade} />
                  <View style={styles.videoBadge}>
                    {item.media_type === "video" ? <Play size={12} color="#fff" fill="#fff" /> : <ImagePlus size={12} color="#fff" />}
                    <Text style={styles.videoBadgeText}>{item.media_type === "video" ? "VIDEO" : "PHOTO"}</Text>
                  </View>
                  <Pressable onPress={() => removeMedia(index)} style={styles.removeButton}>
                    <Trash2 size={16} color="#fff" />
                  </Pressable>
                  <View style={styles.orderBadge}>
                    <Text style={styles.orderText}>{index + 1}</Text>
                  </View>
                  <View style={styles.reorderRow}>
                    <Pressable
                      disabled={index === 0}
                      onPress={() => moveMedia(index, -1)}
                      style={[styles.reorderButton, index === 0 && styles.reorderButtonDisabled]}
                    >
                      <ChevronLeft size={16} color="#ffffff" />
                    </Pressable>
                    <Pressable
                      disabled={index === media.length - 1}
                      onPress={() => moveMedia(index, 1)}
                      style={[styles.reorderButton, index === media.length - 1 && styles.reorderButtonDisabled]}
                    >
                      <ChevronRight size={16} color="#ffffff" />
                    </Pressable>
                  </View>
                </View>
              )}
            />
          ) : null}

          <View style={styles.sourceRow}>
            <Pressable onPress={() => void openLibrary()} style={styles.sourceButton}>
              <ImagePlus size={21} color="#1d4ed8" />
              <Text style={styles.sourceButtonText}>Gallery</Text>
            </Pressable>
            <Pressable onPress={openCamera} style={styles.sourceButton}>
              <Camera size={21} color="#1d4ed8" />
              <Text style={styles.sourceButtonText}>Camera</Text>
            </Pressable>
          </View>

          <View style={styles.editChoicePanel}>
            <View style={styles.editChoiceHeader}>
              <View style={styles.editChoiceIcon}>
                <Sparkles size={18} color="#0f172a" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.editChoiceTitle}>Edit before posting</Text>
                <Text style={styles.editChoiceHint}>
                  Choose the room that fits this post, then post, share, or save from Studio.
                </Text>
              </View>
            </View>
            <View style={styles.editChoiceGrid}>
              <EditModeButton
                title="AutoCut"
                text="Clips, music, captions"
                active={openingStudioMode === "autocut"}
                disabled={openingStudio || posting}
                icon={(color) => <Scissors size={21} color={color} />}
                onPress={() => void openMediaInStudio("autocut")}
              />
              <EditModeButton
                title="Design"
                text="Canvas-style photo post"
                active={openingStudioMode === "design"}
                disabled={openingStudio || posting}
                icon={(color) => <LayoutTemplate size={21} color={color} />}
                onPress={() => void openMediaInStudio("design")}
              />
              <EditModeButton
                title="Short"
                text="9:16 effects room"
                active={openingStudioMode === "tiktok"}
                disabled={openingStudio || posting}
                icon={(color) => <Film size={21} color={color} />}
                onPress={() => void openMediaInStudio("tiktok")}
              />
              <EditModeButton
                title="AI Lab"
                text="Retouch and remove BG"
                active={openingStudioMode === "ai"}
                disabled={openingStudio || posting}
                icon={(color) => <WandSparkles size={21} color={color} />}
                onPress={() => void openMediaInStudio("ai")}
              />
            </View>
          </View>

          <View style={styles.readinessBox}>
            <Text style={styles.readinessTitle}>Post setup</Text>
            <View style={styles.readinessGrid}>
              {readiness.map((item) => (
                <View key={item.key} style={styles.readinessItem}>
                  <CheckCircle2 size={16} color={item.done ? "#16a34a" : "#94a3b8"} />
                  <Text style={[styles.readinessText, !item.done && styles.readinessTextPending]}>
                    {item.label}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <Text style={styles.sectionLabel}>Who can see this post?</Text>
          <View style={styles.visibilityRow}>
            <VisibilityCard
              selected={visibility === "public"}
              icon={<Users size={21} color={visibility === "public" ? "#fff" : "#1d4ed8"} />}
              title="Everyone"
              text="Appears in For You"
              onPress={() => setVisibility("public")}
            />
            <VisibilityCard
              selected={visibility === "followers"}
              icon={<LockKeyhole size={21} color={visibility === "followers" ? "#fff" : "#1d4ed8"} />}
              title="Followers"
              text="Only your followers"
              onPress={() => setVisibility("followers")}
            />
          </View>

          <View style={styles.settingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingTitle}>Allow comments</Text>
              <Text style={styles.settingText}>People can respond below this post.</Text>
            </View>
            <Switch value={allowComments} onValueChange={setAllowComments} trackColor={{ true: "#1d4ed8" }} />
          </View>

          {posting || openingStudio ? (
            <View style={styles.progressBox}>
              <ActivityIndicator color="#1d4ed8" />
              <Text style={styles.progressText}>{progress || (openingStudio ? "Opening Studio…" : "Publishing…")}</Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function EditModeButton({
  title,
  text,
  icon,
  active,
  disabled,
  onPress,
}: {
  title: string;
  text: string;
  icon: (color: string) => React.ReactNode;
  active: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const color = active ? "#ffffff" : "#0f172a";
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.editModeCard,
        active && styles.editModeCardActive,
        disabled && !active && styles.editModeCardDisabled,
      ]}
    >
      <View style={[styles.editModeIcon, active && styles.editModeIconActive]}>
        {active ? <ActivityIndicator size="small" color="#ffffff" /> : icon(color)}
      </View>
      <Text style={[styles.editModeTitle, active && styles.editModeTitleActive]}>
        {title}
      </Text>
      <Text style={[styles.editModeText, active && styles.editModeTextActive]} numberOfLines={2}>
        {text}
      </Text>
    </Pressable>
  );
}

function VisibilityCard({
  selected,
  icon,
  title,
  text,
  onPress,
}: {
  selected: boolean;
  icon: React.ReactNode;
  title: string;
  text: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.visibilityCard, selected && styles.visibilityCardSelected]}>
      <View style={[styles.visibilityIcon, selected && styles.visibilityIconSelected]}>{icon}</View>
      <Text style={[styles.visibilityTitle, selected && styles.visibilityTitleSelected]}>{title}</Text>
      <Text style={[styles.visibilityText, selected && styles.visibilityTextSelected]}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#fff" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#e2e8f0" },
  iconButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#f1f5f9", alignItems: "center", justifyContent: "center" },
  eyebrow: { color: "#1d4ed8", fontSize: 9, letterSpacing: 1.5, fontWeight: "900" },
  headerTitle: { color: "#0f172a", fontSize: 21, fontWeight: "900" },
  postButton: { height: 42, paddingHorizontal: 15, borderRadius: 21, backgroundColor: "#1d4ed8", flexDirection: "row", alignItems: "center", gap: 7 },
  postButtonText: { color: "#fff", fontWeight: "900" },
  content: { padding: 18, paddingBottom: 50 },
  profileRow: { flexDirection: "row", alignItems: "center", gap: 11 },
  profileAvatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: "#e2e8f0" },
  profileAvatarFallback: { width: 46, height: 46, borderRadius: 23, backgroundColor: "#dbeafe", alignItems: "center", justifyContent: "center" },
  profileInitial: { color: "#1d4ed8", fontSize: 18, fontWeight: "900" },
  profileName: { color: "#0f172a", fontSize: 15, fontWeight: "900" },
  profileHint: { color: "#64748b", fontSize: 12, marginTop: 2 },
  captionInput: { minHeight: 110, marginTop: 18, borderRadius: 18, backgroundColor: "#f8fafc", color: "#0f172a", fontSize: 16, lineHeight: 23, padding: 15, textAlignVertical: "top" },
  characterCount: { alignSelf: "flex-end", color: "#94a3b8", fontSize: 11, fontWeight: "700", marginTop: 5 },
  primaryPreview: { height: 330, marginTop: 16, borderRadius: 20, overflow: "hidden", backgroundColor: "#0f172a" },
  primaryPreviewImage: { width: "100%", height: "100%", resizeMode: "cover" },
  primaryVideoFallback: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#111827" },
  primaryPreviewShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.18)", borderBottomWidth: 110, borderBottomColor: "rgba(0,0,0,0.34)" },
  primaryPreviewLabel: { position: "absolute", left: 12, top: 12, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: "rgba(0,0,0,0.52)" },
  primaryPreviewText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  primaryPreviewMeta: { position: "absolute", left: 14, right: 14, bottom: 14 },
  primaryPreviewTitle: { color: "#fff", fontSize: 20, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 5 },
  primaryPreviewSub: { color: "rgba(255,255,255,0.78)", fontSize: 12, fontWeight: "800", marginTop: 3 },
  mediaList: { gap: 10, paddingVertical: 16 },
  mediaCard: { width: 150, height: 206, borderRadius: 18, overflow: "hidden", backgroundColor: "#0f172a" },
  mediaPreview: { width: "100%", height: "100%", resizeMode: "cover" },
  videoFallback: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#111827" },
  mediaShade: { ...StyleSheet.absoluteFillObject, borderBottomWidth: 58, borderBottomColor: "rgba(0,0,0,0.48)" },
  videoBadge: { position: "absolute", left: 8, bottom: 8, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(0,0,0,0.66)", paddingHorizontal: 7, paddingVertical: 4, borderRadius: 999 },
  videoBadgeText: { color: "#fff", fontSize: 9, fontWeight: "900" },
  removeButton: { position: "absolute", right: 8, top: 8, width: 31, height: 31, borderRadius: 16, backgroundColor: "rgba(0,0,0,0.62)", alignItems: "center", justifyContent: "center" },
  orderBadge: { position: "absolute", left: 8, top: 8, minWidth: 27, height: 27, paddingHorizontal: 7, borderRadius: 14, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  orderText: { color: "#0f172a", fontSize: 11, fontWeight: "900" },
  reorderRow: { position: "absolute", right: 8, bottom: 8, flexDirection: "row", gap: 5 },
  reorderButton: { width: 29, height: 29, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.58)" },
  reorderButtonDisabled: { opacity: 0.32 },
  emptyMedia: { marginTop: 16, minHeight: 180, borderRadius: 20, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#bfdbfe", backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center", padding: 24 },
  emptyMediaTitle: { color: "#0f172a", fontSize: 16, fontWeight: "900", marginTop: 10 },
  emptyMediaText: { color: "#64748b", fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 4 },
  sourceRow: { flexDirection: "row", gap: 10, marginTop: 12 },
  sourceButton: { flex: 1, height: 48, borderRadius: 15, backgroundColor: "#eff6ff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  sourceButtonText: { color: "#1d4ed8", fontWeight: "900" },
  editChoicePanel: { marginTop: 14, borderRadius: 18, backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#dbeafe", padding: 14 },
  editChoiceHeader: { flexDirection: "row", alignItems: "center", gap: 11 },
  editChoiceIcon: { width: 39, height: 39, borderRadius: 13, backgroundColor: "#dbeafe", alignItems: "center", justifyContent: "center" },
  editChoiceTitle: { color: "#0f172a", fontSize: 15, fontWeight: "900" },
  editChoiceHint: { color: "#64748b", fontSize: 12, lineHeight: 17, marginTop: 2 },
  editChoiceGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 13 },
  editModeCard: { flexBasis: "47.5%", flexGrow: 1, minHeight: 118, borderRadius: 16, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e2e8f0", padding: 12 },
  editModeCardActive: { backgroundColor: "#0f172a", borderColor: "#0f172a" },
  editModeCardDisabled: { opacity: 0.58 },
  editModeIcon: { width: 39, height: 39, borderRadius: 13, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center", marginBottom: 10 },
  editModeIconActive: { backgroundColor: "rgba(255,255,255,0.16)" },
  editModeTitle: { color: "#0f172a", fontSize: 14, fontWeight: "900" },
  editModeTitleActive: { color: "#ffffff" },
  editModeText: { color: "#64748b", fontSize: 11, lineHeight: 15, fontWeight: "700", marginTop: 4 },
  editModeTextActive: { color: "rgba(255,255,255,0.72)" },
  readinessBox: { marginTop: 18, borderRadius: 17, backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#e2e8f0", padding: 14 },
  readinessTitle: { color: "#0f172a", fontWeight: "900", marginBottom: 10 },
  readinessGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  readinessItem: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, paddingHorizontal: 10, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e2e8f0" },
  readinessText: { color: "#0f172a", fontSize: 11, fontWeight: "900" },
  readinessTextPending: { color: "#64748b" },
  sectionLabel: { color: "#0f172a", fontSize: 13, fontWeight: "900", marginTop: 25, marginBottom: 10 },
  visibilityRow: { flexDirection: "row", gap: 10 },
  visibilityCard: { flex: 1, borderWidth: 1, borderColor: "#dbeafe", borderRadius: 17, padding: 13, backgroundColor: "#fff" },
  visibilityCardSelected: { backgroundColor: "#1d4ed8", borderColor: "#1d4ed8" },
  visibilityIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center" },
  visibilityIconSelected: { backgroundColor: "rgba(255,255,255,0.17)" },
  visibilityTitle: { color: "#0f172a", fontWeight: "900", marginTop: 10 },
  visibilityTitleSelected: { color: "#fff" },
  visibilityText: { color: "#64748b", fontSize: 11, marginTop: 3 },
  visibilityTextSelected: { color: "rgba(255,255,255,0.75)" },
  settingRow: { marginTop: 18, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 17, backgroundColor: "#f8fafc", padding: 15 },
  settingTitle: { color: "#0f172a", fontWeight: "900" },
  settingText: { color: "#64748b", fontSize: 12, marginTop: 3 },
  progressBox: { marginTop: 18, borderRadius: 15, backgroundColor: "#eff6ff", padding: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  progressText: { color: "#1d4ed8", fontWeight: "800" },
});
