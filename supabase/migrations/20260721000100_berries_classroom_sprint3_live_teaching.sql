-- Berries Private Teacher — Sprint 3 (Modules 1–4) — corrected migration
-- Live synchronization, teacher-follow state, durable classroom resources,
-- attendance heartbeat support and Connected Display recovery.
-- Run after the Sprint 1 and Sprint 2 classroom migrations.

begin;

-- Keep the table creation deliberately simple. Constraints are added separately
-- so the script is safe to paste into the Supabase SQL editor.
create table if not exists public.berries_teacher_classroom_live_state (
  classroom_id uuid primary key references public.berries_teacher_classrooms(id) on delete cascade
);

alter table public.berries_teacher_classroom_live_state
  add column if not exists layout_mode text not null default 'board',
  add column if not exists force_follow_teacher boolean not null default false,
  add column if not exists focus_participant_id uuid,
  add column if not exists resource_state jsonb not null default '{"layers":[],"updatedBy":"","updatedAt":"1970-01-01T00:00:00.000Z"}'::jsonb,
  add column if not exists revision bigint not null default 0,
  add column if not exists updated_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

alter table public.berries_teacher_classroom_live_state
  drop constraint if exists berries_teacher_classroom_live_state_layout_mode_check;

alter table public.berries_teacher_classroom_live_state
  add constraint berries_teacher_classroom_live_state_layout_mode_check
  check (layout_mode = any (array['board','floating','split','video','presentation','document','gallery','focus']::text[]));

alter table public.berries_teacher_classroom_live_state enable row level security;

drop policy if exists "classroom members read sprint3 live state" on public.berries_teacher_classroom_live_state;
create policy "classroom members read sprint3 live state"
on public.berries_teacher_classroom_live_state for select to authenticated
using (public.is_teacher_classroom_member(classroom_id, auth.uid()));

drop policy if exists "teacher manages sprint3 live state" on public.berries_teacher_classroom_live_state;
create policy "teacher manages sprint3 live state"
on public.berries_teacher_classroom_live_state for all to authenticated
using (public.is_teacher_classroom_teacher(classroom_id, auth.uid()))
with check (public.is_teacher_classroom_teacher(classroom_id, auth.uid()) and updated_by = auth.uid());

