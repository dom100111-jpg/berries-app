// src/BerriesMap/BerriesLiveNavigationSession.ts
// BERRIES LIVE NAVIGATION SESSION
// The permanent navigation heartbeat for driver/customer live navigation.
//
// Screens should not rebuild routes or move cameras directly on every GPS tick.
// They should feed GPS samples into this session. The session then:
// - updates the BerriesNavigationEngine
// - keeps car marker + remaining/traveled route alive
// - detects off-route continuously
// - silently reroutes with cooldown + lock protection
// - emits one clean result per GPS tick for CameraDirector/LayerManager/screens
// - optionally persists route-session progress to Supabase through callbacks

import {
  BerriesEngineUpdateResult,
  BerriesLatLng,
  BerriesNavigationEngine,
  BerriesRoute,
  BerriesRouteAlternative,
  BerriesGpsPosition,
} from "../BerriesNavigation";

export type BerriesLiveNavigationMode =
  | "idle"
  | "preview"
  | "to_pickup"
  | "to_dropoff"
  | "rerouting"
  | "arrived"
  | "completed"
  | "cancelled";

export type BerriesLiveNavigationGpsInput = BerriesGpsPosition & {
  source?: "gps" | "realtime" | "manual";
};

export type BerriesLiveNavigationSessionOptions = {
  requestId?: string | null;
  providerId?: string | null;
  mode?: BerriesLiveNavigationMode;
  rerouteCooldownMs?: number;
  offRouteConfirmMs?: number;
  routeProgressPersistMs?: number;
  livePositionPersistMs?: number;
  voiceEnabled?: boolean;
  silentReroute?: boolean;
};

export type BerriesLiveNavigationSessionState = {
  requestId: string | null;
  providerId: string | null;
  mode: BerriesLiveNavigationMode;
  route: BerriesRoute | null;
  routeChoices: BerriesRouteAlternative[];
  destination: BerriesLatLng | null;
  lastGps: BerriesLiveNavigationGpsInput | null;
  lastUpdate: BerriesEngineUpdateResult | null;
  isNavigating: boolean;
  isRerouting: boolean;
  offRouteSince: number | null;
  lastRerouteAt: number;
  lastError: string | null;
  updatedAt: number;
};

export type BerriesLiveNavigationSessionEvent =
  | "started"
  | "preview_started"
  | "position"
  | "progress"
  | "off_route"
  | "reroute_started"
  | "reroute_completed"
  | "reroute_failed"
  | "arrived"
  | "stopped"
  | "error";

export type BerriesLiveNavigationSessionListener = (params: {
  event: BerriesLiveNavigationSessionEvent;
  state: BerriesLiveNavigationSessionState;
  update: BerriesEngineUpdateResult | null;
}) => void;

export type BerriesLiveNavigationPersistence = {
  saveLivePosition?: (params: {
    point: BerriesLatLng;
    heading: number;
    speedMps: number;
    accuracy: number | null;
    requestId: string | null;
    providerId: string | null;
    source: string;
  }) => Promise<unknown> | unknown;
  saveRouteProgress?: (params: {
    route: BerriesRoute | null;
    update: BerriesEngineUpdateResult;
    requestId: string | null;
    providerId: string | null;
  }) => Promise<unknown> | unknown;
  createRouteSession?: (params: {
    route: BerriesRoute;
    mode: BerriesLiveNavigationMode;
    requestId: string | null;
    providerId: string | null;
  }) => Promise<unknown> | unknown;
  sendNavigationEvent?: (params: {
    event: BerriesLiveNavigationSessionEvent;
    message?: string | null;
    update?: BerriesEngineUpdateResult | null;
    requestId: string | null;
    providerId: string | null;
  }) => Promise<unknown> | unknown;
};

const DEFAULT_REROUTE_COOLDOWN_MS = 3500;
const DEFAULT_OFF_ROUTE_CONFIRM_MS = 1800;
const DEFAULT_ROUTE_PROGRESS_PERSIST_MS = 2500;
const DEFAULT_LIVE_POSITION_PERSIST_MS = 900;
const ARRIVAL_METERS = 55;

function now() {
  return Date.now();
}

