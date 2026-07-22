// src/BerriesNavigation/BerriesNavigationEngine.ts
// BERRIES NAVIGATION ENGINE - GOOGLE CAMERA INTEGRATED (FINAL TYPESCRIPT FIX)

import {
  BerriesCameraControlEngine,
  BerriesCameraControlInput,
  BerriesCameraControlOutput,
} from "./BerriesCameraControlEngine";
import { BerriesCarAnchorEngine, BerriesCarAnchorOutput } from "./BerriesCarAnchorEngine";
import { BerriesInstructionEngine } from "./BerriesInstructionEngine";
import { BerriesMotionEngine, BerriesMotionOutput } from "./BerriesMotionEngine";
import { BerriesNavigationControlsEngine } from "./BerriesNavigationControlsEngine";
import { BerriesRouteRenderer } from "./BerriesRouteRenderer";
import { BerriesSignEngine } from "./BerriesSignEngine";
import {
  BerriesCameraSuggestion,
  BerriesGpsPosition,
  BerriesLatLng,
  BerriesIdleNavigationState,
  BerriesManeuverPrediction,
  BerriesNavigationDisplayMode,
  BerriesNavigationSnapshot,
  BerriesRoadSignType,
  BerriesRoute,
  BerriesRouteAlternative,
  BerriesVehicleMarker,
} from "./NavigationTypes";
import { RouteEngine } from "./RouteEngine";
import { BerriesETAEngine } from "./BerriesETAEngine";

const STEP_ADVANCE_METERS = 30;
const ARRIVAL_METERS = 70;
const REROUTE_COOLDOWN_MS = 3000;
const IDLE_AFTER_MS = 60_000;
const IDLE_MIN_TRIP_METERS = 8000;
const IDLE_MIN_TRIP_SECONDS = 20 * 60;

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

function emptyCamera(position: BerriesLatLng): BerriesCameraSuggestion {
  return {
    mode: "follow",
    center: position,
    heading: 0,
    pitch: 58,
    zoom: 16.55,
    durationMs: 850,
  };
}

export type BerriesEngineUpdateResult = {
  snapshot: BerriesNavigationSnapshot;
  motion: BerriesMotionOutput;
  anchor: BerriesCarAnchorOutput;
  camera: BerriesCameraControlOutput;
  rerouteJustHappened?: boolean;
};

export class BerriesNavigationEngine {
  private routeBuilder = new RouteEngine();
  private etaEngine = new BerriesETAEngine();

  motion = new BerriesMotionEngine();
  carAnchor = new BerriesCarAnchorEngine();
  cameraControl = new BerriesCameraControlEngine();
  controls = new BerriesNavigationControlsEngine();
  routeRenderer = new BerriesRouteRenderer();
  instruction = new BerriesInstructionEngine();
  sign = new BerriesSignEngine();

  private route: BerriesRoute | null = null;
  private navigating = false;
  private currentStepIndex = 0;
  private voiceEnabled = true;
  private lastUpdate: BerriesEngineUpdateResult | null = null;
  private lastRerouteAt = 0;
  private lastRerouteReason: string | null = null;
  private lastUserInteractionAt = Date.now();
  private idleNavigationEnabled = true;

  camera = {
    startFollowing: () => {
      this.cameraControl.recenter();
      this.controls.recenter();
    },
    stopFollowing: () => {
      this.cameraControl.setFreeMode();
      this.controls.onUserGesture();
    },
    recenter: () => {
      this.cameraControl.recenter();
      this.controls.recenter();
    },
    onUserGesture: () => {
      this.lastUserInteractionAt = Date.now();
      this.cameraControl.onUserGesture();
      this.controls.onUserGesture();
    },
    toggleCompass: () => {
      this.cameraControl.toggleCompass();
      this.controls.toggleCompass();
    },
    toggleOverview: () => {
      this.cameraControl.toggleOverview();
      this.controls.toggleOverview();
    },
    zoomIn: () => this.cameraControl.zoomIn(),
    zoomOut: () => this.cameraControl.zoomOut(),
    getDriverCamera: (
      position: BerriesGpsPosition | BerriesLatLng,
      distanceToTurn?: number | null,
      distanceToDestination?: number | null,
    ) => this.getDriverCamera(position, distanceToTurn, distanceToDestination),
    getPassengerCamera: (position: BerriesGpsPosition | BerriesLatLng) =>
      this.getPassengerCamera(position),
    getOverviewCamera: (position: BerriesGpsPosition | BerriesLatLng) =>
      this.getOverviewCamera(position),
  };

