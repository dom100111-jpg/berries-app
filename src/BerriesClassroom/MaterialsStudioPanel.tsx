import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { ClassroomMaterial, ClassroomMaterialFolder, TeachingToolKind } from "./ClassroomTypes";
import type { ClassroomSession } from "./ClassroomSession";
import { TEACHING_TOOL_CATEGORIES, TEACHING_TOOLS, type TeachingToolCategory } from "./TeachingTools";

type Tab = "class" | "mine" | "tools";

type Props = {
  visible: boolean;
  session: ClassroomSession;
  classroomId: string;
  myUserId: string;
  materials: ClassroomMaterial[];
  folders: ClassroomMaterialFolder[];
  canShare: boolean;
  canPresent: boolean;
  canUseBoard: boolean;
  onClose: () => void;
  onOpen: (material: ClassroomMaterial) => void;
  onPresent: (material: ClassroomMaterial) => void;
  onBoard: (material: ClassroomMaterial) => void;
  onTeachingTool: (kind: TeachingToolKind) => void;
};

function kindIcon(kind: ClassroomMaterial["kind"]): string {
  return kind === "pdf" ? "file-pdf-box" : kind === "image" ? "file-image-outline" : kind === "audio" ? "file-music-outline" : kind === "video" ? "file-video-outline" : kind === "presentation" ? "file-powerpoint-box" : kind === "spreadsheet" ? "file-excel-box" : kind === "document" ? "file-word-box" : kind === "book" ? "book-open-page-variant-outline" : "file-outline";
}

