import { AppState, type AppStateStatus } from "react-native";
import { supabase } from "../lib/supabase";
import { ChatEngine } from "./ChatEngine";
import { ClassroomControls } from "./ClassroomControls";
import { ClassroomLiveStateEngine, defaultClassroomLiveState, type ClassroomLiveState, type ClassroomLiveStatePatch } from "./ClassroomLiveState";
import { ClassroomMedia } from "./ClassroomMedia";
import { ClassroomPresence } from "./ClassroomPresence";
import { ClassroomRealtime, type ClassroomRealtimeHandlers, type StrokePreview } from "./ClassroomRealtime";
import { ClassroomResourceEngine, type ClassroomResourceState } from "./ClassroomResourceEngine";
import type { WebSearchTarget } from "./WebSearchProvider";
import { MaterialsEngine } from "./MaterialsEngine";
import { PresentationEngine } from "./PresentationEngine";
import {
  type BoardAction,
  type BoardActionType,
  type ClassroomContext,
  type ClassroomCursor,
  type ClassroomEngineEvent,
  type ClassroomMessage,
  type ClassroomMaterial,
  type ClassroomMaterialFolder,
  type ClassroomParticipant,
  type ClassroomPresentation,
  type ClassroomLayoutMode,
  type DrawingTool,
  type HistoryScope,
  type PresenceActivity,
} from "./ClassroomTypes";
import { CursorEngine } from "./CursorEngine";
import { ParticipantEngine, participantFromRow } from "./ParticipantEngine";
import { PersistenceEngine } from "./PersistenceEngine";
import { WhiteboardEngine, type WhiteboardState } from "./WhiteboardEngine";

export type ClassroomConnectionStatus = "connecting" | "online" | "reconnecting" | "offline";

export type ClassroomSessionState = {
  ready: boolean;
  connected: boolean;
  connectionStatus: ClassroomConnectionStatus;
  lastSyncedAt: string | null;
  pendingChanges: number;
  context: ClassroomContext | null;
  board: WhiteboardState;
  participants: ClassroomParticipant[];
  cursors: ClassroomCursor[];
  messages: ClassroomMessage[];
  folders: ClassroomMaterialFolder[];
  materials: ClassroomMaterial[];
  presentation: ClassroomPresentation | null;
  resources: ClassroomResourceState;
  liveState: ClassroomLiveState;
};

export class ClassroomSession {
  readonly board = new WhiteboardEngine();
  readonly participants = new ParticipantEngine();
  readonly cursors = new CursorEngine();
  readonly controls = new ClassroomControls();
  readonly media = new ClassroomMedia();
  readonly chat = new ChatEngine();
  readonly materials = new MaterialsEngine();
  readonly presentations = new PresentationEngine();
  readonly resources = new ClassroomResourceEngine();
  readonly live = new ClassroomLiveStateEngine();

  private readonly persistence = new PersistenceEngine();
  private readonly realtime = new ClassroomRealtime();
  private readonly listeners = new Set<(event: ClassroomEngineEvent) => void>();
  private presence: ClassroomPresence | null = null;
  private appStateSubscription: { remove: () => void } | null = null;
  private context: ClassroomContext | null = null;
  private messages: ClassroomMessage[] = [];
  private folders: ClassroomMaterialFolder[] = [];
  private materialItems: ClassroomMaterial[] = [];
  private presentation: ClassroomPresentation | null = null;
  private liveState: ClassroomLiveState = defaultClassroomLiveState();
  private ready = false;
  private connected = false;
  private connectionStatus: ClassroomConnectionStatus = "connecting";
  private lastSyncedAt: string | null = null;
  private pendingChanges = 0;
  private reconcileTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private catchUpPromise: Promise<void> | null = null;
  private leaving = false;

