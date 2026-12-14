-- Preserve deleted tournament records and allow admins to hide tournaments.
-- Tournament removal is a soft-delete; dependent player registrations, purchases,
-- room credentials and results remain linked to the original tournament.
BEGIN;

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS results_visible_until timestamptz;

CREATE INDEX IF NOT EXISTS tournaments_public_visibility_idx
  ON public.tournaments (is_hidden, start_at)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS tournaments_deleted_archive_idx
  ON public.tournaments (results_visible_until)
  WHERE deleted_at IS NOT NULL;

COMMENT ON COLUMN public.tournaments.is_hidden IS
  'When true, the tournament is hidden from player-facing app and website listings.';
COMMENT ON COLUMN public.tournaments.deleted_at IS
  'Soft-delete timestamp. The tournament and all related player records remain in the database.';
COMMENT ON COLUMN public.tournaments.results_visible_until IS
  'Results remain in player-facing views until this timestamp; archived rows are retained after it.';

-- Prevent the admin client from physically deleting tournaments. Admins use
-- the soft-delete columns instead, so ON DELETE CASCADE never removes player data.
DROP POLICY IF EXISTS tournaments_delete_admin ON public.tournaments;

COMMIT;

NOTIFY pgrst, 'reload schema';
