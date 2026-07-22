import type { StreamProfile } from "./StreamTypes";

export type StreamLiveStatus = "live" | "ended" | "cancelled";
export type StreamLiveVisibility = "public" | "followers";

export type StreamLive = {
  id: string;
  host_user_id: string;
  room_name: string;
  title: string;
  description?: string | null;
  visibility: StreamLiveVisibility;
  allow_comments: boolean;
  status: StreamLiveStatus;
  started_at: string;
  ended_at?: string | null;
  peak_viewers: number;
  replay_url?: string | null;
  created_at: string;
  updated_at?: string | null;
};

export type StreamLiveWithHost = StreamLive & {
  host: StreamProfile | null;
  viewer_count: number;
};

export type StreamLiveComment = {
  id: string;
  live_id: string;
  user_id: string;
  body: string;
  created_at: string;
  profile: StreamProfile | null;
};

export type StreamLiveCredentials = {
  url: string;
  token: string;
  roomName: string;
  role: "host" | "viewer";
};
