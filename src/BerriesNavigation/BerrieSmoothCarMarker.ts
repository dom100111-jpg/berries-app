// src/BerriesNavigation/BerrieSmoothCarMarker.ts
// Smooth car marker rotation and movement (Google Maps style)

import { BerriesLatLng } from "./NavigationTypes";

export type CarMarkerState = {
  position: BerriesLatLng;
  heading: number; // 0-360 degrees
  speed: number; // meters per second
  isNavigating: boolean;
  markerImage: "navigation" | "idle" | "parked";
};

export type CarMarkerConfig = {
  rotationSmoothingFactor?: number; // 0-1, default 0.4
  positionSmoothingFactor?: number; // 0-1, default 0.6
  minRotationDelta?: number; // degrees, default 2
  useDeadReckoning?: boolean; // default true
};

const DEFAULT_CONFIG: Required<CarMarkerConfig> = {
  rotationSmoothingFactor: 0.4,
  positionSmoothingFactor: 0.6,
  minRotationDelta: 2,
  useDeadReckoning: true,
};

export class BerrieSmoothCarMarker {
  private config: Required<CarMarkerConfig>;
  private lastState: CarMarkerState | null = null;
  private currentRotation: number = 0;
  private updateCallback: ((state: CarMarkerState) => void) | null = null;
  private lastUpdateTime: number = 0;

  constructor(config?: CarMarkerConfig) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Set callback for marker updates
   */
  onUpdate(callback: (state: CarMarkerState) => void) {
    this.updateCallback = callback;
  }

  /**
   * Update car marker with smooth transitions
   */
  updateMarker(newState: CarMarkerState) {
    const now = Date.now();
    const dt = this.lastUpdateTime > 0 ? (now - this.lastUpdateTime) / 1000 : 0.05;
    this.lastUpdateTime = now;

    if (!this.lastState) {
      // First update
      this.lastState = { ...newState };
      this.currentRotation = newState.heading;
      this.updateCallback?.(newState);
      return;
    }

    // Smooth position transition
    const position = this.smoothPosition(
      this.lastState.position,
      newState.position,
      newState.speed,
      dt
    );

    // Smooth heading/rotation transition
    const heading = this.smoothHeading(this.currentRotation, newState.heading);
    this.currentRotation = heading;

    const smoothedState: CarMarkerState = {
      position,
      heading,
      speed: this.smoothSpeed(this.lastState.speed, newState.speed),
      isNavigating: newState.isNavigating,
      markerImage: this.selectMarkerImage(newState.isNavigating, newState.speed),
    };

    this.lastState = smoothedState;
    this.updateCallback?.(smoothedState);
  }

  /**
   * Smooth position using low-pass filter
   */
  private smoothPosition(
    lastPos: BerriesLatLng,
    newPos: BerriesLatLng,
    speed: number,
    dt: number
  ): BerriesLatLng {
    const factor = this.config.positionSmoothingFactor;

    // If using dead reckoning, predict position based on heading and speed
    if (this.config.useDeadReckoning && dt > 0 && speed > 0.5) {
      const predicted = this.predictPosition(lastPos, this.currentRotation, speed, dt);
      return {
        latitude: lastPos.latitude + (predicted.latitude - lastPos.latitude) * factor,
        longitude: lastPos.longitude + (predicted.longitude - lastPos.longitude) * factor,
      };
    }

    // Otherwise, simple linear interpolation
    return {
      latitude: lastPos.latitude + (newPos.latitude - lastPos.latitude) * factor,
      longitude: lastPos.longitude + (newPos.longitude - lastPos.longitude) * factor,
    };
  }

  /**
   * Predict position based on heading and speed
   */
  private predictPosition(
    pos: BerriesLatLng,
    heading: number,
    speedMps: number,
    dt: number
  ): BerriesLatLng {
    const EARTH_METERS = 6371000;
    const distanceMeters = speedMps * dt;

    const brng = (heading * Math.PI) / 180;
    const lat1 = (pos.latitude * Math.PI) / 180;
    const lon1 = (pos.longitude * Math.PI) / 180;
    const ang = distanceMeters / EARTH_METERS;

    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(ang) +
        Math.cos(lat1) * Math.sin(ang) * Math.cos(brng)
    );
    const lon2 =
      lon1 +
      Math.atan2(
        Math.sin(brng) * Math.sin(ang) * Math.cos(lat1),
        Math.cos(ang) - Math.sin(lat1) * Math.sin(lat2)
      );

    return {
      latitude: (lat2 * 180) / Math.PI,
      longitude: (lon2 * 180) / Math.PI,
    };
  }

  /**
   * Smooth heading rotation with shortest path
   * Always rotates in the smoothest direction
   */
  private smoothHeading(current: number, target: number): number {
    // Normalize angles
    const curr = ((current % 360) + 360) % 360;
    const targ = ((target % 360) + 360) % 360;

    // Calculate shortest rotation direction
    let delta = targ - curr;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;

    // Only rotate if delta is significant enough
    if (Math.abs(delta) < this.config.minRotationDelta) {
      return curr;
    }

    // Smooth transition
    const smoothed = curr + delta * this.config.rotationSmoothingFactor;
    return ((smoothed % 360) + 360) % 360;
  }

  /**
   * Smooth speed with low-pass filter to avoid jitter
   */
  private smoothSpeed(lastSpeed: number, newSpeed: number): number {
    const factor = 0.5; // 50% weight to new speed
    return lastSpeed * (1 - factor) + newSpeed * factor;
  }

  /**
   * Select appropriate marker image based on state
   */
  private selectMarkerImage(
    isNavigating: boolean,
    speed: number
  ): "navigation" | "idle" | "parked" {
    if (!isNavigating) return "parked";
    if (speed > 0.5) return "navigation";
    return "idle";
  }

  /**
   * Get current marker state
   */
  getCurrentState(): CarMarkerState | null {
    return this.lastState;
  }

  /**
   * Reset marker state
   */
  reset() {
    this.lastState = null;
    this.currentRotation = 0;
    this.lastUpdateTime = 0;
  }

  /**
   * Configure smoothing behavior
   */
  configure(config: CarMarkerConfig) {
    this.config = { ...this.config, ...config };
  }
}

export default BerrieSmoothCarMarker;
