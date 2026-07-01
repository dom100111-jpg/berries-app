import { MapStyleElement } from "react-native-maps";

export const BERRIES_DRIVER_MAP_STYLE: MapStyleElement[] = [
  { elementType: "geometry", stylers: [{ color: "#202938" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#abb5c4" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#18202d" }] },
  { featureType: "administrative.locality", elementType: "labels.text.fill", stylers: [{ color: "#f0c674" }] },
  { featureType: "poi", elementType: "geometry", stylers: [{ color: "#212e3f" }] },
  { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#a8b8d0" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#1c2a33" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#2f3b4f" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#1a2531" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#3e5165" }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#1d2836" }] },
  { featureType: "road.highway.controlled_access", elementType: "geometry", stylers: [{ color: "#4d5d74" }] },
  { featureType: "road.local", elementType: "labels.text.fill", stylers: [{ color: "#9aa6bd" }] },
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#253046" }] },
  { featureType: "transit.station", elementType: "labels.text.fill", stylers: [{ color: "#d3d9e7" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#121d2f" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#7191b1" }] },
  { featureType: "water", elementType: "labels.text.stroke", stylers: [{ color: "#121d2f" }] },
];

export const BERRIES_CLIENT_MAP_STYLE: MapStyleElement[] = [
  { elementType: "geometry", stylers: [{ color: "#f8fafc" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#334155" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#ffffff" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#bfdbfe" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#dbeafe" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
];

export const BERRIES_ADMIN_MAP_STYLE: MapStyleElement[] = [
  { elementType: "geometry", stylers: [{ color: "#e5e7eb" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#111827" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#f8fafc" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#cbd5e1" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#64748b" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#bfdbfe" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
];

export const BERRIES_OWNER_MAP_STYLE: MapStyleElement[] = [
  // Owner: General (Light, clean, high contrast)
  { elementType: "geometry", stylers: [{ color: "#fdfdfd" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#2c3e50" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#ffffff" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#ecf0f1" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#bdc3c7" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#d4e6f1" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
];

// Update your function to include "owner"
export function getBerriesMapStyle(role: "driver" | "client" | "admin" | "owner") {
  if (role === "driver") return BERRIES_DRIVER_MAP_STYLE;
  if (role === "admin") return BERRIES_ADMIN_MAP_STYLE;
  if (role === "owner") return BERRIES_OWNER_MAP_STYLE;
  return BERRIES_CLIENT_MAP_STYLE;
}
