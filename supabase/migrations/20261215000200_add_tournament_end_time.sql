-- Add an explicit tournament end time so status can progress Upcoming -> Live -> Ended.
BEGIN;

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS end_at timestamptz;

ALTER TABLE public.tournaments
  DROP CONSTRAINT IF EXISTS tournaments_end_after_start_check;

ALTER TABLE public.tournaments
  ADD CONSTRAINT tournaments_end_after_start_check
  CHECK (end_at IS NULL OR end_at > start_at);

CREATE INDEX IF NOT EXISTS tournaments_end_at_idx
  ON public.tournaments (end_at)
  WHERE end_at IS NOT NULL AND deleted_at IS NULL;

COMMENT ON COLUMN public.tournaments.end_at IS
  'Optional scheduled tournament end time. Player and admin interfaces derive Ended status once this timestamp passes.';

COMMIT;
NOTIFY pgrst, 'reload schema';
