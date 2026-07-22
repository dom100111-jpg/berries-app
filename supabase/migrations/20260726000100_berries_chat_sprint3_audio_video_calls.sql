-- Berries Chat Sprint 3
-- One-to-one audio/video calls, incoming-call signalling, call history,
-- missed/declined states, and Expo push-token registration.

begin;

create extension if not exists pgcrypto;

do $$
begin
  if to_regclass('public.conversations') is null then
    raise exception 'Chat Sprint 3 requires public.conversations';
  end if;
  if to_regclass('public.conversation_members') is null then
    raise exception 'Chat Sprint 3 requires public.conversation_members';
  end if;
  if to_regclass('public.profiles') is null then
    raise exception 'Chat Sprint 3 requires public.profiles';
  end if;
end
$$;

create table if not exists public.berries_chat_calls (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  caller_user_id uuid not null references auth.users(id) on delete cascade,
  callee_user_id uuid not null references auth.users(id) on delete cascade,
  call_type text not null,
  status text not null default 'ringing',
  room_name text not null unique,
  created_at timestamptz not null default now(),
  ringing_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  updated_at timestamptz not null default now(),
  ended_by_user_id uuid references auth.users(id) on delete set null,
  duration_seconds integer not null default 0,
  constraint berries_chat_calls_people_check check (caller_user_id <> callee_user_id),
  constraint berries_chat_calls_type_check check (call_type in ('audio', 'video')),
  constraint berries_chat_calls_status_check check (
    status in ('ringing', 'accepted', 'declined', 'cancelled', 'missed', 'ended')
  ),
  constraint berries_chat_calls_duration_check check (duration_seconds >= 0)
);

create table if not exists public.berries_chat_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null default 'unknown',
  device_id text,
  enabled boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint berries_chat_push_platform_check check (platform in ('ios', 'android', 'web', 'unknown'))
);

create index if not exists berries_chat_calls_conversation_idx
  on public.berries_chat_calls(conversation_id, created_at desc);
create index if not exists berries_chat_calls_caller_idx
  on public.berries_chat_calls(caller_user_id, created_at desc);
create index if not exists berries_chat_calls_callee_idx
  on public.berries_chat_calls(callee_user_id, created_at desc);
create index if not exists berries_chat_calls_incoming_idx
  on public.berries_chat_calls(callee_user_id, status, created_at desc);
create index if not exists berries_chat_calls_active_idx
  on public.berries_chat_calls(status, updated_at desc)
  where status in ('ringing', 'accepted');
create index if not exists berries_chat_push_tokens_user_idx
  on public.berries_chat_push_tokens(user_id, enabled, last_seen_at desc);

create or replace function public.berries_chat_calls_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists berries_chat_calls_updated_at_trigger on public.berries_chat_calls;
create trigger berries_chat_calls_updated_at_trigger
before update on public.berries_chat_calls
for each row execute function public.berries_chat_calls_set_updated_at();

drop trigger if exists berries_chat_push_tokens_updated_at_trigger on public.berries_chat_push_tokens;
create trigger berries_chat_push_tokens_updated_at_trigger
before update on public.berries_chat_push_tokens
for each row execute function public.berries_chat_calls_set_updated_at();