  async initialize(classroomId: string): Promise<ClassroomSessionState> {
    this.leaving = false;
    this.connectionStatus = "connecting";
    const { data, error } = await supabase.rpc("get_teacher_classroom_phase1_context", { p_classroom_id: classroomId });
    if (error) throw error;
    if (!data) throw new Error("Classroom not found or access denied");
    const value = data as Record<string, any>;
    this.context = {
      classroomId,
      lessonId: String(value.lessonId),
      lessonTitle: String(value.lessonTitle || "Live lesson"),
      status: value.status,
      whiteboardId: String(value.whiteboardId),
      boardLocked: Boolean(value.boardLocked),
      videoEnabled: value.videoEnabled !== false,
      identity: {
        userId: String(value.identity.userId),
        displayName: String(value.identity.displayName || "Participant"),
        avatarUrl: value.identity.avatarUrl || null,
        role: value.identity.role,
      },
    };

    const { error: joinError } = await supabase.rpc("join_teacher_classroom_phase1", {
      p_classroom_id: classroomId,
      p_display_name: this.context.identity.displayName,
      p_avatar_url: this.context.identity.avatarUrl,
    });
    if (joinError) throw joinError;
    await this.recordAttendance("join");

    const [{ data: participantRows, error: participantError }, cached, messages, materialState, presentation, liveState] = await Promise.all([
      supabase.from("berries_teacher_classroom_participants").select("*").eq("classroom_id", classroomId),
      this.persistence.load(this.context.whiteboardId),
      this.chat.load(classroomId),
      this.materials.load(classroomId),
      this.presentations.load(classroomId),
      this.live.load(classroomId).catch(() => defaultClassroomLiveState(classroomId)),
    ]);
    if (participantError) throw participantError;
    this.participants.hydrate((participantRows || []).map((row) => participantFromRow(row)));
    if (this.context.identity.role === "teacher") {
      Promise.all(this.participants.all().map((participant) => this.controls.saveLayout(classroomId, participant.id, participant.layout))).catch(() => undefined);
    }
    this.board.hydrate(cached.snapshot, cached.actions);
    this.messages = messages;
    this.folders = materialState.folders;
    this.materialItems = materialState.materials;
    this.presentation = presentation;
    this.applyLiveState(liveState);
    this.presence = new ClassroomPresence((activity) => {
      this.controls.setMyActivity(classroomId, activity).catch(() => undefined);
    });

    try {
      await this.realtime.connect(classroomId, this.context.whiteboardId, this.context.identity.userId, this.realtimeHandlers());
    } catch (realtimeError) {
      this.connected = false;
      this.connectionStatus = "offline";
      this.scheduleReconnect();
      this.emit({ type: "error", error: this.asError(realtimeError) });
    }

    await this.flushPending();
    this.appStateSubscription = AppState.addEventListener("change", (state) => this.onAppState(state));
    this.presence.set("active");
    this.ready = true;
    this.reconcileTimer = setInterval(() => {
      if (this.connected && AppState.currentState === "active") this.catchUp().catch(() => undefined);
    }, 10_000);
    this.heartbeatTimer = setInterval(() => {
      if (AppState.currentState === "active") this.recordAttendance("heartbeat");
    }, 25_000);
    this.emit({ type: "state" });
    return this.getState();
  }

