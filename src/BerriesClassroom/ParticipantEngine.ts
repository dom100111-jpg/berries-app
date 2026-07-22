import type { ClassroomParticipant, ClassroomRole, ParticipantLayout, ParticipantReaction, PresenceActivity } from "./ClassroomTypes";

const DEFAULT_LAYOUT: ParticipantLayout = { x: 12, y: 12, width: 112, height: 112, minimized: false, pinned: false };

export function participantFromRow(row: Record<string, any>): ClassroomParticipant {
  const layout = (row.bubble_layout || {}) as Partial<ParticipantLayout>;
  return {
    id: String(row.id),
    classroomId: String(row.classroom_id),
    userId: String(row.user_id),
    displayName: String(row.display_name || (row.role === "teacher" ? "Teacher" : "Student")),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    role: (row.role || "student") as ClassroomRole,
    cameraOn: Boolean(row.camera_on),
    micOn: Boolean(row.mic_on),
    canDraw: Boolean(row.can_draw),
    canSpeak: row.can_speak !== false,
    canChat: row.can_chat !== false,
    canShareMaterials: Boolean(row.can_share_materials) || row.role === "teacher",
    canPresent: Boolean(row.can_present) || row.role === "teacher",
    canScreenShare: Boolean(row.can_screen_share) || row.role === "teacher",
    teacherMuted: Boolean(row.teacher_muted),
    videoDisabled: Boolean(row.video_disabled),
    activity: (row.activity || (row.left_at ? "disconnected" : "active")) as PresenceActivity,
    reaction: (row.reaction || null) as ParticipantReaction,
    handRaisedAt: row.hand_raised_at ? String(row.hand_raised_at) : null,
    lastSeenAt: row.last_seen_at ? String(row.last_seen_at) : null,
    joinedAt: String(row.joined_at || new Date().toISOString()),
    leftAt: row.left_at ? String(row.left_at) : null,
    layout: {
      x: Number(layout.x ?? DEFAULT_LAYOUT.x),
      y: Number(layout.y ?? DEFAULT_LAYOUT.y),
      width: Number(layout.width ?? DEFAULT_LAYOUT.width),
      height: Number(layout.height ?? DEFAULT_LAYOUT.height),
      minimized: Boolean(layout.minimized),
      pinned: Boolean(layout.pinned),
    },
  };
}

export class ParticipantEngine {
  private participants = new Map<string, ClassroomParticipant>();

  hydrate(participants: ClassroomParticipant[]): void {
    const occupied = new Set<string>();
    this.participants = new Map(participants.map((participant, index) => {
      let layout = participant.layout;
      const key = `${Math.round(layout.x)}:${Math.round(layout.y)}`;
      if (occupied.has(key)) layout = { ...layout, x: 12 + (index % 3) * 122, y: 12 + Math.floor(index / 3) * 122 };
      occupied.add(`${Math.round(layout.x)}:${Math.round(layout.y)}`);
      const arranged = { ...participant, layout };
      return [participant.userId, arranged];
    }));
  }

  upsert(participant: ClassroomParticipant): void {
    const previous = this.participants.get(participant.userId);
    this.participants.set(participant.userId, previous ? { ...previous, ...participant, layout: participant.layout || previous.layout } : participant);
  }

  remove(userId: string): void {
    this.participants.delete(userId);
  }

  get(userId: string): ClassroomParticipant | null {
    return this.participants.get(userId) || null;
  }

  active(): ClassroomParticipant[] {
    return this.all().filter((participant) => !participant.leftAt && participant.activity !== "disconnected");
  }

  all(): ClassroomParticipant[] {
    return [...this.participants.values()].sort((a, b) => {
      if (a.layout.pinned !== b.layout.pinned) return a.layout.pinned ? -1 : 1;
      if (a.role !== b.role) return a.role === "teacher" ? -1 : 1;
      return a.joinedAt.localeCompare(b.joinedAt);
    });
  }

  raisedHands(): ClassroomParticipant[] {
    return this.active().filter((participant) => participant.handRaisedAt).sort((a, b) => String(a.handRaisedAt).localeCompare(String(b.handRaisedAt)));
  }

  setLayout(userId: string, layout: ParticipantLayout): void {
    const participant = this.get(userId);
    if (participant) this.upsert({ ...participant, layout });
  }

  isTeacher(userId: string): boolean {
    return this.get(userId)?.role === "teacher";
  }
}
