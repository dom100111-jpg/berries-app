import { BerriesLatLng } from "./NavigationTypes";

export class HeadingEngine {
  calculateBearing(start: BerriesLatLng, end: BerriesLatLng) {
    const startLat = (start.latitude * Math.PI) / 180;
    const startLng = (start.longitude * Math.PI) / 180;
    const endLat = (end.latitude * Math.PI) / 180;
    const endLng = (end.longitude * Math.PI) / 180;

    const y = Math.sin(endLng - startLng) * Math.cos(endLat);
    const x =
      Math.cos(startLat) * Math.sin(endLat) -
      Math.sin(startLat) * Math.cos(endLat) * Math.cos(endLng - startLng);

    const bearing = (Math.atan2(y, x) * 180) / Math.PI;
    return (bearing + 360) % 360;
  }

  getBestHeading(
    gpsHeading: number | null | undefined,
    previous: BerriesLatLng | null,
    current: BerriesLatLng | null,
    routeNextPoint?: BerriesLatLng | null
  ) {
    if (
  typeof gpsHeading === "number" &&
  Number.isFinite(gpsHeading) &&
  gpsHeading >= 0
) {
  return this.normalizeHeading(gpsHeading);
}

    if (current && routeNextPoint) {
      return this.calculateBearing(current, routeNextPoint);
    }

    if (previous && current) {
      return this.calculateBearing(previous, current);
    }

    return 0;
  }

  smoothHeading(previousHeading: number, nextHeading: number) {
    const prev = this.normalizeHeading(previousHeading);
    const next = this.normalizeHeading(nextHeading);

    let difference = next - prev;

    if (difference > 180) difference -= 360;
    if (difference < -180) difference += 360;

    return this.normalizeHeading(prev + difference * 0.35);
  }

  getTurnSide(currentHeading: number, destinationBearing: number) {
    const diff = this.headingDifference(currentHeading, destinationBearing);

    if (diff > 25) return "right";
    if (diff < -25) return "left";

    return "ahead";
  }

  getArrivalSideText(
    currentHeading: number,
    destinationBearing: number,
    remainingDistanceMeters?: number | null
  ) {
    if (
      remainingDistanceMeters === null ||
      remainingDistanceMeters === undefined ||
      remainingDistanceMeters > 120
    ) {
      return "";
    }

    const side = this.getTurnSide(currentHeading, destinationBearing);

    if (remainingDistanceMeters <= 35) {
      if (side === "left") return "You have arrived. Your destination is on the left.";
      if (side === "right") return "You have arrived. Your destination is on the right.";
      return "You have arrived at your destination.";
    }

    if (side === "left") return "Your destination is ahead on the left.";
    if (side === "right") return "Your destination is ahead on the right.";

    return "Your destination is ahead.";
  }

  private normalizeHeading(value: number) {
    return ((value % 360) + 360) % 360;
  }

  private headingDifference(current: number, target: number) {
    let diff = this.normalizeHeading(target) - this.normalizeHeading(current);

    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;

    return diff;
  }
}