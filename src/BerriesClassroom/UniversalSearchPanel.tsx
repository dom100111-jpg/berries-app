import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, Image, PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { ClassroomMaterial, TeachingToolKind } from "./ClassroomTypes";
import type { ClassroomSession } from "./ClassroomSession";
import { UniversalSearchEngine } from "./UniversalSearchEngine";
import type { WebSearchTarget } from "./WebSearchProvider";

type Props = {
  visible: boolean;
  session: ClassroomSession;
  materials: ClassroomMaterial[];
  canUseBoard: boolean;
  canPresent: boolean;
  onClose: () => void;
  onOpenMaterial: (material: ClassroomMaterial) => void;
  onBoardMaterial: (material: ClassroomMaterial) => void;
  onPresentMaterial: (material: ClassroomMaterial) => void;
  onTeachingTool: (kind: TeachingToolKind) => void;
  onWebResource: (target: WebSearchTarget) => void;
};

export function UniversalSearchPanel(props: Props) {
  const engine = useMemo(() => new UniversalSearchEngine(), []);
  const [query, setQuery] = useState("");
  const position = useRef(new Animated.ValueXY({ x: 12, y: 12 })).current;
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => position.setOffset({ x: (position.x as any)._value, y: (position.y as any)._value }),
    onPanResponderMove: Animated.event([null, { dx: position.x, dy: position.y }], { useNativeDriver: false }),
    onPanResponderRelease: () => position.flattenOffset(),
  })).current;
  const results = useMemo(() => engine.search(props.materials, query), [engine, props.materials, query]);
  useEffect(() => { if (!props.visible) setQuery(""); }, [props.visible]);
  if (!props.visible) return null;

  return <Animated.View style={[styles.panel, { transform: position.getTranslateTransform() }]}>
    <View style={styles.dragBar} {...pan.panHandlers}>
      <View style={styles.dragTitle}><MaterialCommunityIcons name="magnify" size={18} color="#0f67ff" /><Text style={styles.title}>Universal Search</Text></View>
      <Pressable onPress={props.onClose} style={styles.close}><MaterialCommunityIcons name="close" size={20} color="#475569" /></Pressable>
    </View>
    <View style={styles.searchBox}><MaterialCommunityIcons name="magnify" size={18} color="#64748b" /><TextInput autoFocus value={query} onChangeText={setQuery} placeholder="Search materials, tools, games, and the web…" style={styles.input} /></View>
    <Text style={styles.hint}>Results open on top of the classroom board. The board never disappears.</Text>
    <ScrollView style={styles.results} contentContainerStyle={styles.resultsContent} keyboardShouldPersistTaps="handled">
      {!results.length && <View style={styles.empty}><MaterialCommunityIcons name="magnify-close" size={36} color="#93c5fd" /><Text style={styles.emptyTitle}>Nothing found</Text><Text style={styles.emptyText}>Try a lesson topic, material title, classroom tool, or game.</Text></View>}
      {results.map((result) => result.type === "material" ? <MaterialResult key={result.id} material={result.material} session={props.session} subtitle={result.subtitle} canUseBoard={props.canUseBoard} canPresent={props.canPresent} onOpen={() => props.onOpenMaterial(result.material)} onBoard={() => props.onBoardMaterial(result.material)} onPresent={() => props.onPresentMaterial(result.material)} /> : result.type === "tool" ? <Pressable key={result.id} style={styles.resultCard} onPress={() => props.onTeachingTool(result.tool)}>
        <View style={[styles.toolPreview, { backgroundColor: `${result.color}18` }]}><MaterialCommunityIcons name={result.icon as any} size={30} color={result.color} /></View>
        <View style={styles.info}><Text style={styles.resultTitle} numberOfLines={2}>{result.title}</Text><Text style={styles.resultSubtitle}>{result.subtitle}</Text><Text style={styles.actionText}>Add directly to board</Text></View>
        <MaterialCommunityIcons name="plus-circle" size={24} color="#0f67ff" />
      </Pressable> : result.type === "game" ? <Pressable key={result.id} style={styles.resultCard} onPress={() => props.onWebResource(result.target)}>
        <View style={[styles.webPreview, { backgroundColor: `${result.color}16`, borderColor: `${result.color}55` }]}><MaterialCommunityIcons name={result.icon as any} size={29} color={result.color} /></View>
        <View style={styles.info}><Text style={styles.resultTitle} numberOfLines={2}>{result.title}</Text><Text style={styles.resultSubtitle}>{result.subtitle}</Text><Text style={[styles.actionText, { color: result.color }]}>Launch game above the board</Text></View>
        <MaterialCommunityIcons name="gamepad-variant" size={23} color={result.color} />
      </Pressable> : <Pressable key={result.id} style={styles.resultCard} onPress={() => props.onWebResource(result.target)}>
        <View style={styles.webPreview}><MaterialCommunityIcons name={result.icon as any} size={29} color="#0f67ff" /></View>
        <View style={styles.info}><Text style={styles.resultTitle} numberOfLines={2}>{result.title}</Text><Text style={styles.resultSubtitle}>{result.subtitle}</Text><Text style={styles.actionText}>Open live resource above the board</Text></View>
        <MaterialCommunityIcons name="open-in-new" size={23} color="#0f67ff" />
      </Pressable>)}
    </ScrollView>
  </Animated.View>;
}

