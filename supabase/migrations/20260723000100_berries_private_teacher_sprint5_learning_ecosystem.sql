-- Berries Private Teacher — Sprint 5 (Modules 1–4)
-- Homework, assessments, gradebook/progress, guardian access and learning groups.
-- Run after Sprint 4. This migration is safe to re-run.

begin;

create table if not exists public.berries_teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.berries_teacher_lessons(id) on delete cascade,
  teacher_id uuid not null references public.berries_teacher_profiles(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  instructions text not null default '',
  attachment_material_id uuid references public.berries_teacher_materials(id) on delete set null,
  due_at timestamptz,
  max_points numeric(8,2) not null default 100,
  status text not null default 'draft',
  published_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.berries_teacher_assignments
  drop constraint if exists berries_teacher_assignments_status_check;
alter table public.berries_teacher_assignments
  add constraint berries_teacher_assignments_status_check
  check (status = any (array['draft','published','closed','archived']::text[]));

alter table public.berries_teacher_assignments
  drop constraint if exists berries_teacher_assignments_max_points_check;
alter table public.berries_teacher_assignments
  add constraint berries_teacher_assignments_max_points_check
  check (max_points >= 0);

create table if not exists public.berries_teacher_assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.berries_teacher_assignments(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  answer_text text not null default '',
  attachment_material_id uuid references public.berries_teacher_materials(id) on delete set null,
  status text not null default 'draft',
  submitted_at timestamptz,
  score numeric(8,2),
  feedback text,
  graded_by uuid references auth.users(id) on delete set null,
  graded_at timestamptz,
  returned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

alter table public.berries_teacher_assignment_submissions
  drop constraint if exists berries_teacher_assignment_submissions_status_check;
alter table public.berries_teacher_assignment_submissions
  add constraint berries_teacher_assignment_submissions_status_check
  check (status = any (array['draft','submitted','graded','returned']::text[]));

create table if not exists public.berries_teacher_assessments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.berries_teacher_lessons(id) on delete cascade,
  teacher_id uuid not null references public.berries_teacher_profiles(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  instructions text not null default '',
  assessment_type text not null default 'quiz',
  due_at timestamptz,
  total_points numeric(8,2) not null default 100,
  time_limit_minutes integer,
  status text not null default 'draft',
  published_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.berries_teacher_assessments
  drop constraint if exists berries_teacher_assessments_type_check;
alter table public.berries_teacher_assessments
  add constraint berries_teacher_assessments_type_check
  check (assessment_type = any (array['quiz','test','practice','exam']::text[]));

alter table public.berries_teacher_assessments
  drop constraint if exists berries_teacher_assessments_status_check;
alter table public.berries_teacher_assessments
  add constraint berries_teacher_assessments_status_check
  check (status = any (array['draft','published','closed','archived']::text[]));

create table if not exists public.berries_teacher_assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.berries_teacher_assessments(id) on delete cascade,
  position integer not null default 1,
  question_type text not null default 'short_answer',
  prompt text not null,
  options jsonb not null default '[]'::jsonb,
  correct_answer jsonb not null default 'null'::jsonb,
  points numeric(8,2) not null default 1,
  explanation text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.berries_teacher_assessment_questions
  drop constraint if exists berries_teacher_assessment_questions_type_check;
alter table public.berries_teacher_assessment_questions
  add constraint berries_teacher_assessment_questions_type_check
  check (question_type = any (array['multiple_choice','true_false','short_answer','long_answer']::text[]));

create table if not exists public.berries_teacher_assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.berries_teacher_assessments(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  status text not null default 'in_progress',
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  auto_score numeric(8,2),
  score numeric(8,2),
  feedback text,
  needs_manual_review boolean not null default true,
  graded_by uuid references auth.users(id) on delete set null,
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assessment_id, student_id)
);

alter table public.berries_teacher_assessment_attempts
  drop constraint if exists berries_teacher_assessment_attempts_status_check;
alter table public.berries_teacher_assessment_attempts
  add constraint berries_teacher_assessment_attempts_status_check
  check (status = any (array['in_progress','submitted','graded','returned']::text[]));

create table if not exists public.berries_teacher_gradebook_entries (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.berries_teacher_profiles(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid references public.berries_teacher_lessons(id) on delete set null,
  source_type text not null default 'manual',
  source_id uuid,
  title text not null,
  subject text,
  score numeric(8,2),
  max_points numeric(8,2),
  percentage numeric(7,2),
  letter_grade text,
  feedback text,
  graded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.berries_teacher_gradebook_entries
  drop constraint if exists berries_teacher_gradebook_entries_source_type_check;
alter table public.berries_teacher_gradebook_entries
  add constraint berries_teacher_gradebook_entries_source_type_check
  check (source_type = any (array['homework','assessment','participation','attendance','manual']::text[]));

create unique index if not exists berries_teacher_gradebook_source_unique
  on public.berries_teacher_gradebook_entries (student_id, source_type, source_id)
  where source_id is not null;

create table if not exists public.berries_teacher_progress_reports (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.berries_teacher_profiles(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid references public.berries_teacher_lessons(id) on delete set null,
  subject text,
  period_label text not null default 'Current term',
  summary text not null,
  strengths text[] not null default '{}',
  areas_for_growth text[] not null default '{}',
  next_steps text[] not null default '{}',
  attendance_present integer not null default 0,
  attendance_total integer not null default 0,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.berries_teacher_guardian_links (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  guardian_user_id uuid references auth.users(id) on delete cascade,
  guardian_email text,
  relationship text not null default 'parent',
  invite_code text not null unique,
  status text not null default 'pending',
  can_view_homework boolean not null default true,
  can_view_results boolean not null default true,
  can_view_attendance boolean not null default true,
  can_message_teacher boolean not null default true,
  invited_by uuid not null references auth.users(id) on delete cascade,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.berries_teacher_guardian_links
  drop constraint if exists berries_teacher_guardian_links_status_check;
alter table public.berries_teacher_guardian_links
  add constraint berries_teacher_guardian_links_status_check
  check (status = any (array['pending','active','revoked','expired']::text[]));

create table if not exists public.berries_teacher_learning_organizations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  organization_type text not null default 'academy',
  country_code text,
  city text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.berries_teacher_learning_organizations
  drop constraint if exists berries_teacher_learning_organizations_type_check;
alter table public.berries_teacher_learning_organizations
  add constraint berries_teacher_learning_organizations_type_check
  check (organization_type = any (array['school','academy','tutoring_center','independent']::text[]));

create table if not exists public.berries_teacher_learning_organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.berries_teacher_learning_organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  unique (organization_id, user_id, role)
);

alter table public.berries_teacher_learning_organization_members
  drop constraint if exists berries_teacher_learning_organization_members_role_check;
alter table public.berries_teacher_learning_organization_members
  add constraint berries_teacher_learning_organization_members_role_check
  check (role = any (array['owner','admin','teacher','student','guardian']::text[]));

create table if not exists public.berries_teacher_learning_groups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.berries_teacher_learning_organizations(id) on delete set null,
  teacher_id uuid not null references public.berries_teacher_profiles(id) on delete cascade,
  name text not null,
  subject text,
  level text,
  school_name text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.berries_teacher_learning_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.berries_teacher_learning_groups(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  active boolean not null default true,
  unique (group_id, student_id)
);

create index if not exists berries_teacher_assignments_student_idx
  on public.berries_teacher_assignments (student_id, status, due_at);
create index if not exists berries_teacher_assignments_teacher_idx
  on public.berries_teacher_assignments (teacher_id, created_at desc);
create index if not exists berries_teacher_assessments_student_idx
  on public.berries_teacher_assessments (student_id, status, due_at);
create index if not exists berries_teacher_gradebook_student_idx
  on public.berries_teacher_gradebook_entries (student_id, graded_at desc);
create index if not exists berries_teacher_progress_student_idx
  on public.berries_teacher_progress_reports (student_id, created_at desc);
create index if not exists berries_teacher_guardian_guardian_idx
  on public.berries_teacher_guardian_links (guardian_user_id, status);
create index if not exists berries_teacher_group_members_student_idx
  on public.berries_teacher_learning_group_members (student_id, active);

create or replace function public.berries_teacher_touch_updated_at_sprint5()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'berries_teacher_assignments',
    'berries_teacher_assignment_submissions',
    'berries_teacher_assessments',
    'berries_teacher_assessment_questions',
    'berries_teacher_assessment_attempts',
    'berries_teacher_gradebook_entries',
    'berries_teacher_progress_reports',
    'berries_teacher_guardian_links',
    'berries_teacher_learning_organizations',
    'berries_teacher_learning_groups'
  ]
  loop
    execute format('drop trigger if exists %I on public.%I', 'trg_' || v_table || '_updated_sprint5', v_table);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.berries_teacher_touch_updated_at_sprint5()',
      'trg_' || v_table || '_updated_sprint5',
      v_table
    );
  end loop;
end;
$$;

create or replace function public.is_teacher_lesson_teacher_sprint5(
  p_lesson_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.berries_teacher_lessons l
    join public.berries_teacher_profiles p on p.id = l.teacher_id
    where l.id = p_lesson_id and p.user_id = p_user_id
  );
$$;

create or replace function public.is_teacher_lesson_student_sprint5(
  p_lesson_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.berries_teacher_lessons l
    where l.id = p_lesson_id and l.student_id = p_user_id
  );
$$;

create or replace function public.is_teacher_guardian_of_sprint5(
  p_student_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.berries_teacher_guardian_links g
    where g.student_id = p_student_id
      and g.guardian_user_id = p_user_id
      and g.status = 'active'
      and g.revoked_at is null
  );
$$;

create or replace function public.is_teacher_learning_org_member_sprint5(
  p_organization_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.berries_teacher_learning_organizations o
    left join public.berries_teacher_learning_organization_members m
      on m.organization_id = o.id
     and m.user_id = p_user_id
     and m.status = 'active'
    where o.id = p_organization_id
      and (o.owner_user_id = p_user_id or m.id is not null)
  );
$$;

create or replace function public.is_teacher_learning_group_teacher_sprint5(
  p_group_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.berries_teacher_learning_groups g
    join public.berries_teacher_profiles p on p.id = g.teacher_id
    where g.id = p_group_id and p.user_id = p_user_id
  );
$$;

create or replace function public.is_teacher_learning_group_student_sprint5(
  p_group_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.berries_teacher_learning_group_members gm
    where gm.group_id = p_group_id and gm.student_id = p_user_id and gm.active
  );
$$;

create or replace function public.teacher_user_display_name_sprint5(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce(
    nullif(u.raw_user_meta_data->>'full_name', ''),
    nullif(u.raw_user_meta_data->>'name', ''),
    nullif(u.raw_user_meta_data->>'display_name', ''),
    split_part(coalesce(u.email, 'Student'), '@', 1)
  )
  from auth.users u
  where u.id = p_user_id;
$$;

create or replace function public.get_teacher_learning_dashboard_sprint5()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_teacher_id uuid;
begin
  select p.id into v_teacher_id
  from public.berries_teacher_profiles p
  where p.user_id = auth.uid();

  if v_teacher_id is null then
    raise exception 'Approved teacher profile required';
  end if;

  return jsonb_build_object(
    'teacher_id', v_teacher_id,
    'students', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.student_name)
      from (
        select distinct on (l.student_id)
          l.student_id,
          public.teacher_user_display_name_sprint5(l.student_id) as student_name,
          l.id as latest_lesson_id,
          l.subject,
          l.status as lesson_status
        from public.berries_teacher_lessons l
        where l.teacher_id = v_teacher_id
        order by l.student_id, l.created_at desc
      ) s
    ), '[]'::jsonb),
    'assignments', coalesce((
      select jsonb_agg(
        to_jsonb(a) ||
        jsonb_build_object(
          'student_name', public.teacher_user_display_name_sprint5(a.student_id),
          'submission', (
            select to_jsonb(s)
            from public.berries_teacher_assignment_submissions s
            where s.assignment_id = a.id and s.student_id = a.student_id
            limit 1
          )
        )
        order by a.created_at desc
      )
      from public.berries_teacher_assignments a
      where a.teacher_id = v_teacher_id
    ), '[]'::jsonb),
    'assessments', coalesce((
      select jsonb_agg(
        to_jsonb(a) ||
        jsonb_build_object(
          'student_name', public.teacher_user_display_name_sprint5(a.student_id),
          'questions', coalesce((
            select jsonb_agg(to_jsonb(q) order by q.position)
            from public.berries_teacher_assessment_questions q
            where q.assessment_id = a.id
          ), '[]'::jsonb),
          'attempt', (
            select to_jsonb(t)
            from public.berries_teacher_assessment_attempts t
            where t.assessment_id = a.id and t.student_id = a.student_id
            limit 1
          )
        )
        order by a.created_at desc
      )
      from public.berries_teacher_assessments a
      where a.teacher_id = v_teacher_id
    ), '[]'::jsonb),
    'gradebook', coalesce((
      select jsonb_agg(
        to_jsonb(g) || jsonb_build_object('student_name', public.teacher_user_display_name_sprint5(g.student_id))
        order by g.graded_at desc
      )
      from public.berries_teacher_gradebook_entries g
      where g.teacher_id = v_teacher_id
    ), '[]'::jsonb),
    'progress_reports', coalesce((
      select jsonb_agg(
        to_jsonb(r) || jsonb_build_object('student_name', public.teacher_user_display_name_sprint5(r.student_id))
        order by r.created_at desc
      )
      from public.berries_teacher_progress_reports r
      where r.teacher_id = v_teacher_id
    ), '[]'::jsonb),
    'guardian_links', coalesce((
      select jsonb_agg(
        to_jsonb(g) || jsonb_build_object('student_name', public.teacher_user_display_name_sprint5(g.student_id))
        order by g.created_at desc
      )
      from public.berries_teacher_guardian_links g
      where exists (
        select 1
        from public.berries_teacher_lessons l
        where l.teacher_id = v_teacher_id and l.student_id = g.student_id
      )
    ), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(
        to_jsonb(gr) || jsonb_build_object(
          'members', coalesce((
            select jsonb_agg(
              to_jsonb(gm) || jsonb_build_object('student_name', public.teacher_user_display_name_sprint5(gm.student_id))
              order by public.teacher_user_display_name_sprint5(gm.student_id)
            )
            from public.berries_teacher_learning_group_members gm
            where gm.group_id = gr.id and gm.active
          ), '[]'::jsonb)
        )
        order by gr.created_at desc
      )
      from public.berries_teacher_learning_groups gr
      where gr.teacher_id = v_teacher_id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.get_student_learning_dashboard_sprint5()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  return jsonb_build_object(
    'student_id', auth.uid(),
    'student_name', public.teacher_user_display_name_sprint5(auth.uid()),
    'assignments', coalesce((
      select jsonb_agg(
        to_jsonb(a) ||
        jsonb_build_object(
          'teacher_name', coalesce(p.display_name, p.full_name),
          'submission', (
            select to_jsonb(s)
            from public.berries_teacher_assignment_submissions s
            where s.assignment_id = a.id and s.student_id = auth.uid()
            limit 1
          )
        )
        order by coalesce(a.due_at, a.created_at) asc
      )
      from public.berries_teacher_assignments a
      join public.berries_teacher_profiles p on p.id = a.teacher_id
      where a.student_id = auth.uid() and a.status in ('published','closed')
    ), '[]'::jsonb),
    'assessments', coalesce((
      select jsonb_agg(
        to_jsonb(a) ||
        jsonb_build_object(
          'teacher_name', coalesce(p.display_name, p.full_name),
          'questions', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', q.id,
                'assessment_id', q.assessment_id,
                'position', q.position,
                'question_type', q.question_type,
                'prompt', q.prompt,
                'options', q.options,
                'points', q.points
              )
              order by q.position
            )
            from public.berries_teacher_assessment_questions q
            where q.assessment_id = a.id
          ), '[]'::jsonb),
          'attempt', (
            select to_jsonb(t)
            from public.berries_teacher_assessment_attempts t
            where t.assessment_id = a.id and t.student_id = auth.uid()
            limit 1
          )
        )
        order by coalesce(a.due_at, a.created_at) asc
      )
      from public.berries_teacher_assessments a
      join public.berries_teacher_profiles p on p.id = a.teacher_id
      where a.student_id = auth.uid() and a.status in ('published','closed')
    ), '[]'::jsonb),
    'gradebook', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.graded_at desc)
      from public.berries_teacher_gradebook_entries g
      where g.student_id = auth.uid()
    ), '[]'::jsonb),
    'progress_reports', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc)
      from public.berries_teacher_progress_reports r
      where r.student_id = auth.uid() and r.published_at is not null
    ), '[]'::jsonb),
    'guardian_links', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.created_at desc)
      from public.berries_teacher_guardian_links g
      where g.student_id = auth.uid()
    ), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(
        to_jsonb(gr) || jsonb_build_object('teacher_name', coalesce(p.display_name, p.full_name))
        order by gr.name
      )
      from public.berries_teacher_learning_group_members gm
      join public.berries_teacher_learning_groups gr on gr.id = gm.group_id
      join public.berries_teacher_profiles p on p.id = gr.teacher_id
      where gm.student_id = auth.uid() and gm.active and gr.active
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.get_guardian_learning_dashboard_sprint5()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  return jsonb_build_object(
    'children', coalesce((
      select jsonb_agg(
        to_jsonb(g) || jsonb_build_object('student_name', public.teacher_user_display_name_sprint5(g.student_id))
        order by public.teacher_user_display_name_sprint5(g.student_id)
      )
      from public.berries_teacher_guardian_links g
      where g.guardian_user_id = auth.uid() and g.status = 'active' and g.revoked_at is null
    ), '[]'::jsonb),
    'assignments', coalesce((
      select jsonb_agg(
        to_jsonb(a) ||
        jsonb_build_object(
          'student_name', public.teacher_user_display_name_sprint5(a.student_id),
          'submission', (
            select to_jsonb(s)
            from public.berries_teacher_assignment_submissions s
            where s.assignment_id = a.id and s.student_id = a.student_id
            limit 1
          )
        )
        order by coalesce(a.due_at, a.created_at) asc
      )
      from public.berries_teacher_assignments a
      join public.berries_teacher_guardian_links g on g.student_id = a.student_id
      where g.guardian_user_id = auth.uid()
        and g.status = 'active'
        and g.can_view_homework
        and a.status in ('published','closed')
    ), '[]'::jsonb),
    'assessments', coalesce((
      select jsonb_agg(
        to_jsonb(a) ||
        jsonb_build_object(
          'student_name', public.teacher_user_display_name_sprint5(a.student_id),
          'attempt', (
            select to_jsonb(t)
            from public.berries_teacher_assessment_attempts t
            where t.assessment_id = a.id and t.student_id = a.student_id
            limit 1
          )
        )
        order by coalesce(a.due_at, a.created_at) asc
      )
      from public.berries_teacher_assessments a
      join public.berries_teacher_guardian_links g on g.student_id = a.student_id
      where g.guardian_user_id = auth.uid()
        and g.status = 'active'
        and g.can_view_results
        and a.status in ('published','closed')
    ), '[]'::jsonb),
    'gradebook', coalesce((
      select jsonb_agg(
        to_jsonb(e) || jsonb_build_object('student_name', public.teacher_user_display_name_sprint5(e.student_id))
        order by e.graded_at desc
      )
      from public.berries_teacher_gradebook_entries e
      join public.berries_teacher_guardian_links g on g.student_id = e.student_id
      where g.guardian_user_id = auth.uid() and g.status = 'active' and g.can_view_results
    ), '[]'::jsonb),
    'progress_reports', coalesce((
      select jsonb_agg(
        to_jsonb(r) || jsonb_build_object('student_name', public.teacher_user_display_name_sprint5(r.student_id))
        order by r.created_at desc
      )
      from public.berries_teacher_progress_reports r
      join public.berries_teacher_guardian_links g on g.student_id = r.student_id
      where g.guardian_user_id = auth.uid()
        and g.status = 'active'
        and g.can_view_results
        and r.published_at is not null
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.create_teacher_assignment_sprint5(
  p_lesson_id uuid,
  p_title text,
  p_instructions text default '',
  p_due_at timestamptz default null,
  p_max_points numeric default 100,
  p_publish boolean default true,
  p_attachment_material_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_lesson public.berries_teacher_lessons%rowtype;
  v_row public.berries_teacher_assignments%rowtype;
begin
  select l.* into v_lesson
  from public.berries_teacher_lessons l
  where l.id = p_lesson_id;

  if v_lesson.id is null or not public.is_teacher_lesson_teacher_sprint5(p_lesson_id, auth.uid()) then
    raise exception 'Only the lesson teacher can create homework';
  end if;
  if nullif(btrim(p_title), '') is null then
    raise exception 'Homework title is required';
  end if;

  insert into public.berries_teacher_assignments (
    lesson_id, teacher_id, student_id, title, instructions,
    attachment_material_id, due_at, max_points, status, published_at
  ) values (
    v_lesson.id, v_lesson.teacher_id, v_lesson.student_id, btrim(p_title),
    coalesce(p_instructions, ''), p_attachment_material_id, p_due_at,
    greatest(coalesce(p_max_points, 100), 0),
    case when coalesce(p_publish, true) then 'published' else 'draft' end,
    case when coalesce(p_publish, true) then now() else null end
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.submit_teacher_assignment_sprint5(
  p_assignment_id uuid,
  p_answer_text text,
  p_attachment_material_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_assignment public.berries_teacher_assignments%rowtype;
  v_row public.berries_teacher_assignment_submissions%rowtype;
begin
  select * into v_assignment
  from public.berries_teacher_assignments
  where id = p_assignment_id;

  if v_assignment.id is null or v_assignment.student_id <> auth.uid() then
    raise exception 'Homework not found or access denied';
  end if;
  if v_assignment.status <> 'published' then
    raise exception 'This homework is not accepting submissions';
  end if;

  insert into public.berries_teacher_assignment_submissions as current_submission (
    assignment_id, student_id, answer_text, attachment_material_id,
    status, submitted_at, score, feedback, graded_by, graded_at, returned_at
  ) values (
    v_assignment.id, auth.uid(), coalesce(p_answer_text, ''), p_attachment_material_id,
    'submitted', now(), null, null, null, null, null
  )
  on conflict (assignment_id, student_id) do update set
    answer_text = excluded.answer_text,
    attachment_material_id = excluded.attachment_material_id,
    status = 'submitted',
    submitted_at = now(),
    score = null,
    feedback = null,
    graded_by = null,
    graded_at = null,
    returned_at = null,
    updated_at = now()
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.grade_teacher_assignment_sprint5(
  p_submission_id uuid,
  p_score numeric,
  p_feedback text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_assignment public.berries_teacher_assignments%rowtype;
  v_submission public.berries_teacher_assignment_submissions%rowtype;
  v_lesson public.berries_teacher_lessons%rowtype;
  v_percentage numeric;
begin
  select s.* into v_submission
  from public.berries_teacher_assignment_submissions s
  where s.id = p_submission_id;

  select a.* into v_assignment
  from public.berries_teacher_assignments a
  where a.id = v_submission.assignment_id;

  if v_submission.id is null or v_assignment.id is null
     or not public.is_teacher_lesson_teacher_sprint5(v_assignment.lesson_id, auth.uid()) then
    raise exception 'Submission not found or access denied';
  end if;

  v_percentage := case
    when v_assignment.max_points > 0
      then round((greatest(0, least(coalesce(p_score, 0), v_assignment.max_points)) / v_assignment.max_points) * 100, 2)
    else null
  end;

  update public.berries_teacher_assignment_submissions
  set score = greatest(0, least(coalesce(p_score, 0), v_assignment.max_points)),
      feedback = nullif(btrim(coalesce(p_feedback, '')), ''),
      status = 'graded',
      graded_by = auth.uid(),
      graded_at = now(),
      returned_at = now(),
      updated_at = now()
  where id = p_submission_id
  returning * into v_submission;

  select * into v_lesson from public.berries_teacher_lessons where id = v_assignment.lesson_id;

  insert into public.berries_teacher_gradebook_entries as current_entry (
    teacher_id, student_id, lesson_id, source_type, source_id, title, subject,
    score, max_points, percentage, feedback, graded_at
  ) values (
    v_assignment.teacher_id, v_assignment.student_id, v_assignment.lesson_id,
    'homework', v_assignment.id, v_assignment.title, v_lesson.subject,
    v_submission.score, v_assignment.max_points, v_percentage, v_submission.feedback, now()
  )
  on conflict (student_id, source_type, source_id) where source_id is not null
  do update set
    score = excluded.score,
    max_points = excluded.max_points,
    percentage = excluded.percentage,
    feedback = excluded.feedback,
    graded_at = now(),
    updated_at = now();

  return to_jsonb(v_submission);
end;
$$;

create or replace function public.create_teacher_assessment_sprint5(
  p_lesson_id uuid,
  p_title text,
  p_instructions text default '',
  p_assessment_type text default 'quiz',
  p_due_at timestamptz default null,
  p_total_points numeric default 100,
  p_question_prompt text default null,
  p_question_type text default 'short_answer',
  p_options jsonb default '[]'::jsonb,
  p_correct_answer jsonb default 'null'::jsonb,
  p_question_points numeric default null,
  p_publish boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_lesson public.berries_teacher_lessons%rowtype;
  v_assessment public.berries_teacher_assessments%rowtype;
begin
  select * into v_lesson
  from public.berries_teacher_lessons
  where id = p_lesson_id;

  if v_lesson.id is null or not public.is_teacher_lesson_teacher_sprint5(p_lesson_id, auth.uid()) then
    raise exception 'Only the lesson teacher can create an assessment';
  end if;
  if nullif(btrim(p_title), '') is null then
    raise exception 'Assessment title is required';
  end if;
  if not (coalesce(p_assessment_type, 'quiz') = any (array['quiz','test','practice','exam']::text[])) then
    raise exception 'Unsupported assessment type';
  end if;
  if not (coalesce(p_question_type, 'short_answer') = any (array['multiple_choice','true_false','short_answer','long_answer']::text[])) then
    raise exception 'Unsupported question type';
  end if;

  insert into public.berries_teacher_assessments (
    lesson_id, teacher_id, student_id, title, instructions, assessment_type,
    due_at, total_points, status, published_at
  ) values (
    v_lesson.id, v_lesson.teacher_id, v_lesson.student_id, btrim(p_title),
    coalesce(p_instructions, ''), coalesce(p_assessment_type, 'quiz'),
    p_due_at, greatest(coalesce(p_total_points, 100), 0),
    case when coalesce(p_publish, true) then 'published' else 'draft' end,
    case when coalesce(p_publish, true) then now() else null end
  )
  returning * into v_assessment;

  if nullif(btrim(coalesce(p_question_prompt, '')), '') is not null then
    insert into public.berries_teacher_assessment_questions (
      assessment_id, position, question_type, prompt, options,
      correct_answer, points
    ) values (
      v_assessment.id, 1, coalesce(p_question_type, 'short_answer'),
      btrim(p_question_prompt), coalesce(p_options, '[]'::jsonb),
      coalesce(p_correct_answer, 'null'::jsonb),
      greatest(coalesce(p_question_points, p_total_points, 1), 0)
    );
  end if;

  return to_jsonb(v_assessment);
end;
$$;

create or replace function public.add_teacher_assessment_question_sprint5(
  p_assessment_id uuid,
  p_prompt text,
  p_question_type text default 'short_answer',
  p_options jsonb default '[]'::jsonb,
  p_correct_answer jsonb default 'null'::jsonb,
  p_points numeric default 1,
  p_explanation text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_assessment public.berries_teacher_assessments%rowtype;
  v_position integer;
  v_row public.berries_teacher_assessment_questions%rowtype;
begin
  select * into v_assessment
  from public.berries_teacher_assessments
  where id = p_assessment_id;

  if v_assessment.id is null
     or not public.is_teacher_lesson_teacher_sprint5(v_assessment.lesson_id, auth.uid()) then
    raise exception 'Assessment not found or access denied';
  end if;
  if nullif(btrim(p_prompt), '') is null then
    raise exception 'Question prompt is required';
  end if;

  select coalesce(max(position), 0) + 1 into v_position
  from public.berries_teacher_assessment_questions
  where assessment_id = p_assessment_id;

  insert into public.berries_teacher_assessment_questions (
    assessment_id, position, question_type, prompt, options,
    correct_answer, points, explanation
  ) values (
    p_assessment_id, v_position, p_question_type, btrim(p_prompt),
    coalesce(p_options, '[]'::jsonb), coalesce(p_correct_answer, 'null'::jsonb),
    greatest(coalesce(p_points, 1), 0), nullif(btrim(coalesce(p_explanation, '')), '')
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.submit_teacher_assessment_sprint5(
  p_assessment_id uuid,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_assessment public.berries_teacher_assessments%rowtype;
  v_question public.berries_teacher_assessment_questions%rowtype;
  v_answer jsonb;
  v_auto_score numeric := 0;
  v_manual boolean := false;
  v_attempt public.berries_teacher_assessment_attempts%rowtype;
begin
  select * into v_assessment
  from public.berries_teacher_assessments
  where id = p_assessment_id;

  if v_assessment.id is null or v_assessment.student_id <> auth.uid() then
    raise exception 'Assessment not found or access denied';
  end if;
  if v_assessment.status <> 'published' then
    raise exception 'This assessment is not accepting attempts';
  end if;

  for v_question in
    select * from public.berries_teacher_assessment_questions
    where assessment_id = p_assessment_id
    order by position
  loop
    v_answer := coalesce(p_answers, '{}'::jsonb) -> v_question.id::text;
    if v_question.question_type in ('multiple_choice','true_false')
       and v_question.correct_answer is distinct from 'null'::jsonb then
      if v_answer = v_question.correct_answer then
        v_auto_score := v_auto_score + v_question.points;
      end if;
    else
      v_manual := true;
    end if;
  end loop;

  insert into public.berries_teacher_assessment_attempts as current_attempt (
    assessment_id, student_id, answers, status, started_at, submitted_at,
    auto_score, score, needs_manual_review, graded_by, graded_at
  ) values (
    p_assessment_id, auth.uid(), coalesce(p_answers, '{}'::jsonb),
    case when v_manual then 'submitted' else 'graded' end,
    now(), now(), v_auto_score,
    case when v_manual then null else v_auto_score end,
    v_manual,
    case when v_manual then null else auth.uid() end,
    case when v_manual then null else now() end
  )
  on conflict (assessment_id, student_id) do update set
    answers = excluded.answers,
    status = excluded.status,
    submitted_at = now(),
    auto_score = excluded.auto_score,
    score = excluded.score,
    feedback = null,
    needs_manual_review = excluded.needs_manual_review,
    graded_by = excluded.graded_by,
    graded_at = excluded.graded_at,
    updated_at = now()
  returning * into v_attempt;

  if not v_manual then
    insert into public.berries_teacher_gradebook_entries as current_entry (
      teacher_id, student_id, lesson_id, source_type, source_id, title, subject,
      score, max_points, percentage, graded_at
    ) values (
      v_assessment.teacher_id, v_assessment.student_id, v_assessment.lesson_id,
      'assessment', v_assessment.id, v_assessment.title,
      (select l.subject from public.berries_teacher_lessons l where l.id = v_assessment.lesson_id),
      v_auto_score, v_assessment.total_points,
      case when v_assessment.total_points > 0 then round((v_auto_score / v_assessment.total_points) * 100, 2) else null end,
      now()
    )
    on conflict (student_id, source_type, source_id) where source_id is not null
    do update set
      score = excluded.score,
      max_points = excluded.max_points,
      percentage = excluded.percentage,
      graded_at = now(),
      updated_at = now();
  end if;

  return to_jsonb(v_attempt);
end;
$$;

create or replace function public.grade_teacher_assessment_sprint5(
  p_attempt_id uuid,
  p_score numeric,
  p_feedback text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_attempt public.berries_teacher_assessment_attempts%rowtype;
  v_assessment public.berries_teacher_assessments%rowtype;
  v_lesson public.berries_teacher_lessons%rowtype;
  v_percentage numeric;
begin
  select * into v_attempt
  from public.berries_teacher_assessment_attempts
  where id = p_attempt_id;

  select * into v_assessment
  from public.berries_teacher_assessments
  where id = v_attempt.assessment_id;

  if v_attempt.id is null or v_assessment.id is null
     or not public.is_teacher_lesson_teacher_sprint5(v_assessment.lesson_id, auth.uid()) then
    raise exception 'Attempt not found or access denied';
  end if;

  v_percentage := case
    when v_assessment.total_points > 0
      then round((greatest(0, least(coalesce(p_score, 0), v_assessment.total_points)) / v_assessment.total_points) * 100, 2)
    else null
  end;

  update public.berries_teacher_assessment_attempts
  set score = greatest(0, least(coalesce(p_score, 0), v_assessment.total_points)),
      feedback = nullif(btrim(coalesce(p_feedback, '')), ''),
      status = 'graded',
      needs_manual_review = false,
      graded_by = auth.uid(),
      graded_at = now(),
      updated_at = now()
  where id = p_attempt_id
  returning * into v_attempt;

  select * into v_lesson from public.berries_teacher_lessons where id = v_assessment.lesson_id;

  insert into public.berries_teacher_gradebook_entries as current_entry (
    teacher_id, student_id, lesson_id, source_type, source_id, title, subject,
    score, max_points, percentage, feedback, graded_at
  ) values (
    v_assessment.teacher_id, v_assessment.student_id, v_assessment.lesson_id,
    'assessment', v_assessment.id, v_assessment.title, v_lesson.subject,
    v_attempt.score, v_assessment.total_points, v_percentage, v_attempt.feedback, now()
  )
  on conflict (student_id, source_type, source_id) where source_id is not null
  do update set
    score = excluded.score,
    max_points = excluded.max_points,
    percentage = excluded.percentage,
    feedback = excluded.feedback,
    graded_at = now(),
    updated_at = now();

  return to_jsonb(v_attempt);
end;
$$;

create or replace function public.save_teacher_progress_report_sprint5(
  p_student_id uuid,
  p_lesson_id uuid,
  p_subject text,
  p_period_label text,
  p_summary text,
  p_strengths text[] default '{}',
  p_areas_for_growth text[] default '{}',
  p_next_steps text[] default '{}',
  p_attendance_present integer default 0,
  p_attendance_total integer default 0,
  p_publish boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_teacher_id uuid;
  v_row public.berries_teacher_progress_reports%rowtype;
begin
  select p.id into v_teacher_id
  from public.berries_teacher_profiles p
  where p.user_id = auth.uid();

  if v_teacher_id is null or not exists (
    select 1 from public.berries_teacher_lessons l
    where l.teacher_id = v_teacher_id and l.student_id = p_student_id
      and (p_lesson_id is null or l.id = p_lesson_id)
  ) then
    raise exception 'You can only report progress for your students';
  end if;
  if nullif(btrim(p_summary), '') is null then
    raise exception 'Progress summary is required';
  end if;

  insert into public.berries_teacher_progress_reports (
    teacher_id, student_id, lesson_id, subject, period_label, summary,
    strengths, areas_for_growth, next_steps,
    attendance_present, attendance_total, published_at
  ) values (
    v_teacher_id, p_student_id, p_lesson_id, nullif(btrim(coalesce(p_subject, '')), ''),
    coalesce(nullif(btrim(p_period_label), ''), 'Current term'), btrim(p_summary),
    coalesce(p_strengths, '{}'), coalesce(p_areas_for_growth, '{}'), coalesce(p_next_steps, '{}'),
    greatest(coalesce(p_attendance_present, 0), 0),
    greatest(coalesce(p_attendance_total, 0), 0),
    case when coalesce(p_publish, true) then now() else null end
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.create_teacher_guardian_invite_sprint5(
  p_student_id uuid,
  p_guardian_email text default null,
  p_relationship text default 'parent'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_teacher_id uuid;
  v_code text;
  v_row public.berries_teacher_guardian_links%rowtype;
begin
  select p.id into v_teacher_id
  from public.berries_teacher_profiles p
  where p.user_id = auth.uid();

  if v_teacher_id is null or not exists (
    select 1 from public.berries_teacher_lessons l
    where l.teacher_id = v_teacher_id and l.student_id = p_student_id
  ) then
    raise exception 'You can only invite a guardian for your students';
  end if;

  loop
    v_code := upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 10));
    exit when not exists (
      select 1 from public.berries_teacher_guardian_links where invite_code = v_code
    );
  end loop;

  insert into public.berries_teacher_guardian_links (
    student_id, guardian_email, relationship, invite_code, status, invited_by
  ) values (
    p_student_id, nullif(lower(btrim(coalesce(p_guardian_email, ''))), ''),
    coalesce(nullif(btrim(p_relationship), ''), 'parent'),
    v_code, 'pending', auth.uid()
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.accept_teacher_guardian_invite_sprint5(p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_row public.berries_teacher_guardian_links%rowtype;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select lower(u.email) into v_email from auth.users u where u.id = auth.uid();

  select * into v_row
  from public.berries_teacher_guardian_links
  where invite_code = upper(btrim(p_invite_code))
    and status = 'pending'
  for update;

  if v_row.id is null then
    raise exception 'Invite code is invalid or no longer active';
  end if;
  if v_row.student_id = auth.uid() then
    raise exception 'A student cannot accept their own guardian invitation';
  end if;
  if v_row.guardian_email is not null and lower(v_row.guardian_email) <> v_email then
    raise exception 'Sign in using the email address that was invited';
  end if;

  update public.berries_teacher_guardian_links
  set guardian_user_id = auth.uid(),
      status = 'active',
      accepted_at = now(),
      revoked_at = null,
      updated_at = now()
  where id = v_row.id
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.create_teacher_learning_group_sprint5(
  p_name text,
  p_subject text default null,
  p_level text default null,
  p_school_name text default null,
  p_student_ids uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_teacher_id uuid;
  v_organization_id uuid;
  v_group public.berries_teacher_learning_groups%rowtype;
  v_student_id uuid;
begin
  select p.id into v_teacher_id
  from public.berries_teacher_profiles p
  where p.user_id = auth.uid();

  if v_teacher_id is null then
    raise exception 'Teacher profile required';
  end if;
  if nullif(btrim(p_name), '') is null then
    raise exception 'Class name is required';
  end if;

  if nullif(btrim(coalesce(p_school_name, '')), '') is not null then
    select o.id into v_organization_id
    from public.berries_teacher_learning_organizations o
    where o.owner_user_id = auth.uid() and lower(o.name) = lower(btrim(p_school_name))
    limit 1;

    if v_organization_id is null then
      insert into public.berries_teacher_learning_organizations (
        owner_user_id, name, organization_type
      ) values (
        auth.uid(), btrim(p_school_name), 'academy'
      )
      returning id into v_organization_id;

      insert into public.berries_teacher_learning_organization_members (
        organization_id, user_id, role, status
      ) values (v_organization_id, auth.uid(), 'owner', 'active')
      on conflict (organization_id, user_id, role) do nothing;
    end if;
  end if;

  insert into public.berries_teacher_learning_groups (
    organization_id, teacher_id, name, subject, level, school_name
  ) values (
    v_organization_id, v_teacher_id, btrim(p_name),
    nullif(btrim(coalesce(p_subject, '')), ''),
    nullif(btrim(coalesce(p_level, '')), ''),
    nullif(btrim(coalesce(p_school_name, '')), '')
  )
  returning * into v_group;

  foreach v_student_id in array coalesce(p_student_ids, '{}')
  loop
    if exists (
      select 1 from public.berries_teacher_lessons l
      where l.teacher_id = v_teacher_id and l.student_id = v_student_id
    ) then
      insert into public.berries_teacher_learning_group_members (group_id, student_id)
      values (v_group.id, v_student_id)
      on conflict (group_id, student_id) do update set active = true;
    end if;
  end loop;

  return to_jsonb(v_group);
end;
$$;


create or replace function public.get_private_teacher_learning_admin_dashboard_sprint5()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.is_private_teacher_admin(auth.uid()) then
    raise exception 'Private Teacher administrator access required';
  end if;

  return jsonb_build_object(
    'counts', jsonb_build_object(
      'assignments', (select count(*) from public.berries_teacher_assignments),
      'assessments', (select count(*) from public.berries_teacher_assessments),
      'gradebook_entries', (select count(*) from public.berries_teacher_gradebook_entries),
      'active_guardians', (select count(*) from public.berries_teacher_guardian_links where status = 'active'),
      'organizations', (select count(*) from public.berries_teacher_learning_organizations),
      'active_groups', (select count(*) from public.berries_teacher_learning_groups where active)
    ),
    'organizations', coalesce((
      select jsonb_agg(
        to_jsonb(o) || jsonb_build_object(
          'member_count', (
            select count(*) from public.berries_teacher_learning_organization_members m
            where m.organization_id = o.id and m.status = 'active'
          ),
          'group_count', (
            select count(*) from public.berries_teacher_learning_groups g
            where g.organization_id = o.id
          )
        )
        order by o.created_at desc
      )
      from public.berries_teacher_learning_organizations o
    ), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(
        to_jsonb(g) || jsonb_build_object(
          'teacher_name', coalesce(p.display_name, p.full_name),
          'member_count', (
            select count(*) from public.berries_teacher_learning_group_members gm
            where gm.group_id = g.id and gm.active
          )
        )
        order by g.created_at desc
      )
      from public.berries_teacher_learning_groups g
      join public.berries_teacher_profiles p on p.id = g.teacher_id
    ), '[]'::jsonb),
    'guardian_links', coalesce((
      select jsonb_agg(
        to_jsonb(gl) || jsonb_build_object(
          'student_name', public.teacher_user_display_name_sprint5(gl.student_id)
        )
        order by gl.created_at desc
      )
      from (
        select * from public.berries_teacher_guardian_links
        order by created_at desc
        limit 100
      ) gl
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.set_private_teacher_learning_group_active_sprint5(
  p_group_id uuid,
  p_active boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_private_teacher_admin(auth.uid()) then
    raise exception 'Private Teacher administrator access required';
  end if;

  update public.berries_teacher_learning_groups
  set active = coalesce(p_active, false), updated_at = now()
  where id = p_group_id;

  if not found then
    raise exception 'Learning group not found';
  end if;

  return coalesce(p_active, false);
end;
$$;

create or replace function public.set_private_teacher_guardian_link_status_sprint5(
  p_link_id uuid,
  p_status text
)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_status text := lower(btrim(coalesce(p_status, '')));
begin
  if not public.is_private_teacher_admin(auth.uid()) then
    raise exception 'Private Teacher administrator access required';
  end if;
  if not (v_status = any (array['pending','active','revoked','expired']::text[])) then
    raise exception 'Unsupported guardian-link status';
  end if;

  update public.berries_teacher_guardian_links
  set status = v_status,
      revoked_at = case when v_status = 'revoked' then now() else null end,
      updated_at = now()
  where id = p_link_id;

  if not found then
    raise exception 'Guardian link not found';
  end if;

  return v_status;
end;
$$;

alter table public.berries_teacher_assignments enable row level security;
alter table public.berries_teacher_assignment_submissions enable row level security;
alter table public.berries_teacher_assessments enable row level security;
alter table public.berries_teacher_assessment_questions enable row level security;
alter table public.berries_teacher_assessment_attempts enable row level security;
alter table public.berries_teacher_gradebook_entries enable row level security;
alter table public.berries_teacher_progress_reports enable row level security;
alter table public.berries_teacher_guardian_links enable row level security;
alter table public.berries_teacher_learning_organizations enable row level security;
alter table public.berries_teacher_learning_organization_members enable row level security;
alter table public.berries_teacher_learning_groups enable row level security;
alter table public.berries_teacher_learning_group_members enable row level security;

drop policy if exists "sprint5 assignment readers" on public.berries_teacher_assignments;
create policy "sprint5 assignment readers"
on public.berries_teacher_assignments for select to authenticated
using (
  student_id = auth.uid()
  or public.is_teacher_lesson_teacher_sprint5(lesson_id, auth.uid())
  or public.is_teacher_guardian_of_sprint5(student_id, auth.uid())
  or public.is_private_teacher_admin(auth.uid())
);

drop policy if exists "sprint5 submission readers" on public.berries_teacher_assignment_submissions;
create policy "sprint5 submission readers"
on public.berries_teacher_assignment_submissions for select to authenticated
using (
  student_id = auth.uid()
  or exists (
    select 1 from public.berries_teacher_assignments a
    where a.id = assignment_id and public.is_teacher_lesson_teacher_sprint5(a.lesson_id, auth.uid())
  )
  or public.is_teacher_guardian_of_sprint5(student_id, auth.uid())
  or public.is_private_teacher_admin(auth.uid())
);

drop policy if exists "sprint5 assessment readers" on public.berries_teacher_assessments;
create policy "sprint5 assessment readers"
on public.berries_teacher_assessments for select to authenticated
using (
  student_id = auth.uid()
  or public.is_teacher_lesson_teacher_sprint5(lesson_id, auth.uid())
  or public.is_teacher_guardian_of_sprint5(student_id, auth.uid())
  or public.is_private_teacher_admin(auth.uid())
);

drop policy if exists "sprint5 question readers" on public.berries_teacher_assessment_questions;
create policy "sprint5 question readers"
on public.berries_teacher_assessment_questions for select to authenticated
using (
  exists (
    select 1 from public.berries_teacher_assessments a
    where a.id = assessment_id and (
      a.student_id = auth.uid()
      or public.is_teacher_lesson_teacher_sprint5(a.lesson_id, auth.uid())
      or public.is_teacher_guardian_of_sprint5(a.student_id, auth.uid())
      or public.is_private_teacher_admin(auth.uid())
    )
  )
);

drop policy if exists "sprint5 attempt readers" on public.berries_teacher_assessment_attempts;
create policy "sprint5 attempt readers"
on public.berries_teacher_assessment_attempts for select to authenticated
using (
  student_id = auth.uid()
  or exists (
    select 1 from public.berries_teacher_assessments a
    where a.id = assessment_id and public.is_teacher_lesson_teacher_sprint5(a.lesson_id, auth.uid())
  )
  or public.is_teacher_guardian_of_sprint5(student_id, auth.uid())
  or public.is_private_teacher_admin(auth.uid())
);

drop policy if exists "sprint5 grade readers" on public.berries_teacher_gradebook_entries;
create policy "sprint5 grade readers"
on public.berries_teacher_gradebook_entries for select to authenticated
using (
  student_id = auth.uid()
  or teacher_id in (select p.id from public.berries_teacher_profiles p where p.user_id = auth.uid())
  or public.is_teacher_guardian_of_sprint5(student_id, auth.uid())
  or public.is_private_teacher_admin(auth.uid())
);

drop policy if exists "sprint5 report readers" on public.berries_teacher_progress_reports;
create policy "sprint5 report readers"
on public.berries_teacher_progress_reports for select to authenticated
using (
  student_id = auth.uid()
  or teacher_id in (select p.id from public.berries_teacher_profiles p where p.user_id = auth.uid())
  or public.is_teacher_guardian_of_sprint5(student_id, auth.uid())
  or public.is_private_teacher_admin(auth.uid())
);

drop policy if exists "sprint5 guardian link readers" on public.berries_teacher_guardian_links;
create policy "sprint5 guardian link readers"
on public.berries_teacher_guardian_links for select to authenticated
using (
  student_id = auth.uid()
  or guardian_user_id = auth.uid()
  or invited_by = auth.uid()
  or public.is_private_teacher_admin(auth.uid())
);

drop policy if exists "sprint5 organization readers" on public.berries_teacher_learning_organizations;
create policy "sprint5 organization readers"
on public.berries_teacher_learning_organizations for select to authenticated
using (
  public.is_teacher_learning_org_member_sprint5(id, auth.uid())
  or public.is_private_teacher_admin(auth.uid())
);

drop policy if exists "sprint5 organization member readers" on public.berries_teacher_learning_organization_members;
create policy "sprint5 organization member readers"
on public.berries_teacher_learning_organization_members for select to authenticated
using (
  user_id = auth.uid()
  or public.is_teacher_learning_org_member_sprint5(organization_id, auth.uid())
  or public.is_private_teacher_admin(auth.uid())
);

drop policy if exists "sprint5 group readers" on public.berries_teacher_learning_groups;
create policy "sprint5 group readers"
on public.berries_teacher_learning_groups for select to authenticated
using (
  public.is_teacher_learning_group_teacher_sprint5(id, auth.uid())
  or public.is_teacher_learning_group_student_sprint5(id, auth.uid())
  or public.is_private_teacher_admin(auth.uid())
);

drop policy if exists "sprint5 group member readers" on public.berries_teacher_learning_group_members;
create policy "sprint5 group member readers"
on public.berries_teacher_learning_group_members for select to authenticated
using (
  student_id = auth.uid()
  or public.is_teacher_learning_group_teacher_sprint5(group_id, auth.uid())
  or public.is_private_teacher_admin(auth.uid())
);

revoke all on table public.berries_teacher_assignments from anon;
revoke all on table public.berries_teacher_assignment_submissions from anon;
revoke all on table public.berries_teacher_assessments from anon;
revoke all on table public.berries_teacher_assessment_questions from anon;
revoke all on table public.berries_teacher_assessment_questions from authenticated;
revoke all on table public.berries_teacher_assessment_attempts from anon;
revoke all on table public.berries_teacher_gradebook_entries from anon;
revoke all on table public.berries_teacher_progress_reports from anon;
revoke all on table public.berries_teacher_guardian_links from anon;
revoke all on table public.berries_teacher_learning_organizations from anon;
revoke all on table public.berries_teacher_learning_organization_members from anon;
revoke all on table public.berries_teacher_learning_groups from anon;
revoke all on table public.berries_teacher_learning_group_members from anon;

grant select on table public.berries_teacher_assignments to authenticated;
grant select on table public.berries_teacher_assignment_submissions to authenticated;
grant select on table public.berries_teacher_assessments to authenticated;
grant select on table public.berries_teacher_assessment_attempts to authenticated;
grant select on table public.berries_teacher_gradebook_entries to authenticated;
grant select on table public.berries_teacher_progress_reports to authenticated;
grant select on table public.berries_teacher_guardian_links to authenticated;
grant select on table public.berries_teacher_learning_organizations to authenticated;
grant select on table public.berries_teacher_learning_organization_members to authenticated;
grant select on table public.berries_teacher_learning_groups to authenticated;
grant select on table public.berries_teacher_learning_group_members to authenticated;

revoke all on function public.is_teacher_lesson_teacher_sprint5(uuid,uuid) from public;
revoke all on function public.is_teacher_lesson_student_sprint5(uuid,uuid) from public;
revoke all on function public.is_teacher_guardian_of_sprint5(uuid,uuid) from public;
revoke all on function public.is_teacher_learning_org_member_sprint5(uuid,uuid) from public;
revoke all on function public.is_teacher_learning_group_teacher_sprint5(uuid,uuid) from public;
revoke all on function public.is_teacher_learning_group_student_sprint5(uuid,uuid) from public;
revoke all on function public.teacher_user_display_name_sprint5(uuid) from public;
revoke all on function public.get_teacher_learning_dashboard_sprint5() from public;
revoke all on function public.get_student_learning_dashboard_sprint5() from public;
revoke all on function public.get_guardian_learning_dashboard_sprint5() from public;
revoke all on function public.create_teacher_assignment_sprint5(uuid,text,text,timestamptz,numeric,boolean,uuid) from public;
revoke all on function public.submit_teacher_assignment_sprint5(uuid,text,uuid) from public;
revoke all on function public.grade_teacher_assignment_sprint5(uuid,numeric,text) from public;
revoke all on function public.create_teacher_assessment_sprint5(uuid,text,text,text,timestamptz,numeric,text,text,jsonb,jsonb,numeric,boolean) from public;
revoke all on function public.add_teacher_assessment_question_sprint5(uuid,text,text,jsonb,jsonb,numeric,text) from public;
revoke all on function public.submit_teacher_assessment_sprint5(uuid,jsonb) from public;
revoke all on function public.grade_teacher_assessment_sprint5(uuid,numeric,text) from public;
revoke all on function public.save_teacher_progress_report_sprint5(uuid,uuid,text,text,text,text[],text[],text[],integer,integer,boolean) from public;
revoke all on function public.create_teacher_guardian_invite_sprint5(uuid,text,text) from public;
revoke all on function public.accept_teacher_guardian_invite_sprint5(text) from public;
revoke all on function public.create_teacher_learning_group_sprint5(text,text,text,text,uuid[]) from public;
revoke all on function public.get_private_teacher_learning_admin_dashboard_sprint5() from public;
revoke all on function public.set_private_teacher_learning_group_active_sprint5(uuid,boolean) from public;
revoke all on function public.set_private_teacher_guardian_link_status_sprint5(uuid,text) from public;

grant execute on function public.is_teacher_lesson_teacher_sprint5(uuid,uuid) to authenticated;
grant execute on function public.is_teacher_lesson_student_sprint5(uuid,uuid) to authenticated;
grant execute on function public.is_teacher_guardian_of_sprint5(uuid,uuid) to authenticated;
grant execute on function public.is_teacher_learning_org_member_sprint5(uuid,uuid) to authenticated;
grant execute on function public.is_teacher_learning_group_teacher_sprint5(uuid,uuid) to authenticated;
grant execute on function public.is_teacher_learning_group_student_sprint5(uuid,uuid) to authenticated;
grant execute on function public.teacher_user_display_name_sprint5(uuid) to authenticated;
grant execute on function public.get_teacher_learning_dashboard_sprint5() to authenticated;
grant execute on function public.get_student_learning_dashboard_sprint5() to authenticated;
grant execute on function public.get_guardian_learning_dashboard_sprint5() to authenticated;
grant execute on function public.create_teacher_assignment_sprint5(uuid,text,text,timestamptz,numeric,boolean,uuid) to authenticated;
grant execute on function public.submit_teacher_assignment_sprint5(uuid,text,uuid) to authenticated;
grant execute on function public.grade_teacher_assignment_sprint5(uuid,numeric,text) to authenticated;
grant execute on function public.create_teacher_assessment_sprint5(uuid,text,text,text,timestamptz,numeric,text,text,jsonb,jsonb,numeric,boolean) to authenticated;
grant execute on function public.add_teacher_assessment_question_sprint5(uuid,text,text,jsonb,jsonb,numeric,text) to authenticated;
grant execute on function public.submit_teacher_assessment_sprint5(uuid,jsonb) to authenticated;
grant execute on function public.grade_teacher_assessment_sprint5(uuid,numeric,text) to authenticated;
grant execute on function public.save_teacher_progress_report_sprint5(uuid,uuid,text,text,text,text[],text[],text[],integer,integer,boolean) to authenticated;
grant execute on function public.create_teacher_guardian_invite_sprint5(uuid,text,text) to authenticated;
grant execute on function public.accept_teacher_guardian_invite_sprint5(text) to authenticated;
grant execute on function public.create_teacher_learning_group_sprint5(text,text,text,text,uuid[]) to authenticated;
grant execute on function public.get_private_teacher_learning_admin_dashboard_sprint5() to authenticated;
grant execute on function public.set_private_teacher_learning_group_active_sprint5(uuid,boolean) to authenticated;
grant execute on function public.set_private_teacher_guardian_link_status_sprint5(uuid,text) to authenticated;

notify pgrst, 'reload schema';
commit;
