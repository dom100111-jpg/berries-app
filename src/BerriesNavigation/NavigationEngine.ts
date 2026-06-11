// src/BerriesNavigation/NavigationEngine.ts

import {
  BerriesGpsPosition,
  BerriesNavigationSnapshot,
  BerriesRoute,
  BerriesRouteStep,
} from "./NavigationTypes";
import { RouteEngine } from "./RouteEngine";
import { VoiceEngine } from "./VoiceEngine";
import { LaneGuidanceEngine } from "./LaneGuidanceEngine";

export class NavigationEngine {
  private routeEngine: RouteEngine;
  private voice: VoiceEngine;
  private lane: LaneGuidanceEngine;

  private route: BerriesRoute | null = null;
  private currentStepIndex = 0;
  private navigating = false;
  private voiceEnabled = true;
  private lastVoiceDistanceKey = "";

  constructor(routeEngine: RouteEngine, voice: VoiceEngine, lane: LaneGuidanceEngine) {
    this.routeEngine = routeEngine;
    this.voice = voice;
    this.lane = lane;
  }

  async start(route: BerriesRoute, options?: { voiceEnabled?: boolean }) {
    this.route = route;
    this.currentStepIndex = 0;
    this.navigating = true;
    this.voiceEnabled = options?.voiceEnabled !== false;
    this.lastVoiceDistanceKey = "";

    this.voice.reset();

    if (this.voiceEnabled) {
      await this.voice.speak("Navigation started", "navigation-started");
    }
  }

  stop() {
    this.navigating = false;
    this.voice.stop();
  }

  isNavigating() {
    return this.navigating;
  }

  update(position: BerriesGpsPosition): BerriesNavigationSnapshot {
    if (!this.route) return this.emptySnapshot();

    const bestStep = this.getBestStep(position);
    if (bestStep) this.currentStepIndex = bestStep.index;

    let step = this.getCurrentStep();

    const distanceToStepMeters = step
      ? this.routeEngine.distanceMeters(position, step.endLocation)
      : null;

    if (
      step &&
      distanceToStepMeters !== null &&
      distanceToStepMeters < 15 &&
      this.currentStepIndex < this.route.steps.length - 1
    ) {
      this.currentStepIndex += 1;
      step = this.getCurrentStep();
    }

    const nextStep = this.getNextStep();

    const distanceToDestinationMeters =
      this.routeEngine.distanceToDestination(position, this.route) || 0;

    const remainingRouteCoords = this.routeEngine.getRemainingRouteCoords(
      this.route,
      position
    );

    const traveledRouteCoords = this.routeEngine.getTraveledRouteCoords(
      this.route,
      position
    );

    const isOffRoute = this.routeEngine.isOffRoute(position, this.route);
    const rerouteNeeded = this.routeEngine.shouldReroute(position, this.route);

    const remainingDurationSeconds =
      this.route.distanceMeters > 0
        ? Math.max(
            0,
            Math.round(
              this.route.durationSeconds *
                (distanceToDestinationMeters / this.route.distanceMeters)
            )
          )
        : this.route.durationSeconds;

    const instruction = this.makeScreenInstruction(step, distanceToDestinationMeters);
    const spokenInstruction = this.makeSpokenInstruction(step, distanceToStepMeters);

    this.queueVoice(
      step,
      distanceToStepMeters,
      spokenInstruction,
      distanceToDestinationMeters
    );

    return {
      isNavigating: this.navigating,
      route: this.route,

      currentStep: step,
      nextStep,
      currentStepIndex: this.currentStepIndex,

      maneuverIcon: this.lane.getManeuverIcon(step),
      laneText: this.lane.getLaneText(step),
      laneGuidance: step?.lanes || [],

      distanceToStepMeters,
      distanceToNextStepMeters: distanceToStepMeters,
      distanceToDestinationMeters,

      remainingDistanceMeters: distanceToDestinationMeters,
      remainingDurationSeconds,

      instruction,
      cleanInstruction: instruction,
      spokenInstruction,

      maneuver: step?.maneuver || null,

      remainingRouteCoords,
      traveledRouteCoords,

      isOffRoute,
      rerouteNeeded,
      rerouteReason: rerouteNeeded ? "off_route" : null,

      trafficLevel: this.route.trafficLevel || "unknown",
      alerts: [...(this.route.alerts || []), ...(step?.alerts || [])],

      cameraSuggestion: null,
      voicePrompt: null,
    };
  }

