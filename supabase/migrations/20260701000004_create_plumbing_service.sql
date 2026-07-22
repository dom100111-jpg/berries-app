-- ============================================================
-- BERRIES PLUMBING SERVICE - COMPLETE DATABASE SCHEMA
-- ============================================================
-- Creates all 7 tables, the atomic accept function, and RLS policies.
-- Phase 1: Database foundation for the plumbing booking/job flow.
-- ============================================================

-- 1. Plumbing Provider Profiles
-- Stores plumber profiles.
CREATE TABLE IF NOT EXISTS public.plumbing_provider_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  display_name text,
  phone text,
  profile_photo_url text,
  service_radius_km numeric DEFAULT 25,
  is_available boolean DEFAULT false,
  is_verified boolean DEFAULT false,
  rating_avg numeric DEFAULT 0,
  rating_count integer DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.plumbing_provider_profiles ENABLE ROW LEVEL SECURITY;

-- Providers can read/update their own profile
CREATE POLICY "plumbing_providers_select_own"
  ON public.plumbing_provider_profiles FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "plumbing_providers_insert_own"
  ON public.plumbing_provider_profiles FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "plumbing_providers_update_own"
  ON public.plumbing_provider_profiles FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Customers need to see provider profiles
CREATE POLICY "plumbing_providers_select_public"
  ON public.plumbing_provider_profiles FOR SELECT TO authenticated
  USING (true);

-- Service role full access
CREATE POLICY "plumbing_providers_service_role"
  ON public.plumbing_provider_profiles FOR ALL TO service_role
  USING (true) WITH CHECK (true);


-- 2. Plumbing Live Locations
-- Stores plumbers' live/last known location.
CREATE TABLE IF NOT EXISTS public.plumbing_live_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES public.plumbing_provider_profiles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  latitude numeric NOT NULL,
  longitude numeric NOT NULL,
  heading numeric,
  accuracy numeric,
  is_online boolean DEFAULT true,
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.plumbing_live_locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plumbing_locations_select_authenticated"
  ON public.plumbing_live_locations FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "plumbing_locations_insert_own"
  ON public.plumbing_live_locations FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "plumbing_locations_update_own"
  ON public.plumbing_live_locations FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "plumbing_locations_service_role"
  ON public.plumbing_live_locations FOR ALL TO service_role
  USING (true) WITH CHECK (true);


-- 3. Plumbing Requests
-- Main customer request/job table.
CREATE TABLE IF NOT EXISTS public.plumbing_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id uuid REFERENCES public.plumbing_provider_profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'open',
  address text,
  latitude numeric,
  longitude numeric,
  problem_type text,
  description text,
  urgency text DEFAULT 'normal',
  preferred_date date,
  preferred_time text,
  accepted_at timestamptz,
  started_at timestamptz,
  provider_completed_at timestamptz,
  customer_confirmed_at timestamptz,
  rated_at timestamptz,
  cancelled_at timestamptz,
  expired_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.plumbing_requests ENABLE ROW LEVEL SECURITY;

-- Customers can read their own requests
CREATE POLICY "plumbing_requests_select_customer"
  ON public.plumbing_requests FOR SELECT TO authenticated
  USING (customer_id = auth.uid());

-- Providers can read requests assigned to them or open requests
CREATE POLICY "plumbing_requests_select_provider"
  ON public.plumbing_requests FOR SELECT TO authenticated
  USING (
    provider_id IN (SELECT id FROM public.plumbing_provider_profiles WHERE user_id = auth.uid())
    OR (status = 'open' AND provider_id IS NULL)
  );

-- Customers can insert their own requests
CREATE POLICY "plumbing_requests_insert_customer"
  ON public.plumbing_requests FOR INSERT TO authenticated
  WITH CHECK (customer_id = auth.uid());

-- Customers can update their own requests (cancellation, confirmation)
CREATE POLICY "plumbing_requests_update_customer"
  ON public.plumbing_requests FOR UPDATE TO authenticated
  USING (customer_id = auth.uid())
  WITH CHECK (customer_id = auth.uid());

-- Providers can update requests assigned to them
CREATE POLICY "plumbing_requests_update_provider"
  ON public.plumbing_requests FOR UPDATE TO authenticated
  USING (
    provider_id IN (SELECT id FROM public.plumbing_provider_profiles WHERE user_id = auth.uid())
  )
  WITH CHECK (
    provider_id IN (SELECT id FROM public.plumbing_provider_profiles WHERE user_id = auth.uid())
  );

-- Service role full access
CREATE POLICY "plumbing_requests_service_role"
  ON public.plumbing_requests FOR ALL TO service_role
  USING (true) WITH CHECK (true);


-- 4. Plumbing Request Offers
-- Tracks which plumbers saw the request.
CREATE TABLE IF NOT EXISTS public.plumbing_request_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.plumbing_requests(id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES public.plumbing_provider_profiles(id) ON DELETE CASCADE,
  status text DEFAULT 'sent',
  sent_at timestamptz DEFAULT now(),
  opened_at timestamptz,
  accepted_at timestamptz,
  expired_at timestamptz
);

ALTER TABLE public.plumbing_request_offers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plumbing_offers_select_own"
  ON public.plumbing_request_offers FOR SELECT TO authenticated
  USING (
    provider_id IN (SELECT id FROM public.plumbing_provider_profiles WHERE user_id = auth.uid())
    OR
    request_id IN (SELECT id FROM public.plumbing_requests WHERE customer_id = auth.uid())
  );

