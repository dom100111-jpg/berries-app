import { supabase } from "../lib/supabase";
import type {
  StreamComment,
  StreamCommentRow,
  StreamFeedMode,
  StreamMedia,
  StreamPost,
  StreamPostRow,
  StreamProfile,
  StreamProfileSummary,
} from "./StreamTypes";

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

async function loadPostDetails(
  rows: StreamPostRow[],
  viewerUserId: string
): Promise<StreamPost[]> {
  if (!rows.length) return [];

  const postIds = rows.map((row) => row.id);
  const authorIds = unique(rows.map((row) => row.user_id));

  const [mediaResult, profilesResult, likesResult, savesResult, followsResult] =
    await Promise.all([
      supabase
        .from("berries_stream_media")
        .select(
          "id, post_id, media_type, media_url, storage_path, thumbnail_url, mime_type, width, height, duration_ms, sort_order, studio_project_id, edit_manifest, created_at"
        )
        .in("post_id", postIds)
        .order("sort_order", { ascending: true }),
      supabase
        .from("profiles")
        .select("id, full_name, username, avatar_url, bio")
        .in("id", authorIds),
      supabase
        .from("berries_stream_likes")
        .select("post_id")
        .eq("user_id", viewerUserId)
        .in("post_id", postIds),
      supabase
        .from("berries_stream_saves")
        .select("post_id")
        .eq("user_id", viewerUserId)
        .in("post_id", postIds),
      supabase
        .from("berries_stream_follows")
        .select("following_user_id")
        .eq("follower_user_id", viewerUserId)
        .in("following_user_id", authorIds),
    ]);

  if (mediaResult.error) throw mediaResult.error;
  if (profilesResult.error) throw profilesResult.error;
  if (likesResult.error) throw likesResult.error;
  if (savesResult.error) throw savesResult.error;
  if (followsResult.error) throw followsResult.error;

  const mediaByPost = new Map<string, StreamMedia[]>();
  ((mediaResult.data || []) as StreamMedia[]).forEach((media) => {
    const list = mediaByPost.get(media.post_id) || [];
    list.push(media);
    mediaByPost.set(media.post_id, list);
  });

  const profilesById = new Map<string, StreamProfile>();
  ((profilesResult.data || []) as StreamProfile[]).forEach((profile) => {
    profilesById.set(profile.id, profile);
  });

  const likedPostIds = new Set(
    ((likesResult.data || []) as Array<{ post_id: string }>).map((row) => row.post_id)
  );
  const savedPostIds = new Set(
    ((savesResult.data || []) as Array<{ post_id: string }>).map((row) => row.post_id)
  );
  const followedUserIds = new Set(
    ((followsResult.data || []) as Array<{ following_user_id: string }>).map(
      (row) => row.following_user_id
    )
  );

  return rows
    .map((row) => ({
      ...row,
      profile: profilesById.get(row.user_id) || null,
      media: mediaByPost.get(row.id) || [],
      viewer_has_liked: likedPostIds.has(row.id),
      viewer_has_saved: savedPostIds.has(row.id),
      viewer_is_following: followedUserIds.has(row.user_id),
    }))
    .filter((post) => post.media.length > 0);
}

async function loadExcludedUserIds(viewerUserId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("berries_stream_blocks")
    .select("blocker_user_id, blocked_user_id")
    .or(`blocker_user_id.eq.${viewerUserId},blocked_user_id.eq.${viewerUserId}`);

  if (error) throw error;

  const ids = new Set<string>();
  ((data || []) as Array<{ blocker_user_id: string; blocked_user_id: string }>).forEach(
    (row) => {
      ids.add(
        row.blocker_user_id === viewerUserId ? row.blocked_user_id : row.blocker_user_id
      );
    }
  );
  return ids;
}

