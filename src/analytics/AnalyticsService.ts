// src/analytics/AnalyticsService.ts
// ENTERPRISE EDITION - Analytics Service with pluggable providers
// Supports PostHog, Firebase, or custom providers.

import { Platform } from "react-native";
import Constants from "expo-constants";

// --- TYPES ---
export type AnalyticsEvent = {
  name: string;
  properties?: Record<string, any>;
  timestamp?: number;
  userId?: string | null;
};

export type AnalyticsUser = {
  id: string;
  email?: string;
  phone?: string;
  name?: string;
  role?: "rider" | "driver" | "admin";
};

export interface AnalyticsProvider {
  identify(user: AnalyticsUser): void;
  track(event: AnalyticsEvent): void;
  reset(): void;
}

// --- POSTHOG PROVIDER (example) ---
class PostHogProvider implements AnalyticsProvider {
  private client: any = null;

  constructor(apiKey: string, host: string = "https://app.posthog.com") {
    // In production, initialize PostHog client here
    // this.client = new PostHogClient(apiKey, { host });
  }

  identify(user: AnalyticsUser): void {
    if (!this.client) return;
    // this.client.identify(user.id, { ...user });
    console.log("[Analytics] Identify:", user.id);
  }

  track(event: AnalyticsEvent): void {
    if (!this.client) return;
    // this.client.capture(event.name, event.properties);
    console.log("[Analytics] Track:", event.name, event.properties);
  }

  reset(): void {
    if (!this.client) return;
    // this.client.reset();
    console.log("[Analytics] Reset");
  }
}

// --- FIREBASE PROVIDER (example) ---
class FirebaseProvider implements AnalyticsProvider {
  constructor() {
    // In production, initialize Firebase Analytics here
  }

  identify(user: AnalyticsUser): void {
    // Firebase uses setUserId
    console.log("[Analytics] Firebase identify:", user.id);
  }

  track(event: AnalyticsEvent): void {
    // Firebase uses logEvent
    console.log("[Analytics] Firebase track:", event.name);
  }

  reset(): void {
    console.log("[Analytics] Firebase reset");
  }
}

// --- MAIN SERVICE ---
export class AnalyticsService {
  private static instance: AnalyticsService | null = null;
  private provider: AnalyticsProvider | null = null;
  private userId: string | null = null;
  private isEnabled = true;

  private constructor() {
    // Initialize with PostHog by default, or switch to Firebase
    const apiKey = Constants.expoConfig?.extra?.EXPO_PUBLIC_POSTHOG_KEY as string;
    if (apiKey) {
      this.provider = new PostHogProvider(apiKey);
      console.log("[Analytics] Using PostHog provider");
    } else {
      // Fallback to Firebase or no-op
      this.provider = new FirebaseProvider();
      console.log("[Analytics] Using Firebase provider");
    }
  }

  static getInstance(): AnalyticsService {
    if (!AnalyticsService.instance) {
      AnalyticsService.instance = new AnalyticsService();
    }
    return AnalyticsService.instance;
  }

  setEnabled(enabled: boolean) {
    this.isEnabled = enabled;
  }

  identify(user: AnalyticsUser) {
    if (!this.isEnabled || !this.provider) return;
    this.userId = user.id;
    this.provider.identify(user);
  }

  track(eventName: string, properties?: Record<string, any>) {
    if (!this.isEnabled || !this.provider) return;

    const event: AnalyticsEvent = {
      name: eventName,
      properties: {
        ...properties,
        platform: Platform.OS,
        appVersion: Constants.expoConfig?.version || "unknown",
        timestamp: Date.now(),
      },
      userId: this.userId,
    };

    this.provider.track(event);
  }

  trackTrip(trip: {
    id: string;
    riderId: string;
    driverId: string;
    fare: number;
    distance: number;
    duration: number;
    status: string;
  }) {
    this.track("trip_completed", {
      trip_id: trip.id,
      rider_id: trip.riderId,
      driver_id: trip.driverId,
      fare: trip.fare,
      distance_km: trip.distance,
      duration_min: Math.round(trip.duration / 60),
      status: trip.status,
    });
  }

  trackError(error: Error, context?: string) {
    this.track("app_error", {
      message: error.message,
      stack: error.stack,
      context,
    });
  }

  reset() {
    if (!this.isEnabled || !this.provider) return;
    this.userId = null;
    this.provider.reset();
  }
}

// --- SINGLETON EXPORT ---
export const analytics = AnalyticsService.getInstance();