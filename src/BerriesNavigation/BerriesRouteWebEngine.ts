// src/BerriesNavigation/BerriesRouteWebEngine.ts
// BERRIES ROUTE WEB ENGINE
// Keeps a hidden web of route choices ahead of the driver and silently switches
// to the closest known corridor before doing any expensive reroute request.

import { BerriesLatLng, BerriesRoute, BerriesRouteAlternative } from "./NavigationTypes";
import { RouteEngine } from "./RouteEngine";

export type BerriesRouteWebMatch = {
  routeId: string;
  routeLabel: string;
  distanceMeters: number;
  isSelected: boolean;
};

export type BerriesRouteWebState = {
  enabled: boolean;
  selectedRouteId: string;
  knownRouteCount: number;
  hiddenRouteCount: number;
  closestRouteId: string | null;
  closestRouteDistanceMeters: number | null;
  lastSwitchAt: number | null;
  lastRefreshAt: number | null;
  pendingBackgroundRefresh: boolean;
  matches: BerriesRouteWebMatch[];
};

export type BerriesRouteWebUpdate = {
  route: BerriesRoute | null;
  switched: boolean;
  switchReason: "known_corridor" | null;
  needsBackgroundRefresh: boolean;
  state: BerriesRouteWebState;
};

const CLOSE_TO_KNOWN_ROUTE_METERS = 70;
const SWITCH_BETTER_BY_METERS = 20;
const BACKGROUND_REFRESH_METERS = 120;
const SWITCH_COOLDOWN_MS = 1200;
const BACKGROUND_REFRESH_COOLDOWN_MS = 3500;

function routeLabel(route: BerriesRouteAlternative) {
  if (route.id === "primary") return "Primary route";
  if (route.routeLabel === "shortest") return "Shortest route";
  if (route.routeLabel === "balanced") return "Balanced route";
  if (route.routeLabel === "fastest") return "Fastest route";
  return route.summary || "Alternative route";
}

export class BerriesRouteWebEngine {
  private routeHelper = new RouteEngine();
  private selectedRouteId = "primary";
  private lastSwitchAt: number | null = null;
  private lastRefreshAt: number | null = null;
  private enabled = true;

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  reset() {
    this.selectedRouteId = "primary";
    this.lastSwitchAt = null;
    this.lastRefreshAt = null;
  }

  setRoute(route: BerriesRoute | null) {
    this.selectedRouteId = route?.selectedAlternativeId || "primary";
  }

  getState(route: BerriesRoute | null, position?: BerriesLatLng | null): BerriesRouteWebState {
    const choices = this.routeHelper.getRouteChoices(route);
    const matches = this.measureChoices(choices, position || null);
    const closest = matches[0] || null;

    return {
      enabled: this.enabled,
      selectedRouteId: this.selectedRouteId,
      knownRouteCount: choices.length,
      hiddenRouteCount: Math.max(0, choices.length - 1),
      closestRouteId: closest?.routeId || null,
      closestRouteDistanceMeters: closest?.distanceMeters ?? null,
      lastSwitchAt: this.lastSwitchAt,
      lastRefreshAt: this.lastRefreshAt,
      pendingBackgroundRefresh: this.shouldBackgroundRefresh(closest?.distanceMeters ?? null),
      matches,
    };
  }

  update(route: BerriesRoute | null, position: BerriesLatLng): BerriesRouteWebUpdate {
    if (!this.enabled || !route) {
      return {
        route,
        switched: false,
        switchReason: null,
        needsBackgroundRefresh: false,
        state: this.getState(route, position),
      };
    }

    const choices = this.routeHelper.getRouteChoices(route);
    const matches = this.measureChoices(choices, position);
    const selected = matches.find((item) => item.routeId === this.selectedRouteId) || null;
    const closest = matches[0] || null;
    const now = Date.now();

    let nextRoute = route;
    let switched = false;

    if (
      closest &&
      closest.routeId !== this.selectedRouteId &&
      closest.distanceMeters <= CLOSE_TO_KNOWN_ROUTE_METERS &&
      (!selected || closest.distanceMeters + SWITCH_BETTER_BY_METERS < selected.distanceMeters) &&
      (!this.lastSwitchAt || now - this.lastSwitchAt >= SWITCH_COOLDOWN_MS)
    ) {
      nextRoute = this.routeHelper.selectRouteAlternative(route, closest.routeId);
      this.selectedRouteId = closest.routeId;
      this.lastSwitchAt = now;
      switched = true;
    }

    const newestState = this.getState(nextRoute, position);
    const needsBackgroundRefresh = newestState.pendingBackgroundRefresh;
    if (needsBackgroundRefresh && (!this.lastRefreshAt || now - this.lastRefreshAt >= BACKGROUND_REFRESH_COOLDOWN_MS)) {
      this.lastRefreshAt = now;
    }

    return {
      route: nextRoute,
      switched,
      switchReason: switched ? "known_corridor" : null,
      needsBackgroundRefresh,
      state: this.getState(nextRoute, position),
    };
  }

  private measureChoices(choices: BerriesRouteAlternative[], position: BerriesLatLng | null): BerriesRouteWebMatch[] {
    return choices
      .map((choice) => ({
        routeId: choice.id,
        routeLabel: routeLabel(choice),
        distanceMeters: position && choice.coords?.length
          ? this.routeHelper.projectPointToRoute(position, choice.coords)?.distanceMeters ?? Number.MAX_SAFE_INTEGER
          : Number.MAX_SAFE_INTEGER,
        isSelected: choice.id === this.selectedRouteId,
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters);
  }

  private shouldBackgroundRefresh(closestDistanceMeters: number | null) {
    const meters = Number(closestDistanceMeters ?? Number.MAX_SAFE_INTEGER);
    return Number.isFinite(meters) && meters > BACKGROUND_REFRESH_METERS;
  }
}

export default BerriesRouteWebEngine;
