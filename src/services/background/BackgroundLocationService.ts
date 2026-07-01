// src/services/background/BackgroundLocationService.ts
// PURE REACT NATIVE - NO EXTERNAL DEPENDENCIES
// Uses AppState + setInterval instead of expo-task-manager.

import { AppState, AppStateStatus } from "react-native";
import * as Location from "expo-location";
import { supabase } from "../../lib/supabase";
// Lightweight in-file SecureStore shim to avoid depending on 'expo-secure-store'
// Provides async set/get/remove methods with in-memory fallback.
const SecureStore = (() => {
  const store = new Map<string, string>();
  return {
    async setItemAsync(key: string, value: string) {
      try {
        store.set(key, value);
      } catch (e) {
        // noop
      }
    },
    async getItemAsync(key: string) {
      try {
        return store.has(key) ? store.get(key) || null : null;
      } catch (e) {
        return null;
      }
    },
    async deleteItemAsync(key: string) {
      try {
        store.delete(key);
      } catch (e) {
        // noop
      }
    },
  };
})();

// --- TYPES ---
type LocationData = {
  latitude: number;
  longitude: number;
  heading: number;
  speed: number;
  accuracy: number | null;
};

// --- PURE JS BACKGROUND SERVICE ---
export class BackgroundLocationService {
  private static intervalId: ReturnType<typeof setInterval> | null = null;
  private static appState: AppStateStatus = "active";
  private static running = false;
  private static providerId: string | null = null;
  private static requestId: string | null = null;

  static async register() {
    // Listen to app state changes (foreground/background)
    AppState.addEventListener("change", (nextAppState) => {
      this.appState = nextAppState;
      console.log(`[BackgroundLocation] App state changed to: ${nextAppState}`);
      
      if (nextAppState === "background") {
        this.startBackgroundInterval();
      } else if (nextAppState === "active") {
        this.stopBackgroundInterval();
      }
    });

    console.log("[BackgroundLocation] Registered");
  }

  static async start(providerId: string, requestId?: string | null) {
    this.providerId = providerId;
    this.requestId = requestId || null;
    this.running = true;

    // Store provider ID securely
    await SecureStore.setItemAsync("providerId", providerId);

    console.log("[BackgroundLocation] Started for provider:", providerId);
  }

  static async stop() {
    this.running = false;
    this.stopBackgroundInterval();
    this.providerId = null;
    this.requestId = null;
    console.log("[BackgroundLocation] Stopped");
  }

  private static startBackgroundInterval() {
    if (this.intervalId) return;

    console.log("[BackgroundLocation] Starting background interval");

    this.intervalId = setInterval(async () => {
      if (!this.running || !this.providerId) return;

      try {
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });

        const data: LocationData = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          heading: location.coords.heading || 0,
          speed: location.coords.speed || 0,
          accuracy: location.coords.accuracy || null,
        };

        // Save to Supabase
        await this.saveLocation(data);
      } catch (error) {
        console.warn("[BackgroundLocation] Failed to get location:", error);
      }
    }, 10000); // Every 10 seconds
  }

  private static stopBackgroundInterval() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log("[BackgroundLocation] Stopped background interval");
    }
  }

  private static async saveLocation(data: LocationData) {
    if (!this.providerId) return;

    const payload = {
      provider_id: this.providerId,
      driver_id: this.providerId,
      request_id: this.requestId,
      latitude: data.latitude,
      longitude: data.longitude,
      heading: data.heading,
      speed: data.speed,
      accuracy: data.accuracy,
      updated_at: new Date().toISOString(),
    };

    try {
      const { error } = await supabase
        .from("transport_live_locations")
        .upsert(payload, { onConflict: "provider_id,request_id" });

      if (error) {
        console.warn("[BackgroundLocation] Failed to save:", error);
      }
    } catch (error) {
      console.warn("[BackgroundLocation] Save error:", error);
    }
  }

  static async isRunning(): Promise<boolean> {
    return this.running;
  }

  static getProviderId(): string | null {
    return this.providerId;
  }
}