export async function loadStreamFeed(
  viewerUserId: string,
  mode: StreamFeedMode,
  offset = 0,
  limit = 12
): Promise<StreamPost[]> {
  const [excludedUsers, notInterestedResult] = await Promise.all([
    loadExcludedUserIds(viewerUserId),
    supabase
      .from("berries_stream_not_interested")
      .select("post_id")
      .eq("user_id", viewerUserId),
  ]);

  if (notInterestedResult.error) throw notInterestedResult.error;
  const hiddenPostIds = new Set(
    ((notInterestedResult.data || []) as Array<{ post_id: string }>).map(
      (row) => row.post_id
    )
  );

  let allowedAuthors: string[] | null = null;
  if (mode === "following") {
    const followsResult = await supabase
      .from("berries_stream_follows")
      .select("following_user_id")
      .eq("follower_user_id", viewerUserId);
    if (followsResult.error) throw followsResult.error;
    allowedAuthors = unique([
      viewerUserId,
      ...((followsResult.data || []) as Array<{ following_user_id: string }>).map(
        (row) => row.following_user_id
      ),
    ]);
    if (!allowedAuthors.length) return [];
  }

  let query: any = supabase
    .from("berries_stream_posts")
    .select(
      "id, user_id, caption, visibility, allow_comments, status, likes_count, comments_count, shares_count, saves_count, created_at, updated_at"
    )
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (allowedAuthors) query = query.in("user_id", allowedAuthors);

  const { data, error } = await query;
  if (error) throw error;

  const visibleRows = ((data || []) as StreamPostRow[])
    .filter((row) => !excludedUsers.has(row.user_id) && !hiddenPostIds.has(row.id))
    .slice(0, limit);

  return loadPostDetails(visibleRows, viewerUserId);
}

