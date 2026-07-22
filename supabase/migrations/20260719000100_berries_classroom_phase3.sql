-- Berries Classroom OS Phase 3: Live Teaching reliability
-- Run after 20260718000100_berries_classroom_phase2.sql.
begin;

create table if not exists berries_teacher_classroom_attendance (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references berries_teacher_classrooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  last_seen_at timestamptz not null default now(),
  connection_count integer not null default 1,
  total_seconds integer not null default 0
);
create index if not exists berries_classroom_attendance_lookup on berries_teacher_classroom_attendance(classroom_id, user_id, joined_at desc);
alter table berries_teacher_classroom_attendance enable row level security;

drop policy if exists "classroom members view attendance" on berries_teacher_classroom_attendance;
create policy "classroom members view attendance" on berries_teacher_classroom_attendance for select to authenticated
using (is_teacher_classroom_member(classroom_id, auth.uid()));

create or replace function record_teacher_classroom_attendance_phase3(p_classroom_id uuid, p_event text)
returns berries_teacher_classroom_attendance language plpgsql security definer set search_path=public,auth as $$
declare v_row berries_teacher_classroom_attendance%rowtype;
begin
  if auth.uid() is null or not is_teacher_classroom_member(p_classroom_id, auth.uid()) then raise exception 'Classroom access denied'; end if;
  select * into v_row from berries_teacher_classroom_attendance
   where classroom_id=p_classroom_id and user_id=auth.uid() and left_at is null order by joined_at desc limit 1;
  if p_event in ('join','reconnect','heartbeat') then
    if v_row.id is null then
      insert into berries_teacher_classroom_attendance(classroom_id,user_id) values(p_classroom_id,auth.uid()) returning * into v_row;
    else
      update berries_teacher_classroom_attendance set last_seen_at=now(), connection_count=connection_count + case when p_event='reconnect' then 1 else 0 end where id=v_row.id returning * into v_row;
    end if;
  elsif p_event='leave' and v_row.id is not null then
    update berries_teacher_classroom_attendance set left_at=now(), last_seen_at=now(), total_seconds=greatest(0,extract(epoch from (now()-joined_at))::integer) where id=v_row.id returning * into v_row;
  else raise exception 'Unsupported attendance event'; end if;
  return v_row;
end $$;

create or replace function get_teacher_classroom_messages_phase3(p_classroom_id uuid)
returns setof berries_teacher_classroom_messages language sql stable security definer set search_path=public,auth as $$
  select m.* from berries_teacher_classroom_messages m
  where m.classroom_id=p_classroom_id and is_teacher_classroom_member(p_classroom_id,auth.uid())
  order by m.created_at asc limit 1000;
$$;

create or replace function get_teacher_whiteboard_state_phase3(p_whiteboard_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public,auth as $$
declare v_board berries_teacher_whiteboards%rowtype; v_actions jsonb;
begin
  select * into v_board from berries_teacher_whiteboards where id=p_whiteboard_id;
  if v_board.id is null or not is_teacher_classroom_member(v_board.classroom_id,auth.uid()) then raise exception 'Whiteboard access denied'; end if;
  select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at),'[]'::jsonb) into v_actions
  from berries_teacher_whiteboard_actions a where a.whiteboard_id=p_whiteboard_id
    and (v_board.snapshot->>'actionCursor' is null or a.created_at > (v_board.snapshot->>'actionCursor')::timestamptz);
  return jsonb_build_object('snapshot',v_board.snapshot,'actions',v_actions);
end $$;

revoke all on function record_teacher_classroom_attendance_phase3(uuid,text) from public;
revoke all on function get_teacher_classroom_messages_phase3(uuid) from public;
revoke all on function get_teacher_whiteboard_state_phase3(uuid) from public;
grant execute on function record_teacher_classroom_attendance_phase3(uuid,text) to authenticated;
grant execute on function get_teacher_classroom_messages_phase3(uuid) to authenticated;
grant execute on function get_teacher_whiteboard_state_phase3(uuid) to authenticated;

alter table berries_teacher_whiteboard_actions replica identity full;
alter table berries_teacher_classroom_participants replica identity full;
alter table berries_teacher_classroom_messages replica identity full;
alter table berries_teacher_classroom_material_shares replica identity full;
alter table berries_teacher_classroom_presentations replica identity full;

do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_whiteboard_actions') then alter publication supabase_realtime add table berries_teacher_whiteboard_actions; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_classroom_participants') then alter publication supabase_realtime add table berries_teacher_classroom_participants; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_classroom_messages') then alter publication supabase_realtime add table berries_teacher_classroom_messages; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_classroom_material_shares') then alter publication supabase_realtime add table berries_teacher_classroom_material_shares; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_classroom_presentations') then alter publication supabase_realtime add table berries_teacher_classroom_presentations; end if;
end $$;
commit;
