export type BerriesMapPoint = {
  latitude: number;
  longitude: number;
};

export type BerriesMapRole = "driver" | "customer";

export type BerriesMapRoutePhase =
  | "idle"
  | "searching"
  | "preview"
  | "to_pickup"
  | "arrived_pickup"
  | "to_dropoff"
  | "arrived_destination"
  | "rerouting"
  | "completed";

export type BerriesMapCameraMode =
  | "driver_follow"
  | "passenger_follow"
  | "turn_focus";

export type BerriesMapCameraTarget = {
  mode: BerriesMapCameraMode;
  center: BerriesMapPoint;
  heading: number;
  pitch: number;
  zoom: number;
  durationMs: number;
};
