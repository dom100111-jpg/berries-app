import { supabase } from "../lib/supabase";
import type { ClassroomLayoutMode } from "./ClassroomTypes";
import type { ClassroomResourceState } from "./ClassroomResourceEngine";

export type ClassroomLiveState = {
  classroomId: string;
  layoutMode: ClassroomLayoutMode;
  forceFollowTeacher: boolean;
  focusParticipantId: string | null;
  resources: ClassroomResourceState;
  revision: number;
  updatedBy: string | null;
  updatedAt: string;
};

export type ClassroomLiveStatePatch = Partial<Pick<ClassroomLiveState, "layoutMode" | "forceFollowTeacher" | "focusParticipantId" | "resources">>;

export function defaultClassroomLiveState(classroomId = ""): ClassroomLiveState {
  return {
    classroomId,
    layoutMode: "board",
    forceFollowTeacher: false,
    focusParticipantId: null,
    resources: { layers: [], updatedBy: "", updatedAt: new Date(0).toISOString() },
    revision: 0,
    updatedBy: null,
    updatedAt: new Date(0).toISOString(),
  };
}

export function classroomLiveStateFromRow(row: Record<string, any> | null, classroomId = ""): ClassroomLiveState {
  if (!row) return defaultClassroomLiveState(classroomId);
  const resourceState = (row.resource_state || row.resources || {}) as Partial<ClassroomResourceState>;
  return {
    classroomId: String(row.classroom_id || row.classroomId || classroomId),
    layoutMode: (row.layout_mode || row.layoutMode || "board") as ClassroomLayoutMode,
    forceFollowTeacher: Boolean(row.force_follow_teacher ?? row.forceFollowTeacher),
    focusParticipantId: row.focus_participant_id || row.focusParticipantId || null,
    resources: {
      layers: Array.isArray(resourceState.layers) ? resourceState.layers : [],
      updatedBy: String(resourceState.updatedBy || row.updated_by || ""),
      updatedAt: String(resourceState.updatedAt || row.updated_at || new Date(0).toISOString()),
    },
    revision: Number(row.revision || 0),
    updatedBy: row.updated_by || row.updatedBy || null,
    updatedAt: String(row.updated_at || row.updatedAt || new Date().toISOString()),
  };
}

export class ClassroomLiveStateEngine {
  async load(classroomId: string): Promise<ClassroomLiveState> {
    const { data, error } = await supabase.rpc("get_teacher_classroom_live_state_sprint3", { p_classroom_id: classroomId });
    if (error) throw error;
    return classroomLiveStateFromRow(data as Record<string, any> | null, classroomId);
  }

  async save(classroomId: string, current: ClassroomLiveState, patch: ClassroomLiveStatePatch): Promise<ClassroomLiveState> {
    const next: ClassroomLiveState = {
      ...current,
      ...patch,
      classroomId,
      resources: patch.resources || current.resources,
    };
    const { data, error } = await supabase.rpc("save_teacher_classroom_live_state_sprint3", {
      p_classroom_id: classroomId,
      p_layout_mode: next.layoutMode,
      p_force_follow_teacher: next.forceFollowTeacher,
      p_focus_participant_id: next.focusParticipantId,
      p_resource_state: next.resources,
    });
    if (error) throw error;
    return classroomLiveStateFromRow(data as Record<string, any>, classroomId);
  }
}
