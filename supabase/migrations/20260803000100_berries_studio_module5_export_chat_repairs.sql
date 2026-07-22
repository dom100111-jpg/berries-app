-- Berries Studio Module 5: final MP4 rendering/export.
-- Also installs public Chat preferences and call-participant repairs requested with Module 5.

create extension if not exists pgcrypto;

create table if not exists public.berries_studio_render_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.berries_studio_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'queued',
  progress integer not null default 0,
  stage text,
  settings jsonb not null default '{}'::jsonb,
  manifest_snapshot jsonb not null default '{}'::jsonb,
  output_url text,
  output_storage_path text,
  output_width integer,
  output_height integer,
  output_duration_ms integer,
  error_message text,
  worker_job_id text,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint berries_studio_render_jobs_status_check
    check (status in ('queued','dispatching','processing','completed','failed','cancelled')),
  constraint berries_studio_render_jobs_progress_check
    check (progress between 0 and 100),
  constraint berries_studio_render_jobs_dimensions_check
    check (
      (output_width is null or output_width > 0) and
      (output_height is null or output_height > 0) and
      (output_duration_ms is null or output_duration_ms >= 0)
    )
);

create index if not exists berries_studio_render_jobs_project_created_idx
  on public.berries_studio_render_jobs(project_id, created_at desc);
create index if not exists berries_studio_render_jobs_user_created_idx
  on public.berries_studio_render_jobs(user_id, created_at desc);
create index if not exists berries_studio_render_jobs_status_created_idx
  on public.berries_studio_render_jobs(status, created_at asc);

create or replace function public.berries_studio_render_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists berries_studio_render_jobs_updated_at_trigger
  on public.berries_studio_render_jobs;
create trigger berries_studio_render_jobs_updated_at_trigger
before update on public.berries_studio_render_jobs
for each row execute function public.berries_studio_render_set_updated_at();

alter table public.berries_studio_render_jobs enable row level security;

drop policy if exists berries_studio_render_jobs_owner_select on public.berries_studio_render_jobs;
create policy berries_studio_render_jobs_owner_select
on public.berries_studio_render_jobs for select to authenticated
using (user_id = auth.uid());

drop policy if exists berries_studio_render_jobs_owner_insert on public.berries_studio_render_jobs;
create policy berries_studio_render_jobs_owner_insert
on public.berries_studio_render_jobs for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.berries_studio_projects p
    where p.id = project_id and p.user_id = auth.uid()
  )
);

drop policy if exists berries_studio_render_jobs_owner_update on public.berries_studio_render_jobs;
create policy berries_studio_render_jobs_owner_update
on public.berries_studio_render_jobs for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

grant select, insert, update on public.berries_studio_render_jobs to authenticated;
alter table public.berries_studio_render_jobs replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'berries_studio_render_jobs'
  ) then
    alter publication supabase_realtime add table public.berries_studio_render_jobs;
  end if;
end $$;

-- Public Chat-only profile, privacy and appearance preferences.
create table if not exists public.berries_chat_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  use_chat_profile boolean not null default false,
  chat_display_name text,
  chat_bio text,
  chat_avatar_url text,
  avatar_mode text not null default 'profile',
  profile_visibility text not null default 'public',
  allow_messages_from text not null default 'everyone',
  allow_calls_from text not null default 'everyone',
  show_read_receipts boolean not null default true,
  show_online_status boolean not null default true,
  theme text not null default 'system',
  font_scale text not null default 'default',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint berries_chat_preferences_name_length_check
    check (chat_display_name is null or char_length(chat_display_name) <= 80),
  constraint berries_chat_preferences_bio_length_check
    check (chat_bio is null or char_length(chat_bio) <= 240),
  constraint berries_chat_preferences_avatar_mode_check
    check (avatar_mode in ('profile','initials','custom')),
  constraint berries_chat_preferences_visibility_check
    check (profile_visibility in ('public','contacts','private')),
  constraint berries_chat_preferences_messages_check
    check (allow_messages_from in ('everyone','contacts','nobody')),
  constraint berries_chat_preferences_calls_check
    check (allow_calls_from in ('everyone','contacts','nobody')),
  constraint berries_chat_preferences_theme_check
    check (theme in ('system','light','dark')),
  constraint berries_chat_preferences_font_check
    check (font_scale in ('compact','default','large'))
);

drop trigger if exists berries_chat_preferences_updated_at_trigger
  on public.berries_chat_preferences;
create trigger berries_chat_preferences_updated_at_trigger
before update on public.berries_chat_preferences
for each row execute function public.berries_studio_render_set_updated_at();

