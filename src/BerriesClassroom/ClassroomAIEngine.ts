import { supabase } from "../lib/supabase";
import type { ClassroomAIAction, ClassroomAIRequest, ClassroomAIResult } from "./ClassroomAI";

function resultFromRow(row: Record<string, any>): ClassroomAIResult {
  return {
    id: String(row.id),
    classroomId: String(row.classroom_id || row.classroomId || ""),
    lessonId: row.lesson_id || row.lessonId ? String(row.lesson_id || row.lessonId) : null,
    action: String(row.action) as ClassroomAIAction,
    title: String(row.title || "AI teaching content"),
    content: String(row.output_text || row.content || ""),
    model: row.model ? String(row.model) : null,
    reviewedAt: row.reviewed_at || row.reviewedAt ? String(row.reviewed_at || row.reviewedAt) : null,
    createdAt: String(row.created_at || row.createdAt || new Date().toISOString()),
  };
}

export class ClassroomAIEngine {
  async generate(request: ClassroomAIRequest): Promise<ClassroomAIResult> {
    const topic = request.topic.trim();
    if (!request.classroomId) throw new Error("Open a classroom before using the AI Teacher.");
    if (!topic) throw new Error("Add a topic or the content you want help with.");
    if (topic.length > 4000) throw new Error("The topic is too long. Keep it below 4,000 characters.");
    if ((request.studentWork || "").length > 12_000) throw new Error("Student work is limited to 12,000 characters per request.");

    const { data, error } = await supabase.functions.invoke("classroom-ai", {
      body: {
        ...request,
        topic,
        durationMinutes: Math.max(5, Math.min(240, Number(request.durationMinutes) || 40)),
        gradeLevel: request.gradeLevel.trim() || "mixed ability",
        language: request.language.trim() || "English",
        instructions: request.instructions?.trim() || "",
        studentWork: request.studentWork?.trim() || "",
        rubric: request.rubric?.trim() || "",
      },
    });
    if (error) throw error;
    if (data?.error) throw new Error(String(data.error));
    if (!data?.result) throw new Error("The AI Teacher returned an empty response.");
    return resultFromRow(data.result as Record<string, any>);
  }

  async history(classroomId: string, limit = 20): Promise<ClassroomAIResult[]> {
    const { data, error } = await supabase.rpc("get_teacher_classroom_ai_history_sprint4", {
      p_classroom_id: classroomId,
      p_limit: Math.max(1, Math.min(100, limit)),
    });
    if (error) throw error;
    return (data || []).map((row: any) => resultFromRow(row));
  }

  async markReviewed(generationId: string, reviewed = true): Promise<string | null> {
    const { data, error } = await supabase.rpc("review_teacher_classroom_ai_generation_sprint4", {
      p_generation_id: generationId,
      p_reviewed: reviewed,
    });
    if (error) throw error;
    return data ? String(data) : null;
  }
}
