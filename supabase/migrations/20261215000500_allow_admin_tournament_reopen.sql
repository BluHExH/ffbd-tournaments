DO $function_update$
DECLARE
 v_definition text;
 v_old text := 'IF v_tournament.status = ''ended''
     OR (v_tournament.end_at IS NOT NULL AND v_tournament.end_at <= now())
     OR (v_tournament.status = ''upcoming'' AND v_tournament.start_at <= now()) THEN';
 v_new text := 'IF (v_tournament.status = ''ended'' AND (v_tournament.end_at IS NULL OR v_tournament.end_at <= now()))
     OR (v_tournament.end_at IS NOT NULL AND v_tournament.end_at <= now())
     OR (v_tournament.status = ''upcoming'' AND v_tournament.start_at <= now()) THEN';
BEGIN
 SELECT pg_get_functiondef('public.register_for_tournament(uuid,text,text,text)'::regprocedure) INTO v_definition;
 IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Expected registration guard was not found'; END IF;
 EXECUTE replace(v_definition,v_old,v_new);
END;
$function_update$;