import { supabase } from "../lib/supabase";
import { boardActionFromRow } from "./BoardState";
import { classroomMessageFromRow } from "./ChatEngine";
import { classroomLiveStateFromRow, type ClassroomLiveState } from "./ClassroomLiveState";
import { participantFromRow } from "./ParticipantEngine";
import { classroomPresentationFromRow } from "./PresentationEngine";
import type { BoardAction, BoardPoint, ClassroomCursor, ClassroomMessage, ClassroomParticipant, ClassroomPresentation } from "./ClassroomTypes";
import type { ClassroomResourceState } from "./ClassroomResourceEngine";

export type StrokePreview = {
  strokeId: string;
  userId: string;
  authorName: string;
  color: string;
  width: number;
  opacity: number;
  points: BoardPoint[];
  finished?: boolean;
};

export type ClassroomRealtimeHandlers = {
  onAction: (action: BoardAction) => void;
  onParticipant: (participant: ClassroomParticipant) => void;
  onCursor: (cursor: ClassroomCursor) => void;
  onPreview: (preview: StrokePreview) => void;
  onMessage: (message: ClassroomMessage) => void;
  onMaterialChange?: () => void;
  onPresentation?: (presentation: ClassroomPresentation | null) => void;
  onLiveState?: (state: ClassroomLiveState) => void;
  onClassroom?: (row: Record<string, any>) => void;
  onResources?: (state: ClassroomResourceState) => void;
  onConnection?: (connected: boolean) => void;
};

type ConnectionConfig = {
  classroomId: string;
  whiteboardId: string;
  userId: string;
  handlers: ClassroomRealtimeHandlers;
};

export class ClassroomRealtime {
  private channel: ReturnType<typeof supabase.channel> | null = null;
  private connected = false;
  private config: ConnectionConfig | null = null;
  private generation = 0;

  isConnected(): boolean { return this.connected; }

  async connect(classroomId: string, whiteboardId: string, userId: string, handlers: ClassroomRealtimeHandlers): Promise<void> {
    this.config = { classroomId, whiteboardId, userId, handlers };
    await this.open(this.config);
  }

  async reconnect(): Promise<void> {
    if (!this.config) throw new Error("The classroom realtime connection has not been configured.");
    await this.open(this.config);
  }

  private async open(config: ConnectionConfig): Promise<void> {
    const generation = ++this.generation;
    await this.removeCurrentChannel();
    const { classroomId, whiteboardId, userId, handlers } = config;
    const channel = supabase.channel(`berries-classroom-sprint3:${classroomId}:${generation}`, {
      config: { broadcast: { self: false, ack: true }, presence: { key: userId } },
    });

    channel
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "berries_teacher_whiteboard_actions", filter: `whiteboard_id=eq.${whiteboardId}` }, (payload) => handlers.onAction(boardActionFromRow(payload.new as Record<string, any>)))
      .on("postgres_changes", { event: "*", schema: "public", table: "berries_teacher_classroom_participants", filter: `classroom_id=eq.${classroomId}` }, (payload) => {
        if (payload.eventType !== "DELETE" && payload.new) handlers.onParticipant(participantFromRow(payload.new as Record<string, any>));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "berries_teacher_classroom_messages", filter: `classroom_id=eq.${classroomId}` }, (payload) => {
        if (payload.eventType !== "DELETE" && payload.new) handlers.onMessage(classroomMessageFromRow(payload.new as Record<string, any>));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "berries_teacher_classroom_material_shares", filter: `classroom_id=eq.${classroomId}` }, () => handlers.onMaterialChange?.())
      .on("postgres_changes", { event: "*", schema: "public", table: "berries_teacher_classroom_presentations", filter: `classroom_id=eq.${classroomId}` }, (payload) => handlers.onPresentation?.(payload.eventType === "DELETE" ? null : classroomPresentationFromRow(payload.new as Record<string, any>)))
      .on("postgres_changes", { event: "*", schema: "public", table: "berries_teacher_classroom_live_state", filter: `classroom_id=eq.${classroomId}` }, (payload) => {
        if (payload.eventType !== "DELETE" && payload.new) handlers.onLiveState?.(classroomLiveStateFromRow(payload.new as Record<string, any>, classroomId));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "berries_teacher_classrooms", filter: `id=eq.${classroomId}` }, (payload) => handlers.onClassroom?.(payload.new as Record<string, any>))
      .on("broadcast", { event: "cursor" }, ({ payload }) => handlers.onCursor(payload as ClassroomCursor))
      .on("broadcast", { event: "stroke-preview" }, ({ payload }) => handlers.onPreview(payload as StrokePreview))
      .on("broadcast", { event: "board-action" }, ({ payload }) => handlers.onAction(payload as BoardAction))
      .on("broadcast", { event: "resource-state" }, ({ payload }) => handlers.onResources?.(payload as ClassroomResourceState));

    this.channel = channel;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (generation !== this.generation) return;
        this.connected = false;
        handlers.onConnection?.(false);
        reject(new Error("Classroom realtime connection timed out"));
      }, 12_000);
      channel.subscribe((status) => {
        if (generation !== this.generation) return;
        if (status === "SUBSCRIBED") {
          clearTimeout(timer);
          this.connected = true;
          handlers.onConnection?.(true);
          resolve();
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          clearTimeout(timer);
          this.connected = false;
          handlers.onConnection?.(false);
          reject(new Error(`Classroom realtime failed: ${status}`));
        }
        if (status === "CLOSED") {
          clearTimeout(timer);
          this.connected = false;
          handlers.onConnection?.(false);
        }
      });
    });
  }

  async sendCursor(cursor: ClassroomCursor): Promise<void> {
    if (!this.connected || !this.channel) return;
    await this.channel.send({ type: "broadcast", event: "cursor", payload: cursor });
  }

  async sendPreview(preview: StrokePreview): Promise<void> {
    if (!this.connected || !this.channel) return;
    await this.channel.send({ type: "broadcast", event: "stroke-preview", payload: preview });
  }

  async sendResources(state: ClassroomResourceState): Promise<void> {
    if (!this.connected || !this.channel) return;
    await this.channel.send({ type: "broadcast", event: "resource-state", payload: state });
  }

  async sendAction(action: BoardAction): Promise<void> {
    if (!this.connected || !this.channel) return;
    const status = await this.channel.send({ type: "broadcast", event: "board-action", payload: action });
    if (status !== "ok") throw new Error(`Board broadcast was not acknowledged: ${status}`);
  }

  async disconnect(): Promise<void> {
    this.config = null;
    this.generation += 1;
    await this.removeCurrentChannel();
  }

  private async removeCurrentChannel(): Promise<void> {
    const current = this.channel;
    this.channel = null;
    this.connected = false;
    if (current) await supabase.removeChannel(current);
  }
}
