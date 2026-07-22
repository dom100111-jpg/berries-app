-- Berries Private Teacher — Sprint 4 (Modules 1–4)
-- AI lesson builder, classroom content, live teaching assistance, and
-- teacher-reviewed grading/feedback history.
-- Run after the corrected Sprint 3 migration.

begin;

create table if not exists public.berries_teacher_classroom_ai_generations (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.berries_teacher_classrooms(id) on delete cascade,
  lesson_id uuid references public.berries_teacher_lessons(id) on delete set null,
  teacher_user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  title text not null,
  request jsonb not null default '{}'::jsonb,
  output_text text not null,
  model text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.berries_teacher_classroom_ai_generations
  drop constraint if exists berries_teacher_classroom_ai_generations_action_check;

alter table public.berries_teacher_classroom_ai_generations
  add constraint berries_teacher_classroom_ai_generations_action_check
  check (action = any (array[
    'lesson_plan','worksheet','quiz','reading_activity',
    'explain','simplify','translate',
    'feedback','grade_support','parent_feedback'
  ]::text[]));

create index if not exists berries_teacher_classroom_ai_history_idx
  on public.berries_teacher_classroom_ai_generations (classroom_id, teacher_user_id, created_at desc);

alter table public.berries_teacher_classroom_ai_generations enable row level security;

drop policy if exists "teacher reads own classroom ai history" on public.berries_teacher_classroom_ai_generations;
create policy "teacher reads own classroom ai history"
on public.berries_teacher_classroom_ai_generations
for select to authenticated
using (
  teacher_user_id = auth.uid()
  and public.is_teacher_classroom_teacher(classroom_id, auth.uid())
);

drop policy if exists "teacher creates own classroom ai history" on public.berries_teacher_classroom_ai_generations;
create policy "teacher creates own classroom ai history"
on public.berries_teacher_classroom_ai_generations
for insert to authenticated
with check (
  teacher_user_id = auth.uid()
  and public.is_teacher_classroom_teacher(classroom_id, auth.uid())
);

drop policy if exists "teacher updates own classroom ai history" on public.berries_teacher_classroom_ai_generations;
create policy "teacher updates own classroom ai history"
on public.berries_teacher_classroom_ai_generations
for update to authenticated
using (
  teacher_user_id = auth.uid()
  and public.is_teacher_classroom_teacher(classroom_id, auth.uid())
)
with check (
  teacher_user_id = auth.uid()
  and public.is_teacher_classroom_teacher(classroom_id, auth.uid())
);

drop policy if exists "teacher deletes own classroom ai history" on public.berries_teacher_classroom_ai_generations;
create policy "teacher deletes own classroom ai history"
on public.berries_teacher_classroom_ai_generations
for delete to authenticated
using (
  teacher_user_id = auth.uid()
  and public.is_teacher_classroom_teacher(classroom_id, auth.uid())
);

create or replace function public.get_teacher_classroom_ai_history_sprint4(
  p_classroom_id uuid,
  p_limit integer default 20
)
returns table (
  id uuid,
  classroom_id uuid,
  lesson_id uuid,
  action text,
  title text,
  output_text text,
  model text,
  reviewed_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null or not public.is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then
    raise exception 'Only the lesson teacher can view AI history';
  end if;

  return query
  select
    g.id,
    g.classroom_id,
    g.lesson_id,
    g.action,
    g.title,
    g.output_text,
    g.model,
    g.reviewed_at,
    g.created_at
  from public.berries_teacher_classroom_ai_generations g
  where g.classroom_id = p_classroom_id
    and g.teacher_user_id = auth.uid()
  order by g.created_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 100));
end;
$$;

create or replace function public.review_teacher_classroom_ai_generation_sprint4(
  p_generation_id uuid,
  p_reviewed boolean default true
)
returns timestamptz
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_reviewed_at timestamptz;
begin
  update public.berries_teacher_classroom_ai_generations g
  set reviewed_at = case when coalesce(p_reviewed, true) then now() else null end
  where g.id = p_generation_id
    and g.teacher_user_id = auth.uid()
    and public.is_teacher_classroom_teacher(g.classroom_id, auth.uid())
  returning g.reviewed_at into v_reviewed_at;

  if not found then
    raise exception 'AI generation not found or access denied';
  end if;

  return v_reviewed_at;
end;
$$;

revoke all on table public.berries_teacher_classroom_ai_generations from anon;
grant select, insert, update, delete on table public.berries_teacher_classroom_ai_generations to authenticated;

revoke all on function public.get_teacher_classroom_ai_history_sprint4(uuid,integer) from public;
revoke all on function public.review_teacher_classroom_ai_generation_sprint4(uuid,boolean) from public;
grant execute on function public.get_teacher_classroom_ai_history_sprint4(uuid,integer) to authenticated;
grant execute on function public.review_teacher_classroom_ai_generation_sprint4(uuid,boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