  subscribe(listener: (event: ClassroomEngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async retryConnection(): Promise<void> {
    this.clearReconnectTimer();
    this.reconnectAttempt = 0;
    await this.reconnectNow();
  }

  async dispatch(actionType: BoardActionType, payload: Record<string, unknown>): Promise<BoardAction> {
    const context = this.requireContext();
    this.assertBoardPermission(actionType, payload);
    const action = this.board.createAction(context.whiteboardId, context.identity.userId, actionType, payload);
    this.board.append(action);
    this.cacheCurrentBoard();
    this.pendingChanges += 1;
    this.emitSync("saving", this.pendingChanges);
    this.emit({ type: "state" });
    try {
      const result = await this.persistence.saveOrQueue(action);
      await this.realtime.sendAction(action).catch(() => undefined);
      this.pendingChanges = result === "saved" ? Math.max(0, this.pendingChanges - 1) : Math.max(1, this.pendingChanges);
      if (result === "saved") this.lastSyncedAt = new Date().toISOString();
      this.emitSync(result === "saved" ? "synced" : "queued", this.pendingChanges, result === "queued" ? "Saved on this device. It will sync when the connection returns." : undefined);
      if (this.board.getActions().length % 100 === 0 && context.identity.role === "teacher") await this.saveSnapshot();
    } catch (syncError) {
      this.emit({ type: "error", error: this.asError(syncError) });
    }
    return action;
  }

  async undo(scope: HistoryScope): Promise<void> {
    const context = this.requireContext();
    if (scope === "classroom" && context.identity.role !== "teacher") return;
    const action = this.board.buildUndoAction(context.whiteboardId, context.identity.userId, scope);
    if (action) { this.assertBoardPermission(action.actionType, action.payload); await this.persistBuiltAction(action); }
  }

  async redo(scope: HistoryScope): Promise<void> {
    const context = this.requireContext();
    if (scope === "classroom" && context.identity.role !== "teacher") return;
    const action = this.board.buildRedoAction(context.whiteboardId, context.identity.userId, scope);
    if (action) { this.assertBoardPermission(action.actionType, action.payload); await this.persistBuiltAction(action); }
  }

  async sendCursor(x: number, y: number, color: string, tool: DrawingTool, activity: PresenceActivity = "active"): Promise<void> {
    const context = this.requireContext();
    this.presence?.set(activity);
    const cursor = this.presence?.cursor(context.identity.userId, context.identity.displayName, x, y, color, tool);
    if (cursor) {
      this.emit({ type: "cursor", cursor });
      await this.realtime.sendCursor(cursor);
    }
  }

  async sendPreview(preview: StrokePreview): Promise<void> {
    await this.realtime.sendPreview(preview);
  }

  async sendMessage(message: string, options: { attachmentMaterialId?: string | null; attachmentName?: string | null; attachmentMimeType?: string | null; replyToId?: string | null } = {}): Promise<void> {
    const context = this.requireContext();
    const participant = this.participants.get(context.identity.userId);
    if (context.identity.role !== "teacher" && !participant?.canChat) throw new Error("The teacher has paused your class chat.");
    this.presence?.set("typing");
    try {
      const sent = await this.chat.send(context.classroomId, context.identity.displayName, message, options);
      if (sent) { this.upsertMessage(sent); this.emit({ type: "message", message: sent }); }
    } finally { this.presence?.set("active"); }
  }

  async reloadMaterials(): Promise<void> {
    const context = this.requireContext();
    const value = await this.materials.load(context.classroomId);
    this.folders = value.folders;
    this.materialItems = value.materials;
    this.emit({ type: "materials", materials: [...this.materialItems] });
  }

  async openWebResource(target: WebSearchTarget): Promise<void> {
    const context = this.requireContext();
    if (context.identity.role !== "teacher") throw new Error("Only the teacher can open shared web resources.");
    this.resources.open(target);
    await this.publishResources();
  }

  async updateWebResource(id: string, patch: Parameters<ClassroomResourceEngine["update"]>[1]): Promise<void> {
    const context = this.requireContext();
    if (context.identity.role !== "teacher") return;
    this.resources.update(id, patch);
    await this.publishResources();
  }

  async closeWebResource(id: string): Promise<void> {
    const context = this.requireContext();
    if (context.identity.role !== "teacher") return;
    this.resources.close(id);
    await this.publishResources();
  }

  async updateLiveState(patch: ClassroomLiveStatePatch): Promise<ClassroomLiveState> {
    const context = this.requireContext();
    if (context.identity.role !== "teacher") throw new Error("Only the teacher can change the shared classroom view.");
    const saved = await this.live.save(context.classroomId, this.liveState, patch);
    this.applyLiveState(saved);
    this.lastSyncedAt = new Date().toISOString();
    this.emit({ type: "state" });
    return saved;
  }

  private async publishResources(): Promise<void> {
    const context = this.requireContext();
    const snapshot = this.resources.snapshot(context.identity.userId);
    this.emit({ type: "resources", resources: snapshot });
    await this.realtime.sendResources(snapshot).catch(() => undefined);
    await this.updateLiveState({ resources: snapshot });
  }

  async setPresentation(value: { materialId?: string | null; page?: number; zoom?: number; layoutMode?: ClassroomLayoutMode; active?: boolean }): Promise<ClassroomPresentation> {
    const context = this.requireContext();
    const presentation = await this.presentations.set(context.classroomId, value);
    this.presentation = presentation;
    if (context.identity.role === "teacher") {
      await this.updateLiveState({ layoutMode: presentation.layoutMode }).catch(() => undefined);
    }
    this.emit({ type: "presentation", presentation });
    return presentation;
  }

  async saveSnapshot(): Promise<void> {
    const context = this.requireContext();
    const actions = this.board.getActions();
    const cursor = actions.length ? actions[actions.length - 1].createdAt : null;
    await this.persistence.saveSnapshot(context.whiteboardId, this.board.snapshot(cursor));
    this.lastSyncedAt = new Date().toISOString();
  }

  getState(): ClassroomSessionState {
    return {
      ready: this.ready,
      connected: this.connected,
      connectionStatus: this.connectionStatus,
      lastSyncedAt: this.lastSyncedAt,
      pendingChanges: this.pendingChanges,
      context: this.context,
      board: this.board.getState(),
      participants: this.participants.all(),
      cursors: this.cursors.active(),
      messages: [...this.messages],
      folders: [...this.folders],
      materials: [...this.materialItems],
      presentation: this.presentation ? { ...this.presentation } : null,
      resources: this.resources.snapshot(this.context?.identity.userId || ""),
      liveState: { ...this.liveState, resources: { ...this.liveState.resources, layers: this.liveState.resources.layers.map((layer) => ({ ...layer, target: { ...layer.target } })) } },
    };
  }

  async leave(): Promise<void> {
    this.leaving = true;
    this.clearReconnectTimer();
    if (this.context?.identity.role === "teacher") await this.saveSnapshot().catch(() => undefined);
    if (this.context) {
      await this.recordAttendance("leave");
      try { await supabase.rpc("leave_teacher_classroom_phase1", { p_classroom_id: this.context.classroomId }); } catch {}
    }
    this.presence?.set("disconnected");
    this.presence?.destroy();
    this.appStateSubscription?.remove();
    if (this.reconcileTimer) clearInterval(this.reconcileTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.reconcileTimer = null;
    this.heartbeatTimer = null;
    await this.realtime.disconnect();
    this.connected = false;
    this.connectionStatus = "offline";
  }

  private realtimeHandlers(): ClassroomRealtimeHandlers {
    return {
      onAction: (action) => { this.board.append(action); this.cacheCurrentBoard(); this.lastSyncedAt = new Date().toISOString(); this.emit({ type: "state" }); },
      onParticipant: (participant) => { this.participants.upsert(participant); this.emit({ type: "participant", participant }); },
      onCursor: (cursor) => { if (cursor.userId !== this.context?.identity.userId) this.cursors.upsert(cursor); this.emit({ type: "cursor", cursor }); },
      onPreview: (preview) => this.emit({ type: "preview", preview }),
      onMessage: (message) => {
        this.upsertMessage(message);
        if (message.attachmentMaterialId) this.reloadMaterials().catch(() => undefined);
        this.emit({ type: "message", message });
      },
      onMaterialChange: () => { this.reloadMaterials().catch((error) => this.emit({ type: "error", error: this.asError(error) })); },
      onPresentation: (value) => { this.presentation = value; this.lastSyncedAt = new Date().toISOString(); this.emit({ type: "presentation", presentation: value }); },
      onLiveState: (value) => {
        if (value.revision < this.liveState.revision) return;
        this.applyLiveState(value);
        this.lastSyncedAt = new Date().toISOString();
        this.emit({ type: "state" });
      },
      onResources: (resources) => {
        if (resources.updatedBy === this.context?.identity.userId) return;
        this.resources.hydrate(resources.layers);
        this.liveState = { ...this.liveState, resources };
        this.emit({ type: "resources", resources });
      },
      onClassroom: (row) => {
        if (this.context) this.context = { ...this.context, boardLocked: Boolean(row.board_locked), videoEnabled: row.video_enabled !== false, status: row.status || this.context.status };
        this.emit({ type: "state" });
      },
      onConnection: (connected) => this.handleConnection(connected),
    };
  }

  private handleConnection(connected: boolean): void {
    if (this.leaving) return;
    this.connected = connected;
    if (connected) {
      this.connectionStatus = "online";
      this.reconnectAttempt = 0;
      this.clearReconnectTimer();
      this.lastSyncedAt = new Date().toISOString();
      this.catchUp().catch(() => undefined);
    } else {
      this.connectionStatus = this.ready ? "reconnecting" : "offline";
      this.scheduleReconnect();
    }
    this.emit({ type: "connection", connected });
    this.emit({ type: "state" });
  }

  private scheduleReconnect(): void {
    if (this.leaving || this.reconnectTimer || !this.context) return;
    this.connectionStatus = "reconnecting";
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(this.reconnectAttempt, 5));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnectNow().catch(() => undefined);
    }, delay);
    this.emit({ type: "state" });
  }

