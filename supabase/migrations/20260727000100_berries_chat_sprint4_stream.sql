-- Berries Chat Sprint 4
-- Standalone TikTok-style Berries Stream for photo/video posts, follows,
-- likes, comments, saves, shares, moderation, and creator profiles.

begin;

create extension if not exists pgcrypto with schema extensions;

do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'Berries Chat Sprint 4 requires public.profiles';
  end if;
end
$$;

create table if not exists public.berries_stream_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  caption text,
  visibility text not null default 'public',
  allow_comments boolean not null default true,
  status text not null default 'draft',
  likes_count integer not null default 0,
  comments_count integer not null default 0,
  shares_count integer not null default 0,
  saves_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint berries_stream_posts_visibility_check
    check (visibility in ('public', 'followers')),
  constraint berries_stream_posts_status_check
    check (status in ('draft', 'published', 'deleted')),
  constraint berries_stream_posts_caption_length_check
    check (caption is null or char_length(caption) <= 2200),
  constraint berries_stream_posts_counts_check
    check (
      likes_count >= 0 and comments_count >= 0 and
      shares_count >= 0 and saves_count >= 0
    )
);

create table if not exists public.berries_stream_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.berries_stream_posts(id) on delete cascade,
  media_type text not null,
  media_url text not null,
  storage_path text,
  thumbnail_url text,
  mime_type text,
  width integer,
  height integer,
  duration_ms integer,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint berries_stream_media_type_check check (media_type in ('image', 'video')),
  constraint berries_stream_media_dimensions_check
    check (
      (width is null or width > 0) and
      (height is null or height > 0) and
      (duration_ms is null or duration_ms >= 0)
    ),
  constraint berries_stream_media_post_order_key unique (post_id, sort_order)
);

create table if not exists public.berries_stream_likes (
  post_id uuid not null references public.berries_stream_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.berries_stream_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.berries_stream_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint berries_stream_comments_body_length_check
    check (char_length(body) <= 1000)
);

create table if not exists public.berries_stream_follows (
  follower_user_id uuid not null references auth.users(id) on delete cascade,
  following_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_user_id, following_user_id),
  constraint berries_stream_follows_not_self
    check (follower_user_id <> following_user_id)
);

create table if not exists public.berries_stream_saves (
  post_id uuid not null references public.berries_stream_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.berries_stream_shares (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.berries_stream_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.berries_stream_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.berries_stream_posts(id) on delete cascade,
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  details text,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  constraint berries_stream_reports_reason_check
    check (reason in ('spam', 'harassment', 'unsafe_content', 'nudity', 'violence', 'misinformation', 'other')),
  constraint berries_stream_reports_status_check
    check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  constraint berries_stream_reports_post_reporter_key unique (post_id, reporter_user_id)
);

create table if not exists public.berries_stream_blocks (
  blocker_user_id uuid not null references auth.users(id) on delete cascade,
  blocked_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_user_id, blocked_user_id),
  constraint berries_stream_blocks_not_self
    check (blocker_user_id <> blocked_user_id)
);

