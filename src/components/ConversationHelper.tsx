import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "../lib/supabase";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Crypto from "expo-crypto";
import {
  AudioModule,
  RecordingPresets,
  createAudioPlayer,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

type LangOption = {
  code: string;
  label: string;
};

export type PickedMedia = {
  kind: "photo" | "video" | "document" | "audio";
  uri: string;
  name?: string;
  mimeType?: string | null;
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

type ConversationHelperProps = {
  originalValue: string;
  onOriginalChange: (text: string) => void;
  translatedValue?: string;
  onTranslatedChange?: (text: string) => void;
  originalPlaceholder?: string;
  translatedPlaceholder?: string;
  onSendOriginal?: (text: string) => void | Promise<void>;
  onSendTranslation?: (text: string) => void | Promise<void>;
  onPressAudio?: () => void | Promise<void>;
  onPickMedia?: (media: PickedMedia) => void | Promise<void>;
  onPressEmoji?: () => void;
  disabled?: boolean;
  initialTargetLang?: string;
  showTopControls?: boolean;
  onTargetLangChange?: (code: string) => void;
  onRecordingStateChange?: (recording: boolean) => void;
};

function safeOptionalString(value: string | null | undefined) {
  return typeof value === "string" ? value : undefined;
}

function getExtensionFromName(name?: string | null, fallback = "bin") {
  const value = String(name || "").trim();
  if (!value) return fallback;

  const clean = value.split("?")[0].split("#")[0];
  const ext = clean.split(".").pop()?.toLowerCase();

  if (!ext || ext.includes("/")) return fallback;
  return ext;
}

function ensureFileName(
  preferredName: string | null | undefined,
  fallbackPrefix: string,
  fallbackExt: string
) {
  const safe = String(preferredName || "").trim();
  if (!safe) return `${fallbackPrefix}-${Date.now()}.${fallbackExt}`;
  if (safe.includes(".")) return safe;
  return `${safe}.${fallbackExt}`;
}
function normalizePhotoMimeType(mimeType?: string | null, name?: string | null) {
  const mime = String(mimeType || "").trim().toLowerCase();
  if (mime.startsWith("image/")) return mime;

  const ext = getExtensionFromName(name, "jpg");
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "heic") return "image/heic";
  return "image/jpeg";
}

function normalizeVideoMimeType(mimeType?: string | null, name?: string | null) {
  const mime = String(mimeType || "").trim().toLowerCase();
  if (mime.startsWith("video/")) return mime;

  const ext = getExtensionFromName(name, "mp4");
  if (ext === "mov") return "video/quicktime";
  if (ext === "m4v") return "video/x-m4v";
  if (ext === "webm") return "video/webm";
  return "video/mp4";
}

function normalizeDocumentMimeType(mimeType?: string | null, name?: string | null) {
  const mime = String(mimeType || "").trim().toLowerCase();
  if (mime) return mime;

  const ext = getExtensionFromName(name, "bin");
  if (ext === "pdf") return "application/pdf";
  if (ext === "doc") return "application/msword";
  if (ext === "docx") {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  return "application/octet-stream";
}

async function ensureReadableLocalUri(inputUri: string) {
  const sourceUri = String(inputUri || "").trim();

  if (!sourceUri) {
    throw new Error("No file uri was provided.");
  }

  const info = await FileSystem.getInfoAsync(sourceUri);
  if (info.exists && info.isDirectory === false) {
    return sourceUri;
  }

  const extension = getExtensionFromName(sourceUri, "bin");
  const hash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${sourceUri}-${Date.now()}`
  );

  const baseDirectory = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  const destinationUri = `${baseDirectory}picked-${hash}.${extension}`;

  await FileSystem.copyAsync({
    from: sourceUri,
    to: destinationUri,
  });

  const copiedInfo = await FileSystem.getInfoAsync(destinationUri);

  if (!copiedInfo.exists || copiedInfo.isDirectory) {
    throw new Error("Could not prepare selected file.");
  }

  return destinationUri;
}

export async function readUriAsBase64Safe(uri: string) {
  const readableUri = await ensureReadableLocalUri(uri);

  const base64 = await FileSystem.readAsStringAsync(readableUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  if (!base64) {
    throw new Error("Selected file is empty.");
  }

  return {
    uri: readableUri,
    base64,
  };
}

function formatRecordingTime(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function SendButton({
  label,
  onPress,
  disabled,
}: {
  label?: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.sendButton, disabled && styles.sendButtonDisabled]}
      hitSlop={8}
    >
      <Text style={styles.sendArrow}>➜</Text>
      {label ? <Text style={styles.sendLabel}>{label}</Text> : null}
    </Pressable>
  );
}
function CameraOutline() {
  return (
    <View style={styles.cameraOutline}>
      <View style={styles.cameraTop} />
      <View style={styles.cameraLens} />
    </View>
  );
}

function VideoOutline() {
  return (
    <View style={styles.iconRect}>
      <View style={styles.videoTriangle} />
    </View>
  );
}

function DocumentOutline() {
  return (
    <View style={styles.docOutline}>
      <View style={styles.docFold} />
      <View style={styles.docLine} />
      <View style={styles.docLineShort} />
    </View>
  );
}

function EmojiOutline() {
  return (
    <View style={styles.emojiOutline}>
      <View style={styles.emojiEyeLeft} />
      <View style={styles.emojiEyeRight} />
      <View style={styles.emojiSmile} />
    </View>
  );
}

function MicOutline({ active = false }: { active?: boolean }) {
  return (
    <View style={styles.micWrap}>
      <View style={[styles.micBody, active && styles.micBodyActive]} />
      <View style={[styles.micStem, active && styles.micStemActive]} />
      <View style={[styles.micBase, active && styles.micBaseActive]} />
    </View>
  );
}

function RecordingWave() {
  return (
    <View style={styles.waveWrap}>
      <View style={[styles.waveBar, styles.waveBarSmall]} />
      <View style={[styles.waveBar, styles.waveBarMedium]} />
      <View style={[styles.waveBar, styles.waveBarTall]} />
      <View style={[styles.waveBar, styles.waveBarMedium]} />
      <View style={[styles.waveBar, styles.waveBarSmall]} />
    </View>
  );
}

export default function ConversationHelper({
  originalValue,
  onOriginalChange,
  translatedValue,
  onTranslatedChange,
  originalPlaceholder,
  translatedPlaceholder,
  onSendOriginal,
  onSendTranslation,
  onPressAudio,
  onPickMedia,
  onPressEmoji,
  disabled,
  initialTargetLang = "en",
  showTopControls = true,
  onTargetLangChange,
  onRecordingStateChange,
}: ConversationHelperProps) {
  const [translatorOn, setTranslatorOn] = useState(true);
  const [targetLang, setTargetLang] = useState(initialTargetLang);

  useEffect(() => {
    onTargetLangChange?.(initialTargetLang);
  }, []);

  const [internalTranslatedValue, setInternalTranslatedValue] = useState("");
  const [translating, setTranslating] = useState(false);

  const [showLangModal, setShowLangModal] = useState(false);
  const [showMediaModal, setShowMediaModal] = useState(false);
  const [langSearch, setLangSearch] = useState("");
  const [customLangCode, setCustomLangCode] = useState("");

const [recordingMs, setRecordingMs] = useState(0);
const [localRecordingActive, setLocalRecordingActive] = useState(false);
const [sendingAudio, setSendingAudio] = useState(false);
const [pendingAudioUri, setPendingAudioUri] = useState("");
const [pendingAudioMs, setPendingAudioMs] = useState(0);
const [audioPreviewPlaying, setAudioPreviewPlaying] = useState(false);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const translateDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewPlayerRef = useRef<any>(null);

  const translatedText =
    translatedValue !== undefined ? translatedValue : internalTranslatedValue;

  const setTranslatedText = (text: string) => {
    if (onTranslatedChange) onTranslatedChange(text);
    else setInternalTranslatedValue(text);
  };
    const clearComposer = () => {
    onOriginalChange("");
    setTranslatedText("");
  };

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

  const translateViaEdge = async (text: string, toLang: string) => {
    const cleanText = String(text || "").trim();

    if (!cleanText || !translatorOn) {
      setTranslatedText("");
      return "";
    }

    setTranslating(true);

    try {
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

      const output = String(parsed?.translated || "").trim();
      setTranslatedText(output);
      return output;
    } catch (error: any) {
      console.log("translate error:", error?.message || error);
      setTranslatedText("");
      return "";
    } finally {
      setTranslating(false);
    }
  };

  useEffect(() => {
    if (!translatorOn) {
      setTranslatedText("");
      return;
    }

    if (translateDebounce.current) clearTimeout(translateDebounce.current);

    translateDebounce.current = setTimeout(() => {
      translateViaEdge(originalValue, targetLang);
    }, 450);

    return () => {
      if (translateDebounce.current) clearTimeout(translateDebounce.current);
    };
  }, [originalValue, targetLang, translatorOn]);

  useEffect(() => {
    return () => {
      if (recordingTimer.current) clearInterval(recordingTimer.current);
      try {
        previewPlayerRef.current?.pause?.();
        previewPlayerRef.current?.release?.();
      } catch {}
    };
  }, []);

  const chooseLanguage = (code: string) => {
    const safeCode = String(code || "").trim().toLowerCase();
    if (!safeCode) return;

    setTargetLang(safeCode);
    onTargetLangChange?.(safeCode);
    setShowLangModal(false);
    setLangSearch("");
    setCustomLangCode("");
    setTranslatorOn(true);

    if (originalValue.trim()) {
      translateViaEdge(originalValue, safeCode);
    }
  };

  const handleSendOriginal = async () => {
    const text = String(originalValue || "").trim();
    if (!text || disabled) return;

    await Promise.resolve(onSendOriginal?.(text));
    clearComposer();
  };

  const handleSendTranslation = async () => {
    const text = String(translatedText || "").trim();
    if (!text || disabled) return;

    await Promise.resolve(onSendTranslation?.(text));
    clearComposer();
  };

  const emitPickedMedia = async (media: PickedMedia) => {
    await Promise.resolve(onPickMedia?.(media));
    setShowMediaModal(false);
  };
    const pickFromLibrary = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow photo library access first.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"] as any,
        quality: 0.9,
        allowsEditing: false,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      const safeName = safeOptionalString(asset.fileName);
      const fileName = ensureFileName(
        safeName,
        "photo",
        getExtensionFromName(safeName ?? asset.uri, "jpg")
      );

      const readableUri = await ensureReadableLocalUri(asset.uri);

      await emitPickedMedia({
        kind: "photo",
        uri: readableUri,
        name: fileName,
        mimeType: normalizePhotoMimeType(asset.mimeType, fileName),
      });
    } catch (error: any) {
      Alert.alert("Picker failed", error?.message || "Could not pick photo.");
    }
  };

  const takePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow camera access first.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"] as any,
        quality: 0.9,
        allowsEditing: false,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      const safeName = safeOptionalString(asset.fileName);
      const fileName = ensureFileName(
        safeName,
        "camera-photo",
        getExtensionFromName(safeName ?? asset.uri, "jpg")
      );

      const readableUri = await ensureReadableLocalUri(asset.uri);

      await emitPickedMedia({
        kind: "photo",
        uri: readableUri,
        name: fileName,
        mimeType: normalizePhotoMimeType(asset.mimeType, fileName),
      });
    } catch (error: any) {
      Alert.alert("Camera failed", error?.message || "Could not take photo.");
    }
  };

  const pickVideo = async () => {
    const emitDocumentVideo = async () => {
      const fallback = await DocumentPicker.getDocumentAsync({
        multiple: false,
        copyToCacheDirectory: true,
        type: "video/*",
      });
      if (fallback.canceled || !fallback.assets?.[0]) return;
      const asset = fallback.assets[0];
      const fileName = ensureFileName(asset.name, "video", getExtensionFromName(asset.name || asset.uri, "mp4"));
      await emitPickedMedia({
        kind: "video",
        uri: await ensureReadableLocalUri(asset.uri),
        name: fileName,
        mimeType: normalizeVideoMimeType(asset.mimeType, fileName),
      });
    };

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted && permission.accessPrivileges !== "limited") {
        Alert.alert("Permission needed", "Please allow photo library access first.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"] as any,
        quality: 1,
        allowsEditing: false,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const safeName = safeOptionalString(asset.fileName);
      const fileName = ensureFileName(safeName, "video", getExtensionFromName(safeName ?? asset.uri, "mp4"));
      await emitPickedMedia({
        kind: "video",
        uri: await ensureReadableLocalUri(asset.uri),
        name: fileName,
        mimeType: normalizeVideoMimeType(asset.mimeType, fileName),
      });
    } catch (error: any) {
      const message = String(error?.message || error || "");
      if (message.includes("PHPhotosErrorDomain") || message.includes("3164") || message.includes("iCloud")) {
        try {
          await emitDocumentVideo();
          return;
        } catch (fallbackError: any) {
          Alert.alert("Video unavailable", fallbackError?.message || "Download the video to this iPhone and try again.");
          return;
        }
      }
      Alert.alert("Picker failed", message || "Could not pick video.");
    }
  };

  const takeVideo = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow camera access first.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["videos"] as any,
        quality: 1,
        allowsEditing: false,
        videoMaxDuration: 60,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      const safeName = safeOptionalString(asset.fileName);
      const fileName = ensureFileName(
        safeName,
        "camera-video",
        getExtensionFromName(safeName ?? asset.uri, "mp4")
      );

      const readableUri = await ensureReadableLocalUri(asset.uri);

      await emitPickedMedia({
        kind: "video",
        uri: readableUri,
        name: fileName,
        mimeType: normalizeVideoMimeType(asset.mimeType, fileName),
      });
    } catch (error: any) {
      Alert.alert("Camera failed", error?.message || "Could not take video.");
    }
  };

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        multiple: false,
        copyToCacheDirectory: true,
        type: [
          "application/pdf",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ],
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      const fileName = ensureFileName(
        asset.name,
        "document",
        getExtensionFromName(asset.name || asset.uri, "bin")
      );

      const readableUri = await ensureReadableLocalUri(asset.uri);

      await emitPickedMedia({
        kind: "document",
        uri: readableUri,
        name: fileName,
        mimeType: normalizeDocumentMimeType(asset.mimeType, fileName),
      });
    } catch (error: any) {
      Alert.alert("Picker failed", error?.message || "Could not pick document.");
    }
  };

const deletePendingAudio = async () => {
  try {
    previewPlayerRef.current?.pause?.();
    previewPlayerRef.current?.release?.();
  } catch {}

  previewPlayerRef.current = null;
  setAudioPreviewPlaying(false);
  setPendingAudioUri("");
  setPendingAudioMs(0);
};

const playPendingAudio = async () => {
  try {
    if (!pendingAudioUri) return;

    if (!previewPlayerRef.current) {
      previewPlayerRef.current = createAudioPlayer({ uri: pendingAudioUri } as any);
    }

    if (audioPreviewPlaying) {
      previewPlayerRef.current?.pause?.();
      setAudioPreviewPlaying(false);
    } else {
      previewPlayerRef.current?.seekTo?.(0);
      previewPlayerRef.current?.play?.();
      setAudioPreviewPlaying(true);
    }
  } catch (error: any) {
    Alert.alert("Audio", error?.message || "Could not play voice note.");
  }
};

const sendPendingAudio = async () => {
  try {
    if (!pendingAudioUri || disabled || sendingAudio) return;

    setSendingAudio(true);

    await emitPickedMedia({
      kind: "audio",
      uri: pendingAudioUri,
      name: `voice-note-${Date.now()}.m4a`,
      mimeType: "audio/m4a",
    });

    await deletePendingAudio();
  } catch (error: any) {
    Alert.alert("Audio", error?.message || "Could not send voice note.");
  } finally {
    setSendingAudio(false);
  }
};

const handlePressAudio = async () => {
  try {
    if (disabled || sendingAudio) return;

    if (pendingAudioUri) {
      await playPendingAudio();
      return;
    }

    if (!localRecordingActive) {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow microphone access first.");
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();

      setRecordingMs(0);
      setPendingAudioMs(0);
      setLocalRecordingActive(true);
      onRecordingStateChange?.(true);

      if (recordingTimer.current) clearInterval(recordingTimer.current);
      recordingTimer.current = setInterval(() => {
        setRecordingMs((prev) => prev + 1000);
      }, 1000);

      await Promise.resolve(onPressAudio?.());
      return;
    }

    setSendingAudio(true);

    if (recordingTimer.current) {
      clearInterval(recordingTimer.current);
      recordingTimer.current = null;
    }

    await audioRecorder.stop();
    const uri = audioRecorder.uri || "";

    if (!uri) {
      setLocalRecordingActive(false);
      onRecordingStateChange?.(false);
      return;
    }

    setPendingAudioUri(uri);
    setPendingAudioMs(recordingMs);
    setLocalRecordingActive(false);
    onRecordingStateChange?.(false);

    await setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    });
  } catch (error: any) {
    Alert.alert("Audio", error?.message || "Could not record voice note.");
    setLocalRecordingActive(false);
    onRecordingStateChange?.(false);
  } finally {
    setSendingAudio(false);
  }
};
    return (
    <View style={styles.wrapper}>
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
        visible={showMediaModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowMediaModal(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowMediaModal(false)}
        >
          <Pressable style={styles.mediaCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>Choose file</Text>

            <Pressable style={styles.mediaOption} onPress={takePhoto}>
              <CameraOutline />
              <Text style={styles.mediaOptionText}>Take photo</Text>
            </Pressable>

            <Pressable style={styles.mediaOption} onPress={pickFromLibrary}>
              <CameraOutline />
              <Text style={styles.mediaOptionText}>Upload photo</Text>
            </Pressable>

            <Pressable style={styles.mediaOption} onPress={takeVideo}>
              <VideoOutline />
              <Text style={styles.mediaOptionText}>Take video</Text>
            </Pressable>

            <Pressable style={styles.mediaOption} onPress={pickVideo}>
              <VideoOutline />
              <Text style={styles.mediaOptionText}>Upload video</Text>
            </Pressable>

            <Pressable style={styles.mediaOption} onPress={pickDocument}>
              <DocumentOutline />
              <Text style={styles.mediaOptionText}>Upload document</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {localRecordingActive ? (
        <View style={styles.recordingBanner}>
          <View style={styles.recordingDot} />

          <View style={styles.recordingTextWrap}>
            <Text style={styles.recordingTitle}>Recording voice note</Text>
            <Text style={styles.recordingTime}>
              {formatRecordingTime(recordingMs)}
            </Text>
          </View>

          <RecordingWave />

        </View>
      ) : null}

      {pendingAudioUri ? (
        <View style={styles.audioPreviewBanner}>
          <Pressable style={styles.audioPreviewPlay} onPress={playPendingAudio}>
            <Text style={styles.audioPreviewPlayText}>{audioPreviewPlaying ? "Pause" : "Play"}</Text>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.audioPreviewTitle}>Voice note ready</Text>
            <Text style={styles.audioPreviewTime}>{formatRecordingTime(pendingAudioMs)}</Text>
          </View>

          <Pressable style={styles.audioPreviewDelete} onPress={deletePendingAudio}>
            <Text style={styles.audioPreviewDeleteText}>Delete</Text>
          </Pressable>

          <Pressable style={styles.audioPreviewSend} onPress={sendPendingAudio}>
            <Text style={styles.audioPreviewSendText}>Send</Text>
          </Pressable>
        </View>
      ) : null}

      {showTopControls ? (
        <View style={styles.topRow}>
          <Pressable
            onPress={() => setTranslatorOn((prev) => !prev)}
            style={[styles.topPill, translatorOn && styles.topPillActive]}
          >
            <Text
              style={[
                styles.topPillText,
                translatorOn && styles.topPillTextActive,
              ]}
            >
              T {translatorOn ? "On" : "Off"}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setShowLangModal(true)}
            style={styles.topPill}
          >
            <Text style={styles.topPillText}>{targetLangLabel}</Text>
          </Pressable>

          <Pressable
            onPress={handlePressAudio}
            disabled={disabled || sendingAudio}
            style={[
              styles.audioTopButton,
              localRecordingActive && styles.audioTopButtonActive,
              sendingAudio && styles.audioTopButtonDisabled,
            ]}
            hitSlop={8}
          >
            <MicOutline active={localRecordingActive} />
          </Pressable>


          {translating ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="small" color="#2f855a" />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.composerRow}>
        <Pressable
          onPress={() => setShowMediaModal(true)}
          style={styles.sideIconButton}
          hitSlop={8}
        >
          <CameraOutline />
        </Pressable>

        <View style={styles.barOuter}>
          <View style={styles.upperHalf}>
            <TextInput
              value={originalValue}
              onChangeText={onOriginalChange}
              placeholder={originalPlaceholder}
              placeholderTextColor="#6f8376"
              multiline
              editable={!disabled && !localRecordingActive}
              style={styles.originalInput}
              textAlignVertical="center"
            />
          </View>

          <View style={styles.lowerHalf}>
            <TextInput
              value={translatedText}
              editable={false}
              multiline
              placeholder={translatedPlaceholder}
              placeholderTextColor="#8da096"
              style={styles.translatedInput}
              textAlignVertical="center"
            />
          </View>

          <View style={styles.rightButtons}>
            <SendButton
              onPress={handleSendOriginal}
              disabled={disabled || localRecordingActive || !String(originalValue || "").trim()}
            />

            <SendButton
              label="T"
              onPress={handleSendTranslation}
              disabled={disabled || localRecordingActive || !String(translatedText || "").trim()}
            />
          </View>
        </View>

        <Pressable
          onPress={() => {
            if (onPressEmoji) onPressEmoji();
            else onOriginalChange(`${originalValue}${originalValue ? " " : ""}😊`);
          }}
          style={styles.sideIconButton}
          hitSlop={8}
        >
          <EmojiOutline />
        </Pressable>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  wrapper: {
    width: "100%",
    backgroundColor: "transparent",
    borderRadius: 20,
    paddingVertical: 0,
    paddingHorizontal: 0,
  },

  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 2,
    paddingHorizontal: 2,
    backgroundColor: "transparent",
  },

  topPill: {
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(201,220,255,0.85)",
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },

  topPillActive: {
    backgroundColor: "#2f855a",
    borderColor: "#2f855a",
  },

  topPillText: {
    color: "#1f2937",
    fontWeight: "800",
    fontSize: 11,
  },

  topPillTextActive: {
    color: "#ffffff",
  },

  audioTopButton: {
    width: 26,
    height: 26,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    borderRadius: 13,
  },

  audioTopButtonActive: {
    backgroundColor: "rgba(220,38,38,0.12)",
  },

  audioTopButtonDisabled: {
    opacity: 0.45,
  },

  stopRecordingButton: {
    backgroundColor: "#dc2626",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },

  stopRecordingText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
  },

  loadingWrap: {
    marginLeft: "auto",
    paddingRight: 4,
  },

  recordingBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(254,226,226,0.95)",
    borderWidth: 1,
    borderColor: "rgba(248,113,113,0.45)",
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 6,
  },

  recordingDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#dc2626",
  },

  recordingTextWrap: {
    flex: 1,
  },

  recordingTitle: {
    color: "#991b1b",
    fontSize: 11,
    fontWeight: "900",
  },

  recordingTime: {
    color: "#7f1d1d",
    fontSize: 10,
    fontWeight: "800",
    marginTop: 1,
  },

  waveWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    height: 22,
  },

  waveBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: "#dc2626",
  },

  waveBarSmall: {
    height: 8,
  },

  waveBarMedium: {
    height: 14,
  },

  waveBarTall: {
    height: 20,
  },

  cancelRecordingButton: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },

  cancelRecordingText: {
    color: "#991b1b",
    fontSize: 10,
    fontWeight: "900",
  },

  composerRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 6,
    backgroundColor: "transparent",
    marginTop: 0,
    marginBottom: 0,
  },

  sideIconButton: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    marginBottom: 2,
  },

  cameraOutline: {
    width: 14,
    height: 10,
    borderWidth: 1.2,
    borderColor: "#4a5568",
    borderRadius: 2,
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },

  cameraTop: {
    position: "absolute",
    top: -3,
    left: 2,
    width: 5,
    height: 2,
    borderWidth: 1.2,
    borderBottomWidth: 0,
    borderColor: "#4a5568",
    borderTopLeftRadius: 1,
    borderTopRightRadius: 1,
    backgroundColor: "transparent",
  },

  cameraLens: {
    width: 4,
    height: 4,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: "#4a5568",
  },

  iconRect: {
    width: 14,
    height: 10,
    borderWidth: 1.2,
    borderColor: "#4a5568",
    borderRadius: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },

  videoTriangle: {
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderTopWidth: 3,
    borderBottomWidth: 3,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderLeftColor: "#4a5568",
    marginLeft: 1,
  },

  docOutline: {
    width: 12,
    height: 14,
    borderWidth: 1.2,
    borderColor: "#4a5568",
    borderRadius: 2,
    position: "relative",
    paddingTop: 3,
    paddingHorizontal: 2,
    backgroundColor: "transparent",
  },

  docFold: {
    position: "absolute",
    top: -1,
    right: -1,
    width: 4,
    height: 4,
    borderTopWidth: 1.2,
    borderRightWidth: 1.2,
    borderColor: "#4a5568",
    backgroundColor: "transparent",
  },

  docLine: {
    height: 1,
    backgroundColor: "#4a5568",
    marginBottom: 2,
  },

  docLineShort: {
    height: 1,
    width: 5,
    backgroundColor: "#4a5568",
  },

  emojiOutline: {
    width: 14,
    height: 14,
    borderWidth: 1.2,
    borderColor: "#4a5568",
    borderRadius: 7,
    position: "relative",
    backgroundColor: "transparent",
  },

  emojiEyeLeft: {
    position: "absolute",
    top: 4,
    left: 3,
    width: 1.5,
    height: 1.5,
    borderRadius: 2,
    backgroundColor: "#4a5568",
  },

  emojiEyeRight: {
    position: "absolute",
    top: 4,
    right: 3,
    width: 1.5,
    height: 1.5,
    borderRadius: 2,
    backgroundColor: "#4a5568",
  },

  emojiSmile: {
    position: "absolute",
    bottom: 3,
    left: 3,
    right: 3,
    height: 4,
    borderBottomWidth: 1.2,
    borderColor: "#4a5568",
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },

  micWrap: {
    width: 14,
    height: 16,
    alignItems: "center",
    justifyContent: "flex-start",
    backgroundColor: "transparent",
  },

  micBody: {
    width: 7,
    height: 10,
    borderWidth: 1.4,
    borderColor: "#4a5568",
    borderRadius: 5,
    backgroundColor: "transparent",
  },

  micBodyActive: {
    borderColor: "#dc2626",
  },

  micStem: {
    width: 1.4,
    height: 3.5,
    backgroundColor: "#4a5568",
    marginTop: 0.5,
  },

  micStemActive: {
    backgroundColor: "#dc2626",
  },

  micBase: {
    width: 8,
    height: 1.4,
    backgroundColor: "#4a5568",
    borderRadius: 1,
    marginTop: 0.5,
  },

  micBaseActive: {
    backgroundColor: "#dc2626",
  },

  barOuter: {
    flex: 1,
    minHeight: 50,
    maxHeight: 92,
    borderWidth: 1,
    borderColor: "rgba(140, 181, 155, 0.95)",
    borderRadius: 999,
    backgroundColor: "rgba(236, 246, 238, 0.96)",
    overflow: "hidden",
    paddingLeft: 14,
    paddingRight: 54,
    justifyContent: "center",
    marginTop: 0,
    marginBottom: 0,
  },

  upperHalf: {
    minHeight: 24,
    justifyContent: "center",
    paddingTop: 7,
    paddingBottom: 2,
    backgroundColor: "transparent",
  },

  lowerHalf: {
    minHeight: 16,
    justifyContent: "center",
    paddingTop: 0,
    paddingBottom: 6,
    backgroundColor: "transparent",
  },

  originalInput: {
    color: "#1f2937",
    fontSize: 13,
    fontWeight: "600",
    paddingVertical: 0,
  },

  translatedInput: {
    color: "#6b7280",
    fontSize: 10.5,
    fontWeight: "600",
    paddingVertical: 0,
  },

  rightButtons: {
    position: "absolute",
    right: 8,
    top: 6,
    bottom: 6,
    justifyContent: "center",
    gap: 4,
  },

  sendButton: {
    width: 32,
    height: 18,
    borderRadius: 999,
    backgroundColor: "rgba(107,114,128,0.72)",
    alignItems: "center",
    justifyContent: "center",
  },

  sendButtonDisabled: {
    opacity: 0.35,
  },

  sendArrow: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 10,
  },

  sendLabel: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 7,
    marginTop: -1,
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

  mediaCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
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

  mediaOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eef2ff",
  },

  mediaOptionText: {
    color: "#111827",
    fontWeight: "700",
    fontSize: 14,
  },

  audioPreviewBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 18,
    backgroundColor: "#eef7f1",
    borderWidth: 1,
    borderColor: "#cfe7d8",
    paddingHorizontal: 8,
    paddingVertical: 7,
    marginBottom: 6,
  },
  audioPreviewPlay: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#dceee5",
  },
  audioPreviewPlayText: {
    color: "#315f49",
    fontSize: 10,
    fontWeight: "800",
  },
  audioPreviewTitle: {
    color: "#1f3f32",
    fontSize: 11,
    fontWeight: "800",
  },
  audioPreviewTime: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "700",
    marginTop: 1,
  },
  audioPreviewDelete: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  audioPreviewDeleteText: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "800",
  },
  audioPreviewSend: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#315f49",
  },
  audioPreviewSendText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
  },
});
