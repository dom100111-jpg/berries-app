import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystemLegacy from "expo-file-system/legacy";
import { Audio } from "expo-av";
import { decode } from "base64-arraybuffer";
import { supabase } from "../../../../src/lib/supabase";

// ─── TYPES ────────────────────────────────────────────────────────────────────
type ConversationMembershipRow = {
  membership_id: string;
  conversation_id: string;
  company_id: string;
  user_id: string;
  can_manage?: boolean | null;
  can_post?: boolean | null;
  is_active?: boolean | null;
  conversation_type:
    | "company_announcement"
    | "company_group"
    | "unit_group"
    | "team_group"
    | "direct_message"
    | "reporting_thread"
    | "workflow_thread";
  title?: string | null;
  description?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type PickedFile = {
  localId: string;
  uri: string;
  name: string;
  mimeType: string;
  kind: "image" | "video" | "file" | "audio";
  size?: number | null;
  voiceOverlay?: PickedFile | null;
  transitionStyle?: TransitionStyle;
  volumePercent?: number;
};

type TransitionStyle = "fade" | "slide" | "pop" | "spin" | "none";

const TRANSITIONS: Array<{ key: TransitionStyle; label: string }> = [
  { key: "fade", label: "Fade" },
  { key: "slide", label: "Slide" },
  { key: "pop", label: "Pop" },
  { key: "spin", label: "Spin" },
  { key: "none", label: "None" },
];

// ─── HELPERS ──────────────────────────────────────────────────────────────────
function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function buildAnnouncementBody({
  title,
  body,
  isNoticeBoard,
  hasVoice,
  itemName,
  transitionStyle,
  volumePercent,
}: {
  title: string;
  body: string;
  isNoticeBoard: boolean;
  hasVoice: boolean;
  itemName?: string;
  transitionStyle?: TransitionStyle;
  volumePercent?: number;
}) {
  const cleanTitle = title.trim();
  const cleanBody = body.trim();
  const parts: string[] = [];

  if (isNoticeBoard) parts.push("[NOTICE]");
  if (hasVoice) parts.push("[VOICE_ANNOUNCEMENT]");
  if (transitionStyle) parts.push(`[TV_TRANSITION:${transitionStyle}]`);
  if (volumePercent !== undefined) parts.push(`[TV_VOLUME:${volumePercent}]`);
  if (cleanTitle) parts.push(cleanTitle);
  if (cleanBody) parts.push(cleanBody);
  if (!cleanTitle && !cleanBody && itemName) parts.push(itemName);

  return parts.join("\n\n").trim();
}

function cleanFileName(name: string) {
  return String(name || `file-${Date.now()}`)
    .trim()
    .replace(/[^\w.\-]+/g, "_");
}

function extFromName(name?: string | null, fallback = "bin") {
  const safe = String(name || "").split("?")[0].split("#")[0];
  const ext = safe.includes(".") ? safe.split(".").pop()?.toLowerCase() : "";
  return ext || fallback;
}

function inferKindFromMime(mime: string): PickedFile["kind"] {
  const safeMime = String(mime || "").toLowerCase();
  if (safeMime.startsWith("image/")) return "image";
  if (safeMime.startsWith("video/")) return "video";
  if (safeMime.startsWith("audio/")) return "audio";
  return "file";
}

function normalizePickedFile(asset: any, fallbackPrefix: string): PickedFile {
  const rawName = String(asset?.fileName || asset?.name || "").trim();
  const mime = String(asset?.mimeType || "application/octet-stream").toLowerCase();
  const kind = inferKindFromMime(mime);

  let fallbackExt = "bin";
  if (kind === "image") fallbackExt = "jpg";
  if (kind === "video") fallbackExt = mime === "video/quicktime" ? "mov" : "mp4";
  if (kind === "audio") fallbackExt = "m4a";

  const name = rawName || `${fallbackPrefix}-${Date.now()}.${fallbackExt}`;

  return {
    localId: makeId(),
    uri: asset.uri,
    name,
    mimeType: mime,
    kind,
    size: asset.fileSize || asset.size || null,
    voiceOverlay: null,
    transitionStyle: "fade",
    volumePercent: 100,
  };
}

async function ensureLocalFileUri(uri: string, name?: string) {
  if (!uri) throw new Error("Missing file uri.");
  if (uri.startsWith("file://")) return uri;

  const ext = extFromName(name, "bin");
  const target = `${FileSystemLegacy.cacheDirectory || ""}${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}.${ext}`;

  await FileSystemLegacy.copyAsync({ from: uri, to: target });
  return target;
}

// ─── MEDIA ICON BUTTON ────────────────────────────────────────────────────────
function MediaIconButton({
  icon,
  label,
  onPress,
  dark = false,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  dark?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.iconActionButton, dark && styles.iconActionButtonDark]}
    >
      <Text style={[styles.iconActionText, dark && styles.iconActionTextDark]}>{icon}</Text>
      <Text style={[styles.iconActionLabel, dark && styles.iconActionTextDark]}>{label}</Text>
    </Pressable>
  );
}

