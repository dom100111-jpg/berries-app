import { supabase } from "../lib/supabase";

export type LearningStudent = {
  student_id: string;
  student_name: string;
  latest_lesson_id: string;
  subject: string | null;
  lesson_status: string | null;
};

export type AssignmentSubmission = {
  id: string;
  assignment_id: string;
  student_id: string;
  answer_text: string;
  status: "draft" | "submitted" | "graded" | "returned";
  submitted_at: string | null;
  score: number | null;
  feedback: string | null;
  graded_at: string | null;
};

export type TeacherAssignment = {
  id: string;
  lesson_id: string;
  teacher_id: string;
  student_id: string;
  student_name?: string;
  teacher_name?: string;
  title: string;
  instructions: string;
  due_at: string | null;
  max_points: number;
  status: "draft" | "published" | "closed" | "archived";
  published_at: string | null;
  created_at: string;
  submission: AssignmentSubmission | null;
};

export type AssessmentQuestion = {
  id: string;
  assessment_id: string;
  position: number;
  question_type: "multiple_choice" | "true_false" | "short_answer" | "long_answer";
  prompt: string;
  options: string[];
  points: number;
};

export type AssessmentAttempt = {
  id: string;
  assessment_id: string;
  student_id: string;
  answers: Record<string, unknown>;
  status: "in_progress" | "submitted" | "graded" | "returned";
  submitted_at: string | null;
  auto_score: number | null;
  score: number | null;
  feedback: string | null;
  needs_manual_review: boolean;
  graded_at: string | null;
};

export type TeacherAssessment = {
  id: string;
  lesson_id: string;
  teacher_id: string;
  student_id: string;
  student_name?: string;
  teacher_name?: string;
  title: string;
  instructions: string;
  assessment_type: "quiz" | "test" | "practice" | "exam";
  due_at: string | null;
  total_points: number;
  status: "draft" | "published" | "closed" | "archived";
  created_at: string;
  questions: AssessmentQuestion[];
  attempt: AssessmentAttempt | null;
};

export type GradebookEntry = {
  id: string;
  teacher_id: string;
  student_id: string;
  student_name?: string;
  lesson_id: string | null;
  source_type: "homework" | "assessment" | "participation" | "attendance" | "manual";
  source_id: string | null;
  title: string;
  subject: string | null;
  score: number | null;
  max_points: number | null;
  percentage: number | null;
  letter_grade: string | null;
  feedback: string | null;
  graded_at: string;
};

export type ProgressReport = {
  id: string;
  teacher_id: string;
  student_id: string;
  student_name?: string;
  lesson_id: string | null;
  subject: string | null;
  period_label: string;
  summary: string;
  strengths: string[];
  areas_for_growth: string[];
  next_steps: string[];
  attendance_present: number;
  attendance_total: number;
  published_at: string | null;
  created_at: string;
};

export type GuardianLink = {
  id: string;
  student_id: string;
  student_name?: string;
  guardian_user_id: string | null;
  guardian_email: string | null;
  relationship: string;
  invite_code: string;
  status: "pending" | "active" | "revoked" | "expired";
  can_view_homework: boolean;
  can_view_results: boolean;
  can_view_attendance: boolean;
  created_at: string;
};

export type LearningGroupMember = {
  id: string;
  group_id: string;
  student_id: string;
  student_name?: string;
  active: boolean;
};

export type LearningGroup = {
  id: string;
  organization_id: string | null;
  teacher_id: string;
  name: string;
  subject: string | null;
  level: string | null;
  school_name: string | null;
  active: boolean;
  members: LearningGroupMember[];
};

export type TeacherLearningDashboard = {
  teacher_id: string;
  students: LearningStudent[];
  assignments: TeacherAssignment[];
  assessments: TeacherAssessment[];
  gradebook: GradebookEntry[];
  progress_reports: ProgressReport[];
  guardian_links: GuardianLink[];
  groups: LearningGroup[];
};

export type StudentLearningDashboard = {
  student_id: string;
  student_name: string;
  assignments: TeacherAssignment[];
  assessments: TeacherAssessment[];
  gradebook: GradebookEntry[];
  progress_reports: ProgressReport[];
  guardian_links: GuardianLink[];
  groups: LearningGroup[];
};

export type GuardianLearningDashboard = {
  children: GuardianLink[];
  assignments: TeacherAssignment[];
  assessments: TeacherAssessment[];
  gradebook: GradebookEntry[];
  progress_reports: ProgressReport[];
};

export type AdminLearningCounts = {
  assignments: number;
  assessments: number;
  gradebook_entries: number;
  active_guardians: number;
  organizations: number;
  active_groups: number;
};

export type AdminLearningOrganization = {
  id: string;
  owner_user_id: string;
  name: string;
  organization_type: string;
  country_code: string | null;
  city: string | null;
  member_count: number;
  group_count: number;
  created_at: string;
};

