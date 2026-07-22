import type { BoardPoint, StrokeObject } from "./ClassroomTypes";

function distanceToSegment(point: BoardPoint, a: BoardPoint, b: BoardPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function simplifySection(points: BoardPoint[], first: number, last: number, tolerance: number, keep: Set<number>): void {
  let maxDistance = tolerance;
  let index = -1;
  for (let i = first + 1; i < last; i += 1) {
    const distance = distanceToSegment(points[i], points[first], points[last]);
    if (distance > maxDistance) {
      index = i;
      maxDistance = distance;
    }
  }
  if (index >= 0) {
    keep.add(index);
    simplifySection(points, first, index, tolerance, keep);
    simplifySection(points, index, last, tolerance, keep);
  }
}

export class StrokeEngine {
  static append(points: BoardPoint[], point: BoardPoint, minimumDistance = 0.65): BoardPoint[] {
    const previous = points[points.length - 1];
    if (previous && Math.hypot(point.x - previous.x, point.y - previous.y) < minimumDistance) return points;
    return [...points, point];
  }

  static simplify(points: BoardPoint[], tolerance = 0.7): BoardPoint[] {
    if (points.length <= 2) return points;
    const keep = new Set<number>([0, points.length - 1]);
    simplifySection(points, 0, points.length - 1, tolerance, keep);
    return [...keep].sort((a, b) => a - b).map((index) => points[index]);
  }

  static toPath(points: BoardPoint[]): string {
    if (!points.length) return "";
    if (points.length === 1) return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.01} ${points[0].y + 0.01}`;
    let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
    for (let index = 1; index < points.length - 1; index += 1) {
      const current = points[index];
      const next = points[index + 1];
      path += ` Q ${current.x.toFixed(2)} ${current.y.toFixed(2)} ${((current.x + next.x) / 2).toFixed(2)} ${((current.y + next.y) / 2).toFixed(2)}`;
    }
    const last = points[points.length - 1];
    path += ` L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`;
    return path;
  }

  static hitTest(stroke: StrokeObject, point: BoardPoint, padding = 8): boolean {
    const threshold = stroke.width / 2 + padding;
    for (let index = 1; index < stroke.points.length; index += 1) {
      if (distanceToSegment(point, stroke.points[index - 1], stroke.points[index]) <= threshold) return true;
    }
    return false;
  }

  static translate(stroke: StrokeObject, dx: number, dy: number): StrokeObject {
    return { ...stroke, points: stroke.points.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy })), updatedAt: new Date().toISOString() };
  }
}
