// src/BerriesNavigation/BerriesLiveNavigationSession.ts
// BERRIES LIVE NAVIGATION SESSION
//
// This is the real-time heartbeat that the screens should feed with GPS updates.
// It keeps the UI responsive by doing local navigation updates synchronously and
// running network reroutes in the background with cooldown + stale-result guards.
//
// Screen rule:
//   watchPositionAsync -> session.updatePosition(position)
//   render from session snapshot / engine layer output
//   do not run reroute directly from the screen

import {
  BerriesGpsPosition,
  BerriesLatLng,
  BerriesNavigationSnapshot,
  BerriesRoute,
  BerriesRerouteReason,
} from "./NavigationTypes";
import { BerriesNavigationEngine, BerriesEngineUpdateResult } from "./BerriesNavigationEngine";

export type BerriesLiveNavigationPhase =
  | "idle"
  | "ready"
  | "navigating"
  | "rerouting"
  | "arrived"
  | "failed";

export type BerriesLiveNavigationSessionOptions = {
  minUpdateIntervalMs?: number;
  rerouteAfterOffRouteMs?: number;
  rerouteCooldownMs?: number;
  maxAcceptedAccuracyMeters?: number;
  silentReroute?: boolean;
  voiceEnabled?: boolean;
  idleNavigationEnabled?: boolean;
};

export type BerriesLiveNavigationSessionState = {
  phase: BerriesLiveNavigationPhase;
  route: BerriesRoute | null;
  snapshot: BerriesNavigationSnapshot | null;
  lastPosition: BerriesGpsPosition | null;
  lastUpdate: BerriesEngineUpdateResult | null;
  isRerouting: boolean;
  rerouteReason: BerriesRerouteReason | null;
  rerouteError: string | null;
  lastRerouteAt: number | null;
  lastRouteUpdateAt: number | null;
};

type Listener = (state: BerriesLiveNavigationSessionState) => void;

const DEFAULT_OPTIONS: Required<BerriesLiveNavigationSessionOptions> = {
  minUpdateIntervalMs: 450,
  rerouteAfterOffRouteMs: 1800,
  rerouteCooldownMs: 7000,
  maxAcceptedAccuracyMeters: 90,
  silentReroute: true,
  voiceEnabled: true,
  idleNavigationEnabled: true,
};

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function cleanPosition(position: BerriesGpsPosition | BerriesLatLng): BerriesGpsPosition {
  return {
    latitude: Number(position.latitude),
    longitude: Number(position.longitude),
    heading: isNumber((position as BerriesGpsPosition).heading)
      ? Number((position as BerriesGpsPosition).heading)
      : null,
    speed: isNumber((position as BerriesGpsPosition).speed)
      ? Number((position as BerriesGpsPosition).speed)
      : null,
    accuracy: isNumber((position as BerriesGpsPosition).accuracy)
      ? Number((position as BerriesGpsPosition).accuracy)
      : null,
    timestamp: isNumber((position as BerriesGpsPosition).timestamp)
      ? Number((position as BerriesGpsPosition).timestamp)
      : Date.now(),
  };
}

export class BerriesLiveNavigationSession {
  private engine: BerriesNavigationEngine;
  private options: Required<BerriesLiveNavigationSessionOptions>;
  private listeners = new Set<Listener>();
  private emitTimer: ReturnType<typeof setTimeout> | null = null;

  private phase: BerriesLiveNavigationPhase = "idle";
  private route: BerriesRoute | null = null;
  private snapshot: BerriesNavigationSnapshot | null = null;
  private lastPosition: BerriesGpsPosition | null = null;
  private lastUpdate: BerriesEngineUpdateResult | null = null;
  private lastGpsAcceptedAt = 0;

  private offRouteStartedAt: number | null = null;
  private rerouteInFlight = false;
  private rerouteGeneration = 0;
  private rerouteReason: BerriesRerouteReason | null = null;
  private rerouteError: string | null = null;
  private lastRerouteAt: number | null = null;
  private lastRouteUpdateAt: number | null = null;
  private rerouteTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private lastRerouteAttemptAt: number = 0;
  private consecutiveRerouteFailures = 0;

