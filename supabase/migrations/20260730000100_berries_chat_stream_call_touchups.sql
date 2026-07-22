-- Berries Chat / Stream / Call testing touch-ups
-- Adds a reliable inbox RPC and ensures typing/presence realtime support.
-- This migration is additive and does not remove messages or conversations.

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

alter table public.chat_typing enable row level security;
alter table public.chat_presence enable row level security;

grant select, insert, update, delete on public.chat_typing to authenticated;
grant select, insert, update, delete on public.chat_presence to authenticated;

drop policy if exists berries_chat_typing_read_touchup on public.chat_typing;
create policy berries_chat_typing_read_touchup
on public.chat_typing for select to authenticated
using (public.berries_chat_is_member(conversation_id, auth.uid()));

drop policy if exists berries_chat_typing_write_touchup on public.chat_typing;
create policy berries_chat_typing_write_touchup
on public.chat_typing for all to authenticated
using (user_id = auth.uid())
with check (
  user_id = auth.uid()
  and public.berries_chat_is_member(conversation_id, auth.uid())
);

drop policy if exists berries_chat_presence_read_touchup on public.chat_presence;
create policy berries_chat_presence_read_touchup
on public.chat_presence for select to authenticated
using (true);

drop policy if exists berries_chat_presence_write_touchup on public.chat_presence;
create policy berries_chat_presence_write_touchup
on public.chat_presence for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Security-definer inbox function. This avoids an empty Chat list when older
-- RLS policies hide one of the joined conversation/profile tables.
create or replace function public.berries_chat_list_inbox()
returns table (
  conversation jsonb,
  membership jsonb,
  profile jsonb,
  other_user_id uuid,
  last_message jsonb,
  unread_count bigint
)
language sql
stable
security definer
set search_path = public, auth, pg_catalog
as $$
  with my_memberships as (
    select cm.*
    from public.conversation_members cm
    where cm.user_id = auth.uid()
  )
  select
    to_jsonb(c) as conversation,
    to_jsonb(mine) as membership,
    case
      when peer.user_id is null then null
      else jsonb_build_object(
        'id', peer.user_id,
        'full_name', p.full_name,
        'username', p.username,
        'avatar_url', p.avatar_url,
        'phone', null,
        'email', u.email
      )
    end as profile,
    peer.user_id as other_user_id,
    case when latest.id is null then null else to_jsonb(latest) end as last_message,
    coalesce(unread.total, 0)::bigint as unread_count
  from my_memberships mine
  join public.conversations c on c.id = mine.conversation_id
  left join lateral (
    select cm.user_id
    from public.conversation_members cm
    where cm.conversation_id = mine.conversation_id
      and cm.user_id <> auth.uid()
    order by cm.joined_at nulls last
    limit 1
  ) peer on true
  left join auth.users u on u.id = peer.user_id
  left join public.profiles p on p.id = peer.user_id
  left join lateral (
    select m.*
    from public.messages m
    where m.conversation_id = mine.conversation_id
      and m.deleted_at is null
    order by m.created_at desc nulls last
    limit 1
  ) latest on true
  left join lateral (
    select count(*)::bigint as total
    from public.messages m
    where m.conversation_id = mine.conversation_id
      and coalesce(m.sender_user_id::text, m.sender_id::text) is distinct from auth.uid()::text
      and m.deleted_at is null
      and m.created_at > coalesce(mine.last_read_at, mine.joined_at, '-infinity'::timestamptz)
  ) unread on true
  order by
    (mine.pinned_at is not null) desc,
    mine.pinned_at desc nulls last,
    coalesce(latest.created_at, c.updated_at, c.created_at) desc nulls last;
$$;

revoke all on function public.berries_chat_list_inbox() from public;
grant execute on function public.berries_chat_list_inbox() to authenticated;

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
