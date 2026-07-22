import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const allowedActions = new Set([
  "lesson_plan", "worksheet", "quiz", "reading_activity",
  "explain", "simplify", "translate",
  "feedback", "grade_support", "parent_feedback",
]);

const titles: Record<string, string> = {
  lesson_plan: "AI Lesson Plan",
  worksheet: "AI Classroom Worksheet",
  quiz: "AI Quiz",
  reading_activity: "AI Reading Activity",
  explain: "AI Teaching Explanation",
  simplify: "AI Simplified Explanation",
  translate: "AI Language Support",
  feedback: "AI Student Feedback Draft",
  grade_support: "AI Marking Support",
  parent_feedback: "AI Parent Feedback Draft",
};

function text(value: unknown, max: number): string {
  return String(value || "").trim().slice(0, max);
}

function actionInstructions(action: string): string {
  switch (action) {
    case "lesson_plan": return "Create a complete lesson plan with objectives, prior knowledge, materials, a timed teaching sequence, differentiation, checks for understanding, and an exit activity.";
    case "worksheet": return "Create a classroom-ready worksheet with clear instructions, varied questions, space cues for answers, and a separate teacher answer guide.";
    case "quiz": return "Create an age-appropriate quiz with a balanced mix of question types. Put the answer key after a clear TEACHER ANSWER KEY heading.";
    case "reading_activity": return "Create a short age-appropriate reading passage, target vocabulary, comprehension questions, a speaking task, and an answer guide.";
    case "explain": return "Explain the topic clearly using simple steps, examples, common misconceptions, checking questions, and one short practice activity.";
    case "simplify": return "Rewrite the supplied content for the requested learner level without losing the important meaning. Include a tiny vocabulary box.";
    case "translate": return "Translate or adapt the content into the requested output language. Preserve educational meaning and add a short bilingual vocabulary list when useful.";
    case "feedback": return "Draft supportive feedback based only on the supplied work or observations. Separate strengths, corrections, and next steps. Do not invent performance evidence.";
    case "grade_support": return "Compare the supplied work with the rubric. Cite evidence from the work, identify what meets each criterion, flag missing evidence, and suggest a provisional range for teacher review. Never present the grade as final.";
    case "parent_feedback": return "Draft a respectful parent message based only on the supplied observations. Include progress, one specific strength, one development area, and a practical home-support suggestion.";
    default: return "Create useful teacher-reviewed classroom content.";
  }
}

function extractOutput(payload: any): string {
  if (typeof payload?.output_text === "string" && payload.output_text.trim()) return payload.output_text.trim();
  const parts: string[] = [];
  for (const item of payload?.output || []) {
    for (const content of item?.content || []) {
      if ((content?.type === "output_text" || content?.type === "text") && typeof content?.text === "string") parts.push(content.text);
    }
  }
  return parts.join("\n").trim();
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) throw new Error("Authentication required");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const openAIKey = Deno.env.get("OPENAI_API_KEY");
    if (!openAIKey) throw new Error("OPENAI_API_KEY has not been configured for the classroom-ai function");

    const client = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) throw new Error("Invalid session");

    const body = await request.json();
    const classroomId = text(body.classroomId, 100);
    const action = text(body.action, 40);
    const topic = text(body.topic, 4000);
    const lessonTitle = text(body.lessonTitle, 300);
    const gradeLevel = text(body.gradeLevel, 120) || "mixed ability";
    const language = text(body.language, 80) || "English";
    const instructions = text(body.instructions, 4000);
    const studentWork = text(body.studentWork, 12000);
    const rubric = text(body.rubric, 6000);
    const durationMinutes = Math.max(5, Math.min(240, Number(body.durationMinutes) || 40));

    if (!classroomId || !topic || !allowedActions.has(action)) throw new Error("classroomId, a supported action, and topic are required");
    const { data: isTeacher, error: teacherError } = await client.rpc("is_teacher_classroom_teacher", { p_classroom_id: classroomId, p_user_id: auth.user.id });
    if (teacherError || !isTeacher) throw new Error("Only the lesson teacher can use the Berries AI Teacher");

    const { data: classroomContext, error: contextError } = await client.rpc("get_teacher_classroom_phase1_context", { p_classroom_id: classroomId });
    if (contextError) throw contextError;
    const lessonId = classroomContext?.lessonId || classroomContext?.lesson_id || null;
    const effectiveLessonTitle = lessonTitle || String(classroomContext?.lessonTitle || "Live lesson");

    const systemPrompt = [
      "You are Berries AI Teacher, a private teaching assistant used by a real teacher during lesson preparation and live teaching.",
      "Write practical, classroom-ready content in the requested language.",
      "Be age-appropriate, inclusive, clear, and factually careful.",
      "Do not claim to have observed a student beyond the supplied evidence.",
      "For feedback and marking, the teacher makes the final decision; label any score or level as provisional.",
      "Do not include hidden reasoning. Give only the useful teacher-facing result.",
      "Avoid unnecessary personal data and never diagnose a learner.",
    ].join(" ");

    const userPrompt = [
      `TASK: ${actionInstructions(action)}`,
      `LESSON: ${effectiveLessonTitle}`,
      `TOPIC OR SOURCE CONTENT:\n${topic}`,
      `LEARNER AGE / LEVEL: ${gradeLevel}`,
      `AVAILABLE TIME: ${durationMinutes} minutes`,
      `OUTPUT LANGUAGE: ${language}`,
      instructions ? `TEACHER INSTRUCTIONS:\n${instructions}` : "",
      studentWork ? `STUDENT WORK OR OBSERVATIONS:\n${studentWork}` : "",
      rubric ? `RUBRIC OR SUCCESS CRITERIA:\n${rubric}` : "",
      "FORMAT: Use short headings and readable spacing. Finish with a short 'Teacher review' checklist.",
    ].filter(Boolean).join("\n\n");

    const model = Deno.env.get("OPENAI_MODEL") || "gpt-5-mini";
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Authorization": `Bearer ${openAIKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, instructions: systemPrompt, input: userPrompt, store: false }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload?.error?.message || "The AI provider rejected the request");
    const output = extractOutput(payload);
    if (!output) throw new Error("The AI provider returned an empty result");

    const title = titles[action] || "AI Teaching Content";
    const { data: saved, error: saveError } = await client.from("berries_teacher_classroom_ai_generations").insert({
      classroom_id: classroomId,
      lesson_id: lessonId,
      teacher_user_id: auth.user.id,
      action,
      title,
      request: { lessonTitle: effectiveLessonTitle, topic, gradeLevel, durationMinutes, language, instructions, hasStudentWork: Boolean(studentWork), hasRubric: Boolean(rubric) },
      output_text: output,
      model,
    }).select("id,classroom_id,lesson_id,action,title,output_text,model,reviewed_at,created_at").single();
    if (saveError) throw saveError;

    return Response.json({ result: saved }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400, headers: corsHeaders });
  }
});
