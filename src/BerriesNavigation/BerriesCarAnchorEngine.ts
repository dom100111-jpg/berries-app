// src/BerriesNavigation/BerriesCarAnchorEngine.ts
// Berries car anchor brain.
// This engine makes the car become the navigation pin:
// GPS -> route snap -> anchored car -> remaining route -> camera.
// It keeps the car visible, prevents sideways sliding, keeps the route starting under
// the car, and trims the route behind the driver.

import { BerriesLatLng, BerriesRoute } from "./NavigationTypes";

export type BerriesCarAnchorGpsInput = BerriesLatLng & {
  heading?: number | null;
  speed?: number | null; // meters per second
  accuracy?: number | null;
  timestamp?: number | null;
};

export type BerriesCarAnchorInput = {
  rawPosition: BerriesCarAnchorGpsInput;
  route?: BerriesRoute | null;
  routeCoords?: BerriesLatLng[] | null;
  target?: BerriesLatLng | null;
  isNavigating?: boolean;
  forceSnap?: boolean;
  previousHeading?: number | null;
  maximumSnapMeters?: number;
};

export type BerriesCarAnchorOutput = {
  rawPosition: BerriesLatLng;
  navigationPosition: BerriesLatLng;
  snappedPosition: BerriesLatLng;
  markerPosition: BerriesLatLng;
  cameraAnchorPosition: BerriesLatLng;
  routeStartPosition: BerriesLatLng;
  heading: number;
  routeBearing: number;
  movementBearing: number | null;
  speedMps: number;
  snapped: boolean;
  offRouteMeters: number;
  routeIndex: number;
  routeProgress: number;
  remainingRouteCoords: BerriesLatLng[];
  traveledRouteCoords: BerriesLatLng[];
  shouldReroute: boolean;
  rerouteReason: "off_route" | "missed_turn" | "passed_target" | null;
};

type Projection = {
  point: BerriesLatLng;
  distanceMeters: number;
  index: number;
  t: number;
  bearing: number;
};

const EARTH_METERS = 6371000;
const DEFAULT_SNAP_METERS = 135;
const STRICT_IDLE_SNAP_METERS = 65;
const SOFT_REROUTE_METERS = 55;
const HARD_REROUTE_METERS = 95;
const PASSED_TARGET_METERS = 45;
const MAX_REASONABLE_SPEED_MPS = 45;
const MIN_REROUTE_COOLDOWN_MS = 6000; // Consistent with motion engine

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeHeading(value?: number | null) {
  if (!isNumber(value)) return 0;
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
  if (!a || !b) return 0;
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

function cleanCoords(coords?: BerriesLatLng[] | null) {
  return (coords || []).filter(
    (p) => isNumber(p?.latitude) && isNumber(p?.longitude),
  );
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
    return { traveledRouteCoords: [], remainingRouteCoords: routeCoords || [] };
  }

  const current = projection.point;
  const before = routeCoords.slice(0, projection.index + 1);
  const after = routeCoords.slice(projection.index + 1);

  // The remaining route starts exactly under the car marker.
  const remainingRouteCoords = [current, ...after];
  const traveledRouteCoords = [...before, current];

  if (remainingRouteCoords.length < 2) {
    return { traveledRouteCoords: [], remainingRouteCoords: [current] };
  }

  return { traveledRouteCoords, remainingRouteCoords };
}

function routeBearingFromProjection(routeCoords: BerriesLatLng[], projection: Projection | null, fallback: number) {
  if (!projection || routeCoords.length < 2) return normalizeHeading(fallback);
  const currentIndex = Math.max(0, Math.min(routeCoords.length - 2, projection.index));
  const start = projection.point;
  const next = routeCoords[Math.min(routeCoords.length - 1, currentIndex + 1)];
  const next2 = routeCoords[Math.min(routeCoords.length - 1, currentIndex + 2)];

  if (distanceMeters(start, next) > 2) return bearing(start, next);
  if (next2 && distanceMeters(next, next2) > 2) return bearing(next, next2);
  return normalizeHeading(projection.bearing || fallback);
}

export class BerriesCarAnchorEngine {
  private lastOutput: BerriesCarAnchorOutput | null = null;
  private lastRaw: BerriesCarAnchorGpsInput | null = null;
  private lastRerouteAt = 0;

  reset() {
    this.lastOutput = null;
    this.lastRaw = null;
    this.lastRerouteAt = 0;
  }

  getNavigationPosition() {
    return this.lastOutput?.navigationPosition || null;
  }

  getVehicleBearing() {
    return this.lastOutput?.heading ?? 0;
  }

  getAnchorPoint() {
    return this.lastOutput?.markerPosition || null;
  }

  snapCarToRoute(position: BerriesLatLng, routeCoords?: BerriesLatLng[] | null, maximumSnapMeters = DEFAULT_SNAP_METERS) {
    const coords = cleanCoords(routeCoords);
    const projection = nearestProjection(coords, position);
    if (!projection || projection.distanceMeters > maximumSnapMeters) {
      return {
        snapped: false,
        point: position,
        projection,
        offRouteMeters: projection?.distanceMeters ?? 999999,
      };
    }
    return {
      snapped: true,
      point: projection.point,
      projection,
      offRouteMeters: projection.distanceMeters,
    };
  }