create table if not exists public.berries_stream_not_interested (
  post_id uuid not null references public.berries_stream_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists berries_stream_posts_public_created_idx
  on public.berries_stream_posts(status, visibility, created_at desc);
create index if not exists berries_stream_posts_user_created_idx
  on public.berries_stream_posts(user_id, created_at desc);
create index if not exists berries_stream_media_post_idx
  on public.berries_stream_media(post_id, sort_order);
create index if not exists berries_stream_comments_post_created_idx
  on public.berries_stream_comments(post_id, created_at);
create index if not exists berries_stream_follows_following_idx
  on public.berries_stream_follows(following_user_id, created_at desc);
create index if not exists berries_stream_shares_post_idx
  on public.berries_stream_shares(post_id, created_at desc);
create index if not exists berries_stream_reports_status_idx
  on public.berries_stream_reports(status, created_at desc);

create or replace function public.berries_stream_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists berries_stream_posts_updated_at_trigger
  on public.berries_stream_posts;
create trigger berries_stream_posts_updated_at_trigger
before update on public.berries_stream_posts
for each row execute function public.berries_stream_set_updated_at();

drop trigger if exists berries_stream_comments_updated_at_trigger
  on public.berries_stream_comments;
create trigger berries_stream_comments_updated_at_trigger
before update on public.berries_stream_comments
for each row execute function public.berries_stream_set_updated_at();

drop function if exists public.berries_stream_can_view_post(uuid, uuid);

create or replace function public.berries_stream_can_view_post(
  p_post_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_catalog
as $$
  select exists (
    select 1
    from public.berries_stream_posts p
    where p.id = p_post_id
      and (
        p.user_id = auth.uid()
        or (
          p.status = 'published'
          and (
            p.visibility = 'public'
            or (
              p.visibility = 'followers'
              and exists (
                select 1
                from public.berries_stream_follows f
                where f.follower_user_id = auth.uid()
                  and f.following_user_id = p.user_id
              )
            )
          )
        )
      )
      and not exists (
        select 1
        from public.berries_stream_blocks b
        where
          (b.blocker_user_id = auth.uid() and b.blocked_user_id = p.user_id)
          or
          (b.blocker_user_id = p.user_id and b.blocked_user_id = auth.uid())
      )
  );
$$;

create or replace function public.berries_stream_sync_like_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_post_id uuid := coalesce(new.post_id, old.post_id);
begin
  update public.berries_stream_posts p
  set likes_count = (
    select count(*)::integer
    from public.berries_stream_likes l
    where l.post_id = v_post_id
  )
  where p.id = v_post_id;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.berries_stream_sync_comment_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_post_id uuid := coalesce(new.post_id, old.post_id);
begin
  update public.berries_stream_posts p
  set comments_count = (
    select count(*)::integer
    from public.berries_stream_comments c
    where c.post_id = v_post_id
      and c.deleted_at is null
  )
  where p.id = v_post_id;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.berries_stream_sync_save_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_post_id uuid := coalesce(new.post_id, old.post_id);
begin
  update public.berries_stream_posts p
  set saves_count = (
    select count(*)::integer
    from public.berries_stream_saves s
    where s.post_id = v_post_id
  )
  where p.id = v_post_id;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.berries_stream_sync_share_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_post_id uuid := coalesce(new.post_id, old.post_id);
begin
  update public.berries_stream_posts p
  set shares_count = (
    select count(*)::integer
    from public.berries_stream_shares s
    where s.post_id = v_post_id
  )
  where p.id = v_post_id;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists berries_stream_likes_count_trigger on public.berries_stream_likes;
create trigger berries_stream_likes_count_trigger
after insert or delete on public.berries_stream_likes
for each row execute function public.berries_stream_sync_like_count();

drop trigger if exists berries_stream_comments_count_trigger on public.berries_stream_comments;
create trigger berries_stream_comments_count_trigger
after insert or update of deleted_at or delete on public.berries_stream_comments
for each row execute function public.berries_stream_sync_comment_count();

drop trigger if exists berries_stream_saves_count_trigger on public.berries_stream_saves;
create trigger berries_stream_saves_count_trigger
after insert or delete on public.berries_stream_saves
for each row execute function public.berries_stream_sync_save_count();

drop trigger if exists berries_stream_shares_count_trigger on public.berries_stream_shares;
create trigger berries_stream_shares_count_trigger
after insert or delete on public.berries_stream_shares
for each row execute function public.berries_stream_sync_share_count();

alter table public.berries_stream_posts enable row level security;
alter table public.berries_stream_media enable row level security;
alter table public.berries_stream_likes enable row level security;
alter table public.berries_stream_comments enable row level security;
alter table public.berries_stream_follows enable row level security;
alter table public.berries_stream_saves enable row level security;
alter table public.berries_stream_shares enable row level security;
alter table public.berries_stream_reports enable row level security;
alter table public.berries_stream_blocks enable row level security;
alter table public.berries_stream_not_interested enable row level security;

drop policy if exists berries_stream_posts_select on public.berries_stream_posts;
create policy berries_stream_posts_select
on public.berries_stream_posts for select
to authenticated
using (public.berries_stream_can_view_post(id));

drop policy if exists berries_stream_posts_insert on public.berries_stream_posts;
create policy berries_stream_posts_insert
on public.berries_stream_posts for insert
to authenticated
with check (user_id = auth.uid());

drop policy if exists berries_stream_posts_update on public.berries_stream_posts;
create policy berries_stream_posts_update
on public.berries_stream_posts for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists berries_stream_posts_delete on public.berries_stream_posts;
create policy berries_stream_posts_delete
on public.berries_stream_posts for delete
to authenticated
using (user_id = auth.uid());

drop policy if exists berries_stream_media_select on public.berries_stream_media;
create policy berries_stream_media_select
on public.berries_stream_media for select
to authenticated
using (public.berries_stream_can_view_post(post_id));

drop policy if exists berries_stream_media_insert on public.berries_stream_media;
create policy berries_stream_media_insert
on public.berries_stream_media for insert
to authenticated
with check (
  exists (
    select 1 from public.berries_stream_posts p
    where p.id = post_id and p.user_id = auth.uid()
  )
);

drop policy if exists berries_stream_media_update on public.berries_stream_media;
create policy berries_stream_media_update
on public.berries_stream_media for update
to authenticated
using (
  exists (
    select 1 from public.berries_stream_posts p
    where p.id = post_id and p.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.berries_stream_posts p
    where p.id = post_id and p.user_id = auth.uid()
  )
);

drop policy if exists berries_stream_media_delete on public.berries_stream_media;
create policy berries_stream_media_delete
on public.berries_stream_media for delete
to authenticated
using (
  exists (
    select 1 from public.berries_stream_posts p
    where p.id = post_id and p.user_id = auth.uid()
  )
);

drop policy if exists berries_stream_likes_select on public.berries_stream_likes;
create policy berries_stream_likes_select
on public.berries_stream_likes for select
to authenticated
using (public.berries_stream_can_view_post(post_id));

drop policy if exists berries_stream_likes_insert on public.berries_stream_likes;
create policy berries_stream_likes_insert
on public.berries_stream_likes for insert
to authenticated
with check (
  user_id = auth.uid()
  and public.berries_stream_can_view_post(post_id)
);

drop policy if exists berries_stream_likes_delete on public.berries_stream_likes;
create policy berries_stream_likes_delete
on public.berries_stream_likes for delete
to authenticated
using (user_id = auth.uid());

drop policy if exists berries_stream_comments_select on public.berries_stream_comments;
create policy berries_stream_comments_select
on public.berries_stream_comments for select
to authenticated
using (public.berries_stream_can_view_post(post_id));

drop policy if exists berries_stream_comments_insert on public.berries_stream_comments;
create policy berries_stream_comments_insert
on public.berries_stream_comments for insert
to authenticated
with check (
  user_id = auth.uid()
  and public.berries_stream_can_view_post(post_id)
  and exists (
    select 1 from public.berries_stream_posts p
    where p.id = post_id and p.allow_comments
  )
);

drop policy if exists berries_stream_comments_update on public.berries_stream_comments;
create policy berries_stream_comments_update
on public.berries_stream_comments for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists berries_stream_comments_delete on public.berries_stream_comments;
create policy berries_stream_comments_delete
on public.berries_stream_comments for delete
to authenticated
using (user_id = auth.uid());

drop policy if exists berries_stream_follows_select on public.berries_stream_follows;
create policy berries_stream_follows_select
on public.berries_stream_follows for select
to authenticated
using (true);

drop policy if exists berries_stream_follows_insert on public.berries_stream_follows;
create policy berries_stream_follows_insert
on public.berries_stream_follows for insert
to authenticated
with check (
  follower_user_id = auth.uid()
  and follower_user_id <> following_user_id
  and not exists (
    select 1 from public.berries_stream_blocks b
    where
      (b.blocker_user_id = follower_user_id and b.blocked_user_id = following_user_id)
      or
      (b.blocker_user_id = following_user_id and b.blocked_user_id = follower_user_id)
  )
);

drop policy if exists berries_stream_follows_delete on public.berries_stream_follows;
create policy berries_stream_follows_delete
on public.berries_stream_follows for delete
to authenticated
using (follower_user_id = auth.uid());

drop policy if exists berries_stream_saves_select on public.berries_stream_saves;
create policy berries_stream_saves_select
on public.berries_stream_saves for select
to authenticated
using (user_id = auth.uid());

drop policy if exists berries_stream_saves_insert on public.berries_stream_saves;
create policy berries_stream_saves_insert
on public.berries_stream_saves for insert
to authenticated
with check (
  user_id = auth.uid()
  and public.berries_stream_can_view_post(post_id)
);

drop policy if exists berries_stream_saves_delete on public.berries_stream_saves;
create policy berries_stream_saves_delete
on public.berries_stream_saves for delete
to authenticated
using (user_id = auth.uid());

drop policy if exists berries_stream_shares_select on public.berries_stream_shares;
create policy berries_stream_shares_select
on public.berries_stream_shares for select
to authenticated
using (user_id = auth.uid());

drop policy if exists berries_stream_shares_insert on public.berries_stream_shares;
create policy berries_stream_shares_insert
on public.berries_stream_shares for insert
to authenticated
with check (
  user_id = auth.uid()
  and public.berries_stream_can_view_post(post_id)
);

drop policy if exists berries_stream_reports_select on public.berries_stream_reports;
create policy berries_stream_reports_select
on public.berries_stream_reports for select
to authenticated
using (reporter_user_id = auth.uid());

drop policy if exists berries_stream_reports_insert on public.berries_stream_reports;
create policy berries_stream_reports_insert
on public.berries_stream_reports for insert
to authenticated
with check (
  reporter_user_id = auth.uid()
  and public.berries_stream_can_view_post(post_id)
);

drop policy if exists berries_stream_blocks_select on public.berries_stream_blocks;
create policy berries_stream_blocks_select
on public.berries_stream_blocks for select
to authenticated
using (blocker_user_id = auth.uid() or blocked_user_id = auth.uid());

drop policy if exists berries_stream_blocks_insert on public.berries_stream_blocks;
create policy berries_stream_blocks_insert
on public.berries_stream_blocks for insert
to authenticated
with check (blocker_user_id = auth.uid());

drop policy if exists berries_stream_blocks_update on public.berries_stream_blocks;
create policy berries_stream_blocks_update
on public.berries_stream_blocks for update
to authenticated
using (blocker_user_id = auth.uid())
with check (blocker_user_id = auth.uid());

drop policy if exists berries_stream_blocks_delete on public.berries_stream_blocks;
create policy berries_stream_blocks_delete
on public.berries_stream_blocks for delete
to authenticated
using (blocker_user_id = auth.uid());

drop policy if exists berries_stream_not_interested_select on public.berries_stream_not_interested;
create policy berries_stream_not_interested_select
on public.berries_stream_not_interested for select
to authenticated
using (user_id = auth.uid());

drop policy if exists berries_stream_not_interested_insert on public.berries_stream_not_interested;
create policy berries_stream_not_interested_insert
on public.berries_stream_not_interested for insert
to authenticated
with check (user_id = auth.uid());

drop policy if exists berries_stream_not_interested_update on public.berries_stream_not_interested;
create policy berries_stream_not_interested_update
on public.berries_stream_not_interested for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists berries_stream_not_interested_delete on public.berries_stream_not_interested;
create policy berries_stream_not_interested_delete
on public.berries_stream_not_interested for delete
to authenticated
using (user_id = auth.uid());

grant select, insert, update, delete on public.berries_stream_posts to authenticated;
grant select, insert, update, delete on public.berries_stream_media to authenticated;
grant select, insert, delete on public.berries_stream_likes to authenticated;
grant select, insert, update, delete on public.berries_stream_comments to authenticated;
grant select, insert, delete on public.berries_stream_follows to authenticated;
grant select, insert, delete on public.berries_stream_saves to authenticated;
grant select, insert on public.berries_stream_shares to authenticated;
grant select, insert on public.berries_stream_reports to authenticated;
grant select, insert, update, delete on public.berries_stream_blocks to authenticated;
grant select, insert, update, delete on public.berries_stream_not_interested to authenticated;
grant execute on function public.berries_stream_can_view_post(uuid) to authenticated;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'berries-stream-media',
  'berries-stream-media',
  true,
  524288000,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
    'video/mp4', 'video/quicktime', 'video/webm'
  ]::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists berries_stream_storage_read on storage.objects;
create policy berries_stream_storage_read
on storage.objects for select
to authenticated
using (bucket_id = 'berries-stream-media');

drop policy if exists berries_stream_storage_insert on storage.objects;
create policy berries_stream_storage_insert
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'berries-stream-media'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists berries_stream_storage_update on storage.objects;
create policy berries_stream_storage_update
on storage.objects for update
to authenticated
using (
  bucket_id = 'berries-stream-media'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'berries-stream-media'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists berries_stream_storage_delete on storage.objects;
create policy berries_stream_storage_delete
on storage.objects for delete
to authenticated
using (
  bucket_id = 'berries-stream-media'
  and (storage.foldername(name))[1] = auth.uid()::text
);

do $$
begin
  begin
    alter publication supabase_realtime add table public.berries_stream_posts;
  exception when duplicate_object or undefined_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.berries_stream_comments;
  exception when duplicate_object or undefined_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.berries_stream_likes;
  exception when duplicate_object or undefined_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.berries_stream_follows;
  exception when duplicate_object or undefined_object then null;
  end;
end
$$;

commit;
