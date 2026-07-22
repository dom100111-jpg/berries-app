-- Secure the private-teacher class lifecycle and keep every transition atomic.

alter type whiteboard_action_type add value if not exists 'draw';
alter type whiteboard_action_type add value if not exists 'highlighter';
alter type whiteboard_action_type add value if not exists 'line';
alter type whiteboard_action_type add value if not exists 'arrow';
alter type whiteboard_action_type add value if not exists 'math';
alter type whiteboard_action_type add value if not exists 'ruler';
alter type whiteboard_action_type add value if not exists 'graph';
alter type whiteboard_action_type add value if not exists 'save';

alter table berries_teacher_lessons
  add column if not exists schedule_status text not null default 'pending',
  add column if not exists schedule_proposed_at timestamptz,
  add column if not exists schedule_confirmed_at timestamptz;

do $$ begin
  alter table berries_teacher_lessons add constraint teacher_lesson_schedule_status_check
  check (schedule_status in ('pending', 'proposed', 'confirmed', 'declined'));
exception when duplicate_object then null; end $$;

update berries_teacher_lessons set
  schedule_status = 'confirmed',
  schedule_confirmed_at = coalesce(schedule_confirmed_at, updated_at, created_at)
where status in ('scheduled', 'classroom_ready', 'in_progress', 'completed')
  and schedule_status <> 'confirmed';

delete from berries_teacher_verifications older
using berries_teacher_verifications newer
where older.teacher_id = newer.teacher_id
  and (older.created_at, older.id) < (newer.created_at, newer.id);

create unique index if not exists uq_teacher_verifications_teacher
  on berries_teacher_verifications(teacher_id);

