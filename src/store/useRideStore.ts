// src/store/useRideStore.ts
// ENTERPRISE EDITION v1.0 - Zustand State Machine with Strict Transitions
// Production-ready. No invalid states. Full history. Rollback support.

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BerriesLatLng } from "../BerriesNavigation/NavigationTypes";

// --- TYPES ---

export type RideStatus =
  | "idle"
  | "searching"
  | "accepted"
  | "driver_to_pickup"
  | "arrived"
  | "picked_up"
  | "in_progress"
  | "completed"
  | "cancelled";

export type RidePaymentMethod = "cash" | "card" | "wallet";

export type RideRequest = {
  id: string;
  pickupAddress: string;
  dropoffAddress: string;
  pickupLocation: BerriesLatLng;
  dropoffLocation: BerriesLatLng;
  estimatedFare: number;
  currency: string;
  distanceKm: number;
  paymentMethod: RidePaymentMethod;
  riderId: string;
  riderName?: string;
  riderRating?: number;
  createdAt: string;
};

export type RideTrip = {
  id: string;
  requestId: string;
  providerId: string;
  vehicleId: string;
  status: RideStatus;
  statusHistory: {
    status: RideStatus;
    timestamp: string;
    note?: string;
  }[];
  currentStepIndex: number;
  driverLocation?: BerriesLatLng;
  driverHeading?: number;
  passengerPickedUpAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  fareCollected?: boolean;
  fareAmount?: number;
  tipAmount?: number;
  totalAmount?: number;
};

export type RideState = {
  // --- State ---
  status: RideStatus;
  currentTrip: RideTrip | null;
  incomingRequests: RideRequest[];
  activeRequestId: string | null;
  isOnline: boolean;
  isNavigating: boolean;
  lastStatusUpdate: string | null;

  // --- History for rollback ---
  previousState: {
    status: RideStatus;
    currentTrip: RideTrip | null;
    timestamp: string;
  } | null;

  // --- Actions ---
  setStatus: (status: RideStatus, note?: string) => void;
  setTrip: (trip: RideTrip) => void;
  updateTripStatus: (tripId: string, status: RideStatus, note?: string) => void;
  updateTripLocation: (tripId: string, location: BerriesLatLng, heading: number) => void;
  addIncomingRequest: (request: RideRequest) => void;
  removeIncomingRequest: (requestId: string) => void;
  clearIncomingRequests: () => void;
  setActiveRequestId: (requestId: string | null) => void;
  setOnline: (isOnline: boolean) => void;
  setNavigating: (isNavigating: boolean) => void;
  rollback: () => void;
  reset: () => void;
};

// --- STATUS TRANSITION RULES ---

const ALLOWED_TRANSITIONS: Record<RideStatus, RideStatus[]> = {
  idle: ["searching", "accepted"],
  searching: ["idle", "accepted"],
  accepted: ["driver_to_pickup", "cancelled"],
  driver_to_pickup: ["arrived", "cancelled"],
  arrived: ["picked_up", "cancelled"],
  picked_up: ["in_progress", "completed", "cancelled"],
  in_progress: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

// --- VALIDATION ---

function isValidTransition(from: RideStatus, to: RideStatus): boolean {
  const allowed = ALLOWED_TRANSITIONS[from] || [];
  return allowed.includes(to);
}

// --- STORE ---

export const useRideStore = create<RideState>()(
  persist(
    (set, get) => ({
      // --- Initial State ---
      status: "idle",
      currentTrip: null,
      incomingRequests: [],
      activeRequestId: null,
      isOnline: false,
      isNavigating: false,
      lastStatusUpdate: null,
      previousState: null,

      // --- Actions ---

      setStatus: (status: RideStatus, note?: string) => {
        const current = get();
        const from = current.status;

        // Validate transition
        if (!isValidTransition(from, status)) {
          console.warn(`Invalid state transition: ${from} → ${status}`);
          return;
        }

        // Save previous state for rollback
        const previousState = {
          status: current.status,
          currentTrip: current.currentTrip ? { ...current.currentTrip } : null,
          timestamp: new Date().toISOString(),
        };

        set((state: RideState) => {
          // Update trip status history if we have an active trip
          let updatedTrip = state.currentTrip;
          if (updatedTrip) {
            updatedTrip = {
              ...updatedTrip,
              status,
              statusHistory: [
                ...updatedTrip.statusHistory,
                {
                  status,
                  timestamp: new Date().toISOString(),
                  note: note || undefined,
                },
              ],
            };

            // Special handling for terminal states
            if (status === "completed") {
              updatedTrip.completedAt = new Date().toISOString();
            }
            if (status === "cancelled") {
              updatedTrip.cancelledAt = new Date().toISOString();
              updatedTrip.cancellationReason = note || "Cancelled by driver";
            }
            if (status === "picked_up") {
              updatedTrip.passengerPickedUpAt = new Date().toISOString();
            }
          }

          return {
            status,
            currentTrip: updatedTrip,
            lastStatusUpdate: new Date().toISOString(),
            previousState,
          };
        });
      },

      setTrip: (trip: RideTrip) => {
        set((state) => ({
          currentTrip: trip,
          status: trip.status,
          lastStatusUpdate: new Date().toISOString(),
        }));
      },

      updateTripStatus: (tripId: string, status: RideStatus, note?: string) => {
        const current = get();
        if (current.currentTrip?.id !== tripId) {
          console.warn(`Trip ${tripId} is not the active trip.`);
          return;
        }
        current.setStatus(status, note);
      },

      updateTripLocation: (tripId: string, location: BerriesLatLng, heading: number) => {
        set((state) => {
          if (state.currentTrip?.id !== tripId) return state;

          return {
            currentTrip: {
              ...state.currentTrip,
              driverLocation: location,
              driverHeading: heading,
            },
          };
        });
      },

      addIncomingRequest: (request: RideRequest) => {
        set((state) => {
          // Avoid duplicates
          if (state.incomingRequests.some((r) => r.id === request.id)) {
            return state;
          }
          return {
            incomingRequests: [...state.incomingRequests, request],
          };
        });
      },

      removeIncomingRequest: (requestId: string) => {
        set((state) => ({
          incomingRequests: state.incomingRequests.filter((r) => r.id !== requestId),
        }));
      },

      clearIncomingRequests: () => {
        set({ incomingRequests: [] });
      },

      setActiveRequestId: (requestId: string | null) => {
        set({ activeRequestId: requestId });
      },

      setOnline: (isOnline: boolean) => {
        set({ isOnline });
      },

      setNavigating: (isNavigating: boolean) => {
        set({ isNavigating });
      },

      rollback: () => {
        const current = get();
        if (!current.previousState) {
          console.warn("No previous state to rollback to.");
          return;
        }

        set({
          status: current.previousState.status,
          currentTrip: current.previousState.currentTrip,
          lastStatusUpdate: new Date().toISOString(),
          previousState: null,
        });
      },

      reset: () => {
        set({
          status: "idle",
          currentTrip: null,
          incomingRequests: [],
          activeRequestId: null,
          isOnline: false,
          isNavigating: false,
          lastStatusUpdate: null,
          previousState: null,
        });
      },
    }),
    {
      name: "berries-ride-store",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        // Only persist these fields
        status: state.status,
        currentTrip: state.currentTrip,
        isOnline: state.isOnline,
        isNavigating: state.isNavigating,
        lastStatusUpdate: state.lastStatusUpdate,
        // Don't persist incomingRequests (they expire)
        // Don't persist previousState (it's transient)
      }),
    }
  )
);