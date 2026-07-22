-- Berries Private Teacher enterprise backend foundation.
-- Supports teacher profiles, request locking, lessons, classrooms, materials,
-- notes, recordings, payments, reviews, disputes, storage, RLS, and realtime.

create extension if not exists "uuid-ossp";
create extension if not exists pgcrypto;
create extension if not exists postgis;

do $$ begin
  create type teacher_request_status as enum (
    'open', 'accepted', 'scheduled', 'classroom_ready', 'in_progress',
    'completed', 'cancelled', 'expired', 'disputed'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type lesson_mode as enum ('online', 'in_person', 'hybrid');
exception when duplicate_object then null; end $$;

do $$ begin
  create type lesson_type as enum ('one_on_one', 'group');
exception when duplicate_object then null; end $$;

do $$ begin
  create type teacher_offer_status as enum ('pending', 'accepted', 'rejected', 'expired', 'withdrawn');
exception when duplicate_object then null; end $$;

do $$ begin
  create type classroom_status as enum ('waiting', 'live', 'paused', 'ended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type participant_role as enum ('teacher', 'student', 'assistant', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type material_visibility as enum ('private', 'free', 'premium', 'lesson_only', 'students_only');
exception when duplicate_object then null; end $$;

do $$ begin
  create type payment_status as enum ('unpaid', 'pending', 'paid', 'held', 'released', 'refunded', 'failed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type verification_status as enum ('pending', 'under_review', 'approved', 'rejected', 'suspended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type whiteboard_action_type as enum (
    'pen', 'eraser', 'text', 'shape', 'image', 'pdf', 'undo', 'redo', 'clear', 'pointer', 'measure'
  );
exception when duplicate_object then null; end $$;

create table if not exists berries_teacher_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null,
  display_name text,
  avatar_url text,
  bio text,
  languages text[] default '{}',
  teaching_levels text[] default '{}',
  hourly_rate numeric(12,2) default 0,
  currency text default 'TWD',
  is_online boolean default false,
  accepts_online boolean default true,
  accepts_in_person boolean default false,
  location geography(point,4326),
  service_radius_km numeric(8,2) default 20,
  verification_status verification_status default 'pending',
  rating numeric(3,2) default 0,
  total_reviews int default 0,
  total_lessons int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists berries_teacher_subjects (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references berries_teacher_profiles(id) on delete cascade,
  subject text not null,
  level text,
  price_per_hour numeric(12,2),
  created_at timestamptz default now(),
  unique(teacher_id, subject, level)
);

create table if not exists berries_teacher_availability (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references berries_teacher_profiles(id) on delete cascade,
  day_of_week int check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  is_active boolean default true,
  created_at timestamptz default now()
);

create table if not exists berries_teacher_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  requested_teacher_id uuid references berries_teacher_profiles(id),
  subject text not null,
  level text,
  description text,
  lesson_mode lesson_mode default 'online',
  lesson_type lesson_type default 'one_on_one',
  preferred_start timestamptz,
  preferred_end timestamptz,
  location geography(point,4326),
  address text,
  budget numeric(12,2),
  currency text default 'TWD',
  status teacher_request_status default 'open',
  accepted_teacher_id uuid references berries_teacher_profiles(id),
  accepted_offer_id uuid,
  locked_at timestamptz,
  expires_at timestamptz default (now() + interval '30 minutes'),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists berries_teacher_request_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references berries_teacher_requests(id) on delete cascade,
  teacher_id uuid not null references berries_teacher_profiles(id) on delete cascade,
  message text,
  proposed_price numeric(12,2),
  proposed_start timestamptz,
  proposed_end timestamptz,
  status teacher_offer_status default 'pending',
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique(request_id, teacher_id)
);

do $$ begin
  alter table berries_teacher_requests
    add column requested_teacher_id uuid references berries_teacher_profiles(id);
exception when duplicate_column then null; end $$;

do $$ begin
  alter table berries_teacher_requests
    add constraint fk_accepted_teacher_offer
    foreign key (accepted_offer_id)
    references berries_teacher_request_offers(id);
exception when duplicate_object then null; end $$;

create table if not exists berries_teacher_lessons (
  id uuid primary key default gen_random_uuid(),
  request_id uuid unique references berries_teacher_requests(id) on delete set null,
  student_id uuid not null references auth.users(id) on delete cascade,
  teacher_id uuid not null references berries_teacher_profiles(id) on delete cascade,
  subject text not null,
  lesson_mode lesson_mode default 'online',
  lesson_type lesson_type default 'one_on_one',
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  actual_start timestamptz,
  actual_end timestamptz,
  status teacher_request_status default 'scheduled',
  price numeric(12,2),
  currency text default 'TWD',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists berries_teacher_classrooms (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null unique references berries_teacher_lessons(id) on delete cascade,
  teacher_id uuid not null references berries_teacher_profiles(id) on delete cascade,
  status classroom_status default 'waiting',
  whiteboard_enabled boolean default true,
  video_enabled boolean default true,
  recording_enabled boolean default false,
  screen_share_enabled boolean default true,
  external_view_token text unique default encode(gen_random_bytes(32), 'hex'),
  external_view_expires_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists berries_teacher_classroom_participants (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references berries_teacher_classrooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role participant_role not null,
  camera_on boolean default false,
  mic_on boolean default false,
  can_draw boolean default false,
  can_speak boolean default true,
  joined_at timestamptz default now(),
  left_at timestamptz,
  unique(classroom_id, user_id)
);

create table if not exists berries_teacher_whiteboards (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references berries_teacher_classrooms(id) on delete cascade,
  title text default 'Lesson Whiteboard',
  snapshot jsonb default '{}'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists berries_teacher_whiteboard_actions (
  id uuid primary key default gen_random_uuid(),
  whiteboard_id uuid not null references berries_teacher_whiteboards(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  action_type whiteboard_action_type not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz default now()
);

create table if not exists berries_teacher_classroom_messages (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references berries_teacher_classrooms(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  message text,
  attachment_url text,
  created_at timestamptz default now()
);

create table if not exists berries_teacher_student_notes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references berries_teacher_lessons(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  note text,
  saved_whiteboard_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique(lesson_id, student_id)
);

create table if not exists berries_teacher_materials (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references berries_teacher_profiles(id) on delete cascade,
  title text not null,
  description text,
  file_url text not null,
  file_type text,
  subject text,
  level text,
  visibility material_visibility default 'private',
  price numeric(12,2) default 0,
  currency text default 'TWD',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists berries_teacher_lesson_materials (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references berries_teacher_lessons(id) on delete cascade,
  material_id uuid not null references berries_teacher_materials(id) on delete cascade,
  created_at timestamptz default now(),
  unique(lesson_id, material_id)
);

create table if not exists berries_teacher_recordings (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references berries_teacher_lessons(id) on delete cascade,
  classroom_id uuid references berries_teacher_classrooms(id) on delete cascade,
  file_url text,
  duration_seconds int,
  visible_to_students boolean default true,
  created_at timestamptz default now()
);

create table if not exists berries_teacher_payments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid references berries_teacher_lessons(id) on delete set null,
  student_id uuid not null references auth.users(id) on delete cascade,
  teacher_id uuid references berries_teacher_profiles(id) on delete set null,
  amount numeric(12,2) not null,
  currency text default 'TWD',
  status payment_status default 'unpaid',
  provider text,
  provider_reference text,
  paid_at timestamptz,
  released_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists berries_teacher_material_purchases (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references berries_teacher_materials(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  payment_id uuid references berries_teacher_payments(id) on delete set null,
  created_at timestamptz default now(),
  unique(material_id, student_id)
);

create table if not exists berries_teacher_reviews (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references berries_teacher_lessons(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  teacher_id uuid not null references berries_teacher_profiles(id) on delete cascade,
  rating int check (rating between 1 and 5),
  comment text,
  created_at timestamptz default now(),
  unique(lesson_id, student_id)
);

create table if not exists berries_teacher_disputes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid references berries_teacher_lessons(id) on delete set null,
  opened_by uuid not null references auth.users(id) on delete cascade,
  teacher_id uuid references berries_teacher_profiles(id) on delete set null,
  student_id uuid references auth.users(id) on delete set null,
  reason text not null,
  details text,
  status text default 'open',
  admin_notes text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists berries_teacher_verifications (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references berries_teacher_profiles(id) on delete cascade,
  id_document_url text,
  certificate_url text,
  teaching_proof_url text,
  status verification_status default 'pending',
  rejection_reason text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists berries_teacher_live_locations (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references berries_teacher_profiles(id) on delete cascade,
  location geography(point,4326) not null,
  heading numeric,
  speed numeric,
  updated_at timestamptz default now(),
  unique(teacher_id)
);

create index if not exists idx_teacher_profiles_user on berries_teacher_profiles(user_id);
create index if not exists idx_teacher_profiles_location on berries_teacher_profiles using gist(location);
create index if not exists idx_teacher_subjects_subject on berries_teacher_subjects(subject);
create index if not exists idx_teacher_requests_status on berries_teacher_requests(status);
create index if not exists idx_teacher_requests_subject on berries_teacher_requests(subject);
create index if not exists idx_teacher_requests_requested_teacher on berries_teacher_requests(requested_teacher_id);
create index if not exists idx_teacher_requests_location on berries_teacher_requests using gist(location);
create index if not exists idx_teacher_offers_request on berries_teacher_request_offers(request_id);
create index if not exists idx_teacher_offers_teacher on berries_teacher_request_offers(teacher_id);
create index if not exists idx_teacher_lessons_student on berries_teacher_lessons(student_id);
create index if not exists idx_teacher_lessons_teacher on berries_teacher_lessons(teacher_id);
create index if not exists idx_teacher_classrooms_lesson on berries_teacher_classrooms(lesson_id);
create index if not exists idx_teacher_materials_teacher on berries_teacher_materials(teacher_id);
create index if not exists idx_teacher_materials_subject on berries_teacher_materials(subject);

create or replace function berries_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_teacher_profiles_updated on berries_teacher_profiles;
create trigger trg_teacher_profiles_updated
before update on berries_teacher_profiles
for each row execute function berries_set_updated_at();

drop trigger if exists trg_teacher_requests_updated on berries_teacher_requests;
create trigger trg_teacher_requests_updated
before update on berries_teacher_requests
for each row execute function berries_set_updated_at();

drop trigger if exists trg_teacher_lessons_updated on berries_teacher_lessons;
create trigger trg_teacher_lessons_updated
before update on berries_teacher_lessons
for each row execute function berries_set_updated_at();

drop trigger if exists trg_teacher_classrooms_updated on berries_teacher_classrooms;
create trigger trg_teacher_classrooms_updated
before update on berries_teacher_classrooms
for each row execute function berries_set_updated_at();

create or replace function accept_teacher_request(
  p_request_id uuid,
  p_teacher_id uuid,
  p_message text default null,
  p_price numeric default null,
  p_start timestamptz default null,
  p_end timestamptz default null
)
returns table (
  request_id uuid,
  lesson_id uuid,
  classroom_id uuid,
  accepted boolean
)
language plpgsql
security definer
as $$
declare
  v_request berries_teacher_requests%rowtype;
  v_offer_id uuid;
  v_lesson_id uuid;
  v_classroom_id uuid;
begin
  select *
  into v_request
  from berries_teacher_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Request not found';
  end if;

  if v_request.status <> 'open' then
    raise exception 'Request is no longer open';
  end if;

  insert into berries_teacher_request_offers (
    request_id, teacher_id, message, proposed_price, proposed_start, proposed_end, status
  )
  values (
    p_request_id, p_teacher_id, p_message, p_price, p_start, p_end, 'accepted'
  )
  on conflict (request_id, teacher_id)
  do update set
    status = 'accepted',
    message = excluded.message,
    proposed_price = excluded.proposed_price,
    proposed_start = excluded.proposed_start,
    proposed_end = excluded.proposed_end,
    updated_at = now()
  returning id into v_offer_id;

  update berries_teacher_requests
  set status = 'accepted',
      accepted_teacher_id = p_teacher_id,
      accepted_offer_id = v_offer_id,
      locked_at = now()
  where id = p_request_id;

  update berries_teacher_request_offers
  set status = 'rejected'
  where request_id = p_request_id
    and teacher_id <> p_teacher_id
    and status = 'pending';

  insert into berries_teacher_lessons (
    request_id, student_id, teacher_id, subject, lesson_mode, lesson_type,
    scheduled_start, scheduled_end, status, price, currency
  )
  values (
    p_request_id,
    v_request.student_id,
    p_teacher_id,
    v_request.subject,
    v_request.lesson_mode,
    v_request.lesson_type,
    coalesce(p_start, v_request.preferred_start),
    coalesce(p_end, v_request.preferred_end),
    'accepted',
    coalesce(p_price, v_request.budget),
    v_request.currency
  )
  returning id into v_lesson_id;

  insert into berries_teacher_classrooms (
    lesson_id, teacher_id, status, external_view_expires_at
  )
  values (
    v_lesson_id, p_teacher_id, 'waiting', now() + interval '24 hours'
  )
  returning id into v_classroom_id;

  insert into berries_teacher_classroom_participants (
    classroom_id, user_id, role, can_draw
  )
  values
    (v_classroom_id, v_request.student_id, 'student', false),
    (v_classroom_id, (select user_id from berries_teacher_profiles where id = p_teacher_id), 'teacher', true)
  on conflict do nothing;

  insert into berries_teacher_whiteboards (classroom_id, title)
  values (v_classroom_id, 'Lesson Whiteboard');

  return query select p_request_id, v_lesson_id, v_classroom_id, true;
end;
$$;

create or replace function start_teacher_lesson(p_lesson_id uuid)
returns void
language plpgsql
security definer
as $$
begin
  update berries_teacher_lessons
  set status = 'in_progress',
      actual_start = coalesce(actual_start, now())
  where id = p_lesson_id;

  update berries_teacher_requests
  set status = 'in_progress'
  where id = (
    select request_id
    from berries_teacher_lessons
    where id = p_lesson_id
  );

  update berries_teacher_classrooms
  set status = 'live',
      started_at = coalesce(started_at, now())
  where lesson_id = p_lesson_id;
end;
$$;

create or replace function complete_teacher_lesson(p_lesson_id uuid)
returns void
language plpgsql
security definer
as $$
begin
  update berries_teacher_lessons
  set status = 'completed',
      actual_end = coalesce(actual_end, now())
  where id = p_lesson_id;

  update berries_teacher_requests
  set status = 'completed'
  where id = (
    select request_id
    from berries_teacher_lessons
    where id = p_lesson_id
  );

  update berries_teacher_classrooms
  set status = 'ended',
      ended_at = coalesce(ended_at, now())
  where lesson_id = p_lesson_id;

  update berries_teacher_payments
  set status = 'released',
      released_at = now()
  where lesson_id = p_lesson_id
    and status in ('paid', 'held');
end;
$$;

create or replace function find_matching_teachers(
  p_subject text,
  p_level text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_radius_km numeric default 25
)
returns table (
  teacher_id uuid,
  full_name text,
  display_name text,
  avatar_url text,
  subject text,
  level text,
  hourly_rate numeric,
  rating numeric,
  distance_km numeric
)
language sql
stable
as $$
  select
    tp.id,
    tp.full_name,
    tp.display_name,
    tp.avatar_url,
    ts.subject,
    ts.level,
    coalesce(ts.price_per_hour, tp.hourly_rate),
    tp.rating,
    case
      when p_lat is not null and p_lng is not null and tp.location is not null
      then round(
        (st_distance(
          tp.location,
          st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography
        ) / 1000)::numeric, 2
      )
      else null
    end as distance_km
  from berries_teacher_profiles tp
  join berries_teacher_subjects ts on ts.teacher_id = tp.id
  where tp.verification_status = 'approved'
    and lower(ts.subject) = lower(p_subject)
    and (p_level is null or lower(ts.level) = lower(p_level))
    and (
      p_lat is null
      or p_lng is null
      or tp.location is null
      or st_dwithin(
        tp.location,
        st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
        p_radius_km * 1000
      )
    )
  order by tp.rating desc, distance_km nulls last;
$$;

insert into storage.buckets (id, name, public)
values
  ('teacher-avatars', 'teacher-avatars', true),
  ('teacher-verifications', 'teacher-verifications', false),
  ('teacher-materials', 'teacher-materials', false),
  ('teacher-whiteboards', 'teacher-whiteboards', false),
  ('teacher-recordings', 'teacher-recordings', false),
  ('teacher-chat-attachments', 'teacher-chat-attachments', false)
on conflict (id) do nothing;

alter table berries_teacher_profiles enable row level security;
alter table berries_teacher_subjects enable row level security;
alter table berries_teacher_availability enable row level security;
alter table berries_teacher_requests enable row level security;
alter table berries_teacher_request_offers enable row level security;
alter table berries_teacher_lessons enable row level security;
alter table berries_teacher_classrooms enable row level security;
alter table berries_teacher_classroom_participants enable row level security;
alter table berries_teacher_whiteboards enable row level security;
alter table berries_teacher_whiteboard_actions enable row level security;
alter table berries_teacher_classroom_messages enable row level security;
alter table berries_teacher_student_notes enable row level security;
alter table berries_teacher_materials enable row level security;
alter table berries_teacher_lesson_materials enable row level security;
alter table berries_teacher_recordings enable row level security;
alter table berries_teacher_payments enable row level security;
alter table berries_teacher_material_purchases enable row level security;
alter table berries_teacher_reviews enable row level security;
alter table berries_teacher_disputes enable row level security;
alter table berries_teacher_verifications enable row level security;
alter table berries_teacher_live_locations enable row level security;

drop policy if exists "teachers can manage own profile" on berries_teacher_profiles;
create policy "teachers can manage own profile" on berries_teacher_profiles
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "approved teacher profiles are visible" on berries_teacher_profiles;
create policy "approved teacher profiles are visible" on berries_teacher_profiles
for select using (verification_status = 'approved' or auth.uid() = user_id);

drop policy if exists "teacher subjects visible" on berries_teacher_subjects;
create policy "teacher subjects visible" on berries_teacher_subjects
for select using (true);

drop policy if exists "teachers manage own subjects" on berries_teacher_subjects;
create policy "teachers manage own subjects" on berries_teacher_subjects
for all using (teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid()))
with check (teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid()));

drop policy if exists "students create teacher requests" on berries_teacher_requests;
create policy "students create teacher requests" on berries_teacher_requests
for insert with check (auth.uid() = student_id);

drop policy if exists "students see own teacher requests" on berries_teacher_requests;
create policy "students see own teacher requests" on berries_teacher_requests
for select using (
  auth.uid() = student_id
  or requested_teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid())
  or accepted_teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid())
  or status = 'open'
);

drop policy if exists "students update own open requests" on berries_teacher_requests;
create policy "students update own open requests" on berries_teacher_requests
for update using (auth.uid() = student_id) with check (auth.uid() = student_id);

drop policy if exists "teachers see offers related to them" on berries_teacher_request_offers;
create policy "teachers see offers related to them" on berries_teacher_request_offers
for select using (teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid()));

drop policy if exists "teachers create offers" on berries_teacher_request_offers;
create policy "teachers create offers" on berries_teacher_request_offers
for insert with check (teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid()));

drop policy if exists "lesson participants can see lessons" on berries_teacher_lessons;
create policy "lesson participants can see lessons" on berries_teacher_lessons
for select using (
  auth.uid() = student_id
  or teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid())
);

drop policy if exists "classroom participants can see classroom" on berries_teacher_classrooms;
create policy "classroom participants can see classroom" on berries_teacher_classrooms
for select using (
  lesson_id in (
    select id from berries_teacher_lessons
    where student_id = auth.uid()
       or teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid())
  )
);

drop policy if exists "participants can see classroom participants" on berries_teacher_classroom_participants;
create policy "participants can see classroom participants" on berries_teacher_classroom_participants
for select using (
  classroom_id in (
    select cp.classroom_id
    from berries_teacher_classroom_participants cp
    where cp.user_id = auth.uid()
  )
);

drop policy if exists "participants can chat" on berries_teacher_classroom_messages;
create policy "participants can chat" on berries_teacher_classroom_messages
for all using (
  classroom_id in (select classroom_id from berries_teacher_classroom_participants where user_id = auth.uid())
) with check (
  classroom_id in (select classroom_id from berries_teacher_classroom_participants where user_id = auth.uid())
);

drop policy if exists "participants can view whiteboards" on berries_teacher_whiteboards;
create policy "participants can view whiteboards" on berries_teacher_whiteboards
for select using (
  classroom_id in (select classroom_id from berries_teacher_classroom_participants where user_id = auth.uid())
);

drop policy if exists "participants can add whiteboard actions" on berries_teacher_whiteboard_actions;
create policy "participants can add whiteboard actions" on berries_teacher_whiteboard_actions
for insert with check (
  whiteboard_id in (
    select wb.id
    from berries_teacher_whiteboards wb
    join berries_teacher_classroom_participants cp on cp.classroom_id = wb.classroom_id
    where cp.user_id = auth.uid()
  )
);

drop policy if exists "students manage own notes" on berries_teacher_student_notes;
create policy "students manage own notes" on berries_teacher_student_notes
for all using (auth.uid() = student_id) with check (auth.uid() = student_id);

drop policy if exists "teachers manage own materials" on berries_teacher_materials;
create policy "teachers manage own materials" on berries_teacher_materials
for all using (teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid()))
with check (teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid()));

drop policy if exists "students see free materials" on berries_teacher_materials;
create policy "students see free materials" on berries_teacher_materials
for select using (visibility in ('free', 'students_only', 'premium'));

drop policy if exists "lesson participants see recordings" on berries_teacher_recordings;
create policy "lesson participants see recordings" on berries_teacher_recordings
for select using (
  lesson_id in (
    select id from berries_teacher_lessons
    where student_id = auth.uid()
       or teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid())
  )
);

