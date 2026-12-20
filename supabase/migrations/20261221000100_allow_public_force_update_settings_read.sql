-- Allow unauthenticated and authenticated mobile clients to read only the
-- three public values required by the Android force-update gate.
-- All other website_settings rows remain protected by existing admin policies.
CREATE POLICY "force_update_settings_public_read"
ON public.website_settings
FOR SELECT
TO anon, authenticated
USING (
  key = ANY (
    ARRAY[
      'force_update_enabled'::text,
      'force_update_url'::text,
      'force_update_version'::text
    ]
  )
);
