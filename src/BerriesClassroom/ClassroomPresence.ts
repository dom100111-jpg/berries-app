import type { ClassroomCursor, DrawingTool, PresenceActivity } from "./ClassroomTypes";

export class ClassroomPresence {
  private activity: PresenceActivity = "joining";
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly onActivity: (activity: PresenceActivity) => void, private readonly idleAfterMs = 45_000) {}

  set(activity: PresenceActivity): void {
    if (this.activity === activity) {
      this.armIdleTimer();
      return;
    }
    this.activity = activity;
    this.onActivity(activity);
    this.armIdleTimer();
  }

  touch(): void {
    if (this.activity === "idle" || this.activity === "joining") this.set("active");
    else this.armIdleTimer();
  }

  cursor(userId: string, displayName: string, x: number, y: number, color: string, tool: DrawingTool): ClassroomCursor {
    return { userId, displayName, x, y, color, tool, activity: this.activity, updatedAt: Date.now() };
  }

  destroy(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
  }

  private armIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.activity === "disconnected") return;
    this.idleTimer = setTimeout(() => {
      this.activity = "idle";
      this.onActivity("idle");
    }, this.idleAfterMs);
  }
}
