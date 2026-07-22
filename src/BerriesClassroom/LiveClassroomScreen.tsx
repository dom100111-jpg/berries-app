import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ClassroomChatPanel } from "./ClassroomChatPanel";
import { ClassroomAIPanel } from "./ClassroomAIPanel";
import type { ClassroomAIResult } from "./ClassroomAI";
import { ClassroomResourceDock } from "./ClassroomResourceDock";
import { ClassroomRecoveryEngine } from "./ClassroomRecoveryEngine";
import { ConnectedDisplayEngine, type ConnectedDisplaySession } from "./ConnectedDisplayEngine";
import { ConnectedDisplayPanel } from "./ConnectedDisplayPanel";
import { ClassroomLayoutPanel } from "./ClassroomLayoutPanel";
import { ClassroomMediaRoom, type LocalMediaState } from "./ClassroomMediaRoom";
import { ClassroomSession, type ClassroomSessionState } from "./ClassroomSession";
import { ClassroomToolbar } from "./ClassroomToolbar";
import type { BoardObject, BoardTemplateKey, ClassroomLayoutMode, ClassroomMaterial, ClassroomMediaCredentials, DrawingTool, HistoryScope, ParticipantReaction, TeachingToolKind } from "./ClassroomTypes";
import { createId } from "./ClassroomTypes";
import { InfiniteWhiteboard } from "./InfiniteWhiteboard";
import { MaterialViewer } from "./MaterialViewer";
import { MaterialsStudioPanel } from "./MaterialsStudioPanel";
import { SelectionActionBar } from "./SelectionActionBar";
import { TEACHING_TOOLS } from "./TeachingTools";
import { TeacherControlsPanel } from "./TeacherControlsPanel";
import { UniversalSearchPanel } from "./UniversalSearchPanel";
import { WebResourcePanel } from "./WebResourcePanel";
import { createMaterialBoardObject, createTeachingToolObject, createTextObject, duplicateObject, rotateObject } from "./WhiteboardObjects";

const BLUE = "#0f67ff";
const initialMedia: LocalMediaState = { cameraOn: false, micOn: false, screenShareOn: false, toggleCamera: async () => undefined, toggleMicrophone: async () => undefined, toggleScreenShare: async () => undefined };

