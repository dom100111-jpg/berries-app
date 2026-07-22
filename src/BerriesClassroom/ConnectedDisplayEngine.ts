import type { RealtimeChannel } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import { supabase } from "../lib/supabase";
import type { ClassroomCursor } from "./ClassroomTypes";
import type { ClassroomSessionState } from "./ClassroomSession";

export type ConnectedDisplaySession = {
  code: string;
  expiresAt: string;
  url: string;
};

export type ConnectedDisplayPayload = {
  lessonTitle: string;
  board: ClassroomSessionState["board"];
  cursors: ClassroomCursor[];
  resources: ClassroomSessionState["resources"];
  presentation: ClassroomSessionState["presentation"];
  liveState: ClassroomSessionState["liveState"];
  sentAt: string;
};

export class ConnectedDisplayEngine {
  private channel: RealtimeChannel | null = null;
  private active: ConnectedDisplaySession | null = null;

  getActive(): ConnectedDisplaySession | null { return this.active; }

  async start(classroomId: string): Promise<ConnectedDisplaySession> {
    const { data, error } = await supabase.rpc("create_teacher_classroom_display_phase3", { p_classroom_id: classroomId });
    if (error) throw error;
    const value = data as Record<string, unknown> | null;
    const code = String(value?.code || "").trim();
    if (!/^\d{6}$/.test(code)) throw new Error("The display code could not be created.");
    const configured = String(process.env.EXPO_PUBLIC_CLASSROOM_DISPLAY_URL || "").trim();
    const base = configured || Linking.createURL("/classroom-display");
    const url = `${base}${base.includes("?") ? "&" : "?"}code=${encodeURIComponent(code)}`;
    this.active = { code, expiresAt: String(value?.expiresAt || value?.expires_at || ""), url };
    await this.connect(code);
    return this.active;
  }

  async publish(state: ClassroomSessionState, cursor?: ClassroomCursor): Promise<void> {
    if (!this.channel || !this.active || !state.context) return;
    const cursors = cursor
      ? [...state.cursors.filter((item) => item.userId !== cursor.userId), cursor]
      : state.cursors;
    await this.channel.send({
      type: "broadcast",
      event: "display-state",
      payload: { lessonTitle: state.context.lessonTitle, board: state.board, cursors, resources: state.resources, presentation: state.presentation, liveState: state.liveState, sentAt: new Date().toISOString() } satisfies ConnectedDisplayPayload,
    });
  }

  async stop(classroomId: string): Promise<void> {
    try { await supabase.rpc("close_teacher_classroom_display_phase3", { p_classroom_id: classroomId }); } catch {}
    if (this.channel) await supabase.removeChannel(this.channel);
    this.channel = null;
    this.active = null;
  }

  async destroy(): Promise<void> {
    if (this.channel) await supabase.removeChannel(this.channel);
    this.channel = null;
  }

  private async connect(code: string): Promise<void> {
    if (this.channel) await supabase.removeChannel(this.channel);
    this.channel = supabase.channel(`berries-classroom-display:${code}`, { config: { broadcast: { self: false, ack: true } } });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("The display connection timed out.")), 10_000);
      this.channel!.subscribe((status) => {
        if (status === "SUBSCRIBED") { clearTimeout(timer); resolve(); }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { clearTimeout(timer); reject(new Error("The display connection could not start.")); }
      });
    });
  }
}
