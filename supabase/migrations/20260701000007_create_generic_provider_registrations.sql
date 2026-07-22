-- Migration: Create generic provider registration tables
-- Supports: electrician, cleaning, mechanic, gardening, nursing, babysitting, delivery
-- Each service can have its own provider profile with verification documents

-- Table: berries_provider_registrations
CREATE TABLE IF NOT EXISTS public.berries_provider_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL CHECK (
    service_type IN ('electrician', 'cleaning', 'mechanic', 'gardening', 'nursing', 'babysitting', 'delivery')
  ),
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  service_area TEXT,
  bio TEXT,
  years_experience TEXT,
  certifications TEXT[] DEFAULT '{}',
  availability TEXT[] DEFAULT '{}',
  hourly_rate DECIMAL(10,2),
  location_lat DOUBLE PRECISION,
  location_lng DOUBLE PRECISION,
  service_radius_km INTEGER DEFAULT 25,
  verification_status TEXT DEFAULT 'pending' CHECK (
    verification_status IN ('pending', 'approved', 'rejected', 'suspended')
  ),
  is_available BOOLEAN DEFAULT false,
  is_online BOOLEAN DEFAULT false,
  rating DECIMAL(3,2) DEFAULT 0,
  total_jobs INTEGER DEFAULT 0,
  total_reviews INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, service_type)
);