export function LiveClassroomScreen({ classroomId }: { classroomId: string }) {
  const session = useMemo(() => new ClassroomSession(), [classroomId]);
  const recovery = useMemo(() => new ClassroomRecoveryEngine(), [classroomId]);
  const [state, setState] = useState<ClassroomSessionState>(() => session.getState());
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<ClassroomMediaCredentials | null>(null);
  const [localMedia, setLocalMedia] = useState<LocalMediaState>(initialMedia);
  const [tool, setTool] = useState<DrawingTool>("pencil");
  const [color, setColor] = useState("#111827");
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [historyScope, setHistoryScope] = useState<HistoryScope>("mine");
  const [selected, setSelected] = useState<BoardObject | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [materialsOpen, setMaterialsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [viewerMaterial, setViewerMaterial] = useState<ClassroomMaterial | null>(null);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [layoutMode, setLayoutMode] = useState<ClassroomLayoutMode>("board");
  const [followTeacher, setFollowTeacher] = useState(true);
  const [groupingId, setGroupingId] = useState<string | null>(null);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [boardSize, setBoardSize] = useState({ width: 1, height: 1 });
  const [unread, setUnread] = useState(0);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [displayLoading, setDisplayLoading] = useState(false);
  const [displaySession, setDisplaySession] = useState<ConnectedDisplaySession | null>(null);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const displayEngine = useRef(new ConnectedDisplayEngine());
  const chatOpenRef = useRef(chatOpen);
  useEffect(() => { chatOpenRef.current = chatOpen; if (chatOpen) setUnread(0); }, [chatOpen]);

  const refresh = useCallback(() => setState(session.getState()), [session]);
  useEffect(() => {
    const unsubscribe = session.subscribe((event) => {
      if (event.type === "error") setSyncNotice(event.error.message);
      if (event.type === "sync") setSyncNotice(event.status === "queued" ? (event.message || "Waiting to synchronize changes…") : null);
      if (event.type === "message" && !chatOpenRef.current) setUnread((value) => value + 1);
      refresh();
      if (displayEngine.current.getActive()) displayEngine.current.publish(session.getState(), event.type === "cursor" ? event.cursor : undefined).catch(() => undefined);
    });
    if (!classroomId) {
      setFatal("This classroom needs a lesson session. Open it from the scheduled lesson.");
      setLoading(false);
      return unsubscribe;
    }
    session.initialize(classroomId)
      .then(async (initial) => {
        refresh();
        const identity = initial.context?.identity;
        if (identity) {
          const saved = await recovery.load(classroomId, identity.userId);
          setFollowTeacher(saved.followTeacher);
          setLayoutMode(identity.role === "teacher" || initial.liveState.forceFollowTeacher ? initial.liveState.layoutMode : saved.layoutMode);
          if (saved.viewerMaterialId) {
            const material = initial.materials.find((item) => item.id === saved.viewerMaterialId);
            if (material) setViewerMaterial(material);
          }
        }
        setRecoveryReady(true);
        try { setCredentials(await session.media.getCredentials(classroomId)); }
        catch (error: any) { setMediaError(error?.message || "Live video is not configured yet."); }
      })
      .catch((error: any) => setFatal(error?.message || "Could not open this classroom."))
      .finally(() => setLoading(false));
    return () => { unsubscribe(); displayEngine.current.destroy().catch(() => undefined); session.leave().catch(() => undefined); };
  }, [classroomId, recovery, refresh, session]);

  const context = state.context;
  const me = state.participants.find((participant) => participant.userId === context?.identity.userId);
  const isTeacher = context?.identity.role === "teacher";
  const effectiveFollowTeacher = Boolean(isTeacher || state.liveState.forceFollowTeacher || followTeacher);
  const canDraw = Boolean(me && (me.role === "teacher" || (me.canDraw && !context?.boardLocked)));
  const raised = Boolean(me?.handRaisedAt);
  const writers = state.cursors.filter((cursor) => cursor.activity === "drawing" && cursor.userId !== context?.identity.userId).map((cursor) => cursor.displayName);

  useEffect(() => {
    if (!context || !recoveryReady) return;
    recovery.save(context.classroomId, context.identity.userId, {
      layoutMode,
      followTeacher,
      viewerMaterialId: viewerMaterial?.id || null,
    }).catch(() => undefined);
  }, [context?.classroomId, context?.identity.userId, followTeacher, layoutMode, recovery, recoveryReady, viewerMaterial?.id]);

  useEffect(() => {
    if (isTeacher || effectiveFollowTeacher) setLayoutMode(state.liveState.layoutMode);
  }, [effectiveFollowTeacher, isTeacher, state.liveState.layoutMode, state.liveState.revision]);

  useEffect(() => {
    if (!state.presentation || (!isTeacher && !effectiveFollowTeacher)) return;
    setLayoutMode(state.presentation.layoutMode);
    if (!state.presentation.active || !state.presentation.materialId) return;
    const material = state.materials.find((item) => item.id === state.presentation?.materialId);
    if (material) setViewerMaterial(material);
  }, [effectiveFollowTeacher, isTeacher, state.materials, state.presentation?.active, state.presentation?.layoutMode, state.presentation?.materialId, state.presentation?.revision]);

  const changeTemplate = async (template: BoardTemplateKey) => {
    if (!isTeacher) return;
    await session.dispatch("board.template", { template });
  };
  const clearBoard = () => Alert.alert("Clear the classroom board?", "The action is saved in history and can be undone by the teacher.", [{ text: "Cancel", style: "cancel" }, { text: "Clear", style: "destructive", onPress: () => session.dispatch("board.clear", { previousObjects: state.board.objects }) }]);
  const toggleHand = async () => { if (context) await session.controls.raiseHand(context.classroomId, !raised); };
  const react = async (reaction: ParticipantReaction) => { if (context) await session.controls.setReaction(context.classroomId, reaction); setReactionsOpen(false); };
  const addMaterialToBoard = async (material: ClassroomMaterial) => {
    const value = session.getState().context; if (!value || !canDraw) throw new Error("You need board permission before adding a material.");
    let sharedMaterial = material;
    if (material.scope !== "classroom") {
      if (!isTeacher && !me?.canShareMaterials) throw new Error("Ask the teacher for permission to share this material with the class.");
      await session.materials.share(value.classroomId, material.id, true);
      await session.reloadMaterials();
      sharedMaterial = { ...material, scope: "classroom" };
    }
    const object = createMaterialBoardObject({ authorId: value.identity.userId, authorName: value.identity.displayName }, sharedMaterial);
    await session.dispatch("object.add", { object }); setMaterialsOpen(false); setSelected(object); setTool("select");
  };
  const addTeachingTool = async (kind: TeachingToolKind) => {
    const value = session.getState().context; if (!value || !canDraw) throw new Error("Ask the teacher for board permission before adding a teaching tool.");
    const definition = TEACHING_TOOLS.find((item) => item.key === kind); if (!definition) return;
    const object = createTeachingToolObject({ authorId: value.identity.userId, authorName: value.identity.displayName }, kind, definition.title, definition.color);
    await session.dispatch("object.add", { object }); setMaterialsOpen(false); setSelected(object); setTool("select");
  };
  const addAIResultToBoard = async (result: ClassroomAIResult) => {
    const value = session.getState().context;
    if (!value || !isTeacher) throw new Error("Only the lesson teacher can place AI content on the shared board.");
    const now = new Date().toISOString();
    const object = createTextObject({
      id: createId("ai-text"),
      authorId: value.identity.userId,
      authorName: value.identity.displayName,
      createdAt: now,
      updatedAt: now,
      color: "#172554",
      fontSize: 18,
      rotation: 0,
      opacity: 1,
      locked: false,
      groupId: null,
      zIndex: Math.max(0, ...state.board.objects.map((item) => item.zIndex || 0)) + 1,
    }, { x: 120, y: 120 }, `${result.title}

${result.content}`, 18);
    object.bounds = { ...object.bounds, width: Math.min(720, Math.max(420, object.bounds.width)), height: Math.min(760, Math.max(300, object.bounds.height)) };
    await session.dispatch("object.add", { object });
    setSelected(object);
    setTool("select");
    setAiOpen(false);
  };
  const presentMaterial = async (material: ClassroomMaterial) => {
    if (!context || !me?.canPresent && !isTeacher) return;
    let sharedMaterial = material;
    if (material.scope !== "classroom") {
      if (!isTeacher && !me?.canShareMaterials) throw new Error("Ask the teacher for file-sharing permission before presenting this private item.");
      await session.materials.share(context.classroomId, material.id, true);
      await session.reloadMaterials();
      sharedMaterial = { ...material, scope: "classroom" };
    }
    if (canDraw) await addMaterialToBoard(sharedMaterial);
    await session.setPresentation({ materialId: material.id, page: 1, zoom: 1, layoutMode: "presentation", active: true });
    setLayoutMode("presentation"); setViewerMaterial(sharedMaterial);
  };
  const selectedCurrent = selected ? state.board.objects.find((item) => item.id === selected.id) || selected : null;
  const selectionTargets = selectedCurrent?.groupId ? state.board.objects.filter((item) => item.groupId === selectedCurrent.groupId) : selectedCurrent ? [selectedCurrent] : [];
  const canEditSelected = Boolean(selectedCurrent && context && selectionTargets.every((item) => isTeacher || (item.authorId === context.identity.userId && canDraw)));
  const updateObject = async (object: BoardObject, previous: BoardObject = selectedCurrent!) => { await session.dispatch("object.update", { object, previousObject: previous }); setSelected(object); };
  const updateSelection = async (transform: (object: BoardObject, index: number) => BoardObject) => {
    let selectedUpdate = selectedCurrent;
    for (let index = 0; index < selectionTargets.length; index += 1) {
      const previous = selectionTargets[index]; const object = transform(previous, index);
      await session.dispatch("object.update", { object, previousObject: previous });
      if (previous.id === selectedCurrent?.id) selectedUpdate = object;
    }
    if (selectedUpdate) setSelected(selectedUpdate);
  };
  const duplicateSelection = async () => {
    if (!context || !selectionTargets.length) return;
    const nextGroup = selectionTargets.length > 1 ? createId("group") : null;
    let nextSelection: BoardObject | null = null;
    for (const item of selectionTargets) {
      const duplicate = { ...duplicateObject(item, context.identity.userId, context.identity.displayName), groupId: nextGroup } as BoardObject;
      await session.dispatch("object.add", { object: duplicate });
      if (item.id === selectedCurrent?.id) nextSelection = duplicate;
    }
    if (nextSelection) setSelected(nextSelection);
  };
  const deleteSelection = async () => {
    for (const item of selectionTargets) await session.dispatch("object.delete", { objectId: item.id, deletedObject: item });
    setSelected(null);
  };
  const groupSelected = async () => {
    if (!selectedCurrent) return;
    if (selectedCurrent.groupId) {
      const grouped = state.board.objects.filter((item) => item.groupId === selectedCurrent.groupId);
      for (const item of grouped) await session.dispatch("object.update", { object: { ...item, groupId: null, updatedAt: new Date().toISOString() }, previousObject: item });
      setGroupingId(null); setSelected({ ...selectedCurrent, groupId: null }); return;
    }
    if (!groupingId) { setGroupingId(selectedCurrent.id); setSelected(null); Alert.alert("Group objects", "Select one more object, then tap Group again."); return; }
    const first = state.board.objects.find((item) => item.id === groupingId);
    if (!first || first.id === selectedCurrent.id) { setGroupingId(null); return; }
    const groupId = createId("group");
    await session.dispatch("object.update", { object: { ...first, groupId, updatedAt: new Date().toISOString() }, previousObject: first });
    await updateObject({ ...selectedCurrent, groupId, updatedAt: new Date().toISOString() } as BoardObject);
    setGroupingId(null);
  };
  const openSelectedMaterial = () => { if (selectedCurrent?.kind === "material") { const material = state.materials.find((item) => item.id === selectedCurrent.materialId); if (material) setViewerMaterial(material); } };
  const chooseLayout = (mode: ClassroomLayoutMode) => {
    if (mode === "presentation" || mode === "document") {
      const material = state.presentation?.materialId ? state.materials.find((item) => item.id === state.presentation?.materialId) : null;
      if (material) {
        setLayoutMode(mode); setViewerMaterial(material);
        if (isTeacher || me?.canPresent) session.setPresentation({ materialId: material.id, page: state.presentation?.page || 1, zoom: state.presentation?.zoom || 1, layoutMode: mode, active: true }).catch((error) => Alert.alert("Classroom layout", error.message));
        return;
      }
      setMaterialsOpen(true);
      setLayoutMode("board");
      return;
    }
    setLayoutMode(mode);
    if (isTeacher) session.setPresentation({ materialId: null, page: 1, zoom: 1, layoutMode: mode, active: false }).catch((error) => Alert.alert("Classroom layout", error.message));
  };
  const startDisplay = async () => {
    if (!isTeacher || !context) return;
    setDisplayLoading(true);
    try {
      const value = await displayEngine.current.start(context.classroomId);
      setDisplaySession(value);
      await displayEngine.current.publish(session.getState());
    } finally { setDisplayLoading(false); }
  };
  const stopDisplay = async () => {
    if (!context) return;
    await displayEngine.current.stop(context.classroomId);
    setDisplaySession(null);
  };

  if (loading) return <SafeAreaView style={styles.center}><ActivityIndicator size="large" color={BLUE} /><Text style={styles.loadingText}>Opening your classroom…</Text></SafeAreaView>;
  if (fatal || !context) return <SafeAreaView style={styles.center}><MaterialCommunityIcons name="school-outline" size={48} color={BLUE} /><Text style={styles.fatalTitle}>Classroom unavailable</Text><Text style={styles.fatalText}>{fatal || "Classroom not found."}</Text><Pressable style={styles.backButton} onPress={() => router.back()}><Text style={styles.backText}>Go back</Text></Pressable></SafeAreaView>;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.circleButton} onPress={() => router.back()}><MaterialCommunityIcons name="chevron-left" size={23} color="#111827" /></Pressable>
        <View style={{ flex: 1 }}><Text style={styles.title} numberOfLines={1}>{context.lessonTitle}</Text><Pressable disabled={state.connected} onPress={() => session.retryConnection().catch((error) => setSyncNotice(error.message))} style={styles.statusRow}><View style={[styles.connectionDot, { backgroundColor: state.connected ? "#22c55e" : state.connectionStatus === "reconnecting" ? "#f59e0b" : "#ef4444" }]} /><Text style={styles.subtitle}>{state.connected ? "Live classroom" : state.connectionStatus === "reconnecting" ? "Reconnecting — tap to retry" : "Offline — tap to retry"} · {state.participants.filter((participant) => !participant.leftAt).length} present{state.pendingChanges ? ` · ${state.pendingChanges} waiting` : ""}</Text></Pressable></View>
        {!isTeacher && <Pressable disabled={state.liveState.forceFollowTeacher} style={[styles.circleButton, effectiveFollowTeacher && styles.following, state.liveState.forceFollowTeacher && { opacity: 0.85 }]} onPress={() => setFollowTeacher((value) => !value)}><MaterialCommunityIcons name={effectiveFollowTeacher ? "crosshairs-gps" : "crosshairs"} size={19} color={effectiveFollowTeacher ? "#fff" : BLUE} /></Pressable>}
        <Pressable style={styles.circleButton} onPress={() => setSearchOpen((value) => !value)}><MaterialCommunityIcons name="magnify" size={20} color={BLUE} /></Pressable>
        {isTeacher && <Pressable style={styles.circleButton} onPress={() => setAiOpen(true)}><MaterialCommunityIcons name="robot-outline" size={20} color="#7c3aed" /></Pressable>}
        <Pressable style={styles.circleButton} onPress={() => setLayoutOpen(true)}><MaterialCommunityIcons name="view-dashboard-outline" size={20} color={BLUE} /></Pressable>
        {isTeacher && <Pressable style={styles.circleButton} onPress={clearBoard}><MaterialCommunityIcons name="delete-sweep-outline" size={20} color="#dc2626" /></Pressable>}
        {isTeacher && <Pressable style={styles.circleButton} onPress={() => setControlsOpen(true)}><MaterialCommunityIcons name="account-cog-outline" size={20} color={BLUE} /></Pressable>}
      </View>

      {layoutMode !== "focus" && <ClassroomToolbar tool={tool} color={color} width={strokeWidth} template={state.board.template} canDraw={canDraw} isTeacher={Boolean(isTeacher)} historyScope={historyScope} onTool={setTool} onColor={setColor} onWidth={setStrokeWidth} onTemplate={changeTemplate} onUndo={() => session.undo(historyScope)} onRedo={() => session.redo(historyScope)} onHistoryScope={setHistoryScope} />}
      {layoutMode !== "focus" && <>{context.boardLocked && !isTeacher && <View style={styles.lockedBanner}><MaterialCommunityIcons name="lock" size={14} color="#92400e" /><Text style={styles.lockedText}>The teacher has temporarily locked drawing.</Text></View>}
      {!isTeacher && !context.boardLocked && !canDraw && <View style={styles.permissionBanner}><MaterialCommunityIcons name="pencil-off-outline" size={14} color="#1e40af" /><Text style={styles.permissionText}>Viewing the board. Ask the teacher to allow you to write.</Text></View>}
      {!isTeacher && canDraw && <View style={styles.allowedBanner}><MaterialCommunityIcons name="pencil" size={14} color="#166534" /><Text style={styles.allowedText}>The teacher has allowed you to write on the shared board.</Text></View>}
      {!isTeacher && state.liveState.forceFollowTeacher && <View style={styles.followBanner}><MaterialCommunityIcons name="crosshairs-gps" size={14} color="#1d4ed8" /><Text style={styles.followText}>Teacher-follow is active. Your board and presentation stay with the teacher.</Text></View>}
      {(!state.connected || syncNotice) && <View style={styles.syncBanner}><MaterialCommunityIcons name="cloud-sync-outline" size={14} color="#9a3412" /><Text style={styles.syncText} numberOfLines={2}>{syncNotice || "The live connection is recovering. Your board changes remain saved on this device."}</Text></View>}
      {mediaError && <View style={styles.mediaBanner}><MaterialCommunityIcons name="video-off-outline" size={14} color="#991b1b" /><Text style={styles.mediaText} numberOfLines={2}>{mediaError}</Text></View>}</>}

      <View style={styles.boardFrame} onLayout={(event) => setBoardSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
        <InfiniteWhiteboard session={session} state={state.board} tool={tool} color={color} strokeWidth={strokeWidth} canDraw={canDraw} onSelection={setSelected} isTeacher={Boolean(isTeacher)} followTeacher={effectiveFollowTeacher} />
        {credentials && <ClassroomMediaRoom credentials={credentials} session={session} participants={state.participants} boardSize={boardSize} onLocalMedia={setLocalMedia} layoutMode={layoutMode} />}
        <UniversalSearchPanel visible={searchOpen} session={session} materials={state.materials} canUseBoard={canDraw} canPresent={Boolean(isTeacher || me?.canPresent)} onClose={() => setSearchOpen(false)} onOpenMaterial={(material) => setViewerMaterial(material)} onBoardMaterial={(material) => addMaterialToBoard(material).catch((error) => Alert.alert("Board", error.message))} onPresentMaterial={(material) => presentMaterial(material).catch((error) => Alert.alert("Present", error.message))} onTeachingTool={(kind) => addTeachingTool(kind).catch((error) => Alert.alert("Teaching tool", error.message))} onWebResource={(target) => { setSearchOpen(false); session.openWebResource(target).catch((error) => Alert.alert("Web resource", error.message)); }} />
        {state.resources.layers.map((layer) => <WebResourcePanel key={layer.id} layer={layer} editable={Boolean(isTeacher)} onChange={(patch) => session.updateWebResource(layer.id, patch).catch(() => undefined)} onClose={() => session.closeWebResource(layer.id).catch(() => undefined)} />)}
        <ClassroomResourceDock layers={state.resources.layers} onFocus={(id) => session.updateWebResource(id, { minimized: false, active: true }).catch(() => undefined)} onClose={(id) => session.closeWebResource(id).catch(() => undefined)} />
        {writers.length > 0 && <View style={styles.writingBadge}><Text style={styles.writingText}>{writers.slice(0, 2).join(" and ")} {writers.length === 1 ? "is" : "are"} writing…</Text></View>}
      </View>

      {layoutMode !== "focus" && selectedCurrent && <SelectionActionBar object={selectedCurrent} canEdit={canEditSelected} grouping={Boolean(groupingId)} onOpen={selectedCurrent.kind === "material" ? openSelectedMaterial : undefined} onDuplicate={() => duplicateSelection().catch((error) => Alert.alert("Duplicate", error.message))} onRotate={() => updateSelection((item) => rotateObject(item, 15)).catch((error) => Alert.alert("Rotate", error.message))} onLock={() => updateSelection((item) => ({ ...item, locked: !selectedCurrent.locked, updatedAt: new Date().toISOString() } as BoardObject)).catch((error) => Alert.alert("Lock", error.message))} onFront={() => { const start = Math.max(0, ...state.board.objects.map((item) => item.zIndex || 0)) + 1; updateSelection((item, index) => ({ ...item, zIndex: start + index, updatedAt: new Date().toISOString() } as BoardObject)).catch((error) => Alert.alert("Layers", error.message)); }} onBack={() => { const start = Math.min(0, ...state.board.objects.map((item) => item.zIndex || 0)) - selectionTargets.length; updateSelection((item, index) => ({ ...item, zIndex: start + index, updatedAt: new Date().toISOString() } as BoardObject)).catch((error) => Alert.alert("Layers", error.message)); }} onGroup={() => groupSelected().catch((error) => Alert.alert("Group", error.message))} onDelete={() => deleteSelection().catch((error) => Alert.alert("Delete", error.message))} onClose={() => setSelected(null)} />}

      {layoutMode !== "focus" && <View style={styles.bottomBar}>
        <BottomButton icon={localMedia.micOn ? "microphone" : "microphone-off"} label={localMedia.micOn ? "Mic on" : "Muted"} active={localMedia.micOn} danger={!localMedia.micOn} onPress={() => localMedia.toggleMicrophone().catch((error) => Alert.alert("Microphone", error.message))} disabled={Boolean(me?.teacherMuted || !me?.canSpeak || !credentials)} />
        <BottomButton icon={localMedia.cameraOn ? "video" : "video-off"} label={localMedia.cameraOn ? "Camera" : "Camera off"} active={localMedia.cameraOn} danger={!localMedia.cameraOn} onPress={() => localMedia.toggleCamera().catch((error) => Alert.alert("Camera", error.message))} disabled={Boolean(me?.videoDisabled || !credentials)} />
        <BottomButton icon="bookshelf" label="Materials" onPress={() => setMaterialsOpen(true)} />
        {isTeacher && <BottomButton icon="monitor-dashboard" label="Display" active={Boolean(displaySession)} onPress={() => setDisplayOpen(true)} />}
        <BottomButton icon="hand-back-right" label={raised ? "Lower hand" : "Raise hand"} active={raised} onPress={() => toggleHand().catch((error) => Alert.alert("Raise hand", error.message))} />
        <BottomButton icon="emoticon-happy-outline" label="React" onPress={() => setReactionsOpen(true)} />
        <View><BottomButton icon="chat-outline" label="Chat" onPress={() => setChatOpen(true)} />{unread > 0 && <View style={styles.unread}><Text style={styles.unreadText}>{Math.min(99, unread)}</Text></View>}</View>
      </View>}

      <ClassroomChatPanel visible={chatOpen} messages={state.messages} materials={state.materials} myUserId={context.identity.userId} classroomId={context.classroomId} isTeacher={Boolean(isTeacher)} canChat={Boolean(isTeacher || me?.canChat)} canAttach={Boolean(isTeacher || me?.canShareMaterials)} session={session} onClose={() => setChatOpen(false)} onOpenMaterial={(material) => setViewerMaterial(material)} />
      {isTeacher && <ClassroomAIPanel visible={aiOpen} classroomId={context.classroomId} lessonTitle={context.lessonTitle} onClose={() => setAiOpen(false)} onAddToBoard={addAIResultToBoard} />}
      <MaterialsStudioPanel visible={materialsOpen} session={session} classroomId={context.classroomId} myUserId={context.identity.userId} materials={state.materials} folders={state.folders} canShare={Boolean(isTeacher || me?.canShareMaterials)} canPresent={Boolean(isTeacher || me?.canPresent)} canUseBoard={canDraw} onClose={() => setMaterialsOpen(false)} onOpen={(material) => setViewerMaterial(material)} onPresent={(material) => presentMaterial(material).catch((error) => Alert.alert("Present", error.message))} onBoard={(material) => addMaterialToBoard(material).catch((error) => Alert.alert("Board", error.message))} onTeachingTool={(kind) => addTeachingTool(kind).catch((error) => Alert.alert("Teaching tool", error.message))} />
      <MaterialViewer visible={Boolean(viewerMaterial)} material={viewerMaterial} presentation={state.presentation} session={session} classroomId={context.classroomId} canPresent={Boolean(isTeacher || me?.canPresent)} onClose={() => setViewerMaterial(null)} />
      <ClassroomLayoutPanel visible={layoutOpen} mode={layoutMode} onMode={chooseLayout} onClose={() => setLayoutOpen(false)} />
      {isTeacher && <ConnectedDisplayPanel visible={displayOpen} value={displaySession} loading={displayLoading} onStart={() => startDisplay().catch((error) => Alert.alert("Connected display", error.message))} onStop={() => stopDisplay().catch((error) => Alert.alert("Connected display", error.message))} onClose={() => setDisplayOpen(false)} />}
      {isTeacher && <TeacherControlsPanel visible={controlsOpen} classroomId={context.classroomId} boardLocked={context.boardLocked} forceFollowTeacher={state.liveState.forceFollowTeacher} participants={state.participants} session={session} onClose={() => setControlsOpen(false)} onBoardLocked={(locked) => { if (state.context) setState({ ...state, context: { ...state.context, boardLocked: locked } }); }} />}
      <ReactionPicker visible={reactionsOpen} onClose={() => setReactionsOpen(false)} onSelect={react} />
    </SafeAreaView>
  );
}

