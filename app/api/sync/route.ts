import { bsd, bsdList, type BsdEvent } from "@/lib/bsd";
import { dbDelete, dbInsert, dbPatch, dbSelect, dbSelectAll, dbUpsert } from "@/lib/supabase";
import { parseTeamLineup } from "@/lib/lineups";
import { TIERS } from "@/lib/tiers";
import { currentSeasonId, refreshPlayerStats } from "@/lib/playerStats";
import { DEFAULT_PARAMS, MODEL_VERSION, fitStrengths, predict, type HistMatch, type ModelParams } from "@/lib/model";
import { shortCode, teamColor } from "@/lib/teamMeta";
import { PREMIER_LEAGUE_ID, loadEnabledLeagues } from "@/lib/leagues";
import { mapStats } from "@/lib/live";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HISTORY_FROM = "2022-08-01"; // four full seasons plus the current one
const DAY = 86400000;

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const isoNow = () => new Date().toISOString();

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn));
  }
}

/** Saves teams and fixtures from a batch of provider events. */
async function ingest(events: BsdEvent[], leagueId: number): Promise<number> {
  const teams = new Map<number, { id: number; name: string; short: string; color: string; updated_at: string }>();
  const fixtures = new Map<number, object>();
  const now = isoNow();
  for (const e of events) {
    if (e.home_team_id === null || e.away_team_id === null) continue;
    if (e.league_id !== leagueId || e.event_date < HISTORY_FROM) continue;
    teams.set(e.home_team_id, { id: e.home_team_id, name: e.home_team, short: shortCode(e.home_team), color: teamColor(e.home_team), updated_at: now });
    teams.set(e.away_team_id, { id: e.away_team_id, name: e.away_team, short: shortCode(e.away_team), color: teamColor(e.away_team), updated_at: now });
    const row: Record<string, unknown> = {
      id: e.id,
      league_id: e.league_id,
      season_id: e.season_id,
      round_number: e.round_number,
      kickoff: e.event_date,
      status: e.status,
      home_team_id: e.home_team_id,
      away_team_id: e.away_team_id,
      venue_id: e.venue_id,
      updated_at: now
    };
    // Omit score columns when the provider has no complete score so an upsert
    // cannot replace a previously stored result with null.
    if (typeof e.home_score === "number" && typeof e.away_score === "number") {
      row.home_score = e.home_score;
      row.away_score = e.away_score;
    }
    fixtures.set(e.id, row);
  }
  await dbUpsert("teams", [...teams.values()], "id");
  const fixtureRows = [...fixtures.values()] as Array<Record<string, unknown>>;
  const withScores = fixtureRows.filter((row) => typeof row.home_score === "number" && typeof row.away_score === "number");
  const withoutScores = fixtureRows.filter((row) => !Object.hasOwn(row, "home_score"));
  if (withScores.length > 0) await dbUpsert("fixtures", withScores, "id");
  if (withoutScores.length > 0) await dbUpsert("fixtures", withoutScores, "id");
  return fixtures.size;
}

type PlayerOut = { id: number; name: string; status?: string; reason?: string };
type LineupResp = {
  lineup_status?: string;
  lineups?: unknown;
  unavailable_players?: { home?: PlayerOut[]; away?: PlayerOut[] } | null;
};
type Fetched = { id: number; lu: LineupResp | null; pr: object | null };

async function recordLineupChanges(fetched: Fetched[]): Promise<void> {
  const withLineups = fetched.filter((f) => f.lu && f.lu.lineups);
  if (withLineups.length === 0) return;
  const old = await dbSelect<{ fixture_id: number; lineup_status: string; raw: unknown }>("lineups", {
    select: "fixture_id,lineup_status,raw", fixture_id: `in.(${withLineups.map((f) => f.id).join(",")})`, limit: "200"
  });
  const oldById = new Map(old.map((o) => [o.fixture_id, o]));
  const events: object[] = [];

  for (const f of withLineups) {
    const before = oldById.get(f.id);
    const toStatus = f.lu?.lineup_status ?? "unavailable";
    const fromStatus = before?.lineup_status ?? null;
    for (const side of ["home", "away"] as const) {
      const now = parseTeamLineup(f.lu?.lineups, side);
      if (!now) continue;
      const prev = before ? parseTeamLineup(before.raw, side) : null;
      const base = { fixture_id: f.id, side, from_status: fromStatus, to_status: toStatus, formation: now.formation };
      if (!prev) {
        events.push({ ...base, kind: toStatus === "confirmed" ? "confirmed" : "predicted", players_in: [], players_out: [] });
        continue;
      }
      const prevIds = new Set(prev.players.map((p) => p.id));
      const nowIds = new Set(now.players.map((p) => p.id));
      const playersIn = now.players.filter((p) => !prevIds.has(p.id)).map((p) => p.name);
      const playersOut = prev.players.filter((p) => !nowIds.has(p.id)).map((p) => p.name);
      const statusChanged = fromStatus !== toStatus;
      if (playersIn.length === 0 && playersOut.length === 0 && !statusChanged && prev.formation === now.formation) continue;
      events.push({
        ...base,
        kind: toStatus === "confirmed" && statusChanged ? "confirmed" : "changed",
        players_in: playersIn,
        players_out: playersOut
      });
    }
  }
  await dbInsert("lineup_events", events);
}

