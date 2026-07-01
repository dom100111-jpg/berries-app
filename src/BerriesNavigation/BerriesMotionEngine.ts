// src/BerriesNavigation/BerriesMotionEngine.ts
// Berries Google-style motion brain.
// It fuses GPS + route geometry + heading + short dead-reckoning so the car marker
// behaves like the driver pin: stable, snapped to the road, rotating with the route,
// and rerouting quickly when the driver misses a turn or passes the destination.

import { BerriesLatLng } from "./NavigationTypes";

export type BerriesMotionGpsInput = BerriesLatLng & {
  heading?: number | null;
  speed?: number | null; // meters / second
  accuracy?: number | null; // meters
  timestamp?: number | null;
};

export type BerriesMotionInput = {
  rawPosition: BerriesMotionGpsInput;
  routeCoords?: BerriesLatLng[] | null;
  target?: BerriesLatLng | null;
  isNavigating?: boolean;
  forceSnap?: boolean;
  rerouteCooldownMs?: number;
};

export type BerriesMotionOutput = {
  rawPosition: BerriesLatLng;
  position: BerriesLatLng;
  snappedPosition: BerriesLatLng;
  heading: number;
  speed: number;
  accuracy: number | null;
  timestamp: number;
  snapped: boolean;
  offRouteMeters: number;
  routeIndex: number;
  routeProgress: number;
  remainingRouteCoords: BerriesLatLng[];
  traveledRouteCoords: BerriesLatLng[];
  shouldReroute: boolean;
  rerouteReason: "off_route" | "missed_turn" | "passed_target" | null;
  signalQuality: "poor" | "fair" | "good";
  kalmanPosition: BerriesLatLng;
  predictedPosition: BerriesLatLng;
};

type Projection = {
  point: BerriesLatLng;
  distanceMeters: number;
  index: number;
  t: number;
  bearing: number;
};

const EARTH_METERS = 6371000;
const MAX_REASONABLE_SPEED_MPS = 45;
const DEFAULT_SNAP_METERS = 140;
const STRICT_SNAP_METERS = 55;
const REROUTE_METERS = 55;
const HARD_REROUTE_METERS = 95;
const PASSED_TARGET_METERS = 45;
const MIN_REROUTE_COOLDOWN_MS = 6000; // Minimum 6 seconds between reroutes


class ScalarKalmanFilter {
  private estimate = 0;
  private error = 1;
  private initialized = false;

  reset() {
    this.estimate = 0;
    this.error = 1;
    this.initialized = false;
  }

  update(measurement: number, measurementNoise: number, processNoise: number) {
    if (!this.initialized) {
      this.estimate = measurement;
      this.error = Math.max(1e-8, measurementNoise);
      this.initialized = true;
      return this.estimate;
    }

    this.error += processNoise;
    const gain = this.error / (this.error + Math.max(1e-8, measurementNoise));
    this.estimate = this.estimate + gain * (measurement - this.estimate);
    this.error = (1 - gain) * this.error;
    return this.estimate;
  }
}

function signalQuality(accuracy: number | null, speedMps: number) {
  if (accuracy === null) return speedMps > 0 ? "fair" : "poor";
  if (accuracy <= 18) return "good";
  if (accuracy <= 55) return "fair";
  return "poor";
}

function validNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeHeading(value?: number | null) {
  if (!validNumber(value)) return 0;
  return ((value % 360) + 360) % 360;
}

