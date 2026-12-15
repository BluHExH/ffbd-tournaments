BEGIN;
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS end_at timestamptz;
COMMENT ON COLUMN public.tournaments.end_at IS
  'Registration closing time. Admin can extend this value to reopen registration for live tournaments.';

DO $publication$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='wallet_deposit_requests') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.wallet_deposit_requests;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='wallet_withdrawal_requests') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.wallet_withdrawal_requests;
    END IF;
  END IF;
END;
$publication$;

DO $function_update$
DECLARE
  v_definition text;
  v_old text := 'IF v_tournament.status <> ''upcoming'' OR v_tournament.start_at <= now() THEN';
  v_new text := 'IF v_tournament.status = ''ended''
     OR (v_tournament.end_at IS NOT NULL AND v_tournament.end_at <= now())
     OR (v_tournament.status = ''upcoming'' AND v_tournament.start_at <= now()) THEN';
BEGIN
  SELECT pg_get_functiondef('public.register_for_tournament(uuid,text,text,text)'::regprocedure)
  INTO v_definition;
  IF position(v_old in v_definition) = 0 THEN
    RAISE EXCEPTION 'Expected registration guard was not found; migration stopped.';
  END IF;
  EXECUTE replace(v_definition, v_old, v_new);
END;
$function_update$;
COMMIT;
NOTIFY pgrst, 'reload schema';