import * as Location from "expo-location";
import { BerriesGpsPosition } from "./NavigationTypes";

export class LocationEngine {
  private watcher: Location.LocationSubscription | null = null;
  private lastPosition: BerriesGpsPosition | null = null;

  async requestPermission() {
    const permission = await Location.requestForegroundPermissionsAsync();

    if (!permission.granted) {
      throw new Error("Please allow location access for live navigation.");
    }

    return true;
  }

  async getCurrentPosition(): Promise<BerriesGpsPosition> {
    await this.requestPermission();

    const location = await Location.getCurrentPositionAsync({
  accuracy: Location.Accuracy.Balanced,
});

    const position = this.normalize(location);
    this.lastPosition = position;

    return position;
  }

  async startWatching(
    onLocation: (position: BerriesGpsPosition) => void,
    onError?: (error: any) => void
  ) {
    await this.requestPermission();

    this.stopWatching();

    this.watcher = await Location.watchPositionAsync(
  {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 1500,
    distanceInterval: 3,
    mayShowUserSettingsDialog: true,
  },
      (location) => {
        try {
          const next = this.normalize(location);

          if (!this.shouldAcceptLocation(next)) {
            return;
          }

          this.lastPosition = next;
          onLocation(next);
        } catch (error) {
          onError?.(error);
        }
      }
    );
  }

  stopWatching() {
    if (this.watcher) {
      this.watcher.remove();
      this.watcher = null;
    }
  }

  getLastPosition() {
    return this.lastPosition;
  }

  private shouldAcceptLocation(position: BerriesGpsPosition) {
    if (!position) return false;

    if (
      position.accuracy !== null &&
      position.accuracy !== undefined &&
      position.accuracy > 80
    ) {
      return false;
    }

    if (!this.lastPosition) return true;

    const movedMeters = this.distanceMeters(this.lastPosition, position);
    const timeDiff = Math.max(1, position.timestamp - this.lastPosition.timestamp);

    if (movedMeters > 300 && timeDiff < 3000) {
      return false;
    }

    return true;
  }

  private normalize(location: Location.LocationObject): BerriesGpsPosition {
    return {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      heading:
        typeof location.coords.heading === "number"
          ? location.coords.heading
          : null,
      speed:
        typeof location.coords.speed === "number"
          ? location.coords.speed
          : null,
      accuracy:
        typeof location.coords.accuracy === "number"
          ? location.coords.accuracy
          : null,
      timestamp: location.timestamp || Date.now(),
    };
  }

  private distanceMeters(a: BerriesGpsPosition, b: BerriesGpsPosition) {
    const r = 6371000;
    const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
    const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
    const lat1 = (a.latitude * Math.PI) / 180;
    const lat2 = (b.latitude * Math.PI) / 180;

    const value =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.sin(dLng / 2) *
        Math.sin(dLng / 2) *
        Math.cos(lat1) *
        Math.cos(lat2);

    return r * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
  }
}