import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import { boardActionFromRow } from "./BoardState";
import type { BoardAction, WhiteboardSnapshot } from "./ClassroomTypes";

const CACHE_PREFIX = "berries.classroom.phase1";
const OUTBOX_PREFIX = "berries.classroom.phase1.outbox";

type CachedBoard = { snapshot: WhiteboardSnapshot | null; actions: BoardAction[]; cachedAt: string };

export class PersistenceEngine {
  async load(whiteboardId: string): Promise<CachedBoard> {
    const cached = await this.loadLocal(whiteboardId);
    try {
      const phase3 = await supabase.rpc("get_teacher_whiteboard_state_phase3", { p_whiteboard_id: whiteboardId });
      if (!phase3.error && phase3.data) {
        const value = phase3.data as any;
        const snapshot = this.isSnapshot(value.snapshot) ? value.snapshot as WhiteboardSnapshot : null;
        const actions = (Array.isArray(value.actions) ? value.actions : []).map(boardActionFromRow);
        const remote = { snapshot, actions, cachedAt: new Date().toISOString() };
        await this.saveLocal(whiteboardId, remote);
        return remote;
      }
      const { data: board, error: boardError } = await supabase
        .from("berries_teacher_whiteboards")
        .select("snapshot")
        .eq("id", whiteboardId)
        .single();
      if (boardError) throw boardError;
      const snapshot = this.isSnapshot(board?.snapshot) ? board.snapshot as WhiteboardSnapshot : null;
      const query = supabase
        .from("berries_teacher_whiteboard_actions")
        .select("id, client_action_id, whiteboard_id, user_id, action_type, payload, created_at")
        .eq("whiteboard_id", whiteboardId)
        .order("created_at", { ascending: true });
      // The database action log remains the source of truth so history can be
      // undone without an artificial limit. Snapshots are the offline/recovery
      // fallback and can later be used for progressive hydration.
      const { data: rows, error } = await query;
      if (error) throw error;
      const allActions = (rows || []).map(boardActionFromRow);
      const actions = snapshot?.actionCursor
        ? allActions.filter((action) => action.createdAt > snapshot.actionCursor!)
        : allActions;
      const remote = { snapshot, actions, cachedAt: new Date().toISOString() };
      const cachedActions = snapshot?.actionCursor
        ? allActions.filter((action) => action.createdAt > snapshot.actionCursor!)
        : actions.slice(-2000);
      await this.saveLocal(whiteboardId, { snapshot, actions: cachedActions, cachedAt: remote.cachedAt });
      return remote;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  }

  async saveAction(action: BoardAction): Promise<void> {
    const { error } = await supabase.rpc("append_teacher_whiteboard_action", {
      p_whiteboard_id: action.whiteboardId,
      p_client_action_id: action.id,
      p_action_type: action.actionType,
      p_payload: action.payload,
      p_created_at: action.createdAt,
    });
    if (error && error.code !== "23505") throw error;
  }

  async saveOrQueue(action: BoardAction): Promise<"saved" | "queued"> {
    try {
      await this.saveAction(action);
      return "saved";
    } catch (error) {
      await this.queueAction(action);
      return "queued";
    }
  }

  async flushOutbox(whiteboardId: string): Promise<{ saved: BoardAction[]; remaining: number }> {
    const key = `${OUTBOX_PREFIX}.${whiteboardId}`;
    let actions: BoardAction[] = [];
    try {
      const raw = await AsyncStorage.getItem(key);
      actions = raw ? JSON.parse(raw) as BoardAction[] : [];
    } catch { return { saved: [], remaining: 0 }; }
    const remaining: BoardAction[] = [];
    const saved: BoardAction[] = [];
    for (const action of actions) {
      try { await this.saveAction(action); saved.push(action); } catch { remaining.push(action); }
    }
    try {
      if (remaining.length) await AsyncStorage.setItem(key, JSON.stringify(remaining));
      else await AsyncStorage.removeItem(key);
    } catch {}
    return { saved, remaining: remaining.length };
  }

  async saveSnapshot(whiteboardId: string, snapshot: WhiteboardSnapshot): Promise<void> {
    const { error } = await supabase.rpc("save_teacher_whiteboard_snapshot", {
      p_whiteboard_id: whiteboardId,
      p_snapshot: snapshot,
    });
    if (error) throw error;
    await this.saveLocal(whiteboardId, { snapshot, actions: [], cachedAt: new Date().toISOString() });
  }

  async cacheState(whiteboardId: string, snapshot: WhiteboardSnapshot, actions: BoardAction[]): Promise<void> {
    await this.saveLocal(whiteboardId, { snapshot, actions: actions.slice(-2000), cachedAt: new Date().toISOString() });
  }

  private async loadLocal(whiteboardId: string): Promise<CachedBoard | null> {
    try {
      const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}.${whiteboardId}`);
      return raw ? JSON.parse(raw) as CachedBoard : null;
    } catch {
      return null;
    }
  }

  private async saveLocal(whiteboardId: string, value: CachedBoard): Promise<void> {
    try { await AsyncStorage.setItem(`${CACHE_PREFIX}.${whiteboardId}`, JSON.stringify(value)); } catch {}
  }

  private async queueAction(action: BoardAction): Promise<void> {
    const key = `${OUTBOX_PREFIX}.${action.whiteboardId}`;
    try {
      const raw = await AsyncStorage.getItem(key);
      const actions = raw ? JSON.parse(raw) as BoardAction[] : [];
      if (!actions.some((item) => item.id === action.id)) actions.push(action);
      await AsyncStorage.setItem(key, JSON.stringify(actions.slice(-2000)));
    } catch {}
  }

  private isSnapshot(value: unknown): value is WhiteboardSnapshot {
    if (!value || typeof value !== "object") return false;
    const snapshot = value as Partial<WhiteboardSnapshot>;
    return snapshot.version === 1 && Array.isArray(snapshot.objects) && typeof snapshot.template === "string";
  }
}
