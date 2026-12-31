-- Account-owned competition favourites. This mirrors the schema already applied
-- to the StatsPulse Supabase project and keeps future environments reproducible.

create table if not exists public.league_favourites (
  user_id uuid not null references auth.users(id) on delete cascade,
  league_id integer not null references public.leagues(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, league_id)
);

create index if not exists league_favourites_league_id_idx
  on public.league_favourites (league_id);

alter table public.league_favourites enable row level security;

drop policy if exists "Users can read their own league favourites" on public.league_favourites;
create policy "Users can read their own league favourites"
  on public.league_favourites for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own league favourites" on public.league_favourites;
create policy "Users can add their own league favourites"
  on public.league_favourites for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can remove their own league favourites" on public.league_favourites;
create policy "Users can remove their own league favourites"
  on public.league_favourites for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, delete on public.league_favourites to authenticated;