export async function loadStreamPost(
  postId: string,
  viewerUserId: string
): Promise<StreamPost | null> {
  const { data, error } = await supabase
    .from("berries_stream_posts")
    .select(
      "id, user_id, caption, visibility, allow_comments, status, likes_count, comments_count, shares_count, saves_count, created_at, updated_at"
    )
    .eq("id", postId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const posts = await loadPostDetails([data as StreamPostRow], viewerUserId);
  return posts[0] || null;
}

export async function toggleStreamLike(postId: string, userId: string): Promise<boolean> {
  const existing = await supabase
    .from("berries_stream_likes")
    .select("post_id")
    .eq("post_id", postId)
    .eq("user_id", userId)
    .maybeSingle();
  if (existing.error) throw existing.error;

  if (existing.data) {
    const deleted = await supabase
      .from("berries_stream_likes")
      .delete()
      .eq("post_id", postId)
      .eq("user_id", userId);
    if (deleted.error) throw deleted.error;
    return false;
  }

  const inserted = await supabase
    .from("berries_stream_likes")
    .insert({ post_id: postId, user_id: userId });
  if (inserted.error) throw inserted.error;
  return true;
}

export async function toggleStreamSave(postId: string, userId: string): Promise<boolean> {
  const existing = await supabase
    .from("berries_stream_saves")
    .select("post_id")
    .eq("post_id", postId)
    .eq("user_id", userId)
    .maybeSingle();
  if (existing.error) throw existing.error;

  if (existing.data) {
    const deleted = await supabase
      .from("berries_stream_saves")
      .delete()
      .eq("post_id", postId)
      .eq("user_id", userId);
    if (deleted.error) throw deleted.error;
    return false;
  }

  const inserted = await supabase
    .from("berries_stream_saves")
    .insert({ post_id: postId, user_id: userId });
  if (inserted.error) throw inserted.error;
  return true;
}

export async function toggleStreamFollow(
  followingUserId: string,
  followerUserId: string
): Promise<boolean> {
  if (followingUserId === followerUserId) return false;

  const existing = await supabase
    .from("berries_stream_follows")
    .select("following_user_id")
    .eq("following_user_id", followingUserId)
    .eq("follower_user_id", followerUserId)
    .maybeSingle();
  if (existing.error) throw existing.error;

  if (existing.data) {
    const deleted = await supabase
      .from("berries_stream_follows")
      .delete()
      .eq("following_user_id", followingUserId)
      .eq("follower_user_id", followerUserId);
    if (deleted.error) throw deleted.error;
    return false;
  }

  const inserted = await supabase.from("berries_stream_follows").insert({
    following_user_id: followingUserId,
    follower_user_id: followerUserId,
  });
  if (inserted.error) throw inserted.error;
  return true;
}

export async function recordStreamShare(postId: string, userId: string) {
  const { error } = await supabase
    .from("berries_stream_shares")
    .insert({ post_id: postId, user_id: userId });
  if (error) throw error;
}

export async function markStreamNotInterested(postId: string, userId: string) {
  const { error } = await supabase
    .from("berries_stream_not_interested")
    .upsert({ post_id: postId, user_id: userId }, { onConflict: "post_id,user_id" });
  if (error) throw error;
}

export async function reportStreamPost(
  postId: string,
  userId: string,
  reason: string,
  details?: string
) {
  const { error } = await supabase.from("berries_stream_reports").insert({
    post_id: postId,
    reporter_user_id: userId,
    reason,
    details: details?.trim() || null,
  });
  if (error) throw error;
}

export async function blockStreamUser(blockedUserId: string, blockerUserId: string) {
  if (blockedUserId === blockerUserId) return;
  const { error } = await supabase.from("berries_stream_blocks").upsert(
    {
      blocked_user_id: blockedUserId,
      blocker_user_id: blockerUserId,
    },
    { onConflict: "blocker_user_id,blocked_user_id" }
  );
  if (error) throw error;
}

export async function loadStreamComments(postId: string): Promise<StreamComment[]> {
  const { data, error } = await supabase
    .from("berries_stream_comments")
    .select("id, post_id, user_id, body, created_at, updated_at, deleted_at")
    .eq("post_id", postId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) throw error;

  const rows = (data || []) as StreamCommentRow[];
  const profileIds = unique(rows.map((row) => row.user_id));
  const profilesById = new Map<string, StreamProfile>();
  if (profileIds.length) {
    const profilesResult = await supabase
      .from("profiles")
      .select("id, full_name, username, avatar_url, bio")
      .in("id", profileIds);
    if (profilesResult.error) throw profilesResult.error;
    ((profilesResult.data || []) as StreamProfile[]).forEach((profile) => {
      profilesById.set(profile.id, profile);
    });
  }

  return rows.map((row) => ({
    ...row,
    profile: profilesById.get(row.user_id) || null,
  }));
}

export async function addStreamComment(postId: string, userId: string, body: string) {
  const text = body.trim();
  if (!text) throw new Error("Write a comment first.");
  const { error } = await supabase
    .from("berries_stream_comments")
    .insert({ post_id: postId, user_id: userId, body: text });
  if (error) throw error;
}

export async function deleteStreamComment(commentId: string, userId: string) {
  const { error } = await supabase
    .from("berries_stream_comments")
    .update({ deleted_at: new Date().toISOString(), body: "" })
    .eq("id", commentId)
    .eq("user_id", userId);
  if (error) throw error;
}

export async function loadStreamProfileSummary(
  profileUserId: string,
  viewerUserId: string
): Promise<StreamProfileSummary> {
  const [profileResult, followersResult, followingResult, postsResult, viewerFollowResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, username, avatar_url, bio")
        .eq("id", profileUserId)
        .maybeSingle(),
      supabase
        .from("berries_stream_follows")
        .select("follower_user_id", { count: "exact", head: true })
        .eq("following_user_id", profileUserId),
      supabase
        .from("berries_stream_follows")
        .select("following_user_id", { count: "exact", head: true })
        .eq("follower_user_id", profileUserId),
      supabase
        .from("berries_stream_posts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", profileUserId)
        .eq("status", "published"),
      supabase
        .from("berries_stream_follows")
        .select("following_user_id")
        .eq("following_user_id", profileUserId)
        .eq("follower_user_id", viewerUserId)
        .maybeSingle(),
    ]);

  if (profileResult.error) throw profileResult.error;
  if (followersResult.error) throw followersResult.error;
  if (followingResult.error) throw followingResult.error;
  if (postsResult.error) throw postsResult.error;
  if (viewerFollowResult.error) throw viewerFollowResult.error;

  return {
    profile: (profileResult.data as StreamProfile | null) || null,
    followers_count: followersResult.count || 0,
    following_count: followingResult.count || 0,
    posts_count: postsResult.count || 0,
    viewer_is_following: Boolean(viewerFollowResult.data),
    is_me: profileUserId === viewerUserId,
  };
}

export async function loadStreamProfilePosts(
  profileUserId: string,
  viewerUserId: string
): Promise<StreamPost[]> {
  const { data, error } = await supabase
    .from("berries_stream_posts")
    .select(
      "id, user_id, caption, visibility, allow_comments, status, likes_count, comments_count, shares_count, saves_count, created_at, updated_at"
    )
    .eq("user_id", profileUserId)
    .eq("status", "published")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return loadPostDetails((data || []) as StreamPostRow[], viewerUserId);
}

export async function deleteStreamPost(postId: string, userId: string) {
  const { error } = await supabase
    .from("berries_stream_posts")
    .update({ status: "deleted" })
    .eq("id", postId)
    .eq("user_id", userId);
  if (error) throw error;
}
