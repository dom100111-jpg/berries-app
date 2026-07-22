-- Storage buckets used by Berries provider registration flows.
-- Without these buckets, document upload fails with "bucket not found".

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('provider-verifications', 'provider-verifications', false),
  ('transport-verifications', 'transport-verifications', false),
  ('teacher-verifications', 'teacher-verifications', false)
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  public = EXCLUDED.public;

DROP POLICY IF EXISTS provider_verification_files_select ON storage.objects;
DROP POLICY IF EXISTS provider_verification_files_insert ON storage.objects;
DROP POLICY IF EXISTS provider_verification_files_update ON storage.objects;
DROP POLICY IF EXISTS provider_verification_files_delete ON storage.objects;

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

CREATE POLICY provider_verification_files_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN (
      'provider-verifications',
      'transport-verifications',
      'teacher-verifications'
    )
    AND auth.uid() IS NOT NULL
  );

CREATE POLICY provider_verification_files_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN (
      'provider-verifications',
      'transport-verifications',
      'teacher-verifications'
    )
    AND auth.uid() IS NOT NULL
  )
  WITH CHECK (
    bucket_id IN (
      'provider-verifications',
      'transport-verifications',
      'teacher-verifications'
    )
    AND auth.uid() IS NOT NULL
  );

CREATE POLICY provider_verification_files_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id IN (
      'provider-verifications',
      'transport-verifications',
      'teacher-verifications'
    )
    AND auth.uid() IS NOT NULL
  );
