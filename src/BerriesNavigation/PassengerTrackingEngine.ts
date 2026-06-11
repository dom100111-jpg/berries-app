import { BerriesGpsPosition } from "./NavigationTypes";

export class PassengerTrackingEngine {
  private lastDriverPosition: BerriesGpsPosition | null = null;
  private previousDriverPosition: BerriesGpsPosition | null = null;
  private lastUpdatedAt = 0;

  updateDriverPosition(position: BerriesGpsPosition) {
    this.previousDriverPosition = this.lastDriverPosition;
    this.lastDriverPosition = this.smoothPosition(position);
    this.lastUpdatedAt = Date.now();
  }

  getDriverPosition() {
    return this.lastDriverPosition;
  }

  getPreviousDriverPosition() {
    return this.previousDriverPosition;
  }

  hasDriverLocation() {
    return !!this.lastDriverPosition;
  }

  isDriverLocationFresh() {
    if (!this.lastUpdatedAt) return false;
    return Date.now() - this.lastUpdatedAt < 12000;
  }

  isDriverStale() {
    if (!this.lastUpdatedAt) return true;
    return Date.now() - this.lastUpdatedAt > 20000;
  }

  getDriverStatusText() {
    if (!this.hasDriverLocation()) {
      return "Waiting for driver location";
    }

    if (this.isDriverStale()) {
      return "Driver location updating...";
    }

    return "Driver is moving";
  }

  estimateDriverEtaToPickup(distanceMeters?: number | null) {
    if (distanceMeters === null || distanceMeters === undefined) {
      return "";
    }

    const speed = this.lastDriverPosition?.speed || 0;
    const safeSpeed = speed > 1 ? speed : 8.3;
    const seconds = Math.max(60, Math.round(distanceMeters / safeSpeed));

    return this.formatEta(seconds);
  }

  private smoothPosition(position: BerriesGpsPosition): BerriesGpsPosition {
    if (!this.lastDriverPosition) {
      return position;
    }

    return {
      ...position,
      latitude: this.lastDriverPosition.latitude * 0.35 + position.latitude * 0.65,
      longitude: this.lastDriverPosition.longitude * 0.35 + position.longitude * 0.65,
      heading:
        position.heading !== null && position.heading !== undefined
          ? position.heading
          : this.lastDriverPosition.heading,
      speed:
        position.speed !== null && position.speed !== undefined
          ? position.speed
          : this.lastDriverPosition.speed,
    };
  }

  private formatEta(seconds: number) {
    const minutes = Math.max(1, Math.round(seconds / 60));

    if (minutes < 60) {
      return `${minutes} min away`;
    }

    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;

    return rest ? `${hours} hr ${rest} min away` : `${hours} hr away`;
  }
}