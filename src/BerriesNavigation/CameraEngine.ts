import {
  BerriesCameraSuggestion,
  BerriesGpsPosition,
} from "./NavigationTypes";

export class CameraEngine {
  private following = false;
  private manualUntil = 0;
  private lastCameraAt = 0;

  startFollowing() {
    this.following = true;
    this.manualUntil = 0;
  }

  stopFollowing() {
    this.following = false;
    this.manualUntil = Date.now() + 8000;
  }

  isFollowing() {
    return this.following && Date.now() > this.manualUntil;
  }

  shouldAnimateCamera(
    distanceToNextTurnMeters?: number | null,
    distanceToDestinationMeters?: number | null
  ) {
    const now = Date.now();
    const nearTurn = distanceToNextTurnMeters != null && distanceToNextTurnMeters < 250;
    const nearArrival = distanceToDestinationMeters != null && distanceToDestinationMeters < 250;
    const minimumInterval = nearTurn || nearArrival ? 900 : 1400;

    if (now - this.lastCameraAt < minimumInterval) return false;

    this.lastCameraAt = now;
    return true;
  }

  private pointAhead(position: BerriesGpsPosition, metersAhead = 45) {
    const heading = ((position.heading || 0) * Math.PI) / 180;
    const earth = 6378137;
    const lat1 = (position.latitude * Math.PI) / 180;
    const lng1 = (position.longitude * Math.PI) / 180;

    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(metersAhead / earth) +
        Math.cos(lat1) * Math.sin(metersAhead / earth) * Math.cos(heading)
    );

    const lng2 =
      lng1 +
      Math.atan2(
        Math.sin(heading) * Math.sin(metersAhead / earth) * Math.cos(lat1),
        Math.cos(metersAhead / earth) - Math.sin(lat1) * Math.sin(lat2)
      );

    return {
      latitude: (lat2 * 180) / Math.PI,
      longitude: (lng2 * 180) / Math.PI,
    };
  }

  getDriverCamera(
    position: BerriesGpsPosition,
    distanceToNextTurnMeters?: number | null,
    distanceToDestinationMeters?: number | null
  ): BerriesCameraSuggestion {
    const nearTurn = distanceToNextTurnMeters != null && distanceToNextTurnMeters < 280;
    const laneZone = distanceToNextTurnMeters != null && distanceToNextTurnMeters < 160;
    const veryCloseTurn = distanceToNextTurnMeters != null && distanceToNextTurnMeters < 80;
    const nearArrival = distanceToDestinationMeters != null && distanceToDestinationMeters < 350;

    let zoom = 19.1;
    let pitch = 72;
    let metersAhead = 45;

    if (nearTurn) {
      zoom = 19.4;
      pitch = 73;
      metersAhead = 30;
    }

    if (laneZone) {
      zoom = 19.7;
      pitch = 74;
      metersAhead = 24;
    }

    if (veryCloseTurn) {
      zoom = 20.0;
      pitch = 74;
      metersAhead = 18;
    }

    if (nearArrival) {
      zoom = 19.5;
      pitch = 72;
      metersAhead = 22;
    }

    return {
      mode: nearArrival ? "arrival" : laneZone ? "lane" : nearTurn ? "turn" : "follow",
      center: this.pointAhead(position, metersAhead),
      heading: position.heading || 0,
      pitch,
      zoom,
      durationMs: 900,
    };
  }

  getLaneCamera(position: BerriesGpsPosition): BerriesCameraSuggestion {
    return {
      mode: "lane",
      center: this.pointAhead(position, 22),
      heading: position.heading || 0,
      pitch: 74,
      zoom: 19.8,
      durationMs: 800,
    };
  }

  getPassengerCamera(position: BerriesGpsPosition): BerriesCameraSuggestion {
    return {
      mode: "follow",
      center: this.pointAhead(position, 70),
      heading: 0,
      pitch: 30,
      zoom: 15.8,
      durationMs: 1800,
    };
  }

  getOverviewCamera(position: BerriesGpsPosition): BerriesCameraSuggestion {
    return {
      mode: "overview",
      center: {
        latitude: position.latitude,
        longitude: position.longitude,
      },
      heading: 0,
      pitch: 0,
      zoom: 13.5,
      durationMs: 2500,
    };
  }
}