function validPoint(point?: BerriesLatLng | null): point is BerriesLatLng {
  return !!point && Number.isFinite(point.latitude) && Number.isFinite(point.longitude);
}

function cleanGps(input: BerriesLiveNavigationGpsInput): BerriesLiveNavigationGpsInput {
  return {
    latitude: Number(input.latitude),
    longitude: Number(input.longitude),
    heading:
      typeof input.heading === "number" && Number.isFinite(input.heading) && input.heading >= 0
        ? input.heading
        : null,
    speed:
      typeof input.speed === "number" && Number.isFinite(input.speed)
        ? Math.max(0, input.speed)
        : 0,
    accuracy:
      typeof input.accuracy === "number" && Number.isFinite(input.accuracy)
        ? input.accuracy
        : null,
    timestamp:
      typeof input.timestamp === "number" && Number.isFinite(input.timestamp)
        ? input.timestamp
        : Date.now(),
    source: input.source || "gps",
  };
}

export class BerriesLiveNavigationSession {
  private engine: BerriesNavigationEngine;
  private persistence: BerriesLiveNavigationPersistence;
  private listeners = new Set<BerriesLiveNavigationSessionListener>();

  private rerouteLock: Promise<BerriesEngineUpdateResult | null> | null = null;
  private lastRouteProgressPersistAt = 0;
  private lastLivePositionPersistAt = 0;

  private state: BerriesLiveNavigationSessionState;

  private options: Required<
    Pick<
      BerriesLiveNavigationSessionOptions,
      | "rerouteCooldownMs"
      | "offRouteConfirmMs"
      | "routeProgressPersistMs"
      | "livePositionPersistMs"
      | "voiceEnabled"
      | "silentReroute"
    >
  >;

  constructor(params?: {
    engine?: BerriesNavigationEngine;
    persistence?: BerriesLiveNavigationPersistence;
    options?: BerriesLiveNavigationSessionOptions;
  }) {
    this.engine = params?.engine || new BerriesNavigationEngine();
    this.persistence = params?.persistence || {};
    this.options = {
      rerouteCooldownMs: params?.options?.rerouteCooldownMs ?? DEFAULT_REROUTE_COOLDOWN_MS,
      offRouteConfirmMs: params?.options?.offRouteConfirmMs ?? DEFAULT_OFF_ROUTE_CONFIRM_MS,
      routeProgressPersistMs:
        params?.options?.routeProgressPersistMs ?? DEFAULT_ROUTE_PROGRESS_PERSIST_MS,
      livePositionPersistMs:
        params?.options?.livePositionPersistMs ?? DEFAULT_LIVE_POSITION_PERSIST_MS,
      voiceEnabled: params?.options?.voiceEnabled !== false,
      silentReroute: params?.options?.silentReroute !== false,
    };

    this.state = {
      requestId: params?.options?.requestId ?? null,
      providerId: params?.options?.providerId ?? null,
      mode: params?.options?.mode || "idle",
      route: null,
      routeChoices: [],
      destination: null,
      lastGps: null,
      lastUpdate: null,
      isNavigating: false,
      isRerouting: false,
      offRouteSince: null,
      lastRerouteAt: 0,
      lastError: null,
      updatedAt: now(),
    };
  }

  getEngine() {
    return this.engine;
  }

  getState() {
    return { ...this.state };
  }

  getLastUpdate() {
    return this.state.lastUpdate;
  }

  subscribe(listener: BerriesLiveNavigationSessionListener) {
    this.listeners.add(listener);
    const timer = setTimeout(() => {
      if (this.listeners.has(listener)) {
        listener({ event: "position", state: this.getState(), update: this.state.lastUpdate });
      }
    }, 0);

    return () => {
      clearTimeout(timer);
      this.listeners.delete(listener);
    };
  }

  configure(options: BerriesLiveNavigationSessionOptions) {
    this.state = {
      ...this.state,
      requestId: options.requestId ?? this.state.requestId,
      providerId: options.providerId ?? this.state.providerId,
      mode: options.mode ?? this.state.mode,
      updatedAt: now(),
    };

    this.options = {
      ...this.options,
      rerouteCooldownMs: options.rerouteCooldownMs ?? this.options.rerouteCooldownMs,
      offRouteConfirmMs: options.offRouteConfirmMs ?? this.options.offRouteConfirmMs,
      routeProgressPersistMs:
        options.routeProgressPersistMs ?? this.options.routeProgressPersistMs,
      livePositionPersistMs:
        options.livePositionPersistMs ?? this.options.livePositionPersistMs,
      voiceEnabled: options.voiceEnabled ?? this.options.voiceEnabled,
      silentReroute: options.silentReroute ?? this.options.silentReroute,
    };
  }

