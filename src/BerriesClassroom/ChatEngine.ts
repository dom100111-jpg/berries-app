import { supabase } from "../lib/supabase";
import type { ClassroomMessage } from "./ClassroomTypes";

export function classroomMessageFromRow(row: Record<string, any>): ClassroomMessage {
  return {
    id: String(row.id), classroomId: String(row.classroom_id), senderId: String(row.sender_id),
    senderName: String(row.sender_name || "Participant"), message: String(row.message || ""),
    attachmentMaterialId: row.attachment_material_id ? String(row.attachment_material_id) : null,
    attachmentName: row.attachment_name ? String(row.attachment_name) : null,
    attachmentMimeType: row.attachment_mime_type ? String(row.attachment_mime_type) : null,
    replyToId: row.reply_to_id ? String(row.reply_to_id) : null,
    pinnedAt: row.pinned_at ? String(row.pinned_at) : null, pinnedBy: row.pinned_by ? String(row.pinned_by) : null,
    reactions: (row.reactions || {}) as Record<string, string[]>, createdAt: String(row.created_at),
  };
}

export class ChatEngine {
  async load(classroomId: string): Promise<ClassroomMessage[]> {
    const rpc = await supabase.rpc("get_teacher_classroom_messages_phase3", { p_classroom_id: classroomId });
    if (!rpc.error && Array.isArray(rpc.data)) return rpc.data.map((row: any) => classroomMessageFromRow(row));
    const { data, error } = await supabase
      .from("berries_teacher_classroom_messages")
      .select("id, classroom_id, sender_id, sender_name, message, attachment_material_id, attachment_name, attachment_mime_type, reply_to_id, pinned_at, pinned_by, reactions, created_at")
      .eq("classroom_id", classroomId)
      .order("created_at", { ascending: true })
      .limit(300);
    if (error) throw error;
    return (data || []).map((row) => classroomMessageFromRow(row));
  }

  async send(classroomId: string, senderName: string, message: string, options: { attachmentMaterialId?: string | null; attachmentName?: string | null; attachmentMimeType?: string | null; replyToId?: string | null } = {}): Promise<ClassroomMessage | null> {
    const text = message.trim();
    if (!text && !options.attachmentMaterialId) return null;
    const { data, error } = await supabase.rpc("send_teacher_classroom_message_phase2", {
      p_classroom_id: classroomId, p_sender_name: senderName, p_message: text,
      p_attachment_material_id: options.attachmentMaterialId || null, p_attachment_name: options.attachmentName || null,
      p_attachment_mime_type: options.attachmentMimeType || null, p_reply_to_id: options.replyToId || null,
    });
    if (error) throw error;
    return data && typeof data === "object" ? classroomMessageFromRow(data as Record<string, any>) : null;
  }

  async pin(classroomId: string, messageId: string, pinned: boolean): Promise<void> {
    const { error } = await supabase.rpc("pin_teacher_classroom_message_phase2", { p_classroom_id: classroomId, p_message_id: messageId, p_pinned: pinned });
    if (error) throw error;
  }

  async react(classroomId: string, messageId: string, reaction: string): Promise<void> {
    const { error } = await supabase.rpc("react_teacher_classroom_message_phase2", { p_classroom_id: classroomId, p_message_id: messageId, p_reaction: reaction });
    if (error) throw error;
  }
}
