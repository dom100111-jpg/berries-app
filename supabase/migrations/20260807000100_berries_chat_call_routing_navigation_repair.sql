-- Berries Chat call routing/navigation repair
-- Idempotently keeps the receiver acknowledgement available to the caller and
-- ensures participant updates are published through Supabase Realtime.

begin;

alter table public.berries_chat_call_participants
  add column if not exists ringing_acknowledged_at timestamptz;

create or replace function public.berries_chat_acknowledge_ringing(
  p_call_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  update public.berries_chat_call_participants p
  set ringing_acknowledged_at = coalesce(p.ringing_acknowledged_at, now())
  from public.berries_chat_calls c
  where p.call_id = p_call_id
    and p.user_id = v_user_id
    and p.status = 'ringing'
    and c.id = p.call_id
    and c.status = 'ringing';
end;
$$;

revoke all on function public.berries_chat_acknowledge_ringing(uuid) from public;
grant execute on function public.berries_chat_acknowledge_ringing(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'berries_chat_call_participants'
  ) then
    alter publication supabase_realtime
      add table public.berries_chat_call_participants;
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