create or replace function public.get_teacher_classroom_live_state_sprint3(p_classroom_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_row public.berries_teacher_classroom_live_state%rowtype;
begin
  if auth.uid() is null or not public.is_teacher_classroom_member(p_classroom_id, auth.uid()) then
    raise exception 'Classroom access denied';
  end if;

  select * into v_row
  from public.berries_teacher_classroom_live_state
  where classroom_id = p_classroom_id;

  if v_row.classroom_id is null then
    return jsonb_build_object(
      'classroom_id', p_classroom_id,
      'layout_mode', 'board',
      'force_follow_teacher', false,
      'focus_participant_id', null,
      'resource_state', jsonb_build_object('layers', '[]'::jsonb, 'updatedBy', '', 'updatedAt', '1970-01-01T00:00:00.000Z'),
      'revision', 0,
      'updated_by', null,
      'updated_at', now()
    );
  end if;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.save_teacher_classroom_live_state_sprint3(
  p_classroom_id uuid,
  p_layout_mode text,
  p_force_follow_teacher boolean,
  p_focus_participant_id uuid,
  p_resource_state jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_row public.berries_teacher_classroom_live_state%rowtype;
  v_layout text := coalesce(nullif(btrim(p_layout_mode), ''), 'board');
begin
  if auth.uid() is null or not public.is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then
    raise exception 'Only the lesson teacher can change the shared classroom view';
  end if;

  if not (v_layout = any (array['board','floating','split','video','presentation','document','gallery','focus']::text[])) then
    raise exception 'Unsupported classroom layout';
  end if;

  insert into public.berries_teacher_classroom_live_state as current_state (
    classroom_id,
    layout_mode,
    force_follow_teacher,
    focus_participant_id,
    resource_state,
    revision,
    updated_by,
    updated_at
  ) values (
    p_classroom_id,
    v_layout,
    coalesce(p_force_follow_teacher, false),
    p_focus_participant_id,
    coalesce(p_resource_state, '{"layers":[]}'::jsonb),
    1,
    auth.uid(),
    now()
  )
  on conflict (classroom_id) do update set
    layout_mode = excluded.layout_mode,
    force_follow_teacher = excluded.force_follow_teacher,
    focus_participant_id = excluded.focus_participant_id,
    resource_state = excluded.resource_state,
    revision = current_state.revision + 1,
    updated_by = auth.uid(),
    updated_at = now()
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.get_teacher_classroom_attendance_sprint3(p_classroom_id uuid)
returns table (
  user_id uuid,
  joined_at timestamptz,
  left_at timestamptz,
  last_seen_at timestamptz,
  connection_count integer,
  total_seconds integer,
  currently_present boolean
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null or not public.is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then
    raise exception 'Only the lesson teacher can view classroom attendance';
  end if;

  return query
  select
    a.user_id,
    a.joined_at,
    a.left_at,
    a.last_seen_at,
    a.connection_count,
    case
      when a.left_at is null then greatest(a.total_seconds, extract(epoch from (now() - a.joined_at))::integer)
      else a.total_seconds
    end,
    a.left_at is null and a.last_seen_at > now() - interval '90 seconds'
  from public.berries_teacher_classroom_attendance a
  where a.classroom_id = p_classroom_id
  order by a.joined_at asc;
end;
$$;

create or replace function public.get_teacher_classroom_display_state_phase3(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_session public.berries_teacher_classroom_display_sessions%rowtype;
  v_board public.berries_teacher_whiteboards%rowtype;
  v_title text;
  v_actions jsonb;
  v_live jsonb;
  v_presentation jsonb;
begin
  select * into v_session
  from public.berries_teacher_classroom_display_sessions
  where code = btrim(p_code) and active and expires_at > now()
  order by created_at desc
  limit 1;

  if v_session.id is null then
    return jsonb_build_object('active', false);
  end if;

  select * into v_board
  from public.berries_teacher_whiteboards
  where classroom_id = v_session.classroom_id
  order by created_at asc
  limit 1;

  select coalesce(l.subject, 'Live lesson') into v_title
  from public.berries_teacher_classrooms c
  join public.berries_teacher_lessons l on l.id = c.lesson_id
  where c.id = v_session.classroom_id;

  select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at), '[]'::jsonb) into v_actions
  from public.berries_teacher_whiteboard_actions a
  where a.whiteboard_id = v_board.id
    and (
      not (coalesce(v_board.snapshot, '{}'::jsonb) ? 'actionCursor')
      or nullif(v_board.snapshot->>'actionCursor', '') is null
      or a.created_at > (v_board.snapshot->>'actionCursor')::timestamptz
    );

  select to_jsonb(s) into v_live
  from public.berries_teacher_classroom_live_state s
  where s.classroom_id = v_session.classroom_id;

  select to_jsonb(p) into v_presentation
  from public.berries_teacher_classroom_presentations p
  where p.classroom_id = v_session.classroom_id;

  return jsonb_build_object(
    'active', true,
    'lessonTitle', v_title,
    'snapshot', case when coalesce(v_board.snapshot, '{}'::jsonb) ? 'version' then v_board.snapshot else null end,
    'actions', v_actions,
    'liveState', coalesce(v_live, jsonb_build_object(
      'classroom_id', v_session.classroom_id,
      'layout_mode', 'board',
      'force_follow_teacher', false,
      'resource_state', jsonb_build_object('layers', '[]'::jsonb),
      'revision', 0
    )),
    'presentation', v_presentation,
    'expiresAt', v_session.expires_at
  );
end;
$$;

revoke all on table public.berries_teacher_classroom_live_state from anon, authenticated;
grant select on table public.berries_teacher_classroom_live_state to authenticated;

revoke all on function public.get_teacher_classroom_live_state_sprint3(uuid) from public;
revoke all on function public.save_teacher_classroom_live_state_sprint3(uuid,text,boolean,uuid,jsonb) from public;
revoke all on function public.get_teacher_classroom_attendance_sprint3(uuid) from public;
grant execute on function public.get_teacher_classroom_live_state_sprint3(uuid) to authenticated;
grant execute on function public.save_teacher_classroom_live_state_sprint3(uuid,text,boolean,uuid,jsonb) to authenticated;
grant execute on function public.get_teacher_classroom_attendance_sprint3(uuid) to authenticated;

alter table public.berries_teacher_classroom_live_state replica identity full;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'berries_teacher_classroom_live_state'
  ) then
    alter publication supabase_realtime add table public.berries_teacher_classroom_live_state;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
