import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Linking from "expo-linking";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Pdf from "react-native-pdf";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import type { ClassroomMaterial, ClassroomPresentation, MaterialProgress } from "./ClassroomTypes";
import type { ClassroomSession } from "./ClassroomSession";

type Props = { visible: boolean; material: ClassroomMaterial | null; presentation: ClassroomPresentation | null; session: ClassroomSession; classroomId: string; canPresent: boolean; onClose: () => void };

const EMPTY_PROGRESS: Omit<MaterialProgress, "materialId" | "userId" | "updatedAt"> = { page: 1, zoom: 1, bookmarks: [], annotations: [] };

export function MaterialViewer({ visible, material, presentation, session, classroomId, canPresent, onClose }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageDraft, setPageDraft] = useState("1");
  const [zoom, setZoom] = useState(1);
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [annotations, setAnnotations] = useState<MaterialProgress["annotations"]>([]);
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const webRef = useRef<any>(null);
  const isPresented = Boolean(material && presentation?.active && presentation.materialId === material.id);

  useEffect(() => {
    if (!visible || !material) return;
    let active = true;
    setLoading(true); setUrl(null); setLoadError(null);
    Promise.all([session.materials.signedUrl(material), session.materials.loadProgress(material.id)])
      .then(([nextUrl, progress]) => { if (!active) return; const nextPage = progress?.page || 1; const nextAnnotations = progress?.annotations || []; setUrl(nextUrl); setPage(nextPage); setPageDraft(String(nextPage)); setZoom(progress?.zoom || 1); setBookmarks(progress?.bookmarks || []); setAnnotations(nextAnnotations); const annotation = nextAnnotations.find((item: any) => Number(item.page) === nextPage); setNote(String((annotation as any)?.note || "")); setSearch(""); })
      .catch((error: any) => setLoadError(error?.message || "This file could not be opened."))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [material?.id, session, visible]);

  useEffect(() => { if (isPresented && presentation) { setPage(presentation.page); setPageDraft(String(presentation.page)); setZoom(presentation.zoom); const annotation = annotations.find((item: any) => Number(item.page) === presentation.page); setNote(String((annotation as any)?.note || "")); } }, [annotations, isPresented, presentation?.page, presentation?.zoom]);
  const pageUrl = useMemo(() => url ? `${url}#page=${page}&zoom=${Math.round(zoom * 100)}` : null, [page, url, zoom]);

  const save = async (nextPage = page, nextZoom = zoom, nextBookmarks = bookmarks, nextNote = note, annotationPage = page) => {
    if (!material) return;
    const nextAnnotations = annotations.filter((item: any) => Number(item.page) !== annotationPage);
    if (nextNote.trim()) nextAnnotations.push({ page: annotationPage, type: "note", note: nextNote.trim(), updatedAt: new Date().toISOString() });
    setAnnotations(nextAnnotations);
    await session.materials.saveProgress(material.id, { page: nextPage, zoom: nextZoom, bookmarks: nextBookmarks, annotations: nextAnnotations });
    return nextAnnotations;
  };
  const setSharedPage = async (next: number) => {
    const value = Math.max(1, next); const nextAnnotations = await save(value, zoom, bookmarks, note, page); setPage(value); setPageDraft(String(value)); const annotation = nextAnnotations?.find((item: any) => Number(item.page) === value); setNote(String((annotation as any)?.note || ""));
    if (isPresented && canPresent) await session.setPresentation({ materialId: material!.id, page: value, zoom, active: true, layoutMode: "presentation" });
  };
  const toggleBookmark = async () => { const next = bookmarks.includes(page) ? bookmarks.filter((value) => value !== page) : [...bookmarks, page].sort((a, b) => a - b); setBookmarks(next); await save(page, zoom, next); };
  const setSharedZoom = async (next: number) => { const value = Math.max(0.5, Math.min(3, next)); setZoom(value); await save(page, value); if (isPresented && canPresent) await session.setPresentation({ materialId: material!.id, page, zoom: value, active: true, layoutMode: "presentation" }); };
  const present = async () => { if (!material) return; if (isPresented) await session.setPresentation({ materialId: null, page: 1, zoom: 1, active: false, layoutMode: "board" }); else await session.setPresentation({ materialId: material.id, page, zoom, active: true, layoutMode: "presentation" }); };
  const findInDocument = () => {
    const query = search.trim();
    if (!query || !webRef.current) return;
    webRef.current.injectJavaScript(`window.find(${JSON.stringify(query)}, false, false, true, false, true, false); true;`);
  };

  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={styles.container}>
      <View style={styles.header}><Pressable style={styles.headerButton} onPress={onClose}><MaterialCommunityIcons name="close" size={22} color="#1e293b" /></Pressable><View style={styles.titleWrap}><Text style={styles.title} numberOfLines={1}>{material?.title || "Material"}</Text><Text style={styles.subtitle}>{isPresented ? "Live for the whole class" : "Private view"}</Text></View>{url && <Pressable style={styles.headerButton} onPress={() => Linking.openURL(url)}><MaterialCommunityIcons name="open-in-new" size={20} color="#0f67ff" /></Pressable>}{canPresent && <Pressable style={[styles.present, isPresented && styles.stopPresenting]} onPress={() => present().catch((error) => Alert.alert("Present", error.message))}><MaterialCommunityIcons name={isPresented ? "stop-circle-outline" : "presentation-play"} size={17} color="#fff" /><Text style={styles.presentText}>{isPresented ? "Stop" : "Present"}</Text></Pressable>}</View>
      <View style={styles.toolbar}><Pressable style={styles.tool} onPress={() => setSharedPage(page - 1)}><MaterialCommunityIcons name="chevron-left" size={21} color="#1e293b" /></Pressable><View style={styles.pageBox}><Text style={styles.pageLabel}>Page</Text><TextInput value={pageDraft} keyboardType="number-pad" style={styles.pageInput} onChangeText={setPageDraft} onSubmitEditing={() => setSharedPage(Number(pageDraft) || 1)} onEndEditing={() => setSharedPage(Number(pageDraft) || 1)} /></View><Pressable style={styles.tool} onPress={() => setSharedPage(page + 1)}><MaterialCommunityIcons name="chevron-right" size={21} color="#1e293b" /></Pressable><Pressable style={styles.tool} onPress={() => setSharedZoom(zoom - 0.25).catch(() => undefined)}><MaterialCommunityIcons name="magnify-minus-outline" size={20} color="#1e293b" /></Pressable><Text style={styles.zoom}>{Math.round(zoom * 100)}%</Text><Pressable style={styles.tool} onPress={() => setSharedZoom(zoom + 0.25).catch(() => undefined)}><MaterialCommunityIcons name="magnify-plus-outline" size={20} color="#1e293b" /></Pressable><Pressable style={[styles.tool, bookmarks.includes(page) && styles.toolActive]} onPress={() => toggleBookmark().catch(() => undefined)}><MaterialCommunityIcons name={bookmarks.includes(page) ? "bookmark" : "bookmark-outline"} size={20} color={bookmarks.includes(page) ? "#fff" : "#1e293b"} /></Pressable></View>
      {material?.kind !== "image" && material?.kind !== "pdf" && <View style={styles.searchRow}><MaterialCommunityIcons name="file-search-outline" size={18} color="#0f67ff" /><TextInput value={search} onChangeText={setSearch} onSubmitEditing={findInDocument} returnKeyType="search" style={styles.searchInput} placeholder="Find in this open document…" /><Pressable style={styles.findButton} onPress={findInDocument}><Text style={styles.findText}>Find next</Text></Pressable></View>}
      <View style={styles.viewer}>{loading ? <ActivityIndicator size="large" color="#0f67ff" /> : loadError ? <Text style={styles.error}>{loadError}</Text> : !pageUrl ? <Text style={styles.error}>File preview unavailable.</Text> : material?.kind === "image" ? <Image source={{ uri: pageUrl }} resizeMode="contain" style={styles.image} /> : material?.kind === "pdf" ? <Pdf source={{ uri: url!, cache: true }} page={page} scale={zoom} minScale={0.5} maxScale={3} enablePaging horizontal={false} trustAllCerts={false} style={styles.pdf} onPageChanged={(next) => { setPage(next); setPageDraft(String(next)); if (isPresented && canPresent) session.setPresentation({ materialId: material.id, page: next, zoom, active: true, layoutMode: "presentation" }).catch(() => undefined); }} onError={(error) => setLoadError(String(error))} /> : <WebView ref={webRef} key={pageUrl} source={{ uri: pageUrl }} style={styles.web} allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} originWhitelist={["*"]} />}</View>
      <View style={styles.notes}><MaterialCommunityIcons name="pencil-outline" size={17} color="#0f67ff" /><TextInput style={styles.noteInput} value={note} onChangeText={setNote} placeholder="Private note or annotation for this page…" onEndEditing={() => save().catch(() => undefined)} /><Pressable style={styles.saveNote} onPress={() => save().catch((error) => Alert.alert("Annotation", error.message))}><Text style={styles.saveText}>Save</Text></Pressable></View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#eaf3ff" }, header: { minHeight: 64, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe" }, headerButton: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" }, titleWrap: { flex: 1 }, title: { color: "#111827", fontSize: 15, fontWeight: "900" }, subtitle: { marginTop: 2, color: "#64748b", fontSize: 9, fontWeight: "800" }, present: { minHeight: 40, paddingHorizontal: 12, borderRadius: 13, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#0f67ff" }, stopPresenting: { backgroundColor: "#dc2626" }, presentText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  toolbar: { minHeight: 52, padding: 7, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#fff" }, tool: { width: 39, height: 39, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f5f9" }, toolActive: { backgroundColor: "#0f67ff" }, pageBox: { minWidth: 58, height: 39, paddingHorizontal: 5, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f5f9" }, pageLabel: { color: "#64748b", fontSize: 7, fontWeight: "800" }, pageInput: { minWidth: 45, padding: 0, textAlign: "center", color: "#111827", fontWeight: "900" }, zoom: { minWidth: 38, textAlign: "center", color: "#334155", fontSize: 10, fontWeight: "900" },
  searchRow: { minHeight: 48, paddingHorizontal: 10, paddingBottom: 7, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#fff" }, searchInput: { flex: 1, minHeight: 38, paddingHorizontal: 11, borderRadius: 11, backgroundColor: "#f1f5f9", color: "#111827" }, findButton: { minHeight: 38, paddingHorizontal: 12, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "#dbeafe" }, findText: { color: "#0f67ff", fontSize: 9, fontWeight: "900" },
  viewer: { flex: 1, margin: 8, borderRadius: 16, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#fff", borderWidth: 1, borderColor: "#bfdbfe" }, image: { width: "100%", height: "100%" }, pdf: { flex: 1, alignSelf: "stretch", backgroundColor: "#fff" }, web: { flex: 1, width: "100%" }, error: { padding: 20, color: "#64748b", fontWeight: "800", textAlign: "center" },
  notes: { minHeight: 58, padding: 8, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#dbeafe" }, noteInput: { flex: 1, minHeight: 41, paddingHorizontal: 11, borderRadius: 12, backgroundColor: "#f1f5f9", color: "#111827" }, saveNote: { paddingHorizontal: 15, paddingVertical: 12, borderRadius: 12, backgroundColor: "#0f67ff" }, saveText: { color: "#fff", fontSize: 10, fontWeight: "900" },
});
