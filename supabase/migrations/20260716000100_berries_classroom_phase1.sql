-- Berries Classroom OS — Phase 1
-- Run after 20260701000006 and 20260701000026.

alter type whiteboard_action_type add value if not exists 'object.add';
alter type whiteboard_action_type add value if not exists 'object.update';
alter type whiteboard_action_type add value if not exists 'object.delete';
alter type whiteboard_action_type add value if not exists 'board.clear';
alter type whiteboard_action_type add value if not exists 'board.template';
alter type whiteboard_action_type add value if not exists 'board.camera';
alter type whiteboard_action_type add value if not exists 'history.undo';
alter type whiteboard_action_type add value if not exists 'history.redo';

alter table berries_teacher_classrooms
  add column if not exists board_locked boolean not null default false,
  add column if not exists engine_version text not null default '1.0.0';

alter table berries_teacher_classroom_participants
  add column if not exists display_name text,
  add column if not exists avatar_url text,
  add column if not exists activity text not null default 'active',
  add column if not exists reaction text,
  add column if not exists hand_raised_at timestamptz,
  add column if not exists last_seen_at timestamptz default now(),
  add column if not exists teacher_muted boolean not null default false,
  add column if not exists video_disabled boolean not null default false,
  add column if not exists bubble_layout jsonb not null default '{"x":12,"y":12,"width":112,"height":112,"minimized":false,"pinned":false}'::jsonb;

alter table berries_teacher_classroom_participants
  drop constraint if exists berries_teacher_classroom_participants_activity_check;
alter table berries_teacher_classroom_participants
  add constraint berries_teacher_classroom_participants_activity_check
  check (activity in ('joining','active','drawing','typing','idle','disconnected'));

alter table berries_teacher_classroom_participants
  drop constraint if exists berries_teacher_classroom_participants_reaction_check;
alter table berries_teacher_classroom_participants
  add constraint berries_teacher_classroom_participants_reaction_check
  check (reaction is null or reaction in ('raise-hand','thumbs-up','clap','heart','laugh'));

alter table berries_teacher_whiteboards
  add column if not exists template_key text not null default 'blank',
  add column if not exists snapshot_version integer not null default 1,
  add column if not exists snapshot_saved_at timestamptz;

alter table berries_teacher_whiteboard_actions
  add column if not exists client_action_id text;

update berries_teacher_whiteboard_actions
set client_action_id = id::text
where client_action_id is null;

alter table berries_teacher_whiteboard_actions
  alter column client_action_id set not null;

create unique index if not exists berries_teacher_whiteboard_actions_client_id_uq
  on berries_teacher_whiteboard_actions (whiteboard_id, client_action_id);
create index if not exists berries_teacher_whiteboard_actions_timeline_idx
  on berries_teacher_whiteboard_actions (whiteboard_id, created_at, id);
create index if not exists berries_teacher_participants_active_idx
  on berries_teacher_classroom_participants (classroom_id, left_at, hand_raised_at);

alter table berries_teacher_classroom_messages
  add column if not exists sender_name text;

create table if not exists berries_teacher_classroom_cursors (
  classroom_id uuid not null references berries_teacher_classrooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  x double precision not null default 0,
  y double precision not null default 0,
  color text not null default '#0f67ff',
  tool text not null default 'select',
  activity text not null default 'active',
  updated_at timestamptz not null default now(),
  primary key (classroom_id, user_id)
);

alter table berries_teacher_classroom_cursors enable row level security;

drop policy if exists "classroom members read cursors" on berries_teacher_classroom_cursors;
create policy "classroom members read cursors" on berries_teacher_classroom_cursors
for select using (is_teacher_classroom_member(classroom_id, auth.uid()));

drop policy if exists "classroom members write own cursor" on berries_teacher_classroom_cursors;
create policy "classroom members write own cursor" on berries_teacher_classroom_cursors
for all using (user_id = auth.uid() and is_teacher_classroom_member(classroom_id, auth.uid()))
with check (user_id = auth.uid() and is_teacher_classroom_member(classroom_id, auth.uid()));