async function enrichBatch(
  ids: number[], withPrediction: boolean, deadline: number, log: string[], label: string, trackChanges = false
): Promise<void> {
  const fetched: Fetched[] = [];
  let skipped = 0;
  let failed = 0;

  await pool(ids, 6, async (id) => {
    if (Date.now() > deadline) {
      skipped++;
      return;
    }
    try {
      const [lu, pr] = await Promise.all([
        bsd<LineupResp>(`/events/${id}/lineups/`),
        withPrediction ? bsd<object>(`/events/${id}/prediction/`) : Promise.resolve(null)
      ]);
      fetched.push({ id, lu, pr });
    } catch {
      failed++;
    }
  });

  const now = isoNow();
  if (trackChanges) await recordLineupChanges(fetched);
  const lineupRows = fetched.flatMap((f) =>
    f.lu ? [{ fixture_id: f.id, lineup_status: f.lu.lineup_status ?? "unavailable", raw: f.lu.lineups ?? null, updated_at: now }] : []
  );
  if (lineupRows.length > 0) await dbUpsert("lineups", lineupRows, "fixture_id");

  const withAbsences = fetched.filter((f) => f.lu && f.lu.unavailable_players);
  if (withAbsences.length > 0) {
    await dbDelete("absences", { fixture_id: `in.(${withAbsences.map((f) => f.id).join(",")})` });
    const absenceRows = withAbsences.flatMap((f) => {
      const un = f.lu?.unavailable_players;
      if (!un) return [];
      return (["home", "away"] as const).flatMap((side) =>
        (un[side] ?? []).map((p) => ({
          fixture_id: f.id, side, player_id: p.id, player_name: p.name, status: p.status ?? null, reason: p.reason ?? null, updated_at: now
        }))
      );
    });
    if (absenceRows.length > 0) await dbUpsert("absences", absenceRows, "fixture_id,side,player_id");
  }

  const predRows = fetched.flatMap((f) => (f.pr ? [{ fixture_id: f.id, raw: f.pr, fetched_at: now }] : []));
  if (predRows.length > 0) await dbUpsert("provider_predictions", predRows, "fixture_id");

  let msg = `${label}: ${fetched.length} of ${ids.length} matches refreshed`;
  if (skipped > 0) msg += `, ${skipped} skipped to stay within the time limit (run the link again to continue)`;
  if (failed > 0) msg += `, ${failed} failed`;
  log.push(msg);
}


type FxRow = { id: number; home_team_id: number; away_team_id: number; home_score: number | null; away_score: number | null; kickoff: string };


type StoredMatchStats = {
  fixture_id: number;
  home_xg: number | null;
  away_xg: number | null;
  home_shots: number | null;
  away_shots: number | null;
  home_shots_on_target: number | null;
  away_shots_on_target: number | null;
};

type StoredAbsence = { fixture_id: number; side: "home" | "away"; player_id: number; status: string | null };
type StoredPlayerImpact = { player_id: number; position: string | null; minutes: number; per90: Record<string, number> | null };

function unavailableAttackImpact(
  absences: StoredAbsence[],
  players: Map<number, StoredPlayerImpact>
): Map<number, { home: number; away: number }> {
  const impact = new Map<number, { home: number; away: number }>();
  for (const absence of absences) {
    const status = (absence.status ?? "").toLowerCase();
    if (!/(injur|suspend|ban|unavailable)/.test(status)) continue;
    const player = players.get(absence.player_id);
    if (!player || player.minutes < 900 || !player.per90) continue;
    const position = (player.position ?? "").toUpperCase();
    if (position !== "F" && position !== "M") continue;
    const xg = Number(player.per90.xg ?? 0);
    const xa = Number(player.per90.xa ?? 0);
    if (!Number.isFinite(xg) || !Number.isFinite(xa)) continue;
    // Replacement players absorb most of the lost contribution; use a conservative
    // 30% replacement-adjusted share and cap the total team deduction below.
    const value = Math.max(0, Math.min(0.08, (xg + 0.45 * xa) * 0.3 * Math.min(1, player.minutes / 4500)));
    const row = impact.get(absence.fixture_id) ?? { home: 0, away: 0 };
    row[absence.side] += value;
    impact.set(absence.fixture_id, row);
  }
  for (const row of impact.values()) {
    row.home = Math.min(0.2, row.home);
    row.away = Math.min(0.2, row.away);
  }
  return impact;
}

function restDaysBefore(history: Pick<HistMatch, "homeId" | "awayId" | "date">[], teamId: number, before: string): number | null {
  let latest = "";
  for (const match of history) {
    if ((match.homeId === teamId || match.awayId === teamId) && match.date < before && match.date > latest) latest = match.date;
  }
  if (!latest) return null;
  return Math.max(0, (new Date(before).getTime() - new Date(latest).getTime()) / DAY);
}


