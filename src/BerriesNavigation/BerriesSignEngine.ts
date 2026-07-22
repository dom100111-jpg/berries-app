// src/BerriesNavigation/BerriesSignEngine.ts
// BERRIES SIGN ENGINE
// Converts route steps/maneuvers into compact Google-style road signs for the
// top-left navigation instruction card. This engine is intentionally UI-safe:
// it returns MaterialCommunityIcons names and plain text only.

import { BerriesRoute, BerriesRouteStep } from "./NavigationTypes";

export type BerriesSignKind =
  | "straight"
  | "turn_left"
  | "turn_right"
  | "slight_left"
  | "slight_right"
  | "sharp_left"
  | "sharp_right"
  | "u_turn"
  | "keep_left"
  | "keep_right"
  | "merge_left"
  | "merge_right"
  | "fork_left"
  | "fork_right"
  | "exit"
  | "roundabout"
  | "arrive";

// MaterialCommunityIcons names for each sign kind — used by instruction card UI
export const BERRIES_SIGN_ICONS: Record<BerriesSignKind, string> = {
  straight: "arrow-up-bold",
  turn_left: "arrow-left-bold",
  turn_right: "arrow-right-bold",
  slight_left: "arrow-top-left",
  slight_right: "arrow-top-right",
  sharp_left: "arrow-left-bold",
  sharp_right: "arrow-right-bold",
  u_turn: "arrow-u-left-top",
  keep_left: "arrow-left-top",
  keep_right: "arrow-right-top",
  merge_left: "arrow-bottom-left",
  merge_right: "arrow-bottom-right",
  fork_left: "call-split",
  fork_right: "call-split",
  exit: "exit-run",
  roundabout: "rotate-360",
  arrive: "flag-checkered",
};

const actionSignKinds = new Set<BerriesSignKind>([
  "turn_left",
  "turn_right",
  "slight_left",
  "slight_right",
  "sharp_left",
  "sharp_right",
  "u_turn",
  "keep_left",
  "keep_right",
  "merge_left",
  "merge_right",
  "fork_left",
  "fork_right",
  "exit",
  "roundabout",
]);

export function getBerriesSignKindForStep(step?: BerriesRouteStep | null): BerriesSignKind {
  return new BerriesSignEngine().getKind(step);
}

export function isBerriesActionSignKind(kind?: BerriesSignKind | null) {
  return !!kind && actionSignKinds.has(kind);
}

export type BerriesNavigationSign = {
  kind: BerriesSignKind;
  icon: string;
  distanceText: string;
  primaryText: string;
  roadName: string;
  roadShield?: string | null;
  laneIcons: string[];
  laneText: string;
  nextIcon?: string | null;
  nextRoadName?: string | null;
  nextKind?: BerriesSignKind | null;
  nextText?: string | null;
  nextDistanceText?: string | null;
  voiceText: string;
  stepIndex: number;
};

type Point = { latitude: number; longitude: number };

type SnapshotLike = {
  currentInstruction?: any;
  nextInstruction?: any;
  instruction?: any;
  currentStep?: BerriesRouteStep | null;
  nextStep?: BerriesRouteStep | null;
  step?: BerriesRouteStep | null;
  stepIndex?: number | null;
  currentStepIndex?: number | null;
  distanceToNextManeuverMeters?: number | null;
  distanceToStepMeters?: number | null;
  distanceMeters?: number | null;
  roadName?: string | null;
  nextRoadName?: string | null;
};

