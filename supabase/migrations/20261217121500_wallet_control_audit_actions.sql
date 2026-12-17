-- Allow the dedicated Wallet Control audit actions while preserving existing audit types.
BEGIN;
ALTER TABLE public.player_account_audit
  DROP CONSTRAINT IF EXISTS player_account_audit_action_type_check;
ALTER TABLE public.player_account_audit
  ADD CONSTRAINT player_account_audit_action_type_check
  CHECK (action_type = ANY (ARRAY[
    'referral_credit'::text,
    'referral_debit'::text,
    'ban'::text,
    'unban'::text,
    'wallet_credit'::text,
    'wallet_debit'::text
  ]));
COMMIT;
