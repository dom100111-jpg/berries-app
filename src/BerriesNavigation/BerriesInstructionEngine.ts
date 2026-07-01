import { BerriesRoute, BerriesRouteStep } from "./NavigationTypes";

export type BerriesDirectionName =
  | "north"
  | "northeast"
  | "east"
  | "southeast"
  | "south"
  | "southwest"
  | "west"
  | "northwest";

export type BerriesInstructionSign =
  | "straight"
  | "turn_left"
  | "turn_right"
  | "slight_left"
  | "slight_right"
  | "sharp_left"
  | "sharp_right"
  | "u_turn"
  | "merge_left"
  | "merge_right"
  | "keep_left"
  | "keep_right"
  | "roundabout"
  | "exit"
  | "arrive";

export type BerriesInstructionCard = {
  sign: BerriesInstructionSign;
  materialIcon: string;
  distanceText: string;
  primaryText: string;
  roadName: string;
  roadShield?: string | null;
  directionName: BerriesDirectionName;
  laneIcons: string[];
  laneText: string;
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

function norm(value: number) {
  return ((value % 360) + 360) % 360;
}

function bearing(a: Point, b: Point) {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return norm((Math.atan2(y, x) * 180) / Math.PI);
}

function cleanText(value?: string | null) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^head\s+/i, "Head ")
    .trim();
}

function distanceText(meters?: number | null) {
  const value = Number(meters);
  if (!Number.isFinite(value) || value <= 0) return "--";
  if (value < 1000) return `${Math.max(10, Math.round(value / 10) * 10)} m`;
  return `${(value / 1000).toFixed(value < 10000 ? 1 : 0)} km`;
}

export class BerriesInstructionEngine {
  getDirectionName(degrees?: number | null): BerriesDirectionName {
    const directions: BerriesDirectionName[] = [
      "north",
      "northeast",
      "east",
      "southeast",
      "south",
      "southwest",
      "west",
      "northwest",
    ];
    const index = Math.round(norm(Number(degrees) || 0) / 45) % 8;
    return directions[index];
  }

