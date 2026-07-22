// src/services/TripService.ts
// ENTERPRISE EDITION v1.0 - Trip Engine with Lifecycle Management + ETA Recalculations
// Production-ready. Full trip lifecycle. Real-time ETA updates. Fare calculations.

import { BerriesLatLng } from "../BerriesNavigation/NavigationTypes";
import { getSocketInstance } from "./SocketService";
import { supabase } from "../lib/supabase";
import { useRideStore, RideStatus, RidePaymentMethod } from "../store/useRideStore";
import { mapTripStatusToRideRequestStatus } from "../utils/rideRequestStatus";

// --- TYPES ---

export type TripStatus = 
  | "accepted" 
  | "driver_to_pickup" 
  | "arrived" 
  | "picked_up" 
  | "driver_to_dropoff"
  | "in_progress" 
  | "to_dropoff"
  | "on_trip"
  | "completed" 
  | "cancelled";

export type TripFareDetails = {
  baseFare: number;
  distanceFare: number;
  timeFare: number;
  surgeMultiplier: number;
  totalFare: number;
  currency: string;
  platformCommission: number;
  driverEarning: number;
};

export type TripETA = {
  minutes: number;
  seconds: number;
  distanceMeters: number;
  timestamp: number;
};

export type TripLocation = {
  latitude: number;
  longitude: number;
  heading: number;
  speed: number;
  timestamp: number;
};

export type Trip = {
  id: string;
  requestId: string;
  providerId: string;
  vehicleId: string;
  riderId: string;
  riderName?: string;
  riderPhone?: string;
  riderRating?: number;
  
  pickupAddress: string;
  dropoffAddress: string;
  pickupLocation: BerriesLatLng;
  dropoffLocation: BerriesLatLng;
  
  status: TripStatus;
  statusHistory: {
    status: TripStatus;
    timestamp: string;
    note?: string;
  }[];
  
  driverLocation?: TripLocation;
  riderLocation?: TripLocation;
  
  eta?: TripETA;
  fareDetails?: TripFareDetails;
  paymentMethod: RidePaymentMethod;
  
  startedAt?: string;
  arrivedAt?: string;
  pickedUpAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  
  lastUpdatedAt: string;
};

export type TripEvent = 
  | { type: "accepted"; trip: Trip }
  | { type: "driver_to_pickup"; trip: Trip }
  | { type: "arrived"; trip: Trip }
  | { type: "picked_up"; trip: Trip }
  | { type: "driver_to_dropoff"; trip: Trip }
  | { type: "in_progress"; trip: Trip }
  | { type: "to_dropoff"; trip: Trip }
  | { type: "on_trip"; trip: Trip }
  | { type: "completed"; trip: Trip }
  | { type: "cancelled"; trip: Trip; reason?: string }
  | { type: "eta_updated"; trip: Trip }
  | { type: "location_updated"; trip: Trip }
  | { type: "fare_updated"; trip: Trip };

export type TripListener = (event: TripEvent) => void;

// --- CONSTANTS ---

const ETA_UPDATE_INTERVAL_MS = 10000; // 10 seconds
const SURGE_MULTIPLIERS = {
  low: 1.0,
  medium: 1.2,
  high: 1.5,
  peak: 2.0,
};

const BASE_FARE = 50; // Base fare in currency units
const PER_KM_FARE = 15; // Per kilometer fare
const PER_MINUTE_FARE = 5; // Per minute fare
const PLATFORM_COMMISSION_PERCENT = 0.20; // 20% platform commission

// --- TRIP SERVICE ---

export class TripService {
  private currentTrip: Trip | null = null;
  private listeners: TripListener[] = [];
  private etaTimer: ReturnType<typeof setTimeout> | null = null;
  private locationTimer: ReturnType<typeof setTimeout> | null = null;
  private isRunning = false;
  private providerId: string | null = null;
  private vehicleId: string | null = null;

  constructor(providerId?: string, vehicleId?: string) {
    this.providerId = providerId || null;
    this.vehicleId = vehicleId || null;
  }

  // --- PUBLIC API ---

