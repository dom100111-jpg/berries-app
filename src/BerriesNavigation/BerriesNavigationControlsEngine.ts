// src/BerriesNavigation/BerriesNavigationControlsEngine.ts
// BERRIES NAVIGATION CONTROLS ENGINE
// Separates navigation control state from the dashboard UI.
// Controls: follow/free/overview mode, compass bearing mode, recenter visibility, zoom intent.

export type BerriesNavigationCameraMode = "follow" | "free" | "overview";
export type BerriesNavigationBearingMode = "heading" | "north";

export type BerriesNavigationControlState = {
  mode: BerriesNavigationCameraMode;
  bearingMode: BerriesNavigationBearingMode;
  showRecenter: boolean;
  showOverview: boolean;
  isFollowing: boolean;
  userZoom: number | null;
  lastGestureAt: number;
  lastRecenterAt: number;
  lastOverviewAt: number;
  lastCompassToggleAt: number;
};

export type BerriesNavigationControlSnapshot = BerriesNavigationControlState & {
  shouldFollowCamera: boolean;
  shouldUseNorthUp: boolean;
  shouldShowRecenter: boolean;
  shouldShowOverviewButton: boolean;
};

const DEFAULT_STATE: BerriesNavigationControlState = {
  mode: "follow",
  bearingMode: "heading",
  showRecenter: false,
  showOverview: false,
  isFollowing: true,
  userZoom: null,
  lastGestureAt: 0,
  lastRecenterAt: 0,
  lastOverviewAt: 0,
  lastCompassToggleAt: 0,
};

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export class BerriesNavigationControlsEngine {
  private state: BerriesNavigationControlState = { ...DEFAULT_STATE };

  getState(): BerriesNavigationControlSnapshot {
    return {
      ...this.state,
      shouldFollowCamera: this.state.mode === "follow" && this.state.isFollowing,
      shouldUseNorthUp: this.state.bearingMode === "north",
      shouldShowRecenter: this.state.showRecenter || this.state.mode === "free",
      shouldShowOverviewButton: true,
    };
  }

  reset() {
    this.state = { ...DEFAULT_STATE };
    return this.getState();
  }

  onUserGesture() {
    this.state = {
      ...this.state,
      mode: "free",
      showRecenter: true,
      showOverview: false,
      isFollowing: false,
      lastGestureAt: Date.now(),
    };
    return this.getState();
  }

  recenter() {
    this.state = {
      ...this.state,
      mode: "follow",
      showRecenter: false,
      showOverview: false,
      isFollowing: true,
      userZoom: null,
      lastRecenterAt: Date.now(),
    };
    return this.getState();
  }

  setFollow() {
    return this.recenter();
  }

  toggleCompass() {
    this.state = {
      ...this.state,
      bearingMode: this.state.bearingMode === "heading" ? "north" : "heading",
      lastCompassToggleAt: Date.now(),
    };
    return this.getState();
  }

  setBearingMode(mode: BerriesNavigationBearingMode) {
    this.state = {
      ...this.state,
      bearingMode: mode,
      lastCompassToggleAt: Date.now(),
    };
    return this.getState();
  }

  toggleOverview() {
    const nextMode: BerriesNavigationCameraMode =
      this.state.mode === "overview" ? "follow" : "overview";

    this.state = {
      ...this.state,
      mode: nextMode,
      showOverview: nextMode === "overview",
      showRecenter: nextMode !== "follow",
      isFollowing: nextMode === "follow",
      lastOverviewAt: Date.now(),
    };

    return this.getState();
  }

  setOverview() {
    this.state = {
      ...this.state,
      mode: "overview",
      showOverview: true,
      showRecenter: true,
      isFollowing: false,
      lastOverviewAt: Date.now(),
    };
    return this.getState();
  }

  zoomIn(currentZoom: number) {
    this.state = {
      ...this.state,
      userZoom: clamp((Number(currentZoom) || 17) + 0.65, 15.5, 19),
      mode: this.state.mode === "overview" ? "overview" : "follow",
    };
    return this.getState();
  }

  zoomOut(currentZoom: number) {
    this.state = {
      ...this.state,
      userZoom: clamp((Number(currentZoom) || 17) - 0.75, 14.8, 18.3),
      mode: "overview",
      showOverview: true,
      showRecenter: true,
      isFollowing: false,
      lastOverviewAt: Date.now(),
    };
    return this.getState();
  }

  shouldAnimateCamera() {
    return this.state.mode !== "free" && this.state.isFollowing;
  }

  getPreferredZoom(fallbackZoom: number) {
    if (typeof this.state.userZoom === "number") {
      return this.state.userZoom;
    }
    if (this.state.mode === "overview") {
      return clamp(fallbackZoom - 1.1, 14.8, 17.2);
    }
    return clamp(fallbackZoom, 15.8, 18.7);
  }
}

export default BerriesNavigationControlsEngine;
