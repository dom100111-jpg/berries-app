import type { BoardAction, HistoryScope } from "./ClassroomTypes";

const UNDOABLE = new Set(["object.add", "object.update", "object.delete", "board.clear", "board.template"]);

export class HistoryEngine {
  private actions: BoardAction[] = [];

  setActions(actions: BoardAction[]): void {
    this.actions = [...actions].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  append(action: BoardAction): void {
    if (!this.actions.some((item) => item.id === action.id)) this.actions.push(action);
  }

  getActions(): BoardAction[] {
    return [...this.actions];
  }

  getUndoneTargets(): Set<string> {
    const undone = new Set<string>();
    for (const action of this.actions) {
      const targetId = typeof action.payload.targetId === "string" ? action.payload.targetId : "";
      if (!targetId) continue;
      if (action.actionType === "history.undo") undone.add(targetId);
      if (action.actionType === "history.redo") undone.delete(targetId);
    }
    return undone;
  }

  nextUndoTarget(userId: string, scope: HistoryScope): BoardAction | null {
    const undone = this.getUndoneTargets();
    for (let index = this.actions.length - 1; index >= 0; index -= 1) {
      const action = this.actions[index];
      if (!UNDOABLE.has(action.actionType) || undone.has(action.id)) continue;
      if (scope === "classroom" || action.userId === userId) return action;
    }
    return null;
  }

  nextRedoTarget(userId: string, scope: HistoryScope): BoardAction | null {
    const undone = this.getUndoneTargets();
    for (let index = this.actions.length - 1; index >= 0; index -= 1) {
      const action = this.actions[index];
      if (!undone.has(action.id)) continue;
      if (scope === "classroom" || action.userId === userId) return action;
    }
    return null;
  }

  canUndo(userId: string, scope: HistoryScope): boolean {
    return Boolean(this.nextUndoTarget(userId, scope));
  }

  canRedo(userId: string, scope: HistoryScope): boolean {
    return Boolean(this.nextRedoTarget(userId, scope));
  }
}
