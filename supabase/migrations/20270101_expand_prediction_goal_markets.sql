alter table public.predictions
  add column if not exists over15 integer not null default 0,
  add column if not exists over35 integer not null default 0,
  add column if not exists home_over05 integer not null default 0,
  add column if not exists home_over15 integer not null default 0,
  add column if not exists away_over05 integer not null default 0,
  add column if not exists away_over15 integer not null default 0;