create or replace function public.berries_chat_start_call(
  p_conversation_id uuid,
  p_call_type text
)
returns setof public.berries_chat_calls
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_callee_id uuid;
  v_member_count integer;
  v_call public.berries_chat_calls%rowtype;
  v_blocked boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_call_type not in ('audio', 'video') then
    raise exception 'Call type must be audio or video';
  end if;

  select count(*)
  into v_member_count
  from public.conversation_members cm
  where cm.conversation_id = p_conversation_id;

  select cm.user_id
  into v_callee_id
  from public.conversation_members cm
  where cm.conversation_id = p_conversation_id
    and cm.user_id <> v_user_id
  limit 1;

  if v_member_count <> 2 or v_callee_id is null then
    raise exception 'Berries calls currently support direct two-person conversations only';
  end if;
  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation_id and cm.user_id = v_user_id
  ) then
    raise exception 'You are not a member of this conversation';
  end if;

  if to_regclass('public.berries_chat_blocks') is not null then
    execute $sql$
      select exists (
        select 1 from public.berries_chat_blocks b
        where (b.blocker_user_id = $1 and b.blocked_user_id = $2)
           or (b.blocker_user_id = $2 and b.blocked_user_id = $1)
      )
    $sql$ into v_blocked using v_user_id, v_callee_id;
  end if;
  if v_blocked then
    raise exception 'This contact is unavailable for calls';
  end if;

  -- Lock both people in a deterministic order so two devices cannot create
  -- crossing calls at exactly the same moment.
  perform pg_advisory_xact_lock(hashtext(least(v_user_id::text, v_callee_id::text)));
  perform pg_advisory_xact_lock(hashtext(greatest(v_user_id::text, v_callee_id::text)));

  update public.berries_chat_calls
  set status = 'missed', ended_at = now(), updated_at = now()
  where status = 'ringing'
    and created_at < now() - interval '60 seconds';

  if exists (
    select 1
    from public.berries_chat_calls c
    where c.status in ('ringing', 'accepted')
      and (
        c.caller_user_id in (v_user_id, v_callee_id)
        or c.callee_user_id in (v_user_id, v_callee_id)
      )
  ) then
    raise exception 'One of you is already in another Berries call';
  end if;

  insert into public.berries_chat_calls (
    conversation_id,
    caller_user_id,
    callee_user_id,
    call_type,
    status,
    room_name
  )
  values (
    p_conversation_id,
    v_user_id,
    v_callee_id,
    p_call_type,
    'ringing',
    'berries-chat-call-' || gen_random_uuid()::text
  )
  returning * into v_call;

  return next v_call;
end;
$$;

create or replace function public.berries_chat_respond_call(
  p_call_id uuid,
  p_action text
)
returns setof public.berries_chat_calls
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_call public.berries_chat_calls%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_action not in ('accept', 'decline') then
    raise exception 'Call action must be accept or decline';
  end if;

  select * into v_call
  from public.berries_chat_calls
  where id = p_call_id
  for update;

  if not found then
    raise exception 'Call not found';
  end if;
  if v_call.callee_user_id <> v_user_id then
    raise exception 'Only the person receiving this call can answer it';
  end if;

  if v_call.status <> 'ringing' then
    return next v_call;
    return;
  end if;

  if p_action = 'accept' then
    update public.berries_chat_calls
    set status = 'accepted', answered_at = now(), updated_at = now()
    where id = p_call_id
    returning * into v_call;
  else
    update public.berries_chat_calls
    set status = 'declined', ended_at = now(), ended_by_user_id = v_user_id, updated_at = now()
    where id = p_call_id
    returning * into v_call;
  end if;

  return next v_call;
end;
$$;

create or replace function public.berries_chat_finish_call(
  p_call_id uuid,
  p_outcome text default 'ended'
)
returns setof public.berries_chat_calls
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_call public.berries_chat_calls%rowtype;
  v_duration integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_outcome not in ('ended', 'cancelled', 'missed') then
    raise exception 'Invalid call outcome';
  end if;

  select * into v_call
  from public.berries_chat_calls
  where id = p_call_id
  for update;

  if not found then
    raise exception 'Call not found';
  end if;
  if v_user_id not in (v_call.caller_user_id, v_call.callee_user_id) then
    raise exception 'You are not part of this call';
  end if;
  if v_call.status in ('declined', 'cancelled', 'missed', 'ended') then
    return next v_call;
    return;
  end if;

  if p_outcome = 'cancelled' then
    if v_call.status <> 'ringing' or v_user_id <> v_call.caller_user_id then
      raise exception 'Only the caller can cancel a ringing call';
    end if;
  elsif p_outcome = 'missed' then
    if v_call.status <> 'ringing' then
      raise exception 'Only a ringing call can become missed';
    end if;
    if v_user_id <> v_call.caller_user_id
       and v_call.created_at > now() - interval '45 seconds' then
      raise exception 'The incoming call is still ringing';
    end if;
  elsif v_call.status <> 'accepted' then
    raise exception 'A ringing call must be cancelled, declined, or marked missed';
  end if;

  if v_call.answered_at is not null then
    v_duration := greatest(0, floor(extract(epoch from (now() - v_call.answered_at)))::integer);
  end if;

  update public.berries_chat_calls
  set status = p_outcome,
      ended_at = now(),
      ended_by_user_id = v_user_id,
      duration_seconds = v_duration,
      updated_at = now()
  where id = p_call_id
  returning * into v_call;

  return next v_call;