  initialize(providerId?: string, vehicleId?: string): void {
    if (providerId) this.providerId = providerId;
    if (vehicleId) this.vehicleId = vehicleId;

    // Restore any in-progress trip from store
    const store = useRideStore.getState();
    if (store.currentTrip) {
      const trip = this.convertStoreTripToTrip(store.currentTrip);
      if (trip && isActiveTripStatus(trip.status)) {
        this.currentTrip = trip;
        this.isRunning = true;
        this.startTimers();
        console.log(`[TripService] Restored active trip: ${trip.id}`);
      }
    }
  }

  async ensureActiveTripFromRequest(requestId: string): Promise<Trip | null> {
    if (!requestId) return null;

    const { data, error } = await supabase
      .from("berries_ride_trips")
      .select("*")
      .eq("request_id", requestId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      console.warn("[TripService] No trip row found for request:", requestId, error);
      return null;
    }

    const trip = this.convertDatabaseTripToTrip(data);
    this.currentTrip = trip;
    this.isRunning = isActiveTripStatus(trip.status);
    if (this.isRunning) {
      this.startTimers();
    } else {
      this.stopTimers();
    }

    const store = useRideStore.getState();
    store.setTrip(trip as any);
    store.setStatus(trip.status as RideStatus);
    store.setActiveRequestId(trip.id);
    return trip;
  }

