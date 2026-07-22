-- Berries Classroom OS — Recovery + Connected Display
-- Safe to run once after the Phase 1, Phase 2 and Phase 3 migrations.
begin;

-- Repair the missing student cancel action shown by PostgREST/schema cache.
create or replace function public.cancel_teacher_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_lesson_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  update berries_teacher_requests r set status = 'cancelled', updated_at = now()
  where r.id = p_request_id and r.student_id = auth.uid()
    and r.status::text in ('open', 'accepted', 'scheduled', 'classroom_ready')
  returning (select l.id from berries_teacher_lessons l where l.request_id = r.id) into v_lesson_id;
  if not found then raise exception 'Request cannot be cancelled'; end if;
  if v_lesson_id is not null then
    update berries_teacher_lessons set status = 'cancelled', updated_at = now() where id = v_lesson_id;
    update berries_teacher_classrooms set status = 'ended', ended_at = coalesce(ended_at, now()), updated_at = now() where lesson_id = v_lesson_id;
    update berries_teacher_payments set status = 'refunded', refunded_at = now() where lesson_id = v_lesson_id and status::text in ('paid','held');
  end if;
end $$;
revoke all on function public.cancel_teacher_request(uuid) from public;
grant execute on function public.cancel_teacher_request(uuid) to authenticated;

-- Old lesson screens now read and send chat through the same secured classroom
-- RPCs as the live classroom. Keep SELECT for realtime delivery only.
grant select on table public.berries_teacher_classroom_messages to authenticated;
grant execute on function public.send_teacher_classroom_message_phase2(uuid,text,text,uuid,text,text,uuid) to authenticated;
grant execute on function public.get_teacher_classroom_messages_phase3(uuid) to authenticated;

-- Repair private classroom storage. Files always use:
-- auth.uid()/classroom-id/file-name
insert into storage.buckets(id, name, public, file_size_limit)
values ('berries-classroom-files', 'berries-classroom-files', false, 104857600)
on conflict (id) do update set public = false, file_size_limit = 104857600;

