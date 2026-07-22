// src/services/RideStateEngine.ts
// BERRIES ENTERPRISE - Single-source-of-truth ride lifecycle engine.
// Every component (driver dashboard, client, navigation, ETA, camera, voice)
// reads from this engine instead of implementing its own state machine.

import { BerriesLatLng } from "../BerriesNavigation/NavigationTypes";

export type TripStatus =
  | "idle"
  | "searching"
  | "accepted"
  | "driver_to_pickup"
  | "arrived"
  | "picked_up"
  | "in_progress"
  | "driver_to_dropoff"
  | "completed"
  | "cancelled";

export type RideStatus = TripStatus;

export const RIDE_PHASE_ORDER: readonly TripStatus[] = [
  "idle",
  "searching",
  "accepted",
  "driver_to_pickup",
  "arrived",
  "picked_up",
  "driver_to_dropoff",
  "completed",
];

export const ACTIVE_RIDE_PHASES: readonly TripStatus[] = [
  "accepted",
  "driver_to_pickup",
  "arrived",
  "picked_up",
  "driver_to_dropoff",
];

export const ACTIVE_RIDE_QUERY_STATUSES: readonly string[] = [
  ...ACTIVE_RIDE_PHASES,
  "assigned",
  "in_progress",
  "to_dropoff",
  "on_trip",
];

export const NAVIGATING_RIDE_PHASES: readonly TripStatus[] = [
  "driver_to_pickup",
  "driver_to_dropoff",
];

export const PASSENGER_PICKED_UP_PHASES: readonly TripStatus[] = [
  "picked_up",
  "driver_to_dropoff",
];

export const TERMINAL_PHASES: readonly TripStatus[] = ["completed", "cancelled"];

