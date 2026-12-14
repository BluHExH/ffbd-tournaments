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

-- Never allow a physical tournament delete to cascade away player purchases/results.
CREATE OR REPLACE FUNCTION public.prevent_tournament_hard_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'Tournament records are archived; use the Admin soft-delete action instead.';
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_tournament_hard_delete() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS prevent_tournament_hard_delete_trigger ON public.tournaments;
CREATE TRIGGER prevent_tournament_hard_delete_trigger
  BEFORE DELETE ON public.tournaments
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tournament_hard_delete();

-- Public listings cannot read hidden or soft-deleted tournaments. A player
-- who already purchased/registered can still read the linked tournament row
-- through My Matches, and admins can manage all records.
DROP POLICY IF EXISTS tournaments_select_public ON public.tournaments;
DROP POLICY IF EXISTS tournaments_select_public_anon ON public.tournaments;
DROP POLICY IF EXISTS tournaments_select_authenticated ON public.tournaments;

-- Anonymous visitors can only see active, visible tournaments. Keep the
-- admin check out of the anon policy because the admin helper is authenticated-only.
CREATE POLICY tournaments_select_public_anon ON public.tournaments
  FOR SELECT TO anon
  USING (is_hidden = false AND deleted_at IS NULL);

CREATE POLICY tournaments_select_authenticated ON public.tournaments
  FOR SELECT TO authenticated
  USING (
    (is_hidden = false AND deleted_at IS NULL)
    OR public.is_admin_aal2()
    OR EXISTS (
      SELECT 1
      FROM public.tournament_participants AS participant
      WHERE participant.tournament_id = tournaments.id
        AND participant.user_id = (SELECT auth.uid())
    )
  );

COMMIT;

NOTIFY pgrst, 'reload schema';
