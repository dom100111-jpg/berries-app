import { CameraEngine } from "./CameraEngine";
import { DriverTrackingEngine } from "./DriverTrackingEngine";
import { HeadingEngine } from "./HeadingEngine";
import { LaneGuidanceEngine } from "./LaneGuidanceEngine";
import { LocationEngine } from "./LocationEngine";
import { NavigationEngine } from "./NavigationEngine";
import { PassengerTrackingEngine } from "./PassengerTrackingEngine";
import { RealTimeEngine } from "./RealTimeEngine";
import { RouteEngine } from "./RouteEngine";
import { SafetyEngine } from "./SafetyEngine";
import { TripEngine } from "./TripEngine";
import { VoiceEngine } from "./VoiceEngine";
import { supabase } from "../lib/supabase";

export class BerriesNavigationEngine {
  location = new LocationEngine();

  heading = new HeadingEngine();

  realtime = new RealTimeEngine(supabase);

  route = new RouteEngine();

  voice = new VoiceEngine();

  lane = new LaneGuidanceEngine();

  camera = new CameraEngine();

  driverTracking = new DriverTrackingEngine();

  passengerTracking = new PassengerTrackingEngine();

  trip = new TripEngine();

  safety = new SafetyEngine();

  navigation: NavigationEngine;

  constructor() {
    this.navigation = new NavigationEngine(
      this.route,
      this.voice,
      this.lane
    );
  }

 async initialize() {
  return;
}

  async buildRoute(
    origin: {
      latitude: number;
      longitude: number;
    },
    destination: {
      latitude: number;
      longitude: number;
    }
  ) {
    return this.route.buildRoute(
      origin,
      destination
    );
  }

  async startNavigation(route: any) {
    await this.navigation.start(route);

    this.camera.startFollowing();
  }

  stopNavigation() {
    this.navigation.stop();

    this.camera.stopFollowing();
  }

  getSnapshot(position: any) {
    return this.navigation.update(position);
  }

  isNavigating() {
    return this.navigation.isNavigating();
  }

  shouldReroute(position: any, route: any) {
    return this.route.shouldReroute(
      position,
      route
    );
  }

  isNearDestination(
    position: any,
    destination: any
  ) {
    return this.route.isNearDestination(
      position,
      destination
    );
  }

  getDriverCamera(
    position: any,
    distanceToTurn?: number | null,
    distanceToDestination?: number | null
  ) {
    return this.camera.getDriverCamera(
      position,
      distanceToTurn,
      distanceToDestination
    );
  }

  getPassengerCamera(position: any) {
    return this.camera.getPassengerCamera(
      position
    );
  }

  getOverviewCamera(position: any) {
    return this.camera.getOverviewCamera(
      position
    );
  }
}