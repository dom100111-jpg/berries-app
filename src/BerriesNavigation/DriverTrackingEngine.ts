import * as Location from "expo-location";
import { BerriesGpsPosition } from "./NavigationTypes";

export class DriverTrackingEngine {
  private watcher: Location.LocationSubscription | null = null;

  private lastPosition: BerriesGpsPosition | null = null;

  async start(
    onLocation: (position: BerriesGpsPosition) => void
  ) {
    this.stop();
    const permission =
      await Location.requestForegroundPermissionsAsync();

    if (!permission.granted) {
      throw new Error(
        "Location permission is required for driver tracking."
      );
    }

    const first =
      await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.BestForNavigation,
      });

    const firstPosition: BerriesGpsPosition = {
      latitude: first.coords.latitude,
      longitude: first.coords.longitude,
      heading:
        typeof first.coords.heading === "number"
          ? first.coords.heading
          : 0,
      speed:
        typeof first.coords.speed === "number"
          ? first.coords.speed
          : 0,
      accuracy:
        typeof first.coords.accuracy === "number"
          ? first.coords.accuracy
          : 0,
      timestamp: first.timestamp,
    };

    this.lastPosition = firstPosition;

    onLocation(firstPosition);

    this.watcher =
      await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,

          timeInterval: 1000,

          distanceInterval: 1,
        },
        (location) => {
          const nextPosition: BerriesGpsPosition = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,

            heading:
              typeof location.coords.heading === "number"
                ? location.coords.heading
                : this.lastPosition?.heading || 0,

            speed:
              typeof location.coords.speed === "number"
                ? location.coords.speed
                : this.lastPosition?.speed || 0,

            accuracy:
              typeof location.coords.accuracy === "number"
                ? location.coords.accuracy
                : 0,

            timestamp:
              location.timestamp || Date.now(),
          };

          const smoothed =
            this.smoothPosition(nextPosition);

          this.lastPosition = smoothed;

          onLocation(smoothed);
        }
      );
  }

  stop() {
    if (this.watcher) {
      this.watcher.remove();
      this.watcher = null;
    }
  }

  private smoothPosition(
    current: BerriesGpsPosition
  ): BerriesGpsPosition {
    if (!this.lastPosition) {
      return current;
    }

    return {
      ...current,

      latitude:
        this.lastPosition.latitude * 0.25 +
        current.latitude * 0.75,

      longitude:
        this.lastPosition.longitude * 0.25 +
        current.longitude * 0.75,
    };
  }

  calculateETA(
    remainingDistanceMeters: number,
    speedMetersPerSecond: number
  ) {
    if (
      !speedMetersPerSecond ||
      speedMetersPerSecond <= 0
    ) {
      return null;
    }

    return Math.round(
      remainingDistanceMeters /
        speedMetersPerSecond
    );
  }

  isMoving(position: BerriesGpsPosition) {
    return (position.speed || 0) > 1;
  }

  isStopped(position: BerriesGpsPosition) {
    return (position.speed || 0) < 0.5;
  }
}