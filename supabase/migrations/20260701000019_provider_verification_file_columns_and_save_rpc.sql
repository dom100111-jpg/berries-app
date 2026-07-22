-- Repair provider verification file columns and add a schema-cache-safe save RPC.
-- This fixes "Could not find the 'file_name' column ... in the schema cache"
-- when provider registration uploads verification documents.

CREATE TABLE IF NOT EXISTS public.berries_provider_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES public.berries_provider_registrations(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL,
  document_url TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.berries_provider_verifications
  ADD COLUMN IF NOT EXISTS document_type TEXT,
  ADD COLUMN IF NOT EXISTS document_url TEXT,
  ADD COLUMN IF NOT EXISTS file_name TEXT,
  ADD COLUMN IF NOT EXISTS mime_type TEXT,
  ADD COLUMN IF NOT EXISTS file_size_bytes BIGINT,
  ADD COLUMN IF NOT EXISTS storage_bucket TEXT DEFAULT 'provider-verifications',
  ADD COLUMN IF NOT EXISTS storage_path TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewer_id UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

UPDATE public.berries_provider_verifications
SET
  storage_bucket = COALESCE(storage_bucket, 'provider-verifications'),
  storage_path = COALESCE(storage_path, document_url),
  status = CASE
    WHEN status IN ('pending', 'verified', 'rejected') THEN status
    ELSE 'pending'
  END
WHERE storage_bucket IS NULL
  OR storage_path IS NULL
  OR status IS NULL
  OR status NOT IN ('pending', 'verified', 'rejected');

UPDATE public.berries_provider_verifications
SET document_type = 'other'
WHERE document_type IS NULL
  OR document_type NOT IN ('id', 'certificate', 'license', 'proof', 'selfie', 'other');

ALTER TABLE public.berries_provider_verifications
  DROP CONSTRAINT IF EXISTS berries_provider_verifications_status_check;

ALTER TABLE public.berries_provider_verifications
  ADD CONSTRAINT berries_provider_verifications_status_check
  CHECK (status IN ('pending', 'verified', 'rejected'));

ALTER TABLE public.berries_provider_verifications
  DROP CONSTRAINT IF EXISTS berries_provider_verifications_document_type_check;

ALTER TABLE public.berries_provider_verifications
  ADD CONSTRAINT berries_provider_verifications_document_type_check
  CHECK (document_type IN ('id', 'certificate', 'license', 'proof', 'selfie', 'other'));

CREATE INDEX IF NOT EXISTS idx_berries_provider_verif_reg
  ON public.berries_provider_verifications(registration_id);

CREATE OR REPLACE FUNCTION public.berries_save_provider_verification_document(
  p_registration_id UUID,
  p_document_type TEXT,
  p_document_url TEXT,
  p_file_name TEXT DEFAULT NULL,
  p_mime_type TEXT DEFAULT NULL,
  p_file_size_bytes BIGINT DEFAULT NULL,
  p_storage_bucket TEXT DEFAULT 'provider-verifications'
)
RETURNS public.berries_provider_verifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.berries_provider_verifications;
  v_safe_document_type TEXT := COALESCE(NULLIF(TRIM(p_document_type), ''), 'other');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_safe_document_type NOT IN ('id', 'certificate', 'license', 'proof', 'selfie', 'other') THEN
    v_safe_document_type := 'other';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.berries_provider_registrations r
    WHERE r.id = p_registration_id
      AND r.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Provider registration not found for this user';
  END IF;

  INSERT INTO public.berries_provider_verifications (
    registration_id,
    document_type,
    document_url,
    file_name,
    mime_type,
    file_size_bytes,
    storage_bucket,
    storage_path,
    status,
    created_at,
    updated_at
  )
  VALUES (
    p_registration_id,
    v_safe_document_type,
    p_document_url,
    NULLIF(TRIM(COALESCE(p_file_name, '')), ''),
    NULLIF(TRIM(COALESCE(p_mime_type, '')), ''),
    p_file_size_bytes,
    COALESCE(NULLIF(TRIM(p_storage_bucket), ''), 'provider-verifications'),
    p_document_url,
    'pending',
    NOW(),
    NOW()
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_save_provider_verification_document(UUID, TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_save_provider_verification_document(UUID, TEXT, TEXT, TEXT, TEXT, BIGINT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
