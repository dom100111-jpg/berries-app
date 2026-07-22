-- Berries Classroom Phase 2 stabilization
-- Run after 20260718000100_berries_classroom_phase2.sql.

create or replace function get_teacher_classroom_messages_phase2(p_classroom_id uuid)
returns setof berries_teacher_classroom_messages
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or not is_teacher_classroom_member(p_classroom_id, auth.uid()) then
    raise exception 'Classroom access denied';
  end if;
  return query
    select m.* from berries_teacher_classroom_messages m
    where m.classroom_id = p_classroom_id
    order by m.created_at asc
    limit 500;
end;
$$;

create or replace function get_teacher_whiteboard_state_phase2(p_whiteboard_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_classroom_id uuid;
  v_snapshot jsonb;
  v_cursor timestamptz;
  v_actions jsonb;
begin
  select wb.classroom_id, wb.snapshot into v_classroom_id, v_snapshot
  from berries_teacher_whiteboards wb where wb.id = p_whiteboard_id;
  if v_classroom_id is null or auth.uid() is null or not is_teacher_classroom_member(v_classroom_id, auth.uid()) then
    raise exception 'Whiteboard access denied';
  end if;
  begin
    v_cursor := nullif(v_snapshot->>'actionCursor', '')::timestamptz;
  exception when others then
    v_cursor := null;
  end;
  select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at, a.id), '[]'::jsonb)
  into v_actions
  from berries_teacher_whiteboard_actions a
  where a.whiteboard_id = p_whiteboard_id
    and (v_cursor is null or a.created_at > v_cursor);
  return jsonb_build_object('snapshot', v_snapshot, 'actions', v_actions);
end;
$$;

revoke all on function get_teacher_classroom_messages_phase2(uuid) from public;
revoke all on function get_teacher_whiteboard_state_phase2(uuid) from public;
grant execute on function get_teacher_classroom_messages_phase2(uuid) to authenticated;
grant execute on function get_teacher_whiteboard_state_phase2(uuid) to authenticated;

alter table berries_teacher_classroom_messages replica identity full;
alter table berries_teacher_whiteboard_actions replica identity full;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_classroom_messages') then
    alter publication supabase_realtime add table berries_teacher_classroom_messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_whiteboard_actions') then
    alter publication supabase_realtime add table berries_teacher_whiteboard_actions;
  end if;
end $$;

notify pgrst, 'reload schema';
