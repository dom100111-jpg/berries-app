-- Berries Chat call media + presence repair
-- Keeps typing and online state durable without creating another conversation.

begin;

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

create or replace function public.berries_chat_set_presence(
  p_is_online boolean
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  insert into public.chat_presence(user_id, is_online, last_seen_at, updated_at)
  values (auth.uid(), coalesce(p_is_online, false), now(), now())
  on conflict (user_id)
  do update set
    is_online = excluded.is_online,
    last_seen_at = excluded.last_seen_at,
    updated_at = excluded.updated_at;
end;
$$;

create or replace function public.berries_chat_set_typing(
  p_conversation_id uuid,
  p_is_typing boolean
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.berries_chat_is_member(p_conversation_id, auth.uid()) then
    raise exception 'Conversation access denied';
  end if;

  insert into public.chat_typing(conversation_id, user_id, is_typing, updated_at)
  values (p_conversation_id, auth.uid(), coalesce(p_is_typing, false), now())
  on conflict (conversation_id, user_id)
  do update set
    is_typing = excluded.is_typing,
    updated_at = excluded.updated_at;
end;
$$;

grant execute on function public.berries_chat_set_presence(boolean) to authenticated;
grant execute on function public.berries_chat_set_typing(uuid, boolean) to authenticated;

alter table public.chat_typing replica identity full;
alter table public.chat_presence replica identity full;

do $$
begin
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