export type AdminLearningGroup = LearningGroup & {
  teacher_name: string;
  member_count: number;
};

export type AdminLearningDashboard = {
  counts: AdminLearningCounts;
  organizations: AdminLearningOrganization[];
  groups: AdminLearningGroup[];
  guardian_links: GuardianLink[];
};

function array<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function normalizeTeacherDashboard(value: unknown): TeacherLearningDashboard {
  const data = record(value);
  return {
    teacher_id: String(data.teacher_id || ""),
    students: array<LearningStudent>(data.students),
    assignments: array<TeacherAssignment>(data.assignments),
    assessments: array<TeacherAssessment>(data.assessments).map((item) => ({
      ...item,
      questions: array<AssessmentQuestion>(item.questions),
    })),
    gradebook: array<GradebookEntry>(data.gradebook),
    progress_reports: array<ProgressReport>(data.progress_reports),
    guardian_links: array<GuardianLink>(data.guardian_links),
    groups: array<LearningGroup>(data.groups).map((item) => ({
      ...item,
      members: array<LearningGroupMember>(item.members),
    })),
  };
}

function normalizeStudentDashboard(value: unknown): StudentLearningDashboard {
  const data = record(value);
  return {
    student_id: String(data.student_id || ""),
    student_name: String(data.student_name || "Student"),
    assignments: array<TeacherAssignment>(data.assignments),
    assessments: array<TeacherAssessment>(data.assessments).map((item) => ({
      ...item,
      questions: array<AssessmentQuestion>(item.questions),
    })),
    gradebook: array<GradebookEntry>(data.gradebook),
    progress_reports: array<ProgressReport>(data.progress_reports),
    guardian_links: array<GuardianLink>(data.guardian_links),
    groups: array<LearningGroup>(data.groups),
  };
}

function normalizeGuardianDashboard(value: unknown): GuardianLearningDashboard {
  const data = record(value);
  return {
    children: array<GuardianLink>(data.children),
    assignments: array<TeacherAssignment>(data.assignments),
    assessments: array<TeacherAssessment>(data.assessments),
    gradebook: array<GradebookEntry>(data.gradebook),
    progress_reports: array<ProgressReport>(data.progress_reports),
  };
}

function normalizeAdminDashboard(value: unknown): AdminLearningDashboard {
  const data = record(value);
  const counts = record(data.counts);
  return {
    counts: {
      assignments: Number(counts.assignments || 0),
      assessments: Number(counts.assessments || 0),
      gradebook_entries: Number(counts.gradebook_entries || 0),
      active_guardians: Number(counts.active_guardians || 0),
      organizations: Number(counts.organizations || 0),
      active_groups: Number(counts.active_groups || 0),
    },
    organizations: array<AdminLearningOrganization>(data.organizations),
    groups: array<AdminLearningGroup>(data.groups).map((item) => ({
      ...item,
      members: array<LearningGroupMember>(item.members),
    })),
    guardian_links: array<GuardianLink>(data.guardian_links),
  };
}

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name as any, args as any);
  if (error) throw error;
  return data as T;
}

class TeacherLearningService {

  async getAdminDashboard(): Promise<AdminLearningDashboard> {
    return normalizeAdminDashboard(await rpc("get_private_teacher_learning_admin_dashboard_sprint5"));
  }

  async setGroupActive(groupId: string, active: boolean): Promise<boolean> {
    return rpc("set_private_teacher_learning_group_active_sprint5", {
      p_group_id: groupId,
      p_active: active,
    });
  }

  async setGuardianLinkStatus(linkId: string, status: GuardianLink["status"]): Promise<string> {
    return rpc("set_private_teacher_guardian_link_status_sprint5", {
      p_link_id: linkId,
      p_status: status,
    });
  }

  async getTeacherDashboard(): Promise<TeacherLearningDashboard> {
    return normalizeTeacherDashboard(await rpc("get_teacher_learning_dashboard_sprint5"));
  }

  async getStudentDashboard(): Promise<StudentLearningDashboard> {
    return normalizeStudentDashboard(await rpc("get_student_learning_dashboard_sprint5"));
  }

  async getGuardianDashboard(): Promise<GuardianLearningDashboard> {
    return normalizeGuardianDashboard(await rpc("get_guardian_learning_dashboard_sprint5"));
  }

  async createAssignment(input: {
    lessonId: string;
    title: string;
    instructions?: string;
    dueAt?: string | null;
    maxPoints?: number;
    publish?: boolean;
  }): Promise<TeacherAssignment> {
    return rpc("create_teacher_assignment_sprint5", {
      p_lesson_id: input.lessonId,
      p_title: input.title,
      p_instructions: input.instructions || "",
      p_due_at: input.dueAt || null,
      p_max_points: input.maxPoints ?? 100,
      p_publish: input.publish !== false,
      p_attachment_material_id: null,
    });
  }

