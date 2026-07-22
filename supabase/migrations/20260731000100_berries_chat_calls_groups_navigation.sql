-- Berries Chat call/navigation/community upgrade.
-- Visible participants only. This migration does not create hidden listeners,
-- silent monitoring, or secret access to another person's conversation.

begin;

create extension if not exists pgcrypto;

alter table public.conversations
  add column if not exists created_by_user_id uuid references auth.users(id) on delete set null,
  add column if not exists avatar_url text;

alter table public.conversation_members
  add column if not exists role text not null default 'member',
  add column if not exists joined_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'conversation_members_role_check'
  ) then
    alter table public.conversation_members
      add constraint conversation_members_role_check
      check (role in ('owner', 'admin', 'member'));
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Message edit / unsend support
-- ---------------------------------------------------------------------------

create table if not exists public.berries_chat_message_hidden_for (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

alter table public.messages
  add column if not exists call_id uuid,
  add column if not exists reply_to_message_id uuid,
  add column if not exists forwarded_from_message_id uuid;

create unique index if not exists berries_chat_call_message_unique_idx
  on public.messages(call_id)
  where call_id is not null;

create or replace function public.berries_chat_hide_message_for_me(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_conversation_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select m.conversation_id into v_conversation_id
  from public.messages m
  where m.id = p_message_id;

  if v_conversation_id is null or not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = v_conversation_id and cm.user_id = v_user_id
  ) then
    raise exception 'Message not available';
  end if;

  insert into public.berries_chat_message_hidden_for(message_id, user_id)
  values (p_message_id, v_user_id)
  on conflict do nothing;
end;
$$;

create or replace function public.berries_chat_unsend_for_everyone(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_sender_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;

  select coalesce(m.sender_user_id, m.sender_id)
  into v_sender_id
  from public.messages m
  where m.id = p_message_id
  for update;

  if v_sender_id is null then raise exception 'Message not found'; end if;
  if v_sender_id <> v_user_id then raise exception 'Only the sender can unsend this message for everyone'; end if;

  delete from public.message_attachments where message_id = p_message_id;
  delete from public.messages where id = p_message_id;
end;
$$;

create or replace function public.berries_chat_edit_message(p_message_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean text := btrim(coalesce(p_body, ''));
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if v_clean = '' then raise exception 'A message cannot be empty'; end if;

  update public.messages
  set body = v_clean,
      text = v_clean,
      content = v_clean,
      edited_at = now(),
      updated_at = now()
  where id = p_message_id
    and coalesce(sender_user_id, sender_id) = v_user_id
    and coalesce(message_kind, message_type, type, 'text') = 'text';

  if not found then raise exception 'This message cannot be edited'; end if;
end;
$$;

alter table public.berries_chat_message_hidden_for enable row level security;
drop policy if exists berries_chat_hidden_owner_select on public.berries_chat_message_hidden_for;
create policy berries_chat_hidden_owner_select
on public.berries_chat_message_hidden_for for select
to authenticated using (user_id = auth.uid());

revoke all on public.berries_chat_message_hidden_for from anon;
grant select on public.berries_chat_message_hidden_for to authenticated;
revoke all on function public.berries_chat_hide_message_for_me(uuid) from public;
revoke all on function public.berries_chat_unsend_for_everyone(uuid) from public;
revoke all on function public.berries_chat_edit_message(uuid, text) from public;
grant execute on function public.berries_chat_hide_message_for_me(uuid) to authenticated;
grant execute on function public.berries_chat_unsend_for_everyone(uuid) to authenticated;
grant execute on function public.berries_chat_edit_message(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Communities / group chats
-- ---------------------------------------------------------------------------

create or replace function public.berries_chat_create_group(
  p_title text,
  p_member_ids uuid[] default '{}'::uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_conversation_id uuid;
  v_member_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if length(btrim(coalesce(p_title, ''))) < 2 then raise exception 'Enter a group name'; end if;

  insert into public.conversations(type, title, created_by_user_id, created_at, updated_at)
  values ('group', left(btrim(p_title), 100), v_user_id, now(), now())
  returning id into v_conversation_id;

  insert into public.conversation_members(conversation_id, user_id, role, joined_at, last_read_at)
  values (v_conversation_id, v_user_id, 'owner', now(), now());

  foreach v_member_id in array coalesce(p_member_ids, '{}'::uuid[])
  loop
    if v_member_id <> v_user_id and exists (
      select 1 from public.berries_chat_contacts c
      where c.owner_user_id = v_user_id and c.contact_user_id = v_member_id
    ) then
      insert into public.conversation_members(conversation_id, user_id, role, joined_at, last_read_at)
      values (v_conversation_id, v_member_id, 'member', now(), now())
      on conflict (conversation_id, user_id) do nothing;
    end if;
  end loop;

  return v_conversation_id;
end;
$$;

create or replace function public.berries_chat_add_group_member(
  p_conversation_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select role into v_role from public.conversation_members
  where conversation_id = p_conversation_id and user_id = v_actor;
  if v_role not in ('owner', 'admin') then raise exception 'Only group administrators can add members'; end if;

  insert into public.conversation_members(conversation_id, user_id, role, joined_at, last_read_at)
  values (p_conversation_id, p_user_id, 'member', now(), now())
  on conflict (conversation_id, user_id) do nothing;
end;
$$;

create or replace function public.berries_chat_remove_group_member(
  p_conversation_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_target_role text;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select role into v_actor_role from public.conversation_members
  where conversation_id = p_conversation_id and user_id = v_actor;
  select role into v_target_role from public.conversation_members
  where conversation_id = p_conversation_id and user_id = p_user_id;

  if v_actor = p_user_id then
    if v_target_role = 'owner' then raise exception 'Transfer ownership before leaving'; end if;
  elsif v_actor_role not in ('owner', 'admin') then
    raise exception 'Only group administrators can remove members';
  elsif v_target_role = 'owner' then
    raise exception 'The group owner cannot be removed';
  elsif v_actor_role = 'admin' and v_target_role = 'admin' then
    raise exception 'Only the owner can remove another administrator';
  end if;

  delete from public.conversation_members
  where conversation_id = p_conversation_id and user_id = p_user_id;
end;
$$;

create or replace function public.berries_chat_set_group_role(
  p_conversation_id uuid,
  p_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if p_role not in ('admin', 'member') then raise exception 'Role must be admin or member'; end if;
  if not exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id and user_id = v_actor and role = 'owner'
  ) then
    raise exception 'Only the group owner can change administrator roles';
  end if;

  update public.conversation_members
  set role = p_role
  where conversation_id = p_conversation_id and user_id = p_user_id and role <> 'owner';
end;
$$;

revoke all on function public.berries_chat_create_group(text, uuid[]) from public;
revoke all on function public.berries_chat_add_group_member(uuid, uuid) from public;
revoke all on function public.berries_chat_remove_group_member(uuid, uuid) from public;
revoke all on function public.berries_chat_set_group_role(uuid, uuid, text) from public;
grant execute on function public.berries_chat_create_group(text, uuid[]) to authenticated;
grant execute on function public.berries_chat_add_group_member(uuid, uuid) to authenticated;
grant execute on function public.berries_chat_remove_group_member(uuid, uuid) to authenticated;
grant execute on function public.berries_chat_set_group_role(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Multi-person calls and visible call participants
-- ---------------------------------------------------------------------------

alter table public.berries_chat_calls
  alter column callee_user_id drop not null,
  add column if not exists is_group boolean not null default false,
  add column if not exists title text;

create table if not exists public.berries_chat_call_participants (
  call_id uuid not null references public.berries_chat_calls(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  invited_by_user_id uuid references auth.users(id) on delete set null,
  status text not null default 'ringing',
  invited_at timestamptz not null default now(),
  answered_at timestamptz,
  left_at timestamptz,
  primary key (call_id, user_id),
  constraint berries_chat_call_participant_status_check
    check (status in ('ringing', 'accepted', 'declined', 'left', 'missed'))
);

insert into public.berries_chat_call_participants(call_id, user_id, invited_by_user_id, status, invited_at, answered_at, left_at)
select c.id, c.caller_user_id, c.caller_user_id,
       case when c.status in ('ended','cancelled','missed','declined') then 'left' else 'accepted' end,
       c.created_at, c.created_at, c.ended_at
from public.berries_chat_calls c
on conflict do nothing;

insert into public.berries_chat_call_participants(call_id, user_id, invited_by_user_id, status, invited_at, answered_at, left_at)
select c.id, c.callee_user_id, c.caller_user_id,
       case
         when c.status = 'ringing' then 'ringing'
         when c.status = 'accepted' then 'accepted'
         when c.status = 'declined' then 'declined'
         when c.status = 'missed' then 'missed'
         else 'left'
       end,
       c.created_at, c.answered_at, c.ended_at
from public.berries_chat_calls c
where c.callee_user_id is not null
on conflict do nothing;

create index if not exists berries_chat_call_participants_user_idx
  on public.berries_chat_call_participants(user_id, status, invited_at desc);
create index if not exists berries_chat_call_participants_call_idx
  on public.berries_chat_call_participants(call_id, status);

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
  v_member_ids uuid[];
  v_member_count integer;
  v_is_group boolean;
  v_title text;
  v_callee_id uuid;
  v_call public.berries_chat_calls%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_call_type not in ('audio', 'video') then raise exception 'Call type must be audio or video'; end if;

  select array_agg(cm.user_id order by cm.joined_at), count(*),
         coalesce(c.type in ('group','community'), false), c.title
  into v_member_ids, v_member_count, v_is_group, v_title
  from public.conversation_members cm
  join public.conversations c on c.id = cm.conversation_id
  where cm.conversation_id = p_conversation_id
  group by c.type, c.title;

  if v_member_ids is null or not (v_user_id = any(v_member_ids)) then
    raise exception 'You are not a member of this conversation';
  end if;
  if v_member_count < 2 then raise exception 'Add another participant before calling'; end if;

  select member_id into v_callee_id
  from unnest(v_member_ids) as member_id
  where member_id <> v_user_id
  limit 1;

  insert into public.berries_chat_calls(
    conversation_id, caller_user_id, callee_user_id, call_type, status,
    room_name, is_group, title, created_at, ringing_at, updated_at
  ) values (
    p_conversation_id, v_user_id,
    case when v_is_group or v_member_count > 2 then null else v_callee_id end,
    p_call_type, 'ringing', 'berries-chat-call-' || gen_random_uuid()::text,
    (v_is_group or v_member_count > 2), v_title, now(), now(), now()
  ) returning * into v_call;

  insert into public.berries_chat_call_participants(call_id, user_id, invited_by_user_id, status, invited_at, answered_at)
  select v_call.id, member_id, v_user_id,
         case when member_id = v_user_id then 'accepted' else 'ringing' end,
         now(), case when member_id = v_user_id then now() else null end
  from unnest(v_member_ids) as member_id;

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
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_action not in ('accept', 'decline') then raise exception 'Call action must be accept or decline'; end if;

  select * into v_call from public.berries_chat_calls where id = p_call_id for update;
  if not found then raise exception 'Call not found'; end if;
  if v_call.status not in ('ringing', 'accepted') then return next v_call; return; end if;

  if not exists (
    select 1 from public.berries_chat_call_participants
    where call_id = p_call_id and user_id = v_user_id
  ) then raise exception 'You were not invited to this call'; end if;

  if p_action = 'accept' then
    update public.berries_chat_call_participants
    set status = 'accepted', answered_at = coalesce(answered_at, now()), left_at = null
    where call_id = p_call_id and user_id = v_user_id;

    update public.berries_chat_calls
    set status = 'accepted', answered_at = coalesce(answered_at, now()), updated_at = now()
    where id = p_call_id returning * into v_call;
  else
    update public.berries_chat_call_participants
    set status = 'declined', left_at = now()
    where call_id = p_call_id and user_id = v_user_id;

    if not exists (
      select 1 from public.berries_chat_call_participants
      where call_id = p_call_id and status in ('ringing','accepted') and user_id <> v_call.caller_user_id
    ) then
      update public.berries_chat_calls
      set status = 'declined', ended_at = now(), ended_by_user_id = v_user_id, updated_at = now()
      where id = p_call_id returning * into v_call;
    end if;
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
  v_final text;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_outcome not in ('ended','cancelled','missed') then raise exception 'Invalid call outcome'; end if;

  select * into v_call from public.berries_chat_calls where id = p_call_id for update;
  if not found then raise exception 'Call not found'; end if;
  if not exists (
    select 1 from public.berries_chat_call_participants
    where call_id = p_call_id and user_id = v_user_id
  ) then raise exception 'You are not part of this call'; end if;

  if v_call.status in ('declined','cancelled','missed','ended') then return next v_call; return; end if;
  v_final := case when p_outcome = 'ended' and v_call.status = 'ringing' then 'cancelled' else p_outcome end;

  update public.berries_chat_calls
  set status = v_final,
      ended_at = now(),
      ended_by_user_id = v_user_id,
      duration_seconds = greatest(0, extract(epoch from (now() - coalesce(answered_at, created_at)))::integer),
      updated_at = now()
  where id = p_call_id returning * into v_call;

  update public.berries_chat_call_participants
  set status = case when v_final = 'missed' and status = 'ringing' then 'missed' else 'left' end,
      left_at = now()
  where call_id = p_call_id and status in ('ringing','accepted');

  return next v_call;
end;
$$;

create or replace function public.berries_chat_mark_call_missed(
  p_call_id uuid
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
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_call from public.berries_chat_calls where id = p_call_id for update;
  if not found then raise exception 'Call not found'; end if;

  update public.berries_chat_call_participants
  set status = 'missed', left_at = now()
  where call_id = p_call_id and user_id = v_user_id and status = 'ringing';

  if v_call.status = 'ringing' and not exists (
    select 1 from public.berries_chat_call_participants
    where call_id = p_call_id
      and user_id <> v_call.caller_user_id
      and status in ('ringing','accepted')
  ) then
    update public.berries_chat_calls
    set status = 'missed', ended_at = now(), updated_at = now()
    where id = p_call_id returning * into v_call;
  end if;

  return next v_call;
end;
$$;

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
  if not found or v_call.status not in ('ringing','accepted') then raise exception 'This call is no longer active'; end if;
  if not exists (
    select 1 from public.berries_chat_call_participants
    where call_id = p_call_id and user_id = v_actor and status = 'accepted'
  ) then raise exception 'Join the call before adding someone'; end if;
  if p_user_id = v_actor then return; end if;
  if not exists (
    select 1 from public.berries_chat_contacts c
    where c.owner_user_id = v_actor and c.contact_user_id = p_user_id
  ) and not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = v_call.conversation_id and cm.user_id = p_user_id
  ) then raise exception 'You can only add a Berries contact or group member'; end if;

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
      status = 'ringing', invited_at = now(), answered_at = null, left_at = null;

  update public.berries_chat_calls set is_group = true, status = 'accepted', title = coalesce(title, 'Berries group call'), updated_at = now()
  where id = p_call_id;
end;
$$;

-- Add a visible call-history message to the conversation. Hard deletes are used
-- for unsend-for-everyone, so this trigger never leaves a fake deleted marker.
create or replace function public.berries_chat_log_finished_call()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_body text;
begin
  if old.status is distinct from new.status and new.status in ('missed','declined','cancelled','ended') then
    v_body := case new.status
      when 'missed' then 'Missed ' || new.call_type || ' call'
      when 'declined' then 'Declined ' || new.call_type || ' call'
      when 'cancelled' then 'Cancelled ' || new.call_type || ' call'
      else new.call_type || ' call · ' || new.duration_seconds::text || ' sec'
    end;
    insert into public.messages(
      conversation_id, sender_id, sender_user_id, body, text,
      message_kind, message_type, type, call_id, created_at
    ) values (
      new.conversation_id, new.caller_user_id, new.caller_user_id, v_body, v_body,
      'call', 'call', 'call', new.id, coalesce(new.ended_at, now())
    ) on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists berries_chat_log_finished_call_trigger on public.berries_chat_calls;
create trigger berries_chat_log_finished_call_trigger
after update of status on public.berries_chat_calls
for each row execute function public.berries_chat_log_finished_call();

create or replace function public.berries_chat_is_call_participant(
  p_call_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.berries_chat_call_participants cp
    where cp.call_id = p_call_id and cp.user_id = p_user_id
  );
$$;

create or replace function public.berries_chat_is_group_member(
  p_conversation_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation_id and cm.user_id = p_user_id
  );
$$;

revoke all on function public.berries_chat_is_call_participant(uuid, uuid) from public;
revoke all on function public.berries_chat_is_group_member(uuid, uuid) from public;
grant execute on function public.berries_chat_is_call_participant(uuid, uuid) to authenticated;
grant execute on function public.berries_chat_is_group_member(uuid, uuid) to authenticated;

alter table public.berries_chat_call_participants enable row level security;

drop policy if exists berries_chat_calls_participant_select on public.berries_chat_calls;
create policy berries_chat_calls_participant_select
on public.berries_chat_calls for select
to authenticated
using (public.berries_chat_is_call_participant(id));

drop policy if exists berries_chat_call_participants_visible_select on public.berries_chat_call_participants;
create policy berries_chat_call_participants_visible_select
on public.berries_chat_call_participants for select
to authenticated
using (public.berries_chat_is_call_participant(call_id));

revoke all on public.berries_chat_call_participants from anon;
grant select on public.berries_chat_call_participants to authenticated;
revoke all on function public.berries_chat_start_call(uuid, text) from public;
revoke all on function public.berries_chat_respond_call(uuid, text) from public;
revoke all on function public.berries_chat_finish_call(uuid, text) from public;
revoke all on function public.berries_chat_mark_call_missed(uuid) from public;
revoke all on function public.berries_chat_add_call_participant(uuid, uuid) from public;
grant execute on function public.berries_chat_start_call(uuid, text) to authenticated;
grant execute on function public.berries_chat_respond_call(uuid, text) to authenticated;
grant execute on function public.berries_chat_finish_call(uuid, text) to authenticated;
grant execute on function public.berries_chat_mark_call_missed(uuid) to authenticated;
grant execute on function public.berries_chat_add_call_participant(uuid, uuid) to authenticated;

alter table public.berries_chat_call_participants replica identity full;
alter table public.berries_chat_calls replica identity full;

-- Ensure participants can see the membership list of groups they belong to.
alter table public.conversation_members enable row level security;
drop policy if exists berries_chat_members_visible_to_members on public.conversation_members;
create policy berries_chat_members_visible_to_members
on public.conversation_members for select
to authenticated
using (
  user_id = auth.uid()
  or public.berries_chat_is_group_member(conversation_id)
);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'berries_chat_call_participants'
    ) then
      alter publication supabase_realtime add table public.berries_chat_call_participants;
    end if;
  end if;
end
$$;

notify pgrst, 'reload schema';
commit;
