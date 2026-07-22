import {
  CLASSROOM_ENGINE_VERSION,
  DEFAULT_CAMERA,
  createId,
  type BoardAction,
  type BoardActionType,
  type BoardCamera,
  type BoardObject,
  type BoardTemplateKey,
  type HistoryScope,
  type WhiteboardSnapshot,
} from "./ClassroomTypes";
import { HistoryEngine } from "./HistoryEngine";

export type WhiteboardState = {
  template: BoardTemplateKey;
  camera: BoardCamera;
  objects: BoardObject[];
  revision: number;
};

const DEFAULT_STATE: WhiteboardState = { template: "blank", camera: DEFAULT_CAMERA, objects: [], revision: 0 };

function applyAction(state: WhiteboardState, action: BoardAction): WhiteboardState {
  const payload = action.payload;
  if (action.actionType === "object.add") {
    const object = payload.object as BoardObject | undefined;
    if (!object || state.objects.some((item) => item.id === object.id)) return state;
    return { ...state, objects: [...state.objects, object], revision: state.revision + 1 };
  }
  if (action.actionType === "object.update") {
    const object = payload.object as BoardObject | undefined;
    if (!object) return state;
    return { ...state, objects: state.objects.map((item) => item.id === object.id ? object : item), revision: state.revision + 1 };
  }
  if (action.actionType === "object.delete") {
    const objectId = String(payload.objectId || "");
    return { ...state, objects: state.objects.filter((item) => item.id !== objectId), revision: state.revision + 1 };
  }
  if (action.actionType === "board.clear") return { ...state, objects: [], revision: state.revision + 1 };
  if (action.actionType === "board.template") return { ...state, template: payload.template as BoardTemplateKey, revision: state.revision + 1 };
  if (action.actionType === "board.camera") return { ...state, camera: payload.camera as BoardCamera, revision: state.revision + 1 };
  return state;
}

export class WhiteboardEngine {
  private baseline: WhiteboardSnapshot | null = null;
  private state: WhiteboardState = { ...DEFAULT_STATE, camera: { ...DEFAULT_CAMERA } };
  private readonly history = new HistoryEngine();

  hydrate(snapshot: WhiteboardSnapshot | null, actions: BoardAction[]): WhiteboardState {
    this.baseline = snapshot;
    this.history.setActions(actions);
    return this.rebuild();
  }

  append(action: BoardAction): WhiteboardState {
    this.history.append(action);
    return this.rebuild();
  }

  createAction(whiteboardId: string, userId: string, actionType: BoardActionType, payload: Record<string, unknown>): BoardAction {
    return { id: createId("board"), whiteboardId, userId, actionType, payload, createdAt: new Date().toISOString() };
  }

  buildUndoAction(whiteboardId: string, userId: string, scope: HistoryScope): BoardAction | null {
    const target = this.history.nextUndoTarget(userId, scope);
    return target ? this.createAction(whiteboardId, userId, "history.undo", { targetId: target.id, scope }) : null;
  }

  buildRedoAction(whiteboardId: string, userId: string, scope: HistoryScope): BoardAction | null {
    const target = this.history.nextRedoTarget(userId, scope);
    return target ? this.createAction(whiteboardId, userId, "history.redo", { targetId: target.id, scope }) : null;
  }

  canUndo(userId: string, scope: HistoryScope): boolean { return this.history.canUndo(userId, scope); }
  canRedo(userId: string, scope: HistoryScope): boolean { return this.history.canRedo(userId, scope); }

  getState(): WhiteboardState {
    return { ...this.state, camera: { ...this.state.camera }, objects: [...this.state.objects] };
  }

  getActions(): BoardAction[] {
    return this.history.getActions();
  }

  snapshot(actionCursor: string | null): WhiteboardSnapshot {
    return {
      version: 1,
      engineVersion: CLASSROOM_ENGINE_VERSION,
      template: this.state.template,
      camera: this.state.camera,
      objects: this.state.objects,
      actionCursor,
      savedAt: new Date().toISOString(),
    };
  }

  private rebuild(): WhiteboardState {
    const base: WhiteboardState = this.baseline
      ? { template: this.baseline.template, camera: this.baseline.camera, objects: this.baseline.objects, revision: 0 }
      : { ...DEFAULT_STATE, camera: { ...DEFAULT_CAMERA }, objects: [] };
    const undone = this.history.getUndoneTargets();
    this.state = this.history.getActions().reduce((current, action) => {
      if (action.actionType === "history.undo" || action.actionType === "history.redo" || undone.has(action.id)) return current;
      return applyAction(current, action);
    }, base);
    return this.getState();
  }
}
