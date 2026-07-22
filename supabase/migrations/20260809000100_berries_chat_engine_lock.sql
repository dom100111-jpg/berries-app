-- Berries Chat production lock: real presence/activity, local contact aliases,
-- richer user-controlled Chat preferences. Existing call/video tables are untouched.

alter table if exists public.chat_presence
  add column if not exists activity text not null default 'idle',
  add column if not exists activity_conversation_id uuid,
  add column if not exists activity_updated_at timestamptz not null default now();

create table if not exists public.berries_chat_contact_aliases (
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  contact_user_id uuid not null references auth.users(id) on delete cascade,
  alias_name text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_user_id, contact_user_id),
  check (owner_user_id <> contact_user_id)
);

alter table public.berries_chat_contact_aliases enable row level security;
drop policy if exists "chat aliases owner read" on public.berries_chat_contact_aliases;
create policy "chat aliases owner read" on public.berries_chat_contact_aliases
for select using (auth.uid() = owner_user_id);
drop policy if exists "chat aliases owner write" on public.berries_chat_contact_aliases;
create policy "chat aliases owner write" on public.berries_chat_contact_aliases
for all using (auth.uid() = owner_user_id) with check (auth.uid() = owner_user_id);

alter table if exists public.berries_chat_preferences
  add column if not exists show_last_seen boolean not null default true,
  add column if not exists show_typing_status boolean not null default true,
  add column if not exists show_recording_status boolean not null default true,
  add column if not exists incoming_ringtone text not null default 'berries',
  add column if not exists call_vibration boolean not null default true,
  add column if not exists chat_wallpaper text not null default 'classic',
  add column if not exists bubble_style text not null default 'soft';

create or replace function public.berries_chat_set_activity(
  p_conversation_id uuid,
  p_activity text
) returns void
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.chat_presence(user_id, is_online, last_seen_at, updated_at, activity, activity_conversation_id, activity_updated_at)
  values(auth.uid(), true, now(), now(), coalesce(nullif(p_activity,''),'idle'), p_conversation_id, now())
  on conflict (user_id) do update set
    is_online = true,
    last_seen_at = now(),
    updated_at = now(),
    activity = excluded.activity,
    activity_conversation_id = excluded.activity_conversation_id,
    activity_updated_at = now();
end;
$$;

grant execute on function public.berries_chat_set_activity(uuid,text) to authenticated;

create or replace function public.berries_chat_set_contact_alias(
  p_contact_user_id uuid,
  p_alias_name text,
  p_note text default null
) returns public.berries_chat_contact_aliases
language plpgsql security definer set search_path = public
as $$
declare v_row public.berries_chat_contact_aliases;
begin
  insert into public.berries_chat_contact_aliases(owner_user_id, contact_user_id, alias_name, note, updated_at)
  values(auth.uid(), p_contact_user_id, nullif(trim(p_alias_name),''), nullif(trim(p_note),''), now())
  on conflict (owner_user_id, contact_user_id) do update set
    alias_name = excluded.alias_name,
    note = excluded.note,
    updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;
grant execute on function public.berries_chat_set_contact_alias(uuid,text,text) to authenticated;

-- Ensure the realtime publication contains the state tables used by Chat.
do $$ begin
  alter publication supabase_realtime add table public.chat_presence;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.chat_typing;
exception when duplicate_object then null; end $$;