  async submitAssignment(assignmentId: string, answerText: string): Promise<AssignmentSubmission> {
    return rpc("submit_teacher_assignment_sprint5", {
      p_assignment_id: assignmentId,
      p_answer_text: answerText,
      p_attachment_material_id: null,
    });
  }

  async gradeAssignment(submissionId: string, score: number, feedback?: string): Promise<AssignmentSubmission> {
    return rpc("grade_teacher_assignment_sprint5", {
      p_submission_id: submissionId,
      p_score: score,
      p_feedback: feedback || null,
    });
  }

  async createAssessment(input: {
    lessonId: string;
    title: string;
    instructions?: string;
    assessmentType?: TeacherAssessment["assessment_type"];
    dueAt?: string | null;
    totalPoints?: number;
    questionPrompt: string;
    questionType: AssessmentQuestion["question_type"];
    options?: string[];
    correctAnswer?: string | boolean | null;
    questionPoints?: number;
    publish?: boolean;
  }): Promise<TeacherAssessment> {
    return rpc("create_teacher_assessment_sprint5", {
      p_lesson_id: input.lessonId,
      p_title: input.title,
      p_instructions: input.instructions || "",
      p_assessment_type: input.assessmentType || "quiz",
      p_due_at: input.dueAt || null,
      p_total_points: input.totalPoints ?? 100,
      p_question_prompt: input.questionPrompt,
      p_question_type: input.questionType,
      p_options: input.options || [],
      p_correct_answer: input.correctAnswer ?? null,
      p_question_points: input.questionPoints ?? input.totalPoints ?? 100,
      p_publish: input.publish !== false,
    });
  }

  async addAssessmentQuestion(input: {
    assessmentId: string;
    prompt: string;
    questionType: AssessmentQuestion["question_type"];
    options?: string[];
    correctAnswer?: string | boolean | null;
    points?: number;
    explanation?: string;
  }): Promise<AssessmentQuestion> {
    return rpc("add_teacher_assessment_question_sprint5", {
      p_assessment_id: input.assessmentId,
      p_prompt: input.prompt,
      p_question_type: input.questionType,
      p_options: input.options || [],
      p_correct_answer: input.correctAnswer ?? null,
      p_points: input.points ?? 1,
      p_explanation: input.explanation || null,
    });
  }

  async submitAssessment(assessmentId: string, answers: Record<string, unknown>): Promise<AssessmentAttempt> {
    return rpc("submit_teacher_assessment_sprint5", {
      p_assessment_id: assessmentId,
      p_answers: answers,
    });
  }

  async gradeAssessment(attemptId: string, score: number, feedback?: string): Promise<AssessmentAttempt> {
    return rpc("grade_teacher_assessment_sprint5", {
      p_attempt_id: attemptId,
      p_score: score,
      p_feedback: feedback || null,
    });
  }

  async saveProgressReport(input: {
    studentId: string;
    lessonId?: string | null;
    subject?: string;
    periodLabel?: string;
    summary: string;
    strengths?: string[];
    areasForGrowth?: string[];
    nextSteps?: string[];
    attendancePresent?: number;
    attendanceTotal?: number;
    publish?: boolean;
  }): Promise<ProgressReport> {
    return rpc("save_teacher_progress_report_sprint5", {
      p_student_id: input.studentId,
      p_lesson_id: input.lessonId || null,
      p_subject: input.subject || null,
      p_period_label: input.periodLabel || "Current term",
      p_summary: input.summary,
      p_strengths: input.strengths || [],
      p_areas_for_growth: input.areasForGrowth || [],
      p_next_steps: input.nextSteps || [],
      p_attendance_present: input.attendancePresent ?? 0,
      p_attendance_total: input.attendanceTotal ?? 0,
      p_publish: input.publish !== false,
    });
  }

  async createGuardianInvite(studentId: string, guardianEmail?: string, relationship = "parent"): Promise<GuardianLink> {
    return rpc("create_teacher_guardian_invite_sprint5", {
      p_student_id: studentId,
      p_guardian_email: guardianEmail || null,
      p_relationship: relationship,
    });
  }

  async acceptGuardianInvite(inviteCode: string): Promise<GuardianLink> {
    return rpc("accept_teacher_guardian_invite_sprint5", {
      p_invite_code: inviteCode.trim().toUpperCase(),
    });
  }

  async createGroup(input: {
    name: string;
    subject?: string;
    level?: string;
    schoolName?: string;
    studentIds?: string[];
  }): Promise<LearningGroup> {
    return rpc("create_teacher_learning_group_sprint5", {
      p_name: input.name,
      p_subject: input.subject || null,
      p_level: input.level || null,
      p_school_name: input.schoolName || null,
      p_student_ids: input.studentIds || [],
    });
  }
}

export const teacherLearningService = new TeacherLearningService();
