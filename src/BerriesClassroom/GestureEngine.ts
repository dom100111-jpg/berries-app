import type { BoardPoint } from "./ClassroomTypes";

export type TouchLike = { pageX: number; pageY: number; locationX?: number; locationY?: number };
export type PinchState = { distance: number; center: BoardPoint; zoom: number };

function distance(a: TouchLike, b: TouchLike): number {
  return Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
}

function center(a: TouchLike, b: TouchLike): BoardPoint {
  return { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 };
}

export class GestureEngine {
  private pinch: PinchState | null = null;
  private lastTap = 0;
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;

  beginPinch(touches: TouchLike[], zoom: number): PinchState | null {
    if (touches.length < 2) return null;
    this.pinch = { distance: Math.max(1, distance(touches[0], touches[1])), center: center(touches[0], touches[1]), zoom };
    return this.pinch;
  }

  updatePinch(touches: TouchLike[]): { center: BoardPoint; zoom: number; dx: number; dy: number } | null {
    if (!this.pinch || touches.length < 2) return null;
    const nextCenter = center(touches[0], touches[1]);
    const nextDistance = Math.max(1, distance(touches[0], touches[1]));
    return {
      center: nextCenter,
      zoom: this.pinch.zoom * (nextDistance / this.pinch.distance),
      dx: nextCenter.x - this.pinch.center.x,
      dy: nextCenter.y - this.pinch.center.y,
    };
  }

  endPinch(): void {
    this.pinch = null;
  }

  registerTap(now = Date.now(), threshold = 300): "single" | "double" {
    const result = now - this.lastTap <= threshold ? "double" : "single";
    this.lastTap = result === "double" ? 0 : now;
    return result;
  }

  startLongPress(callback: () => void, delay = 520): void {
    this.cancelLongPress();
    this.longPressTimer = setTimeout(callback, delay);
  }

  cancelLongPress(): void {
    if (this.longPressTimer) clearTimeout(this.longPressTimer);
    this.longPressTimer = null;
  }
}
