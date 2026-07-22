-- Support scoped provider approvals, provider job status updates, and service
-- work posts created from provider dashboards.

DROP POLICY IF EXISTS "Scoped admins can view provider verifications" ON public.berries_provider_verifications;
CREATE POLICY "Scoped admins can view provider verifications"
  ON public.berries_provider_verifications
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.berries_provider_registrations r
      WHERE r.id = registration_id
        AND public.can_admin_service_scope(r.service_type, r.country_code, r.city)
    )
  );

DROP POLICY IF EXISTS "Providers can update their assigned jobs" ON public.berries_provider_jobs;
CREATE POLICY "Providers can update their assigned jobs"
  ON public.berries_provider_jobs
  FOR UPDATE
  USING (
    registration_id IN (
      SELECT id
      FROM public.berries_provider_registrations
      WHERE user_id = auth.uid()
        AND verification_status = 'approved'
    )
  )
  WITH CHECK (
    registration_id IN (
      SELECT id
      FROM public.berries_provider_registrations
      WHERE user_id = auth.uid()
        AND verification_status = 'approved'
    )
  );

DROP POLICY IF EXISTS "Customers can update their own jobs" ON public.berries_provider_jobs;
CREATE POLICY "Customers can update their own jobs"
  ON public.berries_provider_jobs
  FOR UPDATE
  USING (customer_id = auth.uid())
  WITH CHECK (customer_id = auth.uid());