  getCard(input: {
    snapshot?: SnapshotLike | null;
    route?: BerriesRoute | null;
    currentPoint?: Point | null;
    targetPoint?: Point | null;
    fallbackPlaceName?: string | null;
    fallbackDistanceKm?: number | null;
    heading?: number | null;
  }): BerriesInstructionCard {
    const step = this.pickStep(input.snapshot, input.route);
    const stepIndex = Number(input.snapshot?.stepIndex ?? input.snapshot?.currentStepIndex ?? step?.index ?? 0) || 0;
    const stepText = cleanText(
      step?.cleanInstruction ||
        step?.instruction ||
        input.snapshot?.currentInstruction?.instruction ||
        input.snapshot?.currentInstruction?.text ||
        input.snapshot?.nextInstruction ||
        input.snapshot?.instruction ||
        "",
    );

    const routeBearing =
      input.currentPoint && input.targetPoint
        ? bearing(input.currentPoint, input.targetPoint)
        : input.heading;
    const directionName = this.getDirectionName(routeBearing);

    const sign = this.getSign(step?.maneuver, stepText);
    const materialIcon = this.getMaterialIcon(sign);
    const meters = Number(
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

    const primaryText = stepText || `Head ${directionName}`;
    const laneIcons = this.getLaneIcons(step, sign);
    const laneText = this.getLaneText(sign);
    const shield = this.extractRoadShield(roadName);

    return {
      sign,
      materialIcon,
      distanceText: distanceText(meters),
      primaryText,
      roadName,
      roadShield: shield,
      directionName,
      laneIcons,
      laneText,
      voiceText: this.makeVoiceText(primaryText, roadName),
      stepIndex,
    };
  }

  makeHeadingVoice(currentPoint: Point | null, targetPoint: Point | null, placeName?: string | null) {
    const dir = currentPoint && targetPoint ? this.getDirectionName(bearing(currentPoint, targetPoint)) : "forward";
    return `Head ${dir}. Follow the route.`;
  }

  private pickStep(snapshot?: SnapshotLike | null, route?: BerriesRoute | null) {
    if (snapshot?.currentStep) return snapshot.currentStep;
    if (snapshot?.step) return snapshot.step;
    if (snapshot?.nextStep) return snapshot.nextStep;
    const idx = Number(snapshot?.stepIndex ?? snapshot?.currentStepIndex ?? 0) || 0;
    return route?.steps?.[idx] || route?.steps?.[0] || null;
  }

  private getSign(maneuver?: string | null, instruction?: string | null): BerriesInstructionSign {
    const text = `${maneuver || ""} ${instruction || ""}`.toLowerCase();
    if (text.includes("arriv") || text.includes("destination")) return "arrive";
    if (text.includes("roundabout")) return "roundabout";
    if (text.includes("u-turn") || text.includes("uturn")) return "u_turn";
    if (text.includes("sharp left")) return "sharp_left";
    if (text.includes("sharp right")) return "sharp_right";
    if (text.includes("slight left")) return "slight_left";
    if (text.includes("slight right")) return "slight_right";
    if (text.includes("keep left")) return "keep_left";
    if (text.includes("keep right")) return "keep_right";
    if (text.includes("merge left")) return "merge_left";
    if (text.includes("merge right") || text.includes("merge")) return "merge_right";
    if (text.includes("exit")) return "exit";
    if (text.includes("left")) return "turn_left";
    if (text.includes("right")) return "turn_right";
    return "straight";
  }

  private getMaterialIcon(sign: BerriesInstructionSign) {
    const icons: Record<BerriesInstructionSign, string> = {
      straight: "arrow-up-bold",
      turn_left: "arrow-left-bold",
      turn_right: "arrow-right-bold",
      slight_left: "arrow-top-left-bold-outline",
      slight_right: "arrow-top-right-bold-outline",
      sharp_left: "arrow-left-bold",
      sharp_right: "arrow-right-bold",
      u_turn: "arrow-u-left-top",
      merge_left: "merge",
      merge_right: "merge",
      keep_left: "arrow-left-top-bold",
      keep_right: "arrow-right-top-bold",
      roundabout: "rotate-360",
      exit: "exit-run",
      arrive: "flag-checkered",
    };
    return icons[sign] || icons.straight;
  }

  private getLaneIcons(step: BerriesRouteStep | null, sign: BerriesInstructionSign) {
    const lanes = step?.laneGuidance?.lanes || step?.lanes || [];
    const recommended = step?.laneGuidance?.recommendedLaneIndexes || [];
    if (lanes.length > 0) {
      return lanes.slice(0, 5).map((lane, index) => {
        const active = recommended.length ? recommended.includes(index) : index === Math.floor(lanes.length / 2);
        if (!active) return "arrow-up-thin";
        return this.getMaterialIcon(this.getSign(lane, lane));
      });
    }

    if (["turn_left", "slight_left", "sharp_left", "keep_left", "u_turn"].includes(sign)) {
      return [this.getMaterialIcon(sign), "arrow-up-thin", "arrow-up-thin"];
    }
    if (["turn_right", "slight_right", "sharp_right", "keep_right", "merge_right", "exit"].includes(sign)) {
      return ["arrow-up-thin", "arrow-up-thin", this.getMaterialIcon(sign)];
    }
    return ["arrow-up-thin", "arrow-up-bold", "arrow-up-thin"];
  }

  private getLaneText(sign: BerriesInstructionSign) {
    if (["turn_left", "slight_left", "sharp_left", "keep_left", "u_turn"].includes(sign)) return "Use left lane";
    if (["turn_right", "slight_right", "sharp_right", "keep_right", "merge_right", "exit"].includes(sign)) return "Use right lane";
    if (sign === "merge_left") return "Merge left";
    if (sign === "merge_right") return "Merge right";
    if (sign === "arrive") return "Arrive ahead";
    return "Stay in lane";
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

  private cleanRoadName(value?: string | null) {
    const clean = cleanText(value || "");
    if (!clean) return "Route";
    return clean.length > 34 ? `${clean.slice(0, 31)}...` : clean;
  }

  private extractRoadShield(roadName: string) {
    const match = roadName.match(/(?:route|road|rd\.?|highway|hwy)?\s*(\d{1,4})/i);
    return match?.[1] || null;
  }
}
