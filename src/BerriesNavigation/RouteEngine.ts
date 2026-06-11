// src/BerriesNavigation/RouteEngine.ts

import Constants from "expo-constants";
import {
  BerriesLatLng,
  BerriesRoadAlert,
  BerriesRoute,
  BerriesRouteAlternative,
  BerriesRouteStep,
  BerriesTrafficLevel,
} from "./NavigationTypes";

const GOOGLE_MAPS_API_KEY =
  Constants.expoConfig?.extra?.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
  "";

type BuildRouteOptions = {
  alternatives?: boolean;
  avoidTolls?: boolean;
  avoidHighways?: boolean;
  avoidFerries?: boolean;
  languageCode?: string;
};

export class RouteEngine {
  async buildRoute(
    origin: BerriesLatLng,
    destination: BerriesLatLng,
    options: BuildRouteOptions = {}
  ): Promise<BerriesRoute> {
    if (!GOOGLE_MAPS_API_KEY) {
      return this.fallbackRoute(origin, destination);
    }

    try {
      return await this.buildGoogleRoutesApiRoute(origin, destination, options);
    } catch (error) {
      console.log("GOOGLE ROUTES API ERROR", error);

      try {
        return await this.buildGoogleDirectionsRoute(origin, destination);
      } catch (fallbackError) {
        console.log("GOOGLE DIRECTIONS FALLBACK ERROR", fallbackError);
        return this.fallbackRoute(origin, destination);
      }
    }
  }

  async reroute(
    currentPosition: BerriesLatLng,
    destination: BerriesLatLng,
    options: BuildRouteOptions = {}
  ) {
    return this.buildRoute(currentPosition, destination, {
      ...options,
      alternatives: true,
    });
  }

