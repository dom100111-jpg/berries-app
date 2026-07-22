// src/services/TeacherService.ts
// BERRIES PRIVATE TEACHER – enterprise backend service wrapper
// Fully typed, handles all CRUD, realtime, and storage.

import { supabase } from "../lib/supabase";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";

// ── TYPES ────────────────────────────────────────────────────────────

export type TeacherProfile = {
  id: string;
  user_id: string;
  full_name: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  languages: string[];
  teaching_levels: string[];
  hourly_rate: number;
  currency: string;
  is_online: boolean;
  accepts_online: boolean;
  accepts_in_person: boolean;
  verification_status: string;
  rating: number;
  total_reviews: number;
  total_lessons: number;
  created_at: string;
  updated_at: string;
};

export type TeacherSubject = {
  id: string;
  teacher_id: string;
  subject: string;
  level: string | null;
  price_per_hour: number | null;
  created_at: string;
};

export type TeacherRequestRow = {
  id: string;
  student_id: string;
  requested_teacher_id: string | null;
  subject: string;
  level: string | null;
  description: string | null;
  lesson_mode: string;
  lesson_type: string;
  preferred_start: string | null;
  preferred_end: string | null;
  address: string | null;
  budget: number | null;
  currency: string;
  status: string;
  accepted_teacher_id: string | null;
  accepted_offer_id: string | null;
  locked_at: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TeacherOfferRow = {
  id: string;
  request_id: string;
  teacher_id: string;
  message: string | null;
  proposed_price: number | null;
  proposed_start: string | null;
  proposed_end: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

export type TeacherLessonRow = {
  id: string;
  request_id: string | null;
  student_id: string;
  teacher_id: string;
  subject: string;
  lesson_mode: string;
  lesson_type: string;
  scheduled_start: string | null;
  scheduled_end: string | null;
  schedule_status: "pending" | "proposed" | "confirmed" | "declined";
  schedule_proposed_at: string | null;
  schedule_confirmed_at: string | null;
  actual_start: string | null;
  actual_end: string | null;
  status: string;
  price: number | null;
  currency: string;
  created_at: string;
  updated_at: string;
};

export type ClassroomRow = {
  id: string;
  lesson_id: string;
  teacher_id: string;
  status: string;
  whiteboard_enabled: boolean;
  video_enabled: boolean;
  recording_enabled: boolean;
  screen_share_enabled: boolean;
  external_view_token: string | null;
  external_view_expires_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ClassroomParticipantRow = {
  id: string;
  classroom_id: string;
  user_id: string;
  role: string;
  camera_on: boolean;
  mic_on: boolean;
  can_draw: boolean;
  can_speak: boolean;
  joined_at: string;
  left_at: string | null;
};

export type WhiteboardActionRow = {
  id: string;
  whiteboard_id: string;
  user_id: string;
  action_type: string;
  payload: Record<string, unknown>;
  created_at: string;
};

export type ClassroomMessageRow = {
  id: string;
  classroom_id: string;
  sender_id: string;
  sender_name: string | null;
  message: string | null;
  attachment_url: string | null;
  created_at: string;
};

export type TeachingMaterialRow = {
  id: string;
  teacher_id: string;
  title: string;
  description: string | null;
  file_url: string;
  file_type: string | null;
  subject: string | null;
  level: string | null;
  visibility: string;
  price: number;
  currency: string;
  created_at: string;
  updated_at: string;
};

export type LessonNoteRow = {
  id: string;
  lesson_id: string;
  student_id: string;
  note: string | null;
  saved_whiteboard_url: string | null;
  created_at: string;
  updated_at: string;
};

export type LessonMaterialRow = {
  id: string;
  lesson_id: string;
  material_id: string;
  created_at: string;
  material?: TeachingMaterialRow;
};

export type TeacherRecordingRow = {
  id: string;
  lesson_id: string;
  classroom_id: string | null;
  file_url: string | null;
  duration_seconds: number | null;
  visible_to_students: boolean;
  created_at: string;
};

export type TeacherReviewRow = {
  id: string;
  lesson_id: string;
  student_id: string;
  teacher_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
};

export type TeacherLiveLocation = {
  teacher_id: string;
  latitude: number;
  longitude: number;
  heading: number | null;
  speed: number | null;
  updated_at: string;
};

export type TeacherPaymentRow = {
  id: string;
  teacher_id: string;
  amount: number;
  currency: string;
  status: string;
  created_at: string;
  updated_at?: string;
};

// ── SINGLETON SERVICE ────────────────────────────────────────────────

export class TeacherService {
  private static instance: TeacherService | null = null;

  static getInstance(): TeacherService {
    if (!this.instance) this.instance = new TeacherService();
    return this.instance;
  }

  private _userId: string | null = null;
  private async userId(): Promise<string> {
    if (this._userId) return this._userId;
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw new Error("Not authenticated");
    this._userId = data.user.id;
    return this._userId;
  }

  private async approvedTeacherProfile(): Promise<TeacherProfile> {
    const profile = await this.getMyProfile();
    if (!profile) throw new Error("Create your teacher profile before opening the teacher dashboard.");
    const status = String(profile.verification_status || "pending").toLowerCase();
    if (status !== "approved") throw new Error(`Your teacher application is ${status}. You can teach after an administrator approves it.`);
    return profile;
  }

  private generateUUID(): string {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  // ============================================================
  // PROFILE
  // ============================================================

  async getMyProfile(): Promise<TeacherProfile | null> {
    const uid = await this.userId();
    const { data } = await supabase
      .from("berries_teacher_profiles")
      .select("*")
      .eq("user_id", uid)
      .maybeSingle();
    return data as TeacherProfile | null;
  }

  async getProfileById(teacherId: string): Promise<TeacherProfile | null> {
    const { data } = await supabase
      .from("berries_teacher_profiles")
      .select("*")
      .eq("id", teacherId)
      .maybeSingle();
    return data as TeacherProfile | null;
  }

  async upsertProfile(payload: Partial<TeacherProfile>): Promise<TeacherProfile> {
    const uid = await this.userId();
    const editable = {
      full_name: payload.full_name,
      display_name: payload.display_name,
      avatar_url: payload.avatar_url,
      bio: payload.bio,
      languages: payload.languages,
      teaching_levels: payload.teaching_levels,
      hourly_rate: payload.hourly_rate,
      currency: payload.currency,
      is_online: payload.is_online,
      accepts_online: payload.accepts_online,
      accepts_in_person: payload.accepts_in_person,
    };
    const existing = await this.getMyProfile();
    const query = existing
      ? supabase.from("berries_teacher_profiles").update(editable).eq("id", existing.id)
      : supabase.from("berries_teacher_profiles").insert({ ...editable, user_id: uid });
    const { data, error } = await query.select("*").single();
    if (error) throw error;
    return data as TeacherProfile;
  }

  async getMySubjects(): Promise<TeacherSubject[]> {
    const prof = await this.getMyProfile();
    if (!prof) return [];
    const { data } = await supabase
      .from("berries_teacher_subjects")
      .select("*")
      .eq("teacher_id", prof.id);
    return (data || []) as TeacherSubject[];
  }

  async getTeacherSubjects(teacherId: string): Promise<TeacherSubject[]> {
    const { data } = await supabase
      .from("berries_teacher_subjects")
      .select("*")
      .eq("teacher_id", teacherId);
    return (data || []) as TeacherSubject[];
  }

  async addSubject(subject: string, level?: string, pricePerHour?: number) {
    const prof = await this.getMyProfile();
    if (!prof) throw new Error("No profile");
    const { data, error } = await supabase
      .from("berries_teacher_subjects")
      .insert({
        teacher_id: prof.id,
        subject,
        level: level || null,
        price_per_hour: pricePerHour || null,
      })
      .select("*")
      .single();
    if (error) throw error;
    return data as TeacherSubject;
  }

  async removeSubject(subjectId: string) {
    const { error } = await supabase
      .from("berries_teacher_subjects")
      .delete()
      .eq("id", subjectId);
    if (error) throw error;
  }

  // ============================================================
  // SEARCH TEACHERS
  // ============================================================

  async searchTeachers(params: {
    subject?: string;
    level?: string;
    lat?: number;
    lng?: number;
    radiusKm?: number;
  }): Promise<TeacherProfile[]> {
    let query = supabase
      .from("berries_teacher_profiles")
      .select("*, berries_teacher_subjects!inner(subject, level)")
      .eq("verification_status", "approved");

    if (params.subject) {
      query = query.ilike("berries_teacher_subjects.subject", params.subject);
    }
    if (params.level) {
      query = query.ilike("berries_teacher_subjects.level", params.level);
    }

    const { data, error } = await query.limit(50);
    if (error) throw error;
    if (!data) return [];

    const map = new Map<string, TeacherProfile>();
    (data as any[]).forEach((row: any) => {
      const profile: TeacherProfile = {
        id: row.id,
        user_id: row.user_id,
        full_name: row.full_name,
        display_name: row.display_name,
        avatar_url: row.avatar_url,
        bio: row.bio,
        languages: row.languages,
        teaching_levels: row.teaching_levels,
        hourly_rate: row.hourly_rate,
        currency: row.currency,
        is_online: row.is_online,
        accepts_online: row.accepts_online,
        accepts_in_person: row.accepts_in_person,
        verification_status: row.verification_status,
        rating: row.rating,
        total_reviews: row.total_reviews,
        total_lessons: row.total_lessons,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
      map.set(profile.id, profile);
    });
    return Array.from(map.values());
  }

  // ============================================================
  // STUDENT REQUESTS
  // ============================================================

  async createRequest(payload: {
    subject: string;
    level?: string;
    description?: string;
    lesson_mode?: string;
    lesson_type?: string;
    preferred_start?: string;
    preferred_end?: string;
    address?: string;
    budget?: number;
    requested_teacher_id?: string;
  }): Promise<TeacherRequestRow> {
    const uid = await this.userId();
    const { data, error } = await supabase
      .from("berries_teacher_requests")
      .insert({
        student_id: uid,
        subject: payload.subject,
        level: payload.level || null,
        description: payload.description || null,
        lesson_mode: payload.lesson_mode || "online",
        lesson_type: payload.lesson_type || "one_on_one",
        preferred_start: payload.preferred_start || null,
        preferred_end: payload.preferred_end || null,
        address: payload.address || null,
        budget: payload.budget || null,
        requested_teacher_id: payload.requested_teacher_id || null,
        status: "open",
        expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      })
      .select("*")
      .single();
    if (error) throw error;
    return data as TeacherRequestRow;
  }

  async getMyRequests(): Promise<TeacherRequestRow[]> {
    const uid = await this.userId();
    const { data } = await supabase
      .from("berries_teacher_requests")
      .select("*")
      .eq("student_id", uid)
      .order("created_at", { ascending: false })
      .limit(50);
    return (data || []) as TeacherRequestRow[];
  }

  async getRequestById(requestId: string): Promise<TeacherRequestRow | null> {
    const { data } = await supabase
      .from("berries_teacher_requests")
      .select("*")
      .eq("id", requestId)
      .maybeSingle();
    return (data as TeacherRequestRow) || null;
  }

  async getOpenRequests(): Promise<TeacherRequestRow[]> {
    const { data } = await supabase
      .from("berries_teacher_requests")
      .select("*")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(30);
    return (data || []) as TeacherRequestRow[];
  }

  async cancelRequest(requestId: string): Promise<TeacherRequestRow> {
    const { error } = await supabase.rpc("cancel_teacher_request", { p_request_id: requestId });
    if (error) throw error;
    const request = await this.getRequestById(requestId);
    if (!request) throw new Error("Cancelled request could not be loaded");
    return request;
  }

  // ============================================================
  // OFFERS (Teacher side)
  // ============================================================

  async getMyOffers(): Promise<TeacherOfferRow[]> {
    const prof = await this.getMyProfile();
    if (!prof) return [];
    const { data } = await supabase
      .from("berries_teacher_request_offers")
      .select("*")
      .eq("teacher_id", prof.id)
      .order("created_at", { ascending: false });
    return (data || []) as TeacherOfferRow[];
  }

  async submitOffer(
    requestId: string,
    payload: {
      message?: string;
      price?: number;
      proposedStart?: string;
      proposedEnd?: string;
    }
  ): Promise<TeacherOfferRow> {
    const prof = await this.getMyProfile();
    if (!prof) throw new Error("No profile");
    const { data, error } = await supabase
      .from("berries_teacher_request_offers")
      .upsert(
        {
          request_id: requestId,
          teacher_id: prof.id,
          message: payload.message || null,
          proposed_price: payload.price || null,
          proposed_start: payload.proposedStart || null,
          proposed_end: payload.proposedEnd || null,
          status: "pending",
        },
        { onConflict: "request_id,teacher_id" }
      )
      .select("*")
      .single();
    if (error) throw error;
    return data as TeacherOfferRow;
  }

  async acceptRequest(requestId: string): Promise<{
    requestId: string;
    lessonId: string;
    classroomId: string;
  }> {
    const prof = await this.approvedTeacherProfile();
    const { data, error } = await supabase.rpc("accept_teacher_request", {
      p_request_id: requestId,
      p_teacher_id: prof.id,
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    if (!result?.accepted) throw new Error("This request has expired");
    return {
      requestId: result.request_id,
      lessonId: result.lesson_id,
      classroomId: result.classroom_id,
    };
  }

  // ============================================================
  // LESSONS
  // ============================================================

  async getMyLessons(status?: string): Promise<TeacherLessonRow[]> {
    const uid = await this.userId();
    const prof = await this.getMyProfile();
    const lessonsMap = new Map<string, TeacherLessonRow>();

    let studentQuery = supabase
      .from("berries_teacher_lessons")
      .select("*")
      .eq("student_id", uid);
    if (status) studentQuery = studentQuery.eq("status", status);
    const { data: studentLessons } = await studentQuery
      .order("scheduled_start", { ascending: true })
      .limit(50);
    if (studentLessons) {
      (studentLessons as TeacherLessonRow[]).forEach((l) => lessonsMap.set(l.id, l));
    }

    if (prof) {
      let teacherQuery = supabase
        .from("berries_teacher_lessons")
        .select("*")
        .eq("teacher_id", prof.id);
      if (status) teacherQuery = teacherQuery.eq("status", status);
      const { data: teacherLessons } = await teacherQuery
        .order("scheduled_start", { ascending: true })
        .limit(50);
      if (teacherLessons) {
        (teacherLessons as TeacherLessonRow[]).forEach((l) => lessonsMap.set(l.id, l));
      }
    }
    return Array.from(lessonsMap.values());
  }

  async getTeacherLessons(status?: string): Promise<TeacherLessonRow[]> {
    const prof = await this.approvedTeacherProfile();
    let query = supabase
      .from("berries_teacher_lessons")
      .select("*")
      .eq("teacher_id", prof.id)
      .order("scheduled_start", { ascending: true })
      .limit(50);
    if (status) query = query.eq("status", status);
    const { data } = await query;
    return (data || []) as TeacherLessonRow[];
  }

  async getOpenRequestsForMe(): Promise<TeacherRequestRow[]> {
    const prof = await this.approvedTeacherProfile();
    const { data, error } = await supabase
      .from("berries_teacher_requests")
      .select("*")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw error;
    return (data || []) as TeacherRequestRow[];
  }

  async scheduleLesson(lessonId: string, startTime: string, endTime: string): Promise<TeacherLessonRow> {
    const { error } = await supabase.rpc("schedule_teacher_lesson", {
      p_lesson_id: lessonId,
      p_start: startTime,
      p_end: endTime,
    });
    if (error) throw error;
    const lesson = await this.getLessonById(lessonId);
    if (!lesson) throw new Error("Scheduled lesson could not be loaded");
    return lesson;
  }

  async respondToSchedule(lessonId: string, accept: boolean): Promise<TeacherLessonRow> {
    const { error } = await supabase.rpc("respond_to_teacher_schedule", {
      p_lesson_id: lessonId,
      p_accept: accept,
    });
    if (error) throw error;
    const lesson = await this.getLessonById(lessonId);
    if (!lesson) throw new Error("Lesson schedule could not be loaded");
    return lesson;
  }

  async openClassroom(lessonId: string): Promise<ClassroomRow> {
    const { error } = await supabase.rpc("open_teacher_classroom", { p_lesson_id: lessonId });
    if (error) throw error;
    const classroom = await this.getClassroomByLesson(lessonId);
    if (!classroom) throw new Error("Classroom not found");
    return classroom;
  }

  async startLesson(lessonId: string): Promise<void> {
    const { error } = await supabase.rpc("start_teacher_lesson", { p_lesson_id: lessonId });
    if (error) throw error;
  }

  async completeLesson(lessonId: string): Promise<void> {
    const { error } = await supabase.rpc("complete_teacher_lesson", { p_lesson_id: lessonId });
    if (error) throw error;
  }

  async getLessonById(lessonId: string): Promise<TeacherLessonRow | null> {
    const { data } = await supabase
      .from("berries_teacher_lessons")
      .select("*")
      .eq("id", lessonId)
      .maybeSingle();
    return (data as TeacherLessonRow) || null;
  }

  // ============================================================
  // CLASSROOM
  // ============================================================

  async getClassroomByLesson(lessonId: string): Promise<ClassroomRow | null> {
    const { data } = await supabase
      .from("berries_teacher_classrooms")
      .select("*")
      .eq("lesson_id", lessonId)
      .maybeSingle();
    return (data as ClassroomRow) || null;
  }

  async getClassroomById(classroomId: string): Promise<ClassroomRow | null> {
    const { data } = await supabase
      .from("berries_teacher_classrooms")
      .select("*")
      .eq("id", classroomId)
      .maybeSingle();
    return (data as ClassroomRow) || null;
  }

  async joinClassroom(classroomId: string): Promise<ClassroomParticipantRow> {
    const uid = await this.userId();
    const { data, error } = await supabase
      .from("berries_teacher_classroom_participants")
      .upsert(
        {
          classroom_id: classroomId,
          user_id: uid,
          role: "student",
          joined_at: new Date().toISOString(),
        },
        { onConflict: "classroom_id,user_id" }
      )
      .select("*")
      .single();
    if (error) throw error;
    return data as ClassroomParticipantRow;
  }

  async getClassroomParticipants(classroomId: string): Promise<ClassroomParticipantRow[]> {
    const { data } = await supabase
      .from("berries_teacher_classroom_participants")
      .select("*")
      .eq("classroom_id", classroomId);
    return (data || []) as ClassroomParticipantRow[];
  }

  async setParticipantCanDraw(
    classroomId: string,
    participantId: string,
    canDraw: boolean
  ): Promise<ClassroomParticipantRow> {
    const { data, error } = await supabase.rpc("set_teacher_participant_draw_permission", {
      p_classroom_id: classroomId,
      p_participant_id: participantId,
      p_can_draw: canDraw,
    });
    if (error) throw error;
    return data as ClassroomParticipantRow;
  }

  async generateExternalLink(classroomId: string): Promise<string> {
    const { data, error } = await supabase.rpc("generate_teacher_classroom_external_link", {
      p_classroom_id: classroomId,
    });
    if (error) throw error;
    if (!data) throw new Error("Could not generate classroom link");
    return String(data);
  }

  // ============================================================
  // MESSAGES (classroom chat)
  // ============================================================

  async sendMessage(classroomId: string, message: string): Promise<ClassroomMessageRow> {
    const { data: authData } = await supabase.auth.getUser();
    const senderName = authData.user?.user_metadata?.full_name
      || authData.user?.user_metadata?.name
      || authData.user?.email?.split("@")[0]
      || "Participant";
    const { data, error } = await supabase.rpc("send_teacher_classroom_message_phase2", {
      p_classroom_id: classroomId,
      p_sender_name: senderName,
      p_message: message.trim(),
      p_attachment_material_id: null,
      p_attachment_name: null,
      p_attachment_mime_type: null,
      p_reply_to_id: null,
    });
    if (error) throw error;
    return data as ClassroomMessageRow;
  }

  async getMessages(classroomId: string): Promise<ClassroomMessageRow[]> {
    const { data, error } = await supabase.rpc("get_teacher_classroom_messages_phase3", {
      p_classroom_id: classroomId,
    });
    if (error) throw error;
    return (data || []) as ClassroomMessageRow[];
  }

  // ============================================================
  // WHITEBOARD
  // ============================================================

  async getWhiteboard(classroomId: string): Promise<{ id: string; snapshot: Record<string, unknown> } | null> {
    const { data } = await supabase
      .from("berries_teacher_whiteboards")
      .select("id, snapshot")
      .eq("classroom_id", classroomId)
      .maybeSingle();
    return (data as any) || null;
  }

  async addWhiteboardAction(whiteboardId: string, actionType: string, payload: Record<string, unknown>) {
    const uid = await this.userId();
    const { error } = await supabase
      .from("berries_teacher_whiteboard_actions")
      .insert({
        whiteboard_id: whiteboardId,
        user_id: uid,
        action_type: actionType,
        payload,
      });
    if (error) throw error;
  }

  async getWhiteboardActions(whiteboardId: string): Promise<WhiteboardActionRow[]> {
    const { data, error } = await supabase
      .from("berries_teacher_whiteboard_actions")
      .select("*")
      .eq("whiteboard_id", whiteboardId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data || []) as WhiteboardActionRow[];
  }

  // ============================================================
  // REVIEWS
  // ============================================================

  async submitReview(lessonId: string, teacherId: string, rating: number, comment?: string): Promise<TeacherReviewRow> {
    await this.userId();
    const { data, error } = await supabase.rpc("submit_teacher_lesson_review", {
      p_lesson_id: lessonId,
      p_rating: rating,
      p_comment: comment || null,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error("The review could not be saved.");
    return row as TeacherReviewRow;
  }

  // ============================================================
  // MATERIALS
  // ============================================================

  async getTeacherMaterials(teacherId: string): Promise<TeachingMaterialRow[]> {
    const { data } = await supabase
      .from("berries_teacher_materials")
      .select("*")
      .eq("teacher_id", teacherId)
      .order("created_at", { ascending: false });
    return (data || []) as TeachingMaterialRow[];
  }

  async getMyMaterials(): Promise<TeachingMaterialRow[]> {
    const prof = await this.getMyProfile();
    if (!prof) return [];
    return this.getTeacherMaterials(prof.id);
  }

  async uploadMaterial(
    file: { uri?: string; base64?: string; fileName: string; mimeType: string },
    metadata: {
      title: string;
      description?: string;
      subject?: string;
      level?: string;
      visibility?: string;
      price?: number;
    }
  ): Promise<TeachingMaterialRow> {
    const prof = await this.getMyProfile();
    if (!prof) throw new Error("No profile");

    const storagePath = `${prof.id}/${Date.now()}_${file.fileName}`;

    const base64 = file.base64 || (file.uri
      ? await FileSystem.readAsStringAsync(file.uri, {
          encoding: FileSystem.EncodingType.Base64,
        })
      : "");

    if (!base64) throw new Error("No readable file data.");

    const { error: uploadError } = await supabase.storage
      .from("teacher-materials")
      .upload(storagePath, decode(base64), {
        contentType: file.mimeType,
        upsert: false,
      });
    if (uploadError) throw uploadError;

    const { data, error } = await supabase
      .from("berries_teacher_materials")
      .insert({
        teacher_id: prof.id,
        title: metadata.title,
        description: metadata.description || null,
        file_url: storagePath,
        file_type: file.mimeType,
        subject: metadata.subject || null,
        level: metadata.level || null,
        visibility: metadata.visibility || "private",
        price: metadata.price || 0,
      })
      .select("*")
      .single();
    if (error) throw error;
    return data as TeachingMaterialRow;
  }

  async deleteMaterial(materialId: string): Promise<void> {
    const { error } = await supabase
      .from("berries_teacher_materials")
      .delete()
      .eq("id", materialId);
    if (error) throw error;
  }

  async getLessonMaterials(lessonId: string): Promise<LessonMaterialRow[]> {
    const { data } = await supabase
      .from("berries_teacher_lesson_materials")
      .select("*, material:berries_teacher_materials(*)")
      .eq("lesson_id", lessonId);
    return (data || []) as LessonMaterialRow[];
  }

  async attachMaterialToLesson(lessonId: string, materialId: string): Promise<void> {
    const { error } = await supabase.rpc("attach_teacher_material_to_lesson", {
      p_lesson_id: lessonId,
      p_material_id: materialId,
    });
    if (error) throw error;
  }

  async getMaterialUrl(material: TeachingMaterialRow): Promise<string> {
    const path = material.file_url.replace(/^.*\/teacher-materials\//, "");
    const { data, error } = await supabase.storage
      .from("teacher-materials")
      .createSignedUrl(path, 60 * 60);
    if (error) throw error;
    return data?.signedUrl || material.file_url;
  }

  // ============================================================
  // STUDENT NOTES
  // ============================================================

  async getLessonNote(lessonId: string): Promise<LessonNoteRow | null> {
    const uid = await this.userId();
    const { data } = await supabase
      .from("berries_teacher_student_notes")
      .select("*")
      .eq("lesson_id", lessonId)
      .eq("student_id", uid)
      .maybeSingle();
    return (data as LessonNoteRow) || null;
  }

  async saveLessonNote(lessonId: string, note: string): Promise<LessonNoteRow> {
    const uid = await this.userId();
    const { data, error } = await supabase
      .from("berries_teacher_student_notes")
      .upsert(
        { lesson_id: lessonId, student_id: uid, note },
        { onConflict: "lesson_id,student_id" }
      )
      .select("*")
      .single();
    if (error) throw error;
    return data as LessonNoteRow;
  }

  // ============================================================
  // RECORDINGS
  // ============================================================

  async getLessonRecordings(lessonId: string): Promise<TeacherRecordingRow[]> {
    const { data } = await supabase
      .from("berries_teacher_recordings")
      .select("*")
      .eq("lesson_id", lessonId)
      .order("created_at", { ascending: false });
    return (data || []) as TeacherRecordingRow[];
  }

  // ============================================================
  // TEACHER LIVE LOCATION
  // ============================================================

  async updateTeacherLocation(lat: number, lng: number, heading?: number, speed?: number): Promise<void> {
    const prof = await this.getMyProfile();
    if (!prof) throw new Error("No profile");
    const point = `SRID=4326;POINT(${lng} ${lat})`;
    const { error } = await supabase
      .from("berries_teacher_live_locations")
      .upsert(
        {
          teacher_id: prof.id,
          location: point,
          heading: heading || null,
          speed: speed || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "teacher_id" }
      );
    if (error) throw error;
  }

  // ============================================================
  // AVAILABILITY
  // ============================================================

  async getMyAvailability(): Promise<any[]> {
    const prof = await this.getMyProfile();
    if (!prof) return [];
    const { data } = await supabase
      .from("berries_teacher_availability")
      .select("*")
      .eq("teacher_id", prof.id)
      .order("day_of_week");
    return (data || []) as any[];
  }

  async setAvailability(dayOfWeek: number, startTime: string, endTime: string): Promise<void> {
    const prof = await this.getMyProfile();
    if (!prof) throw new Error("No profile");
    const { error } = await supabase
      .from("berries_teacher_availability")
      .insert({
        teacher_id: prof.id,
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
      });
    if (error) throw error;
  }

  async removeAvailability(availabilityId: string): Promise<void> {
    const { error } = await supabase
      .from("berries_teacher_availability")
      .delete()
      .eq("id", availabilityId);
    if (error) throw error;
  }

  // ============================================================
  // VERIFICATION
  // ============================================================

  async getMyVerification(): Promise<any | null> {
    const prof = await this.getMyProfile();
    if (!prof) return null;
    const { data } = await supabase
      .from("berries_teacher_verifications")
      .select("*")
      .eq("teacher_id", prof.id)
      .maybeSingle();
    return data || null;
  }

  async submitVerification(documents: {
    idDocumentUrl?: string;
    certificateUrl?: string;
    teachingProofUrl?: string;
  }): Promise<void> {
    const prof = await this.getMyProfile();
    if (!prof) throw new Error("No profile");
    const { error } = await supabase
      .from("berries_teacher_verifications")
      .upsert(
        {
          teacher_id: prof.id,
          id_document_url: documents.idDocumentUrl || null,
          certificate_url: documents.certificateUrl || null,
          teaching_proof_url: documents.teachingProofUrl || null,
          status: "pending",
        },
        { onConflict: "teacher_id" }
      );
    if (error) throw error;
  }

  // ============================================================
  // TEACHER PAYMENTS
  // ============================================================

  async getMyTeacherPayments(): Promise<TeacherPaymentRow[]> {
    const prof = await this.getMyProfile();
    if (!prof) return [];
    const { data } = await supabase
      .from("berries_teacher_payments")
      .select("*")
      .eq("teacher_id", prof.id)
      .order("created_at", { ascending: false })
      .limit(100);
    return (data || []) as TeacherPaymentRow[];
  }

  // ============================================================
  // REALTIME SUBSCRIPTIONS
  // ============================================================

  subscribeToRequest(requestId: string, onUpdate: (row: TeacherRequestRow) => void) {
    const channel = supabase
      .channel(`teacher-request-${requestId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_teacher_requests", filter: `id=eq.${requestId}` },
        (payload) => {
          if (payload.eventType === "DELETE") return;
          const row = payload.new as TeacherRequestRow;
          if (row) onUpdate(row);
        }
      )
      .subscribe();

    return {
      unsubscribe: () => {
        supabase.removeChannel(channel).catch(console.error);
        channel.unsubscribe();
      },
    };
  }

  subscribeToLesson(lessonId: string, onUpdate: (row: TeacherLessonRow) => void) {
    const channel = supabase
      .channel(`teacher-lesson-${lessonId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_teacher_lessons", filter: `id=eq.${lessonId}` },
        (payload) => {
          if (payload.eventType === "DELETE") return;
          const row = payload.new as TeacherLessonRow;
          if (row) onUpdate(row);
        }
      )
      .subscribe();

    return {
      unsubscribe: () => {
        supabase.removeChannel(channel).catch(console.error);
        channel.unsubscribe();
      },
    };
  }

  subscribeToClassroom(classroomId: string, onUpdate: (row: ClassroomRow) => void) {
    const channel = supabase
      .channel(`teacher-classroom-${classroomId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_teacher_classrooms", filter: `id=eq.${classroomId}` },
        (payload) => {
          if (payload.eventType === "DELETE") return;
          const row = payload.new as ClassroomRow;
          if (row) onUpdate(row);
        }
      )
      .subscribe();

    return {
      unsubscribe: () => {
        supabase.removeChannel(channel).catch(console.error);
        channel.unsubscribe();
      },
    };
  }

  subscribeToClassroomParticipants(
    classroomId: string,
    onUpdate: (row: ClassroomParticipantRow) => void
  ) {
    const channel = supabase
      .channel(`teacher-classroom-participants-${classroomId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_teacher_classroom_participants", filter: `classroom_id=eq.${classroomId}` },
        (payload) => {
          if (payload.eventType === "DELETE") return;
          const row = payload.new as ClassroomParticipantRow;
          if (row) onUpdate(row);
        }
      )
      .subscribe();

    return {
      unsubscribe: () => {
        supabase.removeChannel(channel).catch(console.error);
        channel.unsubscribe();
      },
    };
  }

  subscribeToMessages(classroomId: string, onMessage: (row: ClassroomMessageRow) => void) {
    const channel = supabase
      .channel(`teacher-chat-${classroomId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "berries_teacher_classroom_messages", filter: `classroom_id=eq.${classroomId}` },
        (payload) => {
          const row = payload.new as ClassroomMessageRow;
          if (row) onMessage(row);
        }
      )
      .subscribe();

    return {
      unsubscribe: () => {
        supabase.removeChannel(channel).catch(console.error);
        channel.unsubscribe();
      },
    };
  }

  async subscribeToWhiteboard(classroomId: string, onAction: (row: WhiteboardActionRow) => void) {
    const wb = await this.getWhiteboard(classroomId);
    if (!wb) throw new Error("Whiteboard not found");
    const whiteboardId = wb.id;
    const channel = supabase
      .channel(`teacher-whiteboard-${classroomId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "berries_teacher_whiteboard_actions", filter: `whiteboard_id=eq.${whiteboardId}` },
        (payload) => {
          const row = payload.new as WhiteboardActionRow;
          if (row) onAction(row);
        }
      )
      .subscribe();

    return {
      unsubscribe: () => {
        supabase.removeChannel(channel).catch(console.error);
        channel.unsubscribe();
      },
    };
  }
}

// Singleton export
export const teacherService = TeacherService.getInstance();
