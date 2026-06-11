import { BerriesLaneGuidance, BerriesRouteStep } from "./NavigationTypes";

export type BerriesLaneVisual = {
  index: number;
  label: string;
  active: boolean;
  sign: string;
  arrow: string;
  direction: "left" | "right" | "straight" | "merge" | "uturn" | "roundabout" | "arrive" | "unknown";
};

export class LaneGuidanceEngine {
  getLaneText(step: BerriesRouteStep | null) {
    return this.getLaneGuidance(step).laneText || "";
  }

  getLaneGuidance(step: BerriesRouteStep | null): BerriesLaneGuidance {
    const existing = step?.laneGuidance;

    if (existing?.available) {
      const laneCount = existing.laneCount || existing.lanes?.length || 1;
      const recommended = existing.recommendedLaneIndexes || [0];

      return {
        available: true,
        laneCount,
        recommendedLaneIndexes: recommended,
        laneText:
          existing.laneText ||
          this.makeLaneText(existing.lanes || step?.lanes || [], laneCount, recommended),
        lanes: existing.lanes || step?.lanes || [],
      };
    }

    const direction = this.getDirection(step);
    const laneCount = this.guessLaneCount(step);
    const recommendedLaneIndexes = this.guessRecommendedLanes(direction, laneCount);

    return {
      available: direction !== "unknown",
      laneCount,
      recommendedLaneIndexes,
      laneText: this.makeLaneText([direction], laneCount, recommendedLaneIndexes),
      lanes: [direction],
    };
  }

  getLaneVisuals(step: BerriesRouteStep | null): BerriesLaneVisual[] {
    const guidance = this.getLaneGuidance(step);
    if (!guidance.available) return [];

    const laneCount = guidance.laneCount || 1;
    const recommended = guidance.recommendedLaneIndexes || [];
    const direction = this.getDirection(step);
    const sign = this.getRoadSign(step);

    return Array.from({ length: laneCount }).map((_, index) => {
      const active = recommended.includes(index);

      return {
        index,
        label: `Lane ${index + 1}`,
        active,
        direction,
        sign: active ? sign : "lane",
        arrow: active ? sign : "lane",
      };
    });
  }

  getLaneHighlight(step: BerriesRouteStep | null) {
    return this.getLaneVisuals(step);
  }

  getManeuverIcon(step: BerriesRouteStep | null) {
    return this.getRoadSign(step);
  }

  getVoiceLaneInstruction(step: BerriesRouteStep | null) {
    return this.getLaneText(step);
  }

  private getDirection(step: BerriesRouteStep | null): BerriesLaneVisual["direction"] {
    const text = `${step?.maneuver || ""} ${step?.instruction || ""} ${step?.lanes?.join(" ") || ""}`.toLowerCase();

    if (text.includes("roundabout")) return "roundabout";
    if (text.includes("arrive") || text.includes("destination")) return "arrive";
    if (text.includes("u-turn") || text.includes("uturn")) return "uturn";
    if (text.includes("left")) return "left";
    if (text.includes("right")) return "right";
    if (text.includes("merge")) return "merge";
    if (text.includes("straight") || text.includes("continue") || text.includes("head")) return "straight";

    return "unknown";
  }

  private getRoadSign(step: BerriesRouteStep | null) {
    const direction = this.getDirection(step);

    if (direction === "left") return "turn_left";
    if (direction === "right") return "turn_right";
    if (direction === "merge") return "merge_right";
    if (direction === "uturn") return "u_turn";
    if (direction === "roundabout") return "roundabout";
    if (direction === "arrive") return "destination";
    if (direction === "straight") return "straight";

    return "straight";
  }

  private guessLaneCount(step: BerriesRouteStep | null) {
    const existing = step?.laneGuidance?.laneCount || step?.lanes?.length;
    if (existing && existing > 0) return existing;

    const direction = this.getDirection(step);

    if (direction === "left" || direction === "right" || direction === "straight") return 3;
    if (direction === "merge") return 2;
    if (direction === "uturn") return 2;

    return 3;
  }

  private guessRecommendedLanes(direction: BerriesLaneVisual["direction"], laneCount: number) {
    if (direction === "left" || direction === "uturn") return [0];
    if (direction === "right" || direction === "merge") return [laneCount - 1];
    if (direction === "straight") return [Math.floor(laneCount / 2)];
    if (direction === "roundabout") return [Math.floor(laneCount / 2)];
    if (direction === "arrive") return [Math.floor(laneCount / 2)];

    return [];
  }

  private makeLaneText(lanes: string[], laneCount: number, recommendedLaneIndexes: number[]) {
    const text = lanes.join(" ").toLowerCase();
    const first = recommendedLaneIndexes[0];

    if (text.includes("left")) {
      return first === 0 ? "Use the left lane to turn left" : `Use lane ${first + 1} to turn left`;
    }

    if (text.includes("right")) {
      return first === laneCount - 1
        ? "Use the right lane to turn right"
        : `Use lane ${first + 1} to turn right`;
    }

    if (text.includes("merge")) return "Prepare to merge";
    if (text.includes("uturn") || text.includes("u-turn")) return "Use the left lane to make a U-turn";
    if (text.includes("roundabout")) return "Prepare for the roundabout";
    if (text.includes("arrive") || text.includes("destination")) return "Destination ahead";
    if (text.includes("straight") || text.includes("continue")) return "Stay in the highlighted lane";

    return "";
  }
}