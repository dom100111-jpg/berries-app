-- Berries Chat Sprint 5: Create Studio + Live Streaming
-- Safe to run after Chat Sprint 4.

create extension if not exists pgcrypto;

create table if not exists public.berries_studio_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled project',
  project_type text not null,
  source_url text not null,
  source_storage_path text,
  rendered_url text,
  rendered_storage_path text,
  thumbnail_url text,
  mime_type text,
  width integer,
  height integer,
  duration_ms integer,
  edit_manifest jsonb not null default '{}'::jsonb,
  status text not null default 'draft',
  published_post_id uuid references public.berries_stream_posts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint berries_studio_projects_type_check
    check (project_type in ('image', 'video')),
  constraint berries_studio_projects_status_check
    check (status in ('draft', 'published', 'deleted')),
  constraint berries_studio_projects_dimensions_check
    check (
      (width is null or width > 0) and
      (height is null or height > 0) and
      (duration_ms is null or duration_ms >= 0)
    )
);

create index if not exists berries_studio_projects_user_updated_idx
  on public.berries_studio_projects(user_id, updated_at desc)
  where status <> 'deleted';

alter table public.berries_stream_media
  add column if not exists studio_project_id uuid;
alter table public.berries_stream_media
  add column if not exists edit_manifest jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'berries_stream_media_studio_project_id_fkey'
  ) then
    alter table public.berries_stream_media
      add constraint berries_stream_media_studio_project_id_fkey
      foreign key (studio_project_id)
      references public.berries_studio_projects(id)
      on delete set null;
  end if;
end $$;

create table if not exists public.berries_live_streams (
  id uuid primary key default gen_random_uuid(),
  host_user_id uuid not null references auth.users(id) on delete cascade,
  room_name text not null unique,
  title text not null,
  description text,
  visibility text not null default 'public',
  allow_comments boolean not null default true,
  status text not null default 'live',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  peak_viewers integer not null default 0,
  replay_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint berries_live_streams_visibility_check
    check (visibility in ('public', 'followers')),
  constraint berries_live_streams_status_check
    check (status in ('live', 'ended', 'cancelled')),
  constraint berries_live_streams_title_length_check
    check (char_length(title) between 1 and 120),
  constraint berries_live_streams_description_length_check
    check (description is null or char_length(description) <= 1000)
);

create table if not exists public.berries_live_comments (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.berries_live_streams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint berries_live_comments_body_length_check
    check (char_length(body) between 1 and 500)
);

create table if not exists public.berries_live_reactions (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.berries_live_streams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null default 'heart',
  created_at timestamptz not null default now(),
  constraint berries_live_reactions_type_check
    check (reaction in ('heart', 'clap', 'wow'))
);

create table if not exists public.berries_live_viewers (
  live_id uuid not null references public.berries_live_streams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (live_id, user_id)
);

create index if not exists berries_live_streams_status_started_idx
  on public.berries_live_streams(status, started_at desc);
create index if not exists berries_live_comments_live_created_idx
  on public.berries_live_comments(live_id, created_at desc);
create index if not exists berries_live_reactions_live_created_idx
  on public.berries_live_reactions(live_id, created_at desc);
create index if not exists berries_live_viewers_seen_idx
  on public.berries_live_viewers(live_id, last_seen_at desc);

create or replace function public.berries_chat_sprint5_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists berries_studio_projects_updated_at_trigger
  on public.berries_studio_projects;
create trigger berries_studio_projects_updated_at_trigger
before update on public.berries_studio_projects
for each row execute function public.berries_chat_sprint5_set_updated_at();

drop trigger if exists berries_live_streams_updated_at_trigger
  on public.berries_live_streams;
create trigger berries_live_streams_updated_at_trigger
before update on public.berries_live_streams
for each row execute function public.berries_chat_sprint5_set_updated_at();