drop policy if exists "users see own payments" on berries_teacher_payments;
create policy "users see own payments" on berries_teacher_payments
for select using (
  auth.uid() = student_id
  or teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid())
);

drop policy if exists "students create reviews" on berries_teacher_reviews;
create policy "students create reviews" on berries_teacher_reviews
for insert with check (auth.uid() = student_id);

drop policy if exists "users see related disputes" on berries_teacher_disputes;
create policy "users see related disputes" on berries_teacher_disputes
for select using (
  auth.uid() = opened_by
  or auth.uid() = student_id
  or teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid())
);

drop policy if exists "users create disputes" on berries_teacher_disputes;
create policy "users create disputes" on berries_teacher_disputes
for insert with check (auth.uid() = opened_by);

drop policy if exists "teachers manage own verification" on berries_teacher_verifications;
create policy "teachers manage own verification" on berries_teacher_verifications
for all using (teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid()))
with check (teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid()));

drop policy if exists "teachers manage own live location" on berries_teacher_live_locations;
create policy "teachers manage own live location" on berries_teacher_live_locations
for all using (teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid()))
with check (teacher_id in (select id from berries_teacher_profiles where user_id = auth.uid()));

drop policy if exists "public teacher avatars read" on storage.objects;
create policy "public teacher avatars read" on storage.objects
for select using (bucket_id = 'teacher-avatars');

