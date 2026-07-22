-- Berries Chat Sprint 1
-- WhatsApp-style direct conversations: inbox metadata, unread counts,
-- read receipts, presence-compatible realtime, and reliable conversation ordering.

begin;

-- These tables are already used by the existing Berries chat screens. Stop with
-- a clear error instead of partially installing the migration on the wrong DB.
do $$
begin
  if to_regclass('public.conversations') is null then
    raise exception 'Berries Chat Sprint 1 requires public.conversations';
  end if;
  if to_regclass('public.conversation_members') is null then
    raise exception 'Berries Chat Sprint 1 requires public.conversation_members';
  end if;
  if to_regclass('public.messages') is null then
    raise exception 'Berries Chat Sprint 1 requires public.messages';
  end if;
end
$$;

alter table public.conversations
  add column if not exists updated_at timestamptz not null default now();

alter table public.conversation_members
  add column if not exists last_read_at timestamptz,
  add column if not exists pinned_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists muted_until timestamptz;

-- Existing conversations begin in a read state so an upgrade does not suddenly
-- mark every historical message as unread.
update public.conversation_members
set last_read_at = now()
where last_read_at is null;

alter table public.conversation_members
  alter column last_read_at set default now();

alter table public.messages
  add column if not exists delivered_at timestamptz not null default now(),
  add column if not exists read_at timestamptz,
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz;

create index if not exists conversation_members_user_conversation_idx
  on public.conversation_members(user_id, conversation_id);

create index if not exists conversation_members_inbox_idx
  on public.conversation_members(user_id, archived_at, pinned_at desc, last_read_at desc);

create index if not exists messages_conversation_created_idx
  on public.messages(conversation_id, created_at desc);

create index if not exists messages_conversation_unread_idx
  on public.messages(conversation_id, read_at, created_at desc);

create or replace function public.berries_chat_touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations
  set updated_at = coalesce(new.created_at, now())
  where id = new.conversation_id;

  return new;
end;
$$;

drop trigger if exists berries_chat_touch_conversation_trigger on public.messages;
create trigger berries_chat_touch_conversation_trigger
after insert on public.messages
for each row execute function public.berries_chat_touch_conversation();

create or replace function public.berries_chat_mark_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = v_user_id
  ) then
    raise exception 'You are not a member of this conversation';
  end if;

  update public.conversation_members
  set last_read_at = v_now
  where conversation_id = p_conversation_id
    and user_id = v_user_id;

  -- Older Berries installations used either sender_id or sender_user_id.
  -- Dynamic SQL lets the same migration work with either schema safely.
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'messages' and column_name = 'sender_id'
  ) then
    execute $sql$
      update public.messages
      set read_at = coalesce(read_at, $1)
      where conversation_id = $2
        and sender_id is distinct from $3
        and read_at is null
    $sql$ using v_now, p_conversation_id, v_user_id;
  elsif exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'messages' and column_name = 'sender_user_id'
  ) then
    execute $sql$
      update public.messages
      set read_at = coalesce(read_at, $1)
      where conversation_id = $2
        and sender_user_id is distinct from $3
        and read_at is null
    $sql$ using v_now, p_conversation_id, v_user_id;
  end if;
end;
$$;

revoke all on function public.berries_chat_mark_read(uuid) from public;
grant execute on function public.berries_chat_mark_read(uuid) to authenticated;

alter table public.conversations replica identity full;
alter table public.conversation_members replica identity full;
alter table public.messages replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'conversations'
    ) then
      alter publication supabase_realtime add table public.conversations;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'conversation_members'
    ) then
      alter publication supabase_realtime add table public.conversation_members;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'messages'
    ) then
      alter publication supabase_realtime add table public.messages;
    end if;
  end if;
end
$$;

notify pgrst, 'reload schema';
commit;
