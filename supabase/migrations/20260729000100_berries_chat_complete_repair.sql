-- Berries Chat complete compatibility and interaction repair
-- Adds all message/media aliases used by the installed Chat screens, secure
-- profile/email lookup, reply/forward/edit fields, typing/presence, storage,
-- RLS and Realtime support. This migration is additive and does not remove
-- existing conversations or messages.

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Core conversation schema
-- ---------------------------------------------------------------------------

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  type text default 'direct',
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.conversations
  add column if not exists type text default 'direct',
  add column if not exists title text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.conversation_members (
  conversation_id uuid not null,
  user_id uuid not null,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  pinned_at timestamptz,
  archived_at timestamptz,
  muted_until timestamptz,
  primary key (conversation_id, user_id)
);

alter table public.conversation_members
  add column if not exists conversation_id uuid,
  add column if not exists user_id uuid,
  add column if not exists joined_at timestamptz not null default now(),
  add column if not exists last_read_at timestamptz,
  add column if not exists pinned_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists muted_until timestamptz;

create index if not exists conversation_members_user_idx
  on public.conversation_members(user_id, conversation_id);

-- ---------------------------------------------------------------------------
-- Messages: support old and new column names at the same time
-- ---------------------------------------------------------------------------

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  sender_id uuid,
  sender_user_id uuid,
  body text,
  text text,
  content text,
  message_kind text not null default 'text',
  message_type text not null default 'text',
  type text not null default 'text',
  reply_to_message_id uuid,
  forwarded_from_message_id uuid,
  delivered_at timestamptz not null default now(),
  read_at timestamptz,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.messages
  add column if not exists conversation_id uuid,
  add column if not exists sender_id uuid,
  add column if not exists sender_user_id uuid,
  add column if not exists body text,
  add column if not exists text text,
  add column if not exists content text,
  add column if not exists message_kind text default 'text',
  add column if not exists message_type text default 'text',
  add column if not exists type text default 'text',
  add column if not exists reply_to_message_id uuid,
  add column if not exists forwarded_from_message_id uuid,
  add column if not exists delivered_at timestamptz not null default now(),
  add column if not exists read_at timestamptz,
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

do $$
declare
  v_sender_id_type text;
  v_sender_user_id_type text;
begin
  select data_type into v_sender_id_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'messages'
    and column_name = 'sender_id';

  select data_type into v_sender_user_id_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'messages'
    and column_name = 'sender_user_id';

  if v_sender_id_type = 'uuid' and v_sender_user_id_type = 'uuid' then
    update public.messages
    set sender_user_id = coalesce(sender_user_id, sender_id),
        sender_id = coalesce(sender_id, sender_user_id);
  elsif v_sender_id_type in ('text', 'character varying')
        and v_sender_user_id_type = 'uuid' then
    execute $backfill$
      update public.messages
      set sender_user_id = sender_id::uuid
      where sender_user_id is null
        and sender_id is not null
        and sender_id ~*
          '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    $backfill$;

    execute $backfill$
      update public.messages
      set sender_id = sender_user_id::text
      where sender_id is null
        and sender_user_id is not null
    $backfill$;
  elsif v_sender_id_type = 'uuid'
        and v_sender_user_id_type in ('text', 'character varying') then
    execute $backfill$
      update public.messages
      set sender_user_id = sender_id::text
      where sender_user_id is null
        and sender_id is not null
    $backfill$;

    execute $backfill$
      update public.messages
      set sender_id = sender_user_id::uuid
      where sender_id is null
        and sender_user_id is not null
        and sender_user_id ~*
          '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    $backfill$;
  end if;
end
$$;

update public.messages
set
  body = coalesce(body, text, content),
  text = coalesce(text, body, content),
  content = coalesce(content, body, text),
  message_kind = coalesce(nullif(message_kind, ''), nullif(message_type, ''), nullif(type, ''), 'text'),
  message_type = coalesce(nullif(message_type, ''), nullif(message_kind, ''), nullif(type, ''), 'text'),
  type = coalesce(nullif(type, ''), nullif(message_kind, ''), nullif(message_type, ''), 'text'),
  delivered_at = coalesce(delivered_at, created_at, now()),
  updated_at = coalesce(updated_at, created_at, now());

