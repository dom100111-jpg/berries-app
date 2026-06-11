import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import * as VideoThumbnails from "expo-video-thumbnails";
import * as FileSystemLegacy from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { useVideoPlayer, VideoView } from "expo-video";
import { Audio } from "expo-av";
import { supabase } from "../../../../src/lib/supabase";
import ConversationHelper, {
  PickedMedia,
} from "../../../../src/components/ConversationHelper";

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

type ProfileRow = {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
};

type ReportingLineRow = {
  id: string;
  company_id: string;
  employee_user_id: string;
  manager_user_id: string;
  relationship_type?: "direct" | "dotted" | "project" | "acting" | "escalation" | null;
  is_active?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ConversationRow = {
  id: string;
  company_id: string;
  conversation_type: string;
  title?: string | null;
  description?: string | null;
  manager_user_id?: string | null;
  employee_user_id?: string | null;
  unit_id?: string | null;
  reporting_line_id?: string | null;
  is_locked?: boolean | null;
  is_archived?: boolean | null;
  allow_member_post?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type MembershipRow = {
  membership_id: string;
  conversation_id: string;
  company_id: string;
  user_id: string;
  can_post?: boolean | null;
  can_manage?: boolean | null;
  is_muted?: boolean | null;
  is_active?: boolean | null;
  title?: string | null;
  description?: string | null;
  manager_user_id?: string | null;
  employee_user_id?: string | null;
  is_locked?: boolean | null;
  is_archived?: boolean | null;
  allow_member_post?: boolean | null;
};

type MessageRow = {
  id: string;
  conversation_id: string;
  company_id: string;
  sender_user_id: string;
  sender_company_member_id?: string | null;
  parent_message_id?: string | null;
  message_kind?: string | null;
  body?: string | null;
  is_edited?: boolean | null;
  is_deleted?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type AttachmentRow = {
  id: string;
  message_id: string;
  conversation_id: string;
  company_id: string;
  attachment_kind?: string | null;
  file_name?: string | null;
  mime_type?: string | null;
  file_size_bytes?: number | null;
  storage_bucket?: string | null;
  storage_path?: string | null;
  public_url?: string | null;
  created_at?: string | null;
};

type MessageWithAttachment = MessageRow & {
  attachment?: AttachmentRow | null;
};

type BubbleProps = {
  mine: boolean;
  senderName: string;
  senderAvatarUrl?: string | null;
  initials: string;
  body?: string | null;
  attachment?: AttachmentRow | null;
  messageKind?: string | null;
  createdAt?: string | null;
  translatedText?: string;
  translating?: boolean;
  onTranslate?: () => void;
  canTranslate?: boolean;
  onReply?: () => void;
  onLongCopy?: () => void;
  repliedPreview?: string;
};

const LANGUAGE_OPTIONS = [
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

function formatTime(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDay(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString();
}

function sameDay(a?: string | null, b?: string | null) {
  if (!a || !b) return false;
  return formatDay(a) === formatDay(b);
}

function formatRelationship(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  if (!safe) return "Reporting";
  return safe.charAt(0).toUpperCase() + safe.slice(1);
}

function getInitials(name?: string | null) {
  const safe = String(name || "").trim();
  if (!safe) return "RL";

  const parts = safe.split(" ").filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

function formatFileSize(value?: number | null) {
  if (!value || value <= 0) return "";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function getPublicAvatarUrl(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return "";

  if (safe.startsWith("http://") || safe.startsWith("https://")) {
    return safe;
  }

  const cleanPath = safe.replace(/^\/+/, "");
  const { data } = supabase.storage.from("avatars").getPublicUrl(cleanPath);
  return data?.publicUrl || "";
}

function DateDivider({ label }: { label: string }) {
  return (
    <View style={styles.dateDividerWrap}>
      <View style={styles.dateDividerLine} />
      <Text style={styles.dateDividerText}>{label}</Text>
      <View style={styles.dateDividerLine} />
    </View>
  );
}

function useResolvedAttachmentUrl(attachment?: AttachmentRow | null) {
  const [uri, setUri] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let mounted = true;

    (async () => {
      if (!attachment) {
        if (mounted) setUri("");
        return;
      }

      setLoading(true);
      try {
        const next = await resolveAttachmentUrl(attachment);
        if (mounted) setUri(next || "");
      } catch (error) {
        console.log("RESOLVED URL ERROR", error);
        if (mounted) setUri("");
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [attachment]);

  return { uri, loading };
}

async function resolveAttachmentUrl(attachment?: AttachmentRow | null) {
  if (!attachment) return "";

  const savedUrl = String(attachment.public_url || "").trim();
  if (savedUrl) return savedUrl;

  const bucket = String(attachment.storage_bucket || "").trim();
  const path = String(attachment.storage_path || "").trim();

  if (!bucket || !path) return "";

  try {
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return data?.publicUrl || "";
  } catch (error) {
    console.log("RESOLVE URL ERROR", error);
    return "";
  }
}

async function switchToPlaybackMode() {
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    });
  } catch (error) {
    console.log("AUDIO PLAYBACK MODE ERROR", error);
  }
}

async function downloadAttachmentToLocalFile(
  attachment?: AttachmentRow | null,
  preferredExt?: string
) {
  try {
    const remoteUrl = await resolveAttachmentUrl(attachment);
    if (!remoteUrl) {
      console.log("DOWNLOAD FIX: no remote url", attachment);
      return "";
    }

    const rawName = String(attachment?.file_name || "").trim();
    const safeName =
      rawName || `media-${Date.now()}.${preferredExt || "bin"}`;
    const cleanName = safeName.replace(/[^\w.\-]+/g, "_");

    const baseDir =
      FileSystemLegacy.cacheDirectory || FileSystemLegacy.documentDirectory || "";

    if (!baseDir) {
      console.log("DOWNLOAD FIX: no cache/document dir");
      return "";
    }

    const targetPath = `${baseDir}${Date.now()}-${cleanName}`;

    console.log("DOWNLOAD FIX START", {
      remoteUrl,
      targetPath,
      file_name: attachment?.file_name,
      mime_type: attachment?.mime_type,
    });

    const result = await FileSystemLegacy.downloadAsync(remoteUrl, targetPath);

    console.log("DOWNLOAD FIX RESULT", result);

    if (!result?.uri) {
      console.log("DOWNLOAD FIX: missing local uri");
      return "";
    }

    console.log("SAVED CLEAN FILE", result.uri);
    return result.uri;
  } catch (err) {
    console.log("DOWNLOAD FIX ERROR", err);
    return "";
  }
}

function isImageAttachment(messageKind?: string | null, attachment?: AttachmentRow | null) {
  const kind = String(messageKind || "").trim().toLowerCase();
  const mime = String(attachment?.mime_type || "").trim().toLowerCase();
  const attachmentKind = String(attachment?.attachment_kind || "").trim().toLowerCase();

  return kind === "image" || attachmentKind === "photo" || mime.startsWith("image/");
}

function isVideoAttachment(messageKind?: string | null, attachment?: AttachmentRow | null) {
  const kind = String(messageKind || "").trim().toLowerCase();
  const mime = String(attachment?.mime_type || "").trim().toLowerCase();
  const attachmentKind = String(attachment?.attachment_kind || "").trim().toLowerCase();

  return kind === "video" || attachmentKind === "video" || mime.startsWith("video/");
}

function isAudioAttachment(messageKind?: string | null, attachment?: AttachmentRow | null) {
  const kind = String(messageKind || "").trim().toLowerCase();
  const mime = String(attachment?.mime_type || "").trim().toLowerCase();
  const attachmentKind = String(attachment?.attachment_kind || "").trim().toLowerCase();

  return kind === "audio" || attachmentKind === "audio" || mime.startsWith("audio/");
}
function ImageAttachmentView({
  attachment,
  mine,
}: {
  attachment?: AttachmentRow | null;
  mine: boolean;
}) {
  const { uri, loading } = useResolvedAttachmentUrl(attachment);
  const [viewerOpen, setViewerOpen] = useState(false);

  if (loading) {
    return (
      <View
        style={[
          styles.imageAttachment,
          mine && styles.imageAttachmentMine,
          styles.mediaLoadingBox,
        ]}
      >
        <ActivityIndicator color="#3556a8" />
      </View>
    );
  }

  if (!uri) {
    return (
      <View
        style={[
          styles.imageAttachment,
          mine && styles.imageAttachmentMine,
          styles.mediaErrorBox,
        ]}
      >
        <Text style={styles.mediaErrorText}>Image unavailable</Text>
      </View>
    );
  }

  return (
    <>
      <Pressable onPress={() => setViewerOpen(true)}>
        <Image
          source={{ uri }}
          style={[styles.imageAttachment, mine && styles.imageAttachmentMine]}
          resizeMode="cover"
          onLoad={() => console.log("IMAGE REMOTE LOAD OK", uri)}
          onError={(e) => console.log("IMAGE REMOTE LOAD ERROR", uri, e.nativeEvent)}
        />
      </Pressable>

      <Modal
        visible={viewerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerOpen(false)}
      >
        <Pressable style={styles.viewerOverlay} onPress={() => setViewerOpen(false)}>
          <Image
            source={{ uri }}
            style={styles.viewerImage}
            resizeMode="contain"
            onLoad={() => console.log("IMAGE FULL REMOTE LOAD OK", uri)}
            onError={(e) => console.log("IMAGE FULL REMOTE LOAD ERROR", uri, e.nativeEvent)}
          />
        </Pressable>
      </Modal>
    </>
  );
}

function VideoAttachmentView({
  attachment,
  mine,
}: {
  attachment?: AttachmentRow | null;
  mine: boolean;
}) {
  const { uri, loading } = useResolvedAttachmentUrl(attachment);
  const [playingInline, setPlayingInline] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [thumbnailUri, setThumbnailUri] = useState("");

  useEffect(() => {
    let mounted = true;

    (async () => {
      if (!uri) {
        if (mounted) setThumbnailUri("");
        return;
      }

      try {
        const { uri: thumb } = await VideoThumbnails.getThumbnailAsync(uri, {
          time: 500,
        });
        if (mounted) setThumbnailUri(thumb);
        console.log("VIDEO THUMB OK", thumb);
      } catch (error) {
        console.log("VIDEO THUMB ERROR", error);
        if (mounted) setThumbnailUri("");
      }
    })();

    return () => {
      mounted = false;
    };
  }, [uri]);

  const inlinePlayer = useVideoPlayer(uri || null, (player) => {
    player.pause();
  });

  const fullPlayer = useVideoPlayer(uri || null, (player) => {
    player.pause();
  });

  const handleInlinePlay = async () => {
    try {
      if (!uri) {
        Alert.alert("Video unavailable", "This video could not be opened.");
        return;
      }

      if (playingInline) {
        inlinePlayer.pause();
        setPlayingInline(false);
        await switchToPlaybackMode();
      } else {
        inlinePlayer.play();
        setPlayingInline(true);
      }
    } catch (error: any) {
      console.log("VIDEO PLAY ERROR", error);
      Alert.alert("Video failed", error?.message || "Could not play video.");
    }
  };

  if (loading) {
    return (
      <View
        style={[
          styles.videoAttachmentWrap,
          mine && styles.videoAttachmentWrapMine,
          styles.mediaLoadingBox,
        ]}
      >
        <ActivityIndicator color="#3556a8" />
      </View>
    );
  }

  if (!uri) {
    return (
      <View
        style={[
          styles.videoAttachmentWrap,
          mine && styles.videoAttachmentWrapMine,
          styles.mediaErrorBox,
        ]}
      >
        <Text style={styles.mediaErrorText}>Video unavailable</Text>
      </View>
    );
  }

  return (
    <>
      <View style={[styles.videoAttachmentWrap, mine && styles.videoAttachmentWrapMine]}>
        {playingInline ? (
          <VideoView
            player={inlinePlayer}
            style={styles.videoAttachment}
            nativeControls
            contentFit="contain"
          />
        ) : thumbnailUri ? (
          <Pressable onPress={handleInlinePlay} style={{ flex: 1 }}>
            <Image
              source={{ uri: thumbnailUri }}
              style={styles.videoAttachment}
              resizeMode="cover"
            />
          </Pressable>
        ) : (
          <Pressable
            onPress={handleInlinePlay}
            style={[styles.videoAttachment, styles.mediaErrorBox]}
          >
            <Text style={styles.mediaErrorText}>Tap to play video</Text>
          </Pressable>
        )}

        <Pressable style={styles.videoPlayBadge} onPress={handleInlinePlay}>
          <Text style={styles.videoPlayBadgeText}>{playingInline ? "❚❚" : "▶"}</Text>
        </Pressable>

        <Pressable
          onPress={() => setFullscreenOpen(true)}
          style={styles.videoFullscreenBadge}
        >
          <Text style={styles.videoFullscreenBadgeText}>⛶</Text>
        </Pressable>
      </View>

      <Modal
        visible={fullscreenOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFullscreenOpen(false)}
      >
        <View style={styles.viewerOverlay}>
          <Pressable
            style={styles.fullscreenCloseButton}
            onPress={() => setFullscreenOpen(false)}
          >
            <Text style={styles.fullscreenCloseButtonText}>✕</Text>
          </Pressable>

          <VideoView
            player={fullPlayer}
            style={styles.fullscreenVideo}
            nativeControls
            contentFit="contain"
          />
        </View>
      </Modal>
    </>
  );
}

function AudioAttachmentView({
  attachment,
  mine,
}: {
  attachment?: AttachmentRow | null;
  mine: boolean;
}) {
  const { uri, loading } = useResolvedAttachmentUrl(attachment);
  const [playing, setPlaying] = useState(false);
  const soundRef = useRef<Audio.Sound | null>(null);
  const fileName = attachment?.file_name || "Voice note";

  useEffect(() => {
    return () => {
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
    };
  }, []);

  const togglePlayback = async () => {
    try {
      if (!uri) {
        Alert.alert("Audio unavailable", "This audio could not be opened.");
        return;
      }

      await switchToPlaybackMode();

      if (playing) {
        if (soundRef.current) {
          await soundRef.current.pauseAsync();
        }
        setPlaying(false);
        return;
      }

      if (!soundRef.current) {
        const created = await Audio.Sound.createAsync(
          { uri },
          { shouldPlay: false, isMuted: false }
        );

        soundRef.current = created.sound;

        soundRef.current.setOnPlaybackStatusUpdate((status: any) => {
          if (status?.didJustFinish) {
            setPlaying(false);
            soundRef.current?.setPositionAsync(0).catch(() => {});
          }
        });
      }

      await soundRef.current.playAsync();
      setPlaying(true);
    } catch (error: any) {
      console.log("AUDIO PLAY ERROR", error);
      Alert.alert("Audio failed", error?.message || "Could not play audio.");
      setPlaying(false);
    }
  };

  if (loading) {
    return (
      <View
        style={[
          styles.audioAttachmentWrap,
          mine && styles.audioAttachmentWrapMine,
          styles.mediaLoadingBoxSmall,
        ]}
      >
        <ActivityIndicator color="#3556a8" />
      </View>
    );
  }

  if (!uri) {
    return (
      <View style={[styles.audioAttachmentWrap, mine && styles.audioAttachmentWrapMine]}>
        <View style={styles.audioPlayCircle}>
          <Text style={styles.audioPlayCircleText}>!</Text>
        </View>

        <View style={{ flex: 1 }}>
          <Text
            numberOfLines={1}
            style={[styles.audioAttachmentTitle, mine && styles.audioAttachmentTitleMine]}
          >
            {fileName}
          </Text>
          <Text style={[styles.audioAttachmentSubtitle, mine && styles.audioAttachmentSubtitleMine]}>
            Audio unavailable
          </Text>
        </View>
      </View>
    );
  }

  return (
    <Pressable
      onPress={togglePlayback}
      style={[styles.audioAttachmentWrap, mine && styles.audioAttachmentWrapMine]}
    >
      <View style={styles.audioPlayCircle}>
        <Text style={styles.audioPlayCircleText}>{playing ? "❚❚" : "▶"}</Text>
      </View>

      <View style={{ flex: 1 }}>
        <Text
          numberOfLines={1}
          style={[styles.audioAttachmentTitle, mine && styles.audioAttachmentTitleMine]}
        >
          {fileName}
        </Text>
        <Text style={[styles.audioAttachmentSubtitle, mine && styles.audioAttachmentSubtitleMine]}>
          Tap to {playing ? "pause" : "play"}
        </Text>
      </View>
    </Pressable>
  );
}

function Bubble({
  mine,
  senderName,
  senderAvatarUrl,
  initials,
  body,
  attachment,
  messageKind,
  createdAt,
  translatedText,
  translating,
  onTranslate,
  canTranslate,
  onReply,
  onLongCopy,
  repliedPreview,
}: BubbleProps) {
  const hasBody = !!String(body || "").trim();
  const hasAttachment = !!attachment;
  const hasTranslatedText = !!String(translatedText || "").trim();

  const translateX = useRef(new Animated.Value(0)).current;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => {
          return Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy);
        },
        onPanResponderMove: (_, gesture) => {
          const nextX = mine
            ? Math.min(0, Math.max(-72, gesture.dx))
            : Math.max(0, Math.min(72, gesture.dx));
          translateX.setValue(nextX);
        },
        onPanResponderRelease: (_, gesture) => {
          const shouldReply = mine ? gesture.dx < -56 : gesture.dx > 56;

          if (shouldReply) {
            onReply?.();
          }

          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 6,
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [mine, onReply, translateX]
  );

  return (
    <View style={[styles.messageRow, mine ? styles.messageRowMine : styles.messageRowOther]}>
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.swipeWrap,
          { transform: [{ translateX }] },
          mine ? styles.swipeWrapMine : styles.swipeWrapOther,
        ]}
      >
        {!mine ? (
          senderAvatarUrl ? (
            <Image source={{ uri: senderAvatarUrl }} style={styles.avatarMiniImage} />
          ) : (
            <View style={styles.avatarMini}>
              <Text style={styles.avatarMiniText}>{initials}</Text>
            </View>
          )
        ) : null}

        <View style={[styles.messageWrap, mine ? styles.messageWrapMine : styles.messageWrapOther]}>
          {!mine ? (
            <View style={styles.announcementSenderRow}>
              <View style={styles.announcementMicBadge}>
                <Text style={styles.announcementMicBadgeText}>🎤</Text>
              </View>
              <Text style={styles.senderName}>{senderName}</Text>
            </View>
          ) : null}

          <Pressable onLongPress={onLongCopy} delayLongPress={260}>
            <View
              style={[
                styles.bubble,
                mine ? styles.bubbleMine : styles.announcementBubbleOther,
              ]}
            >
              {!!repliedPreview && (
                <View style={[styles.replyPreviewBox, mine && styles.replyPreviewBoxMine]}>
                  <Text numberOfLines={1} style={styles.replyPreviewText}>
                    {repliedPreview}
                  </Text>
                </View>
              )}

              {hasBody && (
                <Text style={[styles.bodyText, mine && styles.bodyTextMine]}>{body}</Text>
              )}

              {hasAttachment && (
                <>
                  {isImageAttachment(messageKind, attachment) ? (
                    <ImageAttachmentView attachment={attachment} mine={mine} />
                  ) : isVideoAttachment(messageKind, attachment) ? (
                    <VideoAttachmentView attachment={attachment} mine={mine} />
                  ) : isAudioAttachment(messageKind, attachment) ? (
                    <AudioAttachmentView attachment={attachment} mine={mine} />
                  ) : (
                    <Pressable
                      onPress={async () => {
                        try {
                          const localUri = await downloadAttachmentToLocalFile(
                            attachment,
                            "pdf"
                          );

                          if (localUri) {
                            await Linking.openURL(localUri);
                            return;
                          }

                          const remoteUri = await resolveAttachmentUrl(attachment);
                          if (!remoteUri) {
                            Alert.alert("Attachment unavailable");
                            return;
                          }

                          await Linking.openURL(remoteUri);
                        } catch (error) {
                          console.log("FILE OPEN ERROR", error);
                        }
                      }}
                      style={styles.attachmentChip}
                    >
                      <Text style={styles.attachmentText}>
                        📎 {attachment?.file_name || "Attachment"}
                      </Text>
                    </Pressable>
                  )}
                </>
              )}

              {hasTranslatedText && (
                <View style={styles.translationBox}>
                  <Text style={styles.translationText}>{translatedText}</Text>
                </View>
              )}
            </View>
          </Pressable>

          <View style={styles.metaRow}>
            {canTranslate && (
              <Pressable onPress={onTranslate} style={styles.translateButton}>
                <Text style={styles.translateButtonText}>
                  {translating ? "..." : "T"}
                </Text>
              </Pressable>
            )}

            <Text style={styles.timeText}>{formatTime(createdAt)}</Text>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}
export default function ConversationChatScreen() {
  const params = useLocalSearchParams<{
    conversationId?: string | string[];
  }>();

  const passedConversationId = Array.isArray(params.conversationId)
    ? params.conversationId[0]
    : params.conversationId;

  const listRef = useRef<FlatList<any> | null>(null);
  const channelRef = useRef<any>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [currentUserId, setCurrentUserId] = useState("");
  const [conversationId] = useState(passedConversationId || "");
  const [conversation, setConversation] = useState<ConversationRow | null>(null);
  const [membership, setMembership] = useState<MembershipRow | null>(null);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [messages, setMessages] = useState<MessageWithAttachment[]>([]);

  const [originalText, setOriginalText] = useState("");
  const [translatedText, setTranslatedText] = useState("");

  const [targetLang, setTargetLang] = useState("en");
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [messageTranslations, setMessageTranslations] = useState<Record<string, string>>({});
  const [translatingMessageId, setTranslatingMessageId] = useState("");
  const [replyingTo, setReplyingTo] = useState<MessageWithAttachment | null>(null);

  const canPost = useMemo(() => {
    if (conversation?.is_locked) return false;
    if (conversation?.is_archived) return false;
    if (membership?.is_active === false) return false;

    // Announcement screen:
    // only managers/admins who can manage can post announcements
    if (membership?.can_manage !== true) return false;

    return true;
  }, [
    conversation?.is_locked,
    conversation?.is_archived,
    membership?.is_active,
    membership?.can_manage,
  ]);

  const loadMessages = useCallback(
    async (activeConversationId: string, companyId: string) => {
      if (!activeConversationId) return;

      const { data: messageRows, error: messageError } = await supabase
        .from("work_messages")
        .select(
          "id, conversation_id, company_id, sender_user_id, sender_company_member_id, parent_message_id, message_kind, body, is_edited, is_deleted, created_at, updated_at"
        )
        .eq("conversation_id", activeConversationId)
        .eq("company_id", companyId)
        .order("created_at", { ascending: true });

      if (messageError) throw messageError;

      const safeMessages = (messageRows as MessageRow[]) || [];
      const messageIds = safeMessages.map((item) => item.id);

      const attachmentsByMessageId: Record<string, AttachmentRow> = {};

      if (messageIds.length > 0) {
        const { data: attachmentRows, error: attachmentError } = await supabase
          .from("work_message_attachments")
          .select(
            "id, message_id, conversation_id, company_id, attachment_kind, file_name, mime_type, file_size_bytes, storage_bucket, storage_path, public_url, created_at"
          )
          .in("message_id", messageIds)
          .eq("conversation_id", activeConversationId);

        if (attachmentError) throw attachmentError;

        for (const row of (attachmentRows as AttachmentRow[]) || []) {
          if (!attachmentsByMessageId[row.message_id]) {
            attachmentsByMessageId[row.message_id] = row;
          }
        }
      }

      const merged: MessageWithAttachment[] = safeMessages.map((msg) => ({
        ...msg,
        attachment: attachmentsByMessageId[msg.id] || null,
      }));

      setMessages(merged);

      const senderIds = Array.from(
        new Set(
          safeMessages
            .map((item) => String(item.sender_user_id || "").trim())
            .filter(Boolean)
        )
      ) as string[];

      if (senderIds.length > 0) {
        const { data: senderProfiles, error: senderProfilesError } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", senderIds);

        if (senderProfilesError) throw senderProfilesError;

        setProfilesById((prev) => {
          const next = { ...prev };
          for (const row of (senderProfiles as ProfileRow[]) || []) {
            next[row.id] = row;
          }
          return next;
        });
      }
    },
    []
  );

  const loadConversation = useCallback(async () => {
    try {
      setErrorText("");

      if (!conversationId) {
        setErrorText("Missing conversation id.");
        setLoading(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      const { data: memberRow, error: memberError } = await supabase
        .from("work_conversation_current_memberships")
        .select("*")
        .eq("conversation_id", conversationId)
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;

      const safeMembership = (memberRow as MembershipRow | null) || null;
      if (!safeMembership) {
        setErrorText("You do not belong to this conversation.");
        setLoading(false);
        return;
      }

      setMembership(safeMembership);

      const { data: convoRow, error: convoError } = await supabase
        .from("work_conversations")
        .select("*")
        .eq("id", conversationId)
        .limit(1)
        .maybeSingle();

      if (convoError) throw convoError;

      const safeConversation = (convoRow as ConversationRow | null) || null;
      setConversation(safeConversation);

      const peopleIds = Array.from(
        new Set(
          [
            safeMembership.manager_user_id,
            safeMembership.employee_user_id,
            safeConversation?.manager_user_id,
            safeConversation?.employee_user_id,
            user.id,
          ].filter(Boolean)
        )
      ) as string[];

      if (peopleIds.length > 0) {
        const { data: profileRows, error: profileError } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", peopleIds);

        if (profileError) throw profileError;

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) || []) {
          map[row.id] = row;
        }
        setProfilesById((prev) => ({ ...prev, ...map }));
      } else {
        setProfilesById({});
      }

      await loadMessages(conversationId, safeMembership.company_id);
    } catch (error: any) {
      console.error("conversation load error:", error);
      setErrorText(error?.message || "Failed to load conversation.");
    } finally {
      setLoading(false);
    }
  }, [conversationId, loadMessages]);

  useEffect(() => {
    loadConversation();
  }, [loadConversation]);

  useEffect(() => {
    return () => {
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!conversationId || !membership?.company_id) return;

    const channel = supabase
      .channel(`conversation-messages-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "work_messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        async () => {
          try {
            await loadMessages(conversationId, membership.company_id);
          } catch (error) {
            console.error("realtime conversation reload error:", error);
          }
        }
      )
      .subscribe((status) => {
        console.log("conversation realtime status:", status);
      });

    channelRef.current = channel;

    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [conversationId, membership?.company_id, loadMessages]);

  useEffect(() => {
    if (!messages.length) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 120);
    return () => clearTimeout(timer);
  }, [messages]);

  const translateText = useCallback(async (text: string, toLang: string) => {
    const cleanText = String(text || "").trim();
    if (!cleanText) return "";

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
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
  }, []);

  const sendTextMessage = useCallback(
    async (body: string) => {
      try {
        if (!conversationId || !currentUserId || !membership?.company_id) return;

        if (!canPost) {
          Alert.alert("Posting disabled", "You cannot send messages in this conversation.");
          return;
        }

        const cleanBody = String(body || "").trim();
        if (!cleanBody) return;

        setSending(true);

        const payload = {
          conversation_id: conversationId,
          company_id: membership.company_id,
          sender_user_id: currentUserId,
          parent_message_id: replyingTo?.id || null,
          body: cleanBody,
          message_kind: "text",
        };

        const { data: insertedRow, error } = await supabase
          .from("work_messages")
          .insert(payload)
          .select(
            "id, conversation_id, company_id, sender_user_id, sender_company_member_id, parent_message_id, message_kind, body, is_edited, is_deleted, created_at, updated_at"
          )
          .single();

        if (error) throw error;

        if (insertedRow) {
          setMessages((prev) => {
            if (prev.some((item) => item.id === insertedRow.id)) return prev;
            return [...prev, { ...(insertedRow as MessageRow), attachment: null }];
          });
        }

        await supabase
          .from("work_conversations")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", conversationId);

        setOriginalText("");
        setTranslatedText("");
        setReplyingTo(null);
      } catch (error: any) {
        Alert.alert("Send failed", error?.message || "Could not send message.");
      } finally {
        setSending(false);
      }
    },
    [conversationId, currentUserId, membership?.company_id, canPost, replyingTo]
  );

  const handlePickMedia = useCallback(
    async (media: PickedMedia) => {
      try {
        if (!conversationId || !currentUserId || !membership?.company_id) return;

        if (!canPost) {
          Alert.alert("Posting disabled", "You cannot send messages in this conversation.");
          return;
        }

        setUploadingMedia(true);

        const cleanName = String(media.name || "").trim() || `${media.kind}-${Date.now()}`;
        const safeName = cleanName.replace(/[^\w.\-]+/g, "_");

        const path = `company-chat/${conversationId}/${currentUserId}/${Date.now()}-${safeName}`;

        const base64 = await FileSystemLegacy.readAsStringAsync(media.uri, {
          encoding: FileSystemLegacy.EncodingType.Base64,
        });

        if (!base64) {
          throw new Error("Empty base64 file data.");
        }

        const arrayBuffer = decode(base64);

        const contentType =
          media.mimeType ||
          (media.kind === "photo"
            ? "image/jpeg"
            : media.kind === "video"
            ? "video/mp4"
            : media.kind === "audio"
            ? "audio/m4a"
            : "application/octet-stream");

        const { error: uploadError } = await supabase.storage
          .from("chat-media")
          .upload(path, arrayBuffer, {
            contentType,
            upsert: false,
          });

        if (uploadError) throw uploadError;

        const { data: publicData } = supabase.storage
          .from("chat-media")
          .getPublicUrl(path);

        const mediaUrl = publicData?.publicUrl || "";

        const messageKind =
          media.kind === "photo"
            ? "image"
            : media.kind === "document"
            ? "file"
            : media.kind === "audio"
            ? "audio"
            : "video";

        const bodyValue =
          media.kind === "document" || media.kind === "audio" ? safeName : null;

        const { data: insertedMessage, error: insertMessageError } = await supabase
          .from("work_messages")
          .insert({
            conversation_id: conversationId,
            company_id: membership.company_id,
            sender_user_id: currentUserId,
            parent_message_id: replyingTo?.id || null,
            body: bodyValue,
            message_kind: messageKind,
          })
          .select(
            "id, conversation_id, company_id, sender_user_id, sender_company_member_id, parent_message_id, message_kind, body, is_edited, is_deleted, created_at, updated_at"
          )
          .single();

        if (insertMessageError) throw insertMessageError;

        const { data: insertedAttachment, error: attachmentError } = await supabase
          .from("work_message_attachments")
          .insert({
            message_id: insertedMessage.id,
            conversation_id: conversationId,
            company_id: membership.company_id,
            attachment_kind: media.kind,
            file_name: safeName,
            mime_type: contentType,
            storage_bucket: "chat-media",
            storage_path: path,
            public_url: mediaUrl || null,
          })
          .select(
            "id, message_id, conversation_id, company_id, attachment_kind, file_name, mime_type, file_size_bytes, storage_bucket, storage_path, public_url, created_at"
          )
          .single();

        if (attachmentError) throw attachmentError;

        console.log("REPORTING UPLOAD DEBUG COMPLETE", {
          path,
          mediaUri: media.uri,
          mimeType: contentType,
          insertedMessage,
          insertedAttachment,
        });

        setMessages((prev) => {
          if (prev.some((item) => item.id === insertedMessage.id)) return prev;

          return [
            ...prev,
            {
              ...(insertedMessage as MessageRow),
              attachment: (insertedAttachment as AttachmentRow) || null,
            },
          ];
        });

        await supabase
          .from("work_conversations")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", conversationId);

        setReplyingTo(null);
      } catch (error: any) {
        console.log("REPORTING UPLOAD DEBUG ERROR", error);
        Alert.alert("Upload failed", error?.message || "Could not send media.");
      } finally {
        setUploadingMedia(false);
      }
    },
    [conversationId, currentUserId, membership?.company_id, canPost, replyingTo]
  );

  const handleAudioPress = useCallback(async () => {
    try {
      if (!conversationId || !currentUserId || !membership?.company_id) return;

      if (!canPost) {
        Alert.alert("Posting disabled", "You cannot send messages in this conversation.");
        return;
      }

      if (isRecordingAudio && recordingRef.current) {
        const activeRecording = recordingRef.current;

        await activeRecording.stopAndUnloadAsync();

        const uri = activeRecording.getURI();
        recordingRef.current = null;
        setIsRecordingAudio(false);

        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
          shouldDuckAndroid: true,
          playThroughEarpieceAndroid: false,
        });

        if (!uri) {
          Alert.alert("Audio failed", "No audio file was created.");
          return;
        }

        await handlePickMedia({
          kind: "audio",
          uri,
          name: `voice-${Date.now()}.m4a`,
          mimeType: "audio/m4a",
        });

        return;
      }

      const permission = await Audio.requestPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow microphone access first.");
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      const recording = new Audio.Recording();
      await recording.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      await recording.startAsync();

      recordingRef.current = recording;
      setIsRecordingAudio(true);
    } catch (error: any) {
      console.log("REPORTING RECORD DEBUG ERROR", error);
      recordingRef.current = null;
      setIsRecordingAudio(false);
      Alert.alert("Audio failed", error?.message || "Could not record audio.");
    }
  }, [
    conversationId,
    currentUserId,
    membership?.company_id,
    canPost,
    handlePickMedia,
    isRecordingAudio,
  ]);
    const otherPersonId = useMemo(() => {
    const ids = [
      membership?.manager_user_id,
      membership?.employee_user_id,
      conversation?.manager_user_id,
      conversation?.employee_user_id,
    ].filter(Boolean) as string[];

    return ids.find((id) => id !== currentUserId) || "";
  }, [
    membership?.manager_user_id,
    membership?.employee_user_id,
    conversation?.manager_user_id,
    conversation?.employee_user_id,
    currentUserId,
  ]);

  const otherPerson = useMemo(() => {
    if (!otherPersonId) {
      return {
        name: "Conversation",
        avatarUrl: "",
      };
    }

    const row = profilesById[otherPersonId];
    return {
      name: row?.full_name || "Conversation",
      avatarUrl: getPublicAvatarUrl(row?.avatar_url || ""),
    };
  }, [otherPersonId, profilesById]);

  const targetLangLabel = useMemo(() => {
    return LANGUAGE_OPTIONS.find((item) => item.code === targetLang)?.label || targetLang;
  }, [targetLang]);

  const messagesById = useMemo(() => {
    const map: Record<string, MessageWithAttachment> = {};
    for (const msg of messages) {
      map[msg.id] = msg;
    }
    return map;
  }, [messages]);

  const dataWithDividers = useMemo(() => {
    const list: Array<
      | { kind: "divider"; id: string; label: string }
      | { kind: "message"; id: string; item: MessageWithAttachment }
    > = [];

    messages.forEach((item, index) => {
      const prev = messages[index - 1];

      if (!prev || !sameDay(prev.created_at, item.created_at)) {
        list.push({
          kind: "divider",
          id: `divider-${item.id}`,
          label: formatDay(item.created_at),
        });
      }

      list.push({
        kind: "message",
        id: item.id,
        item,
      });
    });

    return list;
  }, [messages]);

  const handleTranslateMessage = useCallback(
    async (messageId: string, body?: string | null) => {
      try {
        const cleanBody = String(body || "").trim();
        if (!cleanBody) return;

        if (messageTranslations[messageId]) {
          setMessageTranslations((prev) => {
            const next = { ...prev };
            delete next[messageId];
            return next;
          });
          return;
        }

        setTranslatingMessageId(messageId);
        const translated = await translateText(cleanBody, targetLang);

        setMessageTranslations((prev) => ({
          ...prev,
          [messageId]: translated || "",
        }));
      } catch (error: any) {
        Alert.alert("Translate failed", error?.message || "Could not translate this message.");
      } finally {
        setTranslatingMessageId("");
      }
    },
    [messageTranslations, targetLang, translateText]
  );

  const handleCopyMessage = useCallback(async (msg: MessageWithAttachment) => {
    const textToCopy = String(msg.body || "").trim();
    if (!textToCopy) return;

    await Clipboard.setStringAsync(textToCopy);
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: any }) => {
      if (item.kind === "divider") {
        return <DateDivider label={item.label} />;
      }

      const msg = item.item as MessageWithAttachment;
      const mine = msg.sender_user_id === currentUserId;

      const senderProfile = profilesById[msg.sender_user_id];

      const senderName = mine
        ? "You"
        : String(senderProfile?.full_name || "").trim() ||
          `Member ${String(msg.sender_user_id || "").slice(0, 4)}`;

      const senderAvatarUrl = mine
        ? null
        : getPublicAvatarUrl(senderProfile?.avatar_url || "");

      const repliedMessage = msg.parent_message_id ? messagesById[msg.parent_message_id] : null;
      const repliedPreview =
        repliedMessage?.body?.trim() ||
        repliedMessage?.attachment?.file_name ||
        (repliedMessage ? "Message" : "");

      return (
        <Bubble
          mine={mine}
          senderName={senderName}
          senderAvatarUrl={senderAvatarUrl}
          initials={getInitials(senderName)}
          body={msg.body}
          attachment={msg.attachment}
          messageKind={msg.message_kind}
          createdAt={msg.created_at}
          translatedText={messageTranslations[msg.id]}
          translating={translatingMessageId === msg.id}
          onTranslate={() => handleTranslateMessage(msg.id, msg.body)}
          canTranslate={!!String(msg.body || "").trim()}
          onReply={() => setReplyingTo(msg)}
          onLongCopy={() => handleCopyMessage(msg)}
          repliedPreview={repliedPreview}
        />
      );
    },
    [
      currentUserId,
      profilesById,
      messageTranslations,
      translatingMessageId,
      handleTranslateMessage,
      handleCopyMessage,
      messagesById,
    ]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#3556a8" />
          <Text style={styles.loadingText}>Loading conversation...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={78}
      >
        <View style={styles.container}>
          <Modal
            visible={showLangPicker}
            transparent
            animationType="fade"
            onRequestClose={() => setShowLangPicker(false)}
          >
            <Pressable style={styles.langModalOverlay} onPress={() => setShowLangPicker(false)}>
              <Pressable style={styles.langModalCard} onPress={() => {}}>
                <Text style={styles.langModalTitle}>Choose language</Text>

                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.langModalScrollContent}
                >
                  {LANGUAGE_OPTIONS.map((item) => {
                    const active = item.code === targetLang;
                    return (
                      <Pressable
                        key={item.code}
                        onPress={() => {
                          setTargetLang(item.code);
                          setShowLangPicker(false);
                        }}
                        style={[
                          styles.langModalOption,
                          active && styles.langModalOptionActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.langModalOptionText,
                            active && styles.langModalOptionTextActive,
                          ]}
                        >
                          {item.label}
                        </Text>

                        <Text
                          style={[
                            styles.langModalOptionCode,
                            active && styles.langModalOptionCodeActive,
                          ]}
                        >
                          {item.code}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </Pressable>
            </Pressable>
          </Modal>

          <View style={styles.stickyHeader}>
            <View style={styles.topBar}>
              <Pressable onPress={() => router.back()} style={styles.topPill}>
                <Text style={styles.topPillText}>‹ Back</Text>
              </Pressable>

              <View style={styles.titleCenterWrap}>
                <Text style={styles.topTitle}>Announcements</Text>

                <Text numberOfLines={1} style={styles.topInlineName}>
                  {conversation?.title?.trim() || "Company Announcement Board"}
                </Text>

                <Text numberOfLines={1} style={styles.topInlineName}>
                  {conversation?.conversation_type === "direct_message"
                    ? otherPerson.name
                    : conversation?.title?.trim() ||
                      conversation?.description?.trim() ||
                      "Conversation"}
                </Text>
              </View>

              <Pressable
                onPress={() => setShowLangPicker(true)}
                style={styles.topPill}
              >
                <Text style={styles.topPillText}>🌐</Text>
              </Pressable>
            </View>
          </View>

          {!!errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}

          <FlatList
            ref={listRef}
            data={dataWithDividers}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          />

          <View style={styles.helperWrap}>
            {!!replyingTo ? (
              <View style={styles.replyComposerBox}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.replyComposerLabel}>Replying</Text>
                  <Text numberOfLines={1} style={styles.replyComposerText}>
                    {replyingTo.body?.trim() ||
                      replyingTo.attachment?.file_name ||
                      "Message"}
                  </Text>
                </View>

                <Pressable onPress={() => setReplyingTo(null)} style={styles.replyComposerClose}>
                  <Text style={styles.replyComposerCloseText}>✕</Text>
                </Pressable>
              </View>
            ) : null}

            {isRecordingAudio ? (
              <View style={styles.recordingBox}>
                <Text style={styles.recordingText}>Recording voice note...</Text>
              </View>
            ) : null}

            {!canPost ? (
              <View style={styles.readOnlyBox}>
                <Text style={styles.readOnlyText}>
                  This conversation is read only right now.
                </Text>
              </View>
            ) : null}

            <ConversationHelper
              originalValue={originalText}
              onOriginalChange={setOriginalText}
              translatedValue={translatedText}
              onTranslatedChange={setTranslatedText}
              onSendOriginal={(text) => sendTextMessage(text)}
              onSendTranslation={(text) => sendTextMessage(text)}
              onPickMedia={handlePickMedia}
              onPressAudio={handleAudioPress}
              disabled={sending || uploadingMedia || !canPost}
              initialTargetLang={targetLang}
              showTopControls
            />

            <View style={styles.helperLangRow}>
              <Text style={styles.helperLangText}>{targetLangLabel}</Text>
            </View>

            {sending || uploadingMedia ? (
              <View style={styles.sendingRow}>
                <ActivityIndicator size="small" color="#3556a8" />
                <Text style={styles.sendingText}>
                  {uploadingMedia ? "Uploading media..." : "Sending..."}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },
  container: {
    flex: 1,
    backgroundColor: "#f7fbff",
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

  stickyHeader: {
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 4,
    backgroundColor: "#f7fbff",
    borderBottomWidth: 1,
    borderBottomColor: "#dbe7ff",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  topPill: {
    minWidth: 58,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  topPillText: {
    color: "#3556a8",
    fontSize: 13,
    fontWeight: "900",
  },
  langModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(133, 164, 221, 0.14)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
  },
  langModalCard: {
    width: "88%",
    maxHeight: "70%",
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(201,220,255,0.95)",
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
  },
  langModalTitle: {
    color: "#21418f",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 10,
  },
  langModalScrollContent: {
    paddingBottom: 8,
  },
  langModalOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "#d1e3ff",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 8,
  },
  langModalOptionActive: {
    backgroundColor: "#3556a8",
    borderColor: "#3556a8",
  },
  langModalOptionText: {
    color: "#24406e",
    fontSize: 13,
    fontWeight: "800",
  },
  langModalOptionTextActive: {
    color: "#ffffff",
  },
  langModalOptionCode: {
    color: "#7b8ba6",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  langModalOptionCodeActive: {
    color: "#dbeafe",
  },

  errorBox: {
    backgroundColor: "#fff2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 12,
    marginHorizontal: 16,
    marginBottom: 10,
    marginTop: 8,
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

  dateDividerWrap: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 12,
  },
  dateDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#d7e6fd",
  },
  dateDividerText: {
    marginHorizontal: 10,
    color: "#7b8ba6",
    fontSize: 11,
    fontWeight: "800",
  },

  messageWrap: {
    maxWidth: "84%",
  },
  messageWrapMine: {
    alignItems: "flex-end",
  },
  messageWrapOther: {
    alignItems: "flex-start",
  },
  announcementSenderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
    marginLeft: 2,
  },

  announcementMicBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#fdba74",
    marginRight: 6,
  },

  announcementMicBadgeText: {
    fontSize: 11,
  },

  announcementBubbleOther: {
    backgroundColor: "#fffaf3",
    borderColor: "#fed7aa",
    borderBottomLeftRadius: 8,
  },
  senderName: {
    color: "#5b72a8",
    fontSize: 11,
    fontWeight: "900",
    marginBottom: 4,
    marginLeft: 4,
  },

  imageAttachment: {
    width: 220,
    height: 220,
    borderRadius: 16,
    marginTop: 8,
    backgroundColor: "#eaf2ff",
  },
  imageAttachmentMine: {
    alignSelf: "flex-end",
  },

  videoAttachmentWrap: {
    width: 230,
    height: 220,
    marginTop: 8,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#dfe8fb",
    position: "relative",
  },
  videoAttachmentWrapMine: {
    alignSelf: "flex-end",
  },
  videoAttachment: {
    width: "100%",
    height: "100%",
  },
  videoPlayBadge: {
    position: "absolute",
    right: 10,
    bottom: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(15,32,72,0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
  videoPlayBadgeText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
  videoFullscreenBadge: {
    position: "absolute",
    left: 10,
    bottom: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(15,32,72,0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
  videoFullscreenBadgeText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },

  audioAttachmentWrap: {
    marginTop: 8,
    minWidth: 220,
    maxWidth: 250,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255,255,255,0.86)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#d9e7fd",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  audioAttachmentWrapMine: {
    backgroundColor: "rgba(255,255,255,0.64)",
    borderColor: "rgba(124,156,214,0.65)",
  },
  audioPlayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#3556a8",
    alignItems: "center",
    justifyContent: "center",
  },
  audioPlayCircleText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },
  audioAttachmentTitle: {
    color: "#17325d",
    fontSize: 12,
    fontWeight: "800",
  },
  audioAttachmentTitleMine: {
    color: "#16345f",
  },
  audioAttachmentSubtitle: {
    color: "#6c82a5",
    fontSize: 10,
    fontWeight: "700",
    marginTop: 2,
  },
  audioAttachmentSubtitleMine: {
    color: "#5f7397",
  },

  bubble: {
    borderRadius: 22,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderWidth: 1,
  },
  bubbleMine: {
    backgroundColor: "rgba(88, 140, 219, 0.16)",
    borderColor: "rgba(93, 133, 206, 0.55)",
    borderBottomRightRadius: 8,
  },
  bubbleOther: {
    backgroundColor: "rgba(255,255,255,0.88)",
    borderColor: "#d9e7fd",
    borderBottomLeftRadius: 8,
  },

  replyPreviewBox: {
    marginBottom: 8,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "#d9e7fd",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  replyPreviewBoxMine: {
    backgroundColor: "rgba(255,255,255,0.58)",
    borderColor: "rgba(133,164,221,0.65)",
  },
  replyPreviewText: {
    color: "#6b7fa6",
    fontSize: 11,
    fontWeight: "800",
  },
  replyPreviewTextMine: {
    color: "#5f7397",
  },

  bodyText: {
    color: "#17325d",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 21,
  },
  bodyTextMine: {
    color: "#16345f",
  },

  translationBox: {
    marginTop: 8,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#d9e7fd",
  },
  translationBoxMine: {
    backgroundColor: "rgba(255,255,255,0.54)",
    borderColor: "rgba(133,164,221,0.65)",
  },
  translationLabel: {
    color: "#2f855a",
    fontSize: 10,
    fontWeight: "900",
    marginBottom: 4,
  },
  translationLabelMine: {
    color: "#2f855a",
  },
  translationText: {
    color: "#26456d",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
  },
  translationTextMine: {
    color: "#234363",
  },

  attachmentChip: {
    marginTop: 8,
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.86)",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d0e1ff",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  attachmentChipMine: {
    backgroundColor: "rgba(255,255,255,0.64)",
    borderColor: "rgba(124,156,214,0.65)",
  },
  attachmentText: {
    color: "#2f4d8f",
    fontSize: 12,
    fontWeight: "800",
  },
  attachmentTextMine: {
    color: "#214379",
  },

  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  metaRowMine: {
    justifyContent: "flex-end",
  },
  metaRowOther: {
    justifyContent: "flex-start",
    paddingLeft: 4,
  },

  translateButton: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  translateButtonMine: {
    backgroundColor: "rgba(62, 139, 93, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(62, 139, 93, 0.35)",
  },
  translateButtonOther: {
    backgroundColor: "rgba(239, 248, 242, 0.95)",
    borderWidth: 1,
    borderColor: "rgba(62, 139, 93, 0.28)",
  },
  translateButtonDisabled: {
    opacity: 0.5,
  },
  translateButtonText: {
    fontSize: 11,
    fontWeight: "900",
  },
  translateButtonTextMine: {
    color: "#2f855a",
  },
  translateButtonTextOther: {
    color: "#2f855a",
  },

  timeText: {
    color: "#7c8ead",
    fontSize: 10,
    fontWeight: "800",
  },
  timeTextMine: {
    color: "#6c82a5",
  },

  helperWrap: {
    borderTopWidth: 1,
    borderTopColor: "#d9e7fd",
    backgroundColor: "rgba(255,255,255,0.98)",
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: Platform.OS === "ios" ? 26 : 18,
  },
  replyComposerBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#eef5ff",
    borderWidth: 1,
    borderColor: "#cfe0ff",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  replyComposerLabel: {
    color: "#5271a5",
    fontSize: 11,
    fontWeight: "900",
    marginBottom: 2,
  },
  replyComposerText: {
    color: "#17325d",
    fontSize: 13,
    fontWeight: "700",
  },
  replyComposerClose: {
    marginLeft: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "#d7e6fd",
  },
  replyComposerCloseText: {
    color: "#3556a8",
    fontSize: 13,
    fontWeight: "900",
  },
  recordingBox: {
    backgroundColor: "#eef5ff",
    borderWidth: 1,
    borderColor: "#cfe0ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  recordingText: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "900",
  },
  readOnlyBox: {
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#fdba74",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  readOnlyText: {
    color: "#9a3412",
    fontSize: 12,
    fontWeight: "800",
  },
  helperLangRow: {
    alignItems: "flex-start",
    marginTop: 6,
  },
  helperLangText: {
    color: "#92a1bb",
    fontSize: 11,
    fontWeight: "800",
  },
  sendingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 8,
  },
  sendingText: {
    color: "#61748d",
    fontSize: 12,
    fontWeight: "700",
  },

  titleCenterWrap: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "58%",
  },
  topTitle: {
    color: "#0f2048",
    fontSize: 24,
    fontWeight: "900",
    marginRight: 8,
  },
  topInlineName: {
    color: "#7183a8",
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
  },

  listContent: {
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 6,
  },

  messageRow: {
    marginBottom: 12,
  },
  messageRowMine: {
    alignItems: "flex-end",
  },
  messageRowOther: {
    alignItems: "flex-start",
  },
  swipeWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    maxWidth: "100%",
  },
  swipeWrapMine: {
    justifyContent: "flex-end",
    alignSelf: "flex-end",
  },
  swipeWrapOther: {
    justifyContent: "flex-start",
    alignSelf: "flex-start",
  },

  avatarMini: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderWidth: 1,
    borderColor: "#d1e3ff",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
    marginBottom: 28,
  },
  avatarMiniImage: {
    width: 30,
    height: 30,
    borderRadius: 15,
    marginRight: 8,
    marginBottom: 28,
    backgroundColor: "#dbeafe",
  },
  avatarMiniText: {
    color: "#4564aa",
    fontSize: 10,
    fontWeight: "900",
  },

  mediaLoadingBox: {
    alignItems: "center",
    justifyContent: "center",
  },
  mediaLoadingBoxSmall: {
    justifyContent: "center",
  },
  mediaErrorBox: {
    alignItems: "center",
    justifyContent: "center",
  },
  mediaErrorText: {
    color: "#6b7fa6",
    fontSize: 12,
    fontWeight: "800",
  },
  viewerOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  viewerImage: {
    width: "100%",
    height: "100%",
  },
  fullscreenVideo: {
    width: "100%",
    height: "100%",
  },
  fullscreenCloseButton: {
    position: "absolute",
    top: 48,
    right: 20,
    zIndex: 10,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  fullscreenCloseButtonText: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },
});