  getCurrentStep(): BerriesRouteStep | null {
    return this.route?.steps?.[this.currentStepIndex] || null;
  }

  getNextStep(): BerriesRouteStep | null {
    return this.route?.steps?.[this.currentStepIndex + 1] || null;
  }

  private getBestStep(position: BerriesGpsPosition): BerriesRouteStep | null {
    if (!this.route?.steps?.length) return null;

    let closestStep = this.route.steps[this.currentStepIndex] || this.route.steps[0];
    let closestDistance = Number.MAX_SAFE_INTEGER;

    for (const step of this.route.steps) {
      const points = step.polyline.length ? step.polyline : [step.endLocation];

      for (const point of points) {
        const distance = this.routeEngine.distanceMeters(position, point);

        if (distance < closestDistance) {
          closestDistance = distance;
          closestStep = step;
        }
      }
    }

    return closestStep;
  }

  private makeScreenInstruction(
    step: BerriesRouteStep | null,
    distanceToDestinationMeters: number
  ) {
    if (distanceToDestinationMeters < 45) {
      return "You have arrived at your destination";
    }

    return step?.cleanInstruction || step?.instruction || "Continue";
  }

  private queueVoice(
    step: BerriesRouteStep | null,
    distanceMeters: number | null,
    spokenInstruction: string,
    distanceToDestinationMeters: number
  ) {
    if (!this.navigating || !this.voiceEnabled) return;

    if (distanceToDestinationMeters < 45) {
      const key = "arrived-destination";
      if (key === this.lastVoiceDistanceKey) return;

      this.lastVoiceDistanceKey = key;
      this.voice.speak("You have arrived at your destination", key);
      return;
    }

    if (!step || distanceMeters === null) return;

    let key = "";

    if (distanceMeters < 20) key = `${step.index}-now`;
    else if (distanceMeters < 80) key = `${step.index}-80`;
    else if (distanceMeters < 200) key = `${step.index}-200`;
    else if (distanceMeters < 500) key = `${step.index}-500`;
    else if (distanceMeters < 1000) key = `${step.index}-1000`;
    else if (distanceMeters < 2000) key = `${step.index}-2000`;
    else return;

    if (key === this.lastVoiceDistanceKey) return;

    this.lastVoiceDistanceKey = key;
    this.voice.speak(spokenInstruction, key);
  }

  private makeSpokenInstruction(
    step: BerriesRouteStep | null,
    distanceMeters: number | null
  ) {
    if (!step) return "";

    const laneText = this.lane.getVoiceLaneInstruction(step);
    const clean = step.spokenInstruction || step.cleanInstruction || step.instruction;

    const finalInstruction = laneText ? `${laneText}. ${clean}` : clean;

    if (distanceMeters === null || distanceMeters === undefined) {
      return finalInstruction;
    }

    if (distanceMeters < 20) {
      return `Now, ${finalInstruction}`;
    }

    if (distanceMeters < 1000) {
      const rounded = Math.max(10, Math.round(distanceMeters / 10) * 10);
      return `In ${rounded} meters, ${finalInstruction}`;
    }

    const km = (distanceMeters / 1000).toFixed(1);
    return `In ${km} kilometers, ${finalInstruction}`;
  }

  private emptySnapshot(): BerriesNavigationSnapshot {
    return {
      isNavigating: false,
      route: null,
      currentStep: null,
      nextStep: null,
      currentStepIndex: 0,
      maneuverIcon: "↑",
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
      maneuver: null,
      remainingRouteCoords: [],
      traveledRouteCoords: [],
      isOffRoute: false,
      rerouteNeeded: false,
      rerouteReason: null,
      trafficLevel: "unknown",
      alerts: [],
      cameraSuggestion: null,
      voicePrompt: null,
    };
  }
}