import { supabase } from "../lib/supabase";
import type { ClassroomLayoutMode, ClassroomPresentation } from "./ClassroomTypes";

export function classroomPresentationFromRow(row: Record<string, any> | null): ClassroomPresentation | null {
  if (!row) return null;
  return {
    classroomId: String(row.classroom_id), materialId: row.material_id ? String(row.material_id) : null,
    presenterId: row.presenter_id ? String(row.presenter_id) : null, page: Number(row.page || 1), zoom: Number(row.zoom || 1),
    layoutMode: (row.layout_mode || "presentation") as ClassroomLayoutMode, active: Boolean(row.active),
    revision: Number(row.revision || 0), updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export class PresentationEngine {
  async load(classroomId: string): Promise<ClassroomPresentation | null> {
    const { data, error } = await supabase.from("berries_teacher_classroom_presentations").select("*").eq("classroom_id", classroomId).maybeSingle();
    if (error) throw error;
    return classroomPresentationFromRow(data as Record<string, any> | null);
  }

  async set(classroomId: string, value: { materialId?: string | null; page?: number; zoom?: number; layoutMode?: ClassroomLayoutMode; active?: boolean }): Promise<ClassroomPresentation> {
    const { data, error } = await supabase.rpc("set_teacher_classroom_presentation_phase2", {
      p_classroom_id: classroomId, p_material_id: value.materialId ?? null, p_page: value.page ?? 1,
      p_zoom: value.zoom ?? 1, p_layout_mode: value.layoutMode ?? "presentation", p_active: value.active ?? true,
    });
    if (error) throw error;
    return classroomPresentationFromRow(data as Record<string, any>)!;
  }

  start(classroomId: string, materialId: string, page = 1): Promise<ClassroomPresentation> {
    return this.set(classroomId, { materialId, page, active: true, layoutMode: "presentation" });
  }

  stop(classroomId: string): Promise<ClassroomPresentation> {
    return this.set(classroomId, { materialId: null, active: false, layoutMode: "board" });
  }
}
