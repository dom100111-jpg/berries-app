// src/BerriesNavigation/BerriesETAEngine.ts
// Berries DeepETA-style heuristic ETA engine.
// This is not trained machine learning yet. It is the replaceable ETA brain that
// uses live speed, route distance, traffic delay, turn penalties, stop penalties,
// and road alerts so the app behaves closer to a real dispatch/navigation app
// before you have enough trip history to train a true DeepETA model.

import { BerriesRoute, BerriesTrafficLevel } from "./NavigationTypes";

export type BerriesETAInput = {
  route: BerriesRoute | null;
  remainingDistanceMeters: number | null;
  currentSpeedMps?: number | null;
  trafficLevel?: BerriesTrafficLevel | null;
  activeStepIndex?: number | null;
  isPickupLeg?: boolean;
};

export type BerriesETAOutput = {
  remainingSeconds: number;
  remainingMinutes: number;
  distanceMeters: number;
  trafficMultiplier: number;
  liveSpeedMps: number;
  confidence: "low" | "medium" | "high";
  reason: string;
};

const CITY_BASE_SPEED_MPS = 8.6; // about 31 km/h
const MIN_SPEED_MPS = 2.4;
const MAX_SPEED_MPS = 24;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function trafficMultiplier(level?: BerriesTrafficLevel | null) {
  switch (level) {
    case "free_flow": return 0.92;
    case "light": return 1.0;
    case "moderate": return 1.18;
    case "heavy": return 1.42;
    case "severe": return 1.8;
    default: return 1.08;
  }
}

export class BerriesETAEngine {
  estimate(input: BerriesETAInput): BerriesETAOutput {
    const route = input.route;
    const distanceMeters = Math.max(0, Number(input.remainingDistanceMeters || 0));
    const routeDistance = Math.max(1, Number(route?.distanceMeters || distanceMeters || 1));
    const routeDuration = Math.max(1, Number(route?.durationSeconds || 0));
    const routeBaseSpeed = routeDuration > 0 ? routeDistance / routeDuration : CITY_BASE_SPEED_MPS;

    const liveSpeed = Number(input.currentSpeedMps || 0);
    const usableLiveSpeed = liveSpeed > 1 ? clamp(liveSpeed, MIN_SPEED_MPS, MAX_SPEED_MPS) : null;
    const speedBlend = usableLiveSpeed
      ? usableLiveSpeed * 0.35 + routeBaseSpeed * 0.65
      : routeBaseSpeed || CITY_BASE_SPEED_MPS;

    const level = input.trafficLevel || route?.trafficLevel || "unknown";
    const traffic = trafficMultiplier(level);

    const activeStepIndex = Math.max(0, Number(input.activeStepIndex || 0));
    const remainingSteps = (route?.steps || []).slice(activeStepIndex);
    const turnPenaltySeconds = remainingSteps.reduce((sum, step) => {
      const m = String(step.maneuver || step.maneuverIcon || "").toLowerCase();
      if (m.includes("roundabout") || m.includes("u_turn")) return sum + 16;
      if (m.includes("left") || m.includes("right") || m.includes("turn")) return sum + 9;
      if (m.includes("merge") || m.includes("fork") || m.includes("exit")) return sum + 7;
      return sum + 2;
    }, 0);

    const stopPenaltySeconds = Math.min(90, remainingSteps.length * 3);
    const alertPenaltySeconds = (route?.alerts || []).reduce((sum, alert) => {
      if (alert.severity === "critical") return sum + 90;
      if (alert.severity === "high") return sum + 45;
      if (alert.severity === "medium") return sum + 20;
      return sum + 8;
    }, 0);

    const rawSeconds = distanceMeters / clamp(speedBlend, MIN_SPEED_MPS, MAX_SPEED_MPS);
    const pickupBuffer = input.isPickupLeg ? 20 : 8;
    const remainingSeconds = Math.max(
      20,
      Math.round(rawSeconds * traffic + turnPenaltySeconds + stopPenaltySeconds + alertPenaltySeconds + pickupBuffer),
    );

    const confidence = route?.provider === "google_routes" || route?.provider === "google_directions"
      ? usableLiveSpeed ? "high" : "medium"
      : "low";

    return {
      remainingSeconds,
      remainingMinutes: Math.max(1, Math.ceil(remainingSeconds / 60)),
      distanceMeters,
      trafficMultiplier: traffic,
      liveSpeedMps: usableLiveSpeed || speedBlend,
      confidence,
      reason: usableLiveSpeed
        ? "route + live speed + traffic + turn penalties"
        : "route + traffic + turn penalties",
    };
  }
}

export default BerriesETAEngine;