function headingDelta(from: number, to: number) {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

function smoothHeading(previous: number, next: number, factor: number) {
  return normalizeHeading(previous + headingDelta(previous, next) * factor);
}

function distanceMeters(a: BerriesLatLng, b: BerriesLatLng) {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_METERS * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function bearing(a: BerriesLatLng, b: BerriesLatLng) {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizeHeading((Math.atan2(y, x) * 180) / Math.PI);
}

function interpolate(a: BerriesLatLng, b: BerriesLatLng, factor: number): BerriesLatLng {
  return {
    latitude: a.latitude + (b.latitude - a.latitude) * factor,
    longitude: a.longitude + (b.longitude - a.longitude) * factor,
  };
}

function movePoint(start: BerriesLatLng, heading: number, meters: number): BerriesLatLng {
  if (!meters) return start;
  const brng = (normalizeHeading(heading) * Math.PI) / 180;
  const lat1 = (start.latitude * Math.PI) / 180;
  const lon1 = (start.longitude * Math.PI) / 180;
  const ang = meters / EARTH_METERS;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(ang) +
      Math.cos(lat1) * Math.sin(ang) * Math.cos(brng),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(ang) * Math.cos(lat1),
      Math.cos(ang) - Math.sin(lat1) * Math.sin(lat2),
    );
  return {
    latitude: (lat2 * 180) / Math.PI,
    longitude: (lon2 * 180) / Math.PI,
  };
}

function projectToSegment(point: BerriesLatLng, start: BerriesLatLng, end: BerriesLatLng, index: number): Projection {
  const latScale = 111320;
  const lngScale = 111320 * Math.cos((point.latitude * Math.PI) / 180);

  const px = point.longitude * lngScale;
  const py = point.latitude * latScale;
  const ax = start.longitude * lngScale;
  const ay = start.latitude * latScale;
  const bx = end.longitude * lngScale;
  const by = end.latitude * latScale;
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;

  if (!lengthSq) {
    return {
      point: start,
      distanceMeters: distanceMeters(point, start),
      index,
      t: 0,
      bearing: bearing(start, end),
    };
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
  const snapped = {
    latitude: (ay + t * dy) / latScale,
    longitude: (ax + t * dx) / lngScale,
  };
  return {
    point: snapped,
    distanceMeters: distanceMeters(point, snapped),
    index,
    t,
    bearing: bearing(start, end),
  };
}

function nearestProjection(routeCoords: BerriesLatLng[], point: BerriesLatLng): Projection | null {
  if (!routeCoords || routeCoords.length < 2) return null;
  let best: Projection | null = null;
  for (let i = 0; i < routeCoords.length - 1; i += 1) {
    const projected = projectToSegment(point, routeCoords[i], routeCoords[i + 1], i);
    if (!best || projected.distanceMeters < best.distanceMeters) best = projected;
  }
  return best;
}

function splitRoute(routeCoords: BerriesLatLng[], projection: Projection | null) {
  if (!routeCoords || routeCoords.length < 2 || !projection) {
    return { traveled: [], remaining: routeCoords || [] };
  }

  const current = projection.point;
  const before = routeCoords.slice(0, projection.index + 1);
  const after = routeCoords.slice(projection.index + 1);

  // Route must start visually under the car, not behind it.
  const remaining = [current, ...after];
  const traveled = [...before, current];

  if (remaining.length < 2) {
    return { traveled: [], remaining: routeCoords };
  }

  return { traveled, remaining };
}

export class BerriesMotionEngine {
  private lastOutput: BerriesMotionOutput | null = null;
  private lastRaw: BerriesMotionGpsInput | null = null;
  private lastRerouteAt = 0;
  private kalmanLat = new ScalarKalmanFilter();
  private kalmanLng = new ScalarKalmanFilter();

  reset() {
    this.lastOutput = null;
    this.lastRaw = null;
    this.lastRerouteAt = 0;
    this.kalmanLat.reset();
    this.kalmanLng.reset();
  }

  update(input: BerriesMotionInput): BerriesMotionOutput {
    const now = input.rawPosition.timestamp || Date.now();
    const routeCoords = (input.routeCoords || []).filter(
      (p) => validNumber(p?.latitude) && validNumber(p?.longitude),
    );
    const isNavigating = input.isNavigating === true;
    const raw: BerriesLatLng = {
      latitude: input.rawPosition.latitude,
      longitude: input.rawPosition.longitude,
    };
    const accuracy = validNumber(input.rawPosition.accuracy)
      ? input.rawPosition.accuracy
      : null;

    let cleanedRaw = raw;
    let derivedSpeed = validNumber(input.rawPosition.speed)
      ? Math.max(0, Math.min(MAX_REASONABLE_SPEED_MPS, input.rawPosition.speed || 0))
      : 0;

    if (this.lastRaw) {
      const dt = Math.max(0.1, (now - (this.lastRaw.timestamp || now)) / 1000);
      const rawMeters = distanceMeters(this.lastRaw, raw);
      const rawSpeed = rawMeters / dt;

      // If GPS jumps wildly while accuracy is poor, move shortly from the last known position.
      if (accuracy !== null && accuracy > 80 && this.lastOutput && rawSpeed > 28) {
        cleanedRaw = movePoint(
          this.lastOutput.position,
          this.lastOutput.heading,
          Math.min(derivedSpeed || this.lastOutput.speed || 4, 14) * dt,
        );
      } else if (!derivedSpeed && rawSpeed > 0 && rawSpeed < MAX_REASONABLE_SPEED_MPS) {
        derivedSpeed = rawSpeed;
      }
    }

    const quality = signalQuality(accuracy, derivedSpeed);
    const measurementNoise = Math.max(1, accuracy ?? 45) / 111320;
    const processNoise = Math.max(0.00000001, (derivedSpeed || 1) * 0.00000008);
    const kalmanPosition: BerriesLatLng = {
      latitude: this.kalmanLat.update(cleanedRaw.latitude, measurementNoise, processNoise),
      longitude: this.kalmanLng.update(cleanedRaw.longitude, measurementNoise, processNoise),
    };

    const predictedPosition = this.lastOutput && now > this.lastOutput.timestamp
      ? movePoint(
          this.lastOutput.position,
          this.lastOutput.heading,
          Math.min(this.lastOutput.speed || derivedSpeed || 0, MAX_REASONABLE_SPEED_MPS) *
            Math.min(2.5, (now - this.lastOutput.timestamp) / 1000),
        )
      : kalmanPosition;

    const matchingPosition = quality === "poor" && this.lastOutput ? predictedPosition : kalmanPosition;
    const projection = nearestProjection(routeCoords, matchingPosition);
    const offRouteMeters = projection?.distanceMeters ?? 999999;
    const snapLimit = input.forceSnap || isNavigating ? DEFAULT_SNAP_METERS : STRICT_SNAP_METERS;
    const snapped = !!projection && offRouteMeters <= snapLimit;
    const snappedPoint = snapped ? projection!.point : matchingPosition;

    const previousPosition = this.lastOutput?.position || null;
    const smoothing = isNavigating ? 0.62 : 0.45;
    const position = previousPosition ? interpolate(previousPosition, snappedPoint, smoothing) : snappedPoint;

    const movementHeading = previousPosition && distanceMeters(previousPosition, position) > 0.6
      ? bearing(previousPosition, position)
      : null;
    const routeHeading = snapped && projection ? projection.bearing : null;
    const gpsHeading = validNumber(input.rawPosition.heading) && (input.rawPosition.heading || 0) >= 0
      ? input.rawPosition.heading || 0
      : null;

    // Route bearing wins during navigation so the car does not slide sideways.
    const preferredHeading =
      (isNavigating ? routeHeading : null) ??
      gpsHeading ??
      movementHeading ??
      this.lastOutput?.heading ??
      0;

    const heading = this.lastOutput
      ? smoothHeading(this.lastOutput.heading, preferredHeading, isNavigating ? 0.42 : 0.28)
      : normalizeHeading(preferredHeading);

    const speed = this.lastOutput
      ? this.lastOutput.speed * 0.6 + derivedSpeed * 0.4
      : derivedSpeed;

    const split = splitRoute(routeCoords, projection);
    const targetDistance = input.target ? distanceMeters(position, input.target) : 999999;

    let rerouteReason: BerriesMotionOutput["rerouteReason"] = null;
    if (isNavigating && routeCoords.length > 1) {
      // Hard off-route: driver is way off (>95m) - always trigger reroute
      if (offRouteMeters > HARD_REROUTE_METERS) {
        rerouteReason = "off_route";
      }
      // Soft off-route: driver missed a turn (55-95m) - be more conservative
      else if (offRouteMeters > REROUTE_METERS && snapped === false) {
        // Only consider this a reroute if they've been off for a while (handled by session layer)
        rerouteReason = "missed_turn";
      }
      // Passed target: near end of route but too far from destination
      else if (projection && projection.index >= routeCoords.length - 3 && targetDistance > PASSED_TARGET_METERS) {
        rerouteReason = "passed_target";
      }
    }

    // Smart cooldown: only enforce if we actually need a reroute
    const cooldown = input.rerouteCooldownMs ?? MIN_REROUTE_COOLDOWN_MS;
    const shouldReroute =
      !!rerouteReason && now - this.lastRerouteAt > cooldown;
    if (shouldReroute) this.lastRerouteAt = now;

    const output: BerriesMotionOutput = {
      rawPosition: cleanedRaw,
      position,
      snappedPosition: snappedPoint,
      heading,
      speed,
      accuracy,
      timestamp: now,
      snapped,
      offRouteMeters,
      routeIndex: projection?.index ?? 0,
      routeProgress: projection ? projection.index + projection.t : 0,
      remainingRouteCoords: split.remaining,
      traveledRouteCoords: split.traveled,
      shouldReroute,
      rerouteReason,
      signalQuality: quality,
      kalmanPosition,
      predictedPosition,
    };

    this.lastRaw = { ...input.rawPosition, ...cleanedRaw, timestamp: now };
    this.lastOutput = output;
    return output;
  }
}
