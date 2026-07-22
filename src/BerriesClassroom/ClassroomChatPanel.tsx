import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import * as FileSystem from "expo-file-system/legacy";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { ClassroomMaterial, ClassroomMessage } from "./ClassroomTypes";
import type { ClassroomSession } from "./ClassroomSession";
import { CLASSROOM_TRANSLATION_LANGUAGES, TranslationEngine } from "./TranslationEngine";
import ConversationHelper, { type PickedMedia } from "../components/ConversationHelper";

const CHAT_REACTIONS = ["👍", "👏", "❤️", "😄", "✅", "❓"] as const;

type Props = {
  visible: boolean;
  messages: ClassroomMessage[];
  materials: ClassroomMaterial[];
  myUserId: string;
  classroomId: string;
  isTeacher: boolean;
  canChat: boolean;
  canAttach: boolean;
  session: ClassroomSession;
  onClose: () => void;
  onOpenMaterial: (material: ClassroomMaterial) => void;
};

export function ClassroomChatPanel(props: Props) {
  const [message, setMessage] = useState("");
  const [translatedDraft, setTranslatedDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<ClassroomMessage | null>(null);
  const [targetLanguage, setTargetLanguage] = useState("en");
  const [languageOpen, setLanguageOpen] = useState(false);
  const [reactionFor, setReactionFor] = useState<ClassroomMessage | null>(null);
  const [translated, setTranslated] = useState<Record<string, string>>({});
  const [translating, setTranslating] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const translator = useRef(new TranslationEngine());
  useEffect(() => { if (props.visible) setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 50); }, [props.messages.length, props.visible]);

  const sendValue = async (value: string) => {
    if (!value.trim() || sending || !props.canChat) return;
    setSending(true);
    try { await props.session.sendMessage(value, { replyToId: replyTo?.id || null }); setMessage(""); setTranslatedDraft(""); setReplyTo(null); }
    catch (error: any) { Alert.alert("Class chat", error?.message || "The message could not be sent."); }
    finally { setSending(false); }
  };
  const pickHelperMedia = async (media: PickedMedia) => {
    if (!props.canAttach || sending) return;
    setSending(true);
    try {
      const info = await FileSystem.getInfoAsync(media.uri);
      const picked = { uri: media.uri, name: media.name || `class-file-${Date.now()}`, mimeType: media.mimeType || "application/octet-stream", size: Number(info.exists && "size" in info ? info.size : 0) };
      const material = await props.session.materials.upload(props.classroomId, picked, { scope: "classroom" });
      await props.session.sendMessage(message, { attachmentMaterialId: material.id, attachmentName: material.title, attachmentMimeType: material.mimeType, replyToId: replyTo?.id || null });
      await props.session.reloadMaterials(); setMessage(""); setTranslatedDraft(""); setReplyTo(null);
    } catch (error: any) { Alert.alert("Chat attachment", error?.message || "The file could not be attached."); }
    finally { setSending(false); }
  };
  const attach = async () => {
    if (!props.canAttach || sending) return;
    setSending(true);
    try {
      const picked = await props.session.materials.pickFile();
      if (!picked) return;
      const material = await props.session.materials.upload(props.classroomId, picked, { scope: "classroom" });
      await props.session.sendMessage(message, { attachmentMaterialId: material.id, attachmentName: material.title, attachmentMimeType: material.mimeType, replyToId: replyTo?.id || null });
      await props.session.reloadMaterials(); setMessage(""); setReplyTo(null);
    } catch (error: any) { Alert.alert("Chat attachment", error?.message || "The file could not be attached."); }
    finally { setSending(false); }
  };
  const translate = async (item: ClassroomMessage) => {
    if (translated[item.id]) { setTranslated((value) => { const next = { ...value }; delete next[item.id]; return next; }); return; }
    setTranslating(item.id);
    try { const result = await translator.current.translate(props.classroomId, item.message, targetLanguage); setTranslated((value) => ({ ...value, [item.id]: result.translatedText })); }
    catch (error: any) { Alert.alert("Translate", error?.message || "Translation is not configured."); }
    finally { setTranslating(null); }
  };
  const findReply = (id: string | null) => id ? props.messages.find((item) => item.id === id) : null;

  return <>
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      <KeyboardAvoidingView style={styles.shade} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.panel}>
          <View style={styles.header}><View><Text style={styles.title}>Class chat</Text><Pressable style={styles.language} onPress={() => setLanguageOpen(true)}><MaterialCommunityIcons name="translate" size={13} color="#0f67ff" /><Text style={styles.languageText}>Translate to {CLASSROOM_TRANSLATION_LANGUAGES.find((item) => item.code === targetLanguage)?.label}</Text></Pressable></View><Pressable onPress={props.onClose}><MaterialCommunityIcons name="close" size={23} color="#64748b" /></Pressable></View>
          <ScrollView ref={scroll} style={styles.messages} contentContainerStyle={styles.messageContent}>
            {!props.messages.length && <Text style={styles.empty}>Messages and lesson files appear here.</Text>}
            {props.messages.map((item) => {
              const mine = item.senderId === props.myUserId;
              const reply = findReply(item.replyToId);
              const material = item.attachmentMaterialId ? props.materials.find((value) => value.id === item.attachmentMaterialId) : null;
              return <View key={item.id} style={[styles.message, mine ? styles.mine : styles.theirs, item.pinnedAt && styles.pinned]}>
                {item.pinnedAt && <View style={styles.pinLabel}><MaterialCommunityIcons name="pin" size={10} color="#b45309" /><Text style={styles.pinText}>Pinned</Text></View>}
                <Text style={[styles.sender, mine && { color: "#dbeafe" }]}>{mine ? "You" : item.senderName}</Text>
                {reply && <View style={styles.replyPreview}><Text numberOfLines={1} style={styles.replyName}>{reply.senderName}</Text><Text numberOfLines={1} style={styles.replyBody}>{reply.message || reply.attachmentName}</Text></View>}
                {!!item.message && <Text style={[styles.body, mine && { color: "#fff" }]}>{item.message}</Text>}
                {translated[item.id] && <View style={styles.translation}><MaterialCommunityIcons name="translate" size={13} color="#0f67ff" /><Text style={styles.translationText}>{translated[item.id]}</Text></View>}
                {item.attachmentMaterialId && <Pressable style={styles.attachment} onPress={() => material ? props.onOpenMaterial(material) : Alert.alert("Attachment", "The file is still loading. Try again in a moment.")}><MaterialCommunityIcons name="paperclip" size={19} color="#0f67ff" /><View style={{ flex: 1 }}><Text style={styles.attachmentName} numberOfLines={1}>{item.attachmentName || "Classroom file"}</Text><Text style={styles.attachmentType}>{item.attachmentMimeType || "File"}</Text></View><MaterialCommunityIcons name="open-in-new" size={16} color="#64748b" /></Pressable>}
                <View style={styles.messageFooter}><Text style={[styles.time, mine && { color: "#dbeafe" }]}>{new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text><Pressable onPress={() => setReplyTo(item)}><MaterialCommunityIcons name="reply-outline" size={16} color={mine ? "#fff" : "#475569"} /></Pressable><Pressable onPress={() => translate(item)}>{translating === item.id ? <ActivityIndicator size="small" color={mine ? "#fff" : "#0f67ff"} /> : <MaterialCommunityIcons name="translate" size={16} color={mine ? "#fff" : "#0f67ff"} />}</Pressable><Pressable disabled={!props.canChat} onPress={() => setReactionFor(item)}><MaterialCommunityIcons name="emoticon-happy-outline" size={17} color={mine ? "#fff" : "#475569"} /></Pressable>{props.isTeacher && <Pressable onPress={() => props.session.chat.pin(props.classroomId, item.id, !item.pinnedAt).catch((error) => Alert.alert("Pin", error.message))}><MaterialCommunityIcons name={item.pinnedAt ? "pin-off-outline" : "pin-outline"} size={16} color={mine ? "#fff" : "#475569"} /></Pressable>}</View>
                {Object.entries(item.reactions).map(([reaction, users]) => users.length ? <View key={reaction} style={styles.reactionBadge}><Text style={styles.reactionText}>{reaction} {users.length}</Text></View> : null)}
              </View>;
            })}
          </ScrollView>
          {replyTo && <View style={styles.replying}><View style={{ flex: 1 }}><Text style={styles.replyingTitle}>Replying to {replyTo.senderName}</Text><Text numberOfLines={1} style={styles.replyingBody}>{replyTo.message || replyTo.attachmentName}</Text></View><Pressable onPress={() => setReplyTo(null)}><MaterialCommunityIcons name="close" size={18} color="#64748b" /></Pressable></View>}
          {!props.canChat && <View style={styles.disabled}><MaterialCommunityIcons name="message-lock-outline" size={16} color="#92400e" /><Text style={styles.disabledText}>The teacher has paused your class chat.</Text></View>}
          <View style={styles.helperWrap}><ConversationHelper originalValue={message} onOriginalChange={setMessage} translatedValue={translatedDraft} onTranslatedChange={setTranslatedDraft} originalPlaceholder={props.canChat ? "Message the class…" : "Chat paused"} translatedPlaceholder="Translated message…" onSendOriginal={sendValue} onSendTranslation={sendValue} onPickMedia={pickHelperMedia} disabled={!props.canChat || sending} initialTargetLang={targetLanguage} onTargetLangChange={setTargetLanguage} /></View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <Modal visible={languageOpen} transparent animationType="fade" onRequestClose={() => setLanguageOpen(false)}><Pressable style={styles.languageShade} onPress={() => setLanguageOpen(false)}><View style={styles.languageCard}><Text style={styles.languageTitle}>Translate messages to</Text>{CLASSROOM_TRANSLATION_LANGUAGES.map((language) => <Pressable key={language.code} style={[styles.languageChoice, targetLanguage === language.code && styles.languageChoiceActive]} onPress={() => { setTargetLanguage(language.code); setLanguageOpen(false); }}><Text style={[styles.languageChoiceText, targetLanguage === language.code && { color: "#fff" }]}>{language.label}</Text>{targetLanguage === language.code && <MaterialCommunityIcons name="check" size={18} color="#fff" />}</Pressable>)}</View></Pressable></Modal>
    <Modal visible={Boolean(reactionFor)} transparent animationType="fade" onRequestClose={() => setReactionFor(null)}><Pressable style={styles.reactionShade} onPress={() => setReactionFor(null)}><View style={styles.reactionCard}><Text style={styles.reactionTitle}>React to this message</Text><View style={styles.reactionChoices}>{CHAT_REACTIONS.map((reaction) => <Pressable key={reaction} style={styles.reactionChoice} onPress={() => { const item = reactionFor; setReactionFor(null); if (item) props.session.chat.react(props.classroomId, item.id, reaction).catch((error) => Alert.alert("Reaction", error.message)); }}><Text style={styles.reactionEmoji}>{reaction}</Text></Pressable>)}</View></View></Pressable></Modal>
  </>;
}

