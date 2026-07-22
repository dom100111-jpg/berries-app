import {
  getBerriesSignKindForStep,
  isBerriesActionSignKind,
} from "./BerriesSignEngine";

export type RoutePoint = { latitude: number; longitude: number };

export type RouteActionSegment = {
  id: string;
  coordinates: RoutePoint[];
  kind: ReturnType<typeof getBerriesSignKindForStep>;
};

export function distanceKm(a: RoutePoint, b: RoutePoint) {
  const r = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);

  return r * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

export function distanceMeters(a: RoutePoint, b: RoutePoint) {
  return distanceKm(a, b) * 1000;
}

export function interpolateRoutePoint(a: RoutePoint, b: RoutePoint, t: number): RoutePoint {
  return {
    latitude: a.latitude + (b.latitude - a.latitude) * t,
    longitude: a.longitude + (b.longitude - a.longitude) * t,
  };
}

export function smoothDisplayRoute(
  route: RoutePoint[],
  radiusMeters = 18,
  samples = 5,
): RoutePoint[] {
  if (route.length < 3) return route;

  const smoothed: RoutePoint[] = [route[0]];

  for (let index = 1; index < route.length - 1; index += 1) {
    const previous = route[index - 1];
    const current = route[index];
    const next = route[index + 1];
    const incomingMeters = distanceMeters(previous, current);
    const outgoingMeters = distanceMeters(current, next);
    const radius = Math.min(radiusMeters, incomingMeters * 0.28, outgoingMeters * 0.28);

    if (radius < 5 || incomingMeters < 10 || outgoingMeters < 10) {
      smoothed.push(current);
      continue;
    }

    const beforeTurn = interpolateRoutePoint(previous, current, 1 - radius / incomingMeters);
    const afterTurn = interpolateRoutePoint(current, next, radius / outgoingMeters);
    smoothed.push(beforeTurn);

    for (let sample = 1; sample <= samples; sample += 1) {
      const t = sample / (samples + 1);
      const left = interpolateRoutePoint(beforeTurn, current, t);
      const right = interpolateRoutePoint(current, afterTurn, t);
      smoothed.push(interpolateRoutePoint(left, right, t));
    }

    smoothed.push(afterTurn);
  }

  smoothed.push(route[route.length - 1]);
  return smoothed.filter((point, index, points) => {
    if (index === 0) return true;
    const previous = points[index - 1];
    return (
      previous.latitude.toFixed(7) !== point.latitude.toFixed(7) ||
      previous.longitude.toFixed(7) !== point.longitude.toFixed(7)
    );
  });
}

export function nearestRoutePointIndex(route: RoutePoint[], point?: RoutePoint | null) {
  if (!point || !route.length) return -1;
  let bestIndex = -1;
  let bestDistance = Number.POSITIVE_INFINITY;

  route.forEach((candidate, index) => {
    const meters = distanceMeters(candidate, point);
    if (meters < bestDistance) {
      bestDistance = meters;
      bestIndex = index;
    }
  });

  return bestIndex;
}

export function routeSegmentAroundPoint(
  route: RoutePoint[],
  point?: RoutePoint | null,
  beforeMeters = 80,
  afterMeters = 38,
) {
  if (!point || route.length < 2) return [];
  const nearestIndex = nearestRoutePointIndex(route, point);
  if (nearestIndex < 0) return [];

  let startIndex = nearestIndex;
  let before = 0;
  while (startIndex > 0 && before < beforeMeters) {
    before += distanceMeters(route[startIndex], route[startIndex - 1]);
    startIndex -= 1;
  }

  let endIndex = nearestIndex;
  let after = 0;
  while (endIndex < route.length - 1 && after < afterMeters) {
    after += distanceMeters(route[endIndex], route[endIndex + 1]);
    endIndex += 1;
  }

  const segment = route.slice(startIndex, endIndex + 1);
  return segment.length > 1 ? segment : [];
}

export function isActionManeuver(step?: any | null) {
  return isBerriesActionSignKind(getBerriesSignKindForStep(step));
}

export function actionSegmentsForSnapshot(
  route: RoutePoint[],
  snapshot?: any | null,
  beforeMeters = 80,
  afterMeters = 38,
): RouteActionSegment[] {
  if (!snapshot || route.length < 2) return [];

  const candidates = [
    snapshot.currentStep,
    snapshot.currentInstruction,
    snapshot.nextStep,
    snapshot.nextInstruction,
  ];
  const seen = new Set<string>();

  return candidates
    .map((step, index) => {
      const point = step?.endLocation || step?.targetPoint || null;
      if (!point || !isActionManeuver(step)) return null;

      const key = `${Number(point.latitude).toFixed(5)},${Number(point.longitude).toFixed(5)}`;
      if (seen.has(key)) return null;
      seen.add(key);

      const coordinates = routeSegmentAroundPoint(route, point, beforeMeters, afterMeters);
      return coordinates.length > 1
        ? {
            id: `action-${index}`,
            coordinates,
            kind: getBerriesSignKindForStep(step),
          }
        : null;
    })
    .filter(Boolean) as RouteActionSegment[];
}
