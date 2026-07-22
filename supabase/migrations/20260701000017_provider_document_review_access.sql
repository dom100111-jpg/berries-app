-- Provider document review access.
-- Admins must be able to view uploaded verification files, mark each file valid
-- or invalid, and approve providers only after document review.

ALTER TABLE public.berries_provider_verifications
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewer_id UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.berries_provider_verifications
  DROP CONSTRAINT IF EXISTS berries_provider_verifications_status_check;

UPDATE public.berries_provider_verifications
SET status = 'pending'
WHERE status IS NULL OR status NOT IN ('pending', 'verified', 'rejected');

ALTER TABLE public.berries_provider_verifications
  ADD CONSTRAINT berries_provider_verifications_status_check
  CHECK (status IN ('pending', 'verified', 'rejected'));

DROP POLICY IF EXISTS "Users can manage their own verifications" ON public.berries_provider_verifications;
DROP POLICY IF EXISTS "Users can view own provider verifications" ON public.berries_provider_verifications;
DROP POLICY IF EXISTS "Users can insert own provider verifications" ON public.berries_provider_verifications;
DROP POLICY IF EXISTS "Scoped admins can view provider verifications" ON public.berries_provider_verifications;
DROP POLICY IF EXISTS "Scoped admins can update provider verifications" ON public.berries_provider_verifications;

CREATE POLICY "Users can view own provider verifications"
  ON public.berries_provider_verifications
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.berries_provider_registrations r
      WHERE r.id = registration_id
        AND r.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert own provider verifications"
  ON public.berries_provider_verifications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.berries_provider_registrations r
      WHERE r.id = registration_id
        AND r.user_id = auth.uid()
    )
    AND COALESCE(status, 'pending') = 'pending'
    AND reviewer_id IS NULL
    AND reviewed_at IS NULL
  );

CREATE POLICY "Scoped admins can view provider verifications"
  ON public.berries_provider_verifications
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.berries_provider_registrations r
      WHERE r.id = registration_id
        AND public.can_admin_service_scope(r.service_type, r.country_code, r.city)
    )
  );

CREATE POLICY "Scoped admins can update provider verifications"
  ON public.berries_provider_verifications
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.berries_provider_registrations r
      WHERE r.id = registration_id
        AND public.can_admin_service_scope(r.service_type, r.country_code, r.city)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.berries_provider_registrations r
      WHERE r.id = registration_id
        AND public.can_admin_service_scope(r.service_type, r.country_code, r.city)
    )
    AND status IN ('pending', 'verified', 'rejected')
  );

DROP POLICY IF EXISTS provider_verification_files_select ON storage.objects;

CREATE POLICY provider_verification_files_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id IN (
      'provider-verifications',
      'transport-verifications',
      'teacher-verifications'
    )
  );

CREATE OR REPLACE FUNCTION public.berries_review_provider_document(
  p_document_id UUID,
  p_status TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.berries_provider_verifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.berries_provider_verifications;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_status NOT IN ('pending', 'verified', 'rejected') THEN
    RAISE EXCEPTION 'Invalid document status: %', p_status;
  END IF;

  SELECT d.*
  INTO v_row
  FROM public.berries_provider_verifications d
  JOIN public.berries_provider_registrations r ON r.id = d.registration_id
  WHERE d.id = p_document_id
    AND public.can_admin_service_scope(r.service_type, r.country_code, r.city);

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Document not found or outside admin scope';
  END IF;

  UPDATE public.berries_provider_verifications
  SET
    status = p_status,
    notes = NULLIF(TRIM(COALESCE(p_notes, '')), ''),
    reviewer_id = auth.uid(),
    reviewed_at = NOW(),
    updated_at = NOW()
  WHERE id = p_document_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_review_provider_document(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_review_provider_document(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.berries_provider_documents_ready_for_approval(
  p_registration_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH latest_documents AS (
    SELECT DISTINCT ON (document_type)
      status
    FROM public.berries_provider_verifications
    WHERE registration_id = p_registration_id
    ORDER BY document_type, created_at DESC
  )
  SELECT COUNT(*) > 0
    AND BOOL_AND(status = 'verified')
  FROM latest_documents;
$$;

REVOKE ALL ON FUNCTION public.berries_provider_documents_ready_for_approval(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_provider_documents_ready_for_approval(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.berries_prevent_approval_with_invalid_documents()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.verification_status = 'approved'
    AND COALESCE(OLD.verification_status, '') <> 'approved'
    AND NOT public.berries_provider_documents_ready_for_approval(NEW.id)
  THEN
    RAISE EXCEPTION 'Provider cannot be approved until the latest verification documents are marked valid';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_prevent_approval_with_invalid_documents() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_berries_prevent_approval_with_invalid_documents ON public.berries_provider_registrations;
CREATE TRIGGER trg_berries_prevent_approval_with_invalid_documents
  BEFORE UPDATE OF verification_status
  ON public.berries_provider_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_prevent_approval_with_invalid_documents();

NOTIFY pgrst, 'reload schema';
