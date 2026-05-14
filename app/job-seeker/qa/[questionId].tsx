import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Linking,
} from "react-native";
import { Video, ResizeMode } from "expo-av";
import { decode } from "base64-arraybuffer";
import { SafeAreaView } from "react-native-safe-area-context";
import ConversationHelper, { type PickedMedia } from "../../../src/components/ConversationHelper";
import { supabase } from "../../../src/lib/supabase";

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

type QuestionRow = {
  id: string;
  job_id: string;
  asked_by: string;
  question: string;
  details?: string | null;
  status?: "open" | "resolved" | "hidden" | null;
  likes_count?: number | null;
  answers_count?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type AnswerRow = {
  id: string;
  question_id: string;
  parent_answer_id?: string | null;
  answered_by: string;
  answer: string;
  is_company_answer?: boolean | null;
  is_best_answer?: boolean | null;
  likes_count?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type JobPostRow = {
  id: string;
  title?: string | null;
  company_id?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  location_city?: string | null;
  location_region?: string | null;
  location_country?: string | null;
  visibility?: string | null;
  status?: string | null;
  internal_only?: boolean | null;
  expires_at?: string | null;
  created_at?: string | null;
};

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
};

type ProfileMini = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
  preferred_job_title?: string | null;
  avatar_bucket?: "avatars" | "job-profile-photos" | "job-profile";
};

type PhotoRow = {
  user_id: string;
  image_path?: string | null;
  position?: number | null;
};

type JobProfileMiniRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  preferred_job_title?: string | null;
  profile_photo_path?: string | null;
};

type LangOption = {
  code: string;
  label: string;
};

type ParsedAttachment = {
  type: "image" | "video" | "document";
  url: string;
  name?: string | null;
  mimeType?: string | null;
};

type ParsedMessage = {
  text: string;
  attachments: ParsedAttachment[];
};

const LANGUAGES: LangOption[] = [
  { code: "en", label: "English" },
  { code: "ss", label: "siSwati" },
  { code: "zu", label: "isiZulu" },
  { code: "xh", label: "isiXhosa" },
  { code: "st", label: "Sesotho" },
  { code: "tn", label: "Setswana" },
  { code: "af", label: "Afrikaans" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "pt", label: "Portuguese" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "nl", label: "Dutch" },
  { code: "sv", label: "Swedish" },
  { code: "no", label: "Norwegian" },
  { code: "da", label: "Danish" },
  { code: "fi", label: "Finnish" },
  { code: "pl", label: "Polish" },
  { code: "cs", label: "Czech" },
  { code: "sk", label: "Slovak" },
  { code: "hu", label: "Hungarian" },
  { code: "ro", label: "Romanian" },
  { code: "bg", label: "Bulgarian" },
  { code: "el", label: "Greek" },
  { code: "uk", label: "Ukrainian" },
  { code: "ru", label: "Russian" },
  { code: "tr", label: "Turkish" },
  { code: "ar", label: "Arabic" },
  { code: "he", label: "Hebrew" },
  { code: "fa", label: "Persian" },
  { code: "ur", label: "Urdu" },
  { code: "hi", label: "Hindi" },
  { code: "bn", label: "Bengali" },
  { code: "ta", label: "Tamil" },
  { code: "te", label: "Telugu" },
  { code: "mr", label: "Marathi" },
  { code: "gu", label: "Gujarati" },
  { code: "pa", label: "Punjabi" },
  { code: "sw", label: "Swahili" },
  { code: "am", label: "Amharic" },
  { code: "zh", label: "Chinese" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "vi", label: "Vietnamese" },
  { code: "th", label: "Thai" },
  { code: "id", label: "Indonesian" },
  { code: "ms", label: "Malay" },
  { code: "tl", label: "Filipino" },
];

function formatDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
}

function getPostCity(post?: JobPostRow | null) {
  return post?.location_city || post?.city || "";
}

function getPostCountry(post?: JobPostRow | null) {
  return post?.location_country || post?.country || "";
}

function getNameInitial(value?: string | null) {
  return String(value || "U").trim().charAt(0).toUpperCase() || "U";
}

function getAvatarUrl(
  path?: string | null,
  bucket: "avatars" | "job-profile-photos" | "job-profile" = "avatars"
) {
  const clean = String(path || "").trim();
  if (!clean) return "";

  if (clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean;
  }

  const normalized = clean.replace(/^\/+/, "");
  const { data } = supabase.storage.from(bucket).getPublicUrl(normalized);
  return data.publicUrl || "";
}

function isRemoteUrl(value?: string | null) {
  const clean = String(value || "").trim();
  return clean.startsWith("http://") || clean.startsWith("https://");
}

function inferAttachmentType(
  url: string,
  mimeType?: string | null
): "image" | "video" | "document" {
  const lower = String(url || "").toLowerCase();
  const mime = String(mimeType || "").toLowerCase();

  if (
    mime.startsWith("image/") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".png") ||
    lower.endsWith(".webp") ||
    lower.endsWith(".gif") ||
    lower.endsWith(".heic")
  ) {
    return "image";
  }

  if (
    mime.startsWith("video/") ||
    lower.endsWith(".mp4") ||
    lower.endsWith(".mov") ||
    lower.endsWith(".m4v") ||
    lower.endsWith(".webm")
  ) {
    return "video";
  }

  return "document";
}

