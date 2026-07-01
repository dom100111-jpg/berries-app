// src/BerriesNavigation/BerrieSmoothCameraController.ts
// Smooth camera transitions without abrupt zoom changes (Google Maps style)

import { BerriesLatLng, BerriesCameraSuggestion } from "./NavigationTypes";

export type SmoothCameraConfig = {
  animationDurationMs?: number; // Default 850ms
  minZoom?: number; // Default 14.5
  maxZoom?: number; // Default 18.5
  defaultZoom?: number; // Default 16.55
  defaultPitch?: number; // Default 58
  enableSmoothing?: boolean; // Default true
};

type CameraKeyframe = {
  center: BerriesLatLng;
  zoom: number;
  pitch: number;
  heading: number;
  timestamp: number;
};

const DEFAULT_CONFIG: Required<SmoothCameraConfig> = {
  animationDurationMs: 850,
  minZoom: 14.5,
  maxZoom: 18.5,
  defaultZoom: 16.55,
  defaultPitch: 58,
  enableSmoothing: true,
};

export class BerrieSmoothCameraController {
  private config: Required<SmoothCameraConfig>;
  private lastKeyframe: CameraKeyframe | null = null;
  private targetKeyframe: CameraKeyframe | null = null;
  private transitionStartTime: number = 0;
  private updateCallback: ((frame: CameraKeyframe) => void) | null = null;
  private animationFrameId: number | null = null;

  constructor(config?: SmoothCameraConfig) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Set callback for camera updates
   */
  onUpdate(callback: (frame: CameraKeyframe) => void) {
    this.updateCallback = callback;
  }

  /**
   * Get current camera state
   */
  getCurrentFrame(): CameraKeyframe | null {
    return this.lastKeyframe;
  }

  /**
   * Smooth transition to new camera position
   * Like Google Maps: animates zoom smoothly, not abruptly
   */
  smoothTransitionTo(
    suggestion: BerriesCameraSuggestion,
    options?: { durationMs?: number; immediate?: boolean }
  ) {
    const now = Date.now();
    const durationMs = options?.durationMs ?? suggestion.durationMs ?? this.config.animationDurationMs;

    if (!this.lastKeyframe) {
      // Initialize first keyframe
      this.lastKeyframe = {
        center: suggestion.center,
        zoom: suggestion.zoom ?? this.config.defaultZoom,
        pitch: suggestion.pitch ?? this.config.defaultPitch,
        heading: suggestion.heading ?? 0,
        timestamp: now,
      };
    }

    // Set target keyframe
    this.targetKeyframe = {
      center: suggestion.center,
      zoom: Math.max(this.config.minZoom, Math.min(this.config.maxZoom, suggestion.zoom ?? this.config.defaultZoom)),
      pitch: Math.max(0, Math.min(90, suggestion.pitch ?? this.config.defaultPitch)),
      heading: suggestion.heading ?? 0,
      timestamp: now + durationMs,
    };

    this.transitionStartTime = now;

    if (options?.immediate) {
      // Jump to target immediately
      this.lastKeyframe = { ...this.targetKeyframe };
      this.updateCallback?.(this.lastKeyframe);
    } else {
      // Start smooth animation
      this.animate();
    }
  }

  /**
   * Snap immediately to a position (no animation)
   */
  snapTo(center: BerriesLatLng, zoom?: number, pitch?: number, heading?: number) {
    const frame: CameraKeyframe = {
      center,
      zoom: Math.max(this.config.minZoom, Math.min(this.config.maxZoom, zoom ?? this.config.defaultZoom)),
      pitch: Math.max(0, Math.min(90, pitch ?? this.config.defaultPitch)),
      heading: heading ?? 0,
      timestamp: Date.now(),
    };

    this.lastKeyframe = frame;
    this.targetKeyframe = null;
    this.updateCallback?.(frame);
  }

  /**
   * Animate frame-by-frame smoothly
   */
  private animate() {
    if (!this.targetKeyframe || !this.lastKeyframe) return;

    if (this.animationFrameId !== null) cancelAnimationFrame(this.animationFrameId);

    const step = () => {
      const now = Date.now();
      const elapsed = now - this.transitionStartTime;
      const duration = this.targetKeyframe!.timestamp - this.transitionStartTime;
      const progress = Math.min(1, elapsed / duration);

      if (!this.lastKeyframe || !this.targetKeyframe) return;

      // Use easing function for smooth motion (ease-out-cubic)
      const eased = 1 - Math.pow(1 - progress, 3);

      // Interpolate camera parameters
      const currentFrame: CameraKeyframe = {
        center: this.interpolateLatLng(
          this.lastKeyframe.center,
          this.targetKeyframe.center,
          eased
        ),
        zoom: this.interpolateNumber(
          this.lastKeyframe.zoom,
          this.targetKeyframe.zoom,
          eased
        ),
        pitch: this.interpolateNumber(
          this.lastKeyframe.pitch,
          this.targetKeyframe.pitch,
          eased
        ),
        heading: this.interpolateHeading(
          this.lastKeyframe.heading,
          this.targetKeyframe.heading,
          eased
        ),
        timestamp: now,
      };

      this.updateCallback?.(currentFrame);

      if (progress < 1) {
        this.animationFrameId = requestAnimationFrame(step);
      } else {
        // Animation complete
        this.lastKeyframe = this.targetKeyframe;
        this.targetKeyframe = null;
        this.animationFrameId = null;
      }
    };

    this.animationFrameId = requestAnimationFrame(step);
  }

  /**
   * Interpolate between two lat/lng points
   */
  private interpolateLatLng(
    from: BerriesLatLng,
    to: BerriesLatLng,
    factor: number
  ): BerriesLatLng {
    return {
      latitude: from.latitude + (to.latitude - from.latitude) * factor,
      longitude: from.longitude + (to.longitude - from.longitude) * factor,
    };
  }

  /**
   * Interpolate between two numeric values
   */
  private interpolateNumber(from: number, to: number, factor: number): number {
    return from + (to - from) * factor;
  }

  /**
   * Interpolate heading with shortest path
   */
  private interpolateHeading(from: number, to: number, factor: number): number {
    let delta = ((to - from + 540) % 360) - 180;
    return ((from + delta * factor + 360) % 360);
  }

  /**
   * Stop any active animation
   */
  stop() {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    this.targetKeyframe = null;
  }

  /**
   * Configure camera behavior
   */
  configure(config: SmoothCameraConfig) {
    this.config = { ...this.config, ...config };
  }
}

export default BerrieSmoothCameraController;
