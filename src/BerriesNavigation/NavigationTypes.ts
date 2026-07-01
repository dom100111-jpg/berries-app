export type BerriesLatLng = {
  latitude: number;
  longitude: number;
};

export type BerriesGpsPosition = BerriesLatLng & {
  heading: number | null;
  speed: number | null;
  accuracy: number | null;
  timestamp: number;
};

export type BerriesNavigationMode =
  | "driver_to_pickup"
  | "driver_to_dropoff"
  | "passenger_tracking_driver"
  | "passenger_to_dropoff"
  | "history";

export type BerriesRoadSignType =
  | "straight"
  | "turn_left"
  | "turn_right"
  | "slight_left"
  | "slight_right"
  | "sharp_left"
  | "sharp_right"
  | "u_turn"
  | "merge"
  | "fork_left"
  | "fork_right"
  | "keep_left"
  | "keep_right"
  | "roundabout"
  | "exit"
  | "arrive"
  | "unknown";

export type BerriesRoadSign = {
  type: BerriesRoadSignType;
  label: string;
  shortLabel: string;
  spokenText: string;
};

export type BerriesVoiceLanguage = {
  code: string;
  label: string;
  speechLocale: string;
};

export type BerriesTrafficLevel =
  | "unknown"
  | "free_flow"
  | "light"
  | "moderate"
  | "heavy"
  | "severe";

export type BerriesRoadAlertType =
  | "traffic"
  | "road_closure"
  | "construction"
  | "accident"
  | "police"
  | "hazard"
  | "traffic_light"
  | "speed_camera"
  | "toll"
  | "school_zone"
  | "railway_crossing"
  | "unknown";

export type BerriesRoadAlert = {
  id: string;
  type: BerriesRoadAlertType;
  title: string;
  description?: string | null;
  location?: BerriesLatLng | null;
  distanceMeters?: number | null;
  severity?: "low" | "medium" | "high" | "critical";
};

export type BerriesLaneGuidance = {
  available: boolean;
  laneCount?: number | null;
  recommendedLaneIndexes?: number[];
  laneText?: string;
  lanes?: string[];
  roadSigns?: BerriesRoadSign[];
};


export type BerriesNavigationDisplayMode =
  | "normal"
  | "idle_cruise"
  | "idle_minimap"
  | "arrival"
  | "off_route";

export type BerriesManeuverUrgency = "none" | "far" | "soon" | "now" | "arrival";

export type BerriesLaneModel = {
  directions: string[];
  active: boolean;
  recommended: boolean;
};

export type BerriesManeuverPrediction = {
  stepIndex: number;
  maneuverType: BerriesRoadSignType;
  maneuverIcon: string;
  instruction: string;
  roadName: string | null;
  roadShield: string | null;
  distanceMeters: number | null;
  distanceText: string;
  urgency: BerriesManeuverUrgency;
  laneText: string;
  lanes: BerriesLaneModel[];
  isCrucial: boolean;
  isMinor: boolean;
};

export type BerriesIdleNavigationState = {
  enabled: boolean;
  eligible: boolean;
  active: boolean;
  displayMode: BerriesNavigationDisplayMode;
  reason: string;
  showMinimap: boolean;
  dimMap: boolean;
  blackScreen: boolean;
  title: string;
  subtitle: string;
  distanceText: string;
  etaText: string;
  remainingText: string;
  nextWakeUpMeters: number | null;
  nextWakeUpSeconds: number | null;
};

export type BerriesRouteStep = {
  index: number;
  instruction: string;
  cleanInstruction?: string;
  spokenInstruction?: string;

  distanceText: string;
  durationText: string;
  distanceMeters: number;
  durationSeconds: number;

  maneuver: string | null;
  maneuverIcon?: string;
  roadSign?: BerriesRoadSign;

  roadName?: string | null;
  roadNameEnglish?: string | null;

  startLocation: BerriesLatLng;
  endLocation: BerriesLatLng;
  polyline: BerriesLatLng[];

  lanes?: string[];
  laneGuidance?: BerriesLaneGuidance;
  laneModels?: BerriesLaneModel[];
  roadShield?: string | null;
  maneuverType?: BerriesRoadSignType;
  isCrucialManeuver?: boolean;
  isMinorManeuver?: boolean;

  trafficLevel?: BerriesTrafficLevel;
  alerts?: BerriesRoadAlert[];
};

export type BerriesRouteAlternative = {
  id: string;
  distanceMeters: number;
  durationSeconds: number;
  summary: string;
  coords: BerriesLatLng[];
  distanceText?: string;
  durationText?: string;
  trafficLevel?: BerriesTrafficLevel;
  trafficDelaySeconds?: number;
  routeLabel?: "fastest" | "shortest" | "balanced" | "alternative";
  provider?: "google_routes" | "google_directions";
};