export function MaterialsStudioPanel(props: Props) {
  const [tab, setTab] = useState<Tab>("class");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [toolCategory, setToolCategory] = useState<TeachingToolCategory | "all">("all");
  const [folderDialog, setFolderDialog] = useState(false);
  const [folderName, setFolderName] = useState("");
  const values = useMemo(() => props.materials.filter((item) => {
    const scopeMatch = tab === "class" ? item.scope === "classroom" : tab === "mine" ? item.ownerUserId === props.myUserId : false;
    const folderMatch = tab !== "mine" || item.folderId === activeFolder;
    return scopeMatch && folderMatch && (!query.trim() || `${item.title} ${item.kind}`.toLowerCase().includes(query.trim().toLowerCase()));
  }), [activeFolder, props.materials, props.myUserId, query, tab]);
  const myFolders = useMemo(() => props.folders.filter((item) => item.ownerUserId === props.myUserId && !item.parentId), [props.folders, props.myUserId]);
  const toolValues = useMemo(() => TEACHING_TOOLS.filter((item) => (toolCategory === "all" || item.category === toolCategory) && (!query.trim() || `${item.title} ${item.category}`.toLowerCase().includes(query.trim().toLowerCase()))), [query, toolCategory]);

  const upload = async () => {
    if (busy) return;
    setBusy(true);
    setUploadProgress(0);
    try {
      const picked = await props.session.materials.pickFile();
      if (!picked) return;
      await props.session.materials.upload(props.classroomId, picked, { scope: "private", folderId: activeFolder, onProgress: setUploadProgress });
      await props.session.reloadMaterials();
      setTab("mine");
    } catch (error: any) { Alert.alert("Upload material", error?.message || "The material could not be uploaded."); }
    finally { setBusy(false); setUploadProgress(null); }
  };

  const share = async (material: ClassroomMaterial, shared: boolean) => {
    try { await props.session.materials.share(props.classroomId, material.id, shared); await props.session.reloadMaterials(); }
    catch (error: any) { Alert.alert("Class shelf", error?.message || "The shelf could not be updated."); }
  };
  const createFolder = async () => {
    if (!folderName.trim()) return;
    setBusy(true);
    try { await props.session.materials.createFolder(folderName); await props.session.reloadMaterials(); setFolderName(""); setFolderDialog(false); }
    catch (error: any) { Alert.alert("New shelf folder", error?.message || "The folder could not be created."); }
    finally { setBusy(false); }
  };
  const remove = (material: ClassroomMaterial) => Alert.alert("Delete this material?", "It will be removed from your shelf and from this classroom. This cannot be undone.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: async () => { try { await props.session.materials.remove(material); await props.session.reloadMaterials(); } catch (error: any) { Alert.alert("Delete material", error?.message || "The file could not be deleted."); } } },
  ]);

  return <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
    <View style={styles.shade}><View style={styles.panel}>
      <View style={styles.header}><View><Text style={styles.title}>Materials studio</Text><Text style={styles.subtitle}>Books, files and physical teaching tools</Text></View><Pressable onPress={props.onClose}><MaterialCommunityIcons name="close" size={25} color="#64748b" /></Pressable></View>
      <View style={styles.tabs}>
        <TabButton label="Class shelf" icon="bookshelf" active={tab === "class"} onPress={() => setTab("class")} />
        <TabButton label="My shelf" icon="folder-account-outline" active={tab === "mine"} onPress={() => setTab("mine")} />
        <TabButton label="Tools" icon="ruler-square" active={tab === "tools"} onPress={() => setTab("tools")} />
      </View>
      <View style={styles.searchRow}><View style={styles.search}><MaterialCommunityIcons name="magnify" size={18} color="#64748b" /><TextInput style={styles.searchInput} placeholder={tab === "tools" ? "Find a teaching object…" : "Find a book or file…"} value={query} onChangeText={setQuery} /></View>{tab !== "tools" && <Pressable style={styles.upload} onPress={upload} disabled={busy}>{busy ? <><ActivityIndicator color="#fff" size="small" /><Text style={styles.uploadText}>{uploadProgress == null ? "Preparing" : `${Math.round(uploadProgress * 100)}%`}</Text></> : <><MaterialCommunityIcons name="upload" size={18} color="#fff" /><Text style={styles.uploadText}>Upload</Text></>}</Pressable>}</View>
      {tab === "mine" && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.folderStrip} contentContainerStyle={styles.folderContent}><Pressable style={[styles.folderChip, !activeFolder && styles.folderActive]} onPress={() => setActiveFolder(null)}><MaterialCommunityIcons name="folder-home-outline" size={16} color={!activeFolder ? "#fff" : "#1d4ed8"} /><Text style={[styles.folderText, !activeFolder && { color: "#fff" }]}>Main shelf</Text></Pressable>{myFolders.map((folder) => <Pressable key={folder.id} style={[styles.folderChip, activeFolder === folder.id && styles.folderActive]} onPress={() => setActiveFolder(folder.id)}><MaterialCommunityIcons name="folder-outline" size={16} color={activeFolder === folder.id ? "#fff" : "#1d4ed8"} /><Text style={[styles.folderText, activeFolder === folder.id && { color: "#fff" }]} numberOfLines={1}>{folder.name}</Text></Pressable>)}<Pressable style={styles.newFolder} onPress={() => setFolderDialog(true)}><MaterialCommunityIcons name="folder-plus-outline" size={17} color="#0f67ff" /><Text style={styles.newFolderText}>New folder</Text></Pressable></ScrollView>}
      {tab === "tools" && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.folderStrip} contentContainerStyle={styles.folderContent}>{TEACHING_TOOL_CATEGORIES.map((category) => <Pressable key={category.key} style={[styles.categoryChip, toolCategory === category.key && styles.folderActive]} onPress={() => setToolCategory(category.key)}><Text style={[styles.folderText, toolCategory === category.key && { color: "#fff" }]}>{category.title}</Text></Pressable>)}</ScrollView>}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {tab === "tools" ? <>{!toolValues.length && <View style={styles.empty}><MaterialCommunityIcons name="magnify-close" size={44} color="#93c5fd" /><Text style={styles.emptyTitle}>No teaching objects found</Text></View>}<View style={styles.toolGrid}>{toolValues.map((item) => <Pressable key={item.key} style={styles.toolCard} onPress={() => props.onTeachingTool(item.key)}><View style={[styles.toolIcon, { backgroundColor: `${item.color}18` }]}><MaterialCommunityIcons name={item.icon as any} size={28} color={item.color} /></View><Text style={styles.toolTitle}>{item.title}</Text><Text style={styles.toolHint}>{item.category.replace("_", " ")} · Add to board</Text></Pressable>)}</View></> : <>
          {!values.length && <View style={styles.empty}><MaterialCommunityIcons name={tab === "class" ? "bookshelf" : "folder-upload-outline"} size={45} color="#93c5fd" /><Text style={styles.emptyTitle}>{tab === "class" ? "The class shelf is empty" : "Your shelf is empty"}</Text><Text style={styles.emptyText}>{tab === "class" ? "Share an item from My shelf so everyone in this classroom can open it." : "Upload PDFs, photos, audio, video, PowerPoint, Word or spreadsheet files."}</Text></View>}
          {values.map((material) => <View key={material.id} style={styles.material}>
            <View style={styles.fileIcon}><MaterialCommunityIcons name={kindIcon(material.kind) as any} size={27} color="#0f67ff" /></View>
            <View style={styles.fileInfo}><Text style={styles.fileTitle} numberOfLines={2}>{material.title}</Text><Text style={styles.fileMeta}>{material.kind.toUpperCase()} · {material.sizeBytes ? `${Math.max(0.1, material.sizeBytes / 1024 / 1024).toFixed(1)} MB` : "Built in"}</Text></View>
            <View style={styles.fileActions}><SmallAction icon="eye-outline" label="Open" onPress={() => props.onOpen(material)} />{props.canUseBoard && <SmallAction icon="monitor-share" label="Board" onPress={() => props.onBoard(material)} />}{props.canPresent && <SmallAction icon="presentation-play" label="Present" onPress={() => props.onPresent(material)} />}{material.ownerUserId === props.myUserId && props.canShare && <SmallAction icon="bookshelf" label={material.scope === "classroom" ? "Unshare" : "Share"} onPress={() => share(material, material.scope !== "classroom")} />}{material.ownerUserId === props.myUserId && <SmallAction icon="delete-outline" label="Delete" onPress={() => remove(material)} />}</View>
          </View>)}
        </>}
      </ScrollView>
      <Modal visible={folderDialog} transparent animationType="fade" onRequestClose={() => setFolderDialog(false)}><View style={styles.dialogShade}><View style={styles.dialog}><Text style={styles.dialogTitle}>Create shelf folder</Text><TextInput autoFocus value={folderName} onChangeText={setFolderName} placeholder="Example: Mathematics books" style={styles.dialogInput} /><View style={styles.dialogActions}><Pressable style={styles.cancelFolder} onPress={() => setFolderDialog(false)}><Text style={styles.cancelFolderText}>Cancel</Text></Pressable><Pressable style={styles.createFolder} onPress={() => createFolder()} disabled={busy || !folderName.trim()}><Text style={styles.createFolderText}>Create</Text></Pressable></View></View></View></Modal>
    </View></View>
  </Modal>;
}