  async buildRouteChoices(origin: BerriesLatLng, destination: BerriesLatLng) {
    const route = await this.engine.buildRoute(origin, destination);
    const choices = this.engine.getRouteChoices(route);
    this.state = {
      ...this.state,
      route,
      routeChoices: choices,
      destination,
      mode: "preview",
      isNavigating: false,
      updatedAt: now(),
    };
    this.emit("preview_started", null);
    return { route, choices };
  }

  async start(route: BerriesRoute, params?: {
    mode?: BerriesLiveNavigationMode;
    requestId?: string | null;
    providerId?: string | null;
  }) {
    const mode = params?.mode || this.state.mode || "to_pickup";
    await this.engine.startNavigation(route, { voiceEnabled: this.options.voiceEnabled });

    this.state = {
      ...this.state,
      requestId: params?.requestId ?? this.state.requestId,
      providerId: params?.providerId ?? this.state.providerId,
      mode,
      route,
      routeChoices: this.engine.getRouteChoices(route),
      destination: route.destination,
      isNavigating: true,
      isRerouting: false,
      offRouteSince: null,
      lastError: null,
      updatedAt: now(),
    };

    await this.safePersist(() =>
      this.persistence.createRouteSession?.({
        route,
        mode,
        requestId: this.state.requestId,
        providerId: this.state.providerId,
      }),
    );

    this.emit("started", null);
    return this.state;
  }

  stop(mode: BerriesLiveNavigationMode = "completed") {
    this.engine.stopNavigation();
    this.state = {
      ...this.state,
      mode,
      isNavigating: false,
      isRerouting: false,
      offRouteSince: null,
      updatedAt: now(),
    };
    this.emit("stopped", this.state.lastUpdate);
  }

  async updatePosition(input: BerriesLiveNavigationGpsInput): Promise<BerriesEngineUpdateResult> {
    const gps = cleanGps(input);

    if (!validPoint(gps)) {
      throw new Error("BerriesLiveNavigationSession.updatePosition received invalid GPS point.");
    }

    let update: BerriesEngineUpdateResult;

    try {
      update = this.engine.updateNavigation(gps);
    } catch (error: any) {
      this.state = { ...this.state, lastError: error?.message || "Navigation update failed" };
      this.emit("error", null);
      throw error;
    }

    const nextState: BerriesLiveNavigationSessionState = {
      ...this.state,
      route: update.snapshot.route || this.engine.getRoute(),
      destination: update.snapshot.route?.destination || this.state.destination,
      lastGps: gps,
      lastUpdate: update,
      isNavigating: update.snapshot.isNavigating,
      lastError: null,
      updatedAt: now(),
    };

    const offRoute = update.snapshot.rerouteNeeded || update.snapshot.isOffRoute;
    const currentTime = now();

    if (offRoute) {
      nextState.offRouteSince = nextState.offRouteSince ?? currentTime;
    } else {
      nextState.offRouteSince = null;
    }

    this.state = nextState;
    this.emit(offRoute ? "off_route" : "position", update);

    await this.persistTick(update, gps);

    if (this.shouldStartReroute(update)) {
      const rerouted = await this.performSilentReroute(gps, update);
      if (rerouted) return rerouted;
    }

    if (
      update.snapshot.distanceToDestinationMeters !== null &&
      update.snapshot.distanceToDestinationMeters <= ARRIVAL_METERS &&
      this.state.mode !== "arrived"
    ) {
      this.state = { ...this.state, mode: "arrived", updatedAt: now() };
      this.emit("arrived", update);
    }

    return update;
  }

  recenter() {
    this.engine.recenter();
  }

  onUserGesture() {
    this.engine.onUserGesture();
  }

  toggleCompass() {
    this.engine.toggleCompass();
  }

