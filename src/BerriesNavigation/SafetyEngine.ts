export class SafetyEngine {
  canCustomerCancel(
    acceptedAt?: string | null,
    tripStarted?: boolean
  ) {
    if (tripStarted) {
      return false;
    }

    if (!acceptedAt) {
      return true;
    }

    const acceptedTime = new Date(
      acceptedAt
    ).getTime();

    if (Number.isNaN(acceptedTime)) {
      return true;
    }

    const minutes =
      (Date.now() - acceptedTime) / 60000;

    return minutes <= 3;
  }

  shouldFreezeTrip(status?: string | null) {
    const safe = String(status || "")
      .toLowerCase();

    return (
      safe.includes("completed") ||
      safe.includes("cancelled") ||
      safe.includes("rejected")
    );
  }

  isHistoryStatus(status?: string | null) {
    return this.shouldFreezeTrip(status);
  }

  isEmergencyStopRequired(
    speed?: number | null,
    accuracy?: number | null
  ) {
    if (
      accuracy !== null &&
      accuracy !== undefined &&
      accuracy > 150
    ) {
      return true;
    }

    if (
      speed !== null &&
      speed !== undefined &&
      speed > 70
    ) {
      return true;
    }

    return false;
  }

  detectGpsJump(
    distanceMeters: number,
    secondsElapsed: number
  ) {
    if (secondsElapsed <= 0) {
      return false;
    }

    const speed =
      distanceMeters / secondsElapsed;

    return speed > 80;
  }

  shouldTriggerOffRouteAlert(
    offRouteSeconds: number
  ) {
    return offRouteSeconds >= 8;
  }

  shouldReroute(
    offRouteSeconds: number
  ) {
    return offRouteSeconds >= 5;
  }

  shouldWarnPassenger(
    remainingDistanceMeters?: number | null
  ) {
    if (
      remainingDistanceMeters === null ||
      remainingDistanceMeters === undefined
    ) {
      return false;
    }

    return remainingDistanceMeters <= 500;
  }

  getArrivalMessage(
    remainingDistanceMeters?: number | null
  ) {
    if (
      remainingDistanceMeters === null ||
      remainingDistanceMeters === undefined
    ) {
      return "";
    }

    if (remainingDistanceMeters <= 50) {
      return "You have arrived at your destination.";
    }

    if (remainingDistanceMeters <= 200) {
      return "Approaching destination.";
    }

    if (remainingDistanceMeters <= 500) {
      return "Destination ahead.";
    }

    return "";
  }
}