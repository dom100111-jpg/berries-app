import { clamp, type BoardCamera, type BoardPoint } from "./ClassroomTypes";

export const MIN_BOARD_ZOOM = 0.2;
export const MAX_BOARD_ZOOM = 6;

export class CameraEngine {
  private camera: BoardCamera;

  constructor(initial: BoardCamera = { x: 0, y: 0, zoom: 1 }) {
    this.camera = { ...initial, zoom: clamp(initial.zoom, MIN_BOARD_ZOOM, MAX_BOARD_ZOOM) };
  }

  get(): BoardCamera {
    return { ...this.camera };
  }

  set(camera: BoardCamera): BoardCamera {
    this.camera = { x: camera.x, y: camera.y, zoom: clamp(camera.zoom, MIN_BOARD_ZOOM, MAX_BOARD_ZOOM) };
    return this.get();
  }

  screenToWorld(point: BoardPoint): BoardPoint {
    return { ...point, x: (point.x - this.camera.x) / this.camera.zoom, y: (point.y - this.camera.y) / this.camera.zoom };
  }

  worldToScreen(point: BoardPoint): BoardPoint {
    return { ...point, x: point.x * this.camera.zoom + this.camera.x, y: point.y * this.camera.zoom + this.camera.y };
  }

  pan(dx: number, dy: number): BoardCamera {
    this.camera = { ...this.camera, x: this.camera.x + dx, y: this.camera.y + dy };
    return this.get();
  }

  zoomAt(screenPoint: BoardPoint, nextZoom: number): BoardCamera {
    const world = this.screenToWorld(screenPoint);
    const zoom = clamp(nextZoom, MIN_BOARD_ZOOM, MAX_BOARD_ZOOM);
    this.camera = { x: screenPoint.x - world.x * zoom, y: screenPoint.y - world.y * zoom, zoom };
    return this.get();
  }

  zoomToBounds(bounds: { x: number; y: number; width: number; height: number }, viewport: { width: number; height: number }, padding = 64): BoardCamera {
    const availableWidth = Math.max(1, viewport.width - padding * 2);
    const availableHeight = Math.max(1, viewport.height - padding * 2);
    const zoom = clamp(Math.min(availableWidth / Math.max(1, bounds.width), availableHeight / Math.max(1, bounds.height)), MIN_BOARD_ZOOM, MAX_BOARD_ZOOM);
    this.camera = {
      zoom,
      x: viewport.width / 2 - (bounds.x + bounds.width / 2) * zoom,
      y: viewport.height / 2 - (bounds.y + bounds.height / 2) * zoom,
    };
    return this.get();
  }

  reset(): BoardCamera {
    this.camera = { x: 0, y: 0, zoom: 1 };
    return this.get();
  }
}