CREATE OR REPLACE FUNCTION public.berries_normalize_scope_city(p_city TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(
    regexp_replace(
      lower(trim(COALESCE(p_city, ''))),
      '\s+',
      ' ',
      'g'
    ),
    '(^city of\s+|\s+(city|district|municipality|county|province|prefecture|state|region)$)',
    '',
    'gi'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_admin_service_scope(
  p_service_type TEXT,
  p_country_code TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT public.is_platform_admin()
  OR EXISTS (
    SELECT 1
    FROM public.berries_service_admins ba
    WHERE ba.user_id = auth.uid()
      AND ba.status = 'active'
      AND (ba.service_type = p_service_type OR ba.service_type IN ('all', 'platform'))
      AND (
        ba.role IN ('platform_admin', 'service_admin')
        OR (
          ba.role = 'country_admin'
          AND LOWER(COALESCE(ba.country_code, '')) = LOWER(COALESCE(p_country_code, ''))
        )
        OR (
          ba.role = 'city_admin'
          AND LOWER(COALESCE(ba.country_code, '')) = LOWER(COALESCE(p_country_code, ''))
          AND public.berries_normalize_scope_city(ba.city) = public.berries_normalize_scope_city(p_city)
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.berries_get_scoped_provider_applications(
  p_service_type TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'pending'
)
RETURNS SETOF public.berries_provider_registrations
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.*
  FROM public.berries_provider_registrations r
  WHERE (p_service_type IS NULL OR r.service_type = p_service_type)
    AND (p_status IS NULL OR r.verification_status = p_status)
    AND public.can_admin_service_scope(r.service_type, r.country_code, r.city)
  ORDER BY r.created_at DESC
  LIMIT 500;
$$;

REVOKE ALL ON FUNCTION public.berries_get_scoped_provider_applications(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_get_scoped_provider_applications(TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.berries_notify_provider_job_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_provider_user_id UUID;
  v_provider_name TEXT;
  v_service TEXT := COALESCE(NEW.service_type, 'service');
BEGIN
  SELECT r.user_id, r.full_name
  INTO v_provider_user_id, v_provider_name
  FROM public.berries_provider_registrations r
  WHERE r.id = NEW.registration_id;

  IF v_provider_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  PERFORM public.berries_create_user_notification(
    v_provider_user_id,
    'New ' || v_service || ' request',
    'A client sent you a ' || v_service || ' job request in ' || COALESCE(NULLIF(NEW.city, ''), 'your city') || '.',
    'provider_job_request',
    v_service,
    NEW.country_code,
    NEW.city,
    'important',
    jsonb_build_object(
      'job_id', NEW.id,
      'registration_id', NEW.registration_id,
      'service_type', v_service,
      'country_code', NEW.country_code,
      'city', NEW.city,
      'status', NEW.status,
      'provider_name', v_provider_name
    )
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_notify_provider_job_request() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_berries_notify_provider_job_request ON public.berries_provider_jobs;
CREATE TRIGGER trg_berries_notify_provider_job_request
  AFTER INSERT
  ON public.berries_provider_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_notify_provider_job_request();

CREATE OR REPLACE FUNCTION public.berries_notify_admins_provider_application()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_row RECORD;
  v_service TEXT := COALESCE(NEW.service_type, 'service');
BEGIN
  IF COALESCE(NEW.verification_status, '') <> 'pending' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF COALESCE(OLD.verification_status, '') = COALESCE(NEW.verification_status, '')
      AND COALESCE(OLD.service_type, '') = COALESCE(NEW.service_type, '')
      AND COALESCE(OLD.country_code, '') = COALESCE(NEW.country_code, '')
      AND COALESCE(OLD.city, '') = COALESCE(NEW.city, '')
    THEN
      RETURN NEW;
    END IF;
  END IF;

  FOR admin_row IN
    SELECT ba.user_id
    FROM public.berries_service_admins ba
    WHERE ba.status = 'active'
      AND ba.user_id IS NOT NULL
      AND (ba.service_type = v_service OR ba.service_type IN ('all', 'platform'))
      AND (
        ba.role IN ('platform_admin', 'service_admin')
        OR (
          ba.role = 'country_admin'
          AND LOWER(COALESCE(ba.country_code, '')) = LOWER(COALESCE(NEW.country_code, ''))
        )
        OR (
          ba.role = 'city_admin'
          AND LOWER(COALESCE(ba.country_code, '')) = LOWER(COALESCE(NEW.country_code, ''))
          AND LOWER(COALESCE(ba.city, '')) = LOWER(COALESCE(NEW.city, ''))
        )
      )
    UNION
    SELECT ta.user_id
    FROM public.transport_admins ta
    WHERE ta.is_active = true
      AND ta.role IN ('owner', 'admin', 'manager')
      AND ta.user_id IS NOT NULL
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM public.berries_global_notifications n
      WHERE n.target_user_id = admin_row.user_id
        AND n.notification_type = 'provider_application_pending'
        AND n.metadata ->> 'registration_id' = NEW.id::TEXT
        AND n.status = 'sent'
    ) THEN
      PERFORM public.berries_create_user_notification(
        admin_row.user_id,
        'New ' || v_service || ' provider application',
        COALESCE(NEW.full_name, 'A provider') || ' applied to provide ' || v_service || ' in ' || COALESCE(NULLIF(NEW.city, ''), 'your city') || '.',
        'provider_application_pending',
        v_service,
        NEW.country_code,
        NEW.city,
        'important',
        jsonb_build_object(
          'registration_id', NEW.id,
          'service_type', v_service,
          'country_code', NEW.country_code,
          'city', NEW.city,
          'verification_status', NEW.verification_status
        )
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_notify_admins_provider_application() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_berries_notify_admins_provider_application ON public.berries_provider_registrations;
CREATE TRIGGER trg_berries_notify_admins_provider_application
  AFTER INSERT OR UPDATE OF verification_status, service_type, country_code, city
  ON public.berries_provider_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_notify_admins_provider_application();

INSERT INTO storage.buckets (id, name, public)
VALUES ('berries-service-feed', 'berries-service-feed', true)
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  public = EXCLUDED.public;

DROP POLICY IF EXISTS berries_service_feed_files_select ON storage.objects;
DROP POLICY IF EXISTS berries_service_feed_files_insert ON storage.objects;

CREATE POLICY berries_service_feed_files_select
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'berries-service-feed');

CREATE POLICY berries_service_feed_files_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'berries-service-feed'
    AND auth.uid() IS NOT NULL
  );

CREATE TABLE IF NOT EXISTS public.berries_service_feed_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  service_type TEXT DEFAULT 'general',
  country_code TEXT,
  city TEXT,
  poster_name TEXT,
  poster_avatar_url TEXT,
  title TEXT,
  caption TEXT,
  caption_position TEXT DEFAULT 'footer',
  media_type TEXT DEFAULT 'text',
  media_mime_type TEXT,
  media_url TEXT,
  thumbnail_url TEXT,
  storage_path TEXT,
  likes_count INTEGER DEFAULT 0,
  comments_count INTEGER DEFAULT 0,
  shares_count INTEGER DEFAULT 0,
  saves_count INTEGER DEFAULT 0,
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.berries_service_feed_posts
  ADD COLUMN IF NOT EXISTS provider_id UUID,
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS service_type TEXT DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS poster_name TEXT,
  ADD COLUMN IF NOT EXISTS poster_avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS caption TEXT,
  ADD COLUMN IF NOT EXISTS caption_position TEXT DEFAULT 'footer',
  ADD COLUMN IF NOT EXISTS media_type TEXT DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS media_mime_type TEXT,
  ADD COLUMN IF NOT EXISTS media_url TEXT,
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
  ADD COLUMN IF NOT EXISTS storage_path TEXT,
  ADD COLUMN IF NOT EXISTS likes_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS comments_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS shares_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS saves_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE TABLE IF NOT EXISTS public.berries_service_feed_post_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.berries_service_feed_posts(id) ON DELETE CASCADE,
  media_url TEXT,
  media_type TEXT,
  mime_type TEXT,
  storage_path TEXT,
  thumbnail_url TEXT,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.berries_service_feed_likes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.berries_service_feed_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.berries_service_feed_saves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.berries_service_feed_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.berries_service_feed_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.berries_service_feed_posts(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  share_type TEXT DEFAULT 'native',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.berries_service_feed_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.berries_service_feed_posts(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.berries_service_feed_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.berries_service_feed_posts(id) ON DELETE CASCADE,
  parent_comment_id UUID REFERENCES public.berries_service_feed_comments(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  comment_text TEXT,
  translated_text TEXT,
  media_url TEXT,
  media_type TEXT,
  storage_path TEXT,
  like_count INTEGER DEFAULT 0,
  dislike_count INTEGER DEFAULT 0,
  likes_count INTEGER DEFAULT 0,
  dislikes_count INTEGER DEFAULT 0,
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.berries_service_feed_comments
  ADD COLUMN IF NOT EXISTS translated_text TEXT,
  ADD COLUMN IF NOT EXISTS storage_path TEXT,
  ADD COLUMN IF NOT EXISTS like_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dislike_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS likes_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dislikes_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE TABLE IF NOT EXISTS public.berries_service_feed_comment_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id UUID NOT NULL REFERENCES public.berries_service_feed_comments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reaction_type TEXT NOT NULL CHECK (reaction_type IN ('like', 'dislike')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(comment_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.berries_service_feed_comment_likes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id UUID NOT NULL REFERENCES public.berries_service_feed_comments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(comment_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.berries_service_feed_comment_dislikes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id UUID NOT NULL REFERENCES public.berries_service_feed_comments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(comment_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_berries_feed_posts_active
  ON public.berries_service_feed_posts(active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_berries_feed_posts_scope
  ON public.berries_service_feed_posts(service_type, country_code, city, active, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_berries_feed_media_post
  ON public.berries_service_feed_post_media(post_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_berries_feed_comments_post
  ON public.berries_service_feed_comments(post_id, active, created_at);

CREATE OR REPLACE FUNCTION public.berries_increment_feed_count(
  p_post_id UUID,
  p_column TEXT
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$BEGIN
  IF p_column NOT IN ('likes_count', 'comments_count', 'shares_count', 'saves_count') THEN
    RAISE EXCEPTION 'Unsupported feed counter %', p_column;
  END IF;

  EXECUTE format(
    'UPDATE public.berries_service_feed_posts SET %I = COALESCE(%I, 0) + 1, updated_at = NOW() WHERE id = $1',
    p_column,
    p_column
  )
  USING p_post_id;
END;$$;

REVOKE ALL ON FUNCTION public.berries_increment_feed_count(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_increment_feed_count(UUID, TEXT) TO authenticated;

ALTER TABLE public.berries_service_feed_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_service_feed_post_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_service_feed_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_service_feed_saves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_service_feed_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_service_feed_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_service_feed_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_service_feed_comment_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_service_feed_comment_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_service_feed_comment_dislikes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS berries_feed_posts_read ON public.berries_service_feed_posts;
DROP POLICY IF EXISTS berries_feed_posts_insert ON public.berries_service_feed_posts;
DROP POLICY IF EXISTS berries_feed_posts_update ON public.berries_service_feed_posts;
DROP POLICY IF EXISTS berries_feed_posts_public_read ON public.berries_service_feed_posts;
DROP POLICY IF EXISTS berries_feed_posts_owner_read ON public.berries_service_feed_posts;
DROP POLICY IF EXISTS berries_feed_posts_provider_insert ON public.berries_service_feed_posts;

CREATE POLICY berries_feed_posts_read
  ON public.berries_service_feed_posts
  FOR SELECT
  USING (active = true OR user_id = auth.uid());

CREATE POLICY berries_feed_posts_insert
  ON public.berries_service_feed_posts
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY berries_feed_posts_update
  ON public.berries_service_feed_posts
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS berries_feed_media_read ON public.berries_service_feed_post_media;
DROP POLICY IF EXISTS berries_feed_media_insert ON public.berries_service_feed_post_media;

CREATE POLICY berries_feed_media_read
  ON public.berries_service_feed_post_media
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.berries_service_feed_posts p
      WHERE p.id = post_id
        AND (p.active = true OR p.user_id = auth.uid())
    )
  );

CREATE POLICY berries_feed_media_insert
  ON public.berries_service_feed_post_media
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.berries_service_feed_posts p
      WHERE p.id = post_id
        AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS berries_feed_likes_read ON public.berries_service_feed_likes;
DROP POLICY IF EXISTS berries_feed_likes_insert ON public.berries_service_feed_likes;
DROP POLICY IF EXISTS berries_feed_likes_delete ON public.berries_service_feed_likes;

CREATE POLICY berries_feed_likes_read
  ON public.berries_service_feed_likes
  FOR SELECT
  USING (true);

CREATE POLICY berries_feed_likes_insert
  ON public.berries_service_feed_likes
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY berries_feed_likes_delete
  ON public.berries_service_feed_likes
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS berries_feed_saves_read ON public.berries_service_feed_saves;
DROP POLICY IF EXISTS berries_feed_saves_insert ON public.berries_service_feed_saves;
DROP POLICY IF EXISTS berries_feed_saves_delete ON public.berries_service_feed_saves;

CREATE POLICY berries_feed_saves_read
  ON public.berries_service_feed_saves
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY berries_feed_saves_insert
  ON public.berries_service_feed_saves
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY berries_feed_saves_delete
  ON public.berries_service_feed_saves
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS berries_feed_shares_insert ON public.berries_service_feed_shares;
DROP POLICY IF EXISTS berries_feed_shares_read ON public.berries_service_feed_shares;
DROP POLICY IF EXISTS berries_feed_views_insert ON public.berries_service_feed_views;

CREATE POLICY berries_feed_shares_read
  ON public.berries_service_feed_shares
  FOR SELECT
  USING (true);

CREATE POLICY berries_feed_shares_insert
  ON public.berries_service_feed_shares
  FOR INSERT
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

CREATE POLICY berries_feed_views_insert
  ON public.berries_service_feed_views
  FOR INSERT
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

DROP POLICY IF EXISTS berries_feed_comments_read ON public.berries_service_feed_comments;
DROP POLICY IF EXISTS berries_feed_comments_insert ON public.berries_service_feed_comments;
DROP POLICY IF EXISTS berries_feed_comments_update ON public.berries_service_feed_comments;

CREATE POLICY berries_feed_comments_read
  ON public.berries_service_feed_comments
  FOR SELECT
  USING (
    active = true
    AND EXISTS (
      SELECT 1 FROM public.berries_service_feed_posts p
      WHERE p.id = post_id
        AND (p.active = true OR p.user_id = auth.uid())
    )
  );

CREATE POLICY berries_feed_comments_insert
  ON public.berries_service_feed_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY berries_feed_comments_update
  ON public.berries_service_feed_comments
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS berries_feed_comment_reactions_read ON public.berries_service_feed_comment_reactions;
DROP POLICY IF EXISTS berries_feed_comment_reactions_insert ON public.berries_service_feed_comment_reactions;
DROP POLICY IF EXISTS berries_feed_comment_reactions_delete ON public.berries_service_feed_comment_reactions;

CREATE POLICY berries_feed_comment_reactions_read
  ON public.berries_service_feed_comment_reactions
  FOR SELECT
  USING (true);

CREATE POLICY berries_feed_comment_reactions_insert
  ON public.berries_service_feed_comment_reactions
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY berries_feed_comment_reactions_delete
  ON public.berries_service_feed_comment_reactions
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS berries_feed_comment_likes_read ON public.berries_service_feed_comment_likes;
DROP POLICY IF EXISTS berries_feed_comment_likes_insert ON public.berries_service_feed_comment_likes;
DROP POLICY IF EXISTS berries_feed_comment_likes_delete ON public.berries_service_feed_comment_likes;

CREATE POLICY berries_feed_comment_likes_read
  ON public.berries_service_feed_comment_likes
  FOR SELECT
  USING (true);

CREATE POLICY berries_feed_comment_likes_insert
  ON public.berries_service_feed_comment_likes
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY berries_feed_comment_likes_delete
  ON public.berries_service_feed_comment_likes
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS berries_feed_comment_dislikes_read ON public.berries_service_feed_comment_dislikes;
DROP POLICY IF EXISTS berries_feed_comment_dislikes_insert ON public.berries_service_feed_comment_dislikes;
DROP POLICY IF EXISTS berries_feed_comment_dislikes_delete ON public.berries_service_feed_comment_dislikes;

CREATE POLICY berries_feed_comment_dislikes_read
  ON public.berries_service_feed_comment_dislikes
  FOR SELECT
  USING (true);

CREATE POLICY berries_feed_comment_dislikes_insert
  ON public.berries_service_feed_comment_dislikes
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY berries_feed_comment_dislikes_delete
  ON public.berries_service_feed_comment_dislikes
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

NOTIFY pgrst, 'reload schema';
