-- Mark deleted tournament results as archived after the 24-hour public
-- visibility window. The original rows are retained for My Matches and Career.
BEGIN;

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

ALTER TABLE public.tournament_results
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS tournament_results_archived_idx
  ON public.tournament_results(tournament_id, archived_at)
  WHERE archived_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.archive_expired_tournament_results()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_archived_tournaments integer := 0;
BEGIN
  UPDATE public.tournaments
  SET archived_at = now()
  WHERE deleted_at IS NOT NULL
    AND results_visible_until IS NOT NULL
    AND results_visible_until <= now()
    AND archived_at IS NULL;

  GET DIAGNOSTICS v_archived_tournaments = ROW_COUNT;

  UPDATE public.tournament_results AS result
  SET archived_at = now()
  FROM public.tournaments AS tournament
  WHERE tournament.id = result.tournament_id
    AND tournament.deleted_at IS NOT NULL
    AND tournament.results_visible_until IS NOT NULL
    AND tournament.results_visible_until <= now()
    AND result.archived_at IS NULL;

  RETURN v_archived_tournaments;
END;
$function$;

REVOKE ALL ON FUNCTION public.archive_expired_tournament_results() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_expired_tournament_results() TO service_role;

-- Supabase Cron (pg_cron) runs the archive marker job every 15 minutes.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

DO $schedule$
DECLARE
  v_job_id bigint;
BEGIN
  FOR v_job_id IN
    SELECT jobid FROM cron.job
    WHERE jobname = 'archive-expired-tournament-results'
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;

  PERFORM cron.schedule(
    'archive-expired-tournament-results',
    '*/15 * * * *',
    'SELECT public.archive_expired_tournament_results();'
  );
END;
$schedule$;

COMMIT;
