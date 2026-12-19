alter table public.tournaments
  add column if not exists per_kill_reward integer not null default 0
  check (per_kill_reward >= 0);
