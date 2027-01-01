create table if not exists public.match_statistics (
  fixture_id integer primary key references public.fixtures(id) on delete cascade,
  league_id integer not null,
  kickoff timestamptz not null,
  home_xg numeric,
  away_xg numeric,
  home_shots integer,
  away_shots integer,
  home_shots_on_target integer,
  away_shots_on_target integer,
  home_possession numeric,
  away_possession numeric,
  raw jsonb,
  available boolean not null default false,
  fetched_at timestamptz not null default now()
);
create index if not exists match_statistics_league_kickoff_idx
  on public.match_statistics(league_id, kickoff desc);
alter table public.match_statistics enable row level security;
revoke all on public.match_statistics from anon, authenticated;