  constructor(engine = new BerriesNavigationEngine(), options: BerriesLiveNavigationSessionOptions = {}) {
    this.engine = engine;
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  getEngine() {
    return this.engine;
  }

  configure(options: BerriesLiveNavigationSessionOptions) {
    this.options = { ...this.options, ...options };
  }

  async start(route: BerriesRoute, firstPosition?: BerriesGpsPosition | BerriesLatLng | null) {
    this.route = route;
    this.phase = "navigating";
    this.rerouteError = null;
    this.rerouteReason = null;
    this.offRouteStartedAt = null;
    this.lastRouteUpdateAt = Date.now();

    const startPoint = firstPosition ? cleanPosition(firstPosition) : cleanPosition(route.origin);
    await this.engine.startNavigation(route, {
      voiceEnabled: this.options.voiceEnabled,
      idleNavigationEnabled: this.options.idleNavigationEnabled,
    });

    this.updatePosition(startPoint, { force: true });
    return this.getState();
  }

  stop(_reason?: string) {
    // Clean up any pending reroute
    if (this.rerouteTimeoutId) {
      clearTimeout(this.rerouteTimeoutId);
      this.rerouteTimeoutId = null;
    }

    this.engine.stopNavigation();
    this.phase = "idle";
    this.route = null;
    this.snapshot = null;
    this.lastUpdate = null;
    this.lastPosition = null;
    this.offRouteStartedAt = null;
    this.rerouteInFlight = false;
    this.rerouteGeneration += 1;
    this.consecutiveRerouteFailures = 0;
    this.lastRerouteAttemptAt = 0;
    this.emit();
  }

  recenter() {
    this.engine.recenter();
    if (this.lastPosition) this.updatePosition(this.lastPosition, { force: true });
  }

  onUserGesture() {
    this.engine.onUserGesture();
    this.emit();
  }

  selectRouteAlternative(alternativeId: string) {
    const route = this.engine.selectRouteAlternative(alternativeId);
    if (route) {
      this.route = route;
      this.lastRouteUpdateAt = Date.now();
      if (this.lastPosition) this.updatePosition(this.lastPosition, { force: true });
    }
    return route;
  }

  // 🚀 NEW: Expose a public trigger for manual rerouting
  async triggerReroute(position: BerriesLatLng) {
    if (!this.route) return;
    if (this.rerouteInFlight) return;
    if (this.lastRerouteAt && Date.now() - this.lastRerouteAt < this.options.rerouteCooldownMs) return;

    // Start the reroute using the existing internal logic
    this.startBackgroundReroute(position, this.route.destination, "manual");
  }

  updatePosition(position: BerriesGpsPosition | BerriesLatLng, options?: { force?: boolean }) {
    const gps = cleanPosition(position);
    const now = Date.now();

    if (!Number.isFinite(gps.latitude) || !Number.isFinite(gps.longitude)) return this.getState();
    if (gps.accuracy !== null && gps.accuracy > this.options.maxAcceptedAccuracyMeters && !options?.force) {
      return this.getState();
    }
    if (!options?.force && now - this.lastGpsAcceptedAt < this.options.minUpdateIntervalMs) {
      return this.getState();
    }

    this.lastGpsAcceptedAt = now;
    this.lastPosition = gps;

    const update = this.engine.updateNavigation(gps);
    this.lastUpdate = update;
    this.snapshot = update.snapshot;
    this.route = update.snapshot.route || this.route;

    if (update.snapshot.distanceToDestinationMeters !== null && update.snapshot.distanceToDestinationMeters <= 35) {
      this.phase = "arrived";
    } else if (!this.rerouteInFlight) {
      this.phase = this.engine.isNavigating() ? "navigating" : "ready";
    }

    this.handleRerouteState(update, gps, now);
    this.emit();
    return this.getState();
  }

  getState(): BerriesLiveNavigationSessionState {
    return {
      phase: this.phase,
      route: this.route,
      snapshot: this.snapshot,
      lastPosition: this.lastPosition,
      lastUpdate: this.lastUpdate,
      isRerouting: this.rerouteInFlight,
      rerouteReason: this.rerouteReason,
      rerouteError: this.rerouteError,
      lastRerouteAt: this.lastRerouteAt,
      lastRouteUpdateAt: this.lastRouteUpdateAt,
    };
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    const initial = this.getState();
    const timer = setTimeout(() => {
      if (this.listeners.has(listener)) listener(initial);
    }, 0);

    return () => {
      clearTimeout(timer);
      this.listeners.delete(listener);
    };
  }

  private handleRerouteState(update: BerriesEngineUpdateResult, gps: BerriesGpsPosition, now: number) {
    const snapshot = update.snapshot;

    // If not navigating or no route, reset off-route timer
    if (!this.engine.isNavigating() || !this.route || !snapshot.rerouteNeeded) {
      this.offRouteStartedAt = null;
      return;
    }

    // Start tracking how long we've been off-route
    if (!this.offRouteStartedAt) {
      this.offRouteStartedAt = now;
    }

    const offRouteForMs = now - this.offRouteStartedAt;

    // Wait 1.8 seconds before considering a reroute (filters GPS noise)
    if (offRouteForMs < this.options.rerouteAfterOffRouteMs) return;

    // Don't reroute if one is already in flight
    if (this.rerouteInFlight) return;

    // Check if enough time has passed since the last reroute
    if (this.lastRerouteAt && now - this.lastRerouteAt < this.options.rerouteCooldownMs) {
      return;
    }

    // Check if too many consecutive failures (circuit breaker pattern)
    if (this.consecutiveRerouteFailures >= 3) {
      // Wait at least 15 seconds before trying again after 3 failures
      if (now - this.lastRerouteAttemptAt < 15000) {
        return;
      }
    }

    const origin = update.anchor?.markerPosition || update.motion?.position || gps;
    this.startBackgroundReroute(origin, this.route.destination, snapshot.rerouteReason || "off_route");
  }

  private startBackgroundReroute(origin: BerriesLatLng, destination: BerriesLatLng, reason: BerriesRerouteReason) {
    // Mark as in-flight immediately
    this.rerouteInFlight = true;
    this.phase = "rerouting";
    this.rerouteReason = reason;
    this.rerouteError = null;
    this.lastRerouteAttemptAt = Date.now();
    this.lastRerouteAt = Date.now();
    const generation = ++this.rerouteGeneration;

    // Set a timeout in case the reroute request hangs
    if (this.rerouteTimeoutId) clearTimeout(this.rerouteTimeoutId);
    this.rerouteTimeoutId = setTimeout(() => {
      if (generation === this.rerouteGeneration && this.rerouteInFlight) {
        this.rerouteInFlight = false;
        this.phase = "navigating";
        this.rerouteError = "Reroute request timed out";
        this.emit();
      }
    }, 12000); // 12 second timeout for reroute API call

    this.emit();

    this.engine
      .reroute(origin, destination)
      .then((route) => {
        // Guard: ignore if a newer reroute has started
        if (generation !== this.rerouteGeneration) return;

        // Clean up timeout
        if (this.rerouteTimeoutId) {
          clearTimeout(this.rerouteTimeoutId);
          this.rerouteTimeoutId = null;
        }

        // Update state with new route
        this.route = route;
        this.lastRouteUpdateAt = Date.now();
        this.offRouteStartedAt = null;
        this.rerouteInFlight = false;
        this.phase = "navigating";
        this.consecutiveRerouteFailures = 0;
        this.rerouteError = null;

        // Force update the navigation with the new route
        if (this.lastPosition) {
          this.updatePosition(this.lastPosition, { force: true });
        } else {
          this.emit();
        }
      })
      .catch((error) => {
        // Guard: ignore if a newer reroute has started
        if (generation !== this.rerouteGeneration) return;

        // Clean up timeout
        if (this.rerouteTimeoutId) {
          clearTimeout(this.rerouteTimeoutId);
          this.rerouteTimeoutId = null;
        }

        // Track failures for circuit breaker
        this.consecutiveRerouteFailures += 1;
        this.rerouteInFlight = false;
        this.phase = "navigating";
        this.rerouteError = error?.message || String(error || "Reroute failed");

        // Log but don't crash: keep the current route and let the driver continue
        console.warn(`[BerriesNav] Reroute failed (attempt ${this.consecutiveRerouteFailures}):`, this.rerouteError);

        // Emit state update so UI knows about the error
        this.emit();
      });
  }

  private emit() {
    const state = this.getState();
    if (this.emitTimer) clearTimeout(this.emitTimer);
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.listeners.forEach((listener) => listener(state));
    }, 0);
  }
}

export default BerriesLiveNavigationSession;