async function collectHistoricalStats(leagueId: number, totalMatches: number, log: string[]): Promise<Map<number, StoredMatchStats>> {
  // Backfill in small rotating batches to respect provider limits and the 60s function budget.
  const candidates = await dbSelect<FxRow>("fixtures", {
    select: "id,home_team_id,away_team_id,home_score,away_score,kickoff",
    league_id: `eq.${leagueId}`, status: "eq.finished",
    home_score: "not.is.null", away_score: "not.is.null",
    kickoff: `gte.${new Date(Date.now() - 3 * 365 * DAY).toISOString()}`,
    order: "kickoff.asc,id.asc", limit: "250",
    // Rotate one 250-match page per hour; the score filters match the count passed by the caller.
    offset: String((Math.floor(Date.now() / (60 * 60 * 1000)) * 250) % Math.max(1, totalMatches - 250))
  });
  if (candidates.length === 0) return new Map();
  // Only successful responses count as collected. Empty payloads and 404s
  // may be temporary for recently finished fixtures, so retry them on later runs.
  // Skip both successful records and recent empty responses. Otherwise an older
  // fixture with no provider stats can occupy the first slot forever and starve the page.
  const retryAfter = new Date(Date.now() - 7 * DAY).toISOString();
  const existing = await dbSelect<{ fixture_id: number }>("match_statistics", {
    select: "fixture_id", fixture_id: `in.(${candidates.map((f) => f.id).join(",")})`,
    fetched_at: `gte.${retryAfter}`, limit: "300"
  });
  const have = new Set(existing.map((x) => x.fixture_id));
  // Statistics are a quota-heavy optional enrichment. Run one request per league per hour,
  // rather than three every 15 minutes, leaving headroom for scores, lineups and player data.
  const collectThisHour = Math.floor(Date.now() / (15 * 60 * 1000)) % 4 === 0;
  const todo = collectThisHour ? candidates.filter((f) => !have.has(f.id)).slice(0, 1) : [];
  let saved = 0;
  await pool(todo, 1, async (f) => {
    try {
      const raw = await bsd<unknown>(`/events/${f.id}/stats/`);
      const stats = mapStats(raw);
      const get = (key: string, side: "home" | "away") => stats.find((s) => s.key === key)?.[side] ?? null;
      const hxg = get("xg", "home");
      const axg = get("xg", "away");
      const available = stats.length > 0;
      await dbUpsert("match_statistics", [{
        fixture_id: f.id, league_id: leagueId, kickoff: f.kickoff,
        home_xg: hxg, away_xg: axg,
        home_shots: get("shots", "home"), away_shots: get("shots", "away"),
        home_shots_on_target: get("sot", "home"), away_shots_on_target: get("sot", "away"),
        home_possession: get("possession", "home"), away_possession: get("possession", "away"),
        raw, available, fetched_at: isoNow()
      }], "fixture_id");
      saved++;
    } catch (error) {
      // Keep the scheduled refresh resilient, but expose the provider failure so
      // an unavailable endpoint or authorization issue is not silently mistaken
      // for a league with no statistics coverage.
      const message = error instanceof Error ? error.message.slice(0, 180) : String(error).slice(0, 180);
      log.push(`historical stats request failed for fixture ${f.id}: ${message}`);
    }
  });
  if (todo.length > 0) log.push(`historical match stats: ${saved}/${todo.length} newly stored`);
  const rows = await dbSelectAll<StoredMatchStats>("match_statistics", {
    select: "fixture_id,home_xg,away_xg,home_shots,away_shots,home_shots_on_target,away_shots_on_target", league_id: `eq.${leagueId}`,
    kickoff: `gte.${new Date(Date.now() - 3 * 365 * DAY).toISOString()}`,
    available: "eq.true", order: "kickoff.asc"
  });
  return new Map(rows.filter((x) => x.home_xg !== null && x.away_xg !== null).map((x) => [x.fixture_id, x]));
}


