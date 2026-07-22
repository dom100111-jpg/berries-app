import { supabase } from "../lib/supabase";
import type { ParticipantLayout, ParticipantReaction, PresenceActivity } from "./ClassroomTypes";

export class ClassroomControls {
  async setMyMedia(classroomId: string, cameraOn: boolean, micOn: boolean): Promise<void> {
    const { error } = await supabase.rpc("update_my_teacher_classroom_media", { p_classroom_id: classroomId, p_camera_on: cameraOn, p_mic_on: micOn });
    if (error) throw error;
  }

  async setMyActivity(classroomId: string, activity: PresenceActivity): Promise<void> {
    const { error } = await supabase.rpc("update_my_teacher_classroom_presence", { p_classroom_id: classroomId, p_activity: activity });
    if (error) throw error;
  }

  async setReaction(classroomId: string, reaction: ParticipantReaction): Promise<void> {
    const { error } = await supabase.rpc("set_my_teacher_classroom_reaction", { p_classroom_id: classroomId, p_reaction: reaction });
    if (error) throw error;
  }

  async raiseHand(classroomId: string, raised: boolean): Promise<void> {
    const { error } = await supabase.rpc("set_my_teacher_classroom_hand", { p_classroom_id: classroomId, p_raised: raised });
    if (error) throw error;
  }

  async saveLayout(classroomId: string, participantId: string, layout: ParticipantLayout): Promise<void> {
    const { error } = await supabase.rpc("save_teacher_participant_layout", { p_classroom_id: classroomId, p_participant_id: participantId, p_layout: layout });
    if (error) throw error;
  }

  async setParticipantPermissions(classroomId: string, participantId: string, changes: { canDraw?: boolean; canSpeak?: boolean; teacherMuted?: boolean; videoDisabled?: boolean; canChat?: boolean; canShareMaterials?: boolean; canPresent?: boolean; canScreenShare?: boolean }): Promise<void> {
    const { error } = await supabase.rpc("manage_teacher_classroom_participant", {
      p_classroom_id: classroomId,
      p_participant_id: participantId,
      p_can_draw: changes.canDraw ?? null,
      p_can_speak: changes.canSpeak ?? null,
      p_teacher_muted: changes.teacherMuted ?? null,
      p_video_disabled: changes.videoDisabled ?? null,
    });
    if (error) throw error;
    if ([changes.canChat, changes.canShareMaterials, changes.canPresent, changes.canScreenShare].some((value) => value !== undefined)) {
      const { error: phase2Error } = await supabase.rpc("manage_teacher_classroom_phase2_permissions", {
        p_classroom_id: classroomId,
        p_participant_id: participantId,
        p_can_chat: changes.canChat ?? null,
        p_can_share_materials: changes.canShareMaterials ?? null,
        p_can_present: changes.canPresent ?? null,
        p_can_screen_share: changes.canScreenShare ?? null,
      });
      if (phase2Error) throw phase2Error;
    }
  }

  async muteAll(classroomId: string, muted: boolean): Promise<void> {
    const { error } = await supabase.rpc("mute_all_teacher_classroom_students", { p_classroom_id: classroomId, p_muted: muted });
    if (error) throw error;
  }

  async setBoardLocked(classroomId: string, locked: boolean): Promise<void> {
    const { error } = await supabase.rpc("set_teacher_classroom_board_locked", { p_classroom_id: classroomId, p_locked: locked });
    if (error) throw error;
  }

  async removeParticipant(classroomId: string, participantId: string): Promise<void> {
    const { error } = await supabase.rpc("remove_teacher_classroom_participant", { p_classroom_id: classroomId, p_participant_id: participantId });
    if (error) throw error;
  }

  async lowerParticipantHand(classroomId: string, participantId: string): Promise<void> {
    const { error } = await supabase.rpc("lower_teacher_classroom_hand", { p_classroom_id: classroomId, p_participant_id: participantId });
    if (error) throw error;
  }
}