  getRemainingRoute(routeCoords: BerriesLatLng[], position: BerriesLatLng) {
    const projection = nearestProjection(cleanCoords(routeCoords), position);
    return splitRoute(cleanCoords(routeCoords), projection).remainingRouteCoords;
  }

  getTraveledRoute(routeCoords: BerriesLatLng[], position: BerriesLatLng) {
    const projection = nearestProjection(cleanCoords(routeCoords), position);
    return splitRoute(cleanCoords(routeCoords), projection).traveledRouteCoords;
  }

  update(input: BerriesCarAnchorInput): BerriesCarAnchorOutput {
    const now = input.rawPosition.timestamp || Date.now();
    const routeCoords = cleanCoords(input.routeCoords || input.route?.remainingCoords || input.route?.coords || []);
    const isNavigating = input.isNavigating === true;
    const rawPosition: BerriesLatLng = {
      latitude: input.rawPosition.latitude,
      longitude: input.rawPosition.longitude,
    };

    let speedMps = isNumber(input.rawPosition.speed)
      ? Math.max(0, Math.min(MAX_REASONABLE_SPEED_MPS, input.rawPosition.speed || 0))
      : 0;

    if (this.lastRaw) {
      const dt = Math.max(0.1, (now - (this.lastRaw.timestamp || now)) / 1000);
      const rawDistance = distanceMeters(this.lastRaw, rawPosition);
      const rawSpeed = rawDistance / dt;
      if (!speedMps && rawSpeed > 0 && rawSpeed < MAX_REASONABLE_SPEED_MPS) {
        speedMps = rawSpeed;
      }
    }

    const snapLimit = input.maximumSnapMeters ?? (isNavigating || input.forceSnap ? DEFAULT_SNAP_METERS : STRICT_IDLE_SNAP_METERS);
    const snap = this.snapCarToRoute(rawPosition, routeCoords, snapLimit);
    const projection = snap.projection;
    const snappedPosition = snap.point;

    // Navigation position is the pin. During navigation it should be snapped strongly;
    // while idle it can gently stay closer to raw GPS unless near the route.
    const previous = this.lastOutput?.navigationPosition || null;
    const positionFactor = isNavigating ? 0.82 : 0.55;
    const navigationPosition = previous ? interpolate(previous, snappedPosition, positionFactor) : snappedPosition;

    const movementBearing =
      previous && distanceMeters(previous, navigationPosition) > 0.6
        ? bearing(previous, navigationPosition)
        : null;

    const routeBearing = routeBearingFromProjection(
      routeCoords,
      projection,
      input.previousHeading ?? this.lastOutput?.heading ?? input.rawPosition.heading ?? 0,
    );

    const gpsHeading = isNumber(input.rawPosition.heading) && (input.rawPosition.heading || 0) >= 0
      ? normalizeHeading(input.rawPosition.heading || 0)
      : null;

    // During active navigation, route bearing wins. This stops sideways car sliding.
    const preferredHeading =
      (isNavigating && snap.snapped ? routeBearing : null) ??
      gpsHeading ??
      movementBearing ??
      input.previousHeading ??
      this.lastOutput?.heading ??
      0;

    const heading = this.lastOutput
      ? smoothHeading(this.lastOutput.heading, preferredHeading, isNavigating ? 0.55 : 0.32)
      : normalizeHeading(preferredHeading);

    const split = splitRoute(routeCoords, projection);
    const targetDistance = input.target ? distanceMeters(navigationPosition, input.target) : 999999;

    let rerouteReason: BerriesCarAnchorOutput["rerouteReason"] = null;
    if (isNavigating && routeCoords.length > 1) {
      // Hard off-route: driver is way off (>95m) - always trigger reroute
      if (snap.offRouteMeters > HARD_REROUTE_METERS) {
        rerouteReason = "off_route";
      }
      // Soft off-route: driver missed a turn (55-95m) - be more conservative
      else if (snap.offRouteMeters > SOFT_REROUTE_METERS && snap.snapped === false) {
        rerouteReason = "missed_turn";
      }
      // Passed target: near end of route but too far from destination
      else if (projection && projection.index >= routeCoords.length - 3 && targetDistance > PASSED_TARGET_METERS) {
        rerouteReason = "passed_target";
      }
    }

    // Smart cooldown: increased from 3500 to match motion engine (6000ms)
    const shouldReroute = !!rerouteReason && now - this.lastRerouteAt > MIN_REROUTE_COOLDOWN_MS;
    if (shouldReroute) this.lastRerouteAt = now;

    const output: BerriesCarAnchorOutput = {
      rawPosition,
      navigationPosition,
      snappedPosition,
      markerPosition: navigationPosition,
      cameraAnchorPosition: navigationPosition,
      routeStartPosition: navigationPosition,
      heading,
      routeBearing,
      movementBearing,
      speedMps,
      snapped: snap.snapped,
      offRouteMeters: snap.offRouteMeters,
      routeIndex: projection?.index ?? 0,
      routeProgress: projection ? projection.index + projection.t : 0,
      remainingRouteCoords: split.remainingRouteCoords.length ? split.remainingRouteCoords : [navigationPosition],
      traveledRouteCoords: split.traveledRouteCoords,
      shouldReroute,
      rerouteReason,
    };

    this.lastRaw = { ...input.rawPosition, ...rawPosition, timestamp: now };
    this.lastOutput = output;
    return output;
  }
}