alter table public.messages
  alter column message_kind set default 'text',
  alter column message_type set default 'text',
  alter column type set default 'text',
  alter column delivered_at set default now(),
  alter column updated_at set default now();

create index if not exists messages_conversation_created_idx
  on public.messages(conversation_id, created_at);

create index if not exists messages_sender_user_idx
  on public.messages(sender_user_id, created_at);

create index if not exists messages_reply_idx
  on public.messages(reply_to_message_id);

create index if not exists messages_forwarded_idx
  on public.messages(forwarded_from_message_id);

create or replace function public.berries_chat_sync_message_columns()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  v_kind text;
begin
  if new.deleted_at is null then
    new.body := coalesce(new.body, new.text, new.content);
    new.text := coalesce(new.text, new.body, new.content);
    new.content := coalesce(new.content, new.body, new.text);
  end if;

  v_kind := coalesce(
    nullif(new.message_kind, ''),
    nullif(new.message_type, ''),
    nullif(new.type, ''),
    'text'
  );
  new.message_kind := v_kind;
  new.message_type := v_kind;
  new.type := v_kind;
  new.updated_at := now();
  new.delivered_at := coalesce(new.delivered_at, now());
  return new;
end;
$$;

drop trigger if exists berries_chat_sync_message_columns_trigger
on public.messages;

create trigger berries_chat_sync_message_columns_trigger
before insert or update
on public.messages
for each row
execute function public.berries_chat_sync_message_columns();

-- ---------------------------------------------------------------------------
-- Attachments: photo, video, document and voice-note compatibility
-- ---------------------------------------------------------------------------

create table if not exists public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null,
  conversation_id uuid,
  uploader_user_id uuid,
  sender_user_id uuid,
  user_id uuid,
  attachment_kind text not null default 'file',
  attachment_type text not null default 'file',
  media_type text not null default 'file',
  file_name text,
  filename text,
  name text,
  mime_type text,
  content_type text,
  file_type text,
  size_bytes bigint,
  file_size bigint,
  storage_bucket text default 'chat-media',
  bucket text default 'chat-media',
  storage_path text,
  path text,
  public_url text,
  file_url text,
  media_url text,
  url text,
  thumbnail_url text,
  duration_ms integer,
  duration_seconds numeric,
  width integer,
  height integer,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.message_attachments
  add column if not exists message_id uuid,
  add column if not exists conversation_id uuid,
  add column if not exists uploader_user_id uuid,
  add column if not exists sender_user_id uuid,
  add column if not exists user_id uuid,
  add column if not exists attachment_kind text default 'file',
  add column if not exists attachment_type text default 'file',
  add column if not exists media_type text default 'file',
  add column if not exists file_name text,
  add column if not exists filename text,
  add column if not exists name text,
  add column if not exists mime_type text,
  add column if not exists content_type text,
  add column if not exists file_type text,
  add column if not exists size_bytes bigint,
  add column if not exists file_size bigint,
  add column if not exists storage_bucket text default 'chat-media',
  add column if not exists bucket text default 'chat-media',
  add column if not exists storage_path text,
  add column if not exists path text,
  add column if not exists public_url text,
  add column if not exists file_url text,
  add column if not exists media_url text,
  add column if not exists url text,
  add column if not exists thumbnail_url text,
  add column if not exists duration_ms integer,
  add column if not exists duration_seconds numeric,
  add column if not exists width integer,
  add column if not exists height integer,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update public.message_attachments a
set conversation_id = m.conversation_id
from public.messages m
where a.message_id = m.id
  and a.conversation_id is null;

