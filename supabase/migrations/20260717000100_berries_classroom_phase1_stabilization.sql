-- Berries Classroom OS Phase 1 stabilization
-- Run after 20260716000100_berries_classroom_phase1.sql and the previously supplied request/RLS hotfixes.

begin;

-- A single secure write gateway makes every final vector action durable before it
-- is announced to the other devices. The function derives the author from auth.uid().
create or replace function append_teacher_whiteboard_action(
  p_whiteboard_id uuid,
  p_client_action_id text,
  p_action_type text,
  p_payload jsonb default '{}'::jsonb,
  p_created_at timestamptz default now()
)
returns berries_teacher_whiteboard_actions
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_action berries_teacher_whiteboard_actions%rowtype;
  v_classroom_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if nullif(trim(p_client_action_id), '') is null then raise exception 'Action id is required'; end if;

  select classroom_id into v_classroom_id
  from berries_teacher_whiteboards
  where id = p_whiteboard_id;
  if not found then raise exception 'Whiteboard not found'; end if;

  if not can_write_teacher_whiteboard(p_whiteboard_id, auth.uid()) then
    raise exception 'You do not have permission to write on this board';
  end if;
  if p_action_type in ('board.clear', 'board.template')
     and not is_teacher_classroom_teacher(v_classroom_id, auth.uid()) then
    raise exception 'Only the teacher can clear the board or change its template';
  end if;
  if p_action_type in ('history.undo', 'history.redo')
     and coalesce(p_payload->>'scope', 'mine') = 'classroom'
     and not is_teacher_classroom_teacher(v_classroom_id, auth.uid()) then
    raise exception 'Only the teacher can change whole-class history';
  end if;

  insert into berries_teacher_whiteboard_actions (
    whiteboard_id, client_action_id, user_id, action_type, payload, created_at
  ) values (
    p_whiteboard_id, p_client_action_id, auth.uid(), p_action_type::whiteboard_action_type,
    coalesce(p_payload, '{}'::jsonb), coalesce(p_created_at, now())
  )
  on conflict (whiteboard_id, client_action_id) do nothing
  returning * into v_action;

  if v_action.id is null then
    select * into v_action
    from berries_teacher_whiteboard_actions
    where whiteboard_id = p_whiteboard_id and client_action_id = p_client_action_id;
  end if;
  return v_action;
end;
$$;

revoke all on function append_teacher_whiteboard_action(uuid, text, text, jsonb, timestamptz) from public;
grant execute on function append_teacher_whiteboard_action(uuid, text, text, jsonb, timestamptz) to authenticated;

-- Reviews are submitted through a server-derived lesson/student/teacher tuple.
-- This fixes the client insert RLS failure and prevents forged teacher/student ids.
create or replace function submit_teacher_lesson_review(
  p_lesson_id uuid,
  p_rating integer,
  p_comment text default null
)
returns berries_teacher_reviews
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_lesson berries_teacher_lessons%rowtype;
  v_review berries_teacher_reviews%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_rating < 1 or p_rating > 5 then raise exception 'Rating must be between 1 and 5'; end if;

  select * into v_lesson from berries_teacher_lessons where id = p_lesson_id;
  if not found then raise exception 'Lesson not found'; end if;
  if v_lesson.student_id <> auth.uid() then raise exception 'Only this lesson student can submit a review'; end if;
  if v_lesson.status::text <> 'completed' then raise exception 'The lesson must be completed before it can be reviewed'; end if;

  insert into berries_teacher_reviews (lesson_id, student_id, teacher_id, rating, comment)
  values (v_lesson.id, auth.uid(), v_lesson.teacher_id, p_rating, nullif(trim(p_comment), ''))
  on conflict (lesson_id, student_id) do update
    set rating = excluded.rating, comment = excluded.comment
  returning * into v_review;

  return v_review;
end;
$$;

revoke all on function submit_teacher_lesson_review(uuid, integer, text) from public;
grant execute on function submit_teacher_lesson_review(uuid, integer, text) to authenticated;

-- Ensure the tables needed by the shared classroom remain in Supabase Realtime.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'berries_teacher_whiteboard_actions') then
    alter publication supabase_realtime add table berries_teacher_whiteboard_actions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'berries_teacher_classroom_participants') then
    alter publication supabase_realtime add table berries_teacher_classroom_participants;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'berries_teacher_classrooms') then
    alter publication supabase_realtime add table berries_teacher_classrooms;
  end if;
end $$;

commit;