  navigation = {
    start: async (route: BerriesRoute, options?: { voiceEnabled?: boolean; silent?: boolean; idleNavigationEnabled?: boolean }) =>
      this.startNavigation(route, options),
    stop: () => this.stopNavigation(),
    update: (position: BerriesGpsPosition | BerriesLatLng) => this.getSnapshot(position),
    isNavigating: () => this.isNavigating(),
    setIdleNavigationEnabled: (enabled: boolean) => this.setIdleNavigationEnabled(enabled),
  };

  async initialize() {
    this.resetRuntime();
    return true;
  }

  resetRuntime() {
    this.motion.reset();
    this.carAnchor.reset();
    this.cameraControl.reset();
    this.controls.reset();
    this.currentStepIndex = 0;
    this.lastUpdate = null;
    this.lastRerouteAt = 0;
    this.lastRerouteReason = null;
    this.lastUserInteractionAt = Date.now();
  }

  async buildRoute(origin: BerriesLatLng, destination: BerriesLatLng) {
    return this.routeBuilder.buildRoute(origin, destination, { alternatives: true });
  }

  async buildRouteChoices(origin: BerriesLatLng, destination: BerriesLatLng): Promise<BerriesRouteAlternative[]> {
    const route = await this.buildRoute(origin, destination);
    return this.routeBuilder.getRouteChoices(route);
  }

  getRouteChoices(route: BerriesRoute | null = this.route): BerriesRouteAlternative[] {
    return this.routeBuilder.getRouteChoices(route);
  }

  selectRouteAlternative(alternativeId: string) {
    if (!this.route) return null;
    this.route = this.routeBuilder.selectRouteAlternative(this.route, alternativeId);
    this.currentStepIndex = 0;
    this.lastUpdate = null;
    this.motion.reset();
    this.carAnchor.reset();
    return this.route;
  }

  async reroute(origin: BerriesLatLng, destination: BerriesLatLng) {
    const route = await this.routeBuilder.reroute(origin, destination, { alternatives: true });
    this.route = route;
    this.currentStepIndex = 0;
    this.lastUpdate = null;
    this.motion.reset();
    this.carAnchor.reset();
    this.cameraControl.recenter();
    this.controls.recenter();
    this.navigating = true;
    this.lastRerouteAt = Date.now();
    return route;
  }

  async startNavigation(route: BerriesRoute, options?: { voiceEnabled?: boolean; silent?: boolean; idleNavigationEnabled?: boolean }) {
    this.route = route;
    this.navigating = true;
    this.voiceEnabled = options?.voiceEnabled !== false;
    this.idleNavigationEnabled = options?.idleNavigationEnabled !== false;
    this.lastUserInteractionAt = Date.now();
    this.currentStepIndex = 0;
    this.lastUpdate = null;
    this.motion.reset();
    this.carAnchor.reset();
    this.cameraControl.recenter();
    this.controls.recenter();
    return this.getSnapshot(route.origin);
  }

  async start(route: BerriesRoute, options?: { voiceEnabled?: boolean; silent?: boolean; idleNavigationEnabled?: boolean }) {
    return this.startNavigation(route, options);
  }

  stopNavigation() {
    this.navigating = false;
    this.lastUpdate = null;
    this.motion.reset();
    this.carAnchor.reset();
    this.cameraControl.setFreeMode();
    this.controls.onUserGesture();
  }