update public.message_attachments
set
  uploader_user_id = coalesce(uploader_user_id, sender_user_id, user_id),
  sender_user_id = coalesce(sender_user_id, uploader_user_id, user_id),
  user_id = coalesce(user_id, uploader_user_id, sender_user_id),
  attachment_kind = coalesce(nullif(attachment_kind, ''), nullif(attachment_type, ''), nullif(media_type, ''), 'file'),
  attachment_type = coalesce(nullif(attachment_type, ''), nullif(attachment_kind, ''), nullif(media_type, ''), 'file'),
  media_type = coalesce(nullif(media_type, ''), nullif(attachment_kind, ''), nullif(attachment_type, ''), 'file'),
  file_name = coalesce(file_name, filename, name),
  filename = coalesce(filename, file_name, name),
  name = coalesce(name, file_name, filename),
  mime_type = coalesce(mime_type, content_type, file_type),
  content_type = coalesce(content_type, mime_type, file_type),
  file_type = coalesce(file_type, mime_type, content_type),
  size_bytes = coalesce(size_bytes, file_size),
  file_size = coalesce(file_size, size_bytes),
  storage_bucket = coalesce(storage_bucket, bucket, 'chat-media'),
  bucket = coalesce(bucket, storage_bucket, 'chat-media'),
  storage_path = coalesce(storage_path, path),
  path = coalesce(path, storage_path),
  public_url = coalesce(public_url, file_url, media_url, url),
  file_url = coalesce(file_url, public_url, media_url, url),
  media_url = coalesce(media_url, public_url, file_url, url),
  url = coalesce(url, public_url, file_url, media_url),
  duration_ms = coalesce(duration_ms, round(duration_seconds * 1000)::integer),
  duration_seconds = coalesce(duration_seconds, duration_ms::numeric / 1000),
  updated_at = coalesce(updated_at, created_at, now());

create index if not exists message_attachments_message_idx
  on public.message_attachments(message_id);

create index if not exists message_attachments_conversation_idx
  on public.message_attachments(conversation_id);

create index if not exists message_attachments_uploader_idx
  on public.message_attachments(uploader_user_id);

create or replace function public.berries_chat_sync_attachment_columns()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  v_kind text;
  v_url text;
  v_name text;
  v_mime text;
begin
  new.uploader_user_id := coalesce(new.uploader_user_id, new.sender_user_id, new.user_id, auth.uid());
  new.sender_user_id := coalesce(new.sender_user_id, new.uploader_user_id, new.user_id);
  new.user_id := coalesce(new.user_id, new.uploader_user_id, new.sender_user_id);

  v_kind := coalesce(
    nullif(new.attachment_kind, ''),
    nullif(new.attachment_type, ''),
    nullif(new.media_type, ''),
    'file'
  );
  new.attachment_kind := v_kind;
  new.attachment_type := v_kind;
  new.media_type := v_kind;

  v_name := coalesce(new.file_name, new.filename, new.name);
  new.file_name := v_name;
  new.filename := v_name;
  new.name := v_name;

  v_mime := coalesce(new.mime_type, new.content_type, new.file_type);
  new.mime_type := v_mime;
  new.content_type := v_mime;
  new.file_type := v_mime;

  new.size_bytes := coalesce(new.size_bytes, new.file_size);
  new.file_size := coalesce(new.file_size, new.size_bytes);

  new.storage_bucket := coalesce(new.storage_bucket, new.bucket, 'chat-media');
  new.bucket := coalesce(new.bucket, new.storage_bucket, 'chat-media');
  new.storage_path := coalesce(new.storage_path, new.path);
  new.path := coalesce(new.path, new.storage_path);

  v_url := coalesce(new.public_url, new.file_url, new.media_url, new.url);
  new.public_url := v_url;
  new.file_url := v_url;
  new.media_url := v_url;
  new.url := v_url;

  if new.duration_ms is null and new.duration_seconds is not null then
    new.duration_ms := round(new.duration_seconds * 1000)::integer;
  end if;
  if new.duration_seconds is null and new.duration_ms is not null then
    new.duration_seconds := new.duration_ms::numeric / 1000;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists berries_chat_sync_attachment_columns_trigger
on public.message_attachments;

create trigger berries_chat_sync_attachment_columns_trigger
before insert or update
on public.message_attachments
for each row
execute function public.berries_chat_sync_attachment_columns();