// Canonical transitions - the ONLY place these are defined.
// If a transition is not here, it is not valid.
export const ALLOWED_TRANSITIONS: Record<string, TripStatus[]> = {
  idle: ["searching", "accepted"],
  searching: ["idle", "accepted"],
  accepted: ["driver_to_pickup", "cancelled"],
  driver_to_pickup: ["arrived", "cancelled"],
  arrived: ["picked_up", "cancelled"],
  picked_up: ["driver_to_dropoff", "cancelled"],
  driver_to_dropoff: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export type RideAction = {
  label: string;
  nextPhase: TripStatus;
  style: "primary" | "success" | "warning" | "danger";
} | null;

export function getNextAction(phase?: TripStatus | string | null): RideAction {
  const normalizedPhase = normalizeTripStatus(phase);
  const nextPhases = ALLOWED_TRANSITIONS[normalizedPhase] || [];
  // Pick the first non-cancellation action
  const progress = nextPhases.find((p) => p !== "cancelled");
  if (!progress) return null;

  // Driver-facing actions are intentionally compact. Internal navigation phases
  // still exist, but they are automatic and must never appear as extra buttons.
  const actionMap: Record<string, RideAction> = {
    // Keys are the next canonical phase selected above.
    // When the visible/request row is temporarily still `accepted`, never skip
    // directly to `arrived`. The next legal step is driver_to_pickup.
    driver_to_pickup: { label: "Start", nextPhase: "driver_to_pickup", style: "primary" },
    arrived: { label: "Arrived", nextPhase: "arrived", style: "warning" },
    picked_up: { label: "Pick up", nextPhase: "picked_up", style: "success" },
    driver_to_dropoff: { label: "Complete", nextPhase: "completed", style: "success" },
    completed: { label: "Complete", nextPhase: "completed", style: "success" },
  };
  return actionMap[progress] || null;
}

export function canCancel(phase: TripStatus): boolean {
  return ALLOWED_TRANSITIONS[phase]?.includes("cancelled") ?? false;
}

export function isValidTransition(from: TripStatus, to: TripStatus): boolean {
  const allowed = ALLOWED_TRANSITIONS[from] || [];
  return allowed.includes(to);
}

export function isActive(phase: TripStatus): boolean {
  return ACTIVE_RIDE_PHASES.includes(phase);
}

export function isNavigating(phase: TripStatus): boolean {
  return NAVIGATING_RIDE_PHASES.includes(phase);
}

export function isPassengerPickedUp(phase: TripStatus): boolean {
  return PASSENGER_PICKED_UP_PHASES.includes(phase);
}

export function isTerminal(phase: TripStatus): boolean {
  return TERMINAL_PHASES.includes(phase);
}

// Normalize any string (including legacy aliases) to a canonical TripStatus
export function normalizeTripStatus(raw?: string | null): TripStatus {
  const s = (raw || "").toLowerCase().trim();

  // Canonical mappings first
  if ([...RIDE_PHASE_ORDER, ...TERMINAL_PHASES].includes(s as TripStatus)) return s as TripStatus;

  // Legacy alias mappings (for backward compatibility with old DB values)
  const aliasMap: Record<string, TripStatus> = {
    assigned: "accepted",
    open: "searching",
    to_dropoff: "driver_to_dropoff",
    on_trip: "driver_to_dropoff",
    in_progress: "driver_to_dropoff",
    driver_en_route: "driver_to_pickup",
  };

  return aliasMap[s] || "idle";
}

export function normalizeRidePhase(raw?: string | null): TripStatus {
  return normalizeTripStatus(raw);
}

export function isActiveTripStatus(raw?: string | null): boolean {
  return isActive(normalizeTripStatus(raw));
}

export function isPassengerPickedUpStatus(raw?: string | null): boolean {
  return isPassengerPickedUp(normalizeTripStatus(raw));
}

export function isDriverNavigationStatus(raw?: string | null): boolean {
  return isNavigating(normalizeTripStatus(raw));
}

export function isTerminalTripStatus(raw?: string | null): boolean {
  return isTerminal(normalizeTripStatus(raw));
}

export function getDestinationForPhase(
  phase: TripStatus,
  pickup: BerriesLatLng | null,
  dropoff: BerriesLatLng | null,
): BerriesLatLng | null {
  if (NAVIGATING_RIDE_PHASES.includes(phase)) {
    return phase === "driver_to_pickup" ? pickup : dropoff;
  }
  return null;
}

export type RideStateListener = (payload: {
  previousPhase: TripStatus;
  currentPhase: TripStatus;
  timestamp: number;
  note?: string;
}) => void;

export class RideStateEngine {
  private phase: TripStatus = "idle";
  private listeners: Set<RideStateListener> = new Set();
  private phaseHistory: { phase: TripStatus; timestamp: number; note?: string }[] = [];

  get currentPhase(): TripStatus {
    return this.phase;
  }

  get history() {
    return [...this.phaseHistory];
  }

  subscribe(listener: RideStateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  syncToPhase(phase: TripStatus, note?: string): void {
    const previousPhase = this.phase;
    this.phase = phase;

    if (previousPhase === phase) return;

    const timestamp = Date.now();
    this.phaseHistory.push({ phase, timestamp, note });

    const payload = { previousPhase, currentPhase: phase, timestamp, note };
    for (const listener of this.listeners) {
      try {
        listener(payload);
      } catch (error) {
        console.error("[RideStateEngine] Sync listener error:", error);
      }
    }
  }

  transition(to: TripStatus, note?: string): boolean {
    const from = this.phase;

    if (!isValidTransition(from, to)) {
      console.warn(`[RideStateEngine] Invalid transition: ${from} -> ${to}`);
      return false;
    }

    const timestamp = Date.now();
    this.phase = to;
    this.phaseHistory.push({ phase: to, timestamp, note });

    const payload = { previousPhase: from, currentPhase: to, timestamp, note };

    for (const listener of this.listeners) {
      try {
        listener(payload);
      } catch (error) {
        console.error("[RideStateEngine] Listener error:", error);
      }
    }

    console.log(`[RideStateEngine] ${from} -> ${to}${note ? ` (${note})` : ""}`);
    return true;
  }

  reset(): void {
    const previousPhase = this.phase;
    this.phase = "idle";
    this.phaseHistory = [];
    // Notify listeners of reset
    const payload = {
      previousPhase,
      currentPhase: "idle" as TripStatus,
      timestamp: Date.now(),
      note: "engine reset",
    };
    for (const listener of this.listeners) {
      try {
        listener(payload);
      } catch (error) {
        console.error("[RideStateEngine] Reset listener error:", error);
      }
    }
  }
}

// Singleton instance
let engineInstance: RideStateEngine | null = null;

export function getRideStateEngine(): RideStateEngine {
  if (!engineInstance) {
    engineInstance = new RideStateEngine();
  }
  return engineInstance;
}

export function resetRideStateEngine(): void {
  if (engineInstance) {
    engineInstance.reset();
    engineInstance = null;
  }
}