end;
$$;

create or replace function public.berries_chat_register_push_token(
  p_expo_push_token text,
  p_platform text default 'unknown',
  p_device_id text default null
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_platform text := lower(coalesce(nullif(btrim(p_platform), ''), 'unknown'));
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if nullif(btrim(coalesce(p_expo_push_token, '')), '') is null then
    raise exception 'Push token is required';
  end if;
  if v_platform not in ('ios', 'android', 'web', 'unknown') then
    v_platform := 'unknown';
  end if;

  insert into public.berries_chat_push_tokens (
    user_id,
    expo_push_token,
    platform,
    device_id,
    enabled,
    last_seen_at
  )
  values (
    v_user_id,
    btrim(p_expo_push_token),
    v_platform,
    nullif(btrim(coalesce(p_device_id, '')), ''),
    true,
    now()
  )
  on conflict (expo_push_token) do update
  set user_id = excluded.user_id,
      platform = excluded.platform,
      device_id = excluded.device_id,
      enabled = true,
      last_seen_at = now(),
      updated_at = now();
end;
$$;

alter table public.berries_chat_calls enable row level security;
alter table public.berries_chat_push_tokens enable row level security;

drop policy if exists berries_chat_calls_participant_select on public.berries_chat_calls;
create policy berries_chat_calls_participant_select
on public.berries_chat_calls for select
to authenticated
using (caller_user_id = auth.uid() or callee_user_id = auth.uid());

drop policy if exists berries_chat_push_tokens_owner_select on public.berries_chat_push_tokens;
create policy berries_chat_push_tokens_owner_select
on public.berries_chat_push_tokens for select
to authenticated
using (user_id = auth.uid());

drop policy if exists berries_chat_push_tokens_owner_delete on public.berries_chat_push_tokens;
create policy berries_chat_push_tokens_owner_delete
on public.berries_chat_push_tokens for delete
to authenticated
using (user_id = auth.uid());

revoke all on public.berries_chat_calls from anon;
revoke all on public.berries_chat_push_tokens from anon;
grant select on public.berries_chat_calls to authenticated;
grant select, delete on public.berries_chat_push_tokens to authenticated;

revoke all on function public.berries_chat_start_call(uuid, text) from public;
revoke all on function public.berries_chat_respond_call(uuid, text) from public;
revoke all on function public.berries_chat_finish_call(uuid, text) from public;
revoke all on function public.berries_chat_register_push_token(text, text, text) from public;
grant execute on function public.berries_chat_start_call(uuid, text) to authenticated;
grant execute on function public.berries_chat_respond_call(uuid, text) to authenticated;
grant execute on function public.berries_chat_finish_call(uuid, text) to authenticated;
grant execute on function public.berries_chat_register_push_token(text, text, text) to authenticated;

alter table public.berries_chat_calls replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'berries_chat_calls'
     ) then
    alter publication supabase_realtime add table public.berries_chat_calls;
  end if;
end
$$;

notify pgrst, 'reload schema';
commit;
