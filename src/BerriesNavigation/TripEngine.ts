export class TripEngine {
  isDriverAction(status?: string | null) {
    const safe = String(status || "").toLowerCase();

    return !(
      safe.includes("completed") ||
      safe.includes("cancelled") ||
      safe.includes("rejected")
    );
  }

  isPickedUp(status?: string | null) {
    const safe = String(status || "").toLowerCase();

    return (
      safe.includes("picked_up") ||
      safe.includes("pickup_done") ||
      safe.includes("in_progress") ||
      safe.includes("on_trip") ||
      safe.includes("to_dropoff")
    );
  }

  isArrived(status?: string | null) {
    return String(status || "")
      .toLowerCase()
      .includes("arrived");
  }

  isCompleted(status?: string | null) {
    return String(status || "")
      .toLowerCase()
      .includes("complete");
  }

  isCancelled(status?: string | null) {
    return String(status || "")
      .toLowerCase()
      .includes("cancel");
  }

  getTarget(
    status: string | null | undefined,
    pickup: any,
    dropoff: any
  ) {
    return this.isPickedUp(status)
      ? dropoff
      : pickup;
  }

  getNavigationMode(status?: string | null) {
    if (this.isCompleted(status)) {
      return "completed";
    }

    if (this.isCancelled(status)) {
      return "cancelled";
    }

    if (this.isPickedUp(status)) {
      return "driver_to_dropoff";
    }

    return "driver_to_pickup";
  }

  shouldAutoStartDropoffNavigation(
    previousStatus?: string | null,
    nextStatus?: string | null
  ) {
    return (
      !this.isPickedUp(previousStatus) &&
      this.isPickedUp(nextStatus)
    );
  }

  shouldAutoCompleteTrip(
    remainingDistanceMeters?: number | null
  ) {
    if (
      remainingDistanceMeters === null ||
      remainingDistanceMeters === undefined
    ) {
      return false;
    }

    return remainingDistanceMeters <= 30;
  }

  getTitle(
    status?: string | null,
    isDriver?: boolean
  ) {
    if (this.isCancelled(status)) {
      return "Trip cancelled";
    }

    if (this.isCompleted(status)) {
      return "Trip completed";
    }

    if (this.isPickedUp(status)) {
      return "Driving to destination";
    }

    if (this.isArrived(status)) {
      return "Arrived at pickup";
    }

    return isDriver
      ? "Go to pickup"
      : "Driver is coming";
  }

  getStatusDescription(
    status?: string | null
  ) {
    if (this.isCancelled(status)) {
      return "This trip was cancelled.";
    }

    if (this.isCompleted(status)) {
      return "You have reached your destination.";
    }

    if (this.isPickedUp(status)) {
      return "Heading to destination.";
    }

    if (this.isArrived(status)) {
      return "Driver has arrived.";
    }

    return "Driver is on the way.";
  }

  getProgressPercentage(
    totalDistanceMeters?: number | null,
    remainingDistanceMeters?: number | null
  ) {
    if (
      !totalDistanceMeters ||
      totalDistanceMeters <= 0 ||
      remainingDistanceMeters === null ||
      remainingDistanceMeters === undefined
    ) {
      return 0;
    }

    const traveled =
      totalDistanceMeters -
      remainingDistanceMeters;

    const percentage =
      (traveled / totalDistanceMeters) * 100;

    return Math.max(
      0,
      Math.min(100, percentage)
    );
  }
}