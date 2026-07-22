import type { BoardBounds, BoardObject, BoardPoint, ClassroomMaterial, MaterialBoardObject, ShapeKind, ShapeObject, StrokeObject, TeachingToolKind, TeachingToolObject, TextObject } from "./ClassroomTypes";
import { createId } from "./ClassroomTypes";
import { StrokeEngine } from "./StrokeEngine";

export function normalizeBounds(start: BoardPoint, end: BoardPoint): BoardBounds {
  return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) };
}

export function objectBounds(object: BoardObject): BoardBounds {
  if (object.kind !== "stroke") return object.bounds;
  const xs = object.points.map((point) => point.x);
  const ys = object.points.map((point) => point.y);
  const padding = object.width / 2;
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  return { x: minX - padding, y: minY - padding, width: maxX - minX + padding * 2, height: maxY - minY + padding * 2 };
}

export function boundsContain(bounds: BoardBounds, point: BoardPoint, padding = 0): boolean {
  return point.x >= bounds.x - padding && point.x <= bounds.x + bounds.width + padding && point.y >= bounds.y - padding && point.y <= bounds.y + bounds.height + padding;
}

export function hitTestObject(object: BoardObject, point: BoardPoint, padding = 8): boolean {
  if (object.kind === "stroke") return StrokeEngine.hitTest(object, point, padding);
  return boundsContain(object.bounds, point, padding);
}

export function findTopObject(objects: BoardObject[], point: BoardPoint): BoardObject | null {
  for (let index = objects.length - 1; index >= 0; index -= 1) {
    if (hitTestObject(objects[index], point)) return objects[index];
  }
  return null;
}

export function translateObject(object: BoardObject, dx: number, dy: number): BoardObject {
  if (object.locked) return object;
  if (object.kind === "stroke") return StrokeEngine.translate(object, dx, dy);
  return { ...object, bounds: { ...object.bounds, x: object.bounds.x + dx, y: object.bounds.y + dy }, updatedAt: new Date().toISOString() };
}

export function resizeObject(object: BoardObject, nextBounds: BoardBounds): BoardObject {
  if (object.locked) return object;
  const width = Math.max(12, nextBounds.width);
  const height = Math.max(12, nextBounds.height);
  if (object.kind !== "stroke") return { ...object, bounds: { ...nextBounds, width, height }, updatedAt: new Date().toISOString() };
  const previous = objectBounds(object);
  const scaleX = width / Math.max(1, previous.width);
  const scaleY = height / Math.max(1, previous.height);
  return {
    ...object,
    points: object.points.map((point) => ({ ...point, x: nextBounds.x + (point.x - previous.x) * scaleX, y: nextBounds.y + (point.y - previous.y) * scaleY })),
    updatedAt: new Date().toISOString(),
  };
}

export function createShapeObject(base: Omit<ShapeObject, "kind" | "shape" | "bounds">, shape: ShapeKind, start: BoardPoint, end: BoardPoint): ShapeObject {
  return { ...base, kind: "shape", shape, bounds: normalizeBounds(start, end) };
}

export function createTextObject(base: Omit<TextObject, "kind" | "text" | "bounds">, point: BoardPoint, text: string, fontSize: number): TextObject {
  const lines = text.split("\n");
  const longest = lines.reduce((max, line) => Math.max(max, line.length), 1);
  return { ...base, kind: "text", text, fontSize, bounds: { x: point.x, y: point.y, width: Math.max(80, longest * fontSize * 0.62), height: Math.max(fontSize * 1.45, lines.length * fontSize * 1.35) } };
}

export function createStrokeObject(base: Omit<StrokeObject, "kind" | "points">, points: BoardPoint[]): StrokeObject {
  return { ...base, kind: "stroke", points: StrokeEngine.simplify(points) };
}

export function createMaterialBoardObject(base: Pick<MaterialBoardObject, "authorId" | "authorName">, material: ClassroomMaterial, point: BoardPoint = { x: 120, y: 120 }): MaterialBoardObject {
  const now = new Date().toISOString();
  return { ...base, id: createId("material"), kind: "material", materialId: material.id, title: material.title, materialKind: material.kind, mimeType: material.mimeType, page: 1, createdAt: now, updatedAt: now, rotation: 0, bounds: { x: point.x, y: point.y, width: 260, height: 170 } };
}

export function createTeachingToolObject(base: Pick<TeachingToolObject, "authorId" | "authorName">, teachingTool: TeachingToolKind, title: string, color: string, point: BoardPoint = { x: 140, y: 160 }): TeachingToolObject {
  const now = new Date().toISOString();
  return { ...base, id: createId("tool"), kind: "teaching_tool", teachingTool, title, color, createdAt: now, updatedAt: now, rotation: 0, bounds: { x: point.x, y: point.y, width: teachingTool === "number_line" || teachingTool === "ruler" ? 360 : 220, height: teachingTool === "number_line" || teachingTool === "ruler" ? 90 : 220 } };
}

export function duplicateObject(object: BoardObject, authorId: string, authorName: string): BoardObject {
  const now = new Date().toISOString();
  const copy = { ...object, id: createId(object.kind), authorId, authorName, createdAt: now, updatedAt: now, locked: false, groupId: null } as BoardObject;
  return translateObject(copy, 28, 28);
}

export function rotateObject(object: BoardObject, degrees: number): BoardObject {
  if (object.locked || object.kind === "stroke") return object;
  return { ...object, rotation: ((object.rotation || 0) + degrees) % 360, updatedAt: new Date().toISOString() } as BoardObject;
}