create or replace function public.berries_live_can_view(p_live_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_catalog
as $$
  select exists (
    select 1
    from public.berries_live_streams live
    where live.id = p_live_id
      and (
        live.host_user_id = auth.uid()
        or live.visibility = 'public'
        or (
          live.visibility = 'followers'
          and exists (
            select 1
            from public.berries_stream_follows follow
            where follow.follower_user_id = auth.uid()
              and follow.following_user_id = live.host_user_id
          )
        )
      )
      and not exists (
        select 1
        from public.berries_stream_blocks block
        where
          (block.blocker_user_id = auth.uid() and block.blocked_user_id = live.host_user_id)
          or
          (block.blocker_user_id = live.host_user_id and block.blocked_user_id = auth.uid())
      )
  );
$$;

create or replace function public.berries_live_start(
  p_title text,
  p_description text default null,
  p_visibility text default 'public',
  p_allow_comments boolean default true
)
returns public.berries_live_streams
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_row public.berries_live_streams;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if nullif(btrim(p_title), '') is null then
    raise exception 'A live title is required';
  end if;
  if p_visibility not in ('public', 'followers') then
    raise exception 'Invalid live visibility';
  end if;

  update public.berries_live_streams
  set status = 'ended', ended_at = coalesce(ended_at, now())
  where host_user_id = v_user_id and status = 'live';

  insert into public.berries_live_streams (
    host_user_id,
    room_name,
    title,
    description,
    visibility,
    allow_comments,
    status
  ) values (
    v_user_id,
    'berries-live-' || replace(gen_random_uuid()::text, '-', ''),
    left(btrim(p_title), 120),
    nullif(left(btrim(coalesce(p_description, '')), 1000), ''),
    p_visibility,
    coalesce(p_allow_comments, true),
    'live'
  ) returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.berries_live_end(p_live_id uuid)
returns public.berries_live_streams
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_row public.berries_live_streams;
begin
  update public.berries_live_streams
  set status = 'ended', ended_at = coalesce(ended_at, now())
  where id = p_live_id
    and host_user_id = auth.uid()
    and status = 'live'
  returning * into v_row;

  if v_row.id is null then
    raise exception 'Live stream not found or already ended';
  end if;
  return v_row;
end;
$$;

create or replace function public.berries_live_heartbeat(p_live_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if not public.berries_live_can_view(p_live_id) then raise exception 'Live stream is unavailable'; end if;

  insert into public.berries_live_viewers(live_id, user_id, joined_at, last_seen_at)
  values (p_live_id, v_user_id, now(), now())
  on conflict (live_id, user_id)
  do update set last_seen_at = excluded.last_seen_at;

  select count(*)::integer into v_count
  from public.berries_live_viewers
  where live_id = p_live_id
    and last_seen_at > now() - interval '45 seconds';

  update public.berries_live_streams
  set peak_viewers = greatest(peak_viewers, v_count)
  where id = p_live_id;

  return v_count;
end;
$$;

grant execute on function public.berries_live_can_view(uuid) to authenticated;
grant execute on function public.berries_live_start(text, text, text, boolean) to authenticated;
grant execute on function public.berries_live_end(uuid) to authenticated;
grant execute on function public.berries_live_heartbeat(uuid) to authenticated;

alter table public.berries_studio_projects enable row level security;
alter table public.berries_live_streams enable row level security;
alter table public.berries_live_comments enable row level security;
alter table public.berries_live_reactions enable row level security;
alter table public.berries_live_viewers enable row level security;

drop policy if exists berries_studio_projects_owner_select on public.berries_studio_projects;
create policy berries_studio_projects_owner_select
on public.berries_studio_projects for select to authenticated
using (user_id = auth.uid());

drop policy if exists berries_studio_projects_owner_insert on public.berries_studio_projects;
create policy berries_studio_projects_owner_insert
on public.berries_studio_projects for insert to authenticated
with check (user_id = auth.uid());

drop policy if exists berries_studio_projects_owner_update on public.berries_studio_projects;
create policy berries_studio_projects_owner_update
on public.berries_studio_projects for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists berries_studio_projects_owner_delete on public.berries_studio_projects;
create policy berries_studio_projects_owner_delete
on public.berries_studio_projects for delete to authenticated
using (user_id = auth.uid());

drop policy if exists berries_live_streams_select on public.berries_live_streams;
create policy berries_live_streams_select
on public.berries_live_streams for select to authenticated
using (public.berries_live_can_view(id));

drop policy if exists berries_live_streams_insert on public.berries_live_streams;
create policy berries_live_streams_insert
on public.berries_live_streams for insert to authenticated
with check (host_user_id = auth.uid());

drop policy if exists berries_live_streams_update on public.berries_live_streams;
create policy berries_live_streams_update
on public.berries_live_streams for update to authenticated
using (host_user_id = auth.uid()) with check (host_user_id = auth.uid());

drop policy if exists berries_live_comments_select on public.berries_live_comments;
create policy berries_live_comments_select
on public.berries_live_comments for select to authenticated
using (public.berries_live_can_view(live_id));

drop policy if exists berries_live_comments_insert on public.berries_live_comments;
create policy berries_live_comments_insert
on public.berries_live_comments for insert to authenticated
with check (
  user_id = auth.uid()
  and public.berries_live_can_view(live_id)
  and exists (
    select 1 from public.berries_live_streams live
    where live.id = live_id and live.status = 'live' and live.allow_comments
  )
);

drop policy if exists berries_live_comments_update on public.berries_live_comments;
create policy berries_live_comments_update
on public.berries_live_comments for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists berries_live_reactions_select on public.berries_live_reactions;
create policy berries_live_reactions_select
on public.berries_live_reactions for select to authenticated
using (public.berries_live_can_view(live_id));

drop policy if exists berries_live_reactions_insert on public.berries_live_reactions;
create policy berries_live_reactions_insert
on public.berries_live_reactions for insert to authenticated
with check (user_id = auth.uid() and public.berries_live_can_view(live_id));

drop policy if exists berries_live_viewers_select on public.berries_live_viewers;
create policy berries_live_viewers_select
on public.berries_live_viewers for select to authenticated
using (public.berries_live_can_view(live_id));

drop policy if exists berries_live_viewers_insert on public.berries_live_viewers;
create policy berries_live_viewers_insert
on public.berries_live_viewers for insert to authenticated
with check (user_id = auth.uid() and public.berries_live_can_view(live_id));

drop policy if exists berries_live_viewers_update on public.berries_live_viewers;
create policy berries_live_viewers_update
on public.berries_live_viewers for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'berries-studio-assets',
  'berries-studio-assets',
  true,
  524288000,
  array['image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime','video/webm']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists berries_studio_assets_public_read on storage.objects;
create policy berries_studio_assets_public_read
on storage.objects for select
using (bucket_id = 'berries-studio-assets');

drop policy if exists berries_studio_assets_owner_insert on storage.objects;
create policy berries_studio_assets_owner_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'berries-studio-assets'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists berries_studio_assets_owner_update on storage.objects;
create policy berries_studio_assets_owner_update
on storage.objects for update to authenticated
using (
  bucket_id = 'berries-studio-assets'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'berries-studio-assets'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists berries_studio_assets_owner_delete on storage.objects;
create policy berries_studio_assets_owner_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'berries-studio-assets'
  and (storage.foldername(name))[1] = auth.uid()::text
);

do $$
begin
  begin
    alter publication supabase_realtime add table public.berries_live_streams;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.berries_live_comments;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.berries_live_reactions;
  exception when duplicate_object then null;
  end;
end $$;
