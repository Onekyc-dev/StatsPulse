import { bsd } from "@/lib/bsd";
import { loadEnabledLeagues } from "@/lib/leagues";
import { rowsOf, snapFromRaw, type LiveSnap } from "@/lib/live";

export const dynamic = "force-dynamic";

type ProviderEvent = {
  id: number;
  league_id: number | null;
  home_team_id: number | null;
  away_team_id: number | null;
  home_team: string;
  away_team: string;
  event_date: string | null;
  round_number: number | null;
  snap: LiveSnap;
};

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};

function eventFromRaw(raw: unknown, fromLiveList: boolean): ProviderEvent | null {
  const r = obj(raw);
  const snap = snapFromRaw(raw, fromLiveList);
  if (!snap) return null;
  const home = r.home_team;
  const away = r.away_team;
  const leagueId = Number(r.league_id);
  const homeId = Number(r.home_team_id);
  const awayId = Number(r.away_team_id);
  return {
    id: snap.id,
    league_id: Number.isInteger(leagueId) && leagueId > 0 ? leagueId : null,
    home_team_id: Number.isInteger(homeId) && homeId > 0 ? homeId : null,
    away_team_id: Number.isInteger(awayId) && awayId > 0 ? awayId : null,
    home_team: typeof home === "string" ? home : String(obj(home).name ?? "Home"),
    away_team: typeof away === "string" ? away : String(obj(away).name ?? "Away"),
    event_date: typeof r.event_date === "string" ? r.event_date : null,
    round_number: Number.isInteger(Number(r.round_number)) ? Number(r.round_number) : null,
    snap
  };
}

async function liveMap(): Promise<Map<number, ProviderEvent>> {
  const out = new Map<number, ProviderEvent>();
  const data = await bsd<unknown>("/events/live/", { revalidate: 10 });
  for (const raw of rowsOf(data)) {
    const event = eventFromRaw(raw, true);
    if (event) out.set(event.id, event);
  }
  return out;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const ids = (url.searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => Number(s))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 50);

  const live = await liveMap();
  const matches: LiveSnap[] = [];
  const liveMatches: Array<ProviderEvent & { competition: string }> = [];
  const leagues = await loadEnabledLeagues();
  const leagueNames = new Map(leagues.map((league) => [league.id, league.name]));

  if (ids.length === 0) {
    for (const event of live.values()) {
      matches.push(event.snap);
      if (event.snap.status === "LIVE") {
        liveMatches.push({ ...event, competition: leagueNames.get(event.league_id ?? -1) ?? "Football" });
      }
    }
  } else {
    const missing: number[] = [];
    for (const id of ids) {
      const event = live.get(id);
      if (event) matches.push(event.snap);
      else missing.push(id);
    }
    const batchSize = Math.min(6, missing.length);
    const start = missing.length > batchSize
      ? (Math.floor(Date.now() / 15000) * batchSize) % missing.length
      : 0;
    const batch = Array.from({ length: batchSize }, (_, i) => missing[(start + i) % missing.length]);
    await Promise.all(batch.map(async (id) => {
      try {
        const raw = await bsd<unknown>(`/events/${id}/`, { revalidate: 10 });
        const event = raw ? eventFromRaw(raw, false) : null;
        if (event) matches.push(event.snap);
      } catch {
        // A transient detail failure must not fail the global live feed.
      }
    }));
  }

  return Response.json(
    { at: Date.now(), matches, liveMatches },
    { headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=10" } }
  );
}