async function refreshPredictions(log: string[], leagueId: number): Promise<void> {
  const now = new Date();
  const hist = await dbSelectAll<FxRow>("fixtures", {
    select: "id,home_team_id,away_team_id,home_score,away_score,kickoff",
    league_id: `eq.${leagueId}`, status: "eq.finished", kickoff: `gte.${HISTORY_FROM}T00:00:00Z`, order: "kickoff.asc,id.asc"
  });
  const played = hist.filter((f) => f.home_score !== null && f.away_score !== null);
  // The collector only scans the last three years, so its pagination total must use the same window.
  // Passing the full model history here can produce offsets beyond the stats candidate set.
  const statsWindowStart = new Date(now.getTime() - 3 * 365 * DAY).toISOString();
  const statsMatchCount = played.filter((f) => f.kickoff >= statsWindowStart).length;
  await collectHistoricalStats(leagueId, statsMatchCount, log);
  const statsRows = await dbSelectAll<StoredMatchStats>("match_statistics", {
    select: "fixture_id,home_xg,away_xg,home_shots,away_shots,home_shots_on_target,away_shots_on_target",
    league_id: `eq.${leagueId}`,
    kickoff: `gte.${statsWindowStart}`,
    available: "eq.true",
    order: "kickoff.asc"
  });
  const statsById = new Map(statsRows.map((s) => [s.fixture_id, s]));
  const withStats = played.map((f) => {
    const s = statsById.get(f.id);
    return {
      ...f,
      homeXg: s?.home_xg ?? null,
      awayXg: s?.away_xg ?? null,
      homeShots: s?.home_shots ?? null,
      awayShots: s?.away_shots ?? null,
      homeSot: s?.home_shots_on_target ?? null,
      awaySot: s?.away_shots_on_target ?? null
    };
  });
  const xgCoverage = withStats.filter((f) => f.homeXg !== null && f.awayXg !== null).length;
  log.push(`xG coverage: ${xgCoverage}/${played.length} scored historical matches`);
  // Avoid manufacturing league-specific strengths from a handful of results.
  if (played.length < 30) {
    log.push(`prediction generation skipped: only ${played.length} scored historical matches; at least 30 are required`);
    return;
  }
  const strengths = fitStrengths(
    withStats.map((f) => ({
      homeId: f.home_team_id, awayId: f.away_team_id, homeGoals: f.home_score as number, awayGoals: f.away_score as number,
      homeXg: f.homeXg, awayXg: f.awayXg,
      homeShots: f.homeShots, awayShots: f.awayShots, homeSot: f.homeSot, awaySot: f.awaySot,
      date: f.kickoff
    })),
    now
  );

  const upcoming = await dbSelect<FxRow>("fixtures", {
    select: "id,home_team_id,away_team_id,home_score,away_score,kickoff",
    league_id: `eq.${leagueId}`, kickoff: [`gt.${now.toISOString()}`, `lt.${new Date(now.getTime() + 30 * DAY).toISOString()}`], limit: "200"
  });
  const modelHistory = withStats.map((h) => ({ homeId: h.home_team_id, awayId: h.away_team_id, date: h.kickoff }));
  const absences = upcoming.length > 0 ? await dbSelectAll<StoredAbsence>("absences", {
    select: "fixture_id,side,player_id,status",
    fixture_id: `in.(${upcoming.map((f) => f.id).join(",")})`,
    limit: "1000"
  }) : [];
  const playerIds = [...new Set(absences.map((a) => a.player_id))];
  const playerRows = playerIds.length > 0 ? await dbSelectAll<StoredPlayerImpact>("player_season", {
    select: "player_id,position,minutes,per90",
    player_id: `in.(${playerIds.join(",")})`,
    stats_at: "not.is.null",
    limit: String(Math.min(1000, playerIds.length))
  }) : [];
  const playerById = new Map(playerRows.map((p) => [p.player_id, p]));
  const unavailableImpact = unavailableAttackImpact(absences, playerById);
  const impactedFixtures = [...unavailableImpact.values()].filter((v) => v.home > 0 || v.away > 0).length;
  log.push(`player impact: ${impactedFixtures}/${upcoming.length} upcoming fixtures have a quantified attacking absence adjustment`);
  const rows = upcoming.map((f) => {
    const impact = unavailableImpact.get(f.id) ?? { home: 0, away: 0 };
    const p = predict(strengths, f.home_team_id, f.away_team_id, {
      homeRestDays: restDaysBefore(modelHistory, f.home_team_id, f.kickoff),
      awayRestDays: restDaysBefore(modelHistory, f.away_team_id, f.kickoff),
      homeUnavailableAttackXg: impact.home,
      awayUnavailableAttackXg: impact.away
    });
    return {
      fixture_id: f.id, model_version: MODEL_VERSION, home_xg: p.homeXg, away_xg: p.awayXg,
      p_home: p.outlook.homeWin, p_draw: p.outlook.draw, p_away: p.outlook.awayWin,
      btts: p.outlook.btts, over15: p.outlook.over15, over25: p.outlook.over25, over35: p.outlook.over35,
      home_over05: p.outlook.homeOver05, home_over15: p.outlook.homeOver15, away_over05: p.outlook.awayOver05, away_over15: p.outlook.awayOver15,
      likely_home: p.outlook.likelyScore[0], likely_away: p.outlook.likelyScore[1], updated_at: now.toISOString()
    };
  });
  if (rows.length > 0) await dbUpsert("predictions", rows, "fixture_id,model_version");
  log.push(`predictions written for ${rows.length} upcoming matches (from ${hist.length} finished matches)`);

  await lockPredictions(log);
}

