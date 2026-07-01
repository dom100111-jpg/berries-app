// src/BerriesNavigation/BerriesRouteRenderer.ts
// Berries route rendering brain.
// The screen should not calculate route width, traveled route, or remaining route.
// This engine prepares a stable render package for React Native Maps polylines.

import { BerriesLatLng, BerriesRoute, BerriesTrafficLevel } from "./NavigationTypes";

export type BerriesRouteRendererInput = {
  route?: BerriesRoute | null;
  routeCoords?: BerriesLatLng[] | null;
  anchorPosition?: BerriesLatLng | null;
  zoom?: number | null;
  trafficLevel?: BerriesTrafficLevel | null;
  showTraveledRoute?: boolean;
};

export type BerriesRouteStrokeWidths = {
  glow: number;
  lane: number;
  center: number;
  traveled: number;
};

export type BerriesRenderedRoute = {
  remaining: BerriesLatLng[];
  traveled: BerriesLatLng[];
  laneHighlight: BerriesLatLng[];
  guidanceLine: BerriesLatLng[];
  strokes: BerriesRouteStrokeWidths;
  colors: {
    glow: string;
    lane: string;
    center: string;
    traveled: string;
  };
};

const EARTH_METERS = 6371000;

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function cleanCoords(coords?: BerriesLatLng[] | null): BerriesLatLng[] {
  return (coords || []).filter((p) => isNumber(p?.latitude) && isNumber(p?.longitude));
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

type Projection = {
  point: BerriesLatLng;
  index: number;
  distanceMeters: number;
};

function projectToSegment(
  point: BerriesLatLng,
  start: BerriesLatLng,
  end: BerriesLatLng,
  index: number,
): Projection {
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
    return { point: start, index, distanceMeters: distanceMeters(point, start) };
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
  const projected = {
    latitude: (ay + t * dy) / latScale,
    longitude: (ax + t * dx) / lngScale,
  };
  return { point: projected, index, distanceMeters: distanceMeters(point, projected) };
}

function nearestProjection(routeCoords: BerriesLatLng[], point?: BerriesLatLng | null): Projection | null {
  if (!point || routeCoords.length < 2) return null;
  let best: Projection | null = null;
  for (let i = 0; i < routeCoords.length - 1; i += 1) {
    const projected = projectToSegment(point, routeCoords[i], routeCoords[i + 1], i);
    if (!best || projected.distanceMeters < best.distanceMeters) best = projected;
  }
  return best;
}

function splitAtAnchor(routeCoords: BerriesLatLng[], anchor?: BerriesLatLng | null) {
  const coords = cleanCoords(routeCoords);
  if (coords.length < 2) return { traveled: [], remaining: coords };

  const projection = nearestProjection(coords, anchor);
  
  // --- FIXED: Increased from 180 to 500 meters to prevent car from disappearing ---
  const OFF_ROUTE_THRESHOLD_METERS = 500; 
  
  if (!projection || projection.distanceMeters > OFF_ROUTE_THRESHOLD_METERS) { 
    return { traveled: [], remaining: coords };
  }

  const carPoint = projection.point;
  const traveled = [...coords.slice(0, projection.index + 1), carPoint];
  const remaining = [carPoint, ...coords.slice(projection.index + 1)];

  return {
    traveled,
    remaining: remaining.length > 1 ? remaining : [carPoint],
  };
}

export class BerriesRouteRenderer {
  getRouteStrokeWidths(zoom?: number | null): BerriesRouteStrokeWidths {
    const z = isNumber(zoom) ? zoom : 16.8;
    if (z >= 18.7) return { glow: 30, lane: 24, center: 6, traveled: 6 };
    if (z >= 18.1) return { glow: 28, lane: 22, center: 6, traveled: 6 };
    if (z >= 17.5) return { glow: 24, lane: 18, center: 5, traveled: 5 };
    if (z >= 16.8) return { glow: 22, lane: 16, center: 5, traveled: 5 };
    if (z >= 16.0) return { glow: 18, lane: 14, center: 4, traveled: 4 };
    if (z >= 15.0) return { glow: 14, lane: 10, center: 3, traveled: 3 };
    return { glow: 12, lane: 8, center: 3, traveled: 3 };
  }

  getTrafficColor(level?: BerriesTrafficLevel | null) {
    switch (level) {
      case "moderate":
        return "rgba(249,115,22,0.96)";
      case "heavy":
      case "severe":
        return "rgba(239,68,68,0.96)";
      case "light":
      case "free_flow":
      case "unknown":
      default:
        return "rgba(15,82,255,0.96)";
    }
  }

  renderRoute(input: BerriesRouteRendererInput): BerriesRenderedRoute {
    const sourceCoords = cleanCoords(
      input.routeCoords || input.route?.remainingCoords || input.route?.coords || [],
    );

    const split = splitAtAnchor(sourceCoords, input.anchorPosition);
    const remaining = split.remaining.length ? split.remaining : sourceCoords;
    const traveled = input.showTraveledRoute === true ? split.traveled : [];
    const strokes = this.getRouteStrokeWidths(input.zoom);
    const lane = this.getTrafficColor(input.trafficLevel || input.route?.trafficLevel || null);

    return {
      remaining,
      traveled,
      laneHighlight: remaining,
      guidanceLine: remaining,
      strokes,
      colors: {
        glow: "rgba(37,99,235,0.22)",
        lane,
        center: "rgba(224,242,254,0.92)",
        traveled: "rgba(148,163,184,0.45)",
      },
    };
  }
}