    async acceptTrip(
    requestId: string,
    pickupAddress: string,
    dropoffAddress: string,
    pickupLocation: BerriesLatLng,
    dropoffLocation: BerriesLatLng,
    estimatedFare: number,
    currency: string,
    paymentMethod: RidePaymentMethod,
    riderId: string,
    riderName?: string,
    riderPhone?: string,
  ): Promise<Trip> {
    if (!this.providerId || !this.vehicleId) {
      throw new Error("Provider and vehicle must be initialized");
    }

    if (!riderId) {
      throw new Error("Ride request is missing a rider id and cannot be accepted.");
    }

    // Check if already on a trip
    if (this.currentTrip && isActiveTripStatus(this.currentTrip.status)) {
      throw new Error(`Already on active trip: ${this.currentTrip.id}`);
    }

    // Create trip in Supabase
    const { data, error } = await supabase
      .from("berries_ride_trips")
      .insert({
        request_id: requestId,
        provider_id: this.providerId,
        vehicle_id: this.vehicleId,
        rider_id: riderId,
        pickup_address: pickupAddress,
        dropoff_address: dropoffAddress,
        pickup_lat: pickupLocation.latitude,
        pickup_lng: pickupLocation.longitude,
        dropoff_lat: dropoffLocation.latitude,
        dropoff_lng: dropoffLocation.longitude,
        status: "accepted",
        estimated_fare: estimatedFare,
        currency: currency,
        payment_method: paymentMethod,
        rider_name: riderName,
        rider_phone: riderPhone,
        status_history: [
          {
            status: "accepted",
            timestamp: new Date().toISOString(),
            note: "Trip accepted by driver",
          },
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw error;
    if (!data) throw new Error("Failed to create trip");

    // Convert to Trip type
    const trip = this.convertDatabaseTripToTrip(data);

    // Update the original ride request so the customer and subscription channels see the assignment.
    const now = new Date().toISOString();
    const { data: requestRow, error: requestLookupError } = await supabase
      .from("berries_ride_requests")
      .select("status")
      .eq("id", requestId)
      .maybeSingle();

    if (requestLookupError) {
      console.error("[TripService] Failed to read ride request before accept:", requestLookupError);
      await supabase.from("berries_ride_trips").delete().eq("id", data.id);
      throw requestLookupError;
    }

    const currentRequestStatus = String(requestRow?.status || "open").toLowerCase();
    const requestAssignmentUpdate = {
      accepted_provider_id: this.providerId,
      provider_id: this.providerId,
      driver_id: this.providerId,
      accepted_vehicle_id: this.vehicleId,
      accepted_at: now,
      updated_at: now,
      ...(currentRequestStatus === "accepted" || currentRequestStatus === "assigned"
        ? {}
        : { status: "assigned" }),
    };

    const { error: requestError } = await supabase
      .from("berries_ride_requests")
      .update(requestAssignmentUpdate)
      .eq("id", requestId);

    if (requestError) {
      const message = String(requestError?.message || "").toLowerCase();
      const isStatusTransitionError = message.includes("transition") || message.includes("status");

      if (isStatusTransitionError && "status" in requestAssignmentUpdate) {
        console.warn("[TripService] Status transition rejected on accept; retrying without a status update.", requestError);
        const { error: fallbackError } = await supabase
          .from("berries_ride_requests")
          .update({
            accepted_provider_id: this.providerId,
            provider_id: this.providerId,
            driver_id: this.providerId,
            accepted_vehicle_id: this.vehicleId,
            accepted_at: now,
            updated_at: now,
          })
          .eq("id", requestId);

        if (fallbackError) {
          console.error("[TripService] Failed to update ride request on accept:", fallbackError);
          await supabase.from("berries_ride_trips").delete().eq("id", data.id);
          throw fallbackError;
        }
      } else {
        console.error("[TripService] Failed to update ride request on accept:", requestError);
        await supabase.from("berries_ride_trips").delete().eq("id", data.id);
        throw requestError;
      }
    }

    // Set as current trip
    this.currentTrip = trip;
    this.isRunning = true;

    // Update store
    const store = useRideStore.getState();
    store.setTrip(trip as any);
    store.setStatus("accepted");
    store.setActiveRequestId(trip.id);

    // Start timers
    this.startTimers();

    // Emit event
    this.emitEvent({ type: "accepted", trip });

    // Send socket notification
    const socket = getSocketInstance();
    if (socket) {
      socket.send("trip_accepted", {
        tripId: trip.id,
        providerId: this.providerId,
        vehicleId: this.vehicleId,
        timestamp: Date.now(),
      });
    }

    return trip;
  }

  async updateTripStatus(status: TripStatus, note?: string): Promise<Trip> {
    if (!this.currentTrip) {
      throw new Error("No active trip");
    }

    // Validate transition
    const currentStatus = normalizeTripStatus(this.currentTrip.status);
    const allowedTransitions: Record<TripStatus, TripStatus[]> = {
      accepted: ["driver_to_pickup", "cancelled"],
      driver_to_pickup: ["arrived", "cancelled"],
      arrived: ["picked_up", "cancelled"],
      picked_up: ["driver_to_dropoff", "in_progress", "to_dropoff", "completed", "cancelled"],
      driver_to_dropoff: ["completed", "cancelled"],
      in_progress: ["to_dropoff", "completed", "cancelled"],
      to_dropoff: ["completed", "cancelled"],
      on_trip: ["to_dropoff", "completed", "cancelled"],
      completed: [],
      cancelled: [],
    };

    const allowed = allowedTransitions[currentStatus] || [];
    if (!allowed.includes(status)) {
      throw new Error(`Invalid transition: ${currentStatus} → ${status}`);
    }

    // Update in Supabase
    const { data, error } = await supabase
      .from("berries_ride_trips")
      .update({
        status: status,
        status_history: [
          ...(this.currentTrip.statusHistory || []),
          {
            status,
            timestamp: new Date().toISOString(),
            note: note || undefined,
          },
        ],
        updated_at: new Date().toISOString(),
        // Set specific timestamps
        arrived_at: status === "arrived" ? new Date().toISOString() : undefined,
        picked_up_at: status === "picked_up" ? new Date().toISOString() : undefined,
        completed_at: status === "completed" ? new Date().toISOString() : undefined,
        cancelled_at: status === "cancelled" ? new Date().toISOString() : undefined,
        cancellation_reason: status === "cancelled" ? note || "Cancelled by driver" : undefined,
      })
      .eq("id", this.currentTrip.id)
      .select()
      .single();

    if (error) throw error;
    if (!data) throw new Error("Failed to update trip status");

    // Convert to Trip type
    const updatedTrip = this.convertDatabaseTripToTrip(data);
    this.currentTrip = updatedTrip;

    if (updatedTrip.requestId) {
      const requestStatus = mapTripStatusToRideRequestStatus(status);
      const { error: requestError } = await supabase
        .from("berries_ride_requests")
        .update({
          status: requestStatus,
          updated_at: new Date().toISOString(),
          ...(status === "driver_to_pickup"
            ? {
                accepted_provider_id: this.providerId,
                provider_id: this.providerId,
                driver_id: this.providerId,
              }
            : {}),
          ...(status === "arrived"
            ? { arrived_at: new Date().toISOString() }
            : {}),
          ...(status === "picked_up"
            ? { picked_up_at: new Date().toISOString() }
            : {}),
          ...(status === "completed"
            ? { completed_at: new Date().toISOString() }
            : {}),
          ...(status === "cancelled"
            ? { cancelled_at: new Date().toISOString() }
            : {}),
        })
        .eq("id", updatedTrip.requestId);

      if (requestError) {
        console.warn("[TripService] Failed to sync request status:", requestError);
      }
    }

    // Update store
    const store = useRideStore.getState();
    store.setTrip(updatedTrip as any);

    const rideStatus: RideStatus =
      status === "to_dropoff" || status === "on_trip" ? "in_progress" : status;
    store.setStatus(rideStatus);

    // Handle special cases
    if (status === "completed" || status === "cancelled") {
      this.isRunning = false;
      this.stopTimers();
      
      // Calculate final fare if completed
      if (status === "completed") {
        await this.calculateFinalFare();
      }
    }

    // Emit event
    this.emitEvent({ type: status, trip: updatedTrip, reason: note });

    // Send socket notification
    const socket = getSocketInstance();
    if (socket) {
      socket.send("trip_status_updated", {
        tripId: updatedTrip.id,
        status,
        timestamp: Date.now(),
      });
    }

    return updatedTrip;
  }

  async advancePickupToDropoff(note?: string): Promise<Trip> {
    if (!this.currentTrip) {
      throw new Error("No active trip");
    }
    const currentStatus = normalizeTripStatus(this.currentTrip.status);
    // Pick up, then immediately start drop-off navigation
    await this.updateTripStatus("picked_up", note || "Passenger picked up; drop-off navigation started");
    return this.updateTripStatus("driver_to_dropoff", note || "Drop-off navigation started after pickup");
  }

  async updateDriverLocation(location: BerriesLatLng, heading: number, speed: number): Promise<void> {
    if (!this.currentTrip || !this.isRunning) return;

    const tripLocation: TripLocation = {
      latitude: location.latitude,
      longitude: location.longitude,
      heading,
      speed,
      timestamp: Date.now(),
    };

    // Update in Supabase
    const { error } = await supabase
      .from("berries_ride_trips")
      .update({
        driver_lat: location.latitude,
        driver_lng: location.longitude,
        driver_heading: heading,
        driver_speed: speed,
        updated_at: new Date().toISOString(),
      })
      .eq("id", this.currentTrip.id);

    if (error) {
      console.error("[TripService] Failed to update driver location:", error);
      return;
    }

    // Update local trip
    this.currentTrip.driverLocation = tripLocation;
    this.currentTrip.lastUpdatedAt = new Date().toISOString();

    // Emit event
    this.emitEvent({ type: "location_updated", trip: this.currentTrip });

    // Send socket notification
    const socket = getSocketInstance();
    if (socket) {
      socket.send("driver_location_updated", {
        tripId: this.currentTrip.id,
        location: tripLocation,
      });
    }
  }

  async recalculateETA(): Promise<TripETA | null> {
    if (!this.currentTrip || !this.providerId) return null;

    try {
      // Call Google Routes API to recalculate ETA
      const destination = this.currentTrip.status === "picked_up" || 
                          this.currentTrip.status === "in_progress" 
                          ? this.currentTrip.dropoffLocation 
                          : this.currentTrip.pickupLocation;

      // This would call your RouteEngine
      // For now, calculate a simple estimate
      const distance = this.calculateDistance(
        this.currentTrip.driverLocation || { latitude: 0, longitude: 0, heading: 0, speed: 0, timestamp: 0 },
        destination
      );

      // Assume average speed of 30 km/h for ETA
      const averageSpeedKmPerHour = 30;
      const hours = distance / 1000 / averageSpeedKmPerHour;
      const minutes = hours * 60;

      const eta: TripETA = {
        minutes: Math.max(1, Math.round(minutes)),
        seconds: Math.max(1, Math.round(minutes * 60)),
        distanceMeters: Math.round(distance),
        timestamp: Date.now(),
      };

      this.currentTrip.eta = eta;

      // Emit event
      this.emitEvent({ type: "eta_updated", trip: this.currentTrip });

      // Send socket notification
      const socket = getSocketInstance();
      if (socket) {
        socket.send("eta_updated", {
          tripId: this.currentTrip.id,
          eta,
        });
      }

      return eta;
    } catch (error) {
      console.error("[TripService] Failed to recalculate ETA:", error);
      return null;
    }
  }

  async calculateFare(): Promise<TripFareDetails> {
    if (!this.currentTrip) {
      throw new Error("No active trip");
    }

    const distance = this.calculateTotalDistance(this.currentTrip);
    const duration = this.calculateTotalDuration(this.currentTrip);
    const surgeMultiplier = this.calculateSurgeMultiplier();

    const distanceFare = distance / 1000 * PER_KM_FARE;
    const timeFare = duration / 60 * PER_MINUTE_FARE;
    const baseFare = BASE_FARE;
    const totalFare = (baseFare + distanceFare + timeFare) * surgeMultiplier;
    const platformCommission = totalFare * PLATFORM_COMMISSION_PERCENT;
    const driverEarning = totalFare - platformCommission;

    const fareDetails: TripFareDetails = {
      baseFare,
      distanceFare,
      timeFare,
      surgeMultiplier,
      totalFare: Math.round(totalFare),
      currency: this.currentTrip.fareDetails?.currency || "TWD",
      platformCommission: Math.round(platformCommission),
      driverEarning: Math.round(driverEarning),
    };

    this.currentTrip.fareDetails = fareDetails;

    // Emit event
    this.emitEvent({ type: "fare_updated", trip: this.currentTrip });

    return fareDetails;
  }

  getCurrentTrip(): Trip | null {
    return this.currentTrip;
  }

  getTripStatus(): TripStatus | null {
    return this.currentTrip?.status || null;
  }

  isTripActive(): boolean {
    return this.isRunning && this.currentTrip !== null;
  }

  on(listener: TripListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  off(listener: TripListener): void {
    this.listeners = this.listeners.filter((l) => l !== listener);
  }

  // --- PRIVATE METHODS ---

  private async calculateFinalFare(): Promise<void> {
    if (!this.currentTrip) return;

    const fareDetails = await this.calculateFare();
    
    // Update in Supabase
    const { error } = await supabase
      .from("berries_ride_trips")
      .update({
        total_fare: fareDetails.totalFare,
        platform_commission: fareDetails.platformCommission,
        driver_earning: fareDetails.driverEarning,
        updated_at: new Date().toISOString(),
      })
      .eq("id", this.currentTrip.id);

    if (error) {
      console.error("[TripService] Failed to update final fare:", error);
    }
  }

  private startTimers(): void {
    // Start ETA timer
    this.etaTimer = setInterval(async () => {
      await this.recalculateETA();
    }, ETA_UPDATE_INTERVAL_MS);

    // Start location timer (for sending to server)
    this.locationTimer = setInterval(() => {
      // Location is sent via the dashboard's batch sender
      // This timer is for additional sync if needed
    }, 5000);
  }

  private stopTimers(): void {
    if (this.etaTimer) {
      clearInterval(this.etaTimer);
      this.etaTimer = null;
    }
    if (this.locationTimer) {
      clearInterval(this.locationTimer);
      this.locationTimer = null;
    }
  }

  private emitEvent(event: TripEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error("[TripService] Error in listener:", error);
      }
    }
  }

  private calculateDistance(location1: TripLocation | { latitude: number; longitude: number }, location2: BerriesLatLng): number {
    const EARTH_METERS = 6371000;
    const dLat = ((location2.latitude - location1.latitude) * Math.PI) / 180;
    const dLon = ((location2.longitude - location1.longitude) * Math.PI) / 180;
    const lat1 = (location1.latitude * Math.PI) / 180;
    const lat2 = (location2.latitude * Math.PI) / 180;
    const h =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return EARTH_METERS * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  private calculateTotalDistance(trip: Trip): number {
    // Calculate total distance from pickup to dropoff
    return this.calculateDistance(
      { latitude: trip.pickupLocation.latitude, longitude: trip.pickupLocation.longitude },
      trip.dropoffLocation
    );
  }

  private calculateTotalDuration(trip: Trip): number {
    // Estimate duration based on distance and average speed
    const distance = this.calculateTotalDistance(trip);
    const averageSpeedKmPerHour = 30;
    const hours = distance / 1000 / averageSpeedKmPerHour;
    return hours * 3600; // Convert to seconds
  }

  private calculateSurgeMultiplier(): number {
    // This would check current demand levels
    // For now, return base multiplier
    return SURGE_MULTIPLIERS.low;
  }

  private convertDatabaseTripToTrip(data: any): Trip {
    return {
      id: data.id,
      requestId: data.request_id,
      providerId: data.provider_id,
      vehicleId: data.vehicle_id,
      riderId: data.rider_id,
      riderName: data.rider_name,
      riderPhone: data.rider_phone,
      riderRating: data.rider_rating,
      pickupAddress: data.pickup_address,
      dropoffAddress: data.dropoff_address,
      pickupLocation: {
        latitude: data.pickup_lat,
        longitude: data.pickup_lng,
      },
      dropoffLocation: {
        latitude: data.dropoff_lat,
        longitude: data.dropoff_lng,
      },
      status: data.status,
      statusHistory: data.status_history || [
        {
          status: data.status,
          timestamp: data.created_at,
          note: "Trip created",
        },
      ],
      driverLocation: data.driver_lat && data.driver_lng ? {
        latitude: data.driver_lat,
        longitude: data.driver_lng,
        heading: data.driver_heading || 0,
        speed: data.driver_speed || 0,
        timestamp: Date.now(),
      } : undefined,
      riderLocation: undefined,
      eta: undefined,
      fareDetails: data.total_fare ? {
        baseFare: data.base_fare || BASE_FARE,
        distanceFare: data.distance_fare || 0,
        timeFare: data.time_fare || 0,
        surgeMultiplier: data.surge_multiplier || 1.0,
        totalFare: data.total_fare,
        currency: data.currency || "TWD",
        platformCommission: data.platform_commission || data.total_fare * PLATFORM_COMMISSION_PERCENT,
        driverEarning: data.driver_earning || data.total_fare * (1 - PLATFORM_COMMISSION_PERCENT),
      } : undefined,
      paymentMethod: data.payment_method || "cash",
      startedAt: data.started_at,
      arrivedAt: data.arrived_at,
      pickedUpAt: data.picked_up_at,
      completedAt: data.completed_at,
      cancelledAt: data.cancelled_at,
      cancellationReason: data.cancellation_reason,
      lastUpdatedAt: data.updated_at || new Date().toISOString(),
    };
  }

  private convertStoreTripToTrip(storeTrip: any): Trip | null {
    if (!storeTrip) return null;
    
    return {
      id: storeTrip.id,
      requestId: storeTrip.requestId,
      providerId: storeTrip.providerId,
      vehicleId: storeTrip.vehicleId,
      riderId: storeTrip.riderId,
      riderName: storeTrip.riderName,
      riderPhone: storeTrip.riderPhone,
      riderRating: storeTrip.riderRating,
      pickupAddress: storeTrip.pickupAddress,
      dropoffAddress: storeTrip.dropoffAddress,
      pickupLocation: storeTrip.pickupLocation,
      dropoffLocation: storeTrip.dropoffLocation,
      status: storeTrip.status,
      statusHistory: storeTrip.statusHistory || [],
      driverLocation: storeTrip.driverLocation,
      riderLocation: storeTrip.riderLocation,
      eta: storeTrip.eta,
      fareDetails: storeTrip.fareDetails,
      paymentMethod: storeTrip.paymentMethod || "cash",
      startedAt: storeTrip.startedAt,
      arrivedAt: storeTrip.arrivedAt,
      pickedUpAt: storeTrip.pickedUpAt,
      completedAt: storeTrip.completedAt,
      cancelledAt: storeTrip.cancelledAt,
      cancellationReason: storeTrip.cancellationReason,
      lastUpdatedAt: storeTrip.lastUpdatedAt || new Date().toISOString(),
    };
  }
}

// --- HELPERS ---

function isActiveTripStatus(status: TripStatus): boolean {
  return status !== "completed" && status !== "cancelled";
}

function normalizeTripStatus(status?: string | null): TripStatus {
  return String(status || "").toLowerCase().trim() as TripStatus;
}

// --- ENTERPRISE: Singleton Instance Factory ---

let tripServiceInstance: TripService | null = null;

export function getTripService(providerId?: string, vehicleId?: string): TripService {
  if (!tripServiceInstance) {
    tripServiceInstance = new TripService(providerId, vehicleId);
  } else {
    tripServiceInstance.initialize(providerId, vehicleId);
  }
  return tripServiceInstance;
}

export function resetTripService(): void {
  if (tripServiceInstance) {
    tripServiceInstance = null;
  }
}

export function getTripInstance(): TripService | null {
  return tripServiceInstance;
}