async function lockPredictions(log: string[]): Promise<void> {
  const now = new Date();
  const open = await dbSelect<{ fixture_id: number; model_version: string }>("predictions", {
    select: "fixture_id,model_version", locked_at: "is.null", limit: "1000"
  });
  if (open.length > 0) {
    const fx = await dbSelect<{ id: number; kickoff: string }>("fixtures", {
      select: "id,kickoff", id: `in.(${[...new Set(open.map((o) => o.fixture_id))].join(",")})`, limit: "1000"
    });
    let locked = 0;
    for (const f of fx) {
      if (new Date(f.kickoff) <= now) {
        await dbPatch("predictions", { fixture_id: `eq.${f.id}`, locked_at: "is.null" }, { locked_at: f.kickoff });
        locked++;
      }
    }
    if (locked > 0) log.push(`locked ${locked} predictions at kickoff`);
  }
}

type Score = { brier: number; logLoss: number; accuracy: number };

async function backtest(leagueId: number) {
  const rows = await dbSelectAll<FxRow>("fixtures", {
    select: "id,home_team_id,away_team_id,home_score,away_score,kickoff",
    league_id: `eq.${leagueId}`, status: "eq.finished", kickoff: `gte.${HISTORY_FROM}T00:00:00Z`, order: "kickoff.asc,id.asc"
  });
  const storedStats = await dbSelectAll<StoredMatchStats>("match_statistics", {
    select: "fixture_id,home_xg,away_xg,home_shots,away_shots,home_shots_on_target,away_shots_on_target",
    league_id: `eq.${leagueId}`,
    kickoff: `gte.${HISTORY_FROM}T00:00:00Z`, available: "eq.true"
  });
  const statsByFixture = new Map(storedStats.map((s) => [s.fixture_id, s]));
  const played = rows
    .filter((f) => f.home_score !== null && f.away_score !== null)
    .map((f) => {
      const s = statsByFixture.get(f.id);
      return {
        homeId: f.home_team_id, awayId: f.away_team_id,
        homeGoals: f.home_score as number, awayGoals: f.away_score as number,
        homeXg: s?.home_xg ?? null, awayXg: s?.away_xg ?? null,
        homeShots: s?.home_shots ?? null, awayShots: s?.away_shots ?? null,
        homeSot: s?.home_shots_on_target ?? null, awaySot: s?.away_shots_on_target ?? null,
        date: f.kickoff
      };
    });
  const START = Math.min(300, Math.floor(played.length / 2));
  const outcome = (h: { homeGoals: number; awayGoals: number }) => (h.homeGoals > h.awayGoals ? 0 : h.homeGoals === h.awayGoals ? 1 : 2);
  const r3 = (v: number) => Math.round(v * 1000) / 1000;

  const score = (probs: number[][], firstPlayedIndex: number): Score => {
    if (probs.length === 0) return { brier: 0, logLoss: 0, accuracy: 0 };
    let brier = 0, logLoss = 0, hits = 0;
    probs.forEach((p, k) => {
      const o = outcome(played[firstPlayedIndex + k]);
      brier += p.reduce((s, pr, c) => s + (pr - (c === o ? 1 : 0)) ** 2, 0);
      logLoss += -Math.log(Math.max(0.001, p[o]));
      if (p.indexOf(Math.max(...p)) === o) hits++;
    });
    return { brier: r3(brier / probs.length), logLoss: r3(logLoss / probs.length), accuracy: Math.round((hits / probs.length) * 100) };
  };

  const configs: ModelParams[] = [
    DEFAULT_PARAMS,
    { halfLifeDays: 240, priorGames: 6 },
    { halfLifeDays: 600, priorGames: 6 },
    { halfLifeDays: 1200, priorGames: 6 },
    { halfLifeDays: 600, priorGames: 12 },
    { halfLifeDays: 600, priorGames: 3 }
  ];
  const run = (cfg: ModelParams): number[][] => {
    const out: number[][] = [];
    for (let i = START; i < played.length; i++) {
      const s = fitStrengths(played.slice(0, i), new Date(played[i].date), cfg);
      const prior = played.slice(0, i);
      const o = predict(s, played[i].homeId, played[i].awayId, {
        homeRestDays: restDaysBefore(prior, played[i].homeId, played[i].date),
        awayRestDays: restDaysBefore(prior, played[i].awayId, played[i].date)
      }).outlook;
      out.push([o.homeWin / 100, o.draw / 100, o.awayWin / 100]);
    }
    return out;
  };
  const allProbs = configs.map(run);
  // Tune only on the first 60% of the chronological evaluation window.
  // The final 40% is kept untouched until a configuration has been selected.
  const validationCount = Math.max(1, Math.floor((played.length - START) * 0.6));
  const testStart = START + validationCount;
  const models = configs.map((cfg, k) => ({ settings: cfg, ...score(allProbs[k].slice(0, validationCount), START) }));
  const best = models.reduce((bi, m, k) => (m.brier < models[bi].brier ? k : bi), 0);
  const testProbs = allProbs[best].slice(validationCount);
  const testScore = score(testProbs, testStart);

  const average: number[][] = [];
  for (let i = START; i < played.length; i++) {
    const c = [0, 0, 0];
    for (let j = 0; j < i; j++) c[outcome(played[j])]++;
    average.push(c.map((v) => v / i));
  }
  const averageTest = average.slice(validationCount);
  const blends = [0, 0.1, 0.2, 0.3].map((w) => ({
    weight_on_average: w,
    ...score(testProbs.map((p, k) => p.map((v, c) => (1 - w) * v + w * averageTest[k][c])), testStart)
  }));

  const bp = testProbs;
  const topOf = (p: number[]) => Math.max(...p);
  const hit = (k: number) => bp[k].indexOf(topOf(bp[k])) === outcome(played[testStart + k]);
  const bands = [0, 0.5, 0.55, 0.6, 0.65, 0.7].map((t) => {
    const idx = bp.map((_, k) => k).filter((k) => topOf(bp[k]) >= t);
    return {
      top_probability_at_least_percent: Math.round(t * 100),
      matches: idx.length,
      share_of_all_matches_percent: Math.round((idx.length / bp.length) * 100),
      accuracy_percent: idx.length ? Math.round((idx.filter(hit).length / idx.length) * 100) : null
    };
  });
  const calibration = [[0.3, 0.4], [0.4, 0.5], [0.5, 0.6], [0.6, 0.7], [0.7, 1.01]].map(([lo, hi]) => {
    const idx = bp.map((_, k) => k).filter((k) => topOf(bp[k]) >= lo && topOf(bp[k]) < hi);
    return {
      top_probability_between_percent: `${Math.round(lo * 100)}-${Math.min(100, Math.round(hi * 100))}`,
      matches: idx.length,
      average_stated_percent: idx.length ? Math.round((idx.reduce((s, k) => s + topOf(bp[k]), 0) / idx.length) * 100) : null,
      actually_right_percent: idx.length ? Math.round((idx.filter(hit).length / idx.length) * 100) : null
    };
  });
  const pairs = [[0, 1], [1, 2], [0, 2]];
  let dcHits = 0;
  bp.forEach((p, k) => {
    const sums = pairs.map(([a, b]) => p[a] + p[b]);
    const pick = pairs[sums.indexOf(Math.max(...sums))];
    if (pick.includes(outcome(played[testStart + k]))) dcHits++;
  });

  const tierStats = TIERS.map((t) => {
    const idx = bp.map((_, k) => k).filter((k) => {
      const top = Math.round(topOf(bp[k]) * 100);
      return top >= t.min && top < t.max;
    });
    return {
      key: t.key, label: t.label, min: t.min, max: t.max, matches: idx.length,
      sharePercent: Math.round((idx.length / bp.length) * 100),
      accuracyPercent: idx.length ? Math.round((idx.filter(hit).length / idx.length) * 100) : null
    };
  });
  const stats = {
    modelVersion: MODEL_VERSION, testedAt: isoNow(), matchesTested: bp.length, validationMatches: validationCount,
    brier: testScore.brier, baselineBrier: score(averageTest, testStart).brier, accuracy: testScore.accuracy,
    tiers: tierStats,
    calibration: calibration.map((c) => ({ range: c.top_probability_between_percent, matches: c.matches, stated: c.average_stated_percent, right: c.actually_right_percent }))
  };
  let savedForSite = true;
  try {
    await dbUpsert("model_stats", [{ key: "backtest", value: stats, updated_at: isoNow() }], "key");
  } catch {
    savedForSite = false;
  }

  return {
    saved_for_site: savedForSite,
    tiers: tierStats,
    double_chance_accuracy_percent: Math.round((dcHits / bp.length) * 100),
    confidence_bands: bands,
    calibration,
    matchesInDatabase: played.length,
    matchesTested: bp.length, validationMatches: validationCount, holdout: testScore,
    models,
    best_model_number: best + 1,
    blend_best_model_toward_average: blends,
    baseline_average_outcome: score(averageTest, testStart),
    guessing_one_third_each: score(averageTest.map(() => [1 / 3, 1 / 3, 1 / 3]), testStart)
  };
}

