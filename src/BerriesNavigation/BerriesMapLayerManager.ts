// src/BerriesNavigation/BerriesMapLayerManager.ts
// BERRIES MAP LAYER MANAGER
// Professional map-object ownership layer.
//
// Rules:
// - Screens/features do not draw directly on MapView.
// - Each feature owns an isolated layer.
// - Exclusive layers hide non-exclusive layers temporarily.
// - Reading render data never notifies React.
// - Listener notifications are coalesced async to avoid React maximum-depth loops.

import { BerriesLatLng } from "./NavigationTypes";

export type BerriesMapLayerKind =
  | "driver"
  | "passenger"
  | "route"
  | "pickup"
  | "dropoff"
  | "nearby_drivers"
  | "preview"
  | "debug"
  | "custom";

export type BerriesMapMarker = {
  id: string;
  coordinate: BerriesLatLng;
  kind?: string;
  title?: string | null;
  description?: string | null;
  heading?: number | null;
  zIndex?: number;
  imageKey?: string | null;
  anchor?: { x: number; y: number };
  visible?: boolean;
  metadata?: Record<string, unknown>;
};

export type BerriesMapPolyline = {
  id: string;
  coordinates: BerriesLatLng[];
  kind?: "remaining" | "traveled" | "glow" | "lane" | "center" | "custom" | "maneuver-sign";
  strokeWidth?: number;
  strokeColor?: string;
  zIndex?: number;
  visible?: boolean;
  lineDashPattern?: number[];
  metadata?: Record<string, unknown>;
};

export type BerriesMapPolygon = {
  id: string;
  coordinates: BerriesLatLng[];
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  zIndex?: number;
  visible?: boolean;
  metadata?: Record<string, unknown>;
};

export type BerriesMapLayerPayload = {
  markers: BerriesMapMarker[];
  polylines: BerriesMapPolyline[];
  polygons: BerriesMapPolygon[];
};

export type BerriesMapLayer = BerriesMapLayerPayload & {
  id: string;
  owner: string;
  kind: BerriesMapLayerKind;
  exclusive: boolean;
  visible: boolean;
  priority: number;
  createdAt: number;
  updatedAt: number;
};

export type BerriesMapRenderPackage = BerriesMapLayerPayload & {
  visibleLayerIds: string[];
  exclusiveLayerId: string | null;
  version: number;
};

type Listener = (renderPackage: BerriesMapRenderPackage) => void;

function validPoint(point?: BerriesLatLng | null): point is BerriesLatLng {
  return !!point && Number.isFinite(point.latitude) && Number.isFinite(point.longitude);
}

function cleanCoords<T extends { coordinates?: BerriesLatLng[] }>(item: T): T {
  return {
    ...item,
    coordinates: (item.coordinates || []).filter(validPoint),
  };
}

function cleanMarker(marker: BerriesMapMarker): BerriesMapMarker {
  return {
    ...marker,
    visible: marker.visible !== false,
    zIndex: Number.isFinite(marker.zIndex) ? Number(marker.zIndex) : 1,
    anchor: marker.anchor || { x: 0.5, y: 0.5 },
  };
}

function sameMarkerArray(a: BerriesMapMarker[], b: BerriesMapMarker[]) {
  if (a.length !== b.length) return false;
  return a.every((item, index) => JSON.stringify(item) === JSON.stringify(b[index]));
}

function samePolylineArray(a: BerriesMapPolyline[], b: BerriesMapPolyline[]) {
  if (a.length !== b.length) return false;
  return a.every((item, index) => JSON.stringify(item) === JSON.stringify(b[index]));
}

function samePolygonArray(a: BerriesMapPolygon[], b: BerriesMapPolygon[]) {
  if (a.length !== b.length) return false;
  return a.every((item, index) => JSON.stringify(item) === JSON.stringify(b[index]));
}

export class BerriesMapLayerManager {
  private layers = new Map<string, BerriesMapLayer>();
  private listeners = new Set<Listener>();
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private version = 0;

