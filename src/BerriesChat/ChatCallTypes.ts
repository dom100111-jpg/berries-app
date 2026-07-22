import type { ChatProfile } from "./ChatTypes";

export type ChatCallType = "audio" | "video";

export type ChatCallStatus =
  | "ringing"
  | "accepted"
  | "declined"
  | "cancelled"
  | "missed"
  | "ended";

export type ChatCallParticipantStatus =
  | "ringing"
  | "accepted"
  | "declined"
  | "left"
  | "missed";

export type ChatCallParticipant = {
  call_id: string;
  user_id: string;
  invited_by_user_id?: string | null;
  status: ChatCallParticipantStatus;
  invited_at?: string | null;
  answered_at?: string | null;
  ringing_acknowledged_at?: string | null;
  left_at?: string | null;
  profile?: ChatProfile | null;
};

export type ChatCall = {
  id: string;
  conversation_id: string;
  caller_user_id: string;
  callee_user_id?: string | null;
  call_type: ChatCallType;
  status: ChatCallStatus;
  room_name: string;
  is_group?: boolean | null;
  title?: string | null;
  created_at: string;
  ringing_at?: string | null;
  answered_at?: string | null;
  ended_at?: string | null;
  updated_at?: string | null;
  ended_by_user_id?: string | null;
  duration_seconds?: number | null;
};

export type ChatCallDetails = {
  call: ChatCall;
  peer: ChatProfile | null;
  isCaller: boolean;
  title?: string | null;
  participants?: ChatCallParticipant[];
  currentUserId?: string;
};

export type ChatCallCredentials = {
  url: string;
  token: string;
  roomName: string;
};

export type ChatCallHistoryItem = ChatCallDetails;