async function fixMissingScores(log: string[], leagueId: number, deadline: number, recentDays?: number, maxChecks = 200): Promise<void> {
  type ScoreCandidate = { id: number; home_score: number | null; away_score: number | null };
  let stale: ScoreCandidate[];

  if (recentDays) {
    // Prioritise fixtures that actually have a missing score. Rotate through the
    // candidate list every 15-minute refresh so one provider record that is still
    // incomplete cannot permanently block older missing results in the league.
    const missing = await dbSelectAll<ScoreCandidate>("fixtures", {
      select: "id,home_score,away_score",
      league_id: `eq.${leagueId}`,
      status: "eq.finished",
      kickoff: `gte.${new Date(Date.now() - recentDays * DAY).toISOString()}`,
      or: "(home_score.is.null,away_score.is.null)",
      order: "kickoff.asc,id.asc"
    });
    if (missing.length > 0) {
      const slot = Math.floor(Date.now() / (15 * 60 * 1000));
      const start = (slot * maxChecks) % missing.length;
      stale = Array.from(
        { length: Math.min(maxChecks, missing.length) },
        (_, i) => missing[(start + i) % missing.length]
      );
    } else {
      // With no missing scores, still spot-check the two latest results for a
      // correction that the provider's list feed may not have surfaced yet.
      stale = await dbSelect<ScoreCandidate>("fixtures", {
        select: "id,home_score,away_score",
        league_id: `eq.${leagueId}`,
        status: "eq.finished",
        kickoff: `gte.${new Date(Date.now() - recentDays * DAY).toISOString()}`,
        order: "kickoff.desc",
        limit: String(Math.min(maxChecks, 2))
      });
    }
  } else {
    stale = await dbSelect<ScoreCandidate>("fixtures", {
      select: "id,home_score,away_score",
      league_id: `eq.${leagueId}`,
      status: "eq.finished",
      or: "(home_score.is.null,away_score.is.null)",
      order: "kickoff.asc,id.asc",
      limit: String(maxChecks)
    });
  }

  if (stale.length === 0) {
    log.push("no finished matches need score reconciliation");
    return;
  }

  let fixed = 0;
  let unchanged = 0;
  let stillMissing = 0;
  let failed = 0;
  await pool(stale, 6, async (f) => {
    if (Date.now() > deadline) {
      failed++;
      return;
    }
    try {
      // Re-read provider detail for missing scores and for the recent spot-check:
      // list-feed scores can lag behind the authoritative event record after full time.
      const e = await bsd<BsdEvent>(`/events/${f.id}/`);
      if (e && e.home_score !== null && e.away_score !== null) {
        if (f.home_score !== e.home_score || f.away_score !== e.away_score) {
          await dbPatch("fixtures", { id: `eq.${f.id}` }, { home_score: e.home_score, away_score: e.away_score, status: e.status, updated_at: isoNow() });
          fixed++;
        } else {
          unchanged++;
        }
      } else {
        stillMissing++;
      }
    } catch {
      failed++;
    }
  });
  log.push(`reconciled ${stale.length} finished matches: ${fixed} scores updated, ${unchanged} already current, ${stillMissing} still missing from provider, ${failed} failed`);
  if (fixed > 0) await refreshPredictions(log, leagueId);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const secret = process.env.CRON_SECRET;
  const authorized = !!secret && (req.headers.get("authorization") === `Bearer ${secret}`);
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });

  const missing = ["BSD_API_KEY", "SUPABASE_URL", "SUPABASE_SECRET_KEY"].filter((k) => !process.env[k]);
  if (missing.length > 0) return Response.json({ error: `missing environment variables: ${missing.join(", ")}` }, { status: 500 });

  const mode = url.searchParams.get("mode") ?? "daily";
  const enabled = await loadEnabledLeagues();

  // Return the enabled league IDs to the scheduled multi-league refresh.
  if (mode === "leagues") {
    return Response.json({ ok: true, leagues: enabled.map(({ id, name }) => ({ id, name })) });
  }

  const leagueParam = url.searchParams.get("league");
  const leagueId = leagueParam ? Number(leagueParam) : PREMIER_LEAGUE_ID;
  if (!Number.isInteger(leagueId) || leagueId <= 0) return Response.json({ error: "invalid league id" }, { status: 400 });
  const league = enabled.find((l) => l.id === leagueId);
  if (!league) {
    return Response.json(
      { error: `league ${leagueId} is not enabled. Add it to the leagues table with enabled = true first.` },
      { status: 400 }
    );
  }
  const log: string[] = [`league: ${league.name} (id ${league.id})`];
  const now = new Date();
  const started = Date.now();
  const deadline = started + 40000;
  const base = `/events/?league_id=${league.id}`;

  try {
    if (mode === "players") {
      const sid = await currentSeasonId(undefined, league.id);
      if (sid === null) throw new Error("no finished matches stored yet for this league");
      if (url.searchParams.get("reset") === "1") {
        await dbPatch("player_season", { season_id: `eq.${sid}` }, { stats_at: null });
        log.push("all players marked for a fresh collection");
      }
      await refreshPlayerStats(sid, 80, deadline, log);
      log.push(`finished in ${Math.round((Date.now() - started) / 1000)} seconds`);
      return Response.json({ ok: true, mode, league: league.name, log });
    } else if (mode === "missing-scores") {
      await fixMissingScores(log, league.id, deadline);
      log.push(`finished in ${Math.round((Date.now() - started) / 1000)} seconds`);
      return Response.json({ ok: true, mode, league: league.name, log });
    } else if (mode === "near") {
      const HOUR = 3600000;
      const window = await bsdList<BsdEvent>(
        `${base}&date_from=${ymd(new Date(now.getTime() - 3 * DAY))}&date_to=${ymd(new Date(now.getTime() + 10 * DAY))}`, 400
      );
      const mine = window.filter((e) => e.league_id === league.id);
      const saved = await ingest(mine, league.id);
      // Reconcile a small recent batch every 15-minute refresh, not just in the daily job.
      await fixMissingScores(log, league.id, deadline, 14, 2);
      const active = mine.filter((e) => {
        const t = new Date(e.event_date).getTime();
        return t > now.getTime() - 3 * HOUR && t < now.getTime() + 3 * HOUR;
      });
      log.push(`saved ${saved} matches, ${active.length} within three hours of kickoff`);
      if (active.length > 0) await enrichBatch(active.map((e) => e.id), false, deadline, log, "matches near kickoff", true);
      // Refresh this league's full upcoming prediction slate on every scheduled pass.
      await refreshPredictions(log, league.id);
      await lockPredictions(log);
      if (active.length === 0) {
        try {
          const sid = await currentSeasonId(undefined, league.id);
          if (sid !== null) await refreshPlayerStats(sid, 12, deadline, log);
        } catch (e) {
          log.push(`player collection skipped: ${e instanceof Error ? e.message.slice(0, 120) : "error"}`);
        }
      }
      log.push(`finished in ${Math.round((Date.now() - started) / 1000)} seconds`);
      return Response.json({ ok: true, mode, league: league.name, log });
    } else if (mode === "predictions") {
      await refreshPredictions(log, league.id);
      log.push(`finished in ${Math.round((Date.now() - started) / 1000)} seconds`);
      return Response.json({ ok: true, mode, league: league.name, log });
    } else if (mode === "backtest") {
      const result = await backtest(league.id);
      return Response.json({ ok: true, mode, league: league.name, result });
    } else if (mode === "backfill") {
      const finished = await bsdList<BsdEvent>(`${base}&status=finished&date_from=${HISTORY_FROM}`, 3400);
      log.push(`finished matches saved: ${await ingest(finished, league.id)}`);
      const upcoming = await bsdList<BsdEvent>(`${base}&status=upcoming&date_from=${ymd(now)}&date_to=${ymd(new Date(now.getTime() + 60 * DAY))}`);
      log.push(`upcoming matches saved: ${await ingest(upcoming, league.id)}`);
      await refreshPredictions(log, league.id);
    } else if (mode === "lineups") {
      const finished = await dbSelect<{ id: number }>("fixtures", {
        select: "id", league_id: `eq.${league.id}`, status: "eq.finished", kickoff: "gte.2026-07-01T00:00:00Z", order: "kickoff.desc", limit: "400"
      });
      const have = await dbSelect<{ fixture_id: number }>("lineups", { select: "fixture_id", limit: "1000" });
      const haveSet = new Set(have.map((h) => h.fixture_id));
      const todo = finished.filter((f) => !haveSet.has(f.id)).slice(0, 40);
      await enrichBatch(todo.map((f) => f.id), false, deadline, log, "lineups of finished matches");
      const stillToDo = finished.filter((f) => !haveSet.has(f.id)).length - todo.length;
      log.push(`finished 2026/27 matches stored: ${finished.length}, with lineups already: ${finished.length - todo.length - Math.max(0, stillToDo)}, still to collect: ${Math.max(0, stillToDo)}`);
    } else {
      const recent = await bsdList<BsdEvent>(`${base}&status=finished&date_from=${ymd(new Date(now.getTime() - 10 * DAY))}`, 400);
      const upcoming = await bsdList<BsdEvent>(
        `${base}&status=upcoming&date_from=${ymd(now)}&date_to=${ymd(new Date(now.getTime() + 30 * DAY))}`, 400
      );
      const window = await bsdList<BsdEvent>(
        `${base}&date_from=${ymd(new Date(now.getTime() - DAY))}&date_to=${ymd(new Date(now.getTime() + DAY))}`, 200
      );
      const notLive = ["notstarted", "scheduled", "upcoming", "finished", "cancelled", "postponed", "abandoned", "suspended", "unresolved"];
      const live = window.filter((e) => e.league_id === league.id && !notLive.includes(String(e.status).toLowerCase()));
      const saved = await ingest([...recent, ...live, ...upcoming], league.id);
      log.push(`saved ${saved} matches (${recent.length} recent, ${live.length} live, ${upcoming.length} upcoming)`);

      const soon = upcoming
        .filter((e) => new Date(e.event_date).getTime() < now.getTime() + 14 * DAY)
        .sort((a, b) => a.event_date.localeCompare(b.event_date));
      await enrichBatch([...live, ...soon].map((e) => e.id), true, deadline, log, "upcoming and live matches", true);
      const justPlayed = recent.filter((e) => new Date(e.event_date).getTime() > now.getTime() - 3 * DAY);
      await enrichBatch(justPlayed.map((e) => e.id), false, deadline, log, "just-played matches");
      await refreshPredictions(log, league.id);
      await fixMissingScores(log, league.id, deadline);
    }
    log.push(`finished in ${Math.round((Date.now() - started) / 1000)} seconds`);
    return Response.json({ ok: true, mode, league: league.name, log });
  } catch (e) {
    log.push(`stopped after ${Math.round((Date.now() - started) / 1000)} seconds`);
    return Response.json({ ok: false, mode, league: league.name, log, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