CREATE POLICY "plumbing_offers_service_role"
  ON public.plumbing_request_offers FOR ALL TO service_role
  USING (true) WITH CHECK (true);


-- 5. Plumbing Messages
-- Protected chat after acceptance.
CREATE TABLE IF NOT EXISTS public.plumbing_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.plumbing_requests(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message text,
  image_url text,
  is_system boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.plumbing_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plumbing_messages_select_participant"
  ON public.plumbing_messages FOR SELECT TO authenticated
  USING (
    request_id IN (
      SELECT id FROM public.plumbing_requests
      WHERE customer_id = auth.uid()
        OR provider_id IN (SELECT id FROM public.plumbing_provider_profiles WHERE user_id = auth.uid())
    )
  );

CREATE POLICY "plumbing_messages_insert_participant"
  ON public.plumbing_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND request_id IN (
      SELECT id FROM public.plumbing_requests
      WHERE customer_id = auth.uid()
        OR provider_id IN (SELECT id FROM public.plumbing_provider_profiles WHERE user_id = auth.uid())
    )
  );

CREATE POLICY "plumbing_messages_service_role"
  ON public.plumbing_messages FOR ALL TO service_role
  USING (true) WITH CHECK (true);


-- 6. Plumbing Request Photos
-- Customer or plumber job photos.
CREATE TABLE IF NOT EXISTS public.plumbing_request_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.plumbing_requests(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  photo_url text NOT NULL,
  photo_type text DEFAULT 'problem',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.plumbing_request_photos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plumbing_photos_select_participant"
  ON public.plumbing_request_photos FOR SELECT TO authenticated
  USING (
    request_id IN (
      SELECT id FROM public.plumbing_requests
      WHERE customer_id = auth.uid()
        OR provider_id IN (SELECT id FROM public.plumbing_provider_profiles WHERE user_id = auth.uid())
    )
  );

CREATE POLICY "plumbing_photos_insert_participant"
  ON public.plumbing_request_photos FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = auth.uid());

CREATE POLICY "plumbing_photos_service_role"
  ON public.plumbing_request_photos FOR ALL TO service_role
  USING (true) WITH CHECK (true);


-- 7. Plumbing Ratings
-- Customer rating after completion.
CREATE TABLE IF NOT EXISTS public.plumbing_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.plumbing_requests(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES public.plumbing_provider_profiles(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.plumbing_ratings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plumbing_ratings_select_public"
  ON public.plumbing_ratings FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "plumbing_ratings_insert_customer"
  ON public.plumbing_ratings FOR INSERT TO authenticated
  WITH CHECK (customer_id = auth.uid());

CREATE POLICY "plumbing_ratings_service_role"
  ON public.plumbing_ratings FOR ALL TO service_role
  USING (true) WITH CHECK (true);


-- ============================================================
-- ATOMIC ACCEPT FUNCTION: Only one plumber can accept a request
-- ============================================================
CREATE OR REPLACE FUNCTION public.accept_plumbing_request(
  p_request_id uuid,
  p_provider_id uuid
)
RETURNS public.plumbing_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_request public.plumbing_requests;
  v_user_id uuid;
BEGIN
  -- Get the current user
  v_user_id := auth.uid();

  -- Verify the provider belongs to the current user
  IF NOT EXISTS (
    SELECT 1 FROM public.plumbing_provider_profiles
    WHERE id = p_provider_id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'You are not authorized to accept as this provider.';
  END IF;

  -- Atomically update the request - only if it's still open and unassigned
  UPDATE public.plumbing_requests
  SET
    provider_id = p_provider_id,
    status = 'accepted',
    accepted_at = now(),
    updated_at = now()
  WHERE id = p_request_id
    AND status = 'open'
    AND provider_id IS NULL
  RETURNING * INTO v_request;

  IF v_request.id IS NULL THEN
    RAISE EXCEPTION 'Request is no longer available.';
  END IF;

  -- Mark all other offers as expired
  UPDATE public.plumbing_request_offers
  SET status = 'expired', expired_at = now()
  WHERE request_id = p_request_id
    AND provider_id <> p_provider_id
    AND status IN ('sent', 'opened');

  -- Mark this provider's offer as accepted
  UPDATE public.plumbing_request_offers
  SET status = 'accepted', accepted_at = now()
  WHERE request_id = p_request_id
    AND provider_id = p_provider_id;

  -- Insert system message
  INSERT INTO public.plumbing_messages (
    request_id,
    sender_id,
    message,
    is_system
  ) VALUES (
    p_request_id,
    v_user_id,
    'Plumber accepted the request.',
    true
  );

  RETURN v_request;
END;
$$;


-- ============================================================
-- HELPER: Mark stale open requests as expired
-- ============================================================
CREATE OR REPLACE FUNCTION public.expire_stale_plumbing_requests()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.plumbing_requests
  SET status = 'expired',
      expired_at = now(),
      updated_at = now()
  WHERE status = 'open'
    AND provider_id IS NULL
    AND created_at < now() - interval '30 minutes';

  -- Also expire associated offers
  UPDATE public.plumbing_request_offers
  SET status = 'expired', expired_at = now()
  WHERE request_id IN (
    SELECT id FROM public.plumbing_requests WHERE status = 'expired'
  )
  AND status IN ('sent', 'opened');
END;
$$;