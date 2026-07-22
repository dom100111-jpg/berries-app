// src/services/TeacherStateEngine.ts
// BERRIES PRIVATE TEACHER – state transitions, labels, action helpers
// Mirrors pattern from PlumbingStateEngine but for teacher requests.

export type TeacherPhase =
  | "open"
  | "accepted"
  | "scheduled"
  | "classroom_ready"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "expired"
  | "disputed";

// Legacy aliases that may come from the DB
type LegacyAliasMap = Record<string, TeacherPhase>;
const LEGACY_ALIAS_MAP: LegacyAliasMap = {
  classroom_ready: "classroom_ready",
  classroomready: "classroom_ready",
  inprogress: "in_progress",
  in_progress: "in_progress",
  done: "completed",
  finished: "completed",
};

export function normalizeTeacherPhase(raw: string): TeacherPhase {
  const key = (raw || "").toLowerCase().trim();
  if (LEGACY_ALIAS_MAP[key]) return LEGACY_ALIAS_MAP[key];
  const valid: TeacherPhase[] = [
    "open", "accepted", "scheduled", "classroom_ready",
    "in_progress", "completed", "cancelled", "expired", "disputed",
  ];
  if ((valid as string[]).includes(key)) return key as TeacherPhase;
  return "open";
}

export const PHASE_ORDER: TeacherPhase[] = [
  "open",
  "accepted",
  "scheduled",
  "classroom_ready",
  "in_progress",
  "completed",
];

export const ACTIVE_PHASES: TeacherPhase[] = [
  "open", "accepted", "scheduled", "classroom_ready", "in_progress",
];

export const TERMINAL_PHASES: TeacherPhase[] = [
  "completed", "cancelled", "expired", "disputed",
];

export function isActiveTeacher(phase: TeacherPhase): boolean {
  return (ACTIVE_PHASES as string[]).includes(phase);
}

export function isTerminalTeacher(phase: TeacherPhase): boolean {
  return (TERMINAL_PHASES as string[]).includes(phase);
}

export const ALLOWED_TRANSITIONS: Record<TeacherPhase, TeacherPhase[]> = {
  open: ["accepted", "cancelled", "expired"],
  accepted: ["scheduled", "cancelled", "open"],
  scheduled: ["classroom_ready", "in_progress", "cancelled"],
  classroom_ready: ["in_progress", "cancelled", "disputed"],
  in_progress: ["completed", "disputed"],
  completed: ["disputed"],
  cancelled: [],
  expired: [],
  disputed: ["completed", "cancelled"],
};

export function isValidTransition(from: TeacherPhase, to: TeacherPhase): boolean {
  return (ALLOWED_TRANSITIONS[from] || []).includes(to);
}

export function getPhaseLabel(phase: TeacherPhase): string {
  const labels: Record<TeacherPhase, string> = {
    open: "Open",
    accepted: "Accepted",
    scheduled: "Scheduled",
    classroom_ready: "Classroom Ready",
    in_progress: "In Progress",
    completed: "Completed",
    cancelled: "Cancelled",
    expired: "Expired",
    disputed: "Disputed",
  };
  return labels[phase] || phase;
}

// ── Student actions ────────────────────────────────────────────────
export interface StudentAction {
  label: string;
  nextPhase: TeacherPhase | null;
  requiresConfirmation?: boolean;
}

const STUDENT_ACTIONS: Partial<Record<TeacherPhase, StudentAction>> = {
  // After the teacher completes, student confirms
  completed: {
    label: "Confirm Completion",
    nextPhase: null, // will be handled via review flow
    requiresConfirmation: true,
  },
  // If teacher marked completed but student disputes
  classroom_ready: {
    label: "Join Classroom",
    nextPhase: "in_progress",
  },
};

export function getStudentAction(phase: TeacherPhase): StudentAction | null {
  const raw = STUDENT_ACTIONS[phase];
  if (!raw) return null;
  // For "completed", the next phase is effectively "rated" but we don't have rated yet; confirm leads to review.
  // For now, confirm completion triggers a confirmation flow, then the status goes to ... we'll handle via confirm function.
  if (phase === "completed") {
    return { label: "Confirm & Review", nextPhase: null, requiresConfirmation: true };
  }
  return raw;
}

// ── Teacher actions ────────────────────────────────────────────────
export interface TeacherAction {
  label: string;
  nextPhase: TeacherPhase;
  icon?: string;
}

const TEACHER_ACTIONS: Partial<Record<TeacherPhase, TeacherAction>> = {
  open: {
    label: "Accept Request",
    nextPhase: "accepted",
    icon: "account-check",
  },
  accepted: {
    label: "Propose Schedule",
    nextPhase: "scheduled",
    icon: "calendar-clock",
  },
  scheduled: {
    label: "Open Classroom",
    nextPhase: "classroom_ready",
    icon: "monitor",
  },
  classroom_ready: {
    label: "Start Lesson",
    nextPhase: "in_progress",
    icon: "play-circle",
  },
  in_progress: {
    label: "Complete Lesson",
    nextPhase: "completed",
    icon: "check-circle",
  },
};

export function getTeacherAction(phase: TeacherPhase): TeacherAction | null {
  return TEACHER_ACTIONS[phase] || null;
}
