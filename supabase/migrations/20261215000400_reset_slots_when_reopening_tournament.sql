-- Reopening an ended tournament starts a fresh registration round.
-- Keep historical participant/payment rows; release only the old active slots.
BEGIN;

CREATE OR REPLACE FUNCTION public.reset_tournament_slots_on_reopen()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF OLD.status = 'ended' AND NEW.status IN ('upcoming', 'live') THEN
    UPDATE public.tournament_participants
    SET status = 'cancelled',
        slot_number = NULL
    WHERE tournament_id = NEW.id
      AND status IN ('registered', 'confirmed');

    UPDATE public.tournament_payments AS payment
    SET status = 'rejected',
        note = concat_ws(
          E'\n',
          nullif(payment.note, ''),
          'Previous registration round closed because the tournament was reopened. Original payment record retained.'
        )
    WHERE payment.tournament_id = NEW.id
      AND payment.status = 'pending'
      AND payment.participant_id IN (
        SELECT participant.id
        FROM public.tournament_participants AS participant
        WHERE participant.tournament_id = NEW.id
          AND participant.status = 'cancelled'
      );

    NEW.slots_filled := 0;
    NEW.legacy_slots_filled := 0;
    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS tournaments_reset_slots_on_reopen ON public.tournaments;
CREATE TRIGGER tournaments_reset_slots_on_reopen
BEFORE UPDATE OF status ON public.tournaments
FOR EACH ROW
EXECUTE FUNCTION public.reset_tournament_slots_on_reopen();

REVOKE ALL ON FUNCTION public.reset_tournament_slots_on_reopen() FROM PUBLIC, anon, authenticated;


-- Enforce the registration window in the database as well as the app.
-- This prevents stale clients from registering after the start time or
-- against a tournament that the Admin has marked Live/Ended.
CREATE OR REPLACE FUNCTION public.enforce_player_tournament_registration_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_status text;
  v_start_at timestamptz;
BEGIN
  IF NEW.user_id IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() THEN
    RETURN NEW;
  END IF;

  SELECT status, start_at
  INTO v_status, v_start_at
  FROM public.tournaments
  WHERE id = NEW.tournament_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tournament not found';
  END IF;

  IF v_status <> 'upcoming' OR v_start_at <= now() THEN
    RAISE EXCEPTION 'Registration is closed for this tournament';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS tournament_participants_registration_window ON public.tournament_participants;
CREATE TRIGGER tournament_participants_registration_window
BEFORE INSERT ON public.tournament_participants
FOR EACH ROW
EXECUTE FUNCTION public.enforce_player_tournament_registration_window();

REVOKE ALL ON FUNCTION public.enforce_player_tournament_registration_window() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.enforce_player_tournament_registration_window() IS
  'Database-level guard: authenticated players may register only while Admin status is Upcoming and the configured start time is still in the future.';

COMMENT ON FUNCTION public.reset_tournament_slots_on_reopen() IS
  'When an ended tournament is reopened, archive its active registrations as cancelled, release all slot counters, and retain participant/payment history.';

COMMIT;
NOTIFY pgrst, 'reload schema';