drop policy if exists "users upload teacher avatars" on storage.objects;
create policy "users upload teacher avatars" on storage.objects
for insert with check (bucket_id = 'teacher-avatars' and auth.role() = 'authenticated');

drop policy if exists "teacher private files upload" on storage.objects;
create policy "teacher private files upload" on storage.objects
for insert with check (
  bucket_id in (
    'teacher-verifications',
    'teacher-materials',
    'teacher-whiteboards',
    'teacher-recordings',
    'teacher-chat-attachments'
  )
  and auth.role() = 'authenticated'
);

drop policy if exists "authenticated users read protected teacher files" on storage.objects;
create policy "authenticated users read protected teacher files" on storage.objects
for select using (
  bucket_id in (
    'teacher-materials',
    'teacher-whiteboards',
    'teacher-recordings',
    'teacher-chat-attachments'
  )
  and auth.role() = 'authenticated'
);

drop policy if exists "teacher verification private read" on storage.objects;
create policy "teacher verification private read" on storage.objects
for select using (bucket_id = 'teacher-verifications' and auth.role() = 'authenticated');

do $$ begin
  alter publication supabase_realtime add table berries_teacher_requests;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table berries_teacher_request_offers;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table berries_teacher_lessons;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table berries_teacher_classrooms;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table berries_teacher_classroom_participants;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table berries_teacher_whiteboard_actions;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table berries_teacher_classroom_messages;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table berries_teacher_live_locations;
exception when duplicate_object then null; end $$;
