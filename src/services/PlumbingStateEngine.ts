// src/services/PlumbingStateEngine.ts
// BERRIES PLUMBING - Single-source-of-truth job lifecycle engine.
// All plumbing components read from this engine.

// --- JOB PHASES ---

export type JobPhase =
  | "open"
  | "accepted"
  | "scheduled"
  | "provider_en_route"
  | "provider_arrived"
  | "in_progress"
  | "provider_completed"
  | "customer_confirmed"
  | "rated"
  | "cancelled"
  | "expired"
  | "disputed";

export const JOB_PHASE_ORDER: readonly JobPhase[] = [
  "open",
  "accepted",
  "scheduled",
  "provider_en_route",
  "provider_arrived",
  "in_progress",
  "provider_completed",
  "customer_confirmed",
  "rated",
];

export const ACTIVE_JOB_PHASES: readonly JobPhase[] = [
  "open",
  "accepted",
  "scheduled",
  "provider_en_route",
  "provider_arrived",
  "in_progress",
  "provider_completed",
  "customer_confirmed",
];

export const PROVIDER_ACTION_PHASES: readonly JobPhase[] = [
  "open",
  "accepted",
  "scheduled",
  "provider_en_route",
  "provider_arrived",
  "in_progress",
];

export const CUSTOMER_CONFIRM_PHASES: readonly JobPhase[] = [
  "provider_completed",
];

export const TERMINAL_PHASES: readonly JobPhase[] = [
  "rated",
  "cancelled",
  "expired",
];

export const CANCELABLE_PHASES: readonly JobPhase[] = [
  "open",
  "accepted",
  "scheduled",
  "provider_en_route",
  "in_progress",
];

// Canonical transitions - the ONLY place these are defined.
export const ALLOWED_TRANSITIONS: Record<JobPhase, JobPhase[]> = {
  open: ["accepted", "cancelled", "expired"],
  accepted: ["scheduled", "provider_en_route", "in_progress", "cancelled"],
  scheduled: ["provider_en_route", "in_progress", "cancelled"],
  provider_en_route: ["provider_arrived", "in_progress", "cancelled"],
  provider_arrived: ["in_progress", "cancelled", "disputed"],
  in_progress: ["provider_completed", "cancelled", "disputed"],
  provider_completed: ["customer_confirmed", "disputed"],
  customer_confirmed: ["rated"],
  rated: [],
  cancelled: [],
  expired: [],
  disputed: [],
};

export type JobAction = {
  label: string;
  nextPhase: JobPhase;
  role: "customer" | "provider" | "both";
  style: "primary" | "success" | "warning" | "danger";
} | null;

export function getProviderAction(phase: JobPhase): JobAction {
  const actions: Record<string, JobAction> = {
    open: { label: "Accept Job", nextPhase: "accepted", role: "provider", style: "primary" },
    accepted: { label: "I'm On My Way", nextPhase: "provider_en_route", role: "provider", style: "primary" },
    scheduled: { label: "I'm On My Way", nextPhase: "provider_en_route", role: "provider", style: "primary" },
    provider_en_route: { label: "I've Arrived", nextPhase: "provider_arrived", role: "provider", style: "success" },
    provider_arrived: { label: "Start Service", nextPhase: "in_progress", role: "provider", style: "success" },
    in_progress: { label: "Service Done", nextPhase: "provider_completed", role: "provider", style: "warning" },
  };
  return actions[phase] || null;
}

export function getCustomerAction(phase: JobPhase): JobAction {
  const actions: Record<string, JobAction> = {
    provider_completed: { label: "Confirm Completed", nextPhase: "customer_confirmed", role: "customer", style: "success" },
    customer_confirmed: { label: "Rate Plumber", nextPhase: "rated", role: "customer", style: "primary" },
  };
  return actions[phase] || null;
}

export function canCancel(phase: JobPhase): boolean {
  return CANCELABLE_PHASES.includes(phase);
}

export function isValidTransition(from: JobPhase, to: JobPhase): boolean {
  const allowed = ALLOWED_TRANSITIONS[from] || [];
  return allowed.includes(to);
}

