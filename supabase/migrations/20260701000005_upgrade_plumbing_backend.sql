-- ============================================================
-- BERRIES PLUMBING SERVICE - FULL BACKEND SQL
-- Phase 1 production foundation (upgrade from v00004)
-- ============================================================

create extension if not exists pgcrypto;

-- ============================================================
-- 1. PROVIDER PROFILES
-- ============================================================

create table if not exists public.plumbing_provider_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text,
  display_name text,
  phone text,
  profile_photo_url text,
  service_radius_km numeric not null default 25,
  is_available boolean not null default false,
  is_verified boolean not null default false,
  rating_avg numeric not null default 0,
  rating_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id)
);

-- ============================================================
-- 2. LIVE LOCATIONS
-- ============================================================

create table if not exists public.plumbing_live_locations (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.plumbing_provider_profiles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  latitude numeric not null,
  longitude numeric not null,
  heading numeric,
  accuracy numeric,
  is_online boolean not null default true,
  updated_at timestamptz not null default now(),
  unique(provider_id)
);

-- ============================================================
-- 3. REQUESTS
-- ============================================================

create table if not exists public.plumbing_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  provider_id uuid references public.plumbing_provider_profiles(id) on delete set null,
  status text not null default 'open',
  address text,
  latitude numeric,
  longitude numeric,
  problem_type text,
  description text,
  urgency text not null default 'normal',
  preferred_date date,
  preferred_time text,
  accepted_at timestamptz,
  started_at timestamptz,
  provider_completed_at timestamptz,
  customer_confirmed_at timestamptz,
  rated_at timestamptz,
  cancelled_at timestamptz,
  expired_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.plumbing_requests drop constraint if exists plumbing_requests_status_check;

alter table public.plumbing_requests add constraint plumbing_requests_status_check check (
  status in (
    'open',
    'accepted',
    'scheduled',
    'in_progress',
    'provider_completed',
    'customer_confirmed',
    'rated',
    'cancelled',
    'expired',
    'disputed'
  )
);

alter table public.plumbing_requests drop constraint if exists plumbing_requests_urgency_check;

alter table public.plumbing_requests add constraint plumbing_requests_urgency_check check (
  urgency in ('low', 'normal', 'urgent', 'emergency')
);

-- ============================================================
-- 4. REQUEST OFFERS
-- ============================================================

create table if not exists public.plumbing_request_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.plumbing_requests(id) on delete cascade,
  provider_id uuid not null references public.plumbing_provider_profiles(id) on delete cascade,
  status text not null default 'sent',
  distance_km numeric,
  sent_at timestamptz not null default now(),
  opened_at timestamptz,
  accepted_at timestamptz,
  expired_at timestamptz,
  unique(request_id, provider_id)
);

alter table public.plumbing_request_offers drop constraint if exists plumbing_request_offers_status_check;

alter table public.plumbing_request_offers add constraint plumbing_request_offers_status_check check (
  status in ('sent', 'opened', 'accepted', 'expired', 'declined')
);

-- ============================================================
-- 5. MESSAGES
-- ============================================================

