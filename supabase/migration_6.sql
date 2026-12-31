-- Enable Australia's top-flight men's competition.
-- Provider catalogue check: BSD league_id 104 = A-League Men (Australia).
-- Indian domestic leagues are not present in the provider's current 120-league catalogue,
-- so do not insert a placeholder that cannot be synced.

insert into leagues (id, name, short_name, country, tier, color, enabled, updated_at)
values (104, 'A-League Men', 'ALM', 'Australia', 1, '#F4C542', true, now())
on conflict (id) do update
set name = excluded.name,
    short_name = excluded.short_name,
    country = excluded.country,
    tier = excluded.tier,
    color = excluded.color,
    enabled = true,
    updated_at = now();
