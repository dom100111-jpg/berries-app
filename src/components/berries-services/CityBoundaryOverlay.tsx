import React, { useEffect, useMemo, useState } from "react";
import { Polygon } from "react-native-maps";

type MapCoordinate = {
  latitude: number;
  longitude: number;
};

type BoundaryShape = {
  id: string;
  coordinates: MapCoordinate[];
};

type CityBoundaryOverlayProps = {
  countryCode?: string | null;
  city?: string | null;
  cityNames?: Array<string | null | undefined>;
  maxCityBoundaries?: number;
  strokeColor?: string;
  fillColor?: string;
  strokeWidth?: number;
  zIndex?: number;
};

const NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const MAX_POINTS_PER_RING = 900;
const boundaryCache = new Map<string, BoundaryShape[]>();

function clean(value?: string | null) {
  return String(value || "").trim();
}

function cacheKey(countryCode: string, cityName: string) {
  return `${countryCode.toUpperCase()}::${cityName.toLowerCase()}`;
}

function isValidCoordinate(latitude: number, longitude: number) {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

function simplifyRing(points: MapCoordinate[]) {
  if (points.length <= MAX_POINTS_PER_RING) return points;

  const stride = Math.ceil(points.length / MAX_POINTS_PER_RING);
  const simplified = points.filter((_, index) => index % stride === 0);
  const first = points[0];
  const last = points[points.length - 1];

  if (first && simplified[0] !== first) simplified.unshift(first);
  if (last && simplified[simplified.length - 1] !== last) simplified.push(last);
  return simplified;
}

function ringToCoordinates(ring: unknown) {
  if (!Array.isArray(ring)) return [];

  const points = ring
    .map((item) => {
      if (!Array.isArray(item) || item.length < 2) return null;
      const longitude = Number(item[0]);
      const latitude = Number(item[1]);
      if (!isValidCoordinate(latitude, longitude)) return null;
      return { latitude, longitude };
    })
    .filter(Boolean) as MapCoordinate[];

  return simplifyRing(points);
}

function shapesFromGeoJson(geojson: any, idPrefix: string): BoundaryShape[] {
  if (!geojson) return [];

  if (geojson.type === "Polygon") {
    const coordinates = ringToCoordinates(geojson.coordinates?.[0]);
    return coordinates.length >= 3 ? [{ id: `${idPrefix}-0`, coordinates }] : [];
  }

  if (geojson.type === "MultiPolygon") {
    return (geojson.coordinates || [])
      .map((polygon: unknown, index: number) => {
        const coordinates = ringToCoordinates((polygon as any)?.[0]);
        return coordinates.length >= 3 ? { id: `${idPrefix}-${index}`, coordinates } : null;
      })
      .filter(Boolean) as BoundaryShape[];
  }

  return [];
}

function buildSearchUrl(countryCode: string, cityName: string, fallback = false) {
  const params = new URLSearchParams({
    format: "jsonv2",
    polygon_geojson: "1",
    limit: "1",
    addressdetails: "1",
  });

  if (countryCode.length === 2) params.set("countrycodes", countryCode.toLowerCase());

  if (fallback) {
    params.set("q", [cityName, countryCode].filter(Boolean).join(", "));
  } else {
    params.set("city", cityName);
  }

  return `${NOMINATIM_SEARCH_URL}?${params.toString()}`;
}

async function fetchBoundary(countryCode: string, cityName: string): Promise<BoundaryShape[]> {
  const key = cacheKey(countryCode, cityName);
  const cached = boundaryCache.get(key);
  if (cached) return cached;

  const fetchRows = async (fallback = false) => {
    const response = await fetch(buildSearchUrl(countryCode, cityName, fallback), {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return [];
    return (await response.json()) as any[];
  };

  let rows = await fetchRows(false);
  if (!rows?.[0]?.geojson) rows = await fetchRows(true);

  const geojson = rows.find((row) => row?.geojson)?.geojson;
  const shapes = shapesFromGeoJson(geojson, key);
  boundaryCache.set(key, shapes);
  return shapes;
}

function uniqueTargets(
  countryCode?: string | null,
  city?: string | null,
  cityNames: Array<string | null | undefined> = [],
  maxCityBoundaries = 8,
) {
  const country = clean(countryCode);
  const names = [city, ...cityNames]
    .map((item) => clean(item))
    .filter(Boolean);
  const seen = new Set<string>();

  return names
    .filter((name) => {
      const key = name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, maxCityBoundaries)
    .map((name) => ({ country, city: name }));
}

export default function CityBoundaryOverlay({
  countryCode,
  city,
  cityNames = [],
  maxCityBoundaries = 8,
  strokeColor = "#ef4444",
  fillColor = "rgba(239,68,68,0.08)",
  strokeWidth = 3,
  zIndex = 5,
}: CityBoundaryOverlayProps) {
  const cityNamesKey = cityNames.map((item) => clean(item)).join("|");
  const targets = useMemo(
    () => uniqueTargets(countryCode, city, cityNames, maxCityBoundaries),
    [countryCode, city, cityNamesKey, maxCityBoundaries],
  );
  const [shapes, setShapes] = useState<BoundaryShape[]>([]);

  useEffect(() => {
    let cancelled = false;

    if (!targets.length) {
      setShapes([]);
      return () => {
        cancelled = true;
      };
    }

    Promise.all(targets.map((target) => fetchBoundary(target.country, target.city)))
      .then((results) => {
        if (!cancelled) setShapes(results.flat());
      })
      .catch(() => {
        if (!cancelled) setShapes([]);
      });

    return () => {
      cancelled = true;
    };
  }, [targets]);

  if (!shapes.length) return null;

  return (
    <>
      {shapes.map((shape) => (
        <Polygon
          key={shape.id}
          coordinates={shape.coordinates}
          strokeColor={strokeColor}
          fillColor={fillColor}
          strokeWidth={strokeWidth}
          zIndex={zIndex}
          tappable={false}
        />
      ))}
    </>
  );
}
