// src/BerriesMap/BerriesMapCameraSupervisor.ts

import {
  BerriesMapCameraTarget,
  BerriesMapPoint,
  BerriesMapRoutePhase,
  BerriesMapRole,
} from "./BerriesMapTypes";

function distanceMeters(a: BerriesMapPoint, b: BerriesMapPoint) {
  const r = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;

  const v =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);

  return r * 2 * Math.atan2(Math.sqrt(v), Math.sqrt(1 - v));
}

export class BerriesMapCameraSupervisor {
  private fittedSearchOnce = false;
  private following = true;
  private lastMoveAt = 0;
  private lastPhase: BerriesMapRoutePhase | null = null;

  reset() {
    this.fittedSearchOnce = false;
    this.following = true;
    this.lastMoveAt = 0;
    this.lastPhase = null;
  }

  stopFollowingTemporarily() {
    this.following = false;
  }

  startFollowing() {
    this.following = true;
  }

  shouldFitSearchArea() {
    if (this.fittedSearchOnce) return false;
    this.fittedSearchOnce = true;
    return true;
  }

  shouldAnimateLiveCamera(phase: BerriesMapRoutePhase) {
    if (!this.following) return false;

    const now = Date.now();
    const phaseChanged = this.lastPhase !== phase;

    if (phaseChanged) {
      this.lastPhase = phase;
      this.lastMoveAt = now;
      return true;
    }

    if (now - this.lastMoveAt < 5000) return false;

    this.lastMoveAt = now;
    return true;
  }

  getCameraTarget(params: {
    role: BerriesMapRole;
    phase: BerriesMapRoutePhase;
    driverPoint: BerriesMapPoint;
    targetPoint: BerriesMapPoint;
    heading?: number | null;
    distanceToNextTurnMeters?: number | null;
  }): BerriesMapCameraTarget {
    const distance = distanceMeters(params.driverPoint, params.targetPoint);

    if (params.role === "customer") {
      return {
        mode: "passenger_follow",
        center: params.driverPoint,
        heading: 0,
        pitch: 35,
        zoom: distance > 8000 ? 12.8 : distance > 2500 ? 14 : 15.5,
        durationMs: 2200,
      };
    }

    const nearTurn =
      params.distanceToNextTurnMeters !== null &&
      params.distanceToNextTurnMeters !== undefined &&
      params.distanceToNextTurnMeters < 250;

    return {
      mode: nearTurn ? "turn_focus" : "driver_follow",
      center: params.driverPoint,
      heading: params.heading ?? 0,
      pitch: nearTurn ? 67 : 62,
      zoom: nearTurn ? 18.8 : 17.2,
      durationMs: 2400,
    };
  }
}