function TabButton({ label, icon, active, onPress }: { label: string; icon: string; active: boolean; onPress: () => void }) {
  return <Pressable style={[styles.tab, active && styles.tabActive]} onPress={onPress}><MaterialCommunityIcons name={icon as any} size={18} color={active ? "#fff" : "#475569"} /><Text style={[styles.tabText, active && { color: "#fff" }]}>{label}</Text></Pressable>;
}
function SmallAction({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return <Pressable style={styles.smallAction} onPress={onPress}><MaterialCommunityIcons name={icon as any} size={17} color="#1d4ed8" /><Text style={styles.smallLabel}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0f172a77" }, panel: { height: "91%", borderTopLeftRadius: 25, borderTopRightRadius: 25, overflow: "hidden", backgroundColor: "#f8fbff" },
  header: { padding: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe" }, title: { color: "#0f172a", fontSize: 19, fontWeight: "900" }, subtitle: { marginTop: 2, color: "#64748b", fontSize: 10, fontWeight: "700" },
  tabs: { padding: 9, flexDirection: "row", gap: 7, backgroundColor: "#fff" }, tab: { flex: 1, minHeight: 42, borderRadius: 12, flexDirection: "row", gap: 5, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" }, tabActive: { backgroundColor: "#0f67ff" }, tabText: { color: "#475569", fontSize: 10, fontWeight: "900" },
  searchRow: { paddingHorizontal: 10, paddingBottom: 9, flexDirection: "row", gap: 8, backgroundColor: "#fff" }, search: { flex: 1, minHeight: 42, paddingHorizontal: 11, borderRadius: 13, flexDirection: "row", alignItems: "center", backgroundColor: "#f1f5f9" }, searchInput: { flex: 1, paddingHorizontal: 7, color: "#111827" }, upload: { minWidth: 95, paddingHorizontal: 12, borderRadius: 13, flexDirection: "row", gap: 5, alignItems: "center", justifyContent: "center", backgroundColor: "#0f67ff" }, uploadText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  folderStrip: { maxHeight: 51, backgroundColor: "#fff" }, folderContent: { paddingHorizontal: 10, paddingBottom: 9, gap: 6, alignItems: "center" }, folderChip: { maxWidth: 160, height: 36, paddingHorizontal: 10, borderRadius: 11, flexDirection: "row", gap: 5, alignItems: "center", backgroundColor: "#eff6ff" }, categoryChip: { height: 36, paddingHorizontal: 12, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" }, folderActive: { backgroundColor: "#0f67ff" }, folderText: { color: "#1d4ed8", fontSize: 9, fontWeight: "900" }, newFolder: { height: 36, paddingHorizontal: 10, borderRadius: 11, flexDirection: "row", gap: 5, alignItems: "center", borderWidth: 1, borderColor: "#93c5fd" }, newFolderText: { color: "#0f67ff", fontSize: 9, fontWeight: "900" },
  scroll: { flex: 1 }, content: { padding: 11, paddingBottom: 36, gap: 9 }, empty: { marginTop: 50, paddingHorizontal: 35, alignItems: "center" }, emptyTitle: { marginTop: 10, color: "#1e293b", fontSize: 15, fontWeight: "900" }, emptyText: { marginTop: 5, color: "#64748b", textAlign: "center", lineHeight: 18 },
  material: { padding: 10, borderRadius: 15, flexDirection: "row", alignItems: "center", gap: 9, backgroundColor: "#fff", borderWidth: 1, borderColor: "#dbeafe" }, fileIcon: { width: 45, height: 45, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" }, fileInfo: { flex: 1 }, fileTitle: { color: "#111827", fontSize: 12, fontWeight: "900" }, fileMeta: { marginTop: 3, color: "#64748b", fontSize: 8, fontWeight: "800" }, fileActions: { maxWidth: 210, flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 4 }, smallAction: { minWidth: 48, paddingHorizontal: 5, paddingVertical: 6, borderRadius: 9, alignItems: "center", backgroundColor: "#eff6ff" }, smallLabel: { marginTop: 1, color: "#1d4ed8", fontSize: 7, fontWeight: "900" },
  toolGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 }, toolCard: { width: "47.5%", minHeight: 125, padding: 12, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: "#fff", borderWidth: 1, borderColor: "#dbeafe" }, toolIcon: { width: 55, height: 55, borderRadius: 17, alignItems: "center", justifyContent: "center" }, toolTitle: { marginTop: 8, color: "#111827", fontSize: 12, fontWeight: "900" }, toolHint: { marginTop: 2, color: "#64748b", fontSize: 8, fontWeight: "700" },
  dialogShade: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20, backgroundColor: "#0f172a88" }, dialog: { width: "100%", maxWidth: 430, padding: 16, borderRadius: 18, backgroundColor: "#fff" }, dialogTitle: { color: "#111827", fontSize: 16, fontWeight: "900" }, dialogInput: { marginTop: 12, minHeight: 46, paddingHorizontal: 12, borderRadius: 12, color: "#111827", backgroundColor: "#f1f5f9", borderWidth: 1, borderColor: "#bfdbfe" }, dialogActions: { marginTop: 12, flexDirection: "row", justifyContent: "flex-end", gap: 8 }, cancelFolder: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 11, backgroundColor: "#f1f5f9" }, cancelFolderText: { color: "#475569", fontWeight: "900" }, createFolder: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 11, backgroundColor: "#0f67ff" }, createFolderText: { color: "#fff", fontWeight: "900" },
});
