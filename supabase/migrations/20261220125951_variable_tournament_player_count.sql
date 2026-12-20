-- Variable player-count bookings: one registration consumes the selected number of player slots.
ALTER TABLE public.tournament_participants
  ADD COLUMN IF NOT EXISTS team_size integer NOT NULL DEFAULT 1
  CHECK (team_size BETWEEN 1 AND 4);

CREATE OR REPLACE FUNCTION public.resequence_tournament_participants(p_tournament_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_active_count integer;
  v_legacy_count integer;
  v_total_count integer;
  v_capacity integer;
BEGIN
  SELECT slots, COALESCE(legacy_slots_filled, 0)
  INTO v_capacity, v_legacy_count
  FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;

  SELECT COALESCE(sum(team_size), 0)::integer INTO v_active_count
  FROM public.tournament_participants
  WHERE tournament_id = p_tournament_id AND status IN ('registered', 'confirmed');
  v_total_count := v_legacy_count + v_active_count;

  IF v_total_count > v_capacity THEN
    RAISE EXCEPTION 'Occupied slots (%) exceed tournament capacity (%)', v_total_count, v_capacity;
  END IF;

  WITH ordered AS (
    SELECT id, team_size,
      COALESCE(sum(team_size) OVER (
        ORDER BY created_at, id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
      ), 0)::integer AS prior_size
    FROM public.tournament_participants
    WHERE tournament_id = p_tournament_id AND status IN ('registered', 'confirmed')
  )
  UPDATE public.tournament_participants AS participant
  SET slot_number = v_legacy_count + ordered.prior_size + 1
  FROM ordered WHERE participant.id = ordered.id;

  UPDATE public.tournament_participants SET slot_number = NULL
  WHERE tournament_id = p_tournament_id AND status NOT IN ('registered', 'confirmed');

  UPDATE public.tournaments SET slots_filled = v_total_count WHERE id = p_tournament_id;
  RETURN v_total_count;
END;
$function$;

-- New wallet-registration overload. Existing four-argument callers remain compatible
-- and continue to register one player; the updated mobile client passes p_team_size.
CREATE OR REPLACE FUNCTION public.register_for_tournament(
  p_tournament_id uuid,
  p_display_name text,
  p_team_name text DEFAULT NULL,
  p_game_uid text DEFAULT NULL,
  p_team_size integer DEFAULT 1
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
  v_amount bigint;
  v_deposit bigint;
  v_referral bigint;
  v_winning bigint;
  v_deposit_used bigint;
  v_referral_used bigint;
  v_winning_used bigint;
  v_bucket text;
  v_count integer;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  PERFORM public.assert_current_player_account_active();
  IF length(trim(coalesce(p_display_name, ''))) < 2 THEN RAISE EXCEPTION 'Player name is required'; END IF;

  SELECT * INTO v_tournament FROM public.tournaments
  WHERE id = p_tournament_id AND is_hidden = false AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;

  IF p_team_size IS NULL OR p_team_size < 1 OR p_team_size > 4 THEN
    RAISE EXCEPTION 'Player count must be between 1 and 4';
  END IF;
  IF (v_tournament.mode = 'Solo' AND p_team_size <> 1)
     OR (v_tournament.mode = 'Duo' AND p_team_size > 2)
     OR (v_tournament.mode = 'Squad' AND p_team_size > 4) THEN
    RAISE EXCEPTION 'Selected player count is not allowed for this tournament mode';
  END IF;
  IF (v_tournament.status = 'ended' AND (v_tournament.end_at IS NULL OR v_tournament.end_at <= now()))
     OR (v_tournament.end_at IS NOT NULL AND v_tournament.end_at <= now())
     OR (v_tournament.status = 'upcoming' AND v_tournament.start_at <= now()) THEN
    RAISE EXCEPTION 'Registration is not open';
  END IF;

  v_count := public.resequence_tournament_participants(p_tournament_id);
  IF v_count + p_team_size > v_tournament.slots THEN RAISE EXCEPTION 'Not enough player slots remaining'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.tournament_participants
    WHERE tournament_id = p_tournament_id AND user_id = v_user_id
      AND status IN ('registered', 'confirmed')
  ) THEN RAISE EXCEPTION 'You are already registered for this tournament'; END IF;

  v_amount := round(v_tournament.entry_fee * p_team_size * 100)::bigint;
  IF v_amount > 0 THEN
    INSERT INTO public.wallet_accounts(user_id) VALUES (v_user_id) ON CONFLICT (user_id) DO NOTHING;
    SELECT deposit_balance_paisa, referral_balance_paisa, winning_balance_paisa
    INTO v_deposit, v_referral, v_winning
    FROM public.wallet_accounts WHERE user_id = v_user_id FOR UPDATE;
    IF coalesce(v_deposit, 0) + coalesce(v_referral, 0) + coalesce(v_winning, 0) < v_amount THEN
      RAISE EXCEPTION 'Insufficient spendable balance. Add money or earn tournament winnings first.';
    END IF;
    v_deposit_used := least(coalesce(v_deposit, 0), v_amount);
    v_referral_used := least(coalesce(v_referral, 0), v_amount - v_deposit_used);
    v_winning_used := v_amount - v_deposit_used - v_referral_used;
    v_bucket := CASE
      WHEN (CASE WHEN v_deposit_used > 0 THEN 1 ELSE 0 END
          + CASE WHEN v_referral_used > 0 THEN 1 ELSE 0 END
          + CASE WHEN v_winning_used > 0 THEN 1 ELSE 0 END) > 1 THEN 'mixed'
      WHEN v_winning_used > 0 THEN 'winning'
      WHEN v_referral_used > 0 THEN 'referral'
      ELSE 'deposit' END;
    UPDATE public.wallet_accounts
    SET deposit_balance_paisa = deposit_balance_paisa - v_deposit_used,
        referral_balance_paisa = referral_balance_paisa - v_referral_used,
        winning_balance_paisa = winning_balance_paisa - v_winning_used,
        balance_paisa = balance_paisa - v_amount, updated_at = now()
    WHERE user_id = v_user_id;
  ELSE
    v_bucket := 'deposit'; v_deposit_used := 0; v_referral_used := 0; v_winning_used := 0;
  END IF;

  INSERT INTO public.tournament_participants(
    tournament_id, user_id, display_name, team_name, game_uid, slot_number, status, team_size
  ) VALUES (
    p_tournament_id, v_user_id, trim(p_display_name),
    nullif(trim(coalesce(p_team_name, '')), ''),
    nullif(trim(coalesce(p_game_uid, '')), ''), v_count + 1, 'confirmed', p_team_size
  ) RETURNING id INTO v_participant_id;

  IF v_amount > 0 THEN
    INSERT INTO public.wallet_transactions(
      user_id, transaction_type, direction, amount_paisa, status,
      reference_id, idempotency_key, description, balance_bucket, metadata
    ) VALUES (
      v_user_id, 'entry_fee', 'debit', v_amount, 'completed',
      v_participant_id, 'entry-fee:' || v_participant_id::text,
      'Tournament entry fee for ' || p_team_size || ' player(s)', v_bucket,
      jsonb_build_object('team_size', p_team_size,
        'deposit_used_paisa', v_deposit_used,
        'referral_used_paisa', v_referral_used, 'winning_used_paisa', v_winning_used)
    );
  END IF;
  PERFORM public.resequence_tournament_participants(p_tournament_id);
  RETURN v_participant_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.register_for_tournament(uuid,text,text,text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_for_tournament(uuid,text,text,text,integer) TO authenticated;

-- Public roster RPC v2 exposes the number of booked players for each team.
CREATE OR REPLACE FUNCTION public.get_public_tournament_roster_v2(p_tournament_id uuid)
RETURNS TABLE(
  id uuid,
  display_name text,
  team_name text,
  game_uid text,
  slot_number integer,
  status text,
  team_size integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT p.id, p.display_name, p.team_name, p.game_uid, p.slot_number, p.status, p.team_size
  FROM public.tournament_participants AS p
  WHERE p.tournament_id = p_tournament_id
    AND p.status IN ('registered', 'confirmed')
    AND EXISTS (
      SELECT 1 FROM public.tournaments AS t
      WHERE t.id = p_tournament_id
        AND (public.is_admin_aal2() OR (t.is_hidden = false AND t.deleted_at IS NULL))
    )
  ORDER BY p.slot_number ASC NULLS LAST, p.created_at ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_public_tournament_roster_v2(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_public_tournament_roster_v2(uuid) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
