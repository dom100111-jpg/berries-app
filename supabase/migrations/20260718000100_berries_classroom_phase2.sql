-- Berries Classroom OS — Phase 2: Materials Studio and Live Teaching
-- Run after 20260717000100_berries_classroom_phase1_stabilization.sql.

begin;

-- Keep the authorization helpers self-contained. This also repairs databases
-- where an older hotfix was pasted without the original helper definitions.
create or replace function is_teacher_classroom_member(p_classroom_id uuid, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from berries_teacher_classroom_participants cp
    where cp.classroom_id = p_classroom_id and cp.user_id = p_user_id and cp.left_at is null
  ) or exists (
    select 1 from berries_teacher_classrooms c
    join berries_teacher_lessons l on l.id = c.lesson_id
    join berries_teacher_profiles p on p.id = c.teacher_id
    where c.id = p_classroom_id and (l.student_id = p_user_id or p.user_id = p_user_id)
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

-- Harden the Phase 1 action validator for Phase 2 object manipulation. A
-- student with temporary board access may create, move and erase their own
-- work; the teacher remains able to manage the whole shared board.
create or replace function validate_teacher_whiteboard_phase1_action()
returns trigger language plpgsql security definer set search_path = public, auth as $$
declare
  v_classroom_id uuid;
  v_is_teacher boolean;
  v_action_type text := new.action_type::text;
  v_object_id text;
  v_object_author text;
  v_target_user uuid;
begin
  if new.user_id <> auth.uid() then raise exception 'Whiteboard action user mismatch'; end if;
  if not can_write_teacher_whiteboard(new.whiteboard_id, auth.uid()) then raise exception 'You do not have permission to write on this board'; end if;
  select classroom_id into v_classroom_id from berries_teacher_whiteboards where id = new.whiteboard_id;
  v_is_teacher := is_teacher_classroom_teacher(v_classroom_id, auth.uid());

  if v_action_type in ('board.clear','board.template','board.camera') and not v_is_teacher then
    raise exception 'Only the teacher can change the shared board setup';
  end if;

  if v_action_type = 'object.add' and not v_is_teacher
     and coalesce(new.payload->'object'->>'authorId', '') <> auth.uid()::text then
    raise exception 'Students can only add their own board objects';
  end if;

  if v_action_type in ('object.update','object.delete') and not v_is_teacher then
    v_object_id := case when v_action_type = 'object.update'
      then new.payload->'object'->>'id' else new.payload->>'objectId' end;
    select a.payload->'object'->>'authorId' into v_object_author
    from berries_teacher_whiteboard_actions a
    where a.whiteboard_id = new.whiteboard_id
      and a.action_type::text = 'object.add'
      and a.payload->'object'->>'id' = v_object_id
    order by a.created_at asc limit 1;
    if v_object_author is null then
      select object_entry.value->>'authorId' into v_object_author
      from berries_teacher_whiteboards wb,
           lateral jsonb_array_elements(coalesce(wb.snapshot->'objects', '[]'::jsonb)) as object_entry(value)
      where wb.id = new.whiteboard_id and object_entry.value->>'id' = v_object_id
      limit 1;
    end if;
    v_object_author := coalesce(
      v_object_author,
      new.payload->'object'->>'authorId',
      new.payload->'deletedObject'->>'authorId'
    );
    if v_object_author is null or v_object_author <> auth.uid()::text then
      raise exception 'Students can only change their own board objects';
    end if;
  end if;

  if v_action_type in ('history.undo','history.redo') then
    if coalesce(new.payload->>'scope','mine') = 'classroom' and not v_is_teacher then
      raise exception 'Only the teacher can change whole-class history';
    end if;
    if not v_is_teacher then
      select user_id into v_target_user
      from berries_teacher_whiteboard_actions
      where whiteboard_id = new.whiteboard_id and client_action_id = new.payload->>'targetId'
      limit 1;
      if v_target_user is null or v_target_user <> auth.uid() then
        raise exception 'Students can only undo or redo their own work';
      end if;
    end if;
  end if;
  return new;
end;
$$;

alter table berries_teacher_classrooms
  add column if not exists phase2_enabled boolean not null default true;

update berries_teacher_classrooms set engine_version = '2.0.0', phase2_enabled = true;

alter table berries_teacher_classroom_participants
  add column if not exists can_chat boolean not null default true,
  add column if not exists can_share_materials boolean not null default false,
  add column if not exists can_present boolean not null default false,
  add column if not exists can_screen_share boolean not null default false;

alter table berries_teacher_classroom_participants
  alter column can_chat set default true,
  alter column can_share_materials set default false,
  alter column can_present set default false,
  alter column can_screen_share set default false;

create table if not exists berries_teacher_classroom_material_folders (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references berries_teacher_classroom_material_folders(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists berries_teacher_classroom_materials (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  classroom_id uuid references berries_teacher_classrooms(id) on delete set null,
  folder_id uuid references berries_teacher_classroom_material_folders(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 240),
  description text,
  kind text not null default 'other' check (kind in ('pdf','image','audio','video','presentation','document','spreadsheet','book','other')),
  mime_type text not null default 'application/octet-stream',
  storage_bucket text,
  storage_path text,
  size_bytes bigint not null default 0 check (size_bytes >= 0 and size_bytes <= 104857600),
  page_count integer check (page_count is null or page_count > 0),
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  source text not null default 'upload' check (source in ('upload','built_in')),
  scope text not null default 'private' check (scope in ('private','classroom')),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint classroom_material_storage_check check (
    (source = 'built_in' and storage_bucket is null and storage_path is null)
    or (source = 'upload' and storage_bucket is not null and storage_path is not null)
  )
);

create table if not exists berries_teacher_classroom_material_shares (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references berries_teacher_classroom_materials(id) on delete cascade,
  classroom_id uuid not null references berries_teacher_classrooms(id) on delete cascade,
  shared_by uuid not null references auth.users(id) on delete cascade,
  visible_to_students boolean not null default true,
  created_at timestamptz not null default now(),
  unique(material_id, classroom_id)
);

create table if not exists berries_teacher_classroom_material_progress (
  material_id uuid not null references berries_teacher_classroom_materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  page integer not null default 1 check (page > 0),
  zoom double precision not null default 1 check (zoom between 0.25 and 5),
  bookmarks jsonb not null default '[]'::jsonb check (jsonb_typeof(bookmarks) = 'array'),
  annotations jsonb not null default '[]'::jsonb check (jsonb_typeof(annotations) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (material_id, user_id)
);

create table if not exists berries_teacher_classroom_presentations (
  classroom_id uuid primary key references berries_teacher_classrooms(id) on delete cascade,
  material_id uuid references berries_teacher_classroom_materials(id) on delete set null,
  presenter_id uuid references auth.users(id) on delete set null,
  page integer not null default 1 check (page > 0),
  zoom double precision not null default 1 check (zoom between 0.25 and 5),
  layout_mode text not null default 'presentation' check (layout_mode in ('board','floating','split','video','presentation','document','gallery','focus')),
  active boolean not null default false,
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- CREATE TABLE IF NOT EXISTS does not refresh an older check constraint when
-- a migration is rerun, so rebuild the layout constraint explicitly.
alter table berries_teacher_classroom_presentations
  drop constraint if exists berries_teacher_classroom_presentations_layout_mode_check;
alter table berries_teacher_classroom_presentations
  add constraint berries_teacher_classroom_presentations_layout_mode_check
  check (layout_mode in ('board','floating','split','video','presentation','document','gallery','focus'));

alter table berries_teacher_classroom_messages
  add column if not exists attachment_material_id uuid references berries_teacher_classroom_materials(id) on delete set null,
  add column if not exists attachment_name text,
  add column if not exists attachment_mime_type text,
  add column if not exists reply_to_id uuid references berries_teacher_classroom_messages(id) on delete set null,
  add column if not exists pinned_at timestamptz,
  add column if not exists pinned_by uuid references auth.users(id) on delete set null,
  add column if not exists reactions jsonb not null default '{}'::jsonb;

do $$ begin
  alter table berries_teacher_classroom_messages
    add constraint classroom_message_reactions_object_phase2 check (jsonb_typeof(reactions) = 'object');
exception when duplicate_object then null;
end $$;

create index if not exists classroom_materials_owner_idx on berries_teacher_classroom_materials(owner_user_id, updated_at desc);
create index if not exists classroom_materials_classroom_idx on berries_teacher_classroom_materials(classroom_id, scope, updated_at desc);
create index if not exists classroom_material_shares_class_idx on berries_teacher_classroom_material_shares(classroom_id, created_at desc);
create index if not exists classroom_messages_pinned_idx on berries_teacher_classroom_messages(classroom_id, pinned_at) where pinned_at is not null;

alter table berries_teacher_classroom_material_folders enable row level security;
alter table berries_teacher_classroom_materials enable row level security;
alter table berries_teacher_classroom_material_shares enable row level security;
alter table berries_teacher_classroom_material_progress enable row level security;
alter table berries_teacher_classroom_presentations enable row level security;

drop policy if exists "owners manage classroom material folders" on berries_teacher_classroom_material_folders;
create policy "owners manage classroom material folders" on berries_teacher_classroom_material_folders
for all to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());

drop policy if exists "authorized users read classroom materials phase2" on berries_teacher_classroom_materials;
create policy "authorized users read classroom materials phase2" on berries_teacher_classroom_materials
for select to authenticated using (
  owner_user_id = auth.uid() or exists (
    select 1 from berries_teacher_classroom_material_shares s
    where s.material_id = id and s.visible_to_students and is_teacher_classroom_member(s.classroom_id, auth.uid())
  )
);

drop policy if exists "owners insert classroom materials phase2" on berries_teacher_classroom_materials;
create policy "owners insert classroom materials phase2" on berries_teacher_classroom_materials
for insert to authenticated with check (owner_user_id = auth.uid());
drop policy if exists "owners update classroom materials phase2" on berries_teacher_classroom_materials;
create policy "owners update classroom materials phase2" on berries_teacher_classroom_materials
for update to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
drop policy if exists "owners delete classroom materials phase2" on berries_teacher_classroom_materials;
create policy "owners delete classroom materials phase2" on berries_teacher_classroom_materials
for delete to authenticated using (owner_user_id = auth.uid());

drop policy if exists "class members read material shares phase2" on berries_teacher_classroom_material_shares;
create policy "class members read material shares phase2" on berries_teacher_classroom_material_shares
for select to authenticated using (is_teacher_classroom_member(classroom_id, auth.uid()));

drop policy if exists "users manage own material progress phase2" on berries_teacher_classroom_material_progress;
create policy "users manage own material progress phase2" on berries_teacher_classroom_material_progress
for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "class members read presentation phase2" on berries_teacher_classroom_presentations;
create policy "class members read presentation phase2" on berries_teacher_classroom_presentations
for select to authenticated using (is_teacher_classroom_member(classroom_id, auth.uid()));

-- Remove the Phase 1 direct-insert policies. Phase 2 messages are sent through
-- the permission-aware RPC, but this policy also protects older app builds.
drop policy if exists "participants can chat" on berries_teacher_classroom_messages;
drop policy if exists "classroom members send chat" on berries_teacher_classroom_messages;
drop policy if exists "classroom members send named chat" on berries_teacher_classroom_messages;
create policy "phase2 permitted members send chat" on berries_teacher_classroom_messages
for insert to authenticated with check (
  sender_id = auth.uid()
  and is_teacher_classroom_member(classroom_id, auth.uid())
  and (
    is_teacher_classroom_teacher(classroom_id, auth.uid())
    or exists (
      select 1 from berries_teacher_classroom_participants cp
      where cp.classroom_id = berries_teacher_classroom_messages.classroom_id
        and cp.user_id = auth.uid() and cp.left_at is null and cp.can_chat
    )
  )
  and (length(coalesce(message, '')) between 1 and 4000 or attachment_material_id is not null)
);

create or replace function can_access_teacher_classroom_material_phase2(p_material_id uuid, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from berries_teacher_classroom_materials m
    where m.id = p_material_id and (
      m.owner_user_id = p_user_id or exists (
        select 1 from berries_teacher_classroom_material_shares s
        where s.material_id = m.id and s.visible_to_students and is_teacher_classroom_member(s.classroom_id, p_user_id)
      )
    )
  );
$$;

-- PostgreSQL cannot change a function's return type with CREATE OR REPLACE.
-- Dropping this read API makes the migration recoverable after an older draft.
drop function if exists get_teacher_classroom_materials_phase2(uuid);
create function get_teacher_classroom_materials_phase2(p_classroom_id uuid)
returns jsonb
language sql stable security definer set search_path = public, auth as $$
  select coalesce(jsonb_agg(material_row order by updated_at desc), '[]'::jsonb)
  from (
    select distinct
      to_jsonb(m) || jsonb_build_object(
        -- Scope is contextual: a shelf item may be shared with one lesson and
        -- remain private in another lesson.
        'scope', case when s.id is not null and s.visible_to_students then 'classroom' else 'private' end
      ) as material_row,
      m.updated_at
    from berries_teacher_classroom_materials m
    left join berries_teacher_classroom_material_shares s
      on s.material_id = m.id and s.classroom_id = p_classroom_id
    where is_teacher_classroom_member(p_classroom_id, auth.uid())
      and (m.owner_user_id = auth.uid() or (s.id is not null and s.visible_to_students))
  ) visible_materials;
$$;

create or replace function create_teacher_classroom_material_folder_phase2(p_name text, p_parent_id uuid default null)
returns berries_teacher_classroom_material_folders
language plpgsql security definer set search_path = public, auth as $$
declare v_row berries_teacher_classroom_material_folders%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if nullif(btrim(p_name), '') is null then raise exception 'Folder name is required'; end if;
  if p_parent_id is not null and not exists (select 1 from berries_teacher_classroom_material_folders where id = p_parent_id and owner_user_id = auth.uid()) then raise exception 'Parent folder not found'; end if;
  insert into berries_teacher_classroom_material_folders(owner_user_id, parent_id, name)
  values (auth.uid(), p_parent_id, left(btrim(p_name), 120)) returning * into v_row;
  return v_row;
end; $$;

create or replace function create_teacher_classroom_material_phase2(
  p_classroom_id uuid, p_folder_id uuid, p_title text, p_description text,
  p_kind text, p_mime_type text, p_storage_bucket text, p_storage_path text,
  p_size_bytes bigint, p_scope text default 'private', p_metadata jsonb default '{}'::jsonb
)
returns berries_teacher_classroom_materials
language plpgsql security definer set search_path = public, auth, storage as $$
declare v_row berries_teacher_classroom_materials%rowtype; v_can_share boolean;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not is_teacher_classroom_member(p_classroom_id, auth.uid()) then raise exception 'You are not a member of this classroom'; end if;
  if p_kind not in ('pdf','image','audio','video','presentation','document','spreadsheet','book','other') then raise exception 'Unsupported material type'; end if;
  if p_scope not in ('private','classroom') then raise exception 'Invalid material scope'; end if;
  if p_size_bytes < 0 or p_size_bytes > 104857600 then raise exception 'Material exceeds the 100 MB limit'; end if;
  if p_storage_bucket <> 'berries-classroom-files'
     or split_part(p_storage_path, '/', 1) <> auth.uid()::text
     or split_part(p_storage_path, '/', 2) <> p_classroom_id::text then
    raise exception 'Invalid classroom storage path';
  end if;
  if p_folder_id is not null and not exists (select 1 from berries_teacher_classroom_material_folders where id = p_folder_id and owner_user_id = auth.uid()) then raise exception 'Folder not found'; end if;
  select is_teacher_classroom_teacher(p_classroom_id, auth.uid()) or coalesce(cp.can_share_materials, false)
  into v_can_share from berries_teacher_classroom_participants cp where cp.classroom_id = p_classroom_id and cp.user_id = auth.uid();
  if p_scope = 'classroom' and not coalesce(v_can_share, is_teacher_classroom_teacher(p_classroom_id, auth.uid())) then raise exception 'The teacher has not allowed you to share class materials'; end if;

  insert into berries_teacher_classroom_materials(owner_user_id, classroom_id, folder_id, title, description, kind, mime_type, storage_bucket, storage_path, size_bytes, source, scope, metadata)
  values (auth.uid(), p_classroom_id, p_folder_id, left(coalesce(nullif(btrim(p_title), ''), 'Untitled material'), 240), nullif(btrim(p_description), ''), p_kind, coalesce(nullif(p_mime_type, ''), 'application/octet-stream'), p_storage_bucket, p_storage_path, p_size_bytes, 'upload', p_scope, coalesce(p_metadata, '{}'::jsonb))
  returning * into v_row;
  if p_scope = 'classroom' then
    insert into berries_teacher_classroom_material_shares(material_id, classroom_id, shared_by)
    values (v_row.id, p_classroom_id, auth.uid()) on conflict (material_id, classroom_id) do update set visible_to_students = true, shared_by = auth.uid();
  end if;
  return v_row;
end; $$;

create or replace function share_teacher_classroom_material_phase2(p_classroom_id uuid, p_material_id uuid, p_shared boolean)
returns void language plpgsql security definer set search_path = public, auth as $$
declare
  v_owner uuid;
  v_is_teacher boolean;
  v_can_share boolean;
  v_already_shared boolean;
begin
  if not is_teacher_classroom_member(p_classroom_id, auth.uid()) then raise exception 'You are not a classroom member'; end if;
  select owner_user_id into v_owner from berries_teacher_classroom_materials where id = p_material_id;
  if not found then raise exception 'Material not found'; end if;
  v_is_teacher := is_teacher_classroom_teacher(p_classroom_id, auth.uid());
  select coalesce(cp.can_share_materials, false) into v_can_share
  from berries_teacher_classroom_participants cp
  where cp.classroom_id = p_classroom_id and cp.user_id = auth.uid() and cp.left_at is null;
  v_already_shared := exists (
    select 1 from berries_teacher_classroom_material_shares
    where material_id = p_material_id and classroom_id = p_classroom_id
  );
  if v_owner = auth.uid() and p_shared and not v_is_teacher and not coalesce(v_can_share, false) then
    raise exception 'The teacher has not allowed you to share class materials';
  end if;
  if v_owner <> auth.uid() and (not v_is_teacher or (p_shared and not v_already_shared)) then
    raise exception 'A teacher can manage a student file only after the student has shared it with this class';
  end if;
  if p_shared then
    insert into berries_teacher_classroom_material_shares(material_id, classroom_id, shared_by, visible_to_students)
    values (p_material_id, p_classroom_id, auth.uid(), true)
    on conflict (material_id, classroom_id) do update set visible_to_students = true, shared_by = auth.uid();
    update berries_teacher_classroom_materials set scope = 'classroom', classroom_id = p_classroom_id, updated_at = now() where id = p_material_id;
  else
    delete from berries_teacher_classroom_material_shares where material_id = p_material_id and classroom_id = p_classroom_id;
    update berries_teacher_classroom_materials m set
      scope = case when exists (select 1 from berries_teacher_classroom_material_shares s where s.material_id = m.id and s.visible_to_students) then 'classroom' else 'private' end,
      classroom_id = (select s.classroom_id from berries_teacher_classroom_material_shares s where s.material_id = m.id and s.visible_to_students order by s.created_at desc limit 1),
      updated_at = now()
    where m.id = p_material_id;
  end if;
end; $$;

create or replace function delete_teacher_classroom_material_phase2(p_material_id uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  delete from berries_teacher_classroom_materials where id = p_material_id and owner_user_id = auth.uid();
  if not found then raise exception 'Only the owner can delete this material'; end if;
end; $$;

create or replace function get_teacher_classroom_material_progress_phase2(p_material_id uuid)
returns berries_teacher_classroom_material_progress
language plpgsql stable security definer set search_path = public, auth as $$
declare v_row berries_teacher_classroom_material_progress%rowtype;
begin
  if not can_access_teacher_classroom_material_phase2(p_material_id, auth.uid()) then raise exception 'Material access denied'; end if;
  select * into v_row from berries_teacher_classroom_material_progress where material_id = p_material_id and user_id = auth.uid();
  return v_row;
end; $$;

create or replace function save_teacher_classroom_material_progress_phase2(p_material_id uuid, p_page integer, p_zoom double precision, p_bookmarks jsonb, p_annotations jsonb)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not can_access_teacher_classroom_material_phase2(p_material_id, auth.uid()) then raise exception 'Material access denied'; end if;
  if p_page < 1 or p_zoom < .25 or p_zoom > 5
     or jsonb_typeof(p_bookmarks) <> 'array' or jsonb_array_length(p_bookmarks) > 500
     or jsonb_typeof(p_annotations) <> 'array' or jsonb_array_length(p_annotations) > 2000
     or pg_column_size(p_annotations) > 1048576 then
    raise exception 'Invalid reading progress';
  end if;
  insert into berries_teacher_classroom_material_progress(material_id, user_id, page, zoom, bookmarks, annotations, updated_at)
  values (p_material_id, auth.uid(), p_page, p_zoom, p_bookmarks, p_annotations, now())
  on conflict (material_id, user_id) do update set page = excluded.page, zoom = excluded.zoom, bookmarks = excluded.bookmarks, annotations = excluded.annotations, updated_at = now();
end; $$;

create or replace function set_teacher_classroom_presentation_phase2(p_classroom_id uuid, p_material_id uuid, p_page integer, p_zoom double precision, p_layout_mode text, p_active boolean)
returns berries_teacher_classroom_presentations
language plpgsql security definer set search_path = public, auth as $$
declare v_row berries_teacher_classroom_presentations%rowtype; v_allowed boolean;
begin
  select is_teacher_classroom_teacher(p_classroom_id, auth.uid()) or coalesce(cp.can_present, false)
  into v_allowed from berries_teacher_classroom_participants cp where cp.classroom_id = p_classroom_id and cp.user_id = auth.uid() and cp.left_at is null;
  if not coalesce(v_allowed, is_teacher_classroom_teacher(p_classroom_id, auth.uid())) then raise exception 'The teacher has not allowed you to present'; end if;
  if p_layout_mode not in ('board','floating','split','video','presentation','document','gallery','focus') or p_page < 1 or p_zoom < .25 or p_zoom > 5 then raise exception 'Invalid presentation state'; end if;
  if p_active and (p_material_id is null or not can_access_teacher_classroom_material_phase2(p_material_id, auth.uid())) then raise exception 'The presented material is not available'; end if;
  if p_active and not exists (
    select 1 from berries_teacher_classroom_material_shares
    where material_id = p_material_id and classroom_id = p_classroom_id and visible_to_students
  ) then raise exception 'Share this material with the class before presenting it'; end if;
  insert into berries_teacher_classroom_presentations(classroom_id, material_id, presenter_id, page, zoom, layout_mode, active, revision, updated_at)
  values (p_classroom_id, case when p_active then p_material_id else null end, auth.uid(), p_page, p_zoom, p_layout_mode, p_active, 1, now())
  on conflict (classroom_id) do update set material_id = excluded.material_id, presenter_id = excluded.presenter_id, page = excluded.page, zoom = excluded.zoom, layout_mode = excluded.layout_mode, active = excluded.active, revision = berries_teacher_classroom_presentations.revision + 1, updated_at = now()
  returning * into v_row;
  return v_row;
end; $$;

create or replace function manage_teacher_classroom_phase2_permissions(p_classroom_id uuid, p_participant_id uuid, p_can_chat boolean, p_can_share_materials boolean, p_can_present boolean, p_can_screen_share boolean)
returns berries_teacher_classroom_participants
language plpgsql security definer set search_path = public, auth as $$
declare v_row berries_teacher_classroom_participants%rowtype;
begin
  if not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then raise exception 'Only the lesson teacher can change classroom permissions'; end if;
  update berries_teacher_classroom_participants set
    can_chat = coalesce(p_can_chat, can_chat), can_share_materials = coalesce(p_can_share_materials, can_share_materials),
    can_present = coalesce(p_can_present, can_present), can_screen_share = coalesce(p_can_screen_share, can_screen_share), last_seen_at = now()
  where id = p_participant_id and classroom_id = p_classroom_id and role <> 'teacher' returning * into v_row;
  if not found then raise exception 'Student participant not found'; end if;
  return v_row;
end; $$;

create or replace function send_teacher_classroom_message_phase2(p_classroom_id uuid, p_sender_name text, p_message text, p_attachment_material_id uuid default null, p_attachment_name text default null, p_attachment_mime_type text default null, p_reply_to_id uuid default null)
returns berries_teacher_classroom_messages
language plpgsql security definer set search_path = public, auth as $$
declare v_row berries_teacher_classroom_messages%rowtype; v_allowed boolean; v_sender_name text;
begin
  select is_teacher_classroom_teacher(p_classroom_id, auth.uid()) or coalesce(cp.can_chat, false)
  into v_allowed from berries_teacher_classroom_participants cp where cp.classroom_id = p_classroom_id and cp.user_id = auth.uid() and cp.left_at is null;
  if not coalesce(v_allowed, is_teacher_classroom_teacher(p_classroom_id, auth.uid())) then raise exception 'Class chat is not currently allowed'; end if;
  if nullif(btrim(p_message), '') is null and p_attachment_material_id is null then raise exception 'Message or attachment required'; end if;
  if p_attachment_material_id is not null and not can_access_teacher_classroom_material_phase2(p_attachment_material_id, auth.uid()) then raise exception 'Attachment is not available'; end if;
  if p_attachment_material_id is not null and not exists (
    select 1 from berries_teacher_classroom_material_shares
    where material_id = p_attachment_material_id and classroom_id = p_classroom_id and visible_to_students
  ) then raise exception 'Share this attachment with the class before sending it'; end if;
  if p_reply_to_id is not null and not exists (select 1 from berries_teacher_classroom_messages where id = p_reply_to_id and classroom_id = p_classroom_id) then raise exception 'Reply message not found'; end if;
  select nullif(btrim(display_name), '') into v_sender_name
  from berries_teacher_classroom_participants
  where classroom_id = p_classroom_id and user_id = auth.uid() and left_at is null
  order by joined_at desc limit 1;
  insert into berries_teacher_classroom_messages(classroom_id, sender_id, sender_name, message, attachment_material_id, attachment_name, attachment_mime_type, reply_to_id)
  values (p_classroom_id, auth.uid(), left(coalesce(v_sender_name, 'Participant'), 120), coalesce(left(btrim(p_message), 4000), ''), p_attachment_material_id, left(p_attachment_name, 240), left(p_attachment_mime_type, 160), p_reply_to_id)
  returning * into v_row;
  return v_row;
end; $$;

create or replace function pin_teacher_classroom_message_phase2(p_classroom_id uuid, p_message_id uuid, p_pinned boolean)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) then raise exception 'Only the teacher can pin class messages'; end if;
  update berries_teacher_classroom_messages set pinned_at = case when p_pinned then now() else null end, pinned_by = case when p_pinned then auth.uid() else null end
  where id = p_message_id and classroom_id = p_classroom_id;
  if not found then raise exception 'Message not found'; end if;
end; $$;

create or replace function react_teacher_classroom_message_phase2(p_classroom_id uuid, p_message_id uuid, p_reaction text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_reactions jsonb; v_users jsonb; v_uid text := auth.uid()::text;
begin
  if not is_teacher_classroom_member(p_classroom_id, auth.uid()) then raise exception 'Classroom access denied'; end if;
  if not is_teacher_classroom_teacher(p_classroom_id, auth.uid()) and not exists (
    select 1 from berries_teacher_classroom_participants
    where classroom_id = p_classroom_id and user_id = auth.uid() and left_at is null and can_chat
  ) then raise exception 'Class chat is not currently allowed'; end if;
  if p_reaction not in ('👍','👏','❤️','😄','✅','❓') then raise exception 'Unsupported reaction'; end if;
  select reactions into v_reactions from berries_teacher_classroom_messages where id = p_message_id and classroom_id = p_classroom_id for update;
  if not found then raise exception 'Message not found'; end if;
  v_users := coalesce(v_reactions -> p_reaction, '[]'::jsonb);
  if v_users ? v_uid then
    select coalesce(jsonb_agg(to_jsonb(entry.user_id)), '[]'::jsonb)
    into v_users
    from jsonb_array_elements_text(v_users) as entry(user_id)
    where entry.user_id <> v_uid;
  else
    v_users := v_users || jsonb_build_array(v_uid);
  end if;
  if jsonb_array_length(v_users) = 0 then v_reactions := v_reactions - p_reaction; else v_reactions := jsonb_set(v_reactions, array[p_reaction], v_users, true); end if;
  update berries_teacher_classroom_messages set reactions = v_reactions where id = p_message_id;
end; $$;

create or replace function get_teacher_classroom_phase2_healthcheck()
returns jsonb language sql stable security definer set search_path = public, auth, storage as $$
  select jsonb_build_object(
    'phase2Ready',
      to_regclass('public.berries_teacher_classroom_materials') is not null
      and to_regclass('public.berries_teacher_classroom_presentations') is not null
      and exists (select 1 from storage.buckets where id = 'berries-classroom-files'),
    'materialsTable', to_regclass('public.berries_teacher_classroom_materials') is not null,
    'presentationsTable', to_regclass('public.berries_teacher_classroom_presentations') is not null,
    'storageBucket', exists (select 1 from storage.buckets where id = 'berries-classroom-files'),
    'authenticated', auth.uid() is not null,
    'checkedAt', now()
  );
$$;

-- Private classroom storage. The first path component is always auth.uid().
insert into storage.buckets(id, name, public, file_size_limit)
values ('berries-classroom-files', 'berries-classroom-files', false, 104857600)
on conflict (id) do update set public = false, file_size_limit = 104857600;

drop policy if exists "classroom users upload own phase2 files" on storage.objects;
create policy "classroom users upload own phase2 files" on storage.objects
for insert to authenticated with check (
  bucket_id = 'berries-classroom-files'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (
    select 1 from berries_teacher_classrooms c
    where c.id::text = (storage.foldername(name))[2]
      and is_teacher_classroom_member(c.id, auth.uid())
  )
);
drop policy if exists "classroom users read authorized phase2 files" on storage.objects;
create policy "classroom users read authorized phase2 files" on storage.objects
for select to authenticated using (bucket_id = 'berries-classroom-files' and exists (
  select 1 from berries_teacher_classroom_materials m where m.storage_bucket = bucket_id and m.storage_path = name and can_access_teacher_classroom_material_phase2(m.id, auth.uid())
));
drop policy if exists "classroom users delete own phase2 files" on storage.objects;
create policy "classroom users delete own phase2 files" on storage.objects
for delete to authenticated using (bucket_id = 'berries-classroom-files' and (storage.foldername(name))[1] = auth.uid()::text);

revoke all on table berries_teacher_classroom_material_folders from anon;
revoke all on table berries_teacher_classroom_materials from anon;
revoke all on table berries_teacher_classroom_material_shares from anon;
revoke all on table berries_teacher_classroom_material_progress from anon;
revoke all on table berries_teacher_classroom_presentations from anon;
grant select on table berries_teacher_classroom_material_folders to authenticated;
grant select on table berries_teacher_classroom_materials to authenticated;
grant select on table berries_teacher_classroom_material_shares to authenticated;
grant select on table berries_teacher_classroom_presentations to authenticated;
revoke insert, update, delete on table berries_teacher_classroom_messages from anon, authenticated;
grant select on table berries_teacher_classroom_messages to authenticated;

-- DELETE events need the classroom id in the old row so an unshare reaches all
-- connected students immediately.
alter table berries_teacher_classroom_material_shares replica identity full;
alter table berries_teacher_classroom_presentations replica identity full;

revoke all on function is_teacher_classroom_member(uuid, uuid) from public;
revoke all on function is_teacher_classroom_teacher(uuid, uuid) from public;
revoke all on function can_access_teacher_classroom_material_phase2(uuid, uuid) from public;
revoke all on function get_teacher_classroom_materials_phase2(uuid) from public;
revoke all on function create_teacher_classroom_material_folder_phase2(text, uuid) from public;
revoke all on function create_teacher_classroom_material_phase2(uuid, uuid, text, text, text, text, text, text, bigint, text, jsonb) from public;
revoke all on function share_teacher_classroom_material_phase2(uuid, uuid, boolean) from public;
revoke all on function delete_teacher_classroom_material_phase2(uuid) from public;
revoke all on function get_teacher_classroom_material_progress_phase2(uuid) from public;
revoke all on function save_teacher_classroom_material_progress_phase2(uuid, integer, double precision, jsonb, jsonb) from public;
revoke all on function set_teacher_classroom_presentation_phase2(uuid, uuid, integer, double precision, text, boolean) from public;
revoke all on function manage_teacher_classroom_phase2_permissions(uuid, uuid, boolean, boolean, boolean, boolean) from public;
revoke all on function send_teacher_classroom_message_phase2(uuid, text, text, uuid, text, text, uuid) from public;
revoke all on function pin_teacher_classroom_message_phase2(uuid, uuid, boolean) from public;
revoke all on function react_teacher_classroom_message_phase2(uuid, uuid, text) from public;
revoke all on function get_teacher_classroom_phase2_healthcheck() from public;

grant execute on function can_access_teacher_classroom_material_phase2(uuid, uuid) to authenticated;
grant execute on function is_teacher_classroom_member(uuid, uuid) to authenticated;
grant execute on function is_teacher_classroom_teacher(uuid, uuid) to authenticated;
grant execute on function get_teacher_classroom_materials_phase2(uuid) to authenticated;
grant execute on function create_teacher_classroom_material_folder_phase2(text, uuid) to authenticated;
grant execute on function create_teacher_classroom_material_phase2(uuid, uuid, text, text, text, text, text, text, bigint, text, jsonb) to authenticated;
grant execute on function share_teacher_classroom_material_phase2(uuid, uuid, boolean) to authenticated;
grant execute on function delete_teacher_classroom_material_phase2(uuid) to authenticated;
grant execute on function get_teacher_classroom_material_progress_phase2(uuid) to authenticated;
grant execute on function save_teacher_classroom_material_progress_phase2(uuid, integer, double precision, jsonb, jsonb) to authenticated;
grant execute on function set_teacher_classroom_presentation_phase2(uuid, uuid, integer, double precision, text, boolean) to authenticated;
grant execute on function manage_teacher_classroom_phase2_permissions(uuid, uuid, boolean, boolean, boolean, boolean) to authenticated;
grant execute on function send_teacher_classroom_message_phase2(uuid, text, text, uuid, text, text, uuid) to authenticated;
grant execute on function pin_teacher_classroom_message_phase2(uuid, uuid, boolean) to authenticated;
grant execute on function react_teacher_classroom_message_phase2(uuid, uuid, text) to authenticated;
grant execute on function get_teacher_classroom_phase2_healthcheck() to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'berries_teacher_classroom_material_shares') then alter publication supabase_realtime add table berries_teacher_classroom_material_shares; end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'berries_teacher_classroom_presentations') then alter publication supabase_realtime add table berries_teacher_classroom_presentations; end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'berries_teacher_classroom_messages') then alter publication supabase_realtime add table berries_teacher_classroom_messages; end if;
end $$;

commit;