  private shouldStartReroute(update: BerriesEngineUpdateResult) {
    if (!this.state.isNavigating || !this.state.destination || !this.state.offRouteSince) return false;
    if (this.state.isRerouting || this.rerouteLock) return false;
    const currentTime = now();
    if (currentTime - this.state.offRouteSince < this.options.offRouteConfirmMs) return false;
    if (currentTime - this.state.lastRerouteAt < this.options.rerouteCooldownMs) return false;
    return update.snapshot.rerouteNeeded || update.snapshot.isOffRoute;
  }

  private async performSilentReroute(
    gps: BerriesLiveNavigationGpsInput,
    update: BerriesEngineUpdateResult,
  ) {
    if (!this.state.destination) return null;

    const origin =
      update.anchor?.markerPosition ||
      update.motion?.position ||
      { latitude: gps.latitude, longitude: gps.longitude };

    this.state = {
      ...this.state,
      isRerouting: true,
      mode: "rerouting",
      lastRerouteAt: now(),
      updatedAt: now(),
    };
    this.emit("reroute_started", update);

    this.rerouteLock = (async () => {
      try {
        const newRoute = await this.engine.reroute(origin, this.state.destination!);
        this.state = {
          ...this.state,
          route: newRoute,
          routeChoices: this.engine.getRouteChoices(newRoute),
          isNavigating: true,
          isRerouting: false,
          offRouteSince: null,
          mode: "to_dropoff",
          updatedAt: now(),
        };

        const reroutedUpdate = this.engine.updateNavigation(gps);
        this.state = {
          ...this.state,
          lastUpdate: reroutedUpdate,
          route: reroutedUpdate.snapshot.route || newRoute,
          updatedAt: now(),
        };

        await this.safePersist(() =>
          this.persistence.createRouteSession?.({
            route: newRoute,
            mode: "rerouting",
            requestId: this.state.requestId,
            providerId: this.state.providerId,
          }),
        );

        this.emit("reroute_completed", reroutedUpdate);
        return reroutedUpdate;
      } catch (error: any) {
        this.state = {
          ...this.state,
          isRerouting: false,
          lastError: error?.message || "Silent reroute failed",
          updatedAt: now(),
        };
        this.emit("reroute_failed", update);
        return null;
      } finally {
        this.rerouteLock = null;
      }
    })();

    return this.rerouteLock;
  }

  private async persistTick(update: BerriesEngineUpdateResult, gps: BerriesLiveNavigationGpsInput) {
    const currentTime = now();
    const point = update.anchor?.markerPosition || update.motion?.position || gps;
    const heading = update.anchor?.heading ?? update.motion?.heading ?? gps.heading ?? 0;
    const speedMps = update.anchor?.speedMps ?? update.motion?.speed ?? gps.speed ?? 0;

    if (currentTime - this.lastLivePositionPersistAt >= this.options.livePositionPersistMs) {
      this.lastLivePositionPersistAt = currentTime;
      await this.safePersist(() =>
        this.persistence.saveLivePosition?.({
          point,
          heading,
          speedMps,
          accuracy: gps.accuracy ?? null,
          requestId: this.state.requestId,
          providerId: this.state.providerId,
          source: gps.source || "gps",
        }),
      );
    }

    if (
      update.snapshot.isNavigating &&
      currentTime - this.lastRouteProgressPersistAt >= this.options.routeProgressPersistMs
    ) {
      this.lastRouteProgressPersistAt = currentTime;
      await this.safePersist(() =>
        this.persistence.saveRouteProgress?.({
          route: update.snapshot.route,
          update,
          requestId: this.state.requestId,
          providerId: this.state.providerId,
        }),
      );
      this.emit("progress", update);
    }
  }

  private async safePersist(fn: () => Promise<unknown> | unknown) {
    try {
      await fn();
    } catch {
      // Never freeze navigation because Supabase/network persistence failed.
    }
  }

  private emit(event: BerriesLiveNavigationSessionEvent, update: BerriesEngineUpdateResult | null) {
    const state = this.getState();
    setTimeout(() => {
      this.listeners.forEach((listener) => listener({ event, state, update }));
    }, 0);
  }
}

export default BerriesLiveNavigationSession;
