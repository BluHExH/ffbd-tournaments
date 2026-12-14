-- Separate deposit, tournament-winning and referral reward balances.
-- Referral rewards are intentionally non-withdrawable and are kept in their
-- own balance bucket. All balance mutations remain server-side and atomic.
BEGIN;

ALTER TABLE public.wallet_accounts
  ADD COLUMN IF NOT EXISTS deposit_balance_paisa bigint NOT NULL DEFAULT 0 CHECK (deposit_balance_paisa >= 0),
  ADD COLUMN IF NOT EXISTS winning_balance_paisa bigint NOT NULL DEFAULT 0 CHECK (winning_balance_paisa >= 0),
  ADD COLUMN IF NOT EXISTS referral_balance_paisa bigint NOT NULL DEFAULT 0 CHECK (referral_balance_paisa >= 0);

ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS balance_bucket text NOT NULL DEFAULT 'deposit';

ALTER TABLE public.wallet_transactions
  DROP CONSTRAINT IF EXISTS wallet_transactions_transaction_type_check,
  ADD CONSTRAINT wallet_transactions_transaction_type_check
    CHECK (transaction_type IN ('deposit','withdrawal','withdrawal_refund','entry_fee','prize','admin_adjustment','referral_reward'));

ALTER TABLE public.wallet_transactions
  ADD CONSTRAINT wallet_transactions_balance_bucket_check
  CHECK (balance_bucket IN ('deposit','winning','referral','mixed'));

-- Conservatively classify historical withdrawable funds. Any historical
-- withdrawals and entry fees reduce the winning bucket first; the remainder
-- stays non-withdrawable. This never creates more withdrawable money than
-- verified prize credits support.
WITH ledger AS (
  SELECT
    user_id,
    COALESCE(sum(amount_paisa) FILTER (
      WHERE transaction_type = 'prize' AND direction = 'credit' AND status = 'completed'
    ), 0) AS prize_credits,
    COALESCE(sum(amount_paisa) FILTER (
      WHERE transaction_type = 'withdrawal' AND direction = 'debit'
    ), 0) AS withdrawal_debits,
    COALESCE(sum(amount_paisa) FILTER (
      WHERE transaction_type = 'entry_fee' AND direction = 'debit' AND status = 'completed'
    ), 0) AS entry_fee_debits
  FROM public.wallet_transactions
  GROUP BY user_id
),
classified AS (
  SELECT
    a.user_id,
    a.balance_paisa,
    LEAST(
      a.balance_paisa,
      GREATEST(0, COALESCE(l.prize_credits, 0)
        - COALESCE(l.withdrawal_debits, 0)
        - COALESCE(l.entry_fee_debits, 0))
    ) AS winning_paisa
  FROM public.wallet_accounts a
  LEFT JOIN ledger l ON l.user_id = a.user_id
)
UPDATE public.wallet_accounts a
SET winning_balance_paisa = c.winning_paisa,
    deposit_balance_paisa = c.balance_paisa - c.winning_paisa,
    referral_balance_paisa = 0,
    updated_at = now()
FROM classified c
WHERE c.user_id = a.user_id;

UPDATE public.wallet_transactions
SET balance_bucket = CASE
  WHEN transaction_type IN ('prize','withdrawal') THEN 'winning'
  WHEN transaction_type = 'withdrawal_refund' THEN 'deposit'
  WHEN transaction_type = 'entry_fee' THEN 'mixed'
  ELSE 'deposit'
END;

ALTER TABLE public.wallet_accounts
  ADD CONSTRAINT wallet_accounts_balance_buckets_sum_check
  CHECK (balance_paisa = deposit_balance_paisa + winning_balance_paisa + referral_balance_paisa);

CREATE INDEX IF NOT EXISTS wallet_transactions_user_bucket_created_idx
  ON public.wallet_transactions(user_id, balance_bucket, created_at DESC);

-- Each player receives an immutable referral code.
ALTER TABLE public.player_profiles
  ADD COLUMN IF NOT EXISTS referral_code text,
  ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

UPDATE public.player_profiles
SET referral_code = upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 10))
WHERE referral_code IS NULL OR btrim(referral_code) = '';

ALTER TABLE public.player_profiles
  ALTER COLUMN referral_code SET DEFAULT upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 10)),
  ALTER COLUMN referral_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS player_profiles_referral_code_unique
  ON public.player_profiles(referral_code);

CREATE INDEX IF NOT EXISTS player_profiles_referred_by_idx
  ON public.player_profiles(referred_by)
  WHERE referred_by IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.referral_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inviter_user_id uuid NOT NULL,
  referred_user_id uuid NOT NULL,
  referral_code text NOT NULL,
  reward_paisa bigint NOT NULL CHECK (reward_paisa >= 0),
  transaction_id uuid REFERENCES public.wallet_transactions(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referral_rewards_one_per_referred_user UNIQUE (referred_user_id)
);