create or replace function teacher_classroom_role(p_classroom_id uuid, p_user_id uuid default auth.uid())
returns participant_role language sql stable security definer set search_path = public, auth as $$
  select case
    when exists (
      select 1 from berries_teacher_classrooms c
      join berries_teacher_profiles p on p.id = c.teacher_id
      where c.id = p_classroom_id and p.user_id = p_user_id
    ) then 'teacher'::participant_role
    when exists (
      select 1 from berries_teacher_classrooms c
      join berries_teacher_lessons l on l.id = c.lesson_id
      where c.id = p_classroom_id and l.student_id = p_user_id
    ) then 'student'::participant_role
    else null
  end;
$$;

create or replace function get_teacher_classroom_phase1_context(p_classroom_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_role participant_role;
  v_row record;
  v_name text;
  v_avatar text;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_role := teacher_classroom_role(p_classroom_id, v_uid);
  if v_role is null then raise exception 'You are not a member of this classroom'; end if;

  select c.id, c.lesson_id, c.status, c.board_locked, c.video_enabled,
         l.subject, wb.id as whiteboard_id
  into v_row
  from berries_teacher_classrooms c
  join berries_teacher_lessons l on l.id = c.lesson_id
  join berries_teacher_whiteboards wb on wb.classroom_id = c.id
  where c.id = p_classroom_id;
  if not found then raise exception 'Classroom not found'; end if;

  select coalesce(cp.display_name, p.display_name, p.full_name,
                  u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1), 'Participant'),
         coalesce(cp.avatar_url, p.avatar_url, u.raw_user_meta_data->>'avatar_url')
  into v_name, v_avatar
  from auth.users u
  left join berries_teacher_classroom_participants cp
    on cp.classroom_id = p_classroom_id and cp.user_id = u.id
  left join berries_teacher_profiles p on p.user_id = u.id
  where u.id = v_uid;

  return jsonb_build_object(
    'classroomId', v_row.id,
    'lessonId', v_row.lesson_id,
    'lessonTitle', v_row.subject,
    'status', v_row.status,
    'whiteboardId', v_row.whiteboard_id,
    'boardLocked', v_row.board_locked,
    'videoEnabled', v_row.video_enabled,
    'identity', jsonb_build_object(
      'userId', v_uid,
      'displayName', coalesce(v_name, 'Participant'),
      'avatarUrl', v_avatar,
      'role', v_role
    )
  );
end;
$$;

create or replace function join_teacher_classroom_phase1(
  p_classroom_id uuid,
  p_display_name text,
  p_avatar_url text default null
)
returns berries_teacher_classroom_participants
language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_role participant_role;
  v_participant berries_teacher_classroom_participants%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_role := teacher_classroom_role(p_classroom_id, v_uid);
  if v_role is null then raise exception 'You are not allowed to join this classroom'; end if;

  insert into berries_teacher_classroom_participants (
    classroom_id, user_id, role, display_name, avatar_url, can_draw, can_speak,
    joined_at, left_at, activity, last_seen_at
  ) values (
    p_classroom_id, v_uid, v_role, left(coalesce(nullif(btrim(p_display_name), ''), 'Participant'), 120),
    p_avatar_url, v_role = 'teacher', true, now(), null, 'active', now()
  )
  on conflict (classroom_id, user_id) do update set
    role = excluded.role,
    display_name = excluded.display_name,
    avatar_url = coalesce(excluded.avatar_url, berries_teacher_classroom_participants.avatar_url),
    can_draw = case when excluded.role = 'teacher' then true else berries_teacher_classroom_participants.can_draw end,
    joined_at = now(), left_at = null, activity = 'active', last_seen_at = now()
  returning * into v_participant;
  return v_participant;
end;
$$;