  private async buildGoogleRoutesApiRoute(
    origin: BerriesLatLng,
    destination: BerriesLatLng,
    options: BuildRouteOptions
  ): Promise<BerriesRoute> {
    const response = await fetch(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
          "X-Goog-FieldMask":
            "routes.duration,routes.staticDuration,routes.distanceMeters,routes.description,routes.routeLabels,routes.polyline.encodedPolyline,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration,routes.legs.steps.navigationInstruction,routes.legs.steps.polyline.encodedPolyline,routes.legs.steps.startLocation,routes.legs.steps.endLocation,routes.travelAdvisory,routes.legs.travelAdvisory",
        },
        body: JSON.stringify({
          origin: {
            location: {
              latLng: {
                latitude: origin.latitude,
                longitude: origin.longitude,
              },
            },
          },
          destination: {
            location: {
              latLng: {
                latitude: destination.latitude,
                longitude: destination.longitude,
              },
            },
          },
          travelMode: "DRIVE",
          routingPreference: "TRAFFIC_AWARE_OPTIMAL",
          computeAlternativeRoutes: options.alternatives ?? true,
          languageCode: options.languageCode || "en",
          units: "METRIC",
          polylineQuality: "HIGH_QUALITY",
          polylineEncoding: "ENCODED_POLYLINE",
          routeModifiers: {
            avoidTolls: options.avoidTolls ?? false,
            avoidHighways: options.avoidHighways ?? false,
            avoidFerries: options.avoidFerries ?? false,
          },
        }),
      }
    );

    const json = await response.json();

    if (!response.ok || !json?.routes?.length) {
      throw new Error(json?.error?.message || "No route found.");
    }

    const mainRoute = json.routes[0];

    const coords = mainRoute?.polyline?.encodedPolyline
      ? this.decodePolyline(mainRoute.polyline.encodedPolyline)
      : [origin, destination];

    const stepsRaw =
      mainRoute?.legs?.flatMap((leg: any) => leg.steps || []) || [];

    const alerts = this.extractRoutesAlerts(mainRoute);

    const steps: BerriesRouteStep[] = stepsRaw.map((step: any, index: number) => {
      const instruction =
        step?.navigationInstruction?.instructions ||
        step?.navigationInstruction?.maneuver ||
        "Continue";

      const cleanInstruction = this.cleanInstruction(instruction);
      const maneuver = step?.navigationInstruction?.maneuver || null;
      const roadName = this.extractRoadName(cleanInstruction);

      const distanceMeters = Number(step?.distanceMeters || 0);
      const durationSeconds = this.parseGoogleDuration(step?.staticDuration);

      const polyline = step?.polyline?.encodedPolyline
        ? this.decodePolyline(step.polyline.encodedPolyline)
        : [];

      const lanes = this.extractLaneGuidanceFromManeuver(maneuver);

      return {
        index,
        instruction: cleanInstruction,
        cleanInstruction,
        spokenInstruction: cleanInstruction,

        distanceText: this.formatDistance(distanceMeters),
        durationText: this.formatDuration(durationSeconds),

        distanceMeters,
        durationSeconds,

        maneuver,
        maneuverIcon: this.maneuverIcon(maneuver),

        roadName,
        roadNameEnglish: roadName,

        startLocation: this.parseRoutesApiLatLng(step?.startLocation?.latLng) || origin,
        endLocation:
          this.parseRoutesApiLatLng(step?.endLocation?.latLng) || destination,

        polyline,

        lanes,
        laneGuidance: {
          available: lanes.length > 0,
          lanes,
          laneText: this.laneText(lanes),
        },

        trafficLevel: this.detectRoutesTrafficLevel(mainRoute),
        alerts,
      };
    });

    const durationSeconds = this.parseGoogleDuration(mainRoute?.duration);
    const staticDurationSeconds = this.parseGoogleDuration(
      mainRoute?.staticDuration
    );
    const trafficDelaySeconds = Math.max(
      0,
      durationSeconds - staticDurationSeconds
    );

    const alternatives: BerriesRouteAlternative[] = (json.routes || [])
      .slice(1)
      .map((route: any, index: number) => ({
        id: `alternative-${index + 1}`,
        distanceMeters: Number(route?.distanceMeters || 0),
        durationSeconds: this.parseGoogleDuration(route?.duration),
        summary: route?.description || `Alternative ${index + 1}`,
        coords: route?.polyline?.encodedPolyline
          ? this.decodePolyline(route.polyline.encodedPolyline)
          : [],
      }));

    return {
      origin,
      destination,

      coords,
      remainingCoords: coords,
      traveledCoords: [],

      steps,

      distanceText: this.formatDistance(Number(mainRoute?.distanceMeters || 0)),
      durationText: this.formatDuration(durationSeconds),

      distanceMeters: Number(mainRoute?.distanceMeters || 0),
      durationSeconds,

      trafficDelaySeconds,
      trafficDelayText: trafficDelaySeconds
        ? this.formatDuration(trafficDelaySeconds)
        : "No major delays",

      tollRoad: this.routeHasLabel(mainRoute, "TOLL"),
      hasRoadClosure: alerts.some((item) => item.type === "road_closure"),
      hasConstruction: alerts.some((item) => item.type === "construction"),
      hasFerry: this.routeHasLabel(mainRoute, "FERRY"),
      hasHighway: this.routeHasLabel(mainRoute, "HIGHWAY"),

      alternatives,

      trafficLevel: this.detectTrafficLevel(staticDurationSeconds, durationSeconds),
      alerts,

      provider: "google_routes",
      routeId: mainRoute?.routeToken || null,
      polylineQuality: "high_quality",
      lastBuiltAt: Date.now(),
    };
  }

  private async buildGoogleDirectionsRoute(
    origin: BerriesLatLng,
    destination: BerriesLatLng
  ): Promise<BerriesRoute> {
    const originText = `${origin.latitude},${origin.longitude}`;
    const destinationText = `${destination.latitude},${destination.longitude}`;

    const url =
      `https://maps.googleapis.com/maps/api/directions/json?origin=${originText}` +
      `&destination=${destinationText}` +
      `&mode=driving` +
      `&alternatives=true` +
      `&departure_time=now` +
      `&traffic_model=best_guess` +
      `&language=en` +
      `&units=metric` +
      `&key=${GOOGLE_MAPS_API_KEY}`;

    const response = await fetch(url);
    const json = await response.json();

    const allRoutes = json?.routes || [];
    const route = allRoutes[0];
    const leg = route?.legs?.[0];

    if (!route || !leg) {
      return this.fallbackRoute(origin, destination);
    }

    const coords = route?.overview_polyline?.points
      ? this.decodePolyline(route.overview_polyline.points)
      : [origin, destination];

    const steps: BerriesRouteStep[] = Array.isArray(leg.steps)
      ? leg.steps.map((step: any, index: number) => {
          const instruction = this.cleanInstruction(step.html_instructions);
          const maneuver = step.maneuver || null;
          const roadName = this.extractRoadName(instruction);
          const lanes = this.extractLaneGuidanceFromManeuver(maneuver);

          return {
            index,
            instruction,
            cleanInstruction: instruction,
            spokenInstruction: instruction,

            distanceText: step.distance?.text || "",
            durationText: step.duration_in_traffic?.text || step.duration?.text || "",

            distanceMeters: Number(step.distance?.value || 0),
            durationSeconds: Number(
              step.duration_in_traffic?.value || step.duration?.value || 0
            ),

            maneuver,
            maneuverIcon: this.maneuverIcon(maneuver),

            roadName,
            roadNameEnglish: roadName,

            startLocation: {
              latitude: Number(step.start_location.lat),
              longitude: Number(step.start_location.lng),
            },
            endLocation: {
              latitude: Number(step.end_location.lat),
              longitude: Number(step.end_location.lng),
            },

            polyline: step.polyline?.points
              ? this.decodePolyline(step.polyline.points)
              : [],

            lanes,
            laneGuidance: {
              available: lanes.length > 0,
              lanes,
              laneText: this.laneText(lanes),
            },

            trafficLevel: this.detectTrafficLevel(
              Number(step.duration?.value || 0),
              Number(step.duration_in_traffic?.value || step.duration?.value || 0)
            ),
            alerts: this.extractDirectionsAlerts(step),
          };
        })
      : [];

    const durationNormal = Number(leg.duration?.value || 0);
    const durationTraffic = Number(leg.duration_in_traffic?.value || durationNormal);
    const trafficDelaySeconds = Math.max(0, durationTraffic - durationNormal);

    const alternatives: BerriesRouteAlternative[] = allRoutes
      .slice(1)
      .map((alternative: any, index: number) => ({
        id: `alt-${index + 1}`,
        distanceMeters: Number(alternative?.legs?.[0]?.distance?.value || 0),
        durationSeconds: Number(
          alternative?.legs?.[0]?.duration_in_traffic?.value ||
            alternative?.legs?.[0]?.duration?.value ||
            0
        ),
        summary: alternative?.summary || `Alternative ${index + 1}`,
        coords: alternative?.overview_polyline?.points
          ? this.decodePolyline(alternative.overview_polyline.points)
          : [],
      }));

    return {
      origin,
      destination,

      coords,
      remainingCoords: coords,
      traveledCoords: [],

      steps,

      distanceText: leg.distance?.text || "",
      durationText: leg.duration_in_traffic?.text || leg.duration?.text || "",

      distanceMeters: Number(leg.distance?.value || 0),
      durationSeconds: durationTraffic,

      trafficDelaySeconds,
      trafficDelayText: trafficDelaySeconds
        ? `${Math.round(trafficDelaySeconds / 60)} min traffic delay`
        : "No major delays",

      tollRoad: steps.some((step) =>
        step.alerts?.some((alert) => alert.type === "toll")
      ),
      hasRoadClosure: false,
      hasConstruction: false,
      hasFerry: false,
      hasHighway: steps.some((step) =>
        String(step.roadName || "").toLowerCase().includes("highway")
      ),

      alternatives,

      trafficLevel: this.detectTrafficLevel(durationNormal, durationTraffic),
      alerts: [],

      provider: "google_directions",
      routeId: null,
      polylineQuality: "overview",
      lastBuiltAt: Date.now(),
    };
  }

  getCurrentStep(route: BerriesRoute | null, position: BerriesLatLng) {
    if (!route || route.steps.length === 0) return null;

    let closestStep = route.steps[0];
    let closestDistance = Number.MAX_SAFE_INTEGER;

    for (const step of route.steps) {
      const points = step.polyline.length ? step.polyline : [step.endLocation];

      for (const point of points) {
        const distance = this.distanceMeters(position, point);

        if (distance < closestDistance) {
          closestDistance = distance;
          closestStep = step;
        }
      }
    }

    return closestStep;
  }

  getCurrentStepIndex(route: BerriesRoute | null, position: BerriesLatLng) {
    const step = this.getCurrentStep(route, position);
    return step?.index || 0;
  }

  getRemainingRouteCoords(route: BerriesRoute | null, position: BerriesLatLng) {
    if (!route?.coords?.length) return [];

    let nearestIndex = 0;
    let nearestDistance = Number.MAX_SAFE_INTEGER;

    route.coords.forEach((point, index) => {
      const d = this.distanceMeters(position, point);

      if (d < nearestDistance) {
        nearestDistance = d;
        nearestIndex = index;
      }
    });

    return route.coords.slice(nearestIndex);
  }

  getTraveledRouteCoords(route: BerriesRoute | null, position: BerriesLatLng) {
    if (!route?.coords?.length) return [];

    let nearestIndex = 0;
    let nearestDistance = Number.MAX_SAFE_INTEGER;

    route.coords.forEach((point, index) => {
      const d = this.distanceMeters(position, point);

      if (d < nearestDistance) {
        nearestDistance = d;
        nearestIndex = index;
      }
    });

    return route.coords.slice(0, nearestIndex + 1);
  }

  distanceMeters(a: BerriesLatLng, b: BerriesLatLng) {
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

  distanceToDestination(position: BerriesLatLng, route: BerriesRoute | null) {
    if (!route) return null;

    const remaining = this.getRemainingRouteCoords(route, position);

    if (remaining.length < 2) {
      return this.distanceMeters(position, route.destination);
    }

    let total = this.distanceMeters(position, remaining[0]);

    for (let i = 0; i < remaining.length - 1; i++) {
      total += this.distanceMeters(remaining[i], remaining[i + 1]);
    }

    return total;
  }

  distanceToNextStep(position: BerriesLatLng, route: BerriesRoute | null) {
    const step = this.getCurrentStep(route, position);
    if (!step) return null;

    return this.distanceMeters(position, step.endLocation);
  }

  isNearDestination(position: BerriesLatLng, destination: BerriesLatLng) {
    return this.distanceMeters(position, destination) <= 40;
  }

  isOffRoute(position: BerriesLatLng, route: BerriesRoute | null) {
    if (!route || route.coords.length === 0) return false;

    const nearest = Math.min(
      ...route.coords.map((point) => this.distanceMeters(position, point))
    );

    return nearest > 65;
  }

  shouldReroute(position: BerriesLatLng, route: BerriesRoute | null) {
  if (!route) return false;
  if (route.provider === "mock") return false;
  if (!route.coords?.length) return false;

  return this.isOffRoute(position, route);
}

  private fallbackRoute(
    origin: BerriesLatLng,
    destination: BerriesLatLng
  ): BerriesRoute {
    const meters = this.distanceMeters(origin, destination);

    return {
      origin,
      destination,

      coords: [origin, destination],
      remainingCoords: [origin, destination],
      traveledCoords: [],

      steps: [
        {
          index: 0,
          instruction: "Continue to destination",
          cleanInstruction: "Continue to destination",
          spokenInstruction: "Continue to destination",

          distanceText: `${Math.round(meters)} m`,
          durationText: "",

          distanceMeters: meters,
          durationSeconds: 0,

          maneuver: "straight",
          maneuverIcon: "↑",

          roadName: null,
          roadNameEnglish: null,

          startLocation: origin,
          endLocation: destination,
          polyline: [origin, destination],

          lanes: [],
          laneGuidance: {
            available: false,
            lanes: [],
            laneText: "",
          },

          trafficLevel: "unknown",
          alerts: [],
        },
      ],

      distanceText: `${Math.round(meters)} m`,
      durationText: "",

      distanceMeters: meters,
      durationSeconds: 0,

      trafficDelaySeconds: 0,
      trafficDelayText: "",

      tollRoad: false,
      hasRoadClosure: false,
      hasConstruction: false,
      hasFerry: false,
      hasHighway: false,

      alternatives: [],

      trafficLevel: "unknown",
      alerts: [],

      provider: "mock",
      routeId: null,
      polylineQuality: "overview",
      lastBuiltAt: Date.now(),
    };
  }

  private parseGoogleDuration(value?: string | null) {
    if (!value) return 0;
    return Number(String(value).replace("s", "")) || 0;
  }

  private parseRoutesApiLatLng(value?: any): BerriesLatLng | null {
    if (!value) return null;

    return {
      latitude: Number(value.latitude),
      longitude: Number(value.longitude),
    };
  }

  private formatDistance(meters: number) {
    if (!meters || !Number.isFinite(meters)) return "";

    if (meters < 1000) {
      return `${Math.round(meters)} m`;
    }

    return `${(meters / 1000).toFixed(1)} km`;
  }

  private formatDuration(seconds: number) {
    if (!seconds || !Number.isFinite(seconds)) return "";

    const minutes = Math.max(1, Math.round(seconds / 60));

    if (minutes < 60) return `${minutes} min`;

    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;

    return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
  }

  private cleanInstruction(value?: string | null) {
    return String(value || "Continue")
      .replace(/<div[^>]*>/g, ". ")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  private extractRoadName(instruction: string) {
    const onto = instruction.match(/onto\s+(.+)$/i);
    if (onto?.[1]) return onto[1].trim();

    const toward = instruction.match(/toward\s+(.+)$/i);
    if (toward?.[1]) return toward[1].trim();

    return null;
  }

  private maneuverIcon(maneuver?: string | null) {
    const safe = String(maneuver || "").toLowerCase();

    if (safe.includes("left")) return "←";
    if (safe.includes("right")) return "→";
    if (safe.includes("uturn") || safe.includes("u_turn")) return "↶";
    if (safe.includes("roundabout")) return "⟳";
    if (safe.includes("merge")) return "⇢";
    if (safe.includes("fork")) return "⑂";
    if (safe.includes("straight")) return "↑";

    return "↑";
  }

  private extractLaneGuidanceFromManeuver(maneuver?: string | null): string[] {
    const safe = String(maneuver || "").toLowerCase();

    if (safe.includes("left")) return ["left"];
    if (safe.includes("right")) return ["right"];
    if (safe.includes("straight")) return ["straight"];
    if (safe.includes("merge")) return ["merge"];

    return [];
  }

  private laneText(lanes: string[]) {
    if (!lanes.length) return "";

    if (lanes.includes("left")) return "Use the left lane";
    if (lanes.includes("right")) return "Use the right lane";
    if (lanes.includes("merge")) return "Prepare to merge";
    if (lanes.includes("straight")) return "Keep straight";

    return "";
  }

  private detectTrafficLevel(
    normalSeconds: number,
    trafficSeconds: number
  ): BerriesTrafficLevel {
    if (!normalSeconds || !trafficSeconds) return "unknown";

    const ratio = trafficSeconds / normalSeconds;

    if (ratio < 1.1) return "free_flow";
    if (ratio < 1.25) return "light";
    if (ratio < 1.55) return "moderate";
    if (ratio < 2) return "heavy";

    return "severe";
  }

  private detectRoutesTrafficLevel(route: any): BerriesTrafficLevel {
    const duration = this.parseGoogleDuration(route?.duration);
    const staticDuration = this.parseGoogleDuration(route?.staticDuration);

    return this.detectTrafficLevel(staticDuration, duration);
  }

  private routeHasLabel(route: any, label: string) {
    const labels = (route?.routeLabels || []).map((item: any) =>
      String(item).toUpperCase()
    );

    return labels.some((item: string) => item.includes(label));
  }

  private extractRoutesAlerts(route: any): BerriesRoadAlert[] {
    const alerts: BerriesRoadAlert[] = [];

    if (this.routeHasLabel(route, "TOLL")) {
      alerts.push({
        id: "route-toll",
        type: "toll",
        title: "Toll road on route",
        severity: "medium",
      });
    }

    if (this.routeHasLabel(route, "FERRY")) {
      alerts.push({
        id: "route-ferry",
        type: "hazard",
        title: "Ferry route ahead",
        severity: "medium",
      });
    }

    return alerts;
  }

  private extractDirectionsAlerts(step: any): BerriesRoadAlert[] {
    const instruction = this.cleanInstruction(step?.html_instructions);
    const lower = instruction.toLowerCase();

    const alerts: BerriesRoadAlert[] = [];

    if (lower.includes("toll")) {
      alerts.push({
        id: `toll-${step?.start_location?.lat}-${step?.start_location?.lng}`,
        type: "toll",
        title: "Toll road ahead",
        description: instruction,
        location: step?.start_location
          ? {
              latitude: Number(step.start_location.lat),
              longitude: Number(step.start_location.lng),
            }
          : null,
        severity: "medium",
      });
    }

    return alerts;
  }

  private decodePolyline(encoded: string): BerriesLatLng[] {
    let index = 0;
    let lat = 0;
    let lng = 0;
    const coordinates: BerriesLatLng[] = [];

    while (index < encoded.length) {
      let b;
      let shift = 0;
      let result = 0;

      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);

      const dlat = result & 1 ? ~(result >> 1) : result >> 1;
      lat += dlat;

      shift = 0;
      result = 0;

      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);

      const dlng = result & 1 ? ~(result >> 1) : result >> 1;
      lng += dlng;

      coordinates.push({
        latitude: lat / 1e5,
        longitude: lng / 1e5,
      });
    }

    return coordinates;
  }
}