drop policy if exists "classroom users upload own phase2 files" on storage.objects;
create policy "classroom users upload own phase2 files" on storage.objects
for insert to authenticated with check (
  bucket_id = 'berries-classroom-files'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (
    select 1 from public.berries_teacher_classrooms c
    where c.id::text = (storage.foldername(name))[2]
      and public.is_teacher_classroom_member(c.id, auth.uid())
  )
);
drop policy if exists "classroom users read authorized phase2 files" on storage.objects;
create policy "classroom users read authorized phase2 files" on storage.objects
for select to authenticated using (
  bucket_id = 'berries-classroom-files'
  and exists (
    select 1 from public.berries_teacher_classroom_materials m
    where m.storage_bucket = bucket_id and m.storage_path = name
      and public.can_access_teacher_classroom_material_phase2(m.id, auth.uid())
  )
);
drop policy if exists "classroom users delete own phase2 files" on storage.objects;
create policy "classroom users delete own phase2 files" on storage.objects
for delete to authenticated using (
  bucket_id = 'berries-classroom-files'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- A display session is a short-lived, view-only pairing between a teacher's
-- classroom and a TV/laptop/projector. The six-digit code is the secret.
create table if not exists public.berries_teacher_classroom_display_sessions (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.berries_teacher_classrooms(id) on delete cascade,
  code text not null unique check (code ~ '^[0-9]{6}$'),
  created_by uuid not null references auth.users(id) on delete cascade,
  active boolean not null default true,
  expires_at timestamptz not null default (now() + interval '8 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists berries_classroom_one_active_display
on public.berries_teacher_classroom_display_sessions(classroom_id) where active;
alter table public.berries_teacher_classroom_display_sessions enable row level security;

drop policy if exists "teacher manages connected classroom display" on public.berries_teacher_classroom_display_sessions;
create policy "teacher manages connected classroom display"
on public.berries_teacher_classroom_display_sessions for all to authenticated
using (public.is_teacher_classroom_teacher(classroom_id, auth.uid()))
with check (created_by = auth.uid() and public.is_teacher_classroom_teacher(classroom_id, auth.uid()));

create or replace function public.create_teacher_classroom_display_phase3(p_classroom_id uuid)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare v_code text; v_row public.berries_teacher_classroom_display_sessions%rowtype; v_tries integer := 0;
begin
  if not public.is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then raise exception 'Only the lesson teacher can connect a classroom display'; end if;
  update public.berries_teacher_classroom_display_sessions set active=false, updated_at=now()
  where classroom_id=p_classroom_id and active;
  loop
    v_code := lpad(floor(random()*1000000)::integer::text, 6, '0');
    exit when not exists(select 1 from public.berries_teacher_classroom_display_sessions where code=v_code and expires_at>now());
    v_tries := v_tries + 1;
    if v_tries > 20 then raise exception 'Could not allocate a display code'; end if;
  end loop;
  insert into public.berries_teacher_classroom_display_sessions(classroom_id,code,created_by)
  values(p_classroom_id,v_code,auth.uid()) returning * into v_row;
  return jsonb_build_object('code',v_row.code,'expiresAt',v_row.expires_at);
end $$;

create or replace function public.close_teacher_classroom_display_phase3(p_classroom_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then raise exception 'Only the lesson teacher can stop the classroom display'; end if;
  update public.berries_teacher_classroom_display_sessions set active=false,updated_at=now()
  where classroom_id=p_classroom_id and active;
end $$;

-- This is intentionally safe for anon: it exposes only the board snapshot,
-- board action log and lesson title when the caller knows an active code. It
-- never exposes student ids, chat, video, files, payments or profile data.
create or replace function public.get_teacher_classroom_display_state_phase3(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_session public.berries_teacher_classroom_display_sessions%rowtype; v_board public.berries_teacher_whiteboards%rowtype; v_title text; v_actions jsonb;
begin
  select * into v_session from public.berries_teacher_classroom_display_sessions
  where code=btrim(p_code) and active and expires_at>now() order by created_at desc limit 1;
  if v_session.id is null then return jsonb_build_object('active',false); end if;
  select * into v_board from public.berries_teacher_whiteboards where classroom_id=v_session.classroom_id order by created_at asc limit 1;
  select coalesce(l.subject,'Live lesson') into v_title
  from public.berries_teacher_classrooms c join public.berries_teacher_lessons l on l.id=c.lesson_id
  where c.id=v_session.classroom_id;
  select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at),'[]'::jsonb) into v_actions
  from public.berries_teacher_whiteboard_actions a
  where a.whiteboard_id=v_board.id
    and (not (coalesce(v_board.snapshot,'{}'::jsonb) ? 'actionCursor')
      or nullif(v_board.snapshot->>'actionCursor','') is null
      or a.created_at > (v_board.snapshot->>'actionCursor')::timestamptz);
  return jsonb_build_object(
    'active',true,
    'lessonTitle',v_title,
    'snapshot',case when coalesce(v_board.snapshot,'{}'::jsonb) ? 'version' then v_board.snapshot else null end,
    'actions',v_actions,
    'expiresAt',v_session.expires_at
  );
end $$;

revoke all on table public.berries_teacher_classroom_display_sessions from anon, authenticated;
grant select,insert,update,delete on table public.berries_teacher_classroom_display_sessions to authenticated;
revoke all on function public.create_teacher_classroom_display_phase3(uuid) from public;
revoke all on function public.close_teacher_classroom_display_phase3(uuid) from public;
revoke all on function public.get_teacher_classroom_display_state_phase3(text) from public;
grant execute on function public.create_teacher_classroom_display_phase3(uuid) to authenticated;
grant execute on function public.close_teacher_classroom_display_phase3(uuid) to authenticated;
grant execute on function public.get_teacher_classroom_display_state_phase3(text) to anon, authenticated;

alter table public.berries_teacher_whiteboard_actions replica identity full;
alter table public.berries_teacher_classroom_messages replica identity full;
alter table public.berries_teacher_classroom_material_shares replica identity full;
alter table public.berries_teacher_classroom_presentations replica identity full;
do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_whiteboard_actions') then alter publication supabase_realtime add table public.berries_teacher_whiteboard_actions; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_classroom_messages') then alter publication supabase_realtime add table public.berries_teacher_classroom_messages; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_classroom_material_shares') then alter publication supabase_realtime add table public.berries_teacher_classroom_material_shares; end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='berries_teacher_classroom_presentations') then alter publication supabase_realtime add table public.berries_teacher_classroom_presentations; end if;
end $$;

notify pgrst, 'reload schema';
commit;
