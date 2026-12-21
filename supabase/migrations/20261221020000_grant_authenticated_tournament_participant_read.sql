-- Allow authenticated clients to issue SELECT requests while preserving row-level restrictions.
-- Players remain limited to their own rows by tournament_participants_own_read.
-- Admins retain the existing AAL2-only read policy.
GRANT SELECT ON TABLE public.tournament_participants TO authenticated;

NOTIFY pgrst, 'reload schema';
