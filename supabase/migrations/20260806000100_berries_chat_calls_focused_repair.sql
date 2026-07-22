-- Berries Chat focused voice/video call repair.
-- The receiver acknowledges when its incoming-call screen is actively ringing.
-- The caller uses that acknowledgement to change Calling -> Ringing.

begin;

alter table public.berries_chat_call_participants
  add column if not exists ringing_acknowledged_at timestamptz;

create or replace function public.berries_chat_reset_ringing_acknowledgement()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if new.status = 'ringing'
     and (
       old.status is distinct from new.status
       or old.invited_at is distinct from new.invited_at
     ) then
    new.ringing_acknowledged_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_berries_chat_reset_ringing_acknowledgement
  on public.berries_chat_call_participants;

create trigger trg_berries_chat_reset_ringing_acknowledgement
before update on public.berries_chat_call_participants
for each row
execute function public.berries_chat_reset_ringing_acknowledgement();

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

notify pgrst, 'reload schema';

commit;
