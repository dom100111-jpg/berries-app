import type { BoardBounds, BoardObject, BoardPoint, ResizeHandle } from "./ClassroomTypes";
import { findTopObject, objectBounds, resizeObject, translateObject } from "./WhiteboardObjects";

export class SelectionEngine {
  private selectedId: string | null = null;

  selectAt(objects: BoardObject[], point: BoardPoint): BoardObject | null {
    const object = findTopObject(objects, point);
    this.selectedId = object?.id || null;
    return object;
  }

  select(id: string | null): void {
    this.selectedId = id;
  }

  getSelectedId(): string | null {
    return this.selectedId;
  }

  getSelected(objects: BoardObject[]): BoardObject | null {
    return objects.find((object) => object.id === this.selectedId) || null;
  }

  getBounds(objects: BoardObject[]): BoardBounds | null {
    const selected = this.getSelected(objects);
    return selected ? objectBounds(selected) : null;
  }

  move(objects: BoardObject[], dx: number, dy: number): BoardObject[] {
    return objects.map((object) => object.id === this.selectedId ? translateObject(object, dx, dy) : object);
  }

  resize(objects: BoardObject[], handle: ResizeHandle, dx: number, dy: number): BoardObject[] {
    const selected = this.getSelected(objects);
    if (!selected) return objects;
    const bounds = objectBounds(selected);
    const next = { ...bounds };
    if (handle.includes("w")) { next.x += dx; next.width -= dx; } else next.width += dx;
    if (handle.includes("n")) { next.y += dy; next.height -= dy; } else next.height += dy;
    return objects.map((object) => object.id === selected.id ? resizeObject(object, next) : object);
  }

  clear(): void {
    this.selectedId = null;
  }
}