  stop() {
    this.stopNavigation();
  }

  isNavigating() {
    return this.navigating;
  }

  setIdleNavigationEnabled(enabled: boolean) {
    this.idleNavigationEnabled = enabled;
    this.lastUserInteractionAt = Date.now();
  }

  setRoute(route: BerriesRoute | null) {
    this.route = route;
    this.currentStepIndex = 0;
    this.lastUpdate = null;
  }

  getRoute() {
    return this.route;
  }

  onUserGesture() {
    this.lastUserInteractionAt = Date.now();
    this.cameraControl.onUserGesture();
    return this.controls.onUserGesture();
  }

  recenter() {
    this.cameraControl.recenter();
    return this.controls.recenter();
  }

  toggleCompass() {
    this.cameraControl.toggleCompass();
    return this.controls.toggleCompass();
  }

  toggleOverview() {
    this.cameraControl.toggleOverview();
    return this.controls.toggleOverview();
  }

  shouldAnimateCamera(minimumIntervalMs = 650) {
    const control = this.controls.getState();
    return control.shouldFollowCamera && this.cameraControl.shouldAnimateCamera(minimumIntervalMs);
  }

  shouldReroute(position: BerriesGpsPosition | BerriesLatLng, route: BerriesRoute | null = this.route) {
    const point = cleanPosition(position);
    if (this.lastUpdate?.anchor?.shouldReroute) return true;
    if (this.lastUpdate?.motion?.shouldReroute) return true;
    return this.routeBuilder.shouldReroute(point, route);
  }

  isNearDestination(position: BerriesGpsPosition | BerriesLatLng, destination: BerriesLatLng) {
    return this.routeBuilder.isNearDestination(cleanPosition(position), destination);
  }

  getDriverCamera(
    position: BerriesGpsPosition | BerriesLatLng,
    distanceToTurn?: number | null,
    distanceToDestination?: number | null,
  ) {
    const point = cleanPosition(position);
    return this.cameraControl.getCamera({
      position: point,
      heading: point.heading,
      speedMps: point.speed,
      isNavigating: this.navigating,
      distanceToNextManeuverMeters: distanceToTurn ?? null,
      distanceToDestinationMeters: distanceToDestination ?? null,
      routeCoords: this.route?.remainingCoords || this.route?.coords || [],
    });
  }

  getPassengerCamera(position: BerriesGpsPosition | BerriesLatLng) {
    const point = cleanPosition(position);
    return this.cameraControl.getCamera({
      position: point,
      heading: 0,
      speedMps: 0,
      isNavigating: false,
      routeCoords: this.route?.coords || [],
    });
  }

  getOverviewCamera(position: BerriesGpsPosition | BerriesLatLng) {
    const point = cleanPosition(position);
    this.cameraControl.setOverviewMode();
    this.controls.setOverview();
    return this.cameraControl.getCamera({
      position: point,
      heading: 0,
      speedMps: 0,
      isNavigating: this.navigating,
      routeCoords: this.route?.remainingCoords || this.route?.coords || [],
    });
  }

  update(position: BerriesGpsPosition | BerriesLatLng) {
    return this.updateNavigation(position);
  }

