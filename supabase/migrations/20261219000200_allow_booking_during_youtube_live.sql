-- A YouTube-live tournament remains open for slot booking until the admin ends it.
-- Upcoming tournaments still close automatically when their scheduled start time passes.

CREATE OR REPLACE FUNCTION public.enforce_player_tournament_registration_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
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

  IF v_status = 'ended' OR (v_status = 'upcoming' AND v_start_at <= now()) THEN
    RAISE EXCEPTION 'Registration is closed for this tournament';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_direct_tournament_payment(
  p_tournament_id uuid,
  p_display_name text,
  p_team_name text DEFAULT NULL::text,
  p_game_uid text DEFAULT NULL::text,
  p_payment_method text DEFAULT NULL::text,
  p_sender_number text DEFAULT NULL::text,
  p_transaction_reference text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_tournament public.tournaments%ROWTYPE;
  v_participant_id uuid;
  v_payment_id uuid;
  v_count integer;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  PERFORM public.assert_current_player_account_active();
  IF length(trim(coalesce(p_display_name, ''))) < 2 THEN RAISE EXCEPTION 'Player name is required'; END IF;
  IF p_payment_method IS NULL OR p_payment_method NOT IN ('bKash', 'Nagad', 'Rocket') THEN RAISE EXCEPTION 'Unsupported payment method'; END IF;
  IF length(trim(coalesce(p_sender_number, ''))) < 8 OR length(trim(coalesce(p_transaction_reference, ''))) < 4 THEN
    RAISE EXCEPTION 'Sender number and transaction reference are required';
  END IF;
  SELECT * INTO v_tournament FROM public.tournaments
  WHERE id = p_tournament_id AND is_hidden = false AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;
  IF v_tournament.status = 'ended'
     OR (v_tournament.status = 'upcoming' AND v_tournament.start_at <= now()) THEN
    RAISE EXCEPTION 'Registration is not open';
  END IF;
  IF v_tournament.entry_fee <= 0 THEN RAISE EXCEPTION 'This tournament does not require a payment'; END IF;
  v_count := public.resequence_tournament_participants(p_tournament_id);
  IF v_count >= v_tournament.slots THEN RAISE EXCEPTION 'Tournament is full'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.tournament_participants WHERE tournament_id = p_tournament_id
      AND user_id = v_user_id AND status IN ('registered', 'confirmed')
  ) THEN RAISE EXCEPTION 'You are already registered for this tournament'; END IF;
  INSERT INTO public.tournament_participants(
    tournament_id, user_id, display_name, team_name, game_uid, slot_number, status
  ) VALUES (
    p_tournament_id, v_user_id, trim(p_display_name),
    nullif(trim(coalesce(p_team_name, '')), ''), nullif(trim(coalesce(p_game_uid, '')), ''),
    v_count + 1, 'registered'
  ) RETURNING id INTO v_participant_id;
  INSERT INTO public.tournament_payments(
    tournament_id, participant_name, amount, method, transaction_id,
    sender_number, status, note, user_id, participant_id
  ) VALUES (
    p_tournament_id, trim(p_display_name), v_tournament.entry_fee, p_payment_method,
    trim(p_transaction_reference), trim(p_sender_number), 'pending',
    'Direct mobile payment awaiting admin verification', v_user_id, v_participant_id
  ) RETURNING id INTO v_payment_id;
  PERFORM public.resequence_tournament_participants(p_tournament_id);
  RETURN v_payment_id;
END;
$function$;

NOTIFY pgrst, 'reload schema';