export type BerriesRoute = {
  origin: BerriesLatLng;
  destination: BerriesLatLng;

  coords: BerriesLatLng[];
  remainingCoords?: BerriesLatLng[];
  traveledCoords?: BerriesLatLng[];

  steps: BerriesRouteStep[];

  distanceText: string;
  durationText: string;
  distanceMeters: number;
  durationSeconds: number;

  trafficLevel?: BerriesTrafficLevel;
  alerts?: BerriesRoadAlert[];

  provider?:
    | "google_directions"
    | "google_routes"
    | "google_navigation_sdk"
    | "mock"
    | "apple_fallback"
    | "fallback";

  routeId?: string | null;
  polylineQuality?: "overview" | "high_quality";
  lastBuiltAt?: number;

  trafficDelaySeconds?: number;
  trafficDelayText?: string;

  tollRoad?: boolean;
  hasRoadClosure?: boolean;
  hasConstruction?: boolean;
  hasFerry?: boolean;
  hasHighway?: boolean;

  alternatives?: BerriesRouteAlternative[];
  selectedAlternativeId?: string | null;
  routeChoiceLabel?: "fastest" | "shortest" | "balanced" | "alternative";

  etaConfidence?: "low" | "medium" | "high";
  etaReason?: string;
  spatialCellId?: string | null;
};

export type BerriesRerouteReason =
  | "off_route"
  | "traffic"
  | "road_closed"
  | "missed_turn"
  | "manual"
  | "better_route_found";

export type BerriesCameraMode =
  | "overview"
  | "follow"
  | "recenter_transition"
  | "turn"
  | "lane"
  | "arrival"
  | "manual";

export type BerriesCameraSuggestion = {
  mode: BerriesCameraMode;
  center: BerriesLatLng;
  heading: number;
  pitch: number;
  zoom: number;
  durationMs: number;
};

export type BerriesVoicePrompt = {
  id: string;
  text: string;
  languageCode: string;
  speechLocale: string;
  distanceTriggerMeters: number;
  spokenAt?: number | null;
};

export type BerriesNavigationState = {
  mode: BerriesNavigationMode;
  isNavigating: boolean;

  currentPosition: BerriesGpsPosition | null;
  snappedPosition?: BerriesGpsPosition | null;

  route: BerriesRoute | null;

  currentStepIndex: number;
  currentStep: BerriesRouteStep | null;
  nextStep: BerriesRouteStep | null;

  distanceToStepMeters: number | null;
  distanceToNextStepMeters: number | null;
  distanceToDestinationMeters: number | null;

  remainingDistanceMeters: number;
  remainingDurationSeconds: number;

  offRoute: boolean;
  rerouteNeeded: boolean;
  rerouteReason?: BerriesRerouteReason | null;

  shouldRecenter: boolean;
  voiceEnabled: boolean;
  voiceLanguage: BerriesVoiceLanguage;

  trafficLevel: BerriesTrafficLevel;
  alerts: BerriesRoadAlert[];

  cameraSuggestion?: BerriesCameraSuggestion | null;
};

export type BerriesNavigationSnapshot = {
  isNavigating: boolean;

  route: BerriesRoute | null;

  currentStep: BerriesRouteStep | null;
  nextStep: BerriesRouteStep | null;
  currentStepIndex: number;

  maneuverIcon: string;
  maneuver: string | null;
  roadSign?: BerriesRoadSign | null;

  laneText: string;
  laneGuidance: string[];

  distanceToStepMeters: number | null;
  distanceToNextStepMeters: number | null;
  distanceToDestinationMeters: number | null;

  remainingDistanceMeters: number;
  remainingDurationSeconds: number;

  instruction: string;
  cleanInstruction: string;
  spokenInstruction: string;

  remainingRouteCoords: BerriesLatLng[];
  traveledRouteCoords: BerriesLatLng[];

  isOffRoute: boolean;
  rerouteNeeded: boolean;
  rerouteReason?: BerriesRerouteReason | null;

  trafficLevel: BerriesTrafficLevel;
  alerts: BerriesRoadAlert[];

  cameraSuggestion?: BerriesCameraSuggestion | null;
  voicePrompt?: BerriesVoicePrompt | null;

  etaConfidence?: "low" | "medium" | "high";
  etaReason?: string;
  offRouteMeters?: number;
  snapped?: boolean;
  routeProgress?: number;

  currentInstruction?: BerriesManeuverPrediction | null;
  nextInstruction?: BerriesManeuverPrediction | null;
  idleNavigation?: BerriesIdleNavigationState | null;
  displayMode?: BerriesNavigationDisplayMode;
};

export type BerriesTrafficInfo = {
  speedCategory?: string;
  delaySeconds?: number;
  congestionLevel?: string;
};

export type BerriesRouteIncident = {
  type: string;
  description: string;
  startIndex?: number;
  endIndex?: number;
};

export type BerriesRouteRestriction = {
  tollRoad?: boolean;
  ferry?: boolean;
  highway?: boolean;
};

export type BerriesEnhancedRoute = {
  traffic?: BerriesTrafficInfo;
  incidents?: BerriesRouteIncident[];
  restrictions?: BerriesRouteRestriction;
  alternatives?: BerriesRouteAlternative[];
  selectedAlternativeId?: string | null;
  routeChoiceLabel?: "fastest" | "shortest" | "balanced" | "alternative";

  etaConfidence?: "low" | "medium" | "high";
  etaReason?: string;
  spatialCellId?: string | null;
};
export type BerriesVehicleMarkerMode = "parked" | "navigation";

export type BerriesVehicleMarker = {
  mode: BerriesVehicleMarkerMode;
  coordinate: BerriesLatLng;
  heading: number;
  anchor: { x: number; y: number };
  imageKey: "parked_suv" | "navigation_suv";
  visible: boolean;
};