  registerLayer(input: {
    id: string;
    owner: string;
    kind?: BerriesMapLayerKind;
    exclusive?: boolean;
    priority?: number;
  }) {
    if (!input.id) throw new Error("BerriesMapLayerManager.registerLayer requires id");

    const now = Date.now();
    const existing = this.layers.get(input.id);
    const layer: BerriesMapLayer = {
      id: input.id,
      owner: input.owner || input.id,
      kind: input.kind || existing?.kind || "custom",
      exclusive: input.exclusive === true,
      priority: Number.isFinite(input.priority) ? Number(input.priority) : existing?.priority || 0,
      visible: existing?.visible ?? true,
      markers: existing?.markers || [],
      polylines: existing?.polylines || [],
      polygons: existing?.polygons || [],
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    this.layers.set(layer.id, layer);
    return this.markChanged();
  }

  unregisterLayer(id: string) {
    if (!this.layers.has(id)) return this.getRenderPackage();
    this.layers.delete(id);
    return this.markChanged();
  }

  removeByOwner(owner: string) {
    let changed = false;
    Array.from(this.layers.values()).forEach((layer) => {
      if (layer.owner === owner) {
        this.layers.delete(layer.id);
        changed = true;
      }
    });
    return changed ? this.markChanged() : this.getRenderPackage();
  }

  setExclusive(id: string, exclusive: boolean) {
    const layer = this.layers.get(id);
    if (!layer || layer.exclusive === exclusive) return this.getRenderPackage();
    this.layers.set(id, { ...layer, exclusive, updatedAt: Date.now() });
    return this.markChanged();
  }

  setVisible(id: string, visible: boolean) {
    const layer = this.layers.get(id);
    if (!layer || layer.visible === visible) return this.getRenderPackage();
    this.layers.set(id, { ...layer, visible, updatedAt: Date.now() });
    return this.markChanged();
  }

  setMarkers(layerId: string, markers: BerriesMapMarker[]) {
    const layer = this.ensureLayerWithoutEmit(layerId);
    const nextMarkers = markers
      .filter((marker) => validPoint(marker.coordinate))
      .map(cleanMarker)
      .filter((marker) => marker.visible !== false);

    if (sameMarkerArray(layer.markers, nextMarkers)) return this.getRenderPackage();

    this.layers.set(layerId, { ...layer, markers: nextMarkers, updatedAt: Date.now() });
    return this.markChanged();
  }

  setPolylines(layerId: string, polylines: BerriesMapPolyline[]) {
    const layer = this.ensureLayerWithoutEmit(layerId);
    const nextPolylines = polylines
      .map(cleanCoords)
      .filter((line) => line.visible !== false && line.coordinates.length > 1);

    if (samePolylineArray(layer.polylines, nextPolylines)) return this.getRenderPackage();

    this.layers.set(layerId, { ...layer, polylines: nextPolylines, updatedAt: Date.now() });
    return this.markChanged();
  }

  setPolygons(layerId: string, polygons: BerriesMapPolygon[]) {
    const layer = this.ensureLayerWithoutEmit(layerId);
    const nextPolygons = polygons
      .map(cleanCoords)
      .filter((polygon) => polygon.visible !== false && polygon.coordinates.length > 2);

    if (samePolygonArray(layer.polygons, nextPolygons)) return this.getRenderPackage();

    this.layers.set(layerId, { ...layer, polygons: nextPolygons, updatedAt: Date.now() });
    return this.markChanged();
  }

  clearLayer(layerId: string) {
    const layer = this.ensureLayerWithoutEmit(layerId);
    if (!layer.markers.length && !layer.polylines.length && !layer.polygons.length) {
      return this.getRenderPackage();
    }

    this.layers.set(layerId, {
      ...layer,
      markers: [],
      polylines: [],
      polygons: [],
      updatedAt: Date.now(),
    });
    return this.markChanged();
  }

  reset() {
    if (this.layers.size === 0) return this.getRenderPackage();
    this.layers.clear();
    return this.markChanged();
  }

  getLayer(id: string) {
    const layer = this.layers.get(id);
    return layer ? { ...layer } : null;
  }

  getLayers() {
    return Array.from(this.layers.values()).map((layer) => ({ ...layer }));
  }

  getRenderPackage(): BerriesMapRenderPackage {
    const visible = Array.from(this.layers.values())
      .filter((layer) => layer.visible)
      .sort((a, b) => a.priority - b.priority || a.createdAt - b.createdAt);

    const exclusive =
      visible
        .filter((layer) => layer.exclusive)
        .sort((a, b) => b.priority - a.priority || b.updatedAt - a.updatedAt)[0] || null;

    const active = exclusive ? [exclusive] : visible;

    return {
      version: this.version,
      visibleLayerIds: active.map((layer) => layer.id),
      exclusiveLayerId: exclusive?.id || null,
      markers: active.flatMap((layer) => layer.markers),
      polylines: active.flatMap((layer) => layer.polylines),
      polygons: active.flatMap((layer) => layer.polygons),
    };
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    const initial = this.getRenderPackage();
    const timer = setTimeout(() => {
      if (this.listeners.has(listener)) listener(initial);
    }, 0);

    return () => {
      clearTimeout(timer);
      this.listeners.delete(listener);
    };
  }

  private ensureLayerWithoutEmit(layerId: string) {
    const existing = this.layers.get(layerId);
    if (existing) return existing;

    const now = Date.now();
    const layer: BerriesMapLayer = {
      id: layerId,
      owner: layerId,
      kind: "custom",
      exclusive: false,
      priority: 0,
      visible: true,
      markers: [],
      polylines: [],
      polygons: [],
      createdAt: now,
      updatedAt: now,
    };

    this.layers.set(layerId, layer);
    return layer;
  }

  private markChanged() {
    this.version += 1;
    const renderPackage = this.getRenderPackage();
    this.scheduleEmit(renderPackage);
    return renderPackage;
  }

  private scheduleEmit(renderPackage: BerriesMapRenderPackage) {
    if (this.emitTimer) clearTimeout(this.emitTimer);
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.listeners.forEach((listener) => listener(renderPackage));
    }, 0);
  }
}

export default BerriesMapLayerManager;
