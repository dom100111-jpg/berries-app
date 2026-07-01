// src/BerriesNavigation/BerriesCameraDirector.ts
// BERRIES CAMERA DIRECTOR
// This is the only engine layer that should call MapView camera methods.
// Screens should call director.recenter(), director.onUserGesture(),
// director.applyNavigationCamera(), or request an exclusive camera handle.

import {
  BerriesCameraControlEngine,
  BerriesCameraControlInput,
  BerriesCameraControlOutput,
} from "./BerriesCameraControlEngine";
import { BerriesMapPaddingProvider, BerriesEdgeInsets } from "./BerriesMapPaddingProvider";
import { BerriesLatLng } from "./NavigationTypes";

export type BerriesMapCamera = {
  center: BerriesLatLng;
  heading: number;
  pitch: number;
  zoom: number;
};

export type BerriesMapRefLike = {
  animateCamera?: (camera: BerriesMapCamera, options?: { duration?: number }) => void;
  fitToCoordinates?: (
    coordinates: BerriesLatLng[],
    options?: { edgePadding?: BerriesEdgeInsets; animated?: boolean },
  ) => void;
  animateToRegion?: (region: any, duration?: number) => void;
};

export type BerriesCameraRule = {
  id: string;
  owner: string;
  boundingLocations: BerriesLatLng[];
  priority?: number;
  active?: boolean;
};

export type BerriesExclusiveCameraHandle = {
  id: string;
  owner: string;
  isActive: () => boolean;
  setCamera: (camera: BerriesMapCamera, durationMs?: number) => boolean;
  fitToCoordinates: (coordinates: BerriesLatLng[], animated?: boolean) => boolean;
  relinquish: () => void;
};

export type BerriesCameraDirectorState = {
  mode: BerriesCameraControlOutput["mode"] | "exclusive" | "rules";
  hasMap: boolean;
  exclusiveOwner: string | null;
  lastCamera: BerriesMapCamera | null;
  padding: BerriesEdgeInsets;
  showRecenter: boolean;
  isFollowing: boolean;
};

type Listener = (state: BerriesCameraDirectorState) => void;

function validCoord(point?: BerriesLatLng | null): point is BerriesLatLng {
  return Number.isFinite(point?.latitude) && Number.isFinite(point?.longitude);
}

function cleanCoords(coords?: BerriesLatLng[] | null) {
  return (coords || []).filter(validCoord);
}

function cameraFromOutput(output: BerriesCameraControlOutput): BerriesMapCamera {
  return {
    center: output.center,
    heading: output.heading,
    pitch: output.pitch,
    zoom: output.zoom,
  };
}

export class BerriesCameraDirector {
  private mapRef: BerriesMapRefLike | null = null;
  private cameraControl = new BerriesCameraControlEngine();
  private paddingProvider: BerriesMapPaddingProvider;
  private rules = new Map<string, BerriesCameraRule>();
  private exclusiveHandleId: string | null = null;
  private exclusiveOwner: string | null = null;
  private listeners = new Set<Listener>();
  private lastCamera: BerriesMapCamera | null = null;
  private lastOutput: BerriesCameraControlOutput | null = null;

  constructor(paddingProvider = new BerriesMapPaddingProvider()) {
    this.paddingProvider = paddingProvider;
  }

  attachMap(mapRef: BerriesMapRefLike | null) {
    this.mapRef = mapRef;
    this.emit();
  }

  detachMap() {
    this.mapRef = null;
    this.emit();
  }

  getPaddingProvider() {
    return this.paddingProvider;
  }

  getCameraControl() {
    return this.cameraControl;
  }

  reset() {
    this.cameraControl.reset();
    this.rules.clear();
    this.exclusiveHandleId = null;
    this.exclusiveOwner = null;
    this.lastCamera = null;
    this.lastOutput = null;
    this.emit();
  }

  onUserGesture() {
    if (this.exclusiveHandleId) return this.getState();
    this.cameraControl.onUserGesture();
    this.emit();
    return this.getState();
  }

  recenter(input?: BerriesCameraControlInput) {
    if (this.exclusiveHandleId) return false;
    this.cameraControl.recenter();
    if (input) return this.applyNavigationCamera(input, true);
    this.emit();
    return true;
  }

  toggleCompass(input?: BerriesCameraControlInput) {
    if (this.exclusiveHandleId) return false;
    this.cameraControl.toggleCompass();
    if (input) return this.applyNavigationCamera(input, true);
    this.emit();
    return true;
  }

  setOverview(input: BerriesCameraControlInput) {
    if (this.exclusiveHandleId) return false;
    this.cameraControl.setOverviewMode();
    return this.applyNavigationCamera(input, true);
  }

  setFreeMode() {
    if (this.exclusiveHandleId) return false;
    this.cameraControl.setFreeMode();
    this.emit();
    return true;
  }