create table if not exists public.plumbing_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.plumbing_requests(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  message text,
  image_url text,
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 6. PHOTOS
-- ============================================================

create table if not exists public.plumbing_request_photos (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.plumbing_requests(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  photo_url text not null,
  photo_type text not null default 'problem',
  created_at timestamptz not null default now()
);

-- ============================================================
-- 7. RATINGS
-- ============================================================

create table if not exists public.plumbing_ratings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.plumbing_requests(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete cascade,
  provider_id uuid not null references public.plumbing_provider_profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique(request_id)
);

-- ============================================================
-- INDEXES
-- ============================================================

create index if not exists idx_plumbing_provider_user_id on public.plumbing_provider_profiles(user_id);
create index if not exists idx_plumbing_provider_available_verified on public.plumbing_provider_profiles(is_available, is_verified);
create index if not exists idx_plumbing_locations_provider_id on public.plumbing_live_locations(provider_id);
create index if not exists idx_plumbing_locations_online_updated on public.plumbing_live_locations(is_online, updated_at);
create index if not exists idx_plumbing_requests_customer_id on public.plumbing_requests(customer_id);
create index if not exists idx_plumbing_requests_provider_id on public.plumbing_requests(provider_id);
create index if not exists idx_plumbing_requests_status on public.plumbing_requests(status);
create index if not exists idx_plumbing_requests_created_at on public.plumbing_requests(created_at desc);
create index if not exists idx_plumbing_offers_request_id on public.plumbing_request_offers(request_id);
create index if not exists idx_plumbing_offers_provider_id on public.plumbing_request_offers(provider_id);
create index if not exists idx_plumbing_messages_request_created on public.plumbing_messages(request_id, created_at asc);
create index if not exists idx_plumbing_photos_request_id on public.plumbing_request_photos(request_id);
create index if not exists idx_plumbing_ratings_provider_id on public.plumbing_ratings(provider_id);

-- ============================================================
-- HELPER DISTANCE FUNCTION
-- ============================================================

create or replace function public.plumbing_distance_km(
  lat1 numeric,
  lon1 numeric,
  lat2 numeric,
  lon2 numeric
) returns numeric language sql immutable as $$  select (
    6371 * acos(
      least(
        1,
        greatest(
          -1,
          cos(radians(lat1::double precision))
          * cos(radians(lat2::double precision))
          * cos(radians((lon2 - lon1)::double precision))
          + sin(radians(lat1::double precision))
          * sin(radians(lat2::double precision))
        )
      )
    )
  )::numeric;$$;

-- ============================================================
-- CREATE REQUEST + MATCH NEARBY PLUMBERS
-- ============================================================

create or replace function public.create_plumbing_request(
  p_address text,
  p_latitude numeric,
  p_longitude numeric,
  p_problem_type text,
  p_description text,
  p_urgency text default 'normal',
  p_preferred_date date default null,
  p_preferred_time text default null
) returns public.plumbing_requests language plpgsql security definer set search_path = public, auth as $$declare
  v_request public.plumbing_requests;
begin
  insert into public.plumbing_requests (
    customer_id,
    address,
    latitude,
    longitude,
    problem_type,
    description,
    urgency,
    preferred_date,
    preferred_time,
    status
  )
  values (
    auth.uid(),
    p_address,
    p_latitude,
    p_longitude,
    p_problem_type,
    p_description,
    coalesce(p_urgency, 'normal'),
    p_preferred_date,
    p_preferred_time,
    'open'
  )
  returning * into v_request;

  insert into public.plumbing_request_offers (
    request_id,
    provider_id,
    status,
    distance_km
  )
  select
    v_request.id,
    p.id,
    'sent',
    public.plumbing_distance_km(
      p_latitude,
      p_longitude,
      l.latitude,
      l.longitude
    )
  from public.plumbing_provider_profiles p
  join public.plumbing_live_locations l
    on l.provider_id = p.id
  where p.is_verified = true
    and p.is_available = true
    and l.is_online = true
    and l.updated_at > now() - interval '15 minutes'
    and public.plumbing_distance_km(
      p_latitude,
      p_longitude,
      l.latitude,
      l.longitude
    ) <= p.service_radius_km
  order by public.plumbing_distance_km(
    p_latitude,
    p_longitude,
    l.latitude,
    l.longitude
  )
  limit 30
  on conflict (request_id, provider_id) do nothing;

  insert into public.plumbing_messages (
    request_id,
    sender_id,
    message,
    is_system
  )
  values (
    v_request.id,
    auth.uid(),
    'Plumbing request created.',
    true
  );

  return v_request;
end;$$;

-- ============================================================
-- PROVIDER OPENS OFFER
-- ============================================================

create or replace function public.open_plumbing_offer(
  p_request_id uuid,
  p_provider_id uuid
) returns void language plpgsql security definer set search_path = public, auth as $$begin
  if not exists (
    select 1
    from public.plumbing_provider_profiles
    where id = p_provider_id
      and user_id = auth.uid()
  ) then
    raise exception 'Unauthorized provider.';
  end if;

  update public.plumbing_request_offers
  set status = 'opened',
      opened_at = now()
  where request_id = p_request_id
    and provider_id = p_provider_id
    and status = 'sent';
end;$$;

-- ============================================================
-- ATOMIC ACCEPT FUNCTION
-- ONLY ONE PLUMBER CAN ACCEPT
-- ============================================================

create or replace function public.accept_plumbing_request(
  p_request_id uuid,
  p_provider_id uuid
) returns public.plumbing_requests language plpgsql security definer set search_path = public, auth as $$declare
  v_request public.plumbing_requests;
  v_user_id uuid;
begin
  v_user_id := auth.uid();

  if not exists (
    select 1
    from public.plumbing_provider_profiles
    where id = p_provider_id
      and user_id = v_user_id
      and is_verified = true
      and is_available = true
  ) then
    raise exception 'You are not authorized to accept this plumbing request.';
  end if;

  update public.plumbing_requests
  set
    provider_id = p_provider_id,
    status = 'accepted',
    accepted_at = now(),
    updated_at = now()
  where id = p_request_id
    and status = 'open'
    and provider_id is null
  returning * into v_request;

  if v_request.id is null then
    raise exception 'Request is no longer available.';
  end if;

  update public.plumbing_request_offers
  set status = 'expired',
      expired_at = now()
  where request_id = p_request_id
    and provider_id <> p_provider_id
    and status in ('sent', 'opened');

  update public.plumbing_request_offers
  set status = 'accepted',
      accepted_at = now()
  where request_id = p_request_id
    and provider_id = p_provider_id;

  insert into public.plumbing_messages (
    request_id,
    sender_id,
    message,
    is_system
  )
  values (
    p_request_id,
    v_user_id,
    'Plumber accepted the request.',
    true
  );

  return v_request;
end;$$;

-- ============================================================
-- PROVIDER STARTS SERVICE
-- ============================================================

create or replace function public.start_plumbing_service(
  p_request_id uuid,
  p_provider_id uuid
) returns public.plumbing_requests language plpgsql security definer set search_path = public, auth as $$declare
  v_request public.plumbing_requests;
begin
  if not exists (
    select 1
    from public.plumbing_provider_profiles
    where id = p_provider_id
      and user_id = auth.uid()
  ) then
    raise exception 'Unauthorized provider.';
  end if;

  update public.plumbing_requests
  set status = 'in_progress',
      started_at = now(),
      updated_at = now()
  where id = p_request_id
    and provider_id = p_provider_id
    and status in ('accepted', 'scheduled')
  returning * into v_request;

  if v_request.id is null then
    raise exception 'Cannot start this service.';
  end if;

  insert into public.plumbing_messages (
    request_id,
    sender_id,
    message,
    is_system
  )
  values (
    p_request_id,
    auth.uid(),
    'Plumbing service started.',
    true
  );

  return v_request;
end;$$;

-- ============================================================
-- PROVIDER MARKS SERVICE DONE
-- ============================================================

create or replace function public.complete_plumbing_service_provider(
  p_request_id uuid,
  p_provider_id uuid
) returns public.plumbing_requests language plpgsql security definer set search_path = public, auth as $$declare
  v_request public.plumbing_requests;
begin
  if not exists (
    select 1
    from public.plumbing_provider_profiles
    where id = p_provider_id
      and user_id = auth.uid()
  ) then
    raise exception 'Unauthorized provider.';
  end if;

  update public.plumbing_requests
  set status = 'provider_completed',
      provider_completed_at = now(),
      updated_at = now()
  where id = p_request_id
    and provider_id = p_provider_id
    and status in ('accepted', 'scheduled', 'in_progress')
  returning * into v_request;

  if v_request.id is null then
    raise exception 'Cannot complete this service.';
  end if;

  insert into public.plumbing_messages (
    request_id,
    sender_id,
    message,
    is_system
  )
  values (
    p_request_id,
    auth.uid(),
    'Plumber marked the service as done. Waiting for customer confirmation.',
    true
  );

  return v_request;
end;$$;

-- ============================================================
-- CUSTOMER CONFIRMS COMPLETION
-- ============================================================

create or replace function public.confirm_plumbing_service_customer(
  p_request_id uuid
) returns public.plumbing_requests language plpgsql security definer set search_path = public, auth as $$declare
  v_request public.plumbing_requests;
begin
  update public.plumbing_requests
  set status = 'customer_confirmed',
      customer_confirmed_at = now(),
      updated_at = now()
  where id = p_request_id
    and customer_id = auth.uid()
    and status = 'provider_completed'
  returning * into v_request;

  if v_request.id is null then
    raise exception 'Cannot confirm this service.';
  end if;

  insert into public.plumbing_messages (
    request_id,
    sender_id,
    message,
    is_system
  )
  values (
    p_request_id,
    auth.uid(),
    'Customer confirmed the plumbing service is complete.',
    true
  );

  return v_request;
end;$$;

-- ============================================================
-- CUSTOMER RATES PLUMBER
-- ============================================================

create or replace function public.rate_plumbing_provider(
  p_request_id uuid,
  p_rating integer,
  p_comment text default null
) returns public.plumbing_ratings language plpgsql security definer set search_path = public, auth as $$declare
  v_request public.plumbing_requests;
  v_rating public.plumbing_ratings;
begin
  if p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5.';
  end if;

  select *
  into v_request
  from public.plumbing_requests
  where id = p_request_id
    and customer_id = auth.uid()
    and status = 'customer_confirmed';

  if v_request.id is null then
    raise exception 'You cannot rate this request.';
  end if;

  insert into public.plumbing_ratings (
    request_id,
    customer_id,
    provider_id,
    rating,
    comment
  )
  values (
    p_request_id,
    auth.uid(),
    v_request.provider_id,
    p_rating,
    p_comment
  )
  returning * into v_rating;

  update public.plumbing_requests
  set status = 'rated',
      rated_at = now(),
      updated_at = now()
  where id = p_request_id;

  update public.plumbing_provider_profiles p
  set rating_avg = sub.avg_rating,
      rating_count = sub.rating_count,
      updated_at = now()
  from (
    select
      provider_id,
      avg(rating)::numeric(10,2) as avg_rating,
      count(*)::integer as rating_count
    from public.plumbing_ratings
    where provider_id = v_request.provider_id
    group by provider_id
  ) sub
  where p.id = sub.provider_id;

  insert into public.plumbing_messages (
    request_id,
    sender_id,
    message,
    is_system
  )
  values (
    p_request_id,
    auth.uid(),
    'Customer rated the plumber. Job closed.',
    true
  );

  return v_rating;
end;$$;

-- ============================================================
-- CUSTOMER CANCELS OPEN REQUEST
-- ============================================================

create or replace function public.cancel_plumbing_request(
  p_request_id uuid
) returns public.plumbing_requests language plpgsql security definer set search_path = public, auth as $$declare
  v_request public.plumbing_requests;
begin
  update public.plumbing_requests
  set status = 'cancelled',
      cancelled_at = now(),
      updated_at = now()
  where id = p_request_id
    and customer_id = auth.uid()
    and status in ('open', 'accepted', 'scheduled')
  returning * into v_request;

  if v_request.id is null then
    raise exception 'Cannot cancel this request.';
  end if;

  update public.plumbing_request_offers
  set status = 'expired',
      expired_at = now()
  where request_id = p_request_id
    and status in ('sent', 'opened');

  insert into public.plumbing_messages (
    request_id,
    sender_id,
    message,
    is_system
  )
  values (
    p_request_id,
    auth.uid(),
    'Customer cancelled the plumbing request.',
    true
  );

  return v_request;
end;$$;

-- ============================================================
-- EXPIRE STALE OPEN REQUESTS
-- ============================================================

create or replace function public.expire_stale_plumbing_requests()
returns void language plpgsql security definer set search_path = public as $$begin
  update public.plumbing_requests
  set status = 'expired',
      expired_at = now(),
      updated_at = now()
  where status = 'open'
    and provider_id is null
    and created_at < now() - interval '30 minutes';

  update public.plumbing_request_offers
  set status = 'expired',
      expired_at = now()
  where request_id in (
    select id
    from public.plumbing_requests
    where status = 'expired'
  )
  and status in ('sent', 'opened');
end;$$;

-- ============================================================
-- STORAGE BUCKET
-- ============================================================

insert into storage.buckets (id, name, public)
values ('plumbing-photos', 'plumbing-photos', true)
on conflict (id) do nothing;

-- ============================================================
-- ENABLE RLS
-- ============================================================

alter table public.plumbing_provider_profiles enable row level security;
alter table public.plumbing_live_locations enable row level security;
alter table public.plumbing_requests enable row level security;
alter table public.plumbing_request_offers enable row level security;
alter table public.plumbing_messages enable row level security;
alter table public.plumbing_request_photos enable row level security;
alter table public.plumbing_ratings enable row level security;

-- ============================================================
-- DROP OLD POLICIES
-- ============================================================

drop policy if exists plumbing_providers_select_own on public.plumbing_provider_profiles;
drop policy if exists plumbing_providers_select_public on public.plumbing_provider_profiles;
drop policy if exists plumbing_providers_insert_own on public.plumbing_provider_profiles;
drop policy if exists plumbing_providers_update_own on public.plumbing_provider_profiles;
drop policy if exists plumbing_providers_service_role on public.plumbing_provider_profiles;

drop policy if exists plumbing_locations_select_authenticated on public.plumbing_live_locations;
drop policy if exists plumbing_locations_insert_own on public.plumbing_live_locations;
drop policy if exists plumbing_locations_update_own on public.plumbing_live_locations;
drop policy if exists plumbing_locations_service_role on public.plumbing_live_locations;

drop policy if exists plumbing_requests_select_customer on public.plumbing_requests;
drop policy if exists plumbing_requests_select_provider on public.plumbing_requests;
drop policy if exists plumbing_requests_insert_customer on public.plumbing_requests;
drop policy if exists plumbing_requests_update_customer on public.plumbing_requests;
drop policy if exists plumbing_requests_update_provider on public.plumbing_requests;
drop policy if exists plumbing_requests_service_role on public.plumbing_requests;

drop policy if exists plumbing_offers_select_own on public.plumbing_request_offers;
drop policy if exists plumbing_offers_service_role on public.plumbing_request_offers;

drop policy if exists plumbing_messages_select_participant on public.plumbing_messages;
drop policy if exists plumbing_messages_insert_participant on public.plumbing_messages;
drop policy if exists plumbing_messages_service_role on public.plumbing_messages;

drop policy if exists plumbing_photos_select_participant on public.plumbing_request_photos;
drop policy if exists plumbing_photos_insert_participant on public.plumbing_request_photos;
drop policy if exists plumbing_photos_service_role on public.plumbing_request_photos;

drop policy if exists plumbing_ratings_select_public on public.plumbing_ratings;
drop policy if exists plumbing_ratings_insert_customer on public.plumbing_ratings;
drop policy if exists plumbing_ratings_service_role on public.plumbing_ratings;

-- ============================================================
-- PROVIDER PROFILE POLICIES
-- ============================================================

create policy plumbing_providers_select_authenticated
  on public.plumbing_provider_profiles for select
  to authenticated using (true);

create policy plumbing_providers_insert_own
  on public.plumbing_provider_profiles for insert
  to authenticated with check (user_id = auth.uid());

create policy plumbing_providers_update_own
  on public.plumbing_provider_profiles for update
  to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy plumbing_providers_service_role
  on public.plumbing_provider_profiles for all
  to service_role using (true) with check (true);

-- ============================================================
-- LOCATION POLICIES
-- ============================================================

create policy plumbing_locations_select_authenticated
  on public.plumbing_live_locations for select
  to authenticated using (true);

create policy plumbing_locations_insert_own
  on public.plumbing_live_locations for insert
  to authenticated with check (user_id = auth.uid());

create policy plumbing_locations_update_own
  on public.plumbing_live_locations for update
  to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy plumbing_locations_service_role
  on public.plumbing_live_locations for all
  to service_role using (true) with check (true);

-- ============================================================
-- REQUEST POLICIES
-- ============================================================

create policy plumbing_requests_select_customer
  on public.plumbing_requests for select
  to authenticated using (customer_id = auth.uid());

create policy plumbing_requests_select_provider
  on public.plumbing_requests for select
  to authenticated using (
    provider_id in (
      select id
      from public.plumbing_provider_profiles
      where user_id = auth.uid()
    )
    or id in (
      select request_id
      from public.plumbing_request_offers
      where provider_id in (
        select id
        from public.plumbing_provider_profiles
        where user_id = auth.uid()
      )
    )
  );

create policy plumbing_requests_insert_customer
  on public.plumbing_requests for insert
  to authenticated with check (customer_id = auth.uid());

create policy plumbing_requests_update_customer
  on public.plumbing_requests for update
  to authenticated using (customer_id = auth.uid())
  with check (customer_id = auth.uid());

create policy plumbing_requests_update_provider
  on public.plumbing_requests for update
  to authenticated using (
    provider_id in (
      select id
      from public.plumbing_provider_profiles
      where user_id = auth.uid()
    )
  ) with check (
    provider_id in (
      select id
      from public.plumbing_provider_profiles
      where user_id = auth.uid()
    )
  );

create policy plumbing_requests_service_role
  on public.plumbing_requests for all
  to service_role using (true) with check (true);

-- ============================================================
-- OFFER POLICIES
-- ============================================================

create policy plumbing_offers_select_own
  on public.plumbing_request_offers for select
  to authenticated using (
    provider_id in (
      select id
      from public.plumbing_provider_profiles
      where user_id = auth.uid()
    )
    or request_id in (
      select id
      from public.plumbing_requests
      where customer_id = auth.uid()
    )
  );

create policy plumbing_offers_service_role
  on public.plumbing_request_offers for all
  to service_role using (true) with check (true);

-- ============================================================
-- MESSAGE POLICIES
-- ============================================================

create policy plumbing_messages_select_participant
  on public.plumbing_messages for select
  to authenticated using (
    request_id in (
      select id
      from public.plumbing_requests
      where customer_id = auth.uid()
         or provider_id in (
           select id
           from public.plumbing_provider_profiles
           where user_id = auth.uid()
         )
    )
  );

create policy plumbing_messages_insert_participant
  on public.plumbing_messages for insert
  to authenticated with check (
    sender_id = auth.uid()
    and request_id in (
      select id
      from public.plumbing_requests
      where status not in ('rated', 'expired', 'cancelled')
        and (
          customer_id = auth.uid()
          or provider_id in (
            select id
            from public.plumbing_provider_profiles
            where user_id = auth.uid()
          )
        )
    )
  );

create policy plumbing_messages_service_role
  on public.plumbing_messages for all
  to service_role using (true) with check (true);

-- ============================================================
-- PHOTO POLICIES
-- ============================================================

create policy plumbing_photos_select_participant
  on public.plumbing_request_photos for select
  to authenticated using (
    request_id in (
      select id
      from public.plumbing_requests
      where customer_id = auth.uid()
         or provider_id in (
           select id
           from public.plumbing_provider_profiles
           where user_id = auth.uid()
         )
    )
  );

create policy plumbing_photos_insert_participant
  on public.plumbing_request_photos for insert
  to authenticated with check (
    uploaded_by = auth.uid()
    and request_id in (
      select id
      from public.plumbing_requests
      where status not in ('rated', 'expired', 'cancelled')
        and (
          customer_id = auth.uid()
          or provider_id in (
            select id
            from public.plumbing_provider_profiles
            where user_id = auth.uid()
          )
        )
    )
  );

create policy plumbing_photos_service_role
  on public.plumbing_request_photos for all
  to service_role using (true) with check (true);

-- ============================================================
-- RATING POLICIES
-- ============================================================

create policy plumbing_ratings_select_authenticated
  on public.plumbing_ratings for select
  to authenticated using (true);

create policy plumbing_ratings_insert_customer
  on public.plumbing_ratings for insert
  to authenticated with check (
    customer_id = auth.uid()
    and request_id in (
      select id
      from public.plumbing_requests
      where customer_id = auth.uid()
        and status = 'customer_confirmed'
    )
  );

create policy plumbing_ratings_service_role
  on public.plumbing_ratings for all
  to service_role using (true) with check (true);

-- ============================================================
-- STORAGE POLICIES
-- ============================================================

drop policy if exists plumbing_photos_storage_select on storage.objects;
drop policy if exists plumbing_photos_storage_insert on storage.objects;

create policy plumbing_photos_storage_select
  on storage.objects for select
  to authenticated using (bucket_id = 'plumbing-photos');

create policy plumbing_photos_storage_insert
  on storage.objects for insert
  to authenticated with check (
    bucket_id = 'plumbing-photos'
    and auth.uid() is not null
  );

-- ============================================================
-- DONE
-- ============================================================