alter table public.berries_chat_preferences enable row level security;
drop policy if exists berries_chat_preferences_owner_select on public.berries_chat_preferences;
create policy berries_chat_preferences_owner_select
on public.berries_chat_preferences for select to authenticated
using (user_id = auth.uid());
drop policy if exists berries_chat_preferences_owner_insert on public.berries_chat_preferences;
create policy berries_chat_preferences_owner_insert
on public.berries_chat_preferences for insert to authenticated
with check (user_id = auth.uid());
drop policy if exists berries_chat_preferences_owner_update on public.berries_chat_preferences;
create policy berries_chat_preferences_owner_update
on public.berries_chat_preferences for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.berries_chat_preferences to authenticated;

-- Every accepted participant, not only the original caller, can add a visible person.
-- Contacts can come from either Chat's contact table, the legacy contacts table,
-- or the active conversation membership.
create or replace function public.berries_chat_add_call_participant(
  p_call_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
  v_call public.berries_chat_calls%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select * into v_call from public.berries_chat_calls where id = p_call_id for update;
  if not found or v_call.status not in ('ringing','accepted') then
    raise exception 'This call is no longer active';
  end if;

  if not exists (
    select 1 from public.berries_chat_call_participants cp
    where cp.call_id = p_call_id
      and cp.user_id = v_actor
      and cp.status = 'accepted'
  ) then
    raise exception 'Join the call before adding someone';
  end if;

  if p_user_id = v_actor then return; end if;

  if not exists (
    select 1 from public.berries_chat_contacts c
    where c.owner_user_id = v_actor and c.contact_user_id = p_user_id
  ) and not exists (
    select 1 from public.contacts c
    where c.owner_id = v_actor and c.contact_id = p_user_id
      and coalesce(c.status, 'approved') = 'approved'
  ) and not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = v_call.conversation_id and cm.user_id = p_user_id
  ) then
    raise exception 'You can only add a Berries contact or conversation member';
  end if;

  insert into public.conversation_members(conversation_id, user_id, role, joined_at, last_read_at)
  values (v_call.conversation_id, p_user_id, 'member', now(), now())
  on conflict (conversation_id, user_id) do nothing;

  update public.conversations
  set type = 'group',
      title = coalesce(nullif(title, ''), 'Berries group call'),
      updated_at = now()
  where id = v_call.conversation_id;

  insert into public.berries_chat_call_participants(call_id, user_id, invited_by_user_id, status, invited_at)
  values (p_call_id, p_user_id, v_actor, 'ringing', now())
  on conflict (call_id, user_id) do update
  set invited_by_user_id = excluded.invited_by_user_id,
      status = 'ringing',
      invited_at = now(),
      answered_at = null,
      left_at = null;

  update public.berries_chat_calls
  set is_group = true,
      status = 'accepted',
      title = coalesce(title, 'Berries group call'),
      updated_at = now()
  where id = p_call_id;
end;
$$;

revoke all on function public.berries_chat_add_call_participant(uuid, uuid) from public;
grant execute on function public.berries_chat_add_call_participant(uuid, uuid) to authenticated;

-- Return only the public Chat identity fields that the current viewer is allowed to see.
create or replace function public.berries_chat_public_identities(p_user_ids uuid[])
returns table (
  user_id uuid,
  chat_display_name text,
  chat_avatar_url text,
  avatar_mode text
)
language sql
stable
security definer
set search_path = public, auth, pg_catalog
as $$
  select
    p.user_id,
    case when p.use_chat_profile then p.chat_display_name else null end,
    case when p.use_chat_profile and p.avatar_mode = 'custom' then p.chat_avatar_url else null end,
    case when p.use_chat_profile then p.avatar_mode else 'profile' end
  from public.berries_chat_preferences p
  where p.user_id = any(coalesce(p_user_ids, array[]::uuid[]))
    and (
      p.user_id = auth.uid()
      or p.profile_visibility = 'public'
      or (
        p.profile_visibility = 'contacts'
        and (
          exists (
            select 1 from public.berries_chat_contacts c
            where c.owner_user_id = p.user_id and c.contact_user_id = auth.uid()
          )
          or exists (
            select 1 from public.berries_chat_contacts c
            where c.owner_user_id = auth.uid() and c.contact_user_id = p.user_id
          )
          or exists (
            select 1 from public.contacts c
            where c.owner_id = p.user_id and c.contact_id = auth.uid()
              and coalesce(c.status, 'approved') = 'approved'
          )
          or exists (
            select 1 from public.contacts c
            where c.owner_id = auth.uid() and c.contact_id = p.user_id
              and coalesce(c.status, 'approved') = 'approved'
          )
        )
      )
    );
$$;

revoke all on function public.berries_chat_public_identities(uuid[]) from public;
grant execute on function public.berries_chat_public_identities(uuid[]) to authenticated;