function parseMessage(raw?: string | null): ParsedMessage {
  const text = String(raw || "").trim();
  if (!text) return { text: "", attachments: [] };

  try {
    const parsed = JSON.parse(text);

    if (parsed && typeof parsed === "object") {
      const parsedText = String(parsed.text || "").trim();

      const attachmentsArray = Array.isArray(parsed.attachments) ? parsed.attachments : [];
      const attachments: ParsedAttachment[] = attachmentsArray
        .map((item: any) => {
          const url = String(item?.url || item?.publicUrl || "").trim();
          if (!url) return null;

          const mimeType = String(item?.mimeType || item?.mime_type || "").trim() || null;
          const type =
            item?.type === "image" || item?.type === "video" || item?.type === "document"
              ? item.type
              : inferAttachmentType(url, mimeType);

          return {
            type,
            url,
            name: String(item?.name || item?.fileName || "").trim() || null,
            mimeType,
          } as ParsedAttachment;
        })
        .filter(Boolean) as ParsedAttachment[];

      return {
        text: parsedText,
        attachments,
      };
    }
  } catch {
    // ignore
  }

  if (text.includes("file:///")) {
    return {
      text,
      attachments: [],
    };
  }

  if (isRemoteUrl(text)) {
    return {
      text: "",
      attachments: [
        {
          type: inferAttachmentType(text),
          url: text,
          name: null,
          mimeType: null,
        },
      ],
    };
  }

  const imageMatch = text.match(/(https?:\/\/\S+\.(jpg|jpeg|png|webp|gif|heic))/i);
  if (imageMatch?.[1]) {
    return {
      text: text.replace(imageMatch[1], "").trim(),
      attachments: [
        {
          type: "image",
          url: imageMatch[1],
          name: null,
          mimeType: null,
        },
      ],
    };
  }

  const videoMatch = text.match(/(https?:\/\/\S+\.(mp4|mov|m4v|webm))/i);
  if (videoMatch?.[1]) {
    return {
      text: text.replace(videoMatch[1], "").trim(),
      attachments: [
        {
          type: "video",
          url: videoMatch[1],
          name: null,
          mimeType: null,
        },
      ],
    };
  }

  return {
    text,
    attachments: [],
  };
}

function getFileExtension(nameOrUri?: string | null, fallback = "bin") {
  const value = String(nameOrUri || "").trim();
  if (!value) return fallback;

  const clean = value.split("?")[0].split("#")[0];
  const lastPart = clean.split(".").pop()?.toLowerCase();

  if (!lastPart || lastPart.includes("/")) return fallback;
  return lastPart;
}