function BottomButton({ icon, label, onPress, active, danger, disabled }: { icon: string; label: string; onPress: () => void; active?: boolean; danger?: boolean; disabled?: boolean }) {
  return <Pressable disabled={disabled} onPress={onPress} style={[styles.bottomButton, active && styles.bottomActive, danger && styles.bottomDanger, disabled && { opacity: 0.35 }]}><MaterialCommunityIcons name={icon as any} size={20} color={active ? "#fff" : danger ? "#dc2626" : "#334155"} /><Text style={[styles.bottomLabel, active && { color: "#fff" }, danger && !active && { color: "#dc2626" }]}>{label}</Text></Pressable>;
}

function ReactionPicker({ visible, onClose, onSelect }: { visible: boolean; onClose: () => void; onSelect: (reaction: ParticipantReaction) => void }) {
  const choices: { value: ParticipantReaction; emoji: string; label: string }[] = [{ value: "thumbs-up", emoji: "👍", label: "Good" }, { value: "clap", emoji: "👏", label: "Clap" }, { value: "heart", emoji: "❤️", label: "Love" }, { value: "laugh", emoji: "😄", label: "Happy" }, { value: null, emoji: "✕", label: "Clear" }];
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}><Pressable style={styles.reactionShade} onPress={onClose}><View style={styles.reactionCard}>{choices.map((choice) => <Pressable key={choice.label} style={styles.reactionChoice} onPress={() => onSelect(choice.value)}><Text style={styles.reactionEmoji}>{choice.emoji}</Text><Text style={styles.reactionLabel}>{choice.label}</Text></Pressable>)}</View></Pressable></Modal>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#eef6ff" }, center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, backgroundColor: "#eef6ff" }, loadingText: { marginTop: 12, color: "#64748b", fontWeight: "800" }, fatalTitle: { marginTop: 12, color: "#111827", fontSize: 18, fontWeight: "900" }, fatalText: { marginTop: 7, color: "#64748b", textAlign: "center", lineHeight: 19 }, backButton: { marginTop: 18, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 13, backgroundColor: BLUE }, backText: { color: "#fff", fontWeight: "900" },
  header: { minHeight: 56, paddingHorizontal: 9, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe" }, circleButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" }, following: { backgroundColor: BLUE }, title: { color: "#111827", fontSize: 15, fontWeight: "900" }, statusRow: { marginTop: 2, flexDirection: "row", alignItems: "center", gap: 4 }, connectionDot: { width: 7, height: 7, borderRadius: 4 }, subtitle: { color: "#64748b", fontSize: 9, fontWeight: "800" },
  lockedBanner: { paddingHorizontal: 12, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#fef3c7" }, lockedText: { color: "#92400e", fontSize: 10, fontWeight: "800" }, mediaBanner: { paddingHorizontal: 12, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#fee2e2" }, mediaText: { flex: 1, color: "#991b1b", fontSize: 9, fontWeight: "700" },
  permissionBanner: { paddingHorizontal: 12, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#dbeafe" }, permissionText: { color: "#1e40af", fontSize: 10, fontWeight: "800" }, followBanner: { paddingHorizontal: 12, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#e0e7ff" }, followText: { color: "#1d4ed8", fontSize: 10, fontWeight: "800" }, allowedBanner: { paddingHorizontal: 12, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#dcfce7" }, allowedText: { color: "#166534", fontSize: 10, fontWeight: "800" }, syncBanner: { paddingHorizontal: 12, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#ffedd5" }, syncText: { flex: 1, color: "#9a3412", fontSize: 9, fontWeight: "800" },
  boardFrame: { flex: 1, margin: 6, borderRadius: 17, overflow: "hidden", borderWidth: 1, borderColor: "#bfdbfe", backgroundColor: "#fff" }, writingBadge: { position: "absolute", top: 10, alignSelf: "center", paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, backgroundColor: "#111827dd" }, writingText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  ownerCard: { marginHorizontal: 7, marginBottom: 4, minHeight: 47, paddingHorizontal: 11, borderRadius: 13, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff", borderWidth: 1, borderColor: "#bfdbfe" }, ownerTitle: { color: "#111827", fontSize: 10, fontWeight: "900" }, ownerTime: { marginTop: 2, color: "#64748b", fontSize: 8, fontWeight: "700" },
  bottomBar: { minHeight: 62, paddingHorizontal: 5, paddingVertical: 5, flexDirection: "row", gap: 3, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#dbeafe" }, bottomButton: { flex: 1, minWidth: 0, height: 50, paddingHorizontal: 2, borderRadius: 11, alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: "#f1f5f9" }, bottomActive: { backgroundColor: BLUE }, bottomDanger: { backgroundColor: "#fef2f2" }, bottomLabel: { color: "#334155", fontSize: 6.8, fontWeight: "900" }, unread: { position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: "#ef4444" }, unreadText: { color: "#fff", fontSize: 8, fontWeight: "900" },
  reactionShade: { flex: 1, alignItems: "center", justifyContent: "flex-end", paddingBottom: 85, backgroundColor: "#0f172a55" }, reactionCard: { flexDirection: "row", gap: 8, padding: 10, borderRadius: 20, backgroundColor: "#fff" }, reactionChoice: { width: 52, alignItems: "center", gap: 3 }, reactionEmoji: { fontSize: 27 }, reactionLabel: { color: "#64748b", fontSize: 8, fontWeight: "800" },
});
