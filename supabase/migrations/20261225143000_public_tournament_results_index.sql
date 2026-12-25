-- Publish a tournament-first index for the mobile Results tab.
-- Only finalized, non-archived results are player-facing. Soft-deleted
-- tournaments remain visible until their configured 24-hour results window ends.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_public_tournament_results_index()
RETURNS TABLE (
  tournament_id uuid,
  tournament_title text,
  finalized_at timestamptz,
  result_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    tournament.id,
    tournament.title,
    max(result.finalized_at),
    count(result.id)::integer
  FROM public.tournaments AS tournament
  JOIN public.tournament_results AS result
    ON result.tournament_id = tournament.id
  WHERE result.finalized_at IS NOT NULL
    AND result.archived_at IS NULL
    AND (
      tournament.deleted_at IS NULL
      OR (
        tournament.results_visible_until IS NOT NULL
        AND tournament.results_visible_until > now()
      )
    )
  GROUP BY tournament.id, tournament.title
  ORDER BY max(result.finalized_at) DESC, tournament.title ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_public_tournament_results_index()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_tournament_results_index()
  TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_tournament_results(
  p_tournament_id uuid
)
RETURNS TABLE (
  id uuid,
  tournament_id uuid,
  participant_name text,
  team_name text,
  rank integer,
  kills integer,
  points integer,
  prize_amount integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    result.id,
    result.tournament_id,
    result.participant_name,
    result.team_name,
    result.rank,
    result.kills,
    result.points,
    result.prize_amount
  FROM public.tournament_results AS result
  JOIN public.tournaments AS tournament
    ON tournament.id = result.tournament_id
  WHERE result.tournament_id = p_tournament_id
    AND result.finalized_at IS NOT NULL
    AND result.archived_at IS NULL
    AND (
      tournament.deleted_at IS NULL
      OR (
        tournament.results_visible_until IS NOT NULL
        AND tournament.results_visible_until > now()
      )
    )
  ORDER BY result.rank ASC, result.created_at ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_public_tournament_results(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_tournament_results(uuid)
  TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
