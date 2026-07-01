// src/BerriesNavigation/BerriesSpatialIndexEngine.ts
// Berries H3-style spatial index engine.
// This creates stable hex-like buckets without adding a native H3 dependency yet.
// Later you can replace cellForPoint() with true H3 when the backend is ready.

import { BerriesLatLng } from "./NavigationTypes";

export type BerriesSpatialDriver<T = any> = T & {
  id?: string;
  latitude?: number;
  longitude?: number;
  point?: BerriesLatLng;
  is_available?: boolean | null;
  isAvailable?: boolean | null;
};

export type BerriesSpatialSearchResult<T = any> = {
  driver: T;
  cellId: string;
  distanceMeters: number;
  ring: number;
};

const EARTH_METERS = 6371000;

function distanceMeters(a: BerriesLatLng, b: BerriesLatLng) {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_METERS * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function pointOf(driver: BerriesSpatialDriver): BerriesLatLng | null {
  const p = driver.point;
  const latitude = p?.latitude ?? driver.latitude;
  const longitude = p?.longitude ?? driver.longitude;
  if (typeof latitude !== "number" || typeof longitude !== "number") return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

export class BerriesSpatialIndexEngine {
  private resolutionMeters: number;

  constructor(resolutionMeters = 650) {
    this.resolutionMeters = resolutionMeters;
  }

  cellForPoint(point: BerriesLatLng) {
    const latMeters = point.latitude * 111320;
    const lngMeters = point.longitude * 111320 * Math.cos((point.latitude * Math.PI) / 180);
    const q = Math.round((Math.sqrt(3) / 3 * lngMeters - 1 / 3 * latMeters) / this.resolutionMeters);
    const r = Math.round((2 / 3 * latMeters) / this.resolutionMeters);
    return `bx:${q}:${r}`;
  }

  nearbyCells(point: BerriesLatLng, rings = 1) {
    const base = this.cellForPoint(point);
    const [, qRaw, rRaw] = base.split(":");
    const q = Number(qRaw);
    const r = Number(rRaw);
    const cells: { cellId: string; ring: number }[] = [];

    for (let dq = -rings; dq <= rings; dq += 1) {
      for (let dr = -rings; dr <= rings; dr += 1) {
        const ring = Math.max(Math.abs(dq), Math.abs(dr), Math.abs(-dq - dr));
        if (ring <= rings) cells.push({ cellId: `bx:${q + dq}:${r + dr}`, ring });
      }
    }

    return cells;
  }

  searchDrivers<T extends BerriesSpatialDriver>(
    origin: BerriesLatLng,
    drivers: T[],
    options?: { rings?: number; radiusMeters?: number; availableOnly?: boolean },
  ): BerriesSpatialSearchResult<T>[] {
    const rings = options?.rings ?? 1;
    const radiusMeters = options?.radiusMeters ?? 6000;
    const allowed = new Map(this.nearbyCells(origin, rings).map((c) => [c.cellId, c.ring]));

    return (drivers || [])
      .map((driver) => {
        const point = pointOf(driver);
        if (!point) return null;
        if (options?.availableOnly !== false) {
          const driverAny = driver as BerriesSpatialDriver;
          const available = driverAny.is_available ?? driverAny.isAvailable ?? true;
          if (available === false) return null;
        }
        const cellId = this.cellForPoint(point);
        const ring = allowed.get(cellId);
        if (ring === undefined) return null;
        const meters = distanceMeters(origin, point);
        if (meters > radiusMeters) return null;
        return { driver, cellId, distanceMeters: meters, ring };
      })
      .filter(Boolean)
      .sort((a, b) => (a!.ring - b!.ring) || (a!.distanceMeters - b!.distanceMeters)) as BerriesSpatialSearchResult<T>[];
  }
}

export default BerriesSpatialIndexEngine;