CREATE INDEX IF NOT EXISTS referral_rewards_inviter_created_idx
  ON public.referral_rewards(inviter_user_id, created_at DESC);

ALTER TABLE public.referral_rewards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS referral_rewards_inviter_read ON public.referral_rewards;
CREATE POLICY referral_rewards_inviter_read ON public.referral_rewards
  FOR SELECT TO authenticated
  USING (inviter_user_id = (SELECT auth.uid()) OR public.is_admin_aal2());

REVOKE ALL ON public.referral_rewards FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.referral_rewards TO authenticated;

-- Prevent clients from changing referral attribution or inserting their own
-- referral codes. Profile rows are created by the trusted auth trigger.
REVOKE INSERT, UPDATE ON public.player_profiles FROM PUBLIC, anon, authenticated;
GRANT UPDATE (username, avatar_url, game_uid, updated_at)
  ON public.player_profiles TO authenticated;

INSERT INTO public.website_settings(key, value, description)
VALUES ('referral_reward_bdt', '10', 'Reward in BDT credited for each successful referred signup. Referral rewards are not withdrawable.')
ON CONFLICT (key) DO NOTHING;

-- Public validation reveals only whether a code exists; it never exposes the
-- inviter identity or profile details.
CREATE OR REPLACE FUNCTION public.is_valid_referral_code(p_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.player_profiles
    WHERE upper(referral_code) = upper(trim(coalesce(p_code, '')))
      AND length(trim(coalesce(p_code, ''))) BETWEEN 4 AND 32
  );
$function$;

REVOKE ALL ON FUNCTION public.is_valid_referral_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_valid_referral_code(text) TO anon, authenticated;

-- Attribute a signup once and credit the inviter's non-withdrawable referral
-- bucket using the reward amount captured at the moment of signup.
CREATE OR REPLACE FUNCTION public.create_player_profile_for_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_username text;
  v_phone text;
  v_referral_code text;
  v_inviter_id uuid;
  v_reward_bdt numeric := 10;
  v_reward_paisa bigint := 0;
  v_reward_id uuid;
  v_transaction_id uuid;
BEGIN
  v_username := nullif(trim(coalesce(new.raw_user_meta_data ->> 'username', '')), '');
  v_phone := nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone_number', '')), '');
  v_referral_code := upper(trim(coalesce(new.raw_user_meta_data ->> 'referral_code', '')));

  IF v_username IS NULL THEN
    v_username := 'Player' || upper(substr(replace(new.id::text, '-', ''), 1, 8));
  END IF;

  INSERT INTO public.player_profiles(user_id, username)
  VALUES (new.id, v_username)
  ON CONFLICT (user_id) DO UPDATE
    SET username = excluded.username,
        updated_at = now();

  IF v_phone IS NOT NULL THEN
    INSERT INTO public.player_private_profiles(user_id, phone_number)
    VALUES (new.id, v_phone)
    ON CONFLICT (user_id) DO UPDATE
      SET phone_number = excluded.phone_number,
          updated_at = now();
  END IF;

  IF v_referral_code <> '' THEN
    SELECT user_id INTO v_inviter_id
    FROM public.player_profiles
    WHERE upper(referral_code) = v_referral_code
      AND user_id <> new.id
    LIMIT 1;

    IF v_inviter_id IS NOT NULL THEN
      UPDATE public.player_profiles
      SET referred_by = v_inviter_id,
          updated_at = now()
      WHERE user_id = new.id
        AND referred_by IS NULL;

      BEGIN
        SELECT value::numeric INTO v_reward_bdt
        FROM public.website_settings
        WHERE key = 'referral_reward_bdt';
      EXCEPTION WHEN OTHERS THEN
        v_reward_bdt := 10;
      END;

      v_reward_bdt := COALESCE(v_reward_bdt, 10);
      IF v_reward_bdt < 0 OR v_reward_bdt > 100000 THEN
        RAISE EXCEPTION 'Referral reward setting must be between ৳0 and ৳100000';
      END IF;
      v_reward_paisa := round(v_reward_bdt * 100)::bigint;

      INSERT INTO public.referral_rewards(
        inviter_user_id, referred_user_id, referral_code, reward_paisa
      )
      VALUES (v_inviter_id, new.id, v_referral_code, v_reward_paisa)
      ON CONFLICT (referred_user_id) DO NOTHING
      RETURNING id INTO v_reward_id;

      -- Count every successful attributed signup, even if the admin has set
      -- the current reward to zero. Credit money only when the amount is > 0.
      IF v_reward_id IS NOT NULL AND v_reward_paisa > 0 THEN
        INSERT INTO public.wallet_accounts(user_id)
        VALUES (v_inviter_id)
        ON CONFLICT (user_id) DO NOTHING;

        INSERT INTO public.wallet_transactions(
          user_id, transaction_type, direction, amount_paisa, status,
          reference_id, idempotency_key, description, metadata, balance_bucket
        )
        VALUES (
          v_inviter_id, 'referral_reward', 'credit', v_reward_paisa, 'completed',
          v_reward_id, 'referral-reward:' || new.id::text,
          'Referral reward for a successful signup',
          jsonb_build_object('referred_user_id', new.id, 'referral_code', v_referral_code, 'reward_bdt', v_reward_bdt),
          'referral'
        )
        ON CONFLICT (user_id, idempotency_key) DO NOTHING
        RETURNING id INTO v_transaction_id;

        IF v_transaction_id IS NOT NULL THEN
          UPDATE public.wallet_accounts
          SET referral_balance_paisa = referral_balance_paisa + v_reward_paisa,
              balance_paisa = balance_paisa + v_reward_paisa,
              updated_at = now()
          WHERE user_id = v_inviter_id;

          UPDATE public.referral_rewards
          SET transaction_id = v_transaction_id
          WHERE id = v_reward_id;
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN new;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_player_profile_for_new_user() FROM PUBLIC;

