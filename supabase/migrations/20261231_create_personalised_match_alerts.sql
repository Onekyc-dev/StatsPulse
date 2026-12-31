create table if not exists public.team_favourites (
  user_id uuid not null references auth.users(id) on delete cascade,
  team_id integer not null references public.teams(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, team_id)
);
create index if not exists team_favourites_team_id_idx on public.team_favourites(team_id);

create table if not exists public.match_reminders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  fixture_id integer not null references public.fixtures(id) on delete cascade,
  minutes_before smallint not null check (minutes_before in (5, 10, 15, 30)),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, fixture_id, minutes_before)
);
create index if not exists match_reminders_due_idx on public.match_reminders(enabled, fixture_id, minutes_before);

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  goals_enabled boolean not null default true,
  match_start_enabled boolean not null default true,
  penalty_enabled boolean not null default true,
  lineup_enabled boolean not null default true,
  red_card_enabled boolean not null default true,
  half_time_enabled boolean not null default true,
  full_time_enabled boolean not null default true,
  vibration_enabled boolean not null default true,
  quiet_hours_enabled boolean not null default false,
  quiet_hours_start time,
  quiet_hours_end time,
  sounds jsonb not null default '{"goal":"stadium-pulse","match_start":"kickoff","penalty":"quick-alert","lineup":"gentle","red_card":"quick-alert","half_time":"gentle","full_time":"stadium-pulse","reminder":"kickoff"}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint quiet_hours_pair check (
    quiet_hours_enabled = false or
    (quiet_hours_start is not null and quiet_hours_end is not null)
  )
);

create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);
create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions(user_id);

create table if not exists public.user_notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  fixture_id integer references public.fixtures(id) on delete set null,
  event_key text not null,
  event_type text not null check (event_type in ('goal','match_start','penalty','lineup','red_card','half_time','full_time','reminder')),
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, event_key)
);
create index if not exists user_notifications_inbox_idx on public.user_notifications(user_id, created_at desc);

alter table public.team_favourites enable row level security;
alter table public.match_reminders enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.user_notifications enable row level security;

drop policy if exists "Users manage their team favourites" on public.team_favourites;
create policy "Users manage their team favourites" on public.team_favourites
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users manage their match reminders" on public.match_reminders;
create policy "Users manage their match reminders" on public.match_reminders
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users manage their notification preferences" on public.notification_preferences;
create policy "Users manage their notification preferences" on public.notification_preferences
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users manage their push subscriptions" on public.push_subscriptions;
create policy "Users manage their push subscriptions" on public.push_subscriptions
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users read and update their notifications" on public.user_notifications;
create policy "Users read and update their notifications" on public.user_notifications
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users mark their notifications read" on public.user_notifications;
create policy "Users mark their notifications read" on public.user_notifications
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.team_favourites to authenticated;
grant select, insert, update, delete on public.match_reminders to authenticated;
grant select, insert, update, delete on public.notification_preferences to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, update on public.user_notifications to authenticated;
revoke usage, select on all sequences in schema public from authenticated;
grant usage, select on sequence public.match_reminders_id_seq, public.push_subscriptions_id_seq, public.user_notifications_id_seq to authenticated;