// ─── MAIN SCREEN ──────────────────────────────────────────────────────────────
export default function TVCreateScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [currentUserId, setCurrentUserId] = useState("");
  const [manageableAnnouncements, setManageableAnnouncements] = useState<
    ConversationMembershipRow[]
  >([]);

  const [selectedConversationId, setSelectedConversationId] = useState("");
  const [selectedCompanyId, setSelectedCompanyId] = useState("");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [isNoticeBoard, setIsNoticeBoard] = useState(true);

  const [pickedFiles, setPickedFiles] = useState<PickedFile[]>([]);
  const [globalVoiceOverlay, setGlobalVoiceOverlay] = useState<PickedFile | null>(null);

  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [errorText, setErrorText] = useState("");

  const selectedConversation = useMemo(() => {
    return manageableAnnouncements.find(
      (item) => item.conversation_id === selectedConversationId
    );
  }, [manageableAnnouncements, selectedConversationId]);

  // ─── LOAD DATA ──────────────────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      const { data, error } = await supabase
        .from("work_conversation_current_memberships")
        .select("*")
        .eq("user_id", user.id)
        .eq("conversation_type", "company_announcement")
        .eq("is_active", true)
        .eq("can_manage", true)
        .order("updated_at", { ascending: false });

      if (error) throw error;

      const rows = (data as ConversationMembershipRow[]) || [];
      setManageableAnnouncements(rows);

      if (rows.length > 0) {
        setSelectedConversationId(rows[0].conversation_id);
        setSelectedCompanyId(rows[0].company_id);
      } else {
        setErrorText("No managed announcement channel was found for your account.");
      }
    } catch (error: any) {
      console.error("tv create load error:", error);
      setErrorText(error?.message || "Failed to load TV create screen.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    return () => {
      if (recording) recording.stopAndUnloadAsync().catch(() => {});
    };
  }, [recording]);

  // ─── PERMISSIONS ────────────────────────────────────────────────────────────
  const requestGalleryPermission = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Please allow photo library access first.");
      return false;
    }
    return true;
  }, []);

  const requestCameraPermission = useCallback(async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Please allow camera access first.");
      return false;
    }
    return true;
  }, []);

  const requestMicrophonePermission = useCallback(async () => {
    const permission = await Audio.requestPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Please allow microphone access first.");
      return false;
    }
    return true;
  }, []);

  // ─── FILE PICKERS ────────────────────────────────────────────────────────────
  const addPickedFiles = useCallback((files: PickedFile[]) => {
    const normalFiles = files.filter((item) => item.kind !== "audio");
    const firstAudio = files.find((item) => item.kind === "audio");

    if (normalFiles.length > 0) {
      setPickedFiles((prev) => [
        ...prev,
        ...normalFiles.map((item) => ({
          ...item,
          transitionStyle: "fade" as TransitionStyle,
          volumePercent: 100,
        })),
      ]);
    }

    if (firstAudio) setGlobalVoiceOverlay(firstAudio);
  }, []);

  const pickImages = useCallback(async () => {
    try {
      const ok = await requestGalleryPermission();
      if (!ok) return;

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"] as any,
        quality: 1,
        allowsEditing: false,
        allowsMultipleSelection: true,
        selectionLimit: 0,
        ...(Platform.OS === "ios"
          ? {
              shouldDownloadFromNetwork: true,
              preferredAssetRepresentationMode:
                ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
            }
          : {}),
      });

      if (result.canceled || !result.assets?.length) return;
      addPickedFiles(result.assets.map((asset) => normalizePickedFile(asset, "image")));
    } catch (error: any) {
      Alert.alert("Pick failed", error?.message || "Could not choose images.");
    }
  }, [addPickedFiles, requestGalleryPermission]);

  const pickVideos = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: true,
        type: ["video/*"],
      });

      if (result.canceled || !result.assets?.length) return;
      addPickedFiles(result.assets.map((asset) => normalizePickedFile(asset, "video")));
    } catch (error: any) {
      Alert.alert("Pick failed", error?.message || "Could not choose videos.");
    }
  }, [addPickedFiles]);

  const pickFiles = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: true,
        type: ["application/pdf", "image/*", "video/*", "audio/*", "*/*"],
      });

      if (result.canceled || !result.assets?.length) return;
      addPickedFiles(result.assets.map((asset) => normalizePickedFile(asset, "file")));
    } catch (error: any) {
      Alert.alert("Pick failed", error?.message || "Could not choose file.");
    }
  }, [addPickedFiles]);

  const takePhoto = useCallback(async () => {
    try {
      const ok = await requestCameraPermission();
      if (!ok) return;

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"] as any,
        quality: 1,
        allowsEditing: false,
        cameraType: ImagePicker.CameraType.back,
      });

      if (result.canceled || !result.assets?.length) return;
      addPickedFiles([normalizePickedFile(result.assets[0], "camera-photo")]);
    } catch (error: any) {
      Alert.alert("Camera failed", error?.message || "Could not take photo.");
    }
  }, [addPickedFiles, requestCameraPermission]);

  const recordVideo = useCallback(async () => {
    try {
      const ok = await requestCameraPermission();
      if (!ok) return;

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["videos"] as any,
        quality: 1,
        allowsEditing: false,
        videoMaxDuration: 180,
        cameraType: ImagePicker.CameraType.back,
        ...(Platform.OS === "ios"
          ? {
              preferredAssetRepresentationMode:
                ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
            }
          : {}),
      });

      if (result.canceled || !result.assets?.length) return;
      addPickedFiles([normalizePickedFile(result.assets[0], "camera-video")]);
    } catch (error: any) {
      Alert.alert("Camera failed", error?.message || "Could not record video.");
    }
  }, [addPickedFiles, requestCameraPermission]);

  const toggleVoiceRecording = useCallback(async () => {
    try {
      if (recordingBusy) return;
      setRecordingBusy(true);

      if (recording) {
        const activeRecording = recording;
        setRecording(null);

        try {
          await activeRecording.stopAndUnloadAsync();
        } catch (error: any) {
          console.log("recording stop warning:", error?.message || error);
        }

        const uri = activeRecording.getURI();
        if (uri) {
          setGlobalVoiceOverlay({
            localId: makeId(),
            uri,
            name: `voice-overlay-${Date.now()}.m4a`,
            mimeType: "audio/m4a",
            kind: "audio",
            size: null,
          });
        }
        return;
      }

      const micOk = await requestMicrophonePermission();
      if (!micOk) return;

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const created = new Audio.Recording();
      await created.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      await created.startAsync();
      setGlobalVoiceOverlay(null);
      setRecording(created);
    } catch (error: any) {
      Alert.alert("Recording failed", error?.message || "Could not record voice.");
    } finally {
      setRecordingBusy(false);
    }
  }, [recording, recordingBusy, requestMicrophonePermission]);

  // ─── UPLOAD FILE ─────────────────────────────────────────────────────────────
  const uploadPickedFile = useCallback(
    async (
      file: PickedFile,
      conversationId: string,
      companyId: string,
      userId: string
    ) => {
      const safeName = cleanFileName(file.name);
      const path = `company-announcements/${companyId}/${conversationId}/${userId}/${Date.now()}-${safeName}`;
      const localUri = await ensureLocalFileUri(file.uri, file.name);

      const base64 = await FileSystemLegacy.readAsStringAsync(localUri, {
        encoding: FileSystemLegacy.EncodingType.Base64,
      });

      const arrayBuffer = decode(base64);

      const { error } = await supabase.storage
        .from("chat-media")
        .upload(path, arrayBuffer, { contentType: file.mimeType });

      if (error) throw error;

      const { data } = supabase.storage.from("chat-media").getPublicUrl(path);

      return {
        path,
        publicUrl: data?.publicUrl || "",
        fileName: safeName,
      };
    },
    []
  );

  // ─── INSERT ATTACHMENT ROW ────────────────────────────────────────────────────
  const insertAttachment = async (
    messageId: string,
    file: PickedFile,
    upload: { path: string; publicUrl: string; fileName: string }
  ) => {
    const kind =
      file.kind === "image"
        ? "photo"
        : file.kind === "video"
        ? "video"
        : file.kind === "audio"
        ? "audio"
        : "document";

    const { data, error } = await supabase
      .from("work_message_attachments")
      .insert({
        message_id: messageId,
        conversation_id: selectedConversationId,
        company_id: selectedCompanyId,
        attachment_kind: kind,
        file_name: upload.fileName,
        mime_type: file.mimeType,
        storage_bucket: "chat-media",
        storage_path: upload.path,
        public_url: upload.publicUrl,
      })
      .select("id")
      .single();

    if (error) throw error;
    return data;
  };

  // ─── UPSERT TV ITEM ───────────────────────────────────────────────────────────
  // Uses upsert with onConflict: 'message_id' to prevent duplicate key errors
  // when the same message_id is published more than once (e.g. re-publish / edit).
  const insertTvItem = async ({
    messageId,
    attachmentId,
    titleText,
    bodyText,
    noticeBoard,
    publicUrl,
    mimeType,
    fileName,
    sortOrder,
    playModeOverride,
  }: {
    messageId: string;
    attachmentId?: string | null;
    titleText: string;
    bodyText: string;
    noticeBoard: boolean;
    publicUrl: string;
    mimeType: string;
    fileName: string;
    sortOrder: number;
    playModeOverride: "text" | "image" | "video" | null;
  }) => {
    // ─── FIX: changed .insert() → .upsert() with onConflict: 'message_id'
    // This resolves error 23505 "duplicate key value violates unique constraint
    // work_announcement_tv_items_message_id_key" when the same message is
    // published more than once. Instead of failing, it updates the existing row.
    const { error } = await supabase
      .from("work_announcement_tv_items")
      .upsert(
        {
          company_id: selectedCompanyId,
          conversation_id: selectedConversationId,
          message_id: messageId,
          attachment_id: attachmentId || null,
          is_active: true,
          is_deleted: false,
          sort_order: sortOrder,
          display_title: titleText.trim() || null,
          display_body: bodyText.trim() || null,
          show_on_notice_board: noticeBoard,
          duration_override_seconds: null,
          play_mode_override: playModeOverride,
          public_url: publicUrl || null,
          mime_type: mimeType || null,
          file_name: fileName || null,
        },
        {
          onConflict: "message_id",
        }
      );

    if (error) throw error;
  };

  // ─── PUBLISH ──────────────────────────────────────────────────────────────────
  const handlePublish = useCallback(async () => {
    try {
      if (!selectedConversationId || !selectedCompanyId || !currentUserId) {
        Alert.alert("Missing channel", "No announcement channel found.");
        return;
      }

      const hasText = title.trim() || body.trim();

      if (!hasText && pickedFiles.length === 0) {
        Alert.alert("Nothing to publish", "Type a message or choose media first.");
        return;
      }

      setSaving(true);

      // ── Step 1: Get current max sort_order so new items go to end of playlist ──
      const { data: existingItems } = await supabase
        .from("work_announcement_tv_items")
        .select("sort_order")
        .eq("company_id", selectedCompanyId)
        .eq("conversation_id", selectedConversationId)
        .eq("is_deleted", false)
        .order("sort_order", { ascending: false })
        .limit(1);

      const maxSortOrder = (existingItems?.[0] as any)?.sort_order ?? 0;

      let sortCounter = maxSortOrder;

      // ── TEXT-ONLY ANNOUNCEMENT ─────────────────────────────────────────────────
      if (pickedFiles.length === 0) {
        const bodyContent = buildAnnouncementBody({
          title,
          body,
          isNoticeBoard,
          hasVoice: !!globalVoiceOverlay,
          itemName: "Text announcement",
          transitionStyle: "fade",
          volumePercent: 100,
        });

        const { data: msg, error: msgError } = await supabase
          .from("work_messages")
          .insert({
            conversation_id: selectedConversationId,
            company_id: selectedCompanyId,
            sender_user_id: currentUserId,
            body: bodyContent,
            message_kind: "text",
          })
          .select("*")
          .single();

        if (msgError) throw msgError;
        if (!msg?.id) throw new Error("Text announcement failed.");

        if (globalVoiceOverlay) {
          const voiceUpload = await uploadPickedFile(
            globalVoiceOverlay,
            selectedConversationId,
            selectedCompanyId,
            currentUserId
          );
          await insertAttachment(msg.id, globalVoiceOverlay, voiceUpload);
        }

        // UPSERT TV ITEM for text announcement
        sortCounter += 10;
        await insertTvItem({
          messageId: msg.id,
          attachmentId: null,
          titleText: title,
          bodyText: body,
          noticeBoard: isNoticeBoard,
          publicUrl: "",
          mimeType: "text/plain",
          fileName: "",
          sortOrder: sortCounter,
          playModeOverride: "text",
        });
      }

      // ── MEDIA ANNOUNCEMENTS ────────────────────────────────────────────────────
      for (let i = 0; i < pickedFiles.length; i++) {
        const file = pickedFiles[i];

        const bodyContent = buildAnnouncementBody({
          title,
          body,
          isNoticeBoard,
          hasVoice: !!globalVoiceOverlay,
          itemName: file.name,
          transitionStyle: file.transitionStyle,
          volumePercent: file.volumePercent,
        });

        const { data: msg, error: msgError } = await supabase
          .from("work_messages")
          .insert({
            conversation_id: selectedConversationId,
            company_id: selectedCompanyId,
            sender_user_id: currentUserId,
            body: bodyContent,
            message_kind: file.kind,
          })
          .select("*")
          .single();

        if (msgError) throw msgError;
        if (!msg?.id) throw new Error("Message insert failed.");

        // Upload the media file
        const upload = await uploadPickedFile(
          file,
          selectedConversationId,
          selectedCompanyId,
          currentUserId
        );

        // Insert attachment record and capture its ID
        const attachmentRow = await insertAttachment(msg.id, file, upload);

        if (globalVoiceOverlay) {
          const voiceUpload = await uploadPickedFile(
            globalVoiceOverlay,
            selectedConversationId,
            selectedCompanyId,
            currentUserId
          );
          await insertAttachment(msg.id, globalVoiceOverlay, voiceUpload);
        }

        // Determine play_mode_override from kind
        const playMode: "image" | "video" | "text" =
          file.kind === "video"
            ? "video"
            : file.kind === "image"
            ? "image"
            : "text";

        // UPSERT TV ITEM — this is what makes it appear on the TV screen
        sortCounter += 10;
        await insertTvItem({
          messageId: msg.id,
          attachmentId: attachmentRow?.id || null,
          titleText: title,
          bodyText: body,
          noticeBoard: isNoticeBoard,
          publicUrl: upload.publicUrl,
          mimeType: file.mimeType,
          fileName: upload.fileName,
          sortOrder: sortCounter,
          playModeOverride: playMode,
        });
      }

      Alert.alert(
        "Published",
        "Your announcement is now live on the TV billboard."
      );
      router.back();
    } catch (e: any) {
      console.error("tv create publish error:", e);
      Alert.alert("Publish Error", e?.message || "Could not publish announcement.");
    } finally {
      setSaving(false);
    }
  }, [
    pickedFiles,
    globalVoiceOverlay,
    title,
    body,
    isNoticeBoard,
    selectedConversationId,
    selectedCompanyId,
    currentUserId,
    uploadPickedFile,
  ]);

  const removePickedFile = (id: string) => {
    setPickedFiles((prev) => prev.filter((f) => f.localId !== id));
  };

  // ─── LOADING STATE ────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#3556a8" />
          <Text style={styles.loadingText}>Loading TV Create...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // ─── RENDER ────────────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* HEADER */}
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
        </View>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>COMMUNICATION</Text>
          <Text style={styles.heroTitle}>TV Create</Text>
          <Text style={styles.heroSub}>
            Publish an announcement to the company TV billboard.
          </Text>
        </View>

        {!!errorText && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Notice</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}

        {/* CHANNEL SELECTOR */}
        {manageableAnnouncements.length > 1 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Select Channel</Text>
            {manageableAnnouncements.map((row) => {
              const active = row.conversation_id === selectedConversationId;
              return (
                <Pressable
                  key={row.membership_id}
                  onPress={() => {
                    setSelectedConversationId(row.conversation_id);
                    setSelectedCompanyId(row.company_id);
                  }}
                  style={[styles.channelRow, active && styles.channelRowActive]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.channelTitle, active && styles.channelTitleActive]}>
                      {row.title?.trim() || "Company Announcement"}
                    </Text>
                  </View>
                  <View style={[styles.radio, active && styles.radioActive]} />
                </Pressable>
              );
            })}
          </View>
        )}

        {/* TEXT FIELDS */}
        <View style={styles.textBox}>
          <Text style={styles.label}>Announcement Title</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Type title here..."
            style={styles.input}
            placeholderTextColor="#94a3b8"
          />

          <Text style={styles.label}>Message</Text>
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="Type announcement message here..."
            style={[styles.input, styles.messageInput]}
            multiline
            placeholderTextColor="#94a3b8"
          />

          <View style={styles.noticeToggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.noticeToggleText}>Show on notice board</Text>
              <Text style={styles.noticeToggleSub}>
                Displays this item in the notice list below the TV.
              </Text>
            </View>
            <Switch value={isNoticeBoard} onValueChange={setIsNoticeBoard} />
          </View>
        </View>

        {/* MEDIA PICKERS */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Add Media</Text>
          <View style={styles.row}>
            <MediaIconButton icon="[IMG]" label="Photos" onPress={pickImages} dark />
            <MediaIconButton icon="[VID]" label="Videos" onPress={pickVideos} dark />
            <MediaIconButton icon="[FILE]" label="Files" onPress={pickFiles} />
            <MediaIconButton icon="[CAM]" label="Camera" onPress={takePhoto} />
            <MediaIconButton icon="[REC]" label="Record" onPress={recordVideo} />
            <MediaIconButton
              icon={recording ? "[STOP]" : "[MIC]"}
              label={recording ? "Stop" : "Voice"}
              onPress={toggleVoiceRecording}
              dark={!!recording}
            />
          </View>
        </View>

        {/* VOICE INDICATOR */}
        {globalVoiceOverlay && (
          <View style={styles.voiceBox}>
            <Text style={styles.voiceText}>Voice overlay ready</Text>
            <Pressable
              onPress={() => setGlobalVoiceOverlay(null)}
              style={styles.voiceRemove}
            >
              <Text style={styles.voiceRemoveText}>Remove</Text>
            </Pressable>
          </View>
        )}

        {/* PICKED FILE LIST */}
        {pickedFiles.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Selected Media ({pickedFiles.length})</Text>
            {pickedFiles.map((file, index) => (
              <View key={file.localId} style={styles.itemRow}>
                <View style={styles.itemRowTop}>
                  <View style={styles.itemBadge}>
                    <Text style={styles.itemBadgeText}>{index + 1}</Text>
                  </View>
                  <Text style={styles.itemName} numberOfLines={1}>
                    {file.name}
                  </Text>
                  <Pressable
                    onPress={() => removePickedFile(file.localId)}
                    style={styles.removeBtn}
                  >
                    <Text style={styles.removeBtnText}>X</Text>
                  </Pressable>
                </View>

                {/* Transition selector */}
                <Text style={styles.labelSmall}>Transition</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginBottom: 10 }}
                >
                  {TRANSITIONS.map((t) => (
                    <Pressable
                      key={t.key}
                      onPress={() =>
                        setPickedFiles((prev) =>
                          prev.map((f) =>
                            f.localId === file.localId
                              ? { ...f, transitionStyle: t.key }
                              : f
                          )
                        )
                      }
                      style={[
                        styles.tag,
                        file.transitionStyle === t.key && styles.tagActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.tagText,
                          file.transitionStyle === t.key && styles.tagTextActive,
                        ]}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>

                {/* Volume */}
                <Text style={styles.labelSmall}>Volume %</Text>
                <TextInput
                  value={String(file.volumePercent || 100)}
                  keyboardType="number-pad"
                  onChangeText={(v) =>
                    setPickedFiles((prev) =>
                      prev.map((f) =>
                        f.localId === file.localId
                          ? { ...f, volumePercent: Number(v) || 100 }
                          : f
                      )
                    )
                  }
                  style={styles.inputSmall}
                />
              </View>
            ))}
          </View>
        )}

        {/* PUBLISH BUTTON */}
        <Pressable
          style={[styles.publishBtn, saving && styles.publishBtnDisabled]}
          onPress={handlePublish}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.publishBtnText}>Publish to TV Billboard</Text>
          )}
        </Pressable>

        {/* MANAGE TV BUTTON */}
        <Pressable
          onPress={() =>
            router.push(
              "/company-stack/communication/company-announcements/tv-manage"
            )
          }
          style={styles.manageButton}
        >
          <Text style={styles.manageButtonText}>Manage TV Playlist</Text>
        </Pressable>

        <View style={{ height: 28 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── STYLES ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f6f9ff" },
  container: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 24 },

  loadingBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },

  headerRow: {
    marginBottom: 10,
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },

  heroCard: {
    backgroundColor: "rgba(230,240,255,0.76)",
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 26,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroSub: {
    color: "#475569",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
  },

  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  errorTitle: {
    color: "#b91c1c",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 4,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },

  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    padding: 16,
    marginBottom: 14,
  },
  cardTitle: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 12,
  },

  channelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    backgroundColor: "#f8fbff",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 8,
  },
  channelRowActive: {
    borderColor: "#3556a8",
    backgroundColor: "#eef4ff",
  },
  channelTitle: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900",
  },
  channelTitleActive: {
    color: "#17325d",
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  radioActive: {
    borderColor: "#3556a8",
    backgroundColor: "#3556a8",
  },

  textBox: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },

  label: {
    color: "#081534",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 6,
    marginTop: 4,
  },
  labelSmall: {
    color: "#17325d",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 6,
  },

  input: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#d7e6fd",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#111827",
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 12,
  },
  messageInput: {
    minHeight: 90,
    textAlignVertical: "top",
  },
  inputSmall: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: "#111827",
    fontSize: 13,
    fontWeight: "600",
    width: 90,
  },

  noticeToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  noticeToggleText: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "900",
  },
  noticeToggleSub: {
    color: "#64748b",
    fontSize: 11,
    marginTop: 2,
  },

  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  itemRow: {
    padding: 12,
    backgroundColor: "#f8fbff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    marginBottom: 10,
  },
  itemRowTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  itemBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
  },
  itemBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "900",
  },
  itemName: {
    flex: 1,
    color: "#111827",
    fontSize: 13,
    fontWeight: "700",
  },
  removeBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#fff1f2",
    borderWidth: 1,
    borderColor: "#fecdd3",
    alignItems: "center",
    justifyContent: "center",
  },
  removeBtnText: {
    color: "#be123c",
    fontWeight: "900",
    fontSize: 13,
  },

  tag: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#c9dcff",
    backgroundColor: "#f8fbff",
    marginRight: 8,
  },
  tagActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  tagText: {
    fontSize: 11,
    color: "#081534",
    fontWeight: "700",
  },
  tagTextActive: {
    color: "#fff",
  },

  voiceBox: {
    marginBottom: 14,
    padding: 12,
    backgroundColor: "#eef4ff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  voiceText: {
    color: "#17325d",
    fontWeight: "800",
    fontSize: 13,
  },
  voiceRemove: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#fff1f2",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#fecdd3",
  },
  voiceRemoveText: {
    color: "#be123c",
    fontWeight: "900",
    fontSize: 12,
  },

  publishBtn: {
    backgroundColor: "#081534",
    borderRadius: 18,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  publishBtnDisabled: {
    opacity: 0.6,
  },
  publishBtnText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },

  manageButton: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#3556a8",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  manageButtonText: {
    color: "#3556a8",
    fontWeight: "900",
    fontSize: 14,
  },

  iconActionButton: {
    width: "30%",
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    alignItems: "center",
    backgroundColor: "#f8fbff",
  },
  iconActionButtonDark: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  iconActionText: {
    fontSize: 12,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 4,
  },
  iconActionLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: "#475569",
  },
  iconActionTextDark: {
    color: "#ffffff",
  },
});