  // --- FIXED: This method now only calls updateNavigation ONCE ---
  async updateAndMaybeReroute(position: BerriesGpsPosition | BerriesLatLng): Promise<BerriesEngineUpdateResult> {
    // 1. Run the update ONCE
    const result = this.updateNavigation(position);

    // 2. If no route, no navigation, or no reroute needed, return immediately
    if (!this.route || !this.navigating || !result.snapshot.rerouteNeeded) {
      return result;
    }

    // 3. Check cooldown
    const now = Date.now();
    if (now - this.lastRerouteAt < REROUTE_COOLDOWN_MS) {
      return result;
    }

    // 4. Reroute
    const origin = result.anchor?.markerPosition || result.motion?.position || cleanPosition(position);
    const destination = this.route.destination;
    this.lastRerouteReason = result.snapshot.rerouteReason || "off_route";

    const newRoute = await this.routeBuilder.reroute(origin, destination, { alternatives: true });
    this.route = newRoute;
    this.currentStepIndex = 0;
    this.lastUpdate = null;
    this.motion.reset();
    this.carAnchor.reset();
    this.cameraControl.recenter();
    this.controls.recenter();
    this.lastRerouteAt = now;

    // ✅ FIXED: Pass rerouteJustHappened as a separate argument
    return this.updateNavigation(
      {
        ...cleanPosition(position),
        latitude: origin.latitude,
        longitude: origin.longitude,
      },
      true // rerouteJustHappened
    );
  }

  // ✅ FIXED: Accept rerouteJustHappened as a separate boolean argument
  updateNavigation(
    position: BerriesGpsPosition | BerriesLatLng,
    rerouteJustHappened: boolean = false
  ): BerriesEngineUpdateResult {
    const gps = cleanPosition(position);
    const routeCoords = this.route?.remainingCoords?.length
      ? this.route.remainingCoords
      : this.route?.coords || [];

    const target = this.route?.destination || null;

    const motion = this.motion.update({
      rawPosition: gps,
      routeCoords,
      target,
      isNavigating: this.navigating,
      forceSnap: this.navigating,
    });

    const anchor = this.carAnchor.update({
      rawPosition: gps,
      route: this.route,
      routeCoords,
      target,
      isNavigating: this.navigating,
      forceSnap: this.navigating,
      previousHeading: this.lastUpdate?.anchor?.heading ?? motion.heading,
    });

    // --- FIXED: Explicitly trigger reroute if anchors say so ---
    if (this.navigating && this.route && (anchor.shouldReroute || motion.shouldReroute)) {
      // We don't await here to avoid blocking the UI thread.
      // The outer updateAndMaybeReroute will handle the actual async reroute.
      this.lastRerouteReason = anchor.rerouteReason || motion.rerouteReason || "off_route";
    }

    const snapshot = this.buildSnapshot(gps, motion, anchor);

    // Get the current step to extract maneuver text for Google Swing
    const currentStep = this.route?.steps?.[this.currentStepIndex] || null;
    const nextManeuverText = currentStep?.instruction || currentStep?.maneuver || null;

    // Build Camera Input with new Google fields
    const cameraInput: BerriesCameraControlInput = {
      position: anchor.cameraAnchorPosition || anchor.markerPosition || motion.position || gps,
      heading: anchor.heading || motion.heading || gps.heading || 0,
      speedMps: anchor.speedMps || motion.speed || gps.speed || 0,
      isNavigating: this.navigating,
      distanceToNextManeuverMeters: snapshot.distanceToStepMeters,
      distanceToDestinationMeters: snapshot.distanceToDestinationMeters,
      routeCoords: snapshot.remainingRouteCoords?.length ? snapshot.remainingRouteCoords : this.route?.coords || [],
      nextManeuverText: nextManeuverText,
      rerouteJustHappened: rerouteJustHappened, // ✅ Now typed correctly
    };

    const camera = this.cameraControl.getCamera(cameraInput);

    const result: BerriesEngineUpdateResult = {
      snapshot: {
        ...snapshot,
        cameraSuggestion: {
          mode: camera.mode === "free" ? "manual" : camera.mode,
          center: camera.center,
          heading: camera.heading,
          pitch: camera.pitch,
          zoom: camera.zoom,
          durationMs: camera.durationMs,
        },
      },
      motion,
      anchor,
      camera,
    };

    this.lastUpdate = result;
    return result;
  }

  getSnapshot(position: BerriesGpsPosition | BerriesLatLng): BerriesNavigationSnapshot {
    return this.updateNavigation(position).snapshot;
  }

  getLastUpdate() {
    return this.lastUpdate;
  }

