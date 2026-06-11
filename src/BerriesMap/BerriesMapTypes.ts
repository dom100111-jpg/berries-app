// src/BerriesMap/BerriesMapTypes.ts

export type BerriesMapPoint = {
  latitude: number;
  longitude: number;
};

export type BerriesMapCameraMode =
  | "search_area"
  | "overview"
  | "driver_follow"
  | "passenger_follow"
  | "turn_focus"
  | "lane_focus"
  | "arrival_focus"
  | "manual";

export type BerriesMapTripStatus =
  | "requested"
  | "searching"
  | "accepted"
  | "assigned"
  | "arrived"
  | "picked_up"
  | "in_progress"
  | "completed"
  | "cancelled";

export type BerriesMapRole = "customer" | "driver" | "history";

export type BerriesMapRoutePhase =
  | "searching"
  | "driver_to_pickup"
  | "pickup_to_dropoff"
  | "completed"
  | "cancelled";

export type BerriesMapCameraTarget = {
  center: BerriesMapPoint;
  heading: number;
  pitch: number;
  zoom: number;
  durationMs: number;
  mode: BerriesMapCameraMode;
};

export type BerriesMapRouteGeometry = {
  fullRoute: BerriesMapPoint[];
  traveledRoute: BerriesMapPoint[];
  remainingRoute: BerriesMapPoint[];
};

export type BerriesMapDriverMarker = {
  id: string;
  providerId: string;
  vehicleId?: string | null;
  name?: string | null;
  point: BerriesMapPoint;
  heading: number;
  etaText?: string;
  distanceText?: string;
  isAccepted?: boolean;
};

export type BerriesMapInstruction = {
  title: string;
  subtitle?: string;
  maneuverIcon?: string;
  distanceText?: string;
  roadName?: string | null;
  laneText?: string;
  showForDriverOnly?: boolean;
};

export type BerriesMapState = {
  role: BerriesMapRole;
  status: BerriesMapTripStatus;
  phase: BerriesMapRoutePhase;

  pickupPoint: BerriesMapPoint | null;
  dropoffPoint: BerriesMapPoint | null;
  driverPoint: BerriesMapPoint | null;

  driverHeading: number;

  route: BerriesMapRouteGeometry;

  drivers: BerriesMapDriverMarker[];

  instruction: BerriesMapInstruction | null;

  shouldShowDriverControls: boolean;
  shouldShowCustomerActions: boolean;
  shouldShowLaneGuidance: boolean;
  shouldUseVoice: boolean;
};