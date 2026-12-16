BEGIN;

ALTER TABLE public.player_profiles
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS ban_reason text,
  ADD COLUMN IF NOT EXISTS ban_until timestamptz,
  ADD COLUMN IF NOT EXISTS banned_at timestamptz,
  ADD COLUMN IF NOT EXISTS banned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.player_profiles'::regclass
      AND conname = 'player_profiles_account_status_check'
  ) THEN
    ALTER TABLE public.player_profiles
      ADD CONSTRAINT player_profiles_account_status_check
      CHECK (account_status IN ('active', 'banned'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.player_account_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  admin_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action_type text NOT NULL CHECK (action_type IN ('referral_credit', 'referral_debit', 'ban', 'unban')),
  amount_paisa bigint,
  previous_referral_balance_paisa bigint,
  new_referral_balance_paisa bigint,
  reason text NOT NULL,
  idempotency_key text UNIQUE,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS player_account_audit_player_created_idx
  ON public.player_account_audit(player_user_id, created_at DESC);

ALTER TABLE public.player_account_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_account_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.player_account_audit TO authenticated;

DROP POLICY IF EXISTS player_account_audit_admin_read ON public.player_account_audit;
CREATE POLICY player_account_audit_admin_read
  ON public.player_account_audit
  FOR SELECT TO authenticated
  USING (public.is_admin_aal2());

CREATE OR REPLACE FUNCTION public.is_player_account_active(p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN p_user_id IS NULL
      OR (p_user_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin_aal2())
    THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.player_profiles AS profile
      WHERE profile.user_id = p_user_id
        AND (
          profile.account_status = 'active'
          OR (
            profile.account_status = 'banned'
            AND profile.ban_until IS NOT NULL
            AND profile.ban_until <= now()
          )
        )
    )
  END;
$function$;

REVOKE ALL ON FUNCTION public.is_player_account_active(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_player_account_active(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.assert_current_player_account_active()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT public.is_player_account_active(v_user_id) THEN
    RAISE EXCEPTION 'Your account is suspended. Contact support for assistance.';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.assert_current_player_account_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_current_player_account_active() TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_banned_player_mutations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_row_user_id uuid;
  v_actor_id uuid := auth.uid();
BEGIN
  IF v_actor_id IS NULL OR public.is_admin_aal2() THEN
    RETURN NEW;
  END IF;

  v_row_user_id := nullif(to_jsonb(NEW)->>'user_id', '')::uuid;
  IF v_row_user_id = v_actor_id
     AND NOT public.is_player_account_active(v_actor_id) THEN
    RAISE EXCEPTION 'Your account is suspended. Contact support for assistance.';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_banned_player_mutations() FROM PUBLIC, anon, authenticated;

DO $triggers$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'player_profiles',
    'wallet_accounts',
    'wallet_transactions',
    'wallet_deposit_requests',
    'wallet_withdrawal_requests',
    'tournament_participants',
    'tournament_payments',
    'player_push_tokens',
    'user_presence'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS guard_banned_player_write ON public.%I', v_table);
    EXECUTE format(
      'CREATE TRIGGER guard_banned_player_write BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_banned_player_mutations()',
      v_table
    );
  END LOOP;
END;
$triggers$;

CREATE OR REPLACE FUNCTION public.admin_adjust_player_referral_balance(
  p_user_id uuid,
  p_amount_paisa bigint,
  p_reason text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_before bigint;
  v_after bigint;
  v_transaction_id uuid;
  v_direction text;
  v_action text;
BEGIN
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Elevated administrator access required';
  END IF;
  IF p_user_id IS NULL OR p_amount_paisa IS NULL OR p_amount_paisa = 0
     OR abs(p_amount_paisa) > 10000000 THEN
    RAISE EXCEPTION 'Enter a non-zero adjustment up to ৳100,000';
  END IF;
  IF length(trim(coalesce(p_reason, ''))) < 5 OR length(trim(p_reason)) > 500 THEN
    RAISE EXCEPTION 'A reason between 5 and 500 characters is required';
  END IF;
  IF length(trim(coalesce(p_idempotency_key, ''))) < 12
     OR length(p_idempotency_key) > 160 THEN
    RAISE EXCEPTION 'A valid adjustment request key is required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.player_profiles WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'Player account not found';
  END IF;

  INSERT INTO public.wallet_accounts(user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT referral_balance_paisa INTO v_before
  FROM public.wallet_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  v_after := v_before + p_amount_paisa;
  IF v_after < 0 THEN
    RAISE EXCEPTION 'Referral balance cannot become negative';
  END IF;

  v_direction := CASE WHEN p_amount_paisa > 0 THEN 'credit' ELSE 'debit' END;
  v_action := CASE WHEN p_amount_paisa > 0 THEN 'referral_credit' ELSE 'referral_debit' END;

  INSERT INTO public.wallet_transactions(
    user_id, transaction_type, direction, amount_paisa, status,
    idempotency_key, description, metadata, balance_bucket
  )
  VALUES (
    p_user_id, 'admin_adjustment', v_direction, abs(p_amount_paisa), 'completed',
    p_idempotency_key, 'Admin referral balance adjustment',
    jsonb_build_object('reason', trim(p_reason), 'admin_user_id', auth.uid()),
    'referral'
  )
  ON CONFLICT (user_id, idempotency_key) DO NOTHING
  RETURNING id INTO v_transaction_id;

  IF v_transaction_id IS NULL THEN
    RETURN jsonb_build_object('status', 'already_applied');
  END IF;

  UPDATE public.wallet_accounts
  SET referral_balance_paisa = v_after,
      balance_paisa = balance_paisa + p_amount_paisa,
      updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.player_account_audit(
    player_user_id, admin_user_id, action_type, amount_paisa,
    previous_referral_balance_paisa, new_referral_balance_paisa,
    reason, idempotency_key, metadata
  )
  VALUES (
    p_user_id, auth.uid(), v_action, p_amount_paisa,
    v_before, v_after, trim(p_reason), p_idempotency_key,
    jsonb_build_object('wallet_transaction_id', v_transaction_id)
  );

  RETURN jsonb_build_object(
    'status', 'applied',
    'previous_balance_paisa', v_before,
    'new_balance_paisa', v_after,
    'transaction_id', v_transaction_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_adjust_player_referral_balance(uuid, bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_player_referral_balance(uuid, bigint, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_player_ban(
  p_user_id uuid,
  p_banned boolean,
  p_reason text,
  p_ban_until timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_old_status text;
  v_reason text := trim(coalesce(p_reason, ''));
BEGIN
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Elevated administrator access required';
  END IF;
  IF p_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.player_profiles WHERE user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Player account not found';
  END IF;
  IF p_banned AND length(v_reason) < 5 THEN
    RAISE EXCEPTION 'A ban reason of at least 5 characters is required';
  END IF;
  IF length(v_reason) > 500 THEN
    RAISE EXCEPTION 'Reason cannot exceed 500 characters';
  END IF;
  IF p_banned AND p_ban_until IS NOT NULL AND p_ban_until <= now() THEN
    RAISE EXCEPTION 'Ban expiry must be in the future';
  END IF;

  SELECT account_status INTO v_old_status
  FROM public.player_profiles
  WHERE user_id = p_user_id
  FOR UPDATE;

  UPDATE public.player_profiles
  SET account_status = CASE WHEN p_banned THEN 'banned' ELSE 'active' END,
      ban_reason = CASE WHEN p_banned THEN v_reason ELSE NULL END,
      ban_until = CASE WHEN p_banned THEN p_ban_until ELSE NULL END,
      banned_at = CASE WHEN p_banned THEN now() ELSE NULL END,
      banned_by = CASE WHEN p_banned THEN auth.uid() ELSE NULL END,
      updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.player_account_audit(
    player_user_id, admin_user_id, action_type, reason, metadata
  )
  VALUES (
    p_user_id, auth.uid(), CASE WHEN p_banned THEN 'ban' ELSE 'unban' END,
    CASE WHEN v_reason = '' THEN CASE WHEN p_banned THEN 'Account banned' ELSE 'Account unbanned' END ELSE v_reason END,
    jsonb_build_object(
      'previous_status', v_old_status,
      'ban_until', CASE WHEN p_banned THEN p_ban_until ELSE NULL END
    )
  );

  RETURN jsonb_build_object(
    'status', CASE WHEN p_banned THEN 'banned' ELSE 'active' END,
    'ban_until', CASE WHEN p_banned THEN p_ban_until ELSE NULL END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_set_player_ban(uuid, boolean, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_player_ban(uuid, boolean, text, timestamptz) TO authenticated;

-- Explicit checks protect the critical player RPC paths. Table triggers above
-- provide defense in depth for direct writes and future RPCs touching these rows.
CREATE OR REPLACE FUNCTION public.register_for_tournament(
  p_tournament_id uuid, p_display_name text, p_team_name text DEFAULT NULL, p_game_uid text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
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
  IF (v_tournament.status = 'ended' AND (v_tournament.end_at IS NULL OR v_tournament.end_at <= now()))
     OR (v_tournament.end_at IS NOT NULL AND v_tournament.end_at <= now())
     OR (v_tournament.status = 'upcoming' AND v_tournament.start_at <= now()) THEN
    RAISE EXCEPTION 'Registration is not open';
  END IF;

  v_count := public.resequence_tournament_participants(p_tournament_id);
  IF v_count >= v_tournament.slots THEN RAISE EXCEPTION 'Tournament is full'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.tournament_participants
    WHERE tournament_id = p_tournament_id AND user_id = v_user_id
      AND status IN ('registered', 'confirmed')
  ) THEN RAISE EXCEPTION 'You are already registered for this tournament'; END IF;

  v_amount := round(v_tournament.entry_fee * 100)::bigint;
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
    tournament_id, user_id, display_name, team_name, game_uid, slot_number, status
  ) VALUES (
    p_tournament_id, v_user_id, trim(p_display_name),
    nullif(trim(coalesce(p_team_name, '')), ''),
    nullif(trim(coalesce(p_game_uid, '')), ''), v_count + 1, 'confirmed'
  ) RETURNING id INTO v_participant_id;

  IF v_amount > 0 THEN
    INSERT INTO public.wallet_transactions(
      user_id, transaction_type, direction, amount_paisa, status,
      reference_id, idempotency_key, description, balance_bucket, metadata
    ) VALUES (
      v_user_id, 'entry_fee', 'debit', v_amount, 'completed',
      v_participant_id, 'entry-fee:' || v_participant_id::text,
      'Tournament entry fee', v_bucket,
      jsonb_build_object('deposit_used_paisa', v_deposit_used,
        'referral_used_paisa', v_referral_used, 'winning_used_paisa', v_winning_used)
    );
  END IF;
  PERFORM public.resequence_tournament_participants(p_tournament_id);
  RETURN v_participant_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_direct_tournament_payment(
  p_tournament_id uuid, p_display_name text, p_team_name text DEFAULT NULL,
  p_game_uid text DEFAULT NULL, p_payment_method text DEFAULT NULL,
  p_sender_number text DEFAULT NULL, p_transaction_reference text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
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
  IF v_tournament.status <> 'upcoming' OR v_tournament.start_at <= now() THEN RAISE EXCEPTION 'Registration is not open'; END IF;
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

CREATE OR REPLACE FUNCTION public.submit_wallet_deposit(
  p_amount_paisa bigint, p_payment_method text, p_sender_number text, p_transaction_reference text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_request_id uuid;
  v_transaction_id uuid;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  PERFORM public.assert_current_player_account_active();
  IF p_amount_paisa <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero'; END IF;
  IF p_payment_method NOT IN ('bKash','Nagad','Rocket') THEN RAISE EXCEPTION 'Unsupported payment method'; END IF;
  IF length(trim(p_sender_number)) < 8 OR length(trim(p_transaction_reference)) < 4 THEN
    RAISE EXCEPTION 'Sender number and transaction reference are required';
  END IF;
  INSERT INTO public.wallet_deposit_requests(user_id, amount_paisa, payment_method, sender_number, transaction_reference)
  VALUES (v_user_id, p_amount_paisa, p_payment_method, trim(p_sender_number), trim(p_transaction_reference))
  RETURNING id INTO v_request_id;
  INSERT INTO public.wallet_transactions(user_id, transaction_type, direction, amount_paisa, status, reference_id, idempotency_key, description)
  VALUES (v_user_id, 'deposit', 'credit', p_amount_paisa, 'pending', v_request_id,
    'deposit-request:' || v_request_id::text, 'Wallet deposit awaiting admin verification')
  RETURNING id INTO v_transaction_id;
  UPDATE public.wallet_deposit_requests SET transaction_id = v_transaction_id WHERE id = v_request_id;
  RETURN v_request_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.request_wallet_withdrawal(
  p_amount_paisa bigint, p_payment_method text, p_recipient_number text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_request_id uuid := gen_random_uuid();
  v_transaction_id uuid := gen_random_uuid();
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  PERFORM public.assert_current_player_account_active();
  IF p_amount_paisa < 10000 THEN RAISE EXCEPTION 'Minimum withdrawal is ৳100'; END IF;
  IF p_payment_method NOT IN ('bKash','Nagad','Rocket') THEN RAISE EXCEPTION 'Unsupported payment method'; END IF;
  IF length(trim(coalesce(p_recipient_number,''))) < 8 THEN RAISE EXCEPTION 'Valid recipient number is required'; END IF;
  INSERT INTO public.wallet_accounts(user_id) VALUES (v_user_id) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.wallet_accounts
  SET winning_balance_paisa = winning_balance_paisa - p_amount_paisa,
      balance_paisa = balance_paisa - p_amount_paisa, updated_at = now()
  WHERE user_id = v_user_id AND winning_balance_paisa >= p_amount_paisa;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient withdrawable tournament winnings'; END IF;
  INSERT INTO public.wallet_transactions(
    id, user_id, transaction_type, direction, amount_paisa, status,
    reference_id, idempotency_key, description, metadata, balance_bucket
  ) VALUES (
    v_transaction_id, v_user_id, 'withdrawal', 'debit', p_amount_paisa, 'pending',
    v_request_id, 'withdrawal:' || v_request_id::text,
    'Tournament winnings withdrawal awaiting admin review',
    jsonb_build_object('withdrawal_source','winning'), 'winning'
  );
  INSERT INTO public.wallet_withdrawal_requests(
    id, user_id, amount_paisa, payment_method, recipient_number, status, transaction_id
  ) VALUES (
    v_request_id, v_user_id, p_amount_paisa, p_payment_method,
    trim(p_recipient_number), 'pending', v_transaction_id
  );
  RETURN v_request_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_my_push_token(p_token text, p_platform text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  PERFORM public.assert_current_player_account_active();
  IF p_token IS NULL OR length(p_token) < 20 OR length(p_token) > 512 THEN RAISE EXCEPTION 'Invalid push token'; END IF;
  IF p_platform NOT IN ('android','ios') THEN RAISE EXCEPTION 'Unsupported platform'; END IF;
  INSERT INTO public.player_push_tokens(user_id, expo_push_token, platform, updated_at)
  VALUES (v_user_id, p_token, p_platform, now())
  ON CONFLICT (expo_push_token) DO UPDATE
    SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now();
END;
$function$;


CREATE OR REPLACE FUNCTION public.touch_my_presence(p_platform text DEFAULT 'unknown')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN RETURN; END IF;
  PERFORM public.assert_current_player_account_active();
  INSERT INTO public.user_presence(user_id,last_seen_at,platform)
  VALUES (v_user_id,now(),CASE WHEN p_platform IN ('android','ios','web') THEN p_platform ELSE 'unknown' END)
  ON CONFLICT (user_id) DO UPDATE SET last_seen_at = now(), platform = EXCLUDED.platform;
END;
$function$;

NOTIFY pgrst, 'reload schema';
COMMIT;