function cleanText(value?: string | null) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function metersToText(meters?: number | null) {
  const value = Number(meters);
  if (!Number.isFinite(value) || value <= 0) return "--";
  if (value < 50) return `${Math.max(5, Math.round(value / 5) * 5)} m`;
  if (value < 1000) return `${Math.max(10, Math.round(value / 10) * 10)} m`;
  const km = value / 1000;
  return `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

function normalize(value: string) {
  return cleanText(value).toLowerCase();
}

function bearing(a: Point, b: Point) {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const degrees = (Math.atan2(y, x) * 180) / Math.PI;
  return ((degrees % 360) + 360) % 360;
}

function compassName(degrees: number) {
  const names = [
    "north",
    "northeast",
    "east",
    "southeast",
    "south",
    "southwest",
    "west",
    "northwest",
  ];
  return names[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];
}

export class BerriesSignEngine {
  getCurrentSign(input: {
    snapshot?: SnapshotLike | null;
    route?: BerriesRoute | null;
    currentPoint?: Point | null;
    targetPoint?: Point | null;
    fallbackPlaceName?: string | null;
    fallbackDistanceKm?: number | null;
    heading?: number | null;
  }): BerriesNavigationSign {
    const step = this.pickStep(input.snapshot, input.route);
    const nextStep = this.pickNextStep(input.snapshot, input.route, step);
    const stepIndex = Number(
      input.snapshot?.stepIndex ?? input.snapshot?.currentStepIndex ?? step?.index ?? 0,
    ) || 0;

    const kind = this.getKind(step);
    const icon = this.getIcon(kind);
    const distanceMeters = Number(
      input.snapshot?.distanceToNextManeuverMeters ??
        input.snapshot?.distanceToStepMeters ??
        input.snapshot?.distanceMeters ??
        step?.distanceMeters ??
        (Number(input.fallbackDistanceKm) > 0 ? Number(input.fallbackDistanceKm) * 1000 : 0),
    );

    const roadName = this.cleanRoadName(
      step?.roadName ||
        step?.roadNameEnglish ||
        input.snapshot?.currentInstruction?.roadName ||
        input.snapshot?.currentInstruction?.streetName ||
        input.snapshot?.nextRoadName ||
        input.snapshot?.roadName ||
        input.fallbackPlaceName ||
        "Route",
    );

    const instructionText = this.cleanInstruction(
      step?.cleanInstruction ||
        step?.instruction ||
        input.snapshot?.currentInstruction?.instruction ||
        input.snapshot?.currentInstruction?.text ||
        input.snapshot?.nextInstruction ||
        input.snapshot?.instruction ||
        "",
    );

    const bearingText = this.makeHeadingText(input.currentPoint, input.targetPoint, input.heading);
    const primaryText = instructionText || bearingText || this.kindLabel(kind);

    const laneIcons = this.getLaneIcons(step, kind);
    const laneText = this.getLaneText(kind);
    const roadShield = this.extractShield(roadName);
    const nextKind = nextStep ? this.getKind(nextStep) : null;
    const nextRoadName = nextStep ? this.cleanRoadName(nextStep.roadName || nextStep.roadNameEnglish || "") : null;

    return {
      kind,
      icon,
      distanceText: metersToText(distanceMeters),
      primaryText,
      roadName,
      roadShield,
      laneIcons,
      laneText,
      nextIcon: nextKind ? this.getIcon(nextKind) : null,
      nextRoadName: nextRoadName || null,
      voiceText: this.makeVoiceText(primaryText, roadName),
      stepIndex,
    };
  }

  makeStartVoice(currentPoint: Point | null, targetPoint: Point | null, placeName?: string | null) {
    const destination = cleanText(placeName || "destination") || "destination";
    const heading = this.makeHeadingText(currentPoint, targetPoint, null);
    return heading ? `${heading} to ${destination}` : `Heading to ${destination}`;
  }

  getKind(step?: BerriesRouteStep | null): BerriesSignKind {
    const text = normalize(`${step?.maneuver || ""} ${step?.instruction || ""} ${step?.cleanInstruction || ""}`);
    if (!text) return "straight";
    if (text.includes("arriv") || text.includes("destination")) return "arrive";
    if (text.includes("roundabout") || text.includes("traffic circle")) return "roundabout";
    if (text.includes("u-turn") || text.includes("uturn") || text.includes("make a u")) return "u_turn";
    if (text.includes("fork left") || text.includes("fork-left")) return "fork_left";
    if (text.includes("fork right") || text.includes("fork-right")) return "fork_right";
    if (text.includes("fork")) return text.includes("left") ? "fork_left" : "fork_right";
    if (text.includes("sharp left")) return "sharp_left";
    if (text.includes("sharp right")) return "sharp_right";
    if (text.includes("slight left") || text.includes("bear left")) return "slight_left";
    if (text.includes("slight right") || text.includes("bear right")) return "slight_right";
    if (text.includes("keep left")) return "keep_left";
    if (text.includes("keep right")) return "keep_right";
    if (text.includes("merge left")) return "merge_left";
    if (text.includes("merge right")) return "merge_right";
    if (text.includes("merge")) return text.includes("left") ? "merge_left" : "merge_right";
    if (text.includes("exit")) return "exit";
    if (text.includes("left")) return "turn_left";
    if (text.includes("right")) return "turn_right";
    return "straight";
  }

   getIcon(kind: BerriesSignKind, roadName?: string | null) {
    // 🛑 SPECIAL RULE: If it's straight or arrive, show the ROAD SHIELD instead of an arrow
    if (kind === "straight" || kind === "arrive") {
      const shield = this.extractShield(roadName || "");
      if (shield) {
        // Return a special string so your UI knows to render a Shield, not an Icon
        return `shield:${shield}`; 
      }
      return "arrow-up-bold"; // Fallback if no shield found
    }

    // For turns, use the actual turn arrows
    const icons: Record<BerriesSignKind, string> = {
      straight: "arrow-up-bold",
      turn_left: "arrow-left-bold",
      turn_right: "arrow-right-bold",
      slight_left: "arrow-top-left-bold-outline",
      slight_right: "arrow-top-right-bold-outline",
      sharp_left: "arrow-left-bold",
      sharp_right: "arrow-right-bold",
      u_turn: "arrow-u-left-top",
      keep_left: "arrow-left-top-bold",
      keep_right: "arrow-right-top-bold",
      merge_left: "merge",
      merge_right: "merge",
      fork_left: "call-split",
      fork_right: "call-split",
      exit: "exit-run",
      roundabout: "rotate-360",
      arrive: "flag-checkered",
    };
    return icons[kind];
  }

  private pickStep(snapshot?: SnapshotLike | null, route?: BerriesRoute | null) {
    if (snapshot?.currentStep) return snapshot.currentStep;
    if (snapshot?.step) return snapshot.step;
    const idx = Number(snapshot?.stepIndex ?? snapshot?.currentStepIndex ?? 0) || 0;
    return route?.steps?.[idx] || route?.steps?.[0] || null;
  }

  private pickNextStep(snapshot?: SnapshotLike | null, route?: BerriesRoute | null, current?: BerriesRouteStep | null) {
    if (snapshot?.nextStep) return snapshot.nextStep;
    const idx = Number(current?.index ?? snapshot?.stepIndex ?? snapshot?.currentStepIndex ?? 0) || 0;
    return route?.steps?.[idx + 1] || null;
  }

  private cleanInstruction(value?: string | null) {
    const clean = cleanText(value)
      .replace(/^continue\s+onto\s+/i, "Continue on ")
      .replace(/^head\s+/i, "Head ")
      .replace(/^turn\s+/i, "Turn ")
      .replace(/^keep\s+/i, "Keep ")
      .replace(/^merge\s+/i, "Merge ");
    return clean.length > 36 ? `${clean.slice(0, 33)}...` : clean;
  }

  private cleanRoadName(value?: string | null) {
    const clean = cleanText(value || "");
    if (!clean) return "Route";
    return clean.length > 34 ? `${clean.slice(0, 31)}...` : clean;
  }

  private makeHeadingText(currentPoint?: Point | null, targetPoint?: Point | null, heading?: number | null) {
    const degrees = currentPoint && targetPoint ? bearing(currentPoint, targetPoint) : Number(heading);
    if (!Number.isFinite(degrees)) return "";
    return `Head ${compassName(degrees)}`;
  }

  private makeVoiceText(primary: string, roadName: string) {
    const p = cleanText(primary).toLowerCase();
    if (!p) return "Continue straight";
    if (p.includes("arriv") || p.includes("destination")) return "Your destination is ahead";
    if (p.includes("u-turn") || p.includes("uturn")) return "Make a U turn";
    if (p.includes("sharp left")) return "Make a sharp left";
    if (p.includes("sharp right")) return "Make a sharp right";
    if (p.includes("slight left")) return "Turn slightly left";
    if (p.includes("slight right")) return "Turn slightly right";
    if (p.includes("keep left")) return "Keep left";
    if (p.includes("keep right")) return "Keep right";
    if (p.includes("merge left")) return "Merge left";
    if (p.includes("merge right") || p.includes("merge")) return "Merge right";
    if (p.includes("exit")) return p.includes("left") ? "Take the exit on the left" : "Take the exit on the right";
    if (p.includes("roundabout")) return "Enter the roundabout";
    if (p.includes("left")) return "Turn left";
    if (p.includes("right")) return "Turn right";
    return "Continue straight";
  }

  private kindLabel(kind: BerriesSignKind) {
    const labels: Record<BerriesSignKind, string> = {
      straight: "Go straight",
      turn_left: "Turn left",
      turn_right: "Turn right",
      slight_left: "Slight left",
      slight_right: "Slight right",
      sharp_left: "Sharp left",
      sharp_right: "Sharp right",
      u_turn: "Make a U-turn",
      keep_left: "Keep left",
      keep_right: "Keep right",
      merge_left: "Merge left",
      merge_right: "Merge right",
      fork_left: "Keep left at fork",
      fork_right: "Keep right at fork",
      exit: "Take exit",
      roundabout: "Roundabout",
      arrive: "Arrive",
    };
    return labels[kind];
  }

  private getLaneIcons(step: BerriesRouteStep | null, kind: BerriesSignKind) {
    const lanes = step?.laneGuidance?.lanes || step?.lanes || [];
    const recommended = step?.laneGuidance?.recommendedLaneIndexes || [];
    if (lanes.length > 0) {
      return lanes.slice(0, 5).map((lane, index) => {
        const active = recommended.length ? recommended.includes(index) : index === Math.floor(lanes.length / 2);
        if (!active) return "arrow-up-thin";
        return this.getIcon(this.kindFromLane(lane, kind));
      });
    }

    if (["turn_left", "slight_left", "sharp_left", "keep_left", "merge_left", "fork_left", "u_turn"].includes(kind)) {
      return [this.getIcon(kind), "arrow-up-thin", "arrow-up-thin"];
    }
    if (["turn_right", "slight_right", "sharp_right", "keep_right", "merge_right", "fork_right", "exit"].includes(kind)) {
      return ["arrow-up-thin", "arrow-up-thin", this.getIcon(kind)];
    }
    return ["arrow-up-thin", "arrow-up-bold", "arrow-up-thin"];
  }

  private kindFromLane(lane: string, fallback: BerriesSignKind): BerriesSignKind {
    const text = normalize(lane);
    if (text.includes("left")) return "turn_left";
    if (text.includes("right")) return "turn_right";
    if (text.includes("merge")) return text.includes("left") ? "merge_left" : "merge_right";
    if (text.includes("exit")) return "exit";
    if (text.includes("u")) return "u_turn";
    if (text.includes("straight") || text.includes("through")) return "straight";
    return fallback;
  }

  private getLaneText(kind: BerriesSignKind) {
    if (["turn_left", "slight_left", "sharp_left", "keep_left", "merge_left", "fork_left", "u_turn"].includes(kind)) return "Use left lane";
    if (["turn_right", "slight_right", "sharp_right", "keep_right", "merge_right", "fork_right", "exit"].includes(kind)) return "Use right lane";
    if (kind === "arrive") return "Arrive ahead";
    return "Stay in lane";
  }

  private extractShield(roadName: string) {
    const text = cleanText(roadName);
    const taiwan = text.match(/(?:國道|国道|省道|台|臺|快速道路)\s*[0-9]{1,3}[甲乙丙丁]?\s*(?:號|号)?/i);
    if (taiwan?.[0]) return taiwan[0].replace(/\s+/g, "");
    const western = text.match(/\b(?:I|US|A|M|N|R|E|T|SR|Hwy|Highway|Route)\s*-?\s*[0-9]{1,4}[A-Z]?\b/i);
    if (western?.[0]) return western[0].replace(/\s+/g, " ");
    const numberOnly = text.match(/\b(?:road|rd\.?|route)\s*(\d{1,4})\b/i);
    return numberOnly?.[1] || null;
  }
}