create or replace function is_private_teacher_admin(p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, auth as $$
  select coalesce(current_setting('request.jwt.claim.role', true) = 'service_role', false)
    or public.is_platform_admin()
    or exists (
      select 1 from berries_service_admins a
      where a.user_id = p_user_id and a.status = 'active'
        and a.service_type in ('private-teacher', 'all', 'platform')
        and a.role in ('platform_admin', 'service_admin', 'country_admin', 'city_admin')
    );
$$;

create or replace function protect_teacher_profile_managed_fields()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_private_teacher_admin(auth.uid()) then
    if tg_op = 'INSERT' then
      if auth.uid() is null or new.user_id <> auth.uid() then
        raise exception 'A teacher profile can only be created for the signed-in user';
      end if;
      new.verification_status := 'pending';
      new.rating := 0;
      new.total_reviews := 0;
      new.total_lessons := 0;
    else
      new.user_id := old.user_id;
      new.verification_status := old.verification_status;
      new.rating := old.rating;
      new.total_reviews := old.total_reviews;
      new.total_lessons := old.total_lessons;
    end if;
  end if;
  return new;
end; $$;

drop trigger if exists trg_protect_teacher_profile_managed_fields on berries_teacher_profiles;
create trigger trg_protect_teacher_profile_managed_fields
before insert or update on berries_teacher_profiles
for each row execute function protect_teacher_profile_managed_fields();

create or replace function protect_teacher_verification_review_fields()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_private_teacher_admin(auth.uid()) then
    if tg_op = 'INSERT' then
      new.status := 'pending';
      new.rejection_reason := null;
    else
      if new.status <> 'pending' then new.status := old.status; end if;
      new.rejection_reason := old.rejection_reason;
    end if;
  end if;
  return new;
end; $$;

drop trigger if exists trg_protect_teacher_verification_review_fields on berries_teacher_verifications;
create trigger trg_protect_teacher_verification_review_fields
before insert or update on berries_teacher_verifications
for each row execute function protect_teacher_verification_review_fields();

create or replace function accept_teacher_request(
  p_request_id uuid,
  p_teacher_id uuid,
  p_message text default null,
  p_price numeric default null,
  p_start timestamptz default null,
  p_end timestamptz default null
)
returns table (request_id uuid, lesson_id uuid, classroom_id uuid, accepted boolean)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_request berries_teacher_requests%rowtype;
  v_offer_id uuid;
  v_lesson_id uuid;
  v_classroom_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;

  if not exists (
    select 1 from berries_teacher_profiles p
    where p.id = p_teacher_id
      and p.user_id = auth.uid()
      and p.verification_status = 'approved'
  ) then raise exception 'Approved teacher profile required'; end if;

  select * into v_request
  from berries_teacher_requests
  where id = p_request_id
  for update;

  if not found then raise exception 'Request not found'; end if;
  if v_request.status <> 'open' then raise exception 'Request is no longer open'; end if;
  if v_request.expires_at is not null and v_request.expires_at <= now() then
    update berries_teacher_requests set status = 'expired' where id = p_request_id;
    return query select p_request_id, null::uuid, null::uuid, false;
    return;
  end if;
  if v_request.requested_teacher_id is not null and v_request.requested_teacher_id <> p_teacher_id then
    raise exception 'Request is reserved for another teacher';
  end if;
  if not exists (
    select 1 from berries_teacher_subjects s
    where s.teacher_id = p_teacher_id
      and lower(btrim(s.subject)) = lower(btrim(v_request.subject))
      and (v_request.level is null or s.level is null or lower(btrim(s.level)) = lower(btrim(v_request.level)))
  ) then raise exception 'This request does not match your teaching subjects'; end if;
  if p_start is not null and p_end is not null and p_end <= p_start then
    raise exception 'Lesson end must be after its start';
  end if;

  insert into berries_teacher_request_offers
    (request_id, teacher_id, message, proposed_price, proposed_start, proposed_end, status)
  values (p_request_id, p_teacher_id, p_message, p_price, p_start, p_end, 'accepted')
  on conflict on constraint berries_teacher_request_offers_request_id_teacher_id_key do update set
    status = 'accepted', message = excluded.message,
    proposed_price = excluded.proposed_price,
    proposed_start = excluded.proposed_start,
    proposed_end = excluded.proposed_end, updated_at = now()
  returning id into v_offer_id;

  update berries_teacher_requests set
    status = 'accepted', accepted_teacher_id = p_teacher_id,
    accepted_offer_id = v_offer_id, locked_at = now()
  where id = p_request_id;

  update berries_teacher_request_offers o set status = 'rejected', updated_at = now()
  where o.request_id = p_request_id and o.teacher_id <> p_teacher_id and o.status = 'pending';

  insert into berries_teacher_lessons
    (request_id, student_id, teacher_id, subject, lesson_mode, lesson_type,
     scheduled_start, scheduled_end, status, price, currency)
  values
    (p_request_id, v_request.student_id, p_teacher_id, v_request.subject,
     v_request.lesson_mode, v_request.lesson_type,
     coalesce(p_start, v_request.preferred_start), coalesce(p_end, v_request.preferred_end),
     'accepted', coalesce(p_price, v_request.budget), v_request.currency)
  returning id into v_lesson_id;

  insert into berries_teacher_classrooms (lesson_id, teacher_id, status, external_view_expires_at)
  values (v_lesson_id, p_teacher_id, 'waiting', now() + interval '24 hours')
  returning id into v_classroom_id;

  insert into berries_teacher_classroom_participants (classroom_id, user_id, role, can_draw)
  values
    (v_classroom_id, v_request.student_id, 'student', false),
    (v_classroom_id, auth.uid(), 'teacher', true)
  on conflict do nothing;

  insert into berries_teacher_whiteboards (classroom_id, title)
  values (v_classroom_id, 'Lesson Whiteboard');

  return query select p_request_id, v_lesson_id, v_classroom_id, true;
end;
$$;

create or replace function schedule_teacher_lesson(p_lesson_id uuid, p_start timestamptz, p_end timestamptz)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_request_id uuid;
begin
  if p_start is null or p_end is null or p_end <= p_start or p_start <= now() then
    raise exception 'Choose a valid start and end time';
  end if;
  if exists (
    select 1 from berries_teacher_lessons mine
    join berries_teacher_lessons busy on busy.teacher_id = mine.teacher_id and busy.id <> mine.id
    where mine.id = p_lesson_id
      and busy.status in ('scheduled', 'classroom_ready', 'in_progress')
      and busy.schedule_status = 'confirmed'
      and tstzrange(busy.scheduled_start, busy.scheduled_end, '[)') && tstzrange(p_start, p_end, '[)')
  ) then raise exception 'This time overlaps another confirmed lesson'; end if;
  update berries_teacher_lessons l set
    status = 'accepted',
    scheduled_start = p_start, scheduled_end = p_end,
    schedule_status = 'proposed', schedule_proposed_at = now(), schedule_confirmed_at = null
  where l.id = p_lesson_id and l.status in ('accepted', 'scheduled')
    and l.teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  returning l.request_id into v_request_id;
  if not found then raise exception 'Lesson cannot be scheduled by this user'; end if;
  update berries_teacher_requests set status = 'accepted' where id = v_request_id;
end; $$;

create or replace function respond_to_teacher_schedule(p_lesson_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public, auth as $$
declare
  v_lesson berries_teacher_lessons%rowtype;
begin
  select * into v_lesson from berries_teacher_lessons l
  where l.id = p_lesson_id and l.student_id = auth.uid()
    and l.status in ('accepted', 'scheduled') and l.schedule_status = 'proposed'
  for update;
  if not found then raise exception 'Schedule proposal cannot be changed'; end if;

  if p_accept then
    perform pg_advisory_xact_lock(hashtextextended(v_lesson.teacher_id::text, 0));
    perform pg_advisory_xact_lock(hashtextextended(v_lesson.student_id::text, 1));
    if exists (
      select 1 from berries_teacher_lessons busy
      where busy.id <> v_lesson.id and busy.schedule_status = 'confirmed'
        and busy.status in ('scheduled', 'classroom_ready', 'in_progress')
        and (busy.teacher_id = v_lesson.teacher_id or busy.student_id = v_lesson.student_id)
        and tstzrange(busy.scheduled_start, busy.scheduled_end, '[)')
          && tstzrange(v_lesson.scheduled_start, v_lesson.scheduled_end, '[)')
    ) then raise exception 'This class time now overlaps another confirmed lesson'; end if;
    update berries_teacher_lessons set
      status = 'scheduled', schedule_status = 'confirmed', schedule_confirmed_at = now()
    where id = v_lesson.id;
    update berries_teacher_requests r set
      status = 'scheduled',
      preferred_start = v_lesson.scheduled_start,
      preferred_end = v_lesson.scheduled_end
    where r.id = v_lesson.request_id;
  else
    update berries_teacher_lessons set schedule_status = 'declined', schedule_confirmed_at = null
    where id = v_lesson.id;
  end if;
end; $$;

create or replace function open_teacher_classroom(p_lesson_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_request_id uuid;
begin
  update berries_teacher_lessons l set status = 'classroom_ready'
  where l.id = p_lesson_id and l.status in ('scheduled', 'classroom_ready')
    and l.schedule_status = 'confirmed'
    and l.teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  returning l.request_id into v_request_id;
  if not found then raise exception 'Classroom cannot be opened by this user'; end if;
  update berries_teacher_requests set status = 'classroom_ready' where id = v_request_id;
  update berries_teacher_classrooms set status = 'waiting' where lesson_id = p_lesson_id;
end; $$;

create or replace function start_teacher_lesson(p_lesson_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_request_id uuid;
begin
  update berries_teacher_lessons l set status = 'in_progress', actual_start = coalesce(actual_start, now())
  where l.id = p_lesson_id and l.status in ('scheduled', 'classroom_ready')
    and l.schedule_status = 'confirmed'
    and l.teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  returning l.request_id into v_request_id;
  if not found then raise exception 'Lesson cannot be started by this user'; end if;
  update berries_teacher_requests set status = 'in_progress' where id = v_request_id;
  update berries_teacher_classrooms set status = 'live', started_at = coalesce(started_at, now()) where lesson_id = p_lesson_id;
end; $$;

create or replace function complete_teacher_lesson(p_lesson_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_request_id uuid;
begin
  update berries_teacher_lessons l set status = 'completed', actual_end = coalesce(actual_end, now())
  where l.id = p_lesson_id and l.status = 'in_progress'
    and l.teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  returning l.request_id into v_request_id;
  if not found then raise exception 'Lesson cannot be completed by this user'; end if;
  update berries_teacher_requests set status = 'completed' where id = v_request_id;
  update berries_teacher_classrooms set status = 'ended', ended_at = coalesce(ended_at, now()) where lesson_id = p_lesson_id;
  -- Completion never bypasses the platform: only already-captured funds may be released.
  update berries_teacher_payments set status = 'released', released_at = now()
  where lesson_id = p_lesson_id and status in ('paid', 'held');
end; $$;

revoke all on function accept_teacher_request(uuid, uuid, text, numeric, timestamptz, timestamptz) from public;
revoke all on function schedule_teacher_lesson(uuid, timestamptz, timestamptz) from public;
revoke all on function respond_to_teacher_schedule(uuid, boolean) from public;
revoke all on function open_teacher_classroom(uuid) from public;
revoke all on function start_teacher_lesson(uuid) from public;
revoke all on function complete_teacher_lesson(uuid) from public;
grant execute on function accept_teacher_request(uuid, uuid, text, numeric, timestamptz, timestamptz) to authenticated;
grant execute on function schedule_teacher_lesson(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function respond_to_teacher_schedule(uuid, boolean) to authenticated;
grant execute on function open_teacher_classroom(uuid) to authenticated;
grant execute on function start_teacher_lesson(uuid) to authenticated;
grant execute on function complete_teacher_lesson(uuid) to authenticated;

create or replace function is_teacher_classroom_member(p_classroom_id uuid, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from berries_teacher_classroom_participants cp
    where cp.classroom_id = p_classroom_id and cp.user_id = p_user_id and cp.left_at is null
  );
$$;

create or replace function is_teacher_classroom_teacher(p_classroom_id uuid, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from berries_teacher_classrooms c
    join berries_teacher_profiles p on p.id = c.teacher_id
    where c.id = p_classroom_id and p.user_id = p_user_id
  );
$$;

create or replace function can_write_teacher_whiteboard(p_whiteboard_id uuid, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from berries_teacher_whiteboards wb
    join berries_teacher_classroom_participants cp on cp.classroom_id = wb.classroom_id
    where wb.id = p_whiteboard_id and cp.user_id = p_user_id and cp.left_at is null
      and (cp.role = 'teacher' or cp.can_draw)
  );
$$;

create or replace function set_teacher_participant_draw_permission(
  p_classroom_id uuid, p_participant_id uuid, p_can_draw boolean
)
returns berries_teacher_classroom_participants
language plpgsql security definer set search_path = public, auth as $$
declare v_participant berries_teacher_classroom_participants%rowtype;
begin
  if not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then
    raise exception 'Only the lesson teacher can change writing permission';
  end if;
  update berries_teacher_classroom_participants cp
  set can_draw = p_can_draw
  where cp.id = p_participant_id and cp.classroom_id = p_classroom_id and cp.role <> 'teacher'
  returning cp.* into v_participant;
  if not found then raise exception 'Student participant not found'; end if;
  return v_participant;
end; $$;

create or replace function generate_teacher_classroom_external_link(p_classroom_id uuid)
returns text language plpgsql security definer set search_path = public, auth as $$
declare v_token text;
begin
  if not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then
    raise exception 'Only the lesson teacher can create a classroom display link';
  end if;
  v_token := encode(gen_random_bytes(32), 'hex');
  update berries_teacher_classrooms set
    external_view_token = v_token,
    external_view_expires_at = now() + interval '24 hours'
  where id = p_classroom_id;
  if not found then raise exception 'Classroom not found'; end if;
  return v_token;
end; $$;

create or replace function attach_teacher_material_to_lesson(p_lesson_id uuid, p_material_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not exists (
    select 1 from berries_teacher_lessons l
    join berries_teacher_profiles p on p.id = l.teacher_id
    join berries_teacher_materials m on m.teacher_id = l.teacher_id
    where l.id = p_lesson_id and m.id = p_material_id and p.user_id = auth.uid()
  ) then raise exception 'You cannot attach this material to the lesson'; end if;
  insert into berries_teacher_lesson_materials (lesson_id, material_id)
  values (p_lesson_id, p_material_id) on conflict do nothing;
end; $$;

create or replace function cancel_teacher_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_lesson_id uuid;
begin
  update berries_teacher_requests r set status = 'cancelled'
  where r.id = p_request_id and r.student_id = auth.uid()
    and r.status in ('open', 'accepted', 'scheduled', 'classroom_ready')
  returning (select l.id from berries_teacher_lessons l where l.request_id = r.id) into v_lesson_id;
  if not found then raise exception 'Request cannot be cancelled'; end if;
  if v_lesson_id is not null then
    update berries_teacher_lessons set status = 'cancelled' where id = v_lesson_id;
    update berries_teacher_classrooms set status = 'ended', ended_at = coalesce(ended_at, now())
    where lesson_id = v_lesson_id;
    update berries_teacher_payments set status = 'refunded', refunded_at = now()
    where lesson_id = v_lesson_id and status in ('paid', 'held');
  end if;
end; $$;

revoke all on function is_teacher_classroom_member(uuid, uuid) from public;
revoke all on function is_teacher_classroom_teacher(uuid, uuid) from public;
revoke all on function can_write_teacher_whiteboard(uuid, uuid) from public;
revoke all on function set_teacher_participant_draw_permission(uuid, uuid, boolean) from public;
revoke all on function generate_teacher_classroom_external_link(uuid) from public;
revoke all on function attach_teacher_material_to_lesson(uuid, uuid) from public;
revoke all on function cancel_teacher_request(uuid) from public;
grant execute on function is_teacher_classroom_member(uuid, uuid) to authenticated;
grant execute on function is_teacher_classroom_teacher(uuid, uuid) to authenticated;
grant execute on function can_write_teacher_whiteboard(uuid, uuid) to authenticated;
grant execute on function set_teacher_participant_draw_permission(uuid, uuid, boolean) to authenticated;
grant execute on function generate_teacher_classroom_external_link(uuid) to authenticated;
grant execute on function attach_teacher_material_to_lesson(uuid, uuid) to authenticated;
grant execute on function cancel_teacher_request(uuid) to authenticated;

-- Open requests are visible only to approved teachers who actually teach the
-- requested subject (and level, when both sides specify one).
drop policy if exists "students see own teacher requests" on berries_teacher_requests;
create policy "students and matching teachers see requests" on berries_teacher_requests
for select using (
  auth.uid() = student_id
  or accepted_teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  or requested_teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  or (
    status = 'open' and (requested_teacher_id is null or requested_teacher_id in (
      select p.id from berries_teacher_profiles p where p.user_id = auth.uid()
    )) and exists (
      select 1 from berries_teacher_profiles p
      join berries_teacher_subjects s on s.teacher_id = p.id
      where p.user_id = auth.uid() and p.verification_status = 'approved'
        and lower(btrim(s.subject)) = lower(btrim(berries_teacher_requests.subject))
        and (berries_teacher_requests.level is null or s.level is null
          or lower(btrim(s.level)) = lower(btrim(berries_teacher_requests.level)))
    )
  )
);

drop policy if exists "students create teacher requests" on berries_teacher_requests;
create policy "students create safe open teacher requests" on berries_teacher_requests
for insert with check (
  auth.uid() = student_id and status = 'open'
  and accepted_teacher_id is null and accepted_offer_id is null and locked_at is null
);

drop policy if exists "students update own open requests" on berries_teacher_requests;

create policy "private teacher admins view requests" on berries_teacher_requests
for select using (is_private_teacher_admin(auth.uid()));

create policy "private teacher admins manage profiles" on berries_teacher_profiles
for all using (is_private_teacher_admin(auth.uid())) with check (is_private_teacher_admin(auth.uid()));

drop policy if exists "teachers manage own verification" on berries_teacher_verifications;
create policy "teachers view own verification" on berries_teacher_verifications
for select using (
  teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  or is_private_teacher_admin(auth.uid())
);
create policy "teachers submit own verification" on berries_teacher_verifications
for insert with check (
  teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
);
create policy "teachers update own verification documents" on berries_teacher_verifications
for update using (
  teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  or is_private_teacher_admin(auth.uid())
) with check (
  teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  or is_private_teacher_admin(auth.uid())
);

create policy "teachers manage own availability" on berries_teacher_availability
for all using (
  teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
) with check (
  teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  and start_time < end_time
);

drop policy if exists "participants can add whiteboard actions" on berries_teacher_whiteboard_actions;
create policy "participants can add permitted whiteboard actions" on berries_teacher_whiteboard_actions
for insert with check (
  user_id = auth.uid() and can_write_teacher_whiteboard(whiteboard_id, auth.uid())
);

drop policy if exists "participants can see classroom participants" on berries_teacher_classroom_participants;
create policy "classroom members see participants" on berries_teacher_classroom_participants
for select using (is_teacher_classroom_member(classroom_id, auth.uid()));

drop policy if exists "participants can chat" on berries_teacher_classroom_messages;
drop policy if exists "classroom members read chat" on berries_teacher_classroom_messages;
drop policy if exists "classroom members send chat" on berries_teacher_classroom_messages;
create policy "classroom members read chat" on berries_teacher_classroom_messages
for select using (is_teacher_classroom_member(classroom_id, auth.uid()));
create policy "classroom members send chat" on berries_teacher_classroom_messages
for insert with check (
  sender_id = auth.uid() and is_teacher_classroom_member(classroom_id, auth.uid())
);

drop policy if exists "participants can view whiteboards" on berries_teacher_whiteboards;
create policy "classroom members view whiteboards" on berries_teacher_whiteboards
for select using (is_teacher_classroom_member(classroom_id, auth.uid()));

create policy "classroom members read whiteboard actions" on berries_teacher_whiteboard_actions
for select using (
  exists (
    select 1 from berries_teacher_whiteboards wb
    where wb.id = whiteboard_id and is_teacher_classroom_member(wb.classroom_id, auth.uid())
  )
);

create policy "lesson participants view attached materials" on berries_teacher_lesson_materials
for select using (
  exists (
    select 1 from berries_teacher_lessons l
    where l.id = lesson_id and (
      l.student_id = auth.uid()
      or l.teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
    )
  )
);

create policy "lesson participants view lesson materials" on berries_teacher_materials
for select using (
  exists (
    select 1 from berries_teacher_lesson_materials lm
    join berries_teacher_lessons l on l.id = lm.lesson_id
    where lm.material_id = berries_teacher_materials.id and (
      l.student_id = auth.uid()
      or l.teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
    )
  )
);

drop policy if exists "students create reviews" on berries_teacher_reviews;
create policy "students review own completed lessons" on berries_teacher_reviews
for insert with check (
  auth.uid() = student_id and exists (
    select 1 from berries_teacher_lessons l
    where l.id = lesson_id and l.student_id = auth.uid()
      and l.teacher_id = teacher_id and l.status = 'completed'
  )
);

create policy "lesson participants read reviews" on berries_teacher_reviews
for select using (
  student_id = auth.uid()
  or teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
  or exists (select 1 from berries_teacher_profiles p where p.id = teacher_id and p.verification_status = 'approved')
);

create or replace function refresh_teacher_review_summary()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_teacher_id uuid;
begin
  v_teacher_id := case when tg_op = 'DELETE' then old.teacher_id else new.teacher_id end;
  update berries_teacher_profiles p set
    rating = coalesce((select round(avg(r.rating)::numeric, 2) from berries_teacher_reviews r where r.teacher_id = v_teacher_id), 0),
    total_reviews = (select count(*) from berries_teacher_reviews r where r.teacher_id = v_teacher_id)
  where p.id = v_teacher_id;
  return null;
end; $$;

drop trigger if exists trg_refresh_teacher_review_summary on berries_teacher_reviews;
create trigger trg_refresh_teacher_review_summary
after insert or update or delete on berries_teacher_reviews
for each row execute function refresh_teacher_review_summary();

drop policy if exists "authenticated users read protected teacher files" on storage.objects;
drop policy if exists "teacher private files upload" on storage.objects;
create policy "teacher owners upload materials" on storage.objects
for insert with check (
  bucket_id = 'teacher-materials'
  and (storage.foldername(name))[1] in (
    select p.id::text from berries_teacher_profiles p where p.user_id = auth.uid()
  )
);
create policy "authenticated users upload classroom files" on storage.objects
for insert with check (
  bucket_id in ('teacher-whiteboards', 'teacher-recordings', 'teacher-chat-attachments')
  and auth.role() = 'authenticated'
);
create policy "teachers upload own verification files" on storage.objects
for insert with check (
  bucket_id = 'teacher-verifications'
  and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "authorized users read teacher materials" on storage.objects
for select using (
  bucket_id = 'teacher-materials' and exists (
    select 1 from berries_teacher_materials m
    where m.file_url = name and (
      m.teacher_id in (select p.id from berries_teacher_profiles p where p.user_id = auth.uid())
      or m.visibility in ('free', 'students_only', 'premium')
      or exists (
        select 1 from berries_teacher_lesson_materials lm
        join berries_teacher_lessons l on l.id = lm.lesson_id
        where lm.material_id = m.id and l.student_id = auth.uid()
      )
    )
  )
);

drop policy if exists "teacher verification private read" on storage.objects;
create policy "owners and admins read teacher verification files" on storage.objects
for select using (
  bucket_id = 'teacher-verifications' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or is_private_teacher_admin(auth.uid())
  )
);