  applyNavigationCamera(input: BerriesCameraControlInput, force = false) {
    if (this.exclusiveHandleId) return false;
    const output = this.cameraControl.getCamera(input);
    this.lastOutput = output;

    if (output.mode === "free" && !force) {
      this.emit();
      return false;
    }

    if (!force && !this.cameraControl.shouldAnimateCamera(650)) {
      this.emit();
      return false;
    }

    return this.animateCamera(cameraFromOutput(output), output.durationMs, output);
  }

  addRule(rule: BerriesCameraRule) {
    if (!rule.id) throw new Error("BerriesCameraDirector.addRule requires rule.id");
    this.rules.set(rule.id, { ...rule, active: rule.active !== false });
    this.emit();
  }

  removeRule(id: string) {
    this.rules.delete(id);
    this.emit();
  }

  removeRulesByOwner(owner: string) {
    Array.from(this.rules.values()).forEach((rule) => {
      if (rule.owner === owner) this.rules.delete(rule.id);
    });
    this.emit();
  }

  fitActiveRules(animated = true) {
    if (this.exclusiveHandleId) return false;
    const coords = cleanCoords(
      Array.from(this.rules.values())
        .filter((rule) => rule.active !== false)
        .sort((a, b) => (a.priority || 0) - (b.priority || 0))
        .flatMap((rule) => rule.boundingLocations),
    );
    if (!coords.length) return false;
    return this.fitToCoordinates(coords, animated);
  }

  requestCameraControl(owner: string): BerriesExclusiveCameraHandle {
    const id = `${owner}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    this.exclusiveHandleId = id;
    this.exclusiveOwner = owner;
    this.emit();

    return {
      id,
      owner,
      isActive: () => this.exclusiveHandleId === id,
      setCamera: (camera, durationMs = 650) => {
        if (this.exclusiveHandleId !== id) return false;
        return this.animateCamera(camera, durationMs);
      },
      fitToCoordinates: (coordinates, animated = true) => {
        if (this.exclusiveHandleId !== id) return false;
        return this.fitToCoordinates(coordinates, animated);
      },
      relinquish: () => {
        if (this.exclusiveHandleId === id) {
          this.exclusiveHandleId = null;
          this.exclusiveOwner = null;
          this.emit();
        }
      },
    };
  }

  relinquishCameraControl(handleId?: string) {
    if (!handleId || this.exclusiveHandleId === handleId) {
      this.exclusiveHandleId = null;
      this.exclusiveOwner = null;
      this.emit();
      return true;
    }
    return false;
  }

  animateCamera(camera: BerriesMapCamera, durationMs = 650, output?: BerriesCameraControlOutput) {
    if (!this.mapRef?.animateCamera || !validCoord(camera.center)) return false;
    const cleaned: BerriesMapCamera = {
      center: camera.center,
      heading: Number.isFinite(camera.heading) ? camera.heading : 0,
      pitch: Number.isFinite(camera.pitch) ? camera.pitch : 0,
      zoom: Number.isFinite(camera.zoom) ? camera.zoom : 16.5,
    };
    this.mapRef.animateCamera(cleaned, { duration: Math.max(0, Math.round(durationMs)) });
    this.lastCamera = cleaned;
    if (output) this.lastOutput = output;
    this.emit();
    return true;
  }

  fitToCoordinates(coordinates: BerriesLatLng[], animated = true) {
    const coords = cleanCoords(coordinates);
    if (!this.mapRef?.fitToCoordinates || coords.length < 1) return false;
    this.mapRef.fitToCoordinates(coords, {
      animated,
      edgePadding: this.paddingProvider.getInsets(),
    });
    this.emit("rules");
    return true;
  }

  getState(modeOverride?: BerriesCameraDirectorState["mode"]): BerriesCameraDirectorState {
    return {
      mode: modeOverride || (this.exclusiveHandleId ? "exclusive" : this.lastOutput?.mode || this.cameraControl.getMode()),
      hasMap: !!this.mapRef,
      exclusiveOwner: this.exclusiveOwner,
      lastCamera: this.lastCamera,
      padding: this.paddingProvider.getInsets(),
      showRecenter: this.lastOutput?.showRecenter || this.cameraControl.getMode() === "free",
      isFollowing: this.lastOutput?.isFollowing ?? this.cameraControl.getMode() === "follow",
    };
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);

    const timer = setTimeout(() => {
      if (this.listeners.has(listener)) {
        listener(this.getState());
      }
    }, 0);

    return () => {
      clearTimeout(timer);
      this.listeners.delete(listener);
    };
  }

  private emit(modeOverride?: BerriesCameraDirectorState["mode"]) {
    const state = this.getState(modeOverride);
    setTimeout(() => {
      this.listeners.forEach((listener) => listener(state));
    }, 0);
  }
}

export default BerriesCameraDirector;