create or replace function leave_teacher_classroom_phase1(p_classroom_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  update berries_teacher_classroom_participants
  set left_at = now(), activity = 'disconnected', camera_on = false, mic_on = false, last_seen_at = now()
  where classroom_id = p_classroom_id and user_id = auth.uid();
end;
$$;

create or replace function update_my_teacher_classroom_presence(p_classroom_id uuid, p_activity text)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if p_activity not in ('joining','active','drawing','typing','idle','disconnected') then raise exception 'Invalid classroom activity'; end if;
  update berries_teacher_classroom_participants
  set activity = p_activity, last_seen_at = now(),
      left_at = case when p_activity = 'disconnected' then now() else null end
  where classroom_id = p_classroom_id and user_id = auth.uid();
  if not found then raise exception 'Join the classroom first'; end if;
end;
$$;

create or replace function update_my_teacher_classroom_media(
  p_classroom_id uuid, p_camera_on boolean, p_mic_on boolean
)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  update berries_teacher_classroom_participants
  set camera_on = p_camera_on and not video_disabled,
      mic_on = p_mic_on and can_speak and not teacher_muted,
      last_seen_at = now()
  where classroom_id = p_classroom_id and user_id = auth.uid() and left_at is null;
  if not found then raise exception 'Join the classroom first'; end if;
end;
$$;

create or replace function set_my_teacher_classroom_reaction(p_classroom_id uuid, p_reaction text)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if p_reaction is not null and p_reaction not in ('raise-hand','thumbs-up','clap','heart','laugh') then raise exception 'Invalid reaction'; end if;
  update berries_teacher_classroom_participants
  set reaction = p_reaction, last_seen_at = now()
  where classroom_id = p_classroom_id and user_id = auth.uid() and left_at is null;
  if not found then raise exception 'Join the classroom first'; end if;
end;
$$;

create or replace function set_my_teacher_classroom_hand(p_classroom_id uuid, p_raised boolean)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  update berries_teacher_classroom_participants
  set hand_raised_at = case when p_raised then coalesce(hand_raised_at, now()) else null end,
      reaction = case when p_raised then 'raise-hand' else case when reaction = 'raise-hand' then null else reaction end end,
      last_seen_at = now()
  where classroom_id = p_classroom_id and user_id = auth.uid() and left_at is null;
  if not found then raise exception 'Join the classroom first'; end if;
end;
$$;

create or replace function save_teacher_participant_layout(
  p_classroom_id uuid, p_participant_id uuid, p_layout jsonb
)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_target_user uuid;
begin
  select user_id into v_target_user from berries_teacher_classroom_participants
  where id = p_participant_id and classroom_id = p_classroom_id;
  if not found then raise exception 'Participant not found'; end if;
  if v_target_user <> auth.uid() and not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then
    raise exception 'Only the teacher can arrange another participant';
  end if;
  if jsonb_typeof(p_layout) <> 'object' then raise exception 'Invalid participant layout'; end if;
  update berries_teacher_classroom_participants set bubble_layout = p_layout
  where id = p_participant_id and classroom_id = p_classroom_id;
end;
$$;

create or replace function manage_teacher_classroom_participant(
  p_classroom_id uuid,
  p_participant_id uuid,
  p_can_draw boolean default null,
  p_can_speak boolean default null,
  p_teacher_muted boolean default null,
  p_video_disabled boolean default null
)
returns berries_teacher_classroom_participants
language plpgsql security definer set search_path = public, auth as $$
declare v_participant berries_teacher_classroom_participants%rowtype;
begin
  if not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then raise exception 'Only the teacher can manage the classroom'; end if;
  update berries_teacher_classroom_participants
  set can_draw = coalesce(p_can_draw, can_draw),
      can_speak = coalesce(p_can_speak, can_speak),
      teacher_muted = coalesce(p_teacher_muted, teacher_muted),
      video_disabled = coalesce(p_video_disabled, video_disabled),
      mic_on = case when coalesce(p_teacher_muted, teacher_muted) or not coalesce(p_can_speak, can_speak) then false else mic_on end,
      camera_on = case when coalesce(p_video_disabled, video_disabled) then false else camera_on end,
      hand_raised_at = case when coalesce(p_can_speak, can_speak) then hand_raised_at else null end
  where id = p_participant_id and classroom_id = p_classroom_id and role <> 'teacher'
  returning * into v_participant;
  if not found then raise exception 'Student participant not found'; end if;
  return v_participant;
end;
$$;

create or replace function mute_all_teacher_classroom_students(p_classroom_id uuid, p_muted boolean)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then raise exception 'Only the teacher can mute the class'; end if;
  update berries_teacher_classroom_participants
  set teacher_muted = p_muted, mic_on = case when p_muted then false else mic_on end
  where classroom_id = p_classroom_id and role <> 'teacher' and left_at is null;
end;
$$;

create or replace function set_teacher_classroom_board_locked(p_classroom_id uuid, p_locked boolean)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then raise exception 'Only the teacher can lock the board'; end if;
  update berries_teacher_classrooms set board_locked = p_locked, updated_at = now() where id = p_classroom_id;
end;
$$;

create or replace function remove_teacher_classroom_participant(p_classroom_id uuid, p_participant_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then raise exception 'Only the teacher can remove a participant'; end if;
  update berries_teacher_classroom_participants
  set left_at = now(), activity = 'disconnected', camera_on = false, mic_on = false
  where id = p_participant_id and classroom_id = p_classroom_id and role <> 'teacher';
  if not found then raise exception 'Student participant not found'; end if;
end;
$$;

create or replace function lower_teacher_classroom_hand(p_classroom_id uuid, p_participant_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then raise exception 'Only the teacher can lower another hand'; end if;
  update berries_teacher_classroom_participants
  set hand_raised_at = null, reaction = case when reaction = 'raise-hand' then null else reaction end
  where id = p_participant_id and classroom_id = p_classroom_id;
  if not found then raise exception 'Participant not found'; end if;
end;
$$;

create or replace function can_write_teacher_whiteboard(p_whiteboard_id uuid, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1
    from berries_teacher_whiteboards wb
    join berries_teacher_classrooms c on c.id = wb.classroom_id
    join berries_teacher_classroom_participants cp on cp.classroom_id = wb.classroom_id
    where wb.id = p_whiteboard_id and cp.user_id = p_user_id and cp.left_at is null
      and (cp.role = 'teacher' or (cp.can_draw and not c.board_locked))
  );
$$;

create or replace function save_teacher_whiteboard_snapshot(p_whiteboard_id uuid, p_snapshot jsonb)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_classroom_id uuid;
begin
  select classroom_id into v_classroom_id from berries_teacher_whiteboards where id = p_whiteboard_id;
  if not found then raise exception 'Whiteboard not found'; end if;
  if not is_teacher_classroom_teacher(v_classroom_id, auth.uid()) then raise exception 'Only the teacher can save the shared snapshot'; end if;
  if coalesce((p_snapshot->>'version')::integer, 0) <> 1 or jsonb_typeof(p_snapshot->'objects') <> 'array' then
    raise exception 'Invalid whiteboard snapshot';
  end if;
  update berries_teacher_whiteboards
  set snapshot = p_snapshot,
      template_key = coalesce(p_snapshot->>'template', template_key),
      snapshot_version = 1,
      snapshot_saved_at = now(),
      updated_at = now()
  where id = p_whiteboard_id;
end;
$$;

create or replace function validate_teacher_whiteboard_phase1_action()
returns trigger language plpgsql security definer set search_path = public, auth as $$
declare v_classroom_id uuid;
begin
  if new.user_id <> auth.uid() then raise exception 'Whiteboard action user mismatch'; end if;
  if not can_write_teacher_whiteboard(new.whiteboard_id, auth.uid()) then raise exception 'You do not have permission to write on this board'; end if;
  select classroom_id into v_classroom_id from berries_teacher_whiteboards where id = new.whiteboard_id;
  if new.action_type::text in ('board.clear','board.template')
     and not is_teacher_classroom_teacher(v_classroom_id, auth.uid()) then
    raise exception 'Only the teacher can clear the board or change its template';
  end if;
  if new.action_type::text in ('history.undo','history.redo')
     and coalesce(new.payload->>'scope','mine') = 'classroom'
     and not is_teacher_classroom_teacher(v_classroom_id, auth.uid()) then
    raise exception 'Only the teacher can change whole-class history';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validate_teacher_whiteboard_phase1_action on berries_teacher_whiteboard_actions;
create trigger trg_validate_teacher_whiteboard_phase1_action
before insert on berries_teacher_whiteboard_actions
for each row execute function validate_teacher_whiteboard_phase1_action();

drop policy if exists "participants can add permitted whiteboard actions" on berries_teacher_whiteboard_actions;
create policy "phase1 participants add permitted whiteboard actions" on berries_teacher_whiteboard_actions
for insert with check (user_id = auth.uid() and can_write_teacher_whiteboard(whiteboard_id, auth.uid()));

drop policy if exists "classroom members send chat" on berries_teacher_classroom_messages;
create policy "classroom members send named chat" on berries_teacher_classroom_messages
for insert with check (
  sender_id = auth.uid()
  and length(coalesce(message, '')) between 1 and 4000
  and is_teacher_classroom_member(classroom_id, auth.uid())
);

alter table berries_teacher_classroom_participants replica identity full;
alter table berries_teacher_classrooms replica identity full;
alter table berries_teacher_whiteboard_actions replica identity full;
alter table berries_teacher_classroom_messages replica identity full;

do $$ begin
  alter publication supabase_realtime add table berries_teacher_classroom_cursors;
exception when duplicate_object then null; end $$;

revoke all on function teacher_classroom_role(uuid, uuid) from public;
revoke all on function get_teacher_classroom_phase1_context(uuid) from public;
revoke all on function join_teacher_classroom_phase1(uuid, text, text) from public;
revoke all on function leave_teacher_classroom_phase1(uuid) from public;
revoke all on function update_my_teacher_classroom_presence(uuid, text) from public;
revoke all on function update_my_teacher_classroom_media(uuid, boolean, boolean) from public;
revoke all on function set_my_teacher_classroom_reaction(uuid, text) from public;
revoke all on function set_my_teacher_classroom_hand(uuid, boolean) from public;
revoke all on function save_teacher_participant_layout(uuid, uuid, jsonb) from public;
revoke all on function manage_teacher_classroom_participant(uuid, uuid, boolean, boolean, boolean, boolean) from public;
revoke all on function mute_all_teacher_classroom_students(uuid, boolean) from public;
revoke all on function set_teacher_classroom_board_locked(uuid, boolean) from public;
revoke all on function remove_teacher_classroom_participant(uuid, uuid) from public;
revoke all on function lower_teacher_classroom_hand(uuid, uuid) from public;
revoke all on function save_teacher_whiteboard_snapshot(uuid, jsonb) from public;

grant execute on function teacher_classroom_role(uuid, uuid) to authenticated;
grant execute on function get_teacher_classroom_phase1_context(uuid) to authenticated;
grant execute on function join_teacher_classroom_phase1(uuid, text, text) to authenticated;
grant execute on function leave_teacher_classroom_phase1(uuid) to authenticated;
grant execute on function update_my_teacher_classroom_presence(uuid, text) to authenticated;
grant execute on function update_my_teacher_classroom_media(uuid, boolean, boolean) to authenticated;
grant execute on function set_my_teacher_classroom_reaction(uuid, text) to authenticated;
grant execute on function set_my_teacher_classroom_hand(uuid, boolean) to authenticated;
grant execute on function save_teacher_participant_layout(uuid, uuid, jsonb) to authenticated;
grant execute on function manage_teacher_classroom_participant(uuid, uuid, boolean, boolean, boolean, boolean) to authenticated;
grant execute on function mute_all_teacher_classroom_students(uuid, boolean) to authenticated;
grant execute on function set_teacher_classroom_board_locked(uuid, boolean) to authenticated;
grant execute on function remove_teacher_classroom_participant(uuid, uuid) to authenticated;
grant execute on function lower_teacher_classroom_hand(uuid, uuid) to authenticated;
grant execute on function save_teacher_whiteboard_snapshot(uuid, jsonb) to authenticated;