-- Deposits credit only the deposit bucket.
CREATE OR REPLACE FUNCTION public.admin_review_wallet_deposit(
  p_request_id uuid,
  p_approve boolean,
  p_note text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.wallet_deposit_requests%ROWTYPE;
BEGIN
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Elevated administrator access required';
  END IF;

  SELECT * INTO v_request
  FROM public.wallet_deposit_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Deposit request not found'; END IF;
  IF v_request.status <> 'pending' THEN RAISE EXCEPTION 'Deposit request has already been reviewed'; END IF;

  IF p_approve THEN
    INSERT INTO public.wallet_accounts(user_id)
    VALUES (v_request.user_id)
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE public.wallet_accounts
    SET deposit_balance_paisa = deposit_balance_paisa + v_request.amount_paisa,
        balance_paisa = balance_paisa + v_request.amount_paisa,
        updated_at = now()
    WHERE user_id = v_request.user_id;

    UPDATE public.wallet_transactions
    SET status = 'completed', description = 'Deposit approved by admin', balance_bucket = 'deposit'
    WHERE id = v_request.transaction_id AND status = 'pending';
    IF NOT FOUND THEN RAISE EXCEPTION 'Pending deposit ledger entry not found'; END IF;

    UPDATE public.wallet_deposit_requests
    SET status = 'approved', admin_note = p_note,
        reviewed_by = auth.uid(), reviewed_at = now()
    WHERE id = p_request_id;
  ELSE
    UPDATE public.wallet_transactions
    SET status = 'rejected', description = 'Deposit rejected by admin'
    WHERE id = v_request.transaction_id AND status = 'pending';

    UPDATE public.wallet_deposit_requests
    SET status = 'rejected', admin_note = p_note,
        reviewed_by = auth.uid(), reviewed_at = now()
    WHERE id = p_request_id;
  END IF;
END;
$function$;

-- Only verified tournament winnings can be withdrawn. Deposit and referral
-- balances are never considered by this function.
CREATE OR REPLACE FUNCTION public.request_wallet_withdrawal(
  p_amount_paisa bigint,
  p_payment_method text,
  p_recipient_number text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_request_id uuid := gen_random_uuid();
  v_transaction_id uuid := gen_random_uuid();
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_amount_paisa < 10000 THEN RAISE EXCEPTION 'Minimum withdrawal is ৳100'; END IF;
  IF p_payment_method NOT IN ('bKash','Nagad','Rocket') THEN RAISE EXCEPTION 'Unsupported payment method'; END IF;
  IF length(trim(coalesce(p_recipient_number,''))) < 8 THEN RAISE EXCEPTION 'Valid recipient number is required'; END IF;

  INSERT INTO public.wallet_accounts(user_id)
  VALUES (v_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.wallet_accounts
  SET winning_balance_paisa = winning_balance_paisa - p_amount_paisa,
      balance_paisa = balance_paisa - p_amount_paisa,
      updated_at = now()
  WHERE user_id = v_user_id
    AND winning_balance_paisa >= p_amount_paisa;

  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient withdrawable tournament winnings'; END IF;

  INSERT INTO public.wallet_transactions(
    id, user_id, transaction_type, direction, amount_paisa, status,
    reference_id, idempotency_key, description, metadata, balance_bucket
  )
  VALUES (
    v_transaction_id, v_user_id, 'withdrawal', 'debit', p_amount_paisa,
    'pending', v_request_id, 'withdrawal:' || v_request_id::text,
    'Tournament winnings withdrawal awaiting admin review',
    jsonb_build_object('withdrawal_source','winning'), 'winning'
  );

  INSERT INTO public.wallet_withdrawal_requests(
    id, user_id, amount_paisa, payment_method, recipient_number, status, transaction_id
  )
  VALUES (
    v_request_id, v_user_id, p_amount_paisa, p_payment_method,
    trim(p_recipient_number), 'pending', v_transaction_id
  );

  RETURN v_request_id;
END;
$function$;

-- Rejected withdrawals return to the winning bucket only.
CREATE OR REPLACE FUNCTION public.admin_review_wallet_withdrawal(
  p_request_id uuid,
  p_approve boolean,
  p_note text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.wallet_withdrawal_requests%ROWTYPE;
  v_refund_transaction_id uuid;
  v_refund_bucket text := 'deposit';
BEGIN
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Elevated administrator access required';
  END IF;

  SELECT * INTO v_request
  FROM public.wallet_withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Withdrawal request not found'; END IF;
  IF v_request.status <> 'pending' THEN RAISE EXCEPTION 'Withdrawal request has already been reviewed'; END IF;

  IF p_approve THEN
    UPDATE public.wallet_transactions
    SET status = 'completed', description = 'Tournament winnings withdrawal approved'
    WHERE id = v_request.transaction_id AND status = 'pending';
    IF NOT FOUND THEN RAISE EXCEPTION 'Pending withdrawal ledger entry not found'; END IF;

    UPDATE public.wallet_withdrawal_requests
    SET status = 'approved', admin_note = p_note,
        reviewed_by = auth.uid(), reviewed_at = now()
    WHERE id = p_request_id;
  ELSE
    UPDATE public.wallet_transactions
    SET status = 'rejected', description = 'Withdrawal rejected; tournament winnings returned'
    WHERE id = v_request.transaction_id AND status = 'pending';
    IF NOT FOUND THEN RAISE EXCEPTION 'Pending withdrawal ledger entry not found'; END IF;

    SELECT CASE
      WHEN metadata->>'withdrawal_source' = 'winning' THEN 'winning'
      ELSE 'deposit'
    END
    INTO v_refund_bucket
    FROM public.wallet_transactions
    WHERE id = v_request.transaction_id;

    INSERT INTO public.wallet_transactions(
      user_id, transaction_type, direction, amount_paisa, status,
      reference_id, idempotency_key, description, metadata, balance_bucket
    )
    VALUES (
      v_request.user_id, 'withdrawal_refund', 'credit', v_request.amount_paisa,
      'completed', p_request_id, 'withdrawal-refund:' || p_request_id::text,
      'Rejected withdrawal refunded to its original wallet bucket',
      jsonb_build_object('withdrawal_source',v_refund_bucket), v_refund_bucket
    )
    ON CONFLICT (user_id, idempotency_key) DO NOTHING
    RETURNING id INTO v_refund_transaction_id;

    IF v_refund_transaction_id IS NOT NULL THEN
      UPDATE public.wallet_accounts
      SET deposit_balance_paisa = deposit_balance_paisa
            + CASE WHEN v_refund_bucket = 'deposit' THEN v_request.amount_paisa ELSE 0 END,
          winning_balance_paisa = winning_balance_paisa
            + CASE WHEN v_refund_bucket = 'winning' THEN v_request.amount_paisa ELSE 0 END,
          balance_paisa = balance_paisa + v_request.amount_paisa,
          updated_at = now()
      WHERE user_id = v_request.user_id;
    END IF;

    UPDATE public.wallet_withdrawal_requests
    SET status = 'rejected', admin_note = p_note,
        reviewed_by = auth.uid(), reviewed_at = now()
    WHERE id = p_request_id;
  END IF;
END;
$function$;

-- Tournament entry fees consume deposit funds first, then winnings. Referral
-- rewards remain untouched and cannot be spent or withdrawn.
CREATE OR REPLACE FUNCTION public.register_for_tournament(
  p_tournament_id uuid,
  p_display_name text,
  p_team_name text DEFAULT NULL,
  p_game_uid text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_tournament public.tournaments%ROWTYPE;
  v_participant_id uuid;
  v_balance bigint;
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
  IF length(trim(coalesce(p_display_name, ''))) < 2 THEN RAISE EXCEPTION 'Player name is required'; END IF;

  SELECT * INTO v_tournament
  FROM public.tournaments
  WHERE id = p_tournament_id
    AND is_hidden = false
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;
  IF v_tournament.status <> 'upcoming' OR v_tournament.start_at <= now() THEN
    RAISE EXCEPTION 'Registration is not open';
  END IF;

  v_count := public.resequence_tournament_participants(p_tournament_id);
  IF v_count >= v_tournament.slots THEN RAISE EXCEPTION 'Tournament is full'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.tournament_participants
    WHERE tournament_id = p_tournament_id
      AND user_id = v_user_id
      AND status IN ('registered', 'confirmed')
  ) THEN
    RAISE EXCEPTION 'You are already registered for this tournament';
  END IF;

  v_amount := round(v_tournament.entry_fee * 100)::bigint;

  IF v_amount > 0 THEN
    INSERT INTO public.wallet_accounts(user_id)
    VALUES (v_user_id)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT deposit_balance_paisa, referral_balance_paisa, winning_balance_paisa
    INTO v_deposit, v_referral, v_winning
    FROM public.wallet_accounts
    WHERE user_id = v_user_id
    FOR UPDATE;

    IF COALESCE(v_deposit, 0) + COALESCE(v_referral, 0) + COALESCE(v_winning, 0) < v_amount THEN
      RAISE EXCEPTION 'Insufficient spendable balance. Add money or earn tournament winnings first.';
    END IF;

    v_deposit_used := LEAST(COALESCE(v_deposit, 0), v_amount);
    v_referral_used := LEAST(COALESCE(v_referral, 0), v_amount - v_deposit_used);
    v_winning_used := v_amount - v_deposit_used - v_referral_used;
    v_bucket := CASE
      WHEN (CASE WHEN v_deposit_used > 0 THEN 1 ELSE 0 END + CASE WHEN v_referral_used > 0 THEN 1 ELSE 0 END + CASE WHEN v_winning_used > 0 THEN 1 ELSE 0 END) > 1 THEN 'mixed'
      WHEN v_winning_used > 0 THEN 'winning'
      WHEN v_referral_used > 0 THEN 'referral'
      ELSE 'deposit'
    END;

    UPDATE public.wallet_accounts
    SET deposit_balance_paisa = deposit_balance_paisa - v_deposit_used,
        referral_balance_paisa = referral_balance_paisa - v_referral_used,
        winning_balance_paisa = winning_balance_paisa - v_winning_used,
        balance_paisa = balance_paisa - v_amount,
        updated_at = now()
    WHERE user_id = v_user_id;
  ELSE
    v_bucket := 'deposit';
  END IF;

  INSERT INTO public.tournament_participants(
    tournament_id, user_id, display_name, team_name, game_uid, slot_number, status
  )
  VALUES (
    p_tournament_id, v_user_id, trim(p_display_name),
    nullif(trim(coalesce(p_team_name, '')), ''),
    nullif(trim(coalesce(p_game_uid, '')), ''),
    v_count + 1, 'confirmed'
  )
  RETURNING id INTO v_participant_id;

  IF v_amount > 0 THEN
    INSERT INTO public.wallet_transactions(
      user_id, transaction_type, direction, amount_paisa, status,
      reference_id, idempotency_key, description, balance_bucket
    )
    VALUES (
      v_user_id, 'entry_fee', 'debit', v_amount, 'completed',
      v_participant_id, 'entry-fee:' || v_participant_id::text,
      'Tournament entry fee', v_bucket,
      jsonb_build_object(
        'deposit_used_paisa', v_deposit_used,
        'referral_used_paisa', v_referral_used,
        'winning_used_paisa', v_winning_used
      )
    );
  END IF;

  PERFORM public.resequence_tournament_participants(p_tournament_id);
  RETURN v_participant_id;
END;
$function$;

-- Tournament prizes are credited only to the withdrawable winning bucket.
CREATE OR REPLACE FUNCTION public.admin_finalize_tournament_results(
  p_tournament_id uuid,
  p_results jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_item jsonb;
  v_participant public.tournament_participants%ROWTYPE;
  v_result_id uuid;
  v_ledger_id uuid;
  v_rank integer;
  v_kills integer;
  v_points integer;
  v_prize integer;
  v_awarded integer := 0;
  v_rows integer := 0;
  v_seen uuid[] := ARRAY[]::uuid[];
BEGIN
  IF NOT public.is_admin_aal2() THEN RAISE EXCEPTION 'Elevated administrator access required'; END IF;
  IF p_tournament_id IS NULL OR p_results IS NULL
     OR jsonb_typeof(p_results) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_results) = 0 THEN
    RAISE EXCEPTION 'Select a tournament and add at least one result';
  END IF;

  PERFORM 1 FROM public.tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.tournament_results
    WHERE tournament_id = p_tournament_id AND finalized_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Results for this tournament have already been finalized';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_results)
  LOOP
    IF nullif(v_item->>'participant_id','') IS NULL THEN RAISE EXCEPTION 'Every result must be linked to a registered captain'; END IF;
    IF (v_item->>'participant_id')::uuid = ANY(v_seen) THEN RAISE EXCEPTION 'A participant cannot appear more than once'; END IF;
    v_seen := array_append(v_seen, (v_item->>'participant_id')::uuid);

    v_rank := coalesce((v_item->>'rank')::integer, 0);
    v_kills := coalesce((v_item->>'kills')::integer, 0);
    v_points := coalesce((v_item->>'points')::integer, 0);
    v_prize := coalesce((v_item->>'prize_amount')::integer, 0);
    IF v_rank < 1 OR v_kills < 0 OR v_points < 0 OR v_prize < 0 THEN
      RAISE EXCEPTION 'Rank must be positive; kills, points and prize cannot be negative';
    END IF;

    SELECT * INTO v_participant
    FROM public.tournament_participants
    WHERE id = (v_item->>'participant_id')::uuid
      AND tournament_id = p_tournament_id
      AND status IN ('registered','confirmed')
      AND user_id IS NOT NULL
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'A selected captain is not registered, confirmed, or linked to an account'; END IF;

    INSERT INTO public.tournament_results(
      tournament_id, participant_name, team_name, user_id, participant_id,
      rank, kills, points, prize_amount, finalized_at, finalized_by
    )
    VALUES (
      p_tournament_id, v_participant.display_name, v_participant.team_name,
      v_participant.user_id, v_participant.id, v_rank, v_kills, v_points,
      v_prize, now(), auth.uid()
    )
    RETURNING id INTO v_result_id;

    v_rows := v_rows + 1;

    IF v_prize > 0 THEN
      INSERT INTO public.wallet_accounts(user_id)
      VALUES (v_participant.user_id)
      ON CONFLICT (user_id) DO NOTHING;

      INSERT INTO public.wallet_transactions(
        user_id, transaction_type, direction, amount_paisa, status,
        reference_id, idempotency_key, description, metadata, balance_bucket
      )
      VALUES (
        v_participant.user_id, 'prize', 'credit', v_prize::bigint * 100,
        'completed', v_result_id, 'tournament-prize:' || v_result_id::text,
        'Tournament prize · ' || v_participant.display_name || ' · Rank ' || v_rank,
        jsonb_build_object(
          'tournament_id', p_tournament_id,
          'participant_id', v_participant.id,
          'rank', v_rank,
          'prize_bdt', v_prize,
          'recipient_role', 'registered_captain'
        ),
        'winning'
      )
      ON CONFLICT (user_id, idempotency_key) DO NOTHING
      RETURNING id INTO v_ledger_id;

      IF v_ledger_id IS NOT NULL THEN
        UPDATE public.wallet_accounts
        SET winning_balance_paisa = winning_balance_paisa + (v_prize::bigint * 100),
            balance_paisa = balance_paisa + (v_prize::bigint * 100),
            updated_at = now()
        WHERE user_id = v_participant.user_id;
        v_awarded := v_awarded + 1;
      END IF;
      v_ledger_id := NULL;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'tournament_id', p_tournament_id,
    'results_saved', v_rows,
    'wallet_awards', v_awarded,
    'status', 'finalized'
  );
END;
$function$;



-- Refund a cancelled/rejected wallet registration to the same source buckets
-- used for its entry fee. Historical mixed fees without source metadata are
-- conservatively refunded to the non-withdrawable deposit bucket.
CREATE OR REPLACE FUNCTION public.admin_deactivate_tournament_participant(
  p_participant_id uuid,
  p_status text,
  p_note text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_tournament_id uuid;
  v_participant public.tournament_participants%ROWTYPE;
  v_entry_fee_count integer;
  v_entry_fee_amount bigint;
  v_entry_fee_bucket text;
  v_entry_fee_metadata jsonb;
  v_deposit_refund bigint;
  v_referral_refund bigint;
  v_winning_refund bigint;
  v_refund_transaction_id uuid;
BEGIN
  IF NOT public.is_admin_aal2() THEN RAISE EXCEPTION 'Elevated administrator access required'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('rejected', 'cancelled') THEN
    RAISE EXCEPTION 'Only rejected or cancelled status is allowed';
  END IF;

  SELECT tournament_id INTO v_tournament_id
  FROM public.tournament_participants
  WHERE id = p_participant_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Participant not found'; END IF;

  PERFORM 1 FROM public.tournaments WHERE id = v_tournament_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;

  SELECT * INTO v_participant
  FROM public.tournament_participants
  WHERE id = p_participant_id AND tournament_id = v_tournament_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Participant not found'; END IF;
  IF v_participant.status NOT IN ('registered', 'confirmed') THEN
    RAISE EXCEPTION 'Participant is not actively registered';
  END IF;

  IF v_participant.user_id IS NOT NULL THEN
    SELECT count(*)::integer, COALESCE(sum(amount_paisa), 0)::bigint
    INTO v_entry_fee_count, v_entry_fee_amount
    FROM public.wallet_transactions
    WHERE user_id = v_participant.user_id
      AND reference_id = p_participant_id
      AND transaction_type = 'entry_fee'
      AND direction = 'debit'
      AND status = 'completed';

    IF v_entry_fee_count > 1 THEN
      RAISE EXCEPTION 'Multiple entry-fee debits found; manual wallet review required';
    END IF;

    IF v_entry_fee_count = 1 THEN
      SELECT balance_bucket, metadata
      INTO v_entry_fee_bucket, v_entry_fee_metadata
      FROM public.wallet_transactions
      WHERE user_id = v_participant.user_id
        AND reference_id = p_participant_id
        AND transaction_type = 'entry_fee'
        AND direction = 'debit'
        AND status = 'completed'
      LIMIT 1;

      v_deposit_refund := COALESCE(
        (v_entry_fee_metadata->>'deposit_used_paisa')::bigint,
        CASE WHEN v_entry_fee_bucket = 'winning' THEN 0 ELSE v_entry_fee_amount END
      );
      v_deposit_refund := LEAST(v_entry_fee_amount, GREATEST(0, v_deposit_refund));
      v_referral_refund := LEAST(v_entry_fee_amount - v_deposit_refund, GREATEST(0, COALESCE((v_entry_fee_metadata->>'referral_used_paisa')::bigint, 0)));
      v_winning_refund := v_entry_fee_amount - v_deposit_refund - v_referral_refund;

      INSERT INTO public.wallet_transactions(
        user_id, transaction_type, direction, amount_paisa,
        status, reference_id, idempotency_key, description, metadata, balance_bucket
      )
      VALUES (
        v_participant.user_id, 'admin_adjustment', 'credit',
        v_entry_fee_amount, 'completed', p_participant_id,
        'entry-fee-refund:' || p_participant_id::text,
        'Tournament entry fee refund',
        jsonb_build_object(
          'reason', 'tournament_registration_deactivated',
          'participant_id', p_participant_id,
          'admin_note', p_note,
          'deposit_refund_paisa', v_deposit_refund,
          'referral_refund_paisa', v_referral_refund,
          'winning_refund_paisa', v_winning_refund
        ),
        CASE
          WHEN (CASE WHEN v_deposit_refund > 0 THEN 1 ELSE 0 END + CASE WHEN v_referral_refund > 0 THEN 1 ELSE 0 END + CASE WHEN v_winning_refund > 0 THEN 1 ELSE 0 END) > 1 THEN 'mixed'
          WHEN v_winning_refund > 0 THEN 'winning'
          WHEN v_referral_refund > 0 THEN 'referral'
          ELSE 'deposit'
        END
      )
      ON CONFLICT (user_id, idempotency_key) DO NOTHING
      RETURNING id INTO v_refund_transaction_id;

      IF v_refund_transaction_id IS NOT NULL THEN
        INSERT INTO public.wallet_accounts(user_id)
        VALUES (v_participant.user_id)
        ON CONFLICT (user_id) DO NOTHING;

        UPDATE public.wallet_accounts
        SET deposit_balance_paisa = deposit_balance_paisa + v_deposit_refund,
            referral_balance_paisa = referral_balance_paisa + v_referral_refund,
            winning_balance_paisa = winning_balance_paisa + v_winning_refund,
            balance_paisa = balance_paisa + v_entry_fee_amount,
            updated_at = now()
        WHERE user_id = v_participant.user_id;
      END IF;
    END IF;
  END IF;

  UPDATE public.tournament_participants
  SET status = p_status
  WHERE id = p_participant_id;

  UPDATE public.tournament_payments
  SET status = 'rejected', note = coalesce(p_note, note)
  WHERE participant_id = p_participant_id AND status = 'pending';

  PERFORM public.resequence_tournament_participants(v_tournament_id);
END;
$function$;

-- Enforce hidden/deleted/start-time rules in direct-payment registration too.
CREATE OR REPLACE FUNCTION public.submit_direct_tournament_payment(
  p_tournament_id uuid,
  p_display_name text,
  p_team_name text,
  p_game_uid text,
  p_payment_method text,
  p_sender_number text,
  p_transaction_reference text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_tournament public.tournaments%ROWTYPE;
  v_participant_id uuid;
  v_payment_id uuid;
  v_count integer;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF length(trim(coalesce(p_display_name, ''))) < 2 THEN RAISE EXCEPTION 'Player name is required'; END IF;
  IF p_payment_method IS NULL OR p_payment_method NOT IN ('bKash', 'Nagad', 'Rocket') THEN
    RAISE EXCEPTION 'Unsupported payment method';
  END IF;
  IF length(trim(coalesce(p_sender_number, ''))) < 8
     OR length(trim(coalesce(p_transaction_reference, ''))) < 4 THEN
    RAISE EXCEPTION 'Sender number and transaction reference are required';
  END IF;

  SELECT * INTO v_tournament
  FROM public.tournaments
  WHERE id = p_tournament_id
    AND is_hidden = false
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament not found'; END IF;
  IF v_tournament.status <> 'upcoming' OR v_tournament.start_at <= now() THEN
    RAISE EXCEPTION 'Registration is not open';
  END IF;
  IF v_tournament.entry_fee <= 0 THEN RAISE EXCEPTION 'This tournament does not require a payment'; END IF;

  v_count := public.resequence_tournament_participants(p_tournament_id);
  IF v_count >= v_tournament.slots THEN RAISE EXCEPTION 'Tournament is full'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.tournament_participants
    WHERE tournament_id = p_tournament_id
      AND user_id = v_user_id
      AND status IN ('registered', 'confirmed')
  ) THEN
    RAISE EXCEPTION 'You are already registered for this tournament';
  END IF;

  INSERT INTO public.tournament_participants(
    tournament_id, user_id, display_name, team_name, game_uid, slot_number, status
  )
  VALUES (
    p_tournament_id, v_user_id, trim(p_display_name),
    nullif(trim(coalesce(p_team_name, '')), ''),
    nullif(trim(coalesce(p_game_uid, '')), ''),
    v_count + 1, 'registered'
  )
  RETURNING id INTO v_participant_id;

  INSERT INTO public.tournament_payments(
    tournament_id, participant_name, amount, method, transaction_id,
    sender_number, status, note, user_id, participant_id
  )
  VALUES (
    p_tournament_id, trim(p_display_name), v_tournament.entry_fee,
    p_payment_method, trim(p_transaction_reference), trim(p_sender_number),
    'pending', 'Direct mobile payment awaiting admin verification',
    v_user_id, v_participant_id
  )
  RETURNING id INTO v_payment_id;

  PERFORM public.resequence_tournament_participants(p_tournament_id);
  RETURN v_payment_id;
END;
$function$;

-- Public roster is hidden for hidden/deleted tournaments. Existing registered
-- players retain their own match records through the direct participant policy.
CREATE OR REPLACE FUNCTION public.get_public_tournament_roster(p_tournament_id uuid)
RETURNS TABLE(id uuid, display_name text, team_name text, game_uid text, slot_number integer, status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT p.id, p.display_name, p.team_name, p.game_uid, p.slot_number, p.status
  FROM public.tournament_participants AS p
  WHERE p.tournament_id = p_tournament_id
    AND p.status IN ('registered', 'confirmed')
    AND EXISTS (
      SELECT 1 FROM public.tournaments AS t
      WHERE t.id = p_tournament_id
        AND (
          public.is_admin_aal2()
          OR (t.is_hidden = false AND t.deleted_at IS NULL)
        )
    )
  ORDER BY p.slot_number ASC NULLS LAST, p.created_at ASC;
$function$;

-- Results stay public for the 24-hour grace period after soft deletion.
-- After that they are archived (retained in tournament_results) and remain
-- available to the owner in their personal Results/Career history.
CREATE OR REPLACE FUNCTION public.get_public_tournament_results(p_tournament_id uuid)
RETURNS TABLE(id uuid, tournament_id uuid, participant_name text, team_name text, rank integer, kills integer, points integer, prize_amount integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    r.id, r.tournament_id, r.participant_name, r.team_name,
    r.rank, r.kills, r.points, r.prize_amount
  FROM public.tournament_results AS r
  WHERE r.tournament_id = p_tournament_id
    AND EXISTS (
      SELECT 1 FROM public.tournaments AS t
      WHERE t.id = p_tournament_id
        AND (
          public.is_admin_aal2()
          OR (
            t.is_hidden = false
            AND (t.deleted_at IS NULL OR t.results_visible_until > now())
          )
        )
    )
  ORDER BY r.rank ASC, r.created_at ASC;
$function$;

-- Keep SECURITY DEFINER endpoints callable only by the roles that need them.
REVOKE ALL ON FUNCTION public.admin_deactivate_tournament_participant(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_deactivate_tournament_participant(uuid,text,text) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_direct_tournament_payment(uuid,text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_direct_tournament_payment(uuid,text,text,text,text,text,text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_public_tournament_results(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_tournament_results(uuid) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_public_tournament_roster(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_tournament_roster(uuid) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_review_wallet_deposit(uuid,boolean,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.request_wallet_withdrawal(bigint,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_review_wallet_withdrawal(uuid,boolean,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.register_for_tournament(uuid,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_finalize_tournament_results(uuid,jsonb) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_review_wallet_deposit(uuid,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_wallet_withdrawal(bigint,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_wallet_withdrawal(uuid,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_for_tournament(uuid,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_finalize_tournament_results(uuid,jsonb) TO authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';
