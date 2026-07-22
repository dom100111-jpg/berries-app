import { supabase } from "../lib/supabase";
import type { ClassroomMediaCredentials } from "./ClassroomTypes";

export type MediaControlAction = "mute-microphone" | "disable-camera" | "disable-screen-share" | "remove-participant";

export class ClassroomMedia {
  async getCredentials(classroomId: string): Promise<ClassroomMediaCredentials> {
    const { data, error } = await supabase.functions.invoke("classroom-media-token", { body: { classroomId } });
    if (error) throw error;
    if (!data?.url || !data?.token) throw new Error(data?.error || "Classroom media is not configured");
    return data as ClassroomMediaCredentials;
  }

  async moderate(classroomId: string, action: MediaControlAction, participantUserId?: string): Promise<void> {
    const { data, error } = await supabase.functions.invoke("classroom-media-control", { body: { classroomId, action, participantUserId: participantUserId || null } });
    if (error) throw error;
    if (data?.error) throw new Error(String(data.error));
  }
}