-- Table: berries_provider_verifications
CREATE TABLE IF NOT EXISTS public.berries_provider_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES public.berries_provider_registrations(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (
    document_type IN ('id', 'certificate', 'license', 'proof', 'selfie', 'other')
  ),
  document_url TEXT NOT NULL,
  file_name TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  reviewer_id UUID REFERENCES auth.users(id),
  notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Table: berries_provider_jobs
CREATE TABLE IF NOT EXISTS public.berries_provider_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES public.berries_provider_registrations(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES auth.users(id),
  status TEXT DEFAULT 'requested' CHECK (
    status IN ('requested', 'accepted', 'en_route', 'arrived', 'in_progress', 'completed', 'cancelled', 'disputed')
  ),
  address TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  description TEXT,
  urgency TEXT DEFAULT 'normal' CHECK (urgency IN ('low', 'normal', 'urgent', 'emergency')),
  scheduled_date DATE,
  scheduled_time TIME,
  agreed_price DECIMAL(10,2),
  currency TEXT DEFAULT 'USD',
  accepted_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Table: berries_provider_job_messages
CREATE TABLE IF NOT EXISTS public.berries_provider_job_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.berries_provider_jobs(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id),
  message TEXT,
  image_url TEXT,
  is_system BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Table: berries_provider_reviews
CREATE TABLE IF NOT EXISTS public.berries_provider_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.berries_provider_jobs(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES auth.users(id),
  provider_id UUID NOT NULL REFERENCES public.berries_provider_registrations(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ── Indexes ──
CREATE INDEX IF NOT EXISTS idx_berries_provider_reg_user
  ON public.berries_provider_registrations(user_id);

CREATE INDEX IF NOT EXISTS idx_berries_provider_reg_service
  ON public.berries_provider_registrations(service_type);

CREATE INDEX IF NOT EXISTS idx_berries_provider_verif_reg
  ON public.berries_provider_verifications(registration_id);

CREATE INDEX IF NOT EXISTS idx_berries_provider_jobs_reg
  ON public.berries_provider_jobs(registration_id);

CREATE INDEX IF NOT EXISTS idx_berries_provider_jobs_customer
  ON public.berries_provider_jobs(customer_id);

CREATE INDEX IF NOT EXISTS idx_berries_provider_jobs_status
  ON public.berries_provider_jobs(status);

-- ── Functions ──

-- Check if a user is a registered provider for a given service
DROP FUNCTION IF EXISTS public.is_user_service_provider(uuid, text);

CREATE FUNCTION public.is_user_service_provider(
  p_user_id UUID,
  p_service_type TEXT
)
RETURNS TABLE(
  registration_id UUID,
  is_registered BOOLEAN,
  verification_status TEXT
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  -- Return the matching registration (0 or 1 rows expected due to UNIQUE(user_id, service_type))
  RETURN QUERY
  SELECT r.id, TRUE, r.verification_status
  FROM public.berries_provider_registrations r
  WHERE r.user_id = p_user_id
    AND r.service_type = p_service_type;

  -- If no rows were found, return a single "not registered" row
  IF NOT FOUND THEN
    RETURN QUERY SELECT NULL::UUID, FALSE, NULL::TEXT;
  END IF;
END;
$$;

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_berries_provider_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Trigger for provider registrations
DROP TRIGGER IF EXISTS trg_provider_reg_updated_at ON public.berries_provider_registrations;
CREATE TRIGGER trg_provider_reg_updated_at
  BEFORE UPDATE ON public.berries_provider_registrations
  FOR EACH ROW EXECUTE FUNCTION public.update_berries_provider_updated_at();

-- Trigger for provider verifications
DROP TRIGGER IF EXISTS trg_provider_verif_updated_at ON public.berries_provider_verifications;
CREATE TRIGGER trg_provider_verif_updated_at
  BEFORE UPDATE ON public.berries_provider_verifications
  FOR EACH ROW EXECUTE FUNCTION public.update_berries_provider_updated_at();

-- Trigger for provider jobs
DROP TRIGGER IF EXISTS trg_provider_jobs_updated_at ON public.berries_provider_jobs;
CREATE TRIGGER trg_provider_jobs_updated_at
  BEFORE UPDATE ON public.berries_provider_jobs
  FOR EACH ROW EXECUTE FUNCTION public.update_berries_provider_updated_at();

-- ── RLS Policies ──
ALTER TABLE public.berries_provider_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_provider_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_provider_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_provider_job_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_provider_reviews ENABLE ROW LEVEL SECURITY;

-- Registrations: users can read their own, anyone can read approved
CREATE POLICY "Users can view their own registrations"
  ON public.berries_provider_registrations
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Anyone can view approved providers"
  ON public.berries_provider_registrations
  FOR SELECT
  USING (verification_status = 'approved');

CREATE POLICY "Users can insert their own registrations"
  ON public.berries_provider_registrations
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own registrations"
  ON public.berries_provider_registrations
  FOR UPDATE
  USING (auth.uid() = user_id);

-- Verifications: users can manage their own
CREATE POLICY "Users can manage their own verifications"
  ON public.berries_provider_verifications
  FOR ALL
  USING (
    registration_id IN (
      SELECT id FROM public.berries_provider_registrations WHERE user_id = auth.uid()
    )
  );

-- Jobs: customers and providers can view their jobs
CREATE POLICY "Users can view their jobs as customer or provider"
  ON public.berries_provider_jobs
  FOR SELECT
  USING (
    customer_id = auth.uid()
    OR registration_id IN (
      SELECT id
      FROM public.berries_provider_registrations
      WHERE user_id = auth.uid()
    )
  );

CREATE POLICY "Customers can insert jobs"
  ON public.berries_provider_jobs
  FOR INSERT
  WITH CHECK (auth.uid() = customer_id);

-- Messages: participants can read and send
CREATE POLICY "Job participants can read messages"
  ON public.berries_provider_job_messages
  FOR SELECT
  USING (
    job_id IN (
      SELECT id FROM public.berries_provider_jobs
      WHERE customer_id = auth.uid()
         OR registration_id IN (
           SELECT id FROM public.berries_provider_registrations WHERE user_id = auth.uid()
         )
    )
  );

CREATE POLICY "Job participants can send messages"
  ON public.berries_provider_job_messages
  FOR INSERT
  WITH CHECK (auth.uid() = sender_id);

-- Reviews: customers can create, anyone can read
CREATE POLICY "Anyone can read reviews"
  ON public.berries_provider_reviews
  FOR SELECT
  USING (true);

CREATE POLICY "Customers can create reviews for their jobs"
  ON public.berries_provider_reviews
  FOR INSERT
  WITH CHECK (auth.uid() = customer_id);