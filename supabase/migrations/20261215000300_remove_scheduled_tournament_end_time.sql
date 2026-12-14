-- Remove the scheduled end-time field: tournament completion is explicitly controlled by an admin.
-- The start time remains the only time configured when creating/editing a tournament.
BEGIN;

DROP INDEX IF EXISTS public.tournaments_end_at_idx;
ALTER TABLE public.tournaments
  DROP CONSTRAINT IF EXISTS tournaments_end_after_start_check,
  DROP COLUMN IF EXISTS end_at;

COMMIT;
NOTIFY pgrst, 'reload schema';