const styles = StyleSheet.create({
  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0f172a66" }, panel: { height: "78%", borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: "#f8fbff", overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 15, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe" }, title: { fontSize: 17, fontWeight: "900", color: "#111827" }, language: { marginTop: 3, flexDirection: "row", gap: 4, alignItems: "center" }, languageText: { color: "#0f67ff", fontSize: 8, fontWeight: "800" },
  messages: { flex: 1 }, messageContent: { padding: 12, gap: 9 }, empty: { textAlign: "center", marginTop: 40, color: "#94a3b8", fontWeight: "700" }, message: { maxWidth: "86%", borderRadius: 14, paddingHorizontal: 11, paddingVertical: 8 }, mine: { alignSelf: "flex-end", backgroundColor: "#0f67ff" }, theirs: { alignSelf: "flex-start", backgroundColor: "#fff", borderWidth: 1, borderColor: "#dbeafe" }, pinned: { borderColor: "#f59e0b", borderWidth: 2 }, pinLabel: { flexDirection: "row", alignItems: "center", gap: 3, marginBottom: 3 }, pinText: { color: "#b45309", fontSize: 7, fontWeight: "900" },
  sender: { color: "#64748b", fontSize: 8, fontWeight: "900", marginBottom: 2 }, body: { color: "#111827", fontSize: 12, lineHeight: 17 }, time: { color: "#94a3b8", fontSize: 8 }, messageFooter: { marginTop: 5, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 10 },
  replyPreview: { marginBottom: 5, padding: 6, borderLeftWidth: 3, borderLeftColor: "#93c5fd", borderRadius: 7, backgroundColor: "#ffffff33" }, replyName: { color: "#0f67ff", fontSize: 7, fontWeight: "900" }, replyBody: { color: "#64748b", fontSize: 8 }, translation: { marginTop: 7, padding: 8, borderRadius: 9, flexDirection: "row", alignItems: "flex-start", gap: 6, backgroundColor: "#fff" }, translationText: { flex: 1, color: "#1e3a8a", fontSize: 11, lineHeight: 16 },
  attachment: { marginTop: 7, minWidth: 210, padding: 8, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#fff", borderWidth: 1, borderColor: "#bfdbfe" }, attachmentName: { color: "#111827", fontSize: 10, fontWeight: "900" }, attachmentType: { marginTop: 2, color: "#64748b", fontSize: 7 }, reactionBadge: { marginTop: 4, alignSelf: "flex-start", paddingHorizontal: 7, paddingVertical: 3, borderRadius: 10, backgroundColor: "#fff" }, reactionText: { fontSize: 8, fontWeight: "800" },
  replying: { paddingHorizontal: 12, paddingVertical: 7, flexDirection: "row", alignItems: "center", backgroundColor: "#dbeafe" }, replyingTitle: { color: "#1e40af", fontSize: 8, fontWeight: "900" }, replyingBody: { color: "#64748b", fontSize: 8 }, disabled: { padding: 8, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, backgroundColor: "#fef3c7" }, disabledText: { color: "#92400e", fontSize: 9, fontWeight: "800" },
  helperWrap: { padding: 8, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#dbeafe" }, inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 7, padding: 10, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#dbeafe" }, attach: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" }, input: { flex: 1, maxHeight: 100, minHeight: 42, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: "#f1f5f9", color: "#111827" }, send: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#0f67ff" },
  languageShade: { flex: 1, alignItems: "center", justifyContent: "center", padding: 25, backgroundColor: "#0f172a88" }, languageCard: { width: "100%", maxWidth: 420, maxHeight: "80%", padding: 15, borderRadius: 20, gap: 6, backgroundColor: "#fff" }, languageTitle: { marginBottom: 5, color: "#111827", fontSize: 16, fontWeight: "900" }, languageChoice: { minHeight: 39, paddingHorizontal: 12, borderRadius: 11, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#eff6ff" }, languageChoiceActive: { backgroundColor: "#0f67ff" }, languageChoiceText: { color: "#334155", fontSize: 10, fontWeight: "900" },
  reactionShade: { flex: 1, alignItems: "center", justifyContent: "center", padding: 25, backgroundColor: "#0f172a88" }, reactionCard: { width: "100%", maxWidth: 390, padding: 16, borderRadius: 20, backgroundColor: "#fff" }, reactionTitle: { marginBottom: 12, color: "#111827", fontSize: 15, fontWeight: "900" }, reactionChoices: { flexDirection: "row", justifyContent: "space-between", gap: 6 }, reactionChoice: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" }, reactionEmoji: { fontSize: 22 },
});
