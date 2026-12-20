-- Automatically publish approved wallet withdrawals as homepage payouts,
-- and create an admin alert whenever a player submits a withdrawal request.

create or replace function public.notify_admin_wallet_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.admin_notifications(title, body, notification_type, related_id)
  values (
    'New wallet withdrawal request',
    'A player submitted a ' || to_char(new.amount_paisa::numeric / 100, 'FM999999990.00')
      || ' BDT withdrawal via ' || new.payment_method || '. Open Player Wallet to review the request.',
    'wallet_withdrawal',
    new.id
  );
  return new;
end;
$function$;

revoke all on function public.notify_admin_wallet_withdrawal() from public, anon, authenticated;

drop trigger if exists admin_notify_wallet_withdrawal on public.wallet_withdrawal_requests;
create trigger admin_notify_wallet_withdrawal
after insert on public.wallet_withdrawal_requests
for each row execute function public.notify_admin_wallet_withdrawal();

-- Expose only the safe fields needed by the public homepage. Recipient numbers,
-- user IDs, admin notes, and transaction IDs are intentionally not returned.
create or replace function public.get_recent_payouts()
returns table (
  id text,
  name text,
  team text,
  amount numeric,
  tournament text,
  date timestamptz,
  method text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select payouts.id, payouts.name, payouts.team, payouts.amount,
         payouts.tournament, payouts.date, payouts.method
  from (
    select
      'manual:' || hp.id::text as id,
      hp.name::text as name,
      hp.team::text as team,
      hp.amount::numeric as amount,
      hp.tournament::text as tournament,
      hp.date::timestamptz as date,
      hp.method::text as method
    from public.homepage_payouts as hp

    union all

    select
      'withdrawal:' || w.id::text,
      coalesce(nullif(trim(p.username), ''), 'Player')::text,
      null::text,
      (w.amount_paisa::numeric / 100),
      'Wallet Withdrawal'::text,
      coalesce(w.reviewed_at, w.created_at),
      w.payment_method::text
    from public.wallet_withdrawal_requests as w
    left join public.player_profiles as p on p.user_id = w.user_id
    where w.status = 'approved'
      and w.reviewed_at is not null
  ) as payouts
  order by payouts.date desc
  limit 12;
$function$;

revoke all on function public.get_recent_payouts() from public;
grant execute on function public.get_recent_payouts() to anon, authenticated;

notify pgrst, 'reload schema';