  getVehicleMarker(fallbackPosition?: BerriesGpsPosition | BerriesLatLng | null): BerriesVehicleMarker | null {
    const lastAnchor = this.lastUpdate?.anchor;
    const fallback = fallbackPosition
      ? { latitude: fallbackPosition.latitude, longitude: fallbackPosition.longitude }
      : null;
    const coordinate = lastAnchor?.markerPosition || fallback;
    if (!coordinate) return null;

    return {
      mode: this.navigating ? "navigation" : "parked",
      coordinate,
      heading: this.navigating ? lastAnchor?.heading || 0 : 0,
      anchor: { x: 0.5, y: 0.5 },
      imageKey: this.navigating ? "navigation_suv" : "parked_suv",
      visible: true,
    };
  }

  private buildSnapshot(
    position: BerriesGpsPosition,
    motion: BerriesMotionOutput,
    anchor: BerriesCarAnchorOutput,
  ): BerriesNavigationSnapshot {
    if (!this.route) return this.emptySnapshot(position);

    const stepIndex = this.getCurrentStepIndex(position, anchor);
    this.currentStepIndex = stepIndex;

    let currentStep = this.route.steps?.[this.currentStepIndex] || this.route.steps?.[0] || null;

    let distanceToStepMeters = currentStep
      ? this.routeBuilder.distanceMeters(anchor.markerPosition || position, currentStep.endLocation)
      : null;

    if (
      currentStep &&
      distanceToStepMeters !== null &&
      distanceToStepMeters < STEP_ADVANCE_METERS &&
      this.currentStepIndex < this.route.steps.length - 1
    ) {
      this.currentStepIndex += 1;
      currentStep = this.route.steps[this.currentStepIndex] || currentStep;
      distanceToStepMeters = currentStep
        ? this.routeBuilder.distanceMeters(anchor.markerPosition || position, currentStep.endLocation)
        : null;
    }

    const nextStep = this.route.steps?.[this.currentStepIndex + 1] || null;

    const remainingDistanceMetersRaw = this.routeBuilder.distanceToDestination(
      anchor.markerPosition || motion.position || position,
      this.route,
    );

    const safeRemainingDistanceMeters = remainingDistanceMetersRaw ?? 999999;

    const eta = this.etaEngine.estimate({
      route: this.route,
      remainingDistanceMeters: safeRemainingDistanceMeters,
      currentSpeedMps: anchor.speedMps || motion.speed || position.speed || 0,
      trafficLevel: currentStep?.trafficLevel || this.route.trafficLevel || "unknown",
      activeStepIndex: this.currentStepIndex,
    });

    const remainingDurationSeconds = eta.remainingSeconds;

    const remainingRouteCoords = anchor.remainingRouteCoords?.length
      ? anchor.remainingRouteCoords
      : motion.remainingRouteCoords?.length
        ? motion.remainingRouteCoords
        : this.routeBuilder.getRemainingRouteCoords(this.route, anchor.markerPosition || position);

    const traveledRouteCoords = anchor.traveledRouteCoords?.length
      ? anchor.traveledRouteCoords
      : motion.traveledRouteCoords?.length
        ? motion.traveledRouteCoords
        : this.routeBuilder.getTraveledRouteCoords(this.route, anchor.markerPosition || position);

    this.route = {
      ...this.route,
      remainingCoords: remainingRouteCoords,
      traveledCoords: traveledRouteCoords,
    };

    const instructionCard = this.instruction.getCard({
      snapshot: {
        currentStep,
        nextStep,
        stepIndex: this.currentStepIndex,
        distanceToNextManeuverMeters: distanceToStepMeters,
      },
      route: this.route,
      currentPoint: anchor.markerPosition || position,
      targetPoint: currentStep?.endLocation || this.route.destination,
      fallbackPlaceName: currentStep?.roadName || currentStep?.roadNameEnglish || "Route",
      heading: anchor.heading || motion.heading || position.heading,
    });

    const isOffRoute = anchor.offRouteMeters > 55 || motion.offRouteMeters > 55;

    const rerouteNeeded =
      anchor.shouldReroute ||
      motion.shouldReroute ||
      this.routeBuilder.shouldReroute(position, this.route);

    const destinationAhead = safeRemainingDistanceMeters < ARRIVAL_METERS;
    const currentInstruction = this.buildManeuverPrediction({
      step: currentStep,
      stepIndex: this.currentStepIndex,
      distanceMeters: distanceToStepMeters,
      destinationAhead,
    });
    const nextInstruction = this.buildManeuverPrediction({
      step: nextStep,
      stepIndex: this.currentStepIndex + 1,
      distanceMeters: nextStep ? this.routeBuilder.distanceMeters(currentStep?.endLocation || position, nextStep.endLocation) : null,
      destinationAhead: false,
    });
    const idleNavigation = this.buildIdleNavigationState({
      remainingDistanceMeters: safeRemainingDistanceMeters,
      remainingDurationSeconds,
      distanceToStepMeters,
      currentInstruction,
      nextInstruction,
      destinationAhead,
      isOffRoute,
    });
    const displayMode = idleNavigation.displayMode;

    return {
      isNavigating: this.navigating,
      route: {
        ...this.route,
        remainingCoords: remainingRouteCoords,
        traveledCoords: traveledRouteCoords,
      },
      currentStep,
      nextStep,
      currentStepIndex: this.currentStepIndex,
      maneuverIcon: destinationAhead
        ? "arrive"
        : currentStep?.maneuverIcon || instructionCard.sign || "straight",
      maneuver: destinationAhead
        ? "arrive"
        : currentStep?.maneuver || instructionCard.sign || null,
      roadSign: currentStep?.roadSign || null,
      laneText: currentStep?.laneGuidance?.laneText || instructionCard.laneText || "Stay in lane",
      laneGuidance: currentStep?.lanes || instructionCard.laneIcons || [],
      distanceToStepMeters,
      distanceToNextStepMeters: distanceToStepMeters,
      distanceToDestinationMeters: safeRemainingDistanceMeters,
      remainingDistanceMeters: safeRemainingDistanceMeters,
      remainingDurationSeconds,
      instruction: destinationAhead ? "Destination ahead" : instructionCard.primaryText,
      cleanInstruction: destinationAhead ? "Destination ahead" : instructionCard.primaryText,
      spokenInstruction: destinationAhead ? "Destination ahead" : instructionCard.voiceText,
      remainingRouteCoords,
      traveledRouteCoords,
      isOffRoute,
      rerouteNeeded,
      rerouteReason: rerouteNeeded
        ? (anchor.rerouteReason === "passed_target" ? "missed_turn" : anchor.rerouteReason) ||
          (motion.rerouteReason === "passed_target" ? "missed_turn" : motion.rerouteReason) ||
          "off_route"
        : null,
      trafficLevel: currentStep?.trafficLevel || this.route.trafficLevel || "unknown",
      alerts: [...(this.route.alerts || []), ...(currentStep?.alerts || [])],
      currentInstruction,
      nextInstruction,
      idleNavigation,
      displayMode,
      cameraSuggestion: null,
      voicePrompt: null,
      etaConfidence: eta.confidence,
      etaReason: eta.reason,
      offRouteMeters: Math.min(anchor.offRouteMeters, motion.offRouteMeters),
      snapped: anchor.snapped || motion.snapped,
      routeProgress: anchor.routeProgress || motion.routeProgress,
    };
  }

