-- Payment choice, completion review, feed-post support for generic Berries provider jobs.

ALTER TABLE public.berries_provider_registrations
  ADD COLUMN IF NOT EXISTS accepted_payment_methods TEXT[] DEFAULT ARRAY['cash', 'card', 'wallet', 'bank_transfer', 'mobile_money']::TEXT[],
  ADD COLUMN IF NOT EXISTS payment_timing_preferences TEXT[] DEFAULT ARRAY['pay_after', 'deposit', 'pay_in_advance']::TEXT[],
  ADD COLUMN IF NOT EXISTS preferred_payment_timing TEXT DEFAULT 'pay_after',
  ADD COLUMN IF NOT EXISTS deposit_percent NUMERIC(5,2) DEFAULT 0;

ALTER TABLE public.berries_provider_jobs
  ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS payment_timing TEXT DEFAULT 'pay_after',
  ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS deposit_percent NUMERIC(5,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deposit_amount NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS amount_due NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS payment_note TEXT,
  ADD COLUMN IF NOT EXISTS payment_id UUID,
  ADD COLUMN IF NOT EXISTS customer_payment_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS provider_payment_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS completion_review_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS customer_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_post_id UUID;

UPDATE public.berries_provider_registrations
SET
  accepted_payment_methods = COALESCE(accepted_payment_methods, ARRAY['cash', 'card', 'wallet', 'bank_transfer', 'mobile_money']::TEXT[]),
  payment_timing_preferences = COALESCE(payment_timing_preferences, ARRAY['pay_after', 'deposit', 'pay_in_advance']::TEXT[]),
  preferred_payment_timing = COALESCE(NULLIF(preferred_payment_timing, ''), 'pay_after'),
  deposit_percent = COALESCE(deposit_percent, 0);

UPDATE public.berries_provider_jobs
SET
  payment_method = COALESCE(NULLIF(payment_method, ''), 'cash'),
  payment_timing = COALESCE(NULLIF(payment_timing, ''), 'pay_after'),
  payment_status = COALESCE(NULLIF(payment_status, ''), 'pending'),
  deposit_percent = COALESCE(deposit_percent, 0),
  amount_due = COALESCE(amount_due, agreed_price);

CREATE TABLE IF NOT EXISTS public.berries_service_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL,
  service_type TEXT DEFAULT 'service',
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL,
  overall_rating INTEGER NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
  professionalism_rating INTEGER CHECK (professionalism_rating BETWEEN 1 AND 5),
  communication_rating INTEGER CHECK (communication_rating BETWEEN 1 AND 5),
  punctuality_rating INTEGER CHECK (punctuality_rating BETWEEN 1 AND 5),
  quality_rating INTEGER CHECK (quality_rating BETWEEN 1 AND 5),
  recommended BOOLEAN DEFAULT true,
  review_text TEXT,
  country_code TEXT,
  city TEXT,
  experience_post_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.berries_service_reviews
  ADD COLUMN IF NOT EXISTS request_id UUID,
  ADD COLUMN IF NOT EXISTS service_type TEXT DEFAULT 'service',
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS provider_id UUID,
  ADD COLUMN IF NOT EXISTS overall_rating INTEGER,
  ADD COLUMN IF NOT EXISTS professionalism_rating INTEGER,
  ADD COLUMN IF NOT EXISTS communication_rating INTEGER,
  ADD COLUMN IF NOT EXISTS punctuality_rating INTEGER,
  ADD COLUMN IF NOT EXISTS quality_rating INTEGER,
  ADD COLUMN IF NOT EXISTS recommended BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS review_text TEXT,
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS experience_post_id UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS idx_berries_service_reviews_request_customer
  ON public.berries_service_reviews(request_id, customer_id);

CREATE INDEX IF NOT EXISTS idx_berries_service_reviews_provider
  ON public.berries_service_reviews(provider_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.berries_provider_rating_summary (
  provider_id UUID PRIMARY KEY,
  total_reviews INTEGER DEFAULT 0,
  average_rating NUMERIC(3,2) DEFAULT 0,
  professionalism_average NUMERIC(3,2) DEFAULT 0,
  communication_average NUMERIC(3,2) DEFAULT 0,
  punctuality_average NUMERIC(3,2) DEFAULT 0,
  quality_average NUMERIC(3,2) DEFAULT 0,
  recommended_count INTEGER DEFAULT 0,
  not_recommended_count INTEGER DEFAULT 0,
  five_star_count INTEGER DEFAULT 0,
  four_star_count INTEGER DEFAULT 0,
  three_star_count INTEGER DEFAULT 0,
  two_star_count INTEGER DEFAULT 0,
  one_star_count INTEGER DEFAULT 0,
  last_review_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.berries_provider_rating_summary
  ADD COLUMN IF NOT EXISTS total_reviews INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS average_rating NUMERIC(3,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS professionalism_average NUMERIC(3,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS communication_average NUMERIC(3,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS punctuality_average NUMERIC(3,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS quality_average NUMERIC(3,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS recommended_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS not_recommended_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS five_star_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS four_star_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS three_star_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS two_star_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS one_star_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_review_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE OR REPLACE FUNCTION public.berries_refresh_provider_rating_summary(p_provider_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_provider_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.berries_provider_rating_summary (
    provider_id,
    total_reviews,
    average_rating,
    professionalism_average,
    communication_average,
    punctuality_average,
    quality_average,
    recommended_count,
    not_recommended_count,
    five_star_count,
    four_star_count,
    three_star_count,
    two_star_count,
    one_star_count,
    last_review_at,
    updated_at
  )
  SELECT
    p_provider_id,
    COUNT(*)::INTEGER,
    COALESCE(ROUND(AVG(overall_rating)::NUMERIC, 2), 0),
    COALESCE(ROUND(AVG(professionalism_rating)::NUMERIC, 2), 0),
    COALESCE(ROUND(AVG(communication_rating)::NUMERIC, 2), 0),
    COALESCE(ROUND(AVG(punctuality_rating)::NUMERIC, 2), 0),
    COALESCE(ROUND(AVG(quality_rating)::NUMERIC, 2), 0),
    COUNT(*) FILTER (WHERE recommended IS TRUE)::INTEGER,
    COUNT(*) FILTER (WHERE recommended IS FALSE)::INTEGER,
    COUNT(*) FILTER (WHERE overall_rating = 5)::INTEGER,
    COUNT(*) FILTER (WHERE overall_rating = 4)::INTEGER,
    COUNT(*) FILTER (WHERE overall_rating = 3)::INTEGER,
    COUNT(*) FILTER (WHERE overall_rating = 2)::INTEGER,
    COUNT(*) FILTER (WHERE overall_rating = 1)::INTEGER,
    MAX(created_at),
    NOW()
  FROM public.berries_service_reviews
  WHERE provider_id = p_provider_id
  ON CONFLICT (provider_id) DO UPDATE
  SET
    total_reviews = EXCLUDED.total_reviews,
    average_rating = EXCLUDED.average_rating,
    professionalism_average = EXCLUDED.professionalism_average,
    communication_average = EXCLUDED.communication_average,
    punctuality_average = EXCLUDED.punctuality_average,
    quality_average = EXCLUDED.quality_average,
    recommended_count = EXCLUDED.recommended_count,
    not_recommended_count = EXCLUDED.not_recommended_count,
    five_star_count = EXCLUDED.five_star_count,
    four_star_count = EXCLUDED.four_star_count,
    three_star_count = EXCLUDED.three_star_count,
    two_star_count = EXCLUDED.two_star_count,
    one_star_count = EXCLUDED.one_star_count,
    last_review_at = EXCLUDED.last_review_at,
    updated_at = NOW();

  UPDATE public.berries_provider_registrations
  SET rating = (
        SELECT COALESCE(ROUND(AVG(overall_rating)::NUMERIC, 2), 0)
        FROM public.berries_service_reviews
        WHERE provider_id = p_provider_id
      )
  WHERE id = p_provider_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.berries_service_review_summary_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.berries_refresh_provider_rating_summary(OLD.provider_id);
    RETURN OLD;
  END IF;

  NEW.updated_at = NOW();
  PERFORM public.berries_refresh_provider_rating_summary(NEW.provider_id);

  IF TG_OP = 'UPDATE' AND OLD.provider_id IS DISTINCT FROM NEW.provider_id THEN
    PERFORM public.berries_refresh_provider_rating_summary(OLD.provider_id);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_berries_service_reviews_summary ON public.berries_service_reviews;
CREATE TRIGGER trg_berries_service_reviews_summary
  AFTER INSERT OR UPDATE OR DELETE ON public.berries_service_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_service_review_summary_trigger();

CREATE OR REPLACE FUNCTION public.berries_notify_provider_job_completed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_provider_name TEXT;
BEGIN
  IF NEW.status = 'completed' AND COALESCE(OLD.status, '') IS DISTINCT FROM 'completed' THEN
    SELECT full_name INTO v_provider_name
    FROM public.berries_provider_registrations
    WHERE id = NEW.registration_id;

    NEW.completion_review_status = COALESCE(NEW.completion_review_status, 'pending');

    PERFORM public.berries_create_user_notification(
      NEW.customer_id,
      'Rate your completed service',
      COALESCE(v_provider_name, 'Your provider') || ' marked the service complete. Please confirm, pay if needed, and rate your experience.',
      'service_review_requested',
      COALESCE(NEW.service_type, 'service'),
      NEW.country_code,
      NEW.city,
      'important',
      jsonb_build_object(
        'job_id', NEW.id,
        'request_id', NEW.id,
        'service_type', NEW.service_type,
        'provider_id', NEW.registration_id,
        'payment_method', NEW.payment_method,
        'payment_timing', NEW.payment_timing,
        'payment_status', NEW.payment_status,
        'route', '/company-stack/berries-services/service-complete'
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_berries_notify_provider_job_completed ON public.berries_provider_jobs;
CREATE TRIGGER trg_berries_notify_provider_job_completed
  BEFORE UPDATE OF status ON public.berries_provider_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_notify_provider_job_completed();

ALTER TABLE public.berries_service_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_provider_rating_summary ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS berries_service_reviews_read ON public.berries_service_reviews;
DROP POLICY IF EXISTS berries_service_reviews_insert_customer ON public.berries_service_reviews;
DROP POLICY IF EXISTS berries_service_reviews_update_customer ON public.berries_service_reviews;

CREATE POLICY berries_service_reviews_read
  ON public.berries_service_reviews
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY berries_service_reviews_insert_customer
  ON public.berries_service_reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (customer_id = auth.uid());

CREATE POLICY berries_service_reviews_update_customer
  ON public.berries_service_reviews
  FOR UPDATE
  TO authenticated
  USING (customer_id = auth.uid())
  WITH CHECK (customer_id = auth.uid());

DROP POLICY IF EXISTS berries_provider_rating_summary_read ON public.berries_provider_rating_summary;

CREATE POLICY berries_provider_rating_summary_read
  ON public.berries_provider_rating_summary
  FOR SELECT
  TO authenticated
  USING (true);
