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

COMMENT ON FUNCTION public.reset_tournament_slots_on_reopen() IS
  'When an ended tournament is reopened, archive its active registrations as cancelled, release all slot counters, and retain participant/payment history.';

COMMIT;
NOTIFY pgrst, 'reload schema';
