import { createId } from "./ClassroomTypes";
import type { WebSearchTarget } from "./WebSearchProvider";

export type ClassroomResourceLayer = {
  id: string;
  target: WebSearchTarget;
  x: number;
  y: number;
  width: number;
  height: number;
  minimized: boolean;
  active: boolean;
  revision: number;
  interactionLocked: boolean;
  sessionKey: number;
};

export type ClassroomResourceState = {
  layers: ClassroomResourceLayer[];
  updatedBy: string;
  updatedAt: string;
};

export class ClassroomResourceEngine {
  private layers: ClassroomResourceLayer[] = [];

  all(): ClassroomResourceLayer[] { return this.layers.map((layer) => ({ ...layer, target: { ...layer.target } })); }

  open(target: WebSearchTarget): ClassroomResourceLayer {
    const offset = (this.layers.length % 5) * 24;
    const layer: ClassroomResourceLayer = {
      id: createId("resource"), target: { ...target }, x: 18 + offset, y: 18 + offset,
      width: 720, height: 540, minimized: false, active: true, revision: 1, interactionLocked: target.kind === "game", sessionKey: 1,
    };
    this.layers = this.layers.map((item) => ({ ...item, active: false })).concat(layer);
    return { ...layer, target: { ...layer.target } };
  }

  update(id: string, patch: Partial<Omit<ClassroomResourceLayer, "id" | "target">> & { target?: WebSearchTarget }): void {
    this.layers = this.layers.map((layer) => layer.id === id
      ? { ...layer, ...patch, target: patch.target ? { ...patch.target } : layer.target, revision: layer.revision + 1 }
      : patch.active ? { ...layer, active: false } : layer);
  }

  close(id: string): void {
    const wasActive = this.layers.some((layer) => layer.id === id && layer.active);
    this.layers = this.layers.filter((layer) => layer.id !== id);
    if (wasActive && this.layers.length) this.layers[this.layers.length - 1] = { ...this.layers[this.layers.length - 1], active: true };
  }

  hydrate(layers: ClassroomResourceLayer[]): void {
    this.layers = layers.map((layer) => ({ ...layer, interactionLocked: layer.interactionLocked ?? layer.target.kind === "game", sessionKey: layer.sessionKey ?? 1, target: { ...layer.target } }));
  }

  snapshot(updatedBy: string): ClassroomResourceState {
    return { layers: this.all(), updatedBy, updatedAt: new Date().toISOString() };
  }
}