export function isActive(phase: JobPhase): boolean {
  return ACTIVE_JOB_PHASES.includes(phase);
}

export function isTerminal(phase: JobPhase): boolean {
  return TERMINAL_PHASES.includes(phase);
}

export function isProviderActionable(phase: JobPhase): boolean {
  return PROVIDER_ACTION_PHASES.includes(phase);
}

export function isCustomerActionable(phase: JobPhase): boolean {
  return CUSTOMER_CONFIRM_PHASES.includes(phase) || phase === "customer_confirmed";
}

// Normalize legacy/raw statuses to canonical phase
export function normalizeJobPhase(raw?: string | null): JobPhase {
  const s = (raw || "").toLowerCase().trim();

  if (JOB_PHASE_ORDER.includes(s as JobPhase)) return s as JobPhase;
  if (s === "cancelled" || s === "canceled") return "cancelled";
  if (s === "expired" || s === "timed_out") return "expired";
  if (s === "disputed" || s === "dispute" || s === "problem") return "disputed";
  if (s === "rated" || s === "rating_complete") return "rated";

  // Legacy alias mappings
  const aliasMap: Record<string, JobPhase> = {
    pending: "open",
    searching: "open",
    assigned: "accepted",
    confirmed: "scheduled",
    on_the_way: "provider_en_route",
    en_route: "provider_en_route",
    arrived: "provider_arrived",
    started: "in_progress",
    done: "provider_completed",
    finished: "customer_confirmed",
    provider_done: "provider_completed",
    customer_ok: "customer_confirmed",
  };

  return aliasMap[s] || "open";
}

export function getPhaseLabel(phase: JobPhase): string {
  const labels: Record<JobPhase, string> = {
    open: "Open",
    accepted: "Accepted",
    scheduled: "Scheduled",
    provider_en_route: "On the Way",
    provider_arrived: "Arrived",
    in_progress: "In Progress",
    provider_completed: "Service Done",
    customer_confirmed: "Confirmed",
    rated: "Rated",
    cancelled: "Cancelled",
    expired: "Expired",
    disputed: "Disputed",
  };
  return labels[phase] || phase;
}

// --- ENGINE ---

export type JobStateListener = (payload: {
  previousPhase: JobPhase;
  currentPhase: JobPhase;
  timestamp: number;
  note?: string;
}) => void;

export class PlumbingStateEngine {
  private phase: JobPhase = "open";
  private listeners: Set<JobStateListener> = new Set();
  private phaseHistory: { phase: JobPhase; timestamp: number; note?: string }[] = [];

  get currentPhase(): JobPhase {
    return this.phase;
  }

  get history() {
    return [...this.phaseHistory];
  }

  setPhase(phase: JobPhase): void {
    this.phase = phase;
    this.phaseHistory.push({ phase, timestamp: Date.now(), note: "manual set" });
  }

  subscribe(listener: JobStateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  transition(to: JobPhase, note?: string): boolean {
    const from = this.phase;

    if (!isValidTransition(from, to)) {
      console.warn(`[PlumbingStateEngine] Invalid transition: ${from} -> ${to}`);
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
        console.error("[PlumbingStateEngine] Listener error:", error);
      }
    }

    console.log(`[PlumbingStateEngine] ${from} -> ${to}${note ? ` (${note})` : ""}`);
    return true;
  }

  reset(): void {
    this.phase = "open";
    this.phaseHistory = [];
    const payload = {
      previousPhase: this.phase,
      currentPhase: "open" as JobPhase,
      timestamp: Date.now(),
      note: "engine reset",
    };
    for (const listener of this.listeners) {
      try {
        listener(payload);
      } catch (error) {
        console.error("[PlumbingStateEngine] Reset listener error:", error);
      }
    }
  }
}

let engineInstance: PlumbingStateEngine | null = null;

export function getPlumbingStateEngine(): PlumbingStateEngine {
  if (!engineInstance) {
    engineInstance = new PlumbingStateEngine();
  }
  return engineInstance;
}

export function resetPlumbingStateEngine(): void {
  if (engineInstance) {
    engineInstance.reset();
    engineInstance = null;
  }
}