  private async reconnectNow(): Promise<void> {
    if (this.leaving || !this.context || AppState.currentState !== "active") {
      this.scheduleReconnect();
      return;
    }
    this.connectionStatus = "reconnecting";
    this.emit({ type: "state" });
    try {
      await this.realtime.reconnect();
      await this.recordAttendance("reconnect");
    } catch (reconnectError) {
      this.connected = false;
      this.connectionStatus = "offline";
      this.emit({ type: "error", error: this.asError(reconnectError) });
      this.scheduleReconnect();
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private async persistBuiltAction(action: BoardAction): Promise<void> {
    this.board.append(action);
    this.cacheCurrentBoard();
    this.pendingChanges += 1;
    this.emit({ type: "state" });
    try {
      const result = await this.persistence.saveOrQueue(action);
      await this.realtime.sendAction(action).catch(() => undefined);
      this.pendingChanges = result === "saved" ? Math.max(0, this.pendingChanges - 1) : Math.max(1, this.pendingChanges);
      if (result === "saved") this.lastSyncedAt = new Date().toISOString();
      this.emitSync(result === "saved" ? "synced" : "queued", this.pendingChanges);
    } catch (syncError) { this.emit({ type: "error", error: this.asError(syncError) }); }
  }

  private onAppState(state: AppStateStatus): void {
    if (state === "active") {
      this.presence?.set("active");
      this.recordAttendance("reconnect");
      if (!this.connected) this.retryConnection().catch(() => undefined);
      else this.catchUp().catch(() => undefined);
    } else {
      this.presence?.set("idle");
      if (this.context?.identity.role === "teacher") this.saveSnapshot().catch(() => undefined);
    }
  }

  private async catchUp(): Promise<void> {
    if (this.catchUpPromise) return this.catchUpPromise;
    this.catchUpPromise = this.reloadSharedState().finally(() => { this.catchUpPromise = null; });
    return this.catchUpPromise;
  }

  private async reloadSharedState(): Promise<void> {
    const context = this.requireContext();
    await this.flushPending();
    const [board, messages, materials, presentation, participants, liveState] = await Promise.all([
      this.persistence.load(context.whiteboardId),
      this.chat.load(context.classroomId),
      this.materials.load(context.classroomId),
      this.presentations.load(context.classroomId),
      supabase.from("berries_teacher_classroom_participants").select("*").eq("classroom_id", context.classroomId),
      this.live.load(context.classroomId).catch(() => this.liveState),
    ]);
    this.board.hydrate(board.snapshot, board.actions);
    this.messages = messages;
    this.folders = materials.folders;
    this.materialItems = materials.materials;
    this.presentation = presentation;
    this.applyLiveState(liveState);
    if (!participants.error) this.participants.hydrate((participants.data || []).map(participantFromRow));
    this.lastSyncedAt = new Date().toISOString();
    this.emit({ type: "state" });
  }

  private applyLiveState(value: ClassroomLiveState): void {
    this.liveState = value;
    this.resources.hydrate(value.resources.layers);
  }

  private upsertMessage(message: ClassroomMessage): void {
    const index = this.messages.findIndex((item) => item.id === message.id);
    if (index < 0) this.messages.push(message); else this.messages[index] = message;
    this.messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  private cacheCurrentBoard(): void {
    const context = this.context;
    if (!context) return;
    const actions = this.board.getActions();
    const cursor = actions.length ? actions[actions.length - 1].createdAt : null;
    this.persistence.cacheState(context.whiteboardId, this.board.snapshot(cursor), []).catch(() => undefined);
  }

  private emit(event: ClassroomEngineEvent): void {
    this.listeners.forEach((listener) => listener(event));
  }

  private emitSync(status: "saving" | "synced" | "queued", pending: number, message?: string): void {
    this.emit({ type: "sync", status, pending, message });
  }

  private requireContext(): ClassroomContext {
    if (!this.context) throw new Error("Classroom session is not initialized");
    return this.context;
  }

  private assertBoardPermission(actionType: BoardActionType, payload: Record<string, unknown>): void {
    const context = this.requireContext();
    if (context.identity.role === "teacher") return;
    const participant = this.participants.all().find((item) => item.userId === context.identity.userId && !item.leftAt);
    if (!participant?.canDraw || context.boardLocked) throw new Error("The teacher has not allowed you to change the shared board.");
    if (["board.clear", "board.template", "board.camera"].includes(actionType)) throw new Error("Only the teacher can change the shared board setup.");
    if ((actionType === "history.undo" || actionType === "history.redo") && payload.scope === "classroom") throw new Error("Only the teacher can change whole-class history.");
    const candidate = actionType === "object.add" || actionType === "object.update" ? payload.object as { id?: string; authorId?: string; locked?: boolean } | undefined : undefined;
    if (actionType === "object.add" && (!candidate || candidate.authorId !== context.identity.userId)) throw new Error("Students can only add their own board objects.");
    if (candidate?.authorId && candidate.authorId !== context.identity.userId) throw new Error("Students can only change their own board objects.");
    if (actionType === "object.update" || actionType === "object.delete") {
      const objectId = actionType === "object.update" ? candidate?.id : String(payload.objectId || "");
      const existing = this.board.getState().objects.find((item) => item.id === objectId);
      if (!existing || existing.authorId !== context.identity.userId) throw new Error("Students can only change their own board objects.");
      if (existing.locked && (actionType === "object.delete" || candidate?.locked !== false)) throw new Error("Unlock this object before changing it.");
    }
  }

  private asError(value: unknown): Error {
    if (value instanceof Error) return value;
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      const message = [record.message, record.details, record.hint].filter((item) => typeof item === "string" && item.length).join(" — ");
      return new Error(message || "The classroom could not synchronize this change.");
    }
    return new Error(String(value || "The classroom could not synchronize this change."));
  }

  private async flushPending(): Promise<void> {
    const context = this.context;
    if (!context) return;
    const result = await this.persistence.flushOutbox(context.whiteboardId);
    for (const action of result.saved) await this.realtime.sendAction(action).catch(() => undefined);
    this.pendingChanges = result.remaining;
    if (!result.remaining) this.lastSyncedAt = new Date().toISOString();
    this.emitSync(result.remaining ? "queued" : "synced", result.remaining);
  }

  private async recordAttendance(event: "join" | "reconnect" | "heartbeat" | "leave"): Promise<void> {
    if (!this.context) return;
    try { await supabase.rpc("record_teacher_classroom_attendance_phase3", { p_classroom_id: this.context.classroomId, p_event: event }); } catch {}
  }
}
