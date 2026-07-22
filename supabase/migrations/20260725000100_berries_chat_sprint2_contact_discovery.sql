-- Berries Chat Sprint 2
-- Privacy-preserving phone contact matching, exact email/phone discovery,
-- contact requests, personal QR invitations, and safe direct-chat creation.

begin;

create extension if not exists pgcrypto with schema extensions;

do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'Berries Chat Sprint 2 requires public.profiles';
  end if;
  if to_regclass('public.conversations') is null then
    raise exception 'Berries Chat Sprint 2 requires public.conversations';
  end if;
  if to_regclass('public.conversation_members') is null then
    raise exception 'Berries Chat Sprint 2 requires public.conversation_members';
  end if;
end
$$;

create table if not exists public.berries_chat_discovery_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_hash text,
  phone_hashes text[] not null default '{}'::text[],
  qr_token uuid not null default gen_random_uuid() unique,
  allow_email_search boolean not null default true,
  allow_phone_search boolean not null default true,
  allow_contact_matching boolean not null default true,
  allow_qr_invites boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.berries_chat_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  contact_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint berries_chat_contacts_not_self check (owner_user_id <> contact_user_id),
  constraint berries_chat_contacts_owner_contact_key unique (owner_user_id, contact_user_id)
);

create table if not exists public.berries_chat_contact_requests (
  id uuid primary key default gen_random_uuid(),
  sender_user_id uuid not null references auth.users(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint berries_chat_contact_requests_not_self check (sender_user_id <> recipient_user_id),
  constraint berries_chat_contact_requests_status_check
    check (status in ('pending', 'accepted', 'declined', 'cancelled'))
);

create table if not exists public.berries_chat_blocks (
  id uuid primary key default gen_random_uuid(),
  blocker_user_id uuid not null references auth.users(id) on delete cascade,
  blocked_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint berries_chat_blocks_not_self check (blocker_user_id <> blocked_user_id),
  constraint berries_chat_blocks_pair_key unique (blocker_user_id, blocked_user_id)
);

create unique index if not exists berries_chat_contact_requests_pending_pair_idx
  on public.berries_chat_contact_requests (
    least(sender_user_id::text, recipient_user_id::text),
    greatest(sender_user_id::text, recipient_user_id::text)
  )
  where status = 'pending';

create index if not exists berries_chat_contacts_owner_idx
  on public.berries_chat_contacts(owner_user_id, created_at desc);
create index if not exists berries_chat_contact_requests_recipient_idx
  on public.berries_chat_contact_requests(recipient_user_id, status, created_at desc);
create index if not exists berries_chat_contact_requests_sender_idx
  on public.berries_chat_contact_requests(sender_user_id, status, created_at desc);
create index if not exists berries_chat_discovery_email_idx
  on public.berries_chat_discovery_profiles(email_hash)
  where email_hash is not null;
create index if not exists berries_chat_discovery_phone_gin_idx
  on public.berries_chat_discovery_profiles using gin(phone_hashes);

create or replace function public.berries_chat_hash_value(p_value text)
returns text
language sql
immutable
strict
set search_path = public, extensions, pg_catalog
as $$
  select encode(digest(convert_to(p_value, 'UTF8'), 'sha256'), 'hex');
$$;

create or replace function public.berries_chat_normalize_email(p_value text)
returns text
language sql
immutable
as $$
  select nullif(lower(btrim(coalesce(p_value, ''))), '');
$$;

create or replace function public.berries_chat_phone_hashes(p_value text)
returns text[]
language plpgsql
immutable
set search_path = public, extensions, pg_catalog
as $$
declare
  v_digits text := regexp_replace(coalesce(p_value, ''), '[^0-9]', '', 'g');
  v_candidates text[] := '{}'::text[];
  v_result text[];
  v_candidate text;
begin
  if v_digits = '' then
    return '{}'::text[];
  end if;

  v_candidates := array_append(v_candidates, v_digits);
  if length(v_digits) >= 10 then
    v_candidates := array_append(v_candidates, right(v_digits, 10));
  end if;
  if length(v_digits) >= 9 then
    v_candidates := array_append(v_candidates, right(v_digits, 9));
  end if;

  select coalesce(array_agg(distinct public.berries_chat_hash_value(candidate)), '{}'::text[])
  into v_result
  from unnest(v_candidates) as candidate
  where candidate <> '';

  return v_result;
end;
$$;

create or replace function public.berries_chat_refresh_discovery_identity()
returns void
language plpgsql
security definer
set search_path = public, auth, extensions, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_phone text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select
    u.email,
    coalesce(nullif(u.phone, ''), nullif(p.phone, ''))
  into v_email, v_phone
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = v_user_id;

  insert into public.berries_chat_discovery_profiles (
    user_id,
    email_hash,
    phone_hashes,
    updated_at
  )
  values (
    v_user_id,
    case
      when public.berries_chat_normalize_email(v_email) is null then null
      else public.berries_chat_hash_value(public.berries_chat_normalize_email(v_email))
    end,
    public.berries_chat_phone_hashes(v_phone),
    now()
  )
  on conflict (user_id) do update
  set email_hash = excluded.email_hash,
      phone_hashes = excluded.phone_hashes,
      updated_at = now();
end;
$$;

-- Backfill discovery identities for existing accounts. Raw email addresses and
-- phone numbers are never stored in the discovery table.
insert into public.berries_chat_discovery_profiles (
  user_id,
  email_hash,
  phone_hashes,
  updated_at
)
select
  u.id,
  case
    when public.berries_chat_normalize_email(u.email) is null then null
    else public.berries_chat_hash_value(public.berries_chat_normalize_email(u.email))
  end,
  public.berries_chat_phone_hashes(coalesce(nullif(u.phone, ''), nullif(p.phone, ''))),
  now()
from auth.users u
left join public.profiles p on p.id = u.id
on conflict (user_id) do update
set email_hash = excluded.email_hash,
    phone_hashes = excluded.phone_hashes,
    updated_at = now();

create or replace function public.berries_chat_relationship_status(
  p_viewer_user_id uuid,
  p_target_user_id uuid
)
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select case
    when exists (
      select 1 from public.berries_chat_contacts c
      where c.owner_user_id = p_viewer_user_id
        and c.contact_user_id = p_target_user_id
    ) then 'contact'
    when exists (
      select 1 from public.berries_chat_contact_requests r
      where r.sender_user_id = p_target_user_id
        and r.recipient_user_id = p_viewer_user_id
        and r.status = 'pending'
    ) then 'incoming'
    when exists (
      select 1 from public.berries_chat_contact_requests r
      where r.sender_user_id = p_viewer_user_id
        and r.recipient_user_id = p_target_user_id
        and r.status = 'pending'
    ) then 'outgoing'
    else 'none'
  end;
$$;

create or replace function public.berries_chat_get_my_discovery_card()
returns table (
  qr_token uuid,
  allow_email_search boolean,
  allow_phone_search boolean,
  allow_contact_matching boolean,
  allow_qr_invites boolean
)
language plpgsql
security definer
set search_path = public, auth, extensions, pg_catalog
as $$
begin
  perform public.berries_chat_refresh_discovery_identity();

  return query
  select
    d.qr_token,
    d.allow_email_search,
    d.allow_phone_search,
    d.allow_contact_matching,
    d.allow_qr_invites
  from public.berries_chat_discovery_profiles d
  where d.user_id = auth.uid();
end;
$$;

create or replace function public.berries_chat_update_discovery_settings(
  p_allow_email_search boolean,
  p_allow_phone_search boolean,
  p_allow_contact_matching boolean,
  p_allow_qr_invites boolean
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

  perform public.berries_chat_refresh_discovery_identity();

  update public.berries_chat_discovery_profiles
  set allow_email_search = coalesce(p_allow_email_search, allow_email_search),
      allow_phone_search = coalesce(p_allow_phone_search, allow_phone_search),
      allow_contact_matching = coalesce(p_allow_contact_matching, allow_contact_matching),
      allow_qr_invites = coalesce(p_allow_qr_invites, allow_qr_invites),
      updated_at = now()
  where user_id = auth.uid();
end;
$$;

create or replace function public.berries_chat_search_exact(p_query text)
returns table (
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  matched_on text,
  matched_hash text,
  relationship_status text
)
language plpgsql
security definer
set search_path = public, auth, extensions, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_query text := btrim(coalesce(p_query, ''));
  v_email_hash text;
  v_phone_hashes text[] := '{}'::text[];
  v_is_email boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  perform public.berries_chat_refresh_discovery_identity();

  v_is_email := position('@' in v_query) > 0;
  if v_is_email then
    if public.berries_chat_normalize_email(v_query) is null then
      return;
    end if;
    v_email_hash := public.berries_chat_hash_value(public.berries_chat_normalize_email(v_query));
  else
    if length(regexp_replace(v_query, '[^0-9]', '', 'g')) < 8 then
      return;
    end if;
    v_phone_hashes := public.berries_chat_phone_hashes(v_query);
  end if;

  return query
  select
    d.user_id,
    p.full_name::text,
    p.username::text,
    p.avatar_url::text,
    case when v_is_email then 'email' else 'phone' end::text,
    case
      when v_is_email then d.email_hash
      else (
        select phone_hash
        from unnest(d.phone_hashes) as phone_hash
        where phone_hash = any(v_phone_hashes)
        limit 1
      )
    end::text,
    public.berries_chat_relationship_status(v_user_id, d.user_id)
  from public.berries_chat_discovery_profiles d
  join public.profiles p on p.id = d.user_id
  where d.user_id <> v_user_id
    and (
      (v_is_email and d.allow_email_search and d.email_hash = v_email_hash)
      or
      (not v_is_email and d.allow_phone_search and d.phone_hashes && v_phone_hashes)
    )
    and not exists (
      select 1 from public.berries_chat_blocks b
      where (b.blocker_user_id = v_user_id and b.blocked_user_id = d.user_id)
         or (b.blocker_user_id = d.user_id and b.blocked_user_id = v_user_id)
    )
  limit 1;
end;
$$;

create or replace function public.berries_chat_match_contact_hashes(
  p_email_hashes text[],
  p_phone_hashes text[]
)
returns table (
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  matched_on text,
  matched_hash text,
  relationship_status text
)
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_email_hashes text[] := coalesce(p_email_hashes, '{}'::text[]);
  v_phone_hashes text[] := coalesce(p_phone_hashes, '{}'::text[]);
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  return query
  select
    d.user_id,
    p.full_name::text,
    p.username::text,
    p.avatar_url::text,
    case
      when d.email_hash is not null and d.email_hash = any(v_email_hashes) then 'email'
      else 'phone'
    end::text,
    case
      when d.email_hash is not null and d.email_hash = any(v_email_hashes) then d.email_hash
      else (
        select phone_hash
        from unnest(d.phone_hashes) as phone_hash
        where phone_hash = any(v_phone_hashes)
        limit 1
      )
    end::text,
    public.berries_chat_relationship_status(v_user_id, d.user_id)
  from public.berries_chat_discovery_profiles d
  join public.profiles p on p.id = d.user_id
  where d.user_id <> v_user_id
    and d.allow_contact_matching
    and (
      (cardinality(v_email_hashes) > 0 and d.email_hash = any(v_email_hashes))
      or
      (cardinality(v_phone_hashes) > 0 and d.phone_hashes && v_phone_hashes)
    )
    and not exists (
      select 1 from public.berries_chat_blocks b
      where (b.blocker_user_id = v_user_id and b.blocked_user_id = d.user_id)
         or (b.blocker_user_id = d.user_id and b.blocked_user_id = v_user_id)
    )
  order by p.full_name nulls last, p.username nulls last
  limit 500;
end;
$$;

create or replace function public.berries_chat_resolve_qr(p_token text)
returns table (
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  matched_on text,
  matched_hash text,
  relationship_status text
)
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_token text := lower(btrim(coalesce(p_token, '')));
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  return query
  select
    d.user_id,
    p.full_name::text,
    p.username::text,
    p.avatar_url::text,
    'qr'::text,
    null::text,
    public.berries_chat_relationship_status(v_user_id, d.user_id)
  from public.berries_chat_discovery_profiles d
  join public.profiles p on p.id = d.user_id
  where d.user_id <> v_user_id
    and d.allow_qr_invites
    and d.qr_token::text = v_token
    and not exists (
      select 1 from public.berries_chat_blocks b
      where (b.blocker_user_id = v_user_id and b.blocked_user_id = d.user_id)
         or (b.blocker_user_id = d.user_id and b.blocked_user_id = v_user_id)
    )
  limit 1;
end;
$$;

create or replace function public.berries_chat_list_contacts()
returns table (
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  added_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  return query
  select
    c.contact_user_id,
    p.full_name::text,
    p.username::text,
    p.avatar_url::text,
    c.created_at
  from public.berries_chat_contacts c
  join public.profiles p on p.id = c.contact_user_id
  where c.owner_user_id = auth.uid()
    and not exists (
      select 1 from public.berries_chat_blocks b
      where (b.blocker_user_id = auth.uid() and b.blocked_user_id = c.contact_user_id)
         or (b.blocker_user_id = c.contact_user_id and b.blocked_user_id = auth.uid())
    )
  order by coalesce(p.full_name, p.username, '') asc;
end;
$$;

create or replace function public.berries_chat_list_contact_requests()
returns table (
  request_id uuid,
  direction text,
  status text,
  other_user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  return query
  select
    r.id,
    case when r.recipient_user_id = auth.uid() then 'incoming' else 'outgoing' end::text,
    r.status,
    case when r.recipient_user_id = auth.uid() then r.sender_user_id else r.recipient_user_id end,
    p.full_name::text,
    p.username::text,
    p.avatar_url::text,
    r.created_at
  from public.berries_chat_contact_requests r
  join public.profiles p
    on p.id = case
      when r.recipient_user_id = auth.uid() then r.sender_user_id
      else r.recipient_user_id
    end
  where (r.sender_user_id = auth.uid() or r.recipient_user_id = auth.uid())
    and r.status = 'pending'
  order by r.created_at desc;
end;
$$;

create or replace function public.berries_chat_send_contact_request(p_target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_request_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_target_user_id is null or p_target_user_id = v_user_id then
    raise exception 'Choose another Berries user';
  end if;
  if not exists (select 1 from auth.users where id = p_target_user_id) then
    raise exception 'Berries user not found';
  end if;
  if exists (
    select 1 from public.berries_chat_blocks b
    where (b.blocker_user_id = v_user_id and b.blocked_user_id = p_target_user_id)
       or (b.blocker_user_id = p_target_user_id and b.blocked_user_id = v_user_id)
  ) then
    raise exception 'This contact request is unavailable';
  end if;

  if exists (
    select 1 from public.berries_chat_contacts c
    where c.owner_user_id = v_user_id and c.contact_user_id = p_target_user_id
  ) then
    return null;
  end if;

  -- If the other person already requested the current user, the second request
  -- acts as acceptance and creates the reciprocal contact rows immediately.
  select r.id into v_request_id
  from public.berries_chat_contact_requests r
  where r.sender_user_id = p_target_user_id
    and r.recipient_user_id = v_user_id
    and r.status = 'pending'
  order by r.created_at desc
  limit 1;

  if v_request_id is not null then
    update public.berries_chat_contact_requests
    set status = 'accepted', responded_at = now()
    where id = v_request_id;

    insert into public.berries_chat_contacts(owner_user_id, contact_user_id)
    values (v_user_id, p_target_user_id), (p_target_user_id, v_user_id)
    on conflict (owner_user_id, contact_user_id) do nothing;

    return v_request_id;
  end if;

  select r.id into v_request_id
  from public.berries_chat_contact_requests r
  where r.sender_user_id = v_user_id
    and r.recipient_user_id = p_target_user_id
    and r.status = 'pending'
  limit 1;

  if v_request_id is not null then
    return v_request_id;
  end if;

  insert into public.berries_chat_contact_requests(sender_user_id, recipient_user_id)
  values (v_user_id, p_target_user_id)
  returning id into v_request_id;

  return v_request_id;
end;
$$;

create or replace function public.berries_chat_accept_contact_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_sender_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  update public.berries_chat_contact_requests
  set status = 'accepted', responded_at = now()
  where id = p_request_id
    and recipient_user_id = v_user_id
    and status = 'pending'
  returning sender_user_id into v_sender_id;

  if v_sender_id is null then
    raise exception 'Pending contact request not found';
  end if;

  insert into public.berries_chat_contacts(owner_user_id, contact_user_id)
  values (v_user_id, v_sender_id), (v_sender_id, v_user_id)
  on conflict (owner_user_id, contact_user_id) do nothing;
end;
$$;

create or replace function public.berries_chat_decline_contact_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  update public.berries_chat_contact_requests
  set status = 'declined', responded_at = now()
  where id = p_request_id
    and recipient_user_id = auth.uid()
    and status = 'pending';

  if not found then
    raise exception 'Pending contact request not found';
  end if;
end;
$$;

create or replace function public.berries_chat_block_user(p_target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_target_user_id is null or p_target_user_id = auth.uid() then
    raise exception 'Choose another Berries user';
  end if;

  insert into public.berries_chat_blocks(blocker_user_id, blocked_user_id)
  values (auth.uid(), p_target_user_id)
  on conflict (blocker_user_id, blocked_user_id) do nothing;

  delete from public.berries_chat_contacts
  where (owner_user_id = auth.uid() and contact_user_id = p_target_user_id)
     or (owner_user_id = p_target_user_id and contact_user_id = auth.uid());

  update public.berries_chat_contact_requests
  set status = 'cancelled', responded_at = now()
  where status = 'pending'
    and (
      (sender_user_id = auth.uid() and recipient_user_id = p_target_user_id)
      or
      (sender_user_id = p_target_user_id and recipient_user_id = auth.uid())
    );
end;
$$;

create or replace function public.berries_chat_get_or_create_direct_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_conversation_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_other_user_id is null or p_other_user_id = v_user_id then
    raise exception 'Choose another Berries user';
  end if;
  if not exists (
    select 1 from public.berries_chat_contacts c
    where c.owner_user_id = v_user_id
      and c.contact_user_id = p_other_user_id
  ) then
    raise exception 'Accept the contact request before starting a chat';
  end if;

  select c.id into v_conversation_id
  from public.conversations c
  where lower(coalesce(c.type, 'direct')) = 'direct'
    and exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = c.id and cm.user_id = v_user_id
    )
    and exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = c.id and cm.user_id = p_other_user_id
    )
    and (
      select count(*) from public.conversation_members cm
      where cm.conversation_id = c.id
    ) = 2
  order by c.created_at desc nulls last
  limit 1;

  if v_conversation_id is null then
    insert into public.conversations(type, title)
    values ('direct', null)
    returning id into v_conversation_id;

    insert into public.conversation_members(conversation_id, user_id)
    values (v_conversation_id, v_user_id), (v_conversation_id, p_other_user_id)
    on conflict do nothing;
  end if;

  return v_conversation_id;
end;
$$;

alter table public.berries_chat_discovery_profiles enable row level security;
alter table public.berries_chat_contacts enable row level security;
alter table public.berries_chat_contact_requests enable row level security;
alter table public.berries_chat_blocks enable row level security;

drop policy if exists berries_chat_discovery_owner_select on public.berries_chat_discovery_profiles;
create policy berries_chat_discovery_owner_select
on public.berries_chat_discovery_profiles for select
to authenticated
using (user_id = auth.uid());

drop policy if exists berries_chat_contacts_owner_select on public.berries_chat_contacts;
create policy berries_chat_contacts_owner_select
on public.berries_chat_contacts for select
to authenticated
using (owner_user_id = auth.uid());

drop policy if exists berries_chat_requests_participant_select on public.berries_chat_contact_requests;
create policy berries_chat_requests_participant_select
on public.berries_chat_contact_requests for select
to authenticated
using (sender_user_id = auth.uid() or recipient_user_id = auth.uid());

drop policy if exists berries_chat_blocks_owner_select on public.berries_chat_blocks;
create policy berries_chat_blocks_owner_select
on public.berries_chat_blocks for select
to authenticated
using (blocker_user_id = auth.uid());

revoke all on public.berries_chat_discovery_profiles from anon;
revoke all on public.berries_chat_contacts from anon;
revoke all on public.berries_chat_contact_requests from anon;
revoke all on public.berries_chat_blocks from anon;

grant select on public.berries_chat_discovery_profiles to authenticated;
grant select on public.berries_chat_contacts to authenticated;
grant select on public.berries_chat_contact_requests to authenticated;
grant select on public.berries_chat_blocks to authenticated;

revoke all on function public.berries_chat_relationship_status(uuid, uuid) from public;
revoke all on function public.berries_chat_refresh_discovery_identity() from public;
revoke all on function public.berries_chat_get_my_discovery_card() from public;
revoke all on function public.berries_chat_update_discovery_settings(boolean, boolean, boolean, boolean) from public;
revoke all on function public.berries_chat_search_exact(text) from public;
revoke all on function public.berries_chat_match_contact_hashes(text[], text[]) from public;
revoke all on function public.berries_chat_resolve_qr(text) from public;
revoke all on function public.berries_chat_list_contacts() from public;
revoke all on function public.berries_chat_list_contact_requests() from public;
revoke all on function public.berries_chat_send_contact_request(uuid) from public;
revoke all on function public.berries_chat_accept_contact_request(uuid) from public;
revoke all on function public.berries_chat_decline_contact_request(uuid) from public;
revoke all on function public.berries_chat_block_user(uuid) from public;
revoke all on function public.berries_chat_get_or_create_direct_conversation(uuid) from public;

grant execute on function public.berries_chat_refresh_discovery_identity() to authenticated;
grant execute on function public.berries_chat_get_my_discovery_card() to authenticated;
grant execute on function public.berries_chat_update_discovery_settings(boolean, boolean, boolean, boolean) to authenticated;
grant execute on function public.berries_chat_search_exact(text) to authenticated;
grant execute on function public.berries_chat_match_contact_hashes(text[], text[]) to authenticated;
grant execute on function public.berries_chat_resolve_qr(text) to authenticated;
grant execute on function public.berries_chat_list_contacts() to authenticated;
grant execute on function public.berries_chat_list_contact_requests() to authenticated;
grant execute on function public.berries_chat_send_contact_request(uuid) to authenticated;
grant execute on function public.berries_chat_accept_contact_request(uuid) to authenticated;
grant execute on function public.berries_chat_decline_contact_request(uuid) to authenticated;
grant execute on function public.berries_chat_block_user(uuid) to authenticated;
grant execute on function public.berries_chat_get_or_create_direct_conversation(uuid) to authenticated;

alter table public.berries_chat_contacts replica identity full;
alter table public.berries_chat_contact_requests replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'berries_chat_contacts'
    ) then
      alter publication supabase_realtime add table public.berries_chat_contacts;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'berries_chat_contact_requests'
    ) then
      alter publication supabase_realtime add table public.berries_chat_contact_requests;
    end if;
  end if;
end
$$;

notify pgrst, 'reload schema';
commit;
