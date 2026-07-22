import type { ClassroomCursor } from "./ClassroomTypes";

export class CursorEngine {
  private cursors = new Map<string, ClassroomCursor>();
  constructor(private readonly staleAfterMs = 3500) {}

  upsert(cursor: ClassroomCursor): void {
    this.cursors.set(cursor.userId, cursor);
  }

  remove(userId: string): void {
    this.cursors.delete(userId);
  }

  active(now = Date.now()): ClassroomCursor[] {
    for (const [userId, cursor] of this.cursors) {
      if (now - cursor.updatedAt > this.staleAfterMs) this.cursors.delete(userId);
    }
    return [...this.cursors.values()];
  }

  writingNames(now = Date.now()): string[] {
    return this.active(now).filter((cursor) => cursor.activity === "drawing").map((cursor) => cursor.displayName);
  }
}