-- ---------------------------------------------------------------------------
-- Durable typing and app-wide online presence
-- ---------------------------------------------------------------------------

create table if not exists public.chat_typing (
  conversation_id uuid not null,
  user_id uuid not null,
  is_typing boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.chat_presence (
  user_id uuid primary key,
  is_online boolean not null default false,
  last_seen_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Push token storage is shared by message and call notifications.
create table if not exists public.berries_chat_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  expo_push_token text not null unique,
  platform text not null default 'unknown',
  device_id text,
  enabled boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Secure membership and profile helpers
-- ---------------------------------------------------------------------------

create or replace function public.berries_chat_is_member(
  p_conversation_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = p_user_id
  );
$$;

create or replace function public.berries_chat_get_profiles(p_user_ids uuid[])
returns table (
  id uuid,
  full_name text,
  username text,
  avatar_url text,
  phone text,
  email text
)
language sql
stable
security definer
set search_path = public, auth, pg_catalog
as $$
  select
    u.id,
    p.full_name::text,
    p.username::text,
    p.avatar_url::text,
    null::text as phone,
    u.email::text
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = any(coalesce(p_user_ids, '{}'::uuid[]))
    and (
      u.id = auth.uid()
      or exists (
        select 1
        from public.conversation_members mine
        join public.conversation_members theirs
          on theirs.conversation_id = mine.conversation_id
        where mine.user_id = auth.uid()
          and theirs.user_id = u.id
      )
      or exists (
        select 1
        from public.berries_chat_contacts c
        where c.owner_user_id = auth.uid()
          and c.contact_user_id = u.id
      )
    );
$$;

create or replace function public.berries_chat_get_conversation_peer(
  p_conversation_id uuid
)
returns table (
  conversation_id uuid,
  conversation_type text,
  conversation_title text,
  conversation_created_at timestamptz,
  conversation_updated_at timestamptz,
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  phone text,
  email text
)
language plpgsql
stable
security definer
set search_path = public, auth, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.berries_chat_is_member(p_conversation_id, auth.uid()) then
    raise exception 'You are not a member of this conversation';
  end if;

  return query
  select
    c.id,
    c.type::text,
    c.title::text,
    c.created_at,
    c.updated_at,
    peer.user_id,
    p.full_name::text,
    p.username::text,
    p.avatar_url::text,
    null::text as phone,
    u.email::text
  from public.conversations c
  join lateral (
    select cm.user_id
    from public.conversation_members cm
    where cm.conversation_id = c.id
      and cm.user_id <> auth.uid()
    order by cm.joined_at nulls last
    limit 1
  ) peer on true
  join auth.users u on u.id = peer.user_id
  left join public.profiles p on p.id = peer.user_id
  where c.id = p_conversation_id;
end;
$$;

create or replace function public.berries_chat_mark_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if not public.berries_chat_is_member(p_conversation_id, v_user_id) then
    raise exception 'You are not a member of this conversation';
  end if;

  update public.conversation_members
  set last_read_at = v_now
  where conversation_id = p_conversation_id
    and user_id = v_user_id;

  update public.messages
  set read_at = coalesce(read_at, v_now)
  where conversation_id = p_conversation_id
    and coalesce(sender_user_id::text, sender_id::text) is distinct from v_user_id::text
    and read_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------

grant select, insert, update, delete
on public.conversations,
   public.conversation_members,
   public.messages,
   public.message_attachments,
   public.chat_typing,
   public.chat_presence,
   public.berries_chat_push_tokens
to authenticated;

grant execute on function public.berries_chat_is_member(uuid, uuid) to authenticated;
grant execute on function public.berries_chat_get_profiles(uuid[]) to authenticated;
grant execute on function public.berries_chat_get_conversation_peer(uuid) to authenticated;
grant execute on function public.berries_chat_mark_read(uuid) to authenticated;

alter table public.messages enable row level security;
alter table public.message_attachments enable row level security;
alter table public.chat_typing enable row level security;
alter table public.chat_presence enable row level security;

drop policy if exists berries_chat_messages_read_repair on public.messages;
create policy berries_chat_messages_read_repair
on public.messages for select
to authenticated
using (public.berries_chat_is_member(conversation_id, auth.uid()));

drop policy if exists berries_chat_messages_send_repair on public.messages;
create policy berries_chat_messages_send_repair
on public.messages for insert
to authenticated
with check (
  public.berries_chat_is_member(conversation_id, auth.uid())
  and coalesce(sender_user_id::text, sender_id::text) = auth.uid()::text
);

drop policy if exists berries_chat_messages_edit_repair on public.messages;
create policy berries_chat_messages_edit_repair
on public.messages for update
to authenticated
using (coalesce(sender_user_id::text, sender_id::text) = auth.uid()::text)
with check (coalesce(sender_user_id::text, sender_id::text) = auth.uid()::text);

drop policy if exists berries_chat_messages_delete_repair on public.messages;
create policy berries_chat_messages_delete_repair
on public.messages for delete
to authenticated
using (coalesce(sender_user_id::text, sender_id::text) = auth.uid()::text);

drop policy if exists berries_chat_attachments_read_repair on public.message_attachments;
create policy berries_chat_attachments_read_repair
on public.message_attachments for select
to authenticated
using (public.berries_chat_is_member(conversation_id, auth.uid()));

drop policy if exists berries_chat_attachments_send_repair on public.message_attachments;
create policy berries_chat_attachments_send_repair
on public.message_attachments for insert
to authenticated
with check (
  public.berries_chat_is_member(conversation_id, auth.uid())
  and coalesce(uploader_user_id::text, sender_user_id::text, user_id::text) = auth.uid()::text
);

drop policy if exists berries_chat_attachments_update_repair on public.message_attachments;
create policy berries_chat_attachments_update_repair
on public.message_attachments for update
to authenticated
using (coalesce(uploader_user_id::text, sender_user_id::text, user_id::text) = auth.uid()::text)
with check (coalesce(uploader_user_id::text, sender_user_id::text, user_id::text) = auth.uid()::text);

drop policy if exists berries_chat_typing_read_repair on public.chat_typing;
create policy berries_chat_typing_read_repair
on public.chat_typing for select
to authenticated
using (public.berries_chat_is_member(conversation_id, auth.uid()));

drop policy if exists berries_chat_typing_write_repair on public.chat_typing;
create policy berries_chat_typing_write_repair
on public.chat_typing for all
to authenticated
using (user_id = auth.uid())
with check (
  user_id = auth.uid()
  and public.berries_chat_is_member(conversation_id, auth.uid())
);

drop policy if exists berries_chat_presence_read_repair on public.chat_presence;
create policy berries_chat_presence_read_repair
on public.chat_presence for select
to authenticated
using (true);

drop policy if exists berries_chat_presence_write_repair on public.chat_presence;
create policy berries_chat_presence_write_repair
on public.chat_presence for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Storage bucket and policies for all chat media
-- ---------------------------------------------------------------------------

insert into storage.buckets(id, name, public, file_size_limit)
values ('chat-media', 'chat-media', true, 524288000)
on conflict (id) do update
set public = true,
    file_size_limit = excluded.file_size_limit;

drop policy if exists berries_chat_media_read_repair on storage.objects;
create policy berries_chat_media_read_repair
on storage.objects for select
to authenticated
using (bucket_id = 'chat-media');

drop policy if exists berries_chat_media_upload_repair on storage.objects;
create policy berries_chat_media_upload_repair
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'chat-media'
  and (storage.foldername(name))[1] = 'social-chat'
);

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

alter table public.messages replica identity full;
alter table public.message_attachments replica identity full;
alter table public.chat_typing replica identity full;
alter table public.chat_presence replica identity full;

do $$
begin
  begin
    alter publication supabase_realtime add table public.messages;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.message_attachments;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.chat_typing;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.chat_presence;
  exception when duplicate_object then null;
  end;
end
$$;

notify pgrst, 'reload schema';

commit;