function MaterialResult({ material, session, subtitle, canUseBoard, canPresent, onOpen, onBoard, onPresent }: { material: ClassroomMaterial; session: ClassroomSession; subtitle: string; canUseBoard: boolean; canPresent: boolean; onOpen: () => void; onBoard: () => void; onPresent: () => void }) {
  const [preview, setPreview] = useState<string | null>(() => String(material.metadata?.thumbnailUrl || material.metadata?.previewUrl || "") || null);
  const [loading, setLoading] = useState(material.kind === "image" && !preview);
  useEffect(() => {
    let alive = true;
    if (preview || material.kind !== "image" || !material.storagePath) { setLoading(false); return; }
    session.materials.signedUrl(material, 900).then((url) => { if (alive) setPreview(url); }).catch(() => undefined).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [material, preview, session]);
  return <View style={styles.resultCard}>
    <Pressable onPress={onOpen} style={styles.preview}>{loading ? <ActivityIndicator color="#0f67ff" /> : preview ? <Image source={{ uri: preview }} style={styles.previewImage} resizeMode="cover" /> : <DocumentPreview material={material} />}</Pressable>
    <View style={styles.info}><Text style={styles.resultTitle} numberOfLines={2}>{material.title}</Text><Text style={styles.resultSubtitle}>{subtitle}</Text><View style={styles.actions}><MiniAction label="Open" icon="eye-outline" onPress={onOpen} />{canUseBoard && <MiniAction label="Board" icon="monitor-share" onPress={onBoard} />}{canPresent && <MiniAction label="Present" icon="presentation-play" onPress={onPresent} />}</View></View>
  </View>;
}
function DocumentPreview({ material }: { material: ClassroomMaterial }) { const icon = material.kind === "pdf" ? "file-pdf-box" : material.kind === "video" ? "play-box-outline" : material.kind === "audio" ? "music-box-outline" : material.kind === "presentation" ? "file-powerpoint-box" : material.kind === "spreadsheet" ? "file-excel-box" : material.kind === "document" ? "file-word-box" : "book-open-page-variant-outline"; return <View style={styles.documentPreview}><MaterialCommunityIcons name={icon as any} size={31} color="#0f67ff" /><Text style={styles.documentKind}>{material.kind.toUpperCase()}</Text></View>; }
function MiniAction({ label, icon, onPress }: { label: string; icon: string; onPress: () => void }) { return <Pressable style={styles.action} onPress={onPress}><MaterialCommunityIcons name={icon as any} size={14} color="#1d4ed8" /><Text style={styles.actionLabel}>{label}</Text></Pressable>; }

const styles = StyleSheet.create({
  panel: { position: "absolute", zIndex: 80, top: 0, left: 0, width: "92%", maxWidth: 520, height: "76%", borderRadius: 18, overflow: "hidden", backgroundColor: "#f8fbff", borderWidth: 1, borderColor: "#93c5fd", shadowColor: "#0f172a", shadowOpacity: 0.22, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 18 },
  dragBar: { minHeight: 48, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe" }, dragTitle: { flexDirection: "row", alignItems: "center", gap: 7 }, title: { color: "#111827", fontSize: 14, fontWeight: "900" }, close: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f5f9" },
  searchBox: { margin: 10, marginBottom: 5, minHeight: 44, paddingHorizontal: 11, borderRadius: 13, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#fff", borderWidth: 1, borderColor: "#bfdbfe" }, input: { flex: 1, color: "#111827", fontSize: 12 }, hint: { paddingHorizontal: 12, paddingBottom: 7, color: "#64748b", fontSize: 8.5, fontWeight: "700" },
  results: { flex: 1 }, resultsContent: { padding: 10, paddingBottom: 24, gap: 8 }, resultCard: { minHeight: 82, padding: 8, borderRadius: 14, flexDirection: "row", alignItems: "center", gap: 9, backgroundColor: "#fff", borderWidth: 1, borderColor: "#dbeafe" }, preview: { width: 76, height: 62, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" }, previewImage: { width: "100%", height: "100%" }, documentPreview: { width: "100%", height: "100%", alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" }, documentKind: { marginTop: 2, color: "#1d4ed8", fontSize: 7, fontWeight: "900" }, toolPreview: { width: 66, height: 62, borderRadius: 12, alignItems: "center", justifyContent: "center" }, webPreview: { width: 66, height: 62, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff", borderWidth: 1, borderColor: "#bfdbfe" }, info: { flex: 1 }, resultTitle: { color: "#111827", fontSize: 11.5, fontWeight: "900" }, resultSubtitle: { marginTop: 3, color: "#64748b", fontSize: 8, fontWeight: "800", textTransform: "capitalize" }, actionText: { marginTop: 7, color: "#0f67ff", fontSize: 8.5, fontWeight: "900" }, actions: { marginTop: 7, flexDirection: "row", flexWrap: "wrap", gap: 5 }, action: { paddingHorizontal: 7, paddingVertical: 5, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: "#eff6ff" }, actionLabel: { color: "#1d4ed8", fontSize: 7.5, fontWeight: "900" },
  empty: { paddingTop: 38, paddingHorizontal: 28, alignItems: "center" }, emptyTitle: { marginTop: 8, color: "#1e293b", fontSize: 14, fontWeight: "900" }, emptyText: { marginTop: 5, color: "#64748b", fontSize: 9, textAlign: "center", lineHeight: 14 },
});