function getMimeTypeFromKind(kind: PickedMedia["kind"], ext: string) {
  if (kind === "photo") {
    if (ext === "png") return "image/png";
    if (ext === "webp") return "image/webp";
    if (ext === "heic") return "image/heic";
    return "image/jpeg";
  }

  if (kind === "video") {
    if (ext === "mov") return "video/quicktime";
    if (ext === "webm") return "video/webm";
    return "video/mp4";
  }

  if (ext === "pdf") return "application/pdf";
  if (ext === "doc") return "application/msword";
  if (ext === "docx") {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  return "application/octet-stream";
}

async function uploadPickedMediaToSupabase(
  media: PickedMedia,
  userId: string,
  questionId: string
): Promise<ParsedAttachment> {
  const ext = getFileExtension(
    media.name || media.uri,
    media.kind === "photo" ? "jpg" : media.kind === "video" ? "mp4" : "bin"
  );

  const contentType = media.mimeType || getMimeTypeFromKind(media.kind, ext);
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const storagePath = `${userId}/${questionId}/${fileName}`;

  const response = await fetch(media.uri);
  const blob = await response.blob();
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const commaIndex = result.indexOf(",");
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

  const { error: uploadError } = await supabase.storage
    .from("qa-media")
    .upload(storagePath, decode(base64), {
      contentType,
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data } = supabase.storage.from("qa-media").getPublicUrl(storagePath);

  return {
    type:
      media.kind === "photo"
        ? "image"
        : media.kind === "video"
        ? "video"
        : "document",
    url: data.publicUrl,
    name: media.name || fileName,
    mimeType: contentType,
  };
}

function AvatarStack({
  people,
}: {
  people: {
    name: string;
    avatar_url?: string | null;
    avatar_bucket?: "avatars" | "job-profile-photos" | "job-profile";
  }[];
}) {
  const visible = people.slice(0, 6);

  if (visible.length === 0) return null;

  return (
    <View style={styles.avatarStackWrap}>
      {visible.map((person, index) => {
        const avatar = getAvatarUrl(
          person.avatar_url,
          person.avatar_bucket || "avatars"
        );

        if (avatar) {
          return (
            <Image
              key={`${person.name}-${index}`}
              source={{ uri: avatar }}
              style={[
                styles.avatarStackImage,
                { marginLeft: index === 0 ? 0 : -10, zIndex: 20 - index },
              ]}
            />
          );
        }

        return (
          <View
            key={`${person.name}-${index}`}
            style={[
              styles.avatarStackItem,
              { marginLeft: index === 0 ? 0 : -10, zIndex: 20 - index },
            ]}
          >
            <Text style={styles.avatarStackText}>{getNameInitial(person.name)}</Text>
          </View>
        );
      })}

      {people.length > visible.length ? (
        <View style={[styles.avatarStackItem, { marginLeft: -10 }]}>
          <Text style={styles.avatarStackText}>+{people.length - visible.length}</Text>
        </View>
      ) : null}
    </View>
  );
}

function UserAvatar({
  name,
  avatarUrl,
  avatarBucket = "avatars",
  size,
  radius,
  textSize,
}: {
  name?: string | null;
  avatarUrl?: string | null;
  avatarBucket?: "avatars" | "job-profile-photos" | "job-profile";
  size: number;
  radius: number;
  textSize: number;
}) {
  const resolved = getAvatarUrl(avatarUrl, avatarBucket);

  if (resolved) {
    return (
      <Image
        source={{ uri: resolved }}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: "#e8f0ff",
          borderWidth: 1,
          borderColor: "#c9dcff",
        }}
      />
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: "#e8f0ff",
        borderWidth: 1,
        borderColor: "#c9dcff",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: "#23408e", fontWeight: "900", fontSize: textSize }}>
        {String(name || "U").trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

function VideoAttachment({
  attachment,
}: {
  attachment: ParsedAttachment;
}) {
  const videoRef = useRef<Video | null>(null);
  const lastTapRef = useRef(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const toggleInlinePlay = useCallback(async () => {
    try {
      if (!videoRef.current) return;

      if (isPlaying) {
        await videoRef.current.pauseAsync();
        setIsPlaying(false);
      } else {
        await videoRef.current.playAsync();
        setIsPlaying(true);
      }
    } catch (error) {
      console.error("inline video toggle error:", error);
    }
  }, [isPlaying]);

  const openFullscreen = useCallback(async () => {
    try {
      if (!videoRef.current) return;
      await videoRef.current.presentFullscreenPlayer();
    } catch (error) {
      console.error("fullscreen video error:", error);
    }
  }, []);

  const handleTap = useCallback(async () => {
    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      lastTapRef.current = 0;
      await openFullscreen();
      return;
    }

    lastTapRef.current = now;
    await toggleInlinePlay();
  }, [openFullscreen, toggleInlinePlay]);

  return (
    <View style={styles.attachmentCard}>
      <Pressable onPress={handleTap} style={styles.videoPressWrap}>
        <Video
          ref={(ref) => {
            videoRef.current = ref;
          }}
          source={{ uri: attachment.url }}
          style={styles.inlineVideo}
          resizeMode={ResizeMode.COVER}
          useNativeControls={false}
          isLooping={false}
          onPlaybackStatusUpdate={(status) => {
            if (!status.isLoaded) return;
            setIsPlaying(!!status.isPlaying);
          }}
        />

        <View style={styles.videoOverlay}>
          <Text style={styles.videoOverlayIcon}>{isPlaying ? "❚❚" : "▶"}</Text>
        </View>
      </Pressable>

      <View style={styles.videoButtonsRow}>
        <Pressable onPress={toggleInlinePlay} style={styles.videoActionButton}>
          <Text style={styles.videoActionButtonText}>
            {isPlaying ? "Pause" : "Play"}
          </Text>
        </Pressable>

        <Pressable onPress={openFullscreen} style={styles.videoActionButton}>
          <Text style={styles.videoActionButtonText}>Fullscreen</Text>
        </Pressable>
      </View>

      <Text style={styles.attachmentHint}>Tap once to play. Double tap for full screen.</Text>
    </View>
  );
}

function AttachmentPreview({
  attachment,
  onPressImage,
}: {
  attachment: ParsedAttachment;
  onPressImage: (url: string) => void;
}) {
  if (attachment.type === "image") {
    return (
      <Pressable onPress={() => onPressImage(attachment.url)} style={styles.attachmentCard}>
        <Image source={{ uri: attachment.url }} style={styles.attachmentImage} resizeMode="cover" />
        <Text style={styles.attachmentHint}>Tap to view</Text>
      </Pressable>
    );
  }

  if (attachment.type === "video") {
    return <VideoAttachment attachment={attachment} />;
  }

  return (
    <Pressable
      onPress={async () => {
        try {
          const supported = await Linking.canOpenURL(attachment.url);
          if (!supported) {
            Alert.alert("Cannot open file", "This device cannot open that document.");
            return;
          }
          await Linking.openURL(attachment.url);
        } catch (error: any) {
          Alert.alert("Open failed", error?.message || "Could not open document.");
        }
      }}
      style={styles.attachmentCard}
    >
      <View style={styles.documentIconWrap}>
        <Text style={styles.documentIconText}>DOC</Text>
      </View>
      <Text style={styles.attachmentTitle}>{attachment.name || "Document"}</Text>
      <Text style={styles.attachmentUrl} numberOfLines={1}>
        {attachment.url}
      </Text>
      <Text style={styles.attachmentHint}>Tap to open</Text>
    </Pressable>
  );
}

type ThreadNodeProps = {
  answer: AnswerRow;
  profilesById: Record<string, ProfileMini>;
  answersByParentId: Record<string, AnswerRow[]>;
  translatedMap: Record<string, string>;
  translatingId: string | null;
  replyTargetId: string | null;
  expandedReplyIds: Record<string, boolean>;
  onTranslate: (messageId: string, text: string) => void;
  onReply: (answerId: string) => void;
  onToggleReplies: (answerId: string) => void;
  onPressImage: (url: string) => void;
};
function ThreadNode({
  answer,
  profilesById,
  answersByParentId,
  translatedMap,
  translatingId,
  replyTargetId,
  expandedReplyIds,
  onTranslate,
  onReply,
  onToggleReplies,
  onPressImage,
}: ThreadNodeProps) {
  const profile = profilesById[answer.answered_by];
  const answerName = profile?.full_name || "User";
  const translated = translatedMap[answer.id];
  const childReplies = answersByParentId[answer.id] || [];
  const isReplyingHere = replyTargetId === answer.id;
  const isExpanded = expandedReplyIds[answer.id] ?? true;
  const parsed = parseMessage(answer.answer);

  return (
    <View style={styles.threadNodeWrap}>
      <View style={styles.answerCard}>
        <View style={styles.answerTopRow}>
          <UserAvatar
            name={answerName}
            avatarUrl={profile?.avatar_url}
            avatarBucket={profile?.avatar_bucket || "avatars"}
            size={36}
            radius={999}
            textSize={14}
          />

          <View style={{ flex: 1 }}>
            <View style={styles.answerNameRow}>
              <Text style={styles.answerName}>{answerName}</Text>

              {answer.is_company_answer ? (
                <View style={styles.companyAnswerPill}>
                  <Text style={styles.companyAnswerPillText}>Company</Text>
                </View>
              ) : null}
            </View>

            {!!parsed.text ? (
              <Text style={styles.answerText}>{parsed.text}</Text>
            ) : null}

            {answer.answer.includes("file:///") ? (
              <View style={styles.localFileWarning}>
                <Text style={styles.localFileWarningText}>
                  Local phone file detected. Upload to Supabase first so it stays in the conversation.
                </Text>
              </View>
            ) : null}

            {parsed.attachments.length > 0 ? (
              <View style={styles.attachmentList}>
                {parsed.attachments.map((attachment, idx) => (
                  <AttachmentPreview
                    key={`${answer.id}-${idx}-${attachment.url}`}
                    attachment={attachment}
                    onPressImage={onPressImage}
                  />
                ))}
              </View>
            ) : null}

            {translated ? (
              <View style={styles.translatedBubble}>
                <Text style={styles.translatedLabel}>Translated</Text>
                <Text style={styles.translatedText}>{translated}</Text>
              </View>
            ) : null}

            <View style={styles.answerActionRow}>
              <Text style={styles.answerMeta}>{formatDate(answer.created_at)}</Text>

              <Pressable
                onPress={() => onTranslate(answer.id, parsed.text || answer.answer)}
                style={styles.messageActionPill}
              >
                <Text style={styles.messageActionPillText}>
                  {translatingId === answer.id ? "..." : "T"}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => onReply(answer.id)}
                style={[
                  styles.messageActionPill,
                  isReplyingHere && styles.messageActionPillActive,
                ]}
              >
                <Text
                  style={[
                    styles.messageActionPillText,
                    isReplyingHere && styles.messageActionPillTextActive,
                  ]}
                >
                  Reply
                </Text>
              </Pressable>

              {childReplies.length > 0 ? (
                <Pressable
                  onPress={() => onToggleReplies(answer.id)}
                  style={styles.messageActionPill}
                >
                  <Text style={styles.messageActionPillText}>
                    {isExpanded ? "Hide replies" : `Show replies (${childReplies.length})`}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {childReplies.length > 0 && isExpanded ? (
              <View style={styles.childRepliesWrap}>
                {childReplies.map((child) => (
                  <ThreadNode
                    key={child.id}
                    answer={child}
                    profilesById={profilesById}
                    answersByParentId={answersByParentId}
                    translatedMap={translatedMap}
                    translatingId={translatingId}
                    replyTargetId={replyTargetId}
                    expandedReplyIds={expandedReplyIds}
                    onTranslate={onTranslate}
                    onReply={onReply}
                    onToggleReplies={onToggleReplies}
                    onPressImage={onPressImage}
                  />
                ))}
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

export default function JobSeekerQADetailScreen() {
  const { questionId } = useLocalSearchParams<{ questionId: string }>();
  const safeQuestionId = String(questionId || "");
  const scrollRef = useRef<ScrollView | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingAnswer, setSavingAnswer] = useState(false);

  const [currentUserId, setCurrentUserId] = useState("");
  const [question, setQuestion] = useState<QuestionRow | null>(null);
  const [answers, setAnswers] = useState<AnswerRow[]>([]);
  const [job, setJob] = useState<JobPostRow | null>(null);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileMini>>({});
  const [composerText, setComposerText] = useState("");
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");

  const [targetLang, setTargetLang] = useState("en");
  const [showLangModal, setShowLangModal] = useState(false);
  const [langSearch, setLangSearch] = useState("");
  const [customLangCode, setCustomLangCode] = useState("");
  const [translatedMap, setTranslatedMap] = useState<Record<string, string>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);

  const [expandedReplyIds, setExpandedReplyIds] = useState<Record<string, boolean>>({});
  const [imageViewerUrl, setImageViewerUrl] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<ParsedAttachment[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  const targetLangLabel = useMemo(() => {
    const found = LANGUAGES.find((item) => item.code === targetLang);
    return found?.label || targetLang || "Language";
  }, [targetLang]);

  const filteredLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return LANGUAGES;

    return LANGUAGES.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q)
    );
  }, [langSearch]);

  const chooseLanguage = useCallback((code: string) => {
    const safeCode = String(code || "").trim().toLowerCase();
    if (!safeCode) return;
    setTargetLang(safeCode);
    setShowLangModal(false);
    setLangSearch("");
    setCustomLangCode("");
  }, []);

  const translateViaEdge = useCallback(
    async (text: string, toLang: string) => {
      const cleanText = String(text || "").trim();
      if (!cleanText) return "";

      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("No active session found.");

      const response = await fetch(`${SUPABASE_URL}/functions/v1/translate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          text: cleanText,
          to: toLang,
        }),
      });

      const rawText = await response.text();

      let parsed: any = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }

      if (!response.ok) {
        throw new Error(parsed?.error || `Translate failed (${response.status})`);
      }

      return String(parsed?.translated || "").trim();
    },
    []
  );

  const handleTranslateMessage = useCallback(
    async (messageId: string, text: string) => {
      try {
        setTranslatingId(messageId);

        const alreadyShown = translatedMap[messageId];
        if (alreadyShown) {
          setTranslatedMap((current) => {
            const next = { ...current };
            delete next[messageId];
            return next;
          });
          return;
        }

        const translated = await translateViaEdge(text, targetLang);
        setTranslatedMap((current) => ({
          ...current,
          [messageId]: translated,
        }));
      } catch (error: any) {
        Alert.alert("Translate failed", error?.message || "Could not translate message.");
      } finally {
        setTranslatingId(null);
      }
    },
    [targetLang, translatedMap, translateViaEdge]
  );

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

      if (!safeQuestionId) {
        setErrorText("Missing question id.");
        return;
      }

      const { data: questionRow, error: questionError } = await supabase
        .from("job_questions")
        .select(
          "id, job_id, asked_by, question, details, status, likes_count, answers_count, created_at, updated_at"
        )
        .eq("id", safeQuestionId)
        .maybeSingle();

      if (questionError) throw questionError;

      const safeQuestion = (questionRow as QuestionRow | null) || null;
      if (!safeQuestion) {
        setErrorText("This post was not found.");
        setQuestion(null);
        setAnswers([]);
        setJob(null);
        setCompany(null);
        setProfilesById({});
        return;
      }

      setQuestion(safeQuestion);

      const { data: answerRows, error: answerError } = await supabase
        .from("job_question_answers")
        .select(
          "id, question_id, parent_answer_id, answered_by, answer, is_company_answer, is_best_answer, likes_count, created_at, updated_at"
        )
        .eq("question_id", safeQuestion.id)
        .order("created_at", { ascending: true });

      if (answerError) throw answerError;

      const safeAnswers = (answerRows as AnswerRow[]) || [];
      setAnswers(safeAnswers);

      const { data: jobRow, error: jobError } = await supabase
        .from("job_posts")
        .select(`
          id,
          title,
          company_id,
          city,
          region,
          country,
          location_city,
          location_region,
          location_country,
          visibility,
          status,
          internal_only,
          expires_at,
          created_at
        `)
        .eq("id", safeQuestion.job_id)
        .maybeSingle();

      if (jobError) throw jobError;

      const safeJob = (jobRow as JobPostRow | null) || null;
      setJob(safeJob);

      if (safeJob?.company_id) {
        const { data: companyRow, error: companyError } = await supabase
          .from("companies")
          .select("id, name, code")
          .eq("id", safeJob.company_id)
          .maybeSingle();

        if (companyError) throw companyError;
        setCompany((companyRow as CompanyRow | null) || null);
      } else {
        setCompany(null);
      }

      const profileIds = Array.from(
        new Set(
          [safeQuestion.asked_by, ...safeAnswers.map((item) => item.answered_by)].filter(Boolean)
        )
      );

      if (profileIds.length > 0) {
  const { data: profileRows, error: profileRowsError } = await supabase
    .from("profiles")
    .select("id, full_name, avatar_url")
    .in("id", profileIds);

  if (profileRowsError) throw profileRowsError;

  const { data: photoRows, error: photoRowsError } = await supabase
    .from("photos")
    .select("user_id, image_path, position")
    .in("user_id", profileIds)
    .eq("position", 1);

  if (photoRowsError) throw photoRowsError;

  const { data: jobProfileRows, error: jobProfileRowsError } = await supabase
    .from("job_profiles")
    .select("id, user_id, full_name, preferred_job_title, profile_photo_path")
    .in("user_id", profileIds);

  if (jobProfileRowsError) throw jobProfileRowsError;

  const firstPhotoByUserId: Record<string, PhotoRow> = {};
  for (const row of (photoRows as PhotoRow[]) || []) {
    if (!firstPhotoByUserId[row.user_id]) {
      firstPhotoByUserId[row.user_id] = row;
    }
  }

  const jobProfileByUserId: Record<
    string,
    {
      id: string;
      user_id: string;
      full_name?: string | null;
      preferred_job_title?: string | null;
      profile_photo_path?: string | null;
    }
  > = {};

  for (const row of (jobProfileRows as any[]) || []) {
    if (row.user_id) {
      jobProfileByUserId[row.user_id] = row;
    }
  }

  const map: Record<string, ProfileMini> = {};

  for (const row of (profileRows as ProfileMini[]) || []) {
    const firstPhoto = firstPhotoByUserId[row.id];
    const jobProfile = jobProfileByUserId[row.id];

    const finalAvatar =
      firstPhoto?.image_path ||
      jobProfile?.profile_photo_path ||
      row.avatar_url ||
      null;

    let finalBucket: "avatars" | "job-profile-photos" = "avatars";

    if (firstPhoto?.image_path) {
      finalBucket = "job-profile-photos";
    } else if (jobProfile?.profile_photo_path) {
      finalBucket = "job-profile-photos";
    }

    map[row.id] = {
      id: row.id,
      full_name: jobProfile?.full_name || row.full_name || null,
      avatar_url: finalAvatar,
      avatar_bucket: finalBucket,
    };
  }

  for (const row of (jobProfileRows as any[]) || []) {
    if (!map[row.user_id]) {
      map[row.user_id] = {
        id: row.user_id,
        full_name: row.full_name || null,
        avatar_url: row.profile_photo_path || null,
        avatar_bucket: row.profile_photo_path ? "job-profile-photos" : "avatars",
      };
    }
  }

  setProfilesById(map);
} else {
  setProfilesById({});
}
    } catch (error: any) {
      console.error("qa detail load error:", error);
      setErrorText(error?.message || "Failed to load post.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [safeQuestionId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const handlePickMedia = useCallback(
    async (media: PickedMedia) => {
      try {
        if (!currentUserId) {
          Alert.alert("Error", "No logged in user found.");
          return;
        }

        if (!question?.id) {
          Alert.alert("Error", "No post found.");
          return;
        }

        setUploadingAttachment(true);

        const uploaded = await uploadPickedMediaToSupabase(
          media,
          currentUserId,
          question.id
        );

        setPendingAttachments((current) => [...current, uploaded]);
      } catch (error: any) {
        console.error("media upload error:", error);
        Alert.alert(
          "Upload failed",
          error?.message || JSON.stringify(error) || "Could not upload file."
        );
      } finally {
        setUploadingAttachment(false);
      }
    },
    [currentUserId, question?.id]
  );

  const submitAnswer = useCallback(
    async (answerText: string) => {
      try {
        const text = String(answerText || "").trim();

        if (!currentUserId) {
          Alert.alert("Error", "No logged in user found.");
          return;
        }

        if (!question?.id) {
          Alert.alert("Error", "No post found.");
          return;
        }

        if (!text && pendingAttachments.length === 0) {
          Alert.alert("Missing reply", "Please write your reply or attach a file first.");
          return;
        }

        setSavingAnswer(true);

        const payloadText = JSON.stringify({
          text,
          attachments: pendingAttachments,
        });

        const payload = {
          question_id: question.id,
          parent_answer_id: replyTargetId || null,
          answered_by: currentUserId,
          answer: payloadText,
          is_company_answer: false,
          is_best_answer: false,
        };

        const { error } = await supabase.from("job_question_answers").insert(payload);
        if (error) throw error;

        setComposerText("");
        setReplyTargetId(null);
        setPendingAttachments([]);
        await loadData();

        setTimeout(() => {
          scrollRef.current?.scrollToEnd({ animated: true });
        }, 150);
      } catch (error: any) {
        console.error("submit answer error:", error);
        Alert.alert("Failed", error?.message || "Could not post your reply.");
      } finally {
        setSavingAnswer(false);
      }
    },
    [currentUserId, question?.id, replyTargetId, pendingAttachments, loadData]
  );

  const answersByParentId = useMemo(() => {
    const map: Record<string, AnswerRow[]> = {};

    for (const item of answers) {
      const key = item.parent_answer_id || "root";
      if (!map[key]) map[key] = [];
      map[key].push(item);
    }

    return map;
  }, [answers]);

  const answerById = useMemo(() => {
    const map: Record<string, AnswerRow> = {};
    for (const item of answers) {
      map[item.id] = item;
    }
    return map;
  }, [answers]);

  const answererPeople = useMemo(() => {
    return Array.from(
      new Map(
        answers.map((answer) => {
          const profile = profilesById[answer.answered_by];
          const name = profile?.full_name || "User";
          return [
            answer.answered_by,
            {
              name,
              avatar_url: profile?.avatar_url || null,
              avatar_bucket: profile?.avatar_bucket || "avatars",
            },
          ];
        })
      ).values()
    );
  }, [answers, profilesById]);

  const replyTarget = replyTargetId ? answerById[replyTargetId] : null;
  const replyTargetName = replyTarget
    ? profilesById[replyTarget.answered_by]?.full_name || "User"
    : "";

  const toggleReplies = useCallback((answerId: string) => {
    setExpandedReplyIds((current) => ({
      ...current,
      [answerId]: !current[answerId],
    }));
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading post...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!question) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/job-seeker/qa");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Post not found</Text>
            <Text style={styles.errorText}>{errorText || "This post is no longer available."}</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const askerProfile = profilesById[question.asked_by];
  const askerName = askerProfile?.full_name || "User";
  const parsedQuestion = parseMessage(question.question);
  const rootReplies = answersByParentId["root"] || [];

  return (
    <SafeAreaView style={styles.safeArea}>
      <Modal
        visible={showLangModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLangModal(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowLangModal(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>Choose language</Text>

            <TextInput
              value={langSearch}
              onChangeText={setLangSearch}
              placeholder="Search language..."
              placeholderTextColor="#94a3b8"
              style={styles.modalInput}
            />
                        <View style={styles.customCodeRow}>
              <TextInput
                value={customLangCode}
                onChangeText={setCustomLangCode}
                placeholder="Custom code e.g. ss"
                placeholderTextColor="#94a3b8"
                autoCapitalize="none"
                style={[styles.modalInput, styles.customCodeInput]}
              />

              <Pressable
                style={styles.useCodeButton}
                onPress={() => chooseLanguage(customLangCode)}
              >
                <Text style={styles.useCodeButtonText}>Use</Text>
              </Pressable>
            </View>

            <ScrollView
              style={styles.languageList}
              showsVerticalScrollIndicator={false}
            >
              {filteredLanguages.map((item) => (
                <Pressable
                  key={item.code}
                  onPress={() => chooseLanguage(item.code)}
                  style={[
                    styles.languageItem,
                    targetLang === item.code && styles.languageItemActive,
                  ]}
                >
                  <Text style={styles.languageItemLabel}>{item.label}</Text>
                  <Text style={styles.languageItemCode}>{item.code}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={!!imageViewerUrl}
        transparent
        animationType="fade"
        onRequestClose={() => setImageViewerUrl(null)}
      >
        <Pressable style={styles.viewerOverlay} onPress={() => setImageViewerUrl(null)}>
          {imageViewerUrl ? (
            <Image source={{ uri: imageViewerUrl }} style={styles.viewerImage} resizeMode="contain" />
          ) : null}
        </Pressable>
      </Modal>

      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <View style={styles.flexOne}>
          <ScrollView
            ref={scrollRef}
            style={styles.flexOne}
            contentContainerStyle={styles.scrollContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Pressable
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace("/job-seeker/qa");
              }}
              style={styles.backButton}
            >
              <Text style={styles.backButtonText}>← Back</Text>
            </Pressable>

            <View style={styles.postCard}>
              <View style={styles.postTopRow}>
                <UserAvatar
                  name={askerName}
                  avatarUrl={askerProfile?.avatar_url}
                  avatarBucket={askerProfile?.avatar_bucket || "avatars"}
                  size={48}
                  radius={16}
                  textSize={18}
                />

                <View style={{ flex: 1 }}>
                  <View style={styles.postHeaderRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.postJobTitle}>{job?.title || "Job"}</Text>
                      <Text style={styles.postCompany}>
                        {company?.name || company?.code || "Company"}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.statusPill,
                        String(question.status || "open").toLowerCase() === "resolved"
                          ? styles.statusPillResolved
                          : styles.statusPillOpen,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          String(question.status || "open").toLowerCase() === "resolved"
                            ? styles.statusPillTextResolved
                            : styles.statusPillTextOpen,
                        ]}
                      >
                        {String(question.status || "open")}
                      </Text>
                    </View>
                  </View>

                  {!!parsedQuestion.text ? (
                    <Text style={styles.postQuestion}>{parsedQuestion.text}</Text>
                  ) : null}

                  {parsedQuestion.attachments.length > 0 ? (
                    <View style={styles.attachmentList}>
                      {parsedQuestion.attachments.map((attachment, idx) => (
                        <AttachmentPreview
                          key={`question-attachment-${idx}-${attachment.url}`}
                          attachment={attachment}
                          onPressImage={setImageViewerUrl}
                        />
                      ))}
                    </View>
                  ) : null}

                  {translatedMap[question.id] ? (
                    <View style={styles.translatedBubble}>
                      <Text style={styles.translatedLabel}>Translated</Text>
                      <Text style={styles.translatedText}>{translatedMap[question.id]}</Text>
                    </View>
                  ) : null}

                  {!!question.details ? (
                    <Text style={styles.postDetails}>{question.details}</Text>
                  ) : null}

                  <Text style={styles.postMetaLocation}>
                    {[getPostCity(job), getPostCountry(job)].filter(Boolean).join(", ") || "Location"}
                  </Text>

                  <View style={styles.metaRow}>
                    <Text style={styles.metaText}>By {askerName}</Text>
                    <Text style={styles.dotText}>•</Text>
                    <Text style={styles.metaText}>{answers.length} answers</Text>
                    <Text style={styles.dotText}>•</Text>
                    <Text style={styles.metaText}>{formatDate(question.created_at)}</Text>
                  </View>

                  <View style={styles.postActionRow}>
                    <Pressable
                      onPress={() =>
                        handleTranslateMessage(question.id, parsedQuestion.text || question.question)
                      }
                      style={styles.messageActionPill}
                    >
                      <Text style={styles.messageActionPillText}>
                        {translatingId === question.id ? "..." : "T"}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => setReplyTargetId(null)}
                      style={[
                        styles.messageActionPill,
                        !replyTargetId && styles.messageActionPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.messageActionPillText,
                          !replyTargetId && styles.messageActionPillTextActive,
                        ]}
                      >
                        Reply post
                      </Text>
                    </Pressable>
                  </View>

                  {answererPeople.length > 0 ? (
                    <View style={styles.answerPreviewRow}>
                      <AvatarStack people={answererPeople} />
                    </View>
                  ) : null}
                </View>
              </View>

              {!!errorText ? (
                <View style={styles.errorBoxInline}>
                  <Text style={styles.errorTitle}>Error</Text>
                  <Text style={styles.errorText}>{errorText}</Text>
                </View>
              ) : null}

              <View style={styles.repliesInsidePostWrap}>
                <View style={styles.replySectionTop}>
                  <Text style={styles.replySectionTitle}>Replies</Text>

                  <Pressable
                    onPress={() => setShowLangModal(true)}
                    style={styles.langButton}
                  >
                    <Text style={styles.langButtonText}>{targetLangLabel}</Text>
                  </Pressable>
                </View>

                {rootReplies.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptyText}>No replies yet.</Text>
                  </View>
                ) : (
                  <View style={styles.answerList}>
                    {rootReplies.map((answer) => (
                      <ThreadNode
                        key={answer.id}
                        answer={answer}
                        profilesById={profilesById}
                        answersByParentId={answersByParentId}
                        translatedMap={translatedMap}
                        translatingId={translatingId}
                        replyTargetId={replyTargetId}
                        expandedReplyIds={expandedReplyIds}
                        onTranslate={handleTranslateMessage}
                        onReply={setReplyTargetId}
                        onToggleReplies={toggleReplies}
                        onPressImage={setImageViewerUrl}
                      />
                    ))}
                  </View>
                )}
              </View>
            </View>
          </ScrollView>

          <View style={styles.fixedComposerWrap}>
            <View style={styles.fixedComposerCard}>
              <View style={styles.fixedComposerTopRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fixedComposerTitle}>
                    {replyTargetId ? "Replying" : "Reply Station"}
                  </Text>
                  <Text style={styles.fixedComposerJobText} numberOfLines={1}>
                    {replyTargetId ? `to ${replyTargetName}` : job?.title || "Post"}
                  </Text>
                </View>

                {replyTargetId ? (
                  <Pressable
                    onPress={() => setReplyTargetId(null)}
                    style={styles.cancelReplyButton}
                  >
                    <Text style={styles.cancelReplyButtonText}>✕</Text>
                  </Pressable>
                ) : null}
              </View>

              {uploadingAttachment ? (
                <Text style={styles.uploadingText}>Uploading attachment...</Text>
              ) : null}
                            {pendingAttachments.length > 0 ? (
                <View style={styles.pendingAttachmentsWrap}>
                  {pendingAttachments.map((attachment, index) => (
                    <View
                      key={`${attachment.url}-${index}`}
                      style={styles.pendingAttachmentCard}
                    >
                      <AttachmentPreview
                        attachment={attachment}
                        onPressImage={setImageViewerUrl}
                      />
                      <Pressable
                        onPress={() =>
                          setPendingAttachments((current) =>
                            current.filter((_, i) => i !== index)
                          )
                        }
                        style={styles.removeAttachmentButton}
                      >
                        <Text style={styles.removeAttachmentButtonText}>Remove</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : null}

              <ConversationHelper
                originalValue={composerText}
                onOriginalChange={setComposerText}
                originalPlaceholder={
                  replyTargetId ? `Reply to ${replyTargetName}...` : "Original text..."
                }
                translatedPlaceholder="T-text..."
                disabled={savingAnswer || uploadingAttachment}
                showTopControls
                initialTargetLang={targetLang}
                onPickMedia={handlePickMedia}
                onSendOriginal={(text) => submitAnswer(text)}
                onSendTranslation={(text) => submitAnswer(text)}
              />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 180,
  },
  centerBox: {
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

  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },

  postCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 22,
    padding: 16,
    marginBottom: 14,
  },
  postTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  uploadingText: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 8,
  },

  pendingAttachmentsWrap: {
    gap: 8,
    marginBottom: 10,
  },

  pendingAttachmentCard: {
    gap: 6,
  },

  removeAttachmentButton: {
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },

  removeAttachmentButtonText: {
    color: "#b91c1c",
    fontWeight: "800",
    fontSize: 11,
  },

  postHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 8,
  },
  postJobTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 18,
    marginBottom: 2,
  },
  postCompany: {
    color: "#3556a8",
    fontWeight: "700",
    fontSize: 12,
  },
  postQuestion: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 18,
    lineHeight: 26,
    marginBottom: 8,
  },
  postDetails: {
    color: "#475569",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
    marginBottom: 8,
  },
  postMetaLocation: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 8,
  },

  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPillOpen: {
    backgroundColor: "#eef4ff",
    borderColor: "#c9dcff",
  },
  statusPillResolved: {
    backgroundColor: "#ecfdf5",
    borderColor: "#86efac",
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  statusPillTextOpen: {
    color: "#23408e",
  },
  statusPillTextResolved: {
    color: "#166534",
  },

  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  metaText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
  },
  dotText: {
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: "700",
  },

  postActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },

  answerPreviewRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  avatarStackWrap: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarStackItem: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarStackImage: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#ffffff",
  },
  avatarStackText: {
    color: "#23408e",
    fontWeight: "900",
    fontSize: 11,
  },

  repliesInsidePostWrap: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#e5efff",
  },
  replySectionTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 10,
  },
  replySectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
  },
  langButton: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  langButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 12,
  },

  answerList: {
    gap: 10,
  },
  threadNodeWrap: {
    gap: 8,
  },
  answerCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 16,
    padding: 12,
  },
  answerTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  answerNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
    flexWrap: "wrap",
  },
  answerName: {
    color: "#111827",
    fontWeight: "800",
    fontSize: 13,
  },
  companyAnswerPill: {
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  companyAnswerPillText: {
    color: "#23408e",
    fontWeight: "900",
    fontSize: 10,
  },
  answerText: {
    color: "#334155",
    fontWeight: "600",
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 6,
  },
  answerMeta: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "600",
  },

  answerActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
    flexWrap: "wrap",
  },
  messageActionPill: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  messageActionPillActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  messageActionPillText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 11,
  },
  messageActionPillTextActive: {
    color: "#ffffff",
  },

  translatedBubble: {
    marginBottom: 8,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 12,
    padding: 10,
  },
  translatedLabel: {
    color: "#3556a8",
    fontSize: 10,
    fontWeight: "900",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  translatedText: {
    color: "#334155",
    fontWeight: "600",
    fontSize: 12,
    lineHeight: 18,
  },

  childRepliesWrap: {
    marginTop: 10,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: "#dbe7ff",
    gap: 8,
  },

  attachmentList: {
    gap: 8,
    marginBottom: 8,
  },
  attachmentCard: {
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    backgroundColor: "#f8fbff",
    padding: 10,
    overflow: "hidden",
  },
  attachmentImage: {
    width: "100%",
    height: 190,
    borderRadius: 10,
    backgroundColor: "#e5e7eb",
  },
  attachmentHint: {
    marginTop: 8,
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
  },
  videoPressWrap: {
    position: "relative",
  },
  inlineVideo: {
    width: "100%",
    height: 220,
    borderRadius: 10,
    backgroundColor: "#000000",
  },
  videoOverlay: {
    position: "absolute",
    inset: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  videoOverlayIcon: {
    fontSize: 34,
    color: "#ffffff",
    fontWeight: "900",
    backgroundColor: "rgba(0,0,0,0.28)",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    overflow: "hidden",
  },
    videoButtonsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  videoActionButton: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  videoActionButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 12,
  },

  documentIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 12,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  documentIconText: {
    color: "#23408e",
    fontWeight: "900",
    fontSize: 12,
  },
  attachmentTitle: {
    color: "#111827",
    fontWeight: "800",
    fontSize: 13,
    marginBottom: 4,
  },
  attachmentUrl: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "600",
  },

  localFileWarning: {
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#fdba74",
    borderRadius: 10,
    padding: 8,
    marginBottom: 8,
  },
  localFileWarningText: {
    color: "#9a3412",
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "700",
  },

  viewerOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  viewerImage: {
    width: "100%",
    height: "85%",
  },

  fixedComposerWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 10,
    paddingBottom: 6,
    backgroundColor: "transparent",
  },
  fixedComposerCard: {
    backgroundColor: "rgba(200,255,255,0.08)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    padding: 12,
  },
  fixedComposerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 8,
  },
  fixedComposerTitle: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
  },
  fixedComposerJobText: {
    color: "#64748b",
    fontWeight: "700",
    fontSize: 12,
    marginTop: 2,
  },
  cancelReplyButton: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelReplyButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 13,
  },

  emptyCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 16,
    padding: 14,
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    fontSize: 13,
    fontWeight: "600",
  },

  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  errorBoxInline: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 12,
    marginTop: 14,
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

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "center",
    padding: 18,
  },
  modalCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    maxHeight: "80%",
    padding: 14,
  },
  modalTitle: {
    color: "#081534",
    fontSize: 18,
    fontWeight: "900",
  },
  modalInput: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#111827",
  },
  customCodeRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 10,
  },
  customCodeInput: {
    flex: 1,
    marginTop: 0,
  },
  useCodeButton: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  useCodeButtonText: {
    color: "#ffffff",
    fontWeight: "900",
  },
  languageList: {
    marginTop: 12,
  },
  languageItem: {
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 10,
    backgroundColor: "#ffffff",
  },
  languageItemActive: {
    backgroundColor: "rgba(230,240,255,0.72)",
    borderColor: "#7ea6ff",
  },
  languageItemLabel: {
    color: "#111827",
    fontWeight: "800",
  },
  languageItemCode: {
    color: "#64748b",
    marginTop: 2,
  },
});