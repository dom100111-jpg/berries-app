export type StreamFeedMode = "for_you" | "following";

export type StreamProfile = {
  id: string;
  full_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
};

export type StreamMedia = {
  id: string;
  post_id: string;
  media_type: "image" | "video";
  media_url: string;
  storage_path?: string | null;
  thumbnail_url?: string | null;
  mime_type?: string | null;
  width?: number | null;
  height?: number | null;
  duration_ms?: number | null;
  sort_order: number;
  studio_project_id?: string | null;
  edit_manifest?: Record<string, any> | null;
  created_at?: string | null;
};

export type StreamPostRow = {
  id: string;
  user_id: string;
  caption?: string | null;
  visibility: "public" | "followers";
  allow_comments: boolean;
  status: "draft" | "published" | "deleted";
  likes_count: number;
  comments_count: number;
  shares_count: number;
  saves_count: number;
  created_at: string;
  updated_at?: string | null;
};

export type StreamPost = StreamPostRow & {
  profile: StreamProfile | null;
  media: StreamMedia[];
  viewer_has_liked: boolean;
  viewer_has_saved: boolean;
  viewer_is_following: boolean;
};

export type StreamCommentRow = {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
  updated_at?: string | null;
  deleted_at?: string | null;
};

export type StreamComment = StreamCommentRow & {
  profile: StreamProfile | null;
};

export type StreamPickedMedia = {
  uri: string;
  media_type: "image" | "video";
  mime_type: string;
  file_name: string;
  width?: number | null;
  height?: number | null;
  duration_ms?: number | null;
  preview_uri?: string | null;
};

export type StreamProfileSummary = {
  profile: StreamProfile | null;
  followers_count: number;
  following_count: number;
  posts_count: number;
  viewer_is_following: boolean;
  is_me: boolean;
};