  private getCurrentStepIndex(position: BerriesGpsPosition, anchor: BerriesCarAnchorOutput) {
    if (!this.route?.steps?.length) return 0;

    const routeIndex = Math.max(0, anchor.routeIndex || 0);
    let bestIndex = this.currentStepIndex;
    let bestDistance = Number.MAX_SAFE_INTEGER;

    const searchStart = Math.max(0, this.currentStepIndex - 1);
    const searchEnd = Math.min(this.route.steps.length - 1, this.currentStepIndex + 4);

    for (let i = searchStart; i <= searchEnd; i += 1) {
      const step = this.route.steps[i];
      const points = step.polyline?.length ? step.polyline : [step.startLocation, step.endLocation];

      for (const point of points) {
        const distance = this.routeBuilder.distanceMeters(anchor.markerPosition || position, point);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = i;
        }
      }
    }

    return Math.max(this.currentStepIndex, bestIndex, routeIndex >= 0 ? this.currentStepIndex : 0);
  }

  private buildManeuverPrediction(input: {
    step: BerriesRoute["steps"][number] | null;
    stepIndex: number;
    distanceMeters: number | null;
    destinationAhead: boolean;
  }): BerriesManeuverPrediction | null {
    const { step, stepIndex, destinationAhead } = input;
    if (!step && !destinationAhead) return null;

    const roadSign = step?.roadSign || null;
    const type = destinationAhead
      ? "arrive"
      : ((step?.maneuverType || roadSign?.type || step?.maneuverIcon || "straight") as BerriesRoadSignType);

    const distanceMeters = input.distanceMeters;
    const distanceText = this.formatDistanceText(distanceMeters);
    const roadName = step?.roadName || step?.roadNameEnglish || null;
    const roadShield = step?.roadShield || this.extractRoadShield(roadName || step?.instruction || "");
    const instruction = destinationAhead
      ? "Destination ahead"
      : step?.cleanInstruction || step?.instruction || roadSign?.label || "Continue";

    const crucial = destinationAhead || step?.isCrucialManeuver === true || this.isCrucialManeuver(type);
    const minor = step?.isMinorManeuver === true || !crucial;

    return {
      stepIndex,
      maneuverType: type,
      maneuverIcon: String(step?.maneuverIcon || type),
      instruction,
      roadName,
      roadShield,
      distanceMeters,
      distanceText,
      urgency: this.getManeuverUrgency(type, distanceMeters, destinationAhead),
      laneText: step?.laneGuidance?.laneText || "Stay in lane",
      lanes: step?.laneModels || [],
      isCrucial: crucial,
      isMinor: minor,
    };
  }

  private buildIdleNavigationState(input: {
    remainingDistanceMeters: number;
    remainingDurationSeconds: number;
    distanceToStepMeters: number | null;
    currentInstruction: BerriesManeuverPrediction | null;
    nextInstruction: BerriesManeuverPrediction | null;
    destinationAhead: boolean;
    isOffRoute: boolean;
  }): BerriesIdleNavigationState {
    const longTrip =
      input.remainingDistanceMeters >= IDLE_MIN_TRIP_METERS ||
      input.remainingDurationSeconds >= IDLE_MIN_TRIP_SECONDS;
    const idleLongEnough = Date.now() - this.lastUserInteractionAt >= IDLE_AFTER_MS;
    const crucialSoon =
      !!input.currentInstruction?.isCrucial &&
      Number(input.distanceToStepMeters ?? Number.MAX_SAFE_INTEGER) <= 500;
    const arrivalSoon = input.destinationAhead || input.remainingDistanceMeters <= 2000 || input.remainingDurationSeconds <= 180;

    let displayMode: BerriesNavigationDisplayMode = "normal";
    let reason = "normal navigation";

    if (input.isOffRoute) {
      displayMode = "off_route";
      reason = "off route";
    } else if (arrivalSoon) {
      displayMode = "arrival";
      reason = "near destination";
    } else if (this.idleNavigationEnabled && longTrip && idleLongEnough && crucialSoon) {
      displayMode = "idle_minimap";
      reason = "important maneuver soon";
    } else if (this.idleNavigationEnabled && longTrip && idleLongEnough) {
      displayMode = "idle_cruise";
      reason = "long straight section";
    }

    const active = displayMode === "idle_cruise" || displayMode === "idle_minimap";
    const title =
      displayMode === "off_route"
        ? "Recalculating route"
        : input.currentInstruction?.instruction || "Continue";

    return {
      enabled: this.idleNavigationEnabled,
      eligible: longTrip,
      active,
      displayMode,
      reason,
      showMinimap: displayMode === "idle_minimap",
      dimMap: active,
      blackScreen: displayMode === "idle_cruise",
      title,
      subtitle: input.currentInstruction?.roadName || input.currentInstruction?.roadShield || "Route",
      distanceText: input.currentInstruction?.distanceText || this.formatDistanceText(input.distanceToStepMeters),
      etaText: this.formatDurationText(input.remainingDurationSeconds),
      remainingText: this.formatDistanceText(input.remainingDistanceMeters),
      nextWakeUpMeters: crucialSoon ? input.distanceToStepMeters : null,
      nextWakeUpSeconds: null,
    };
  }

  private getManeuverUrgency(type: BerriesRoadSignType, distanceMeters?: number | null, arrival = false) {
    if (arrival || type === "arrive") return "arrival";
    const meters = Number(distanceMeters);
    if (!Number.isFinite(meters)) return "none";
    if (meters <= 80) return "now";
    if (meters <= 500) return "soon";
    return "far";
  }

  private isCrucialManeuver(type: BerriesRoadSignType) {
    return !["straight", "slight_left", "slight_right", "unknown"].includes(type);
  }

  private formatDistanceText(meters?: number | null) {
    const value = Number(meters);
    if (!Number.isFinite(value) || value < 0) return "";
    if (value < 1000) return `${Math.max(5, Math.round(value / 5) * 5)} m`;
    const km = value / 1000;
    return `${km.toFixed(km < 10 ? 1 : 0)} km`;
  }

  private formatDurationText(seconds?: number | null) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return "";
    const minutes = Math.max(1, Math.round(value / 60));
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
  }

  private extractRoadShield(value?: string | null) {
    const text = String(value || "").trim();
    if (!text) return null;
    const taiwan = text.match(/(?:國道|国道|省道|台|臺|快速道路)\s*([0-9]{1,3}[甲乙丙丁]?)\s*(?:號|号)?/i);
    if (taiwan?.[0]) return taiwan[0].replace(/\s+/g, "");
    const western = text.match(/\b(?:I|US|A|M|N|R|E|T|SR|Hwy|Highway|Route)\s*-?\s*([0-9]{1,4}[A-Z]?)\b/i);
    if (western?.[0]) return western[0].replace(/\s+/g, " ");
    return null;
  }

  private emptySnapshot(position?: BerriesGpsPosition | BerriesLatLng): BerriesNavigationSnapshot {
    const fallback = position
      ? { latitude: position.latitude, longitude: position.longitude }
      : { latitude: 0, longitude: 0 };

    return {
      isNavigating: false,
      route: null,
      currentStep: null,
      nextStep: null,
      currentStepIndex: 0,
      maneuverIcon: "straight",
      maneuver: null,
      roadSign: null,
      laneText: "",
      laneGuidance: [],
      distanceToStepMeters: null,
      distanceToNextStepMeters: null,
      distanceToDestinationMeters: null,
      remainingDistanceMeters: 0,
      remainingDurationSeconds: 0,
      instruction: "",
      cleanInstruction: "",
      spokenInstruction: "",
      remainingRouteCoords: [],
      traveledRouteCoords: [],
      isOffRoute: false,
      rerouteNeeded: false,
      rerouteReason: null,
      trafficLevel: "unknown",
      alerts: [],
      cameraSuggestion: emptyCamera(fallback),
      voicePrompt: null,
      etaConfidence: "low",
      etaReason: "no active route",
      offRouteMeters: 0,
      snapped: false,
      routeProgress: 0,
      currentInstruction: null,
      nextInstruction: null,
      idleNavigation: null,
      displayMode: "normal",
    };
  }
}

export default BerriesNavigationEngine;