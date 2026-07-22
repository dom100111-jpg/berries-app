-- Use one ride-request lifecycle validator and reconcile terminal trip rows.

drop trigger if exists trg_allow_ride_request_status_transition on public.berries_ride_requests;
drop function if exists public.allow_ride_request_status_transition();

create or replace function public.validate_ride_status_transition()
returns trigger
language plpgsql
as $$
begin
  new.status := lower(trim(coalesce(new.status, 'open')));

  if tg_op = 'INSERT' or lower(trim(coalesce(old.status, 'open'))) = new.status then
    return new;
  end if;

  old.status := lower(trim(coalesce(old.status, 'open')));

  -- The driver trip row is authoritative when recovering a request that
  -- missed its terminal realtime update.
  if new.status in ('completed', 'cancelled') and exists (
    select 1 from public.berries_ride_trips t
    where t.request_id = new.id and lower(trim(t.status)) = new.status
  ) then return new; end if;

  if old.status = 'open' and new.status in ('searching', 'accepted', 'assigned', 'cancelled', 'expired') then return new; end if;
  if old.status in ('searching', 'assigned', 'accepted') and new.status in ('accepted', 'assigned', 'driver_to_pickup', 'cancelled', 'expired') then return new; end if;
  if old.status = 'driver_to_pickup' and new.status in ('arrived', 'cancelled', 'expired') then return new; end if;
  if old.status = 'arrived' and new.status in ('picked_up', 'driver_to_dropoff', 'cancelled', 'expired') then return new; end if;
  if old.status = 'picked_up' and new.status in ('driver_to_dropoff', 'in_progress', 'to_dropoff', 'completed', 'cancelled', 'expired') then return new; end if;
  if old.status in ('driver_to_dropoff', 'in_progress', 'to_dropoff') and new.status in ('completed', 'cancelled', 'expired') then return new; end if;
  if old.status in ('completed', 'cancelled', 'expired') and new.status = old.status then return new; end if;

  raise exception 'Invalid ride status transition from % to %', old.status, new.status;
end;
$$;

drop trigger if exists trg_validate_ride_status_transition on public.berries_ride_requests;
create trigger trg_validate_ride_status_transition
before update of status on public.berries_ride_requests
for each row execute function public.validate_ride_status_transition();

create or replace function public.berries_advance_ride_trip_status(
  p_trip_id uuid,
  p_next_status text,
  p_note text default null
)
returns public.berries_ride_trips
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_trip public.berries_ride_trips%rowtype;
  v_request public.berries_ride_requests%rowtype;
  v_current text;
  v_next text;
  v_request_status text;
  v_now timestamptz := now();
begin
  select * into v_trip from public.berries_ride_trips where id = p_trip_id;
  if not found then raise exception 'Trip not found'; end if;

  select * into v_request from public.berries_ride_requests
  where id = v_trip.request_id for update;
  if not found then raise exception 'Ride request not found'; end if;

  select * into v_trip from public.berries_ride_trips
  where id = p_trip_id for update;

  if not exists (
    select 1 from public.transport_provider_profiles p
    where p.id = v_trip.provider_id and p.user_id = auth.uid()
  ) then raise exception 'Only the assigned driver can update this trip'; end if;

  v_current := case lower(trim(coalesce(v_trip.status, '')))
    when 'assigned' then 'accepted'
    when 'driver_en_route' then 'driver_to_pickup'
    when 'on_trip' then 'driver_to_dropoff'
    when 'to_dropoff' then 'driver_to_dropoff'
    when 'in_progress' then 'driver_to_dropoff'
    else lower(trim(coalesce(v_trip.status, '')))
  end;
  v_next := case lower(trim(coalesce(p_next_status, '')))
    when 'assigned' then 'accepted'
    when 'driver_en_route' then 'driver_to_pickup'
    when 'on_trip' then 'driver_to_dropoff'
    when 'to_dropoff' then 'driver_to_dropoff'
    when 'in_progress' then 'driver_to_dropoff'
    else lower(trim(coalesce(p_next_status, '')))
  end;

  if v_current <> v_next and not (
    (v_current = 'accepted' and v_next in ('driver_to_pickup', 'cancelled'))
    or (v_current = 'driver_to_pickup' and v_next in ('arrived', 'cancelled'))
    or (v_current = 'arrived' and v_next in ('picked_up', 'driver_to_dropoff', 'cancelled'))
    or (v_current = 'picked_up' and v_next in ('driver_to_dropoff', 'completed', 'cancelled'))
    or (v_current = 'driver_to_dropoff' and v_next in ('completed', 'cancelled'))
  ) then
    raise exception 'Invalid trip transition from % to %', v_current, v_next;
  end if;

  update public.berries_ride_trips t set
    status = v_next,
    status_history = coalesce(t.status_history, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object('status', v_next, 'timestamp', v_now, 'note', p_note)
    ),
    arrived_at = case when v_next = 'arrived' then coalesce(t.arrived_at, v_now) else t.arrived_at end,
    picked_up_at = case when v_next in ('picked_up', 'driver_to_dropoff') then coalesce(t.picked_up_at, v_now) else t.picked_up_at end,
    completed_at = case when v_next = 'completed' then coalesce(t.completed_at, v_now) else t.completed_at end,
    cancelled_at = case when v_next = 'cancelled' then coalesce(t.cancelled_at, v_now) else t.cancelled_at end,
    cancellation_reason = case when v_next = 'cancelled' then coalesce(p_note, t.cancellation_reason, 'Cancelled by driver') else t.cancellation_reason end,
    updated_at = v_now
  where t.id = p_trip_id
  returning * into v_trip;

  v_request_status := case when v_next = 'driver_to_dropoff' then 'picked_up' else v_next end;
  update public.berries_ride_requests r set
    status = v_request_status,
    accepted_provider_id = case when v_next = 'driver_to_pickup' then v_trip.provider_id else r.accepted_provider_id end,
    provider_id = case when v_next = 'driver_to_pickup' then v_trip.provider_id else r.provider_id end,
    driver_id = case when v_next = 'driver_to_pickup' then v_trip.provider_id else r.driver_id end,
    arrived_at = case when v_next = 'arrived' then coalesce(r.arrived_at, v_now) else r.arrived_at end,
    picked_up_at = case when v_next in ('picked_up', 'driver_to_dropoff') then coalesce(r.picked_up_at, v_now) else r.picked_up_at end,
    completed_at = case when v_next = 'completed' then coalesce(r.completed_at, v_now) else r.completed_at end,
    cancelled_at = case when v_next = 'cancelled' then coalesce(r.cancelled_at, v_now) else r.cancelled_at end,
    updated_at = v_now
  where r.id = v_trip.request_id;

  if v_next in ('completed', 'cancelled') then
    delete from public.transport_live_locations where request_id = v_trip.request_id;
  end if;

  return v_trip;
end;
$$;

revoke all on function public.berries_advance_ride_trip_status(uuid, text, text) from public;
grant execute on function public.berries_advance_ride_trip_status(uuid, text, text) to authenticated;

-- A trip row is the driver's authoritative lifecycle record. Repair requests
-- that stayed active after their matching trip reached a terminal state.
with latest_terminal_trip as (
  select distinct on (t.request_id)
    t.request_id,
    lower(trim(t.status)) as terminal_status,
    t.completed_at,
    t.cancelled_at,
    t.updated_at
  from public.berries_ride_trips t
  where t.request_id is not null
    and lower(trim(t.status)) in ('completed', 'cancelled')
  order by t.request_id, t.updated_at desc nulls last, t.created_at desc nulls last
)
update public.berries_ride_requests r
set status = t.terminal_status,
    completed_at = case when t.terminal_status = 'completed' then coalesce(r.completed_at, t.completed_at, t.updated_at, now()) else r.completed_at end,
    cancelled_at = case when t.terminal_status = 'cancelled' then coalesce(r.cancelled_at, t.cancelled_at, t.updated_at, now()) else r.cancelled_at end,
    updated_at = greatest(coalesce(r.updated_at, '-infinity'::timestamptz), coalesce(t.updated_at, now()))
from latest_terminal_trip t
where r.id = t.request_id
  and lower(trim(coalesce(r.status, 'open'))) not in ('completed', 'cancelled', 'expired');

-- Terminal requests must not remain attached to a live-location session.
delete from public.transport_live_locations l
using public.berries_ride_requests r
where l.request_id = r.id
  and lower(trim(coalesce(r.status, ''))) in ('completed', 'cancelled', 'expired');

-- Assigned rides with no active trip activity must not trap a customer or
-- driver forever. They are no longer restored by either dashboard.
update public.berries_ride_requests r
set status = 'expired', updated_at = now()
where lower(trim(coalesce(r.status, ''))) in (
    'accepted', 'assigned', 'driver_to_pickup', 'arrived', 'picked_up',
    'driver_to_dropoff', 'in_progress', 'to_dropoff', 'on_trip'
  )
  and coalesce(r.updated_at, r.created_at) < now() - interval '12 hours'
  and not exists (
    select 1 from public.berries_ride_trips t
    where t.request_id = r.id
      and lower(trim(coalesce(t.status, ''))) in (
        'accepted', 'driver_to_pickup', 'arrived', 'picked_up',
        'driver_to_dropoff', 'in_progress', 'to_dropoff', 'on_trip'
      )
      and coalesce(t.updated_at, t.created_at) >= now() - interval '12 hours'
  );
