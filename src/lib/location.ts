import * as Location from "expo-location";

export type GPSPoint = {
  latitude: number;
  longitude: number;
};

export type WorkLocationCheckInput = {
  current: GPSPoint;
  target: GPSPoint;
  radiusMeters: number;
};

export type WorkLocationCheckResult = {
  inside: boolean;
  distanceMeters: number;
  radiusMeters: number;
};

export async function requestCurrentGPS(): Promise<GPSPoint> {
  const permission = await Location.requestForegroundPermissionsAsync();

  if (permission.status !== "granted") {
    throw new Error("Location permission was denied.");
  }

  const location = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Highest,
  });

  return {
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
  };
}

export function getDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
) {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const earthRadius = 6371000;

  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(earthRadius * c);
}

export function checkInsideWorkLocation(
  input: WorkLocationCheckInput
): WorkLocationCheckResult {
  const distanceMeters = getDistanceMeters(
    input.current.latitude,
    input.current.longitude,
    input.target.latitude,
    input.target.longitude
  );

  return {
    inside: distanceMeters <= input.radiusMeters,
    distanceMeters,
    radiusMeters: input.radiusMeters,
  };
}

export function formatDistanceMeters(value?: number | null) {
  const meters = Number(value || 0);

  if (!Number.isFinite(meters)) return "—";

  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }

  return `${Math.round(meters)} m`;
}