export type ClassroomAIAction =
  | "lesson_plan"
  | "worksheet"
  | "quiz"
  | "reading_activity"
  | "explain"
  | "simplify"
  | "translate"
  | "feedback"
  | "grade_support"
  | "parent_feedback";

export type ClassroomAIModule = "planning" | "content" | "assistant" | "feedback";

export type ClassroomAIPreset = {
  action: ClassroomAIAction;
  module: ClassroomAIModule;
  label: string;
  description: string;
  icon: string;
};

export type ClassroomAIRequest = {
  classroomId: string;
  action: ClassroomAIAction;
  lessonTitle?: string;
  topic: string;
  gradeLevel: string;
  durationMinutes: number;
  language: string;
  instructions?: string;
  studentWork?: string;
  rubric?: string;
};

export type ClassroomAIResult = {
  id: string;
  classroomId: string;
  lessonId: string | null;
  action: ClassroomAIAction;
  title: string;
  content: string;
  model: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

export const CLASSROOM_AI_PRESETS: ClassroomAIPreset[] = [
  { action: "lesson_plan", module: "planning", label: "Lesson plan", description: "Objectives, timing, activities and checks for understanding.", icon: "calendar-text" },
  { action: "worksheet", module: "content", label: "Worksheet", description: "A printable classroom worksheet with an answer guide.", icon: "file-document-edit-outline" },
  { action: "quiz", module: "content", label: "Quiz", description: "Age-appropriate questions and a separate answer key.", icon: "head-question-outline" },
  { action: "reading_activity", module: "content", label: "Reading activity", description: "A short passage, vocabulary and comprehension tasks.", icon: "book-open-page-variant-outline" },
  { action: "explain", module: "assistant", label: "Explain a topic", description: "A clear teaching explanation with examples and questions.", icon: "lightbulb-on-outline" },
  { action: "simplify", module: "assistant", label: "Simplify", description: "Rewrite difficult content for the selected age or level.", icon: "format-text-variant-outline" },
  { action: "translate", module: "assistant", label: "Language help", description: "Translate teaching content while keeping classroom meaning.", icon: "translate" },
  { action: "feedback", module: "feedback", label: "Student feedback", description: "Strengths, corrections and supportive next steps.", icon: "message-text-outline" },
  { action: "grade_support", module: "feedback", label: "Marking support", description: "Evidence-based rubric assistance for teacher review.", icon: "clipboard-check-outline" },
  { action: "parent_feedback", module: "feedback", label: "Parent feedback", description: "A clear, respectful progress message for a parent.", icon: "account-heart-outline" },
];

export const CLASSROOM_AI_MODULE_LABELS: Record<ClassroomAIModule, string> = {
  planning: "Module 1 · Lesson Builder",
  content: "Module 2 · Classroom Content",
  assistant: "Module 3 · Teaching Assistant",
  feedback: "Module 4 · Feedback & Marking",
};

export function getClassroomAIPreset(action: ClassroomAIAction): ClassroomAIPreset {
  return CLASSROOM_AI_PRESETS.find((item) => item.action === action) || CLASSROOM_AI_PRESETS[0];
}
