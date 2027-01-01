import { dbSelect, dbSelectAll } from "./supabase";
import { bsd } from "./bsd";
import { deriveStatus, formatKickoff } from "./format";
import { attackRating, defenceRating, fitStrengths, type Strengths } from "./model";
import { slugify } from "./teamMeta";
import { parseTeamLineup, type TeamLineup } from "./lineups";
import { absenceImpact, computeStability } from "./stability";
import { PREMIER_LEAGUE_ID } from "./leagues";
import type { Absence, H2H, Match, ModelStats, ProviderView, Result, TeamView, TimelineEvent } from "./types";

const HISTORY_FROM = "2022-08-01T00:00:00Z";
const CACHE = 15;

type FixtureRow = {
  id: number;
  league_id?: number;
  round_number: number | null;
  kickoff: string;
  status: string;
  home_team_id: number;
  away_team_id: number;
  home_score: number | null;
  away_score: number | null;
};
type TeamRow = { id: number; name: string; short: string; color: string };
type AbsenceRow = { fixture_id: number; side: "home" | "away"; player_id: number; player_name: string; status: string | null; reason: string | null };
type PredRow = {
  fixture_id: number; model_version: string; home_xg: number; away_xg: number;
  p_home: number; p_draw: number; p_away: number; btts: number; over15: number; over25: number; over35: number; home_over05: number; home_over15: number; away_over05: number; away_over15: number;
  likely_home: number; likely_away: number; created_at: string; updated_at: string; locked_at: string | null;
};
type LineupRow = { fixture_id: number; lineup_status: string; raw?: unknown };

const FIXTURE_COLS = "id,round_number,kickoff,status,home_team_id,away_team_id,home_score,away_score";

function resultFor(f: FixtureRow, teamId: number): Result | null {
  if (f.home_score === null || f.away_score === null) return null;
  const mine = f.home_team_id === teamId ? f.home_score : f.away_score;
  const theirs = f.home_team_id === teamId ? f.away_score : f.home_score;
  return mine > theirs ? "W" : mine === theirs ? "D" : "L";
}

type Ctx = {
  teams: Map<number, TeamRow>;
  finished: FixtureRow[];
  strengths: Strengths;
  absences: AbsenceRow[];
  preds: Map<number, PredRow>;
  lineups: Map<number, LineupRow>;
  providerRaw: Map<number, unknown>;
};

function teamView(teamId: number, before: string, ctx: Ctx, absences: Absence[]): TeamView {
  const t = ctx.teams.get(teamId);
  const played = ctx.finished
    .filter((f) => (f.home_team_id === teamId || f.away_team_id === teamId) && f.kickoff < before)
    .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
    .slice(-5);
  const form = played.map((f) => resultFor(f, teamId)).filter((r): r is Result => r !== null);
  let gf = 0, ga = 0;
  for (const f of played) {
    gf += f.home_team_id === teamId ? f.home_score ?? 0 : f.away_score ?? 0;
    ga += f.home_team_id === teamId ? f.away_score ?? 0 : f.home_score ?? 0;
  }
  return {
    id: teamId,
    name: t?.name ?? `Team ${teamId}`,
    short: t?.short ?? "???",
    color: t?.color ?? "#5b6b73",
    form,
    avgScored: played.length ? Math.round((gf / played.length) * 10) / 10 : null,
    avgConceded: played.length ? Math.round((ga / played.length) * 10) / 10 : null,
    attack: attackRating(ctx.strengths, teamId),
    defence: defenceRating(ctx.strengths, teamId),
    absences,
    stability: null
  };
}

function providerView(raw: unknown): ProviderView {
  try {
    const mr = (raw as { markets?: { match_result?: { prob_home?: number; prob_draw?: number; prob_away?: number } } })
      .markets?.match_result;
    if (!mr || mr.prob_home === undefined || mr.prob_draw === undefined || mr.prob_away === undefined) return null;
    return { homeWin: Math.round(mr.prob_home), draw: Math.round(mr.prob_draw), awayWin: Math.round(mr.prob_away) };
  } catch {
    return null;
  }
}

function buildMatch(f: FixtureRow, ctx: Ctx, now: Date, leagueName: string): Match {
  const home = ctx.teams.get(f.home_team_id);
  const away = ctx.teams.get(f.away_team_id);
  const abs = (side: "home" | "away"): Absence[] =>
    ctx.absences
      .filter((a) => a.fixture_id === f.id && a.side === side)
      .map((a) => ({ id: a.player_id, name: a.player_name, status: a.status ?? "unavailable", reason: a.reason ?? "", impact: null, started: null, of: null }));
  const p = ctx.preds.get(f.id);
  const lu = ctx.lineups.get(f.id);
  const { dateLabel, time } = formatKickoff(f.kickoff);
  const status = deriveStatus(f.status, f.kickoff, now);

  return {
    id: f.id,
    slug: `${slugify(home?.name ?? "home")}-v-${slugify(away?.name ?? "away")}-${f.id}`,
    competition: leagueName,
    matchday: f.round_number,
    kickoff: f.kickoff,
    dateLabel,
    time,
    status,
    score: f.home_score !== null && f.away_score !== null ? { home: f.home_score, away: f.away_score } : null,
    home: teamView(f.home_team_id, f.kickoff, ctx, abs("home")),
    away: teamView(f.away_team_id, f.kickoff, ctx, abs("away")),
    outlook: p
      ? {
          homeXg: Number(p.home_xg),
          awayXg: Number(p.away_xg),
          homeWin: p.p_home,
          draw: p.p_draw,
          awayWin: p.p_away,
          btts: p.btts,
          over15: p.over15,
          over25: p.over25,
          over35: p.over35,
          homeOver05: p.home_over05,
          homeOver15: p.home_over15,
          awayOver05: p.away_over05,
          awayOver15: p.away_over15,
          likelyScore: [p.likely_home, p.likely_away]
        }
      : null,
    lineupStatus: lu?.lineup_status ?? "unknown",
    lineupRaw: lu?.raw ?? null,
    ledger: p ? { modelVersion: p.model_version, createdAt: p.created_at, updatedAt: p.updated_at, lockedAt: p.locked_at } : null,
    provider: ctx.providerRaw.has(f.id) ? providerView(ctx.providerRaw.get(f.id)) : null,
    timeline: []
  };
}

async function loadContext(
  fixtureIds: number[],
  withRaw: boolean,
  leagueId: number,
  teamIds: number[],
  lightweight = false
): Promise<Ctx> {
  const idList = `in.(${fixtureIds.join(",") || "0"})`;
  const [teams, finished, absences, preds, lineups, provider] = await Promise.all([
    // Only fetch the clubs actually involved in these fixtures, not a flat, capped
    // batch across every league (that silently dropped teams once the shared
    // teams table grew past the old fixed limit).
    teamIds.length
      ? dbSelect<TeamRow>("teams", { select: "id,name,short,color", id: `in.(${teamIds.join(",")})` }, { revalidate: CACHE })
      : Promise.resolve([] as TeamRow[]),
    lightweight
      ? Promise.resolve([] as FixtureRow[])
      : dbSelectAll<FixtureRow>(
          "fixtures",
          { select: FIXTURE_COLS, league_id: `eq.${leagueId}`, status: "eq.finished", kickoff: `gte.${HISTORY_FROM}`, order: "kickoff.asc,id.asc" },
          { revalidate: CACHE }
        ),
    lightweight
      ? Promise.resolve([] as AbsenceRow[])
      : dbSelect<AbsenceRow>("absences", { select: "fixture_id,side,player_id,player_name,status,reason", fixture_id: idList, limit: "1000" }, { revalidate: CACHE }),
    lightweight
      ? Promise.resolve([] as PredRow[])
      : dbSelect<PredRow>("predictions", { select: "*", fixture_id: idList, limit: "1000" }, { revalidate: CACHE }),
    lightweight
      ? Promise.resolve([] as LineupRow[])
      : dbSelect<LineupRow>("lineups", { select: withRaw ? "fixture_id,lineup_status,raw" : "fixture_id,lineup_status", fixture_id: idList, limit: "1000" }, { revalidate: CACHE }),
    withRaw && !lightweight
      ? dbSelect<{ fixture_id: number; raw: unknown }>("provider_predictions", { select: "fixture_id,raw", fixture_id: idList }, { revalidate: CACHE })
      : Promise.resolve([] as { fixture_id: number; raw: unknown }[])
  ]);

  const hist = lightweight
    ? []
    : finished
        .filter((f) => f.home_score !== null && f.away_score !== null)
        .map((f) => ({ homeId: f.home_team_id, awayId: f.away_team_id, homeGoals: f.home_score as number, awayGoals: f.away_score as number, date: f.kickoff }));

  return {
    teams: new Map(teams.map((t) => [t.id, t])),
    finished,
    strengths: fitStrengths(hist, new Date()),
    absences,
    // If a match has predictions from more than one model version, the newest one is shown.
    preds: new Map([...preds].sort((a, b) => a.updated_at.localeCompare(b.updated_at)).map((p) => [p.fixture_id, p])),
    lineups: new Map(lineups.map((l) => [l.fixture_id, l])),
    providerRaw: new Map(provider.map((p) => [p.fixture_id, p.raw]))
  };
}

export async function loadMatches(
  daysBack: number,
  daysAhead: number,
  leagueId: number = PREMIER_LEAGUE_ID,
  leagueName = "Premier League",
  options: { lightweight?: boolean } = {}
): Promise<{ matches: Match[]; error: string | null }> {
  try {
    const now = new Date();
    const from = new Date(now.getTime() - daysBack * 86400000).toISOString();
    const to = new Date(now.getTime() + daysAhead * 86400000).toISOString();
    const rows = await dbSelectAll<FixtureRow>(
      "fixtures",
      { select: FIXTURE_COLS, league_id: `eq.${leagueId}`, kickoff: [`gte.${from}`, `lt.${to}`], order: "kickoff.asc,id.asc" },
      { revalidate: CACHE }
    );
    const teamIds = Array.from(new Set(rows.flatMap((r) => [r.home_team_id, r.away_team_id])));
    const ctx = await loadContext(rows.map((r) => r.id), false, leagueId, teamIds, options.lightweight === true);
    return { matches: rows.map((r) => buildMatch(r, ctx, now, leagueName)), error: null };
  } catch (e) {
    return { matches: [], error: e instanceof Error ? e.message : String(e) };
  }
}


/** Loads upcoming fixtures and stored model outputs across every enabled league. */
export async function loadUpcomingPredictions(daysAhead = 30): Promise<{ matches: Array<Match & { country: string }>; error: string | null }> {
  try {
    const { loadEnabledLeagues } = await import("./leagues");
    const leagues = await loadEnabledLeagues();
    const now = new Date();
    const rows = await dbSelectAll<HomeFixtureRow>("fixtures", {
      select: `league_id,${FIXTURE_COLS}`,
      league_id: `in.(${leagues.map((l) => l.id).join(",")})`,
      kickoff: [`gte.${now.toISOString()}`, `lt.${new Date(now.getTime() + daysAhead * 86400000).toISOString()}`],
      order: "kickoff.asc,id.asc"
    }, { revalidate: CACHE });
    if (!rows.length) return { matches: [], error: null };
    const fixtureIds = rows.map(r => r.id);
    const teamIds = Array.from(new Set(rows.flatMap(r => [r.home_team_id, r.away_team_id])));
    const [teamRows, predRows, lineupRows, absenceRows] = await Promise.all([
      dbSelect<TeamRow>("teams", { select: "id,name,short,color", id: `in.(${teamIds.join(",")})` }, { revalidate: CACHE }),
      dbSelect<PredRow>("predictions", { select: "*", fixture_id: `in.(${fixtureIds.join(",")})`, limit: "2000" }, { revalidate: CACHE }),
      dbSelect<LineupRow>("lineups", { select: "fixture_id,lineup_status", fixture_id: `in.(${fixtureIds.join(",")})`, limit: "2000" }, { revalidate: CACHE }),
      dbSelect<AbsenceRow>("absences", { select: "fixture_id,side,player_id,player_name,status,reason", fixture_id: `in.(${fixtureIds.join(",")})`, limit: "2000" }, { revalidate: CACHE })
    ]);
    const latest = new Map<number, PredRow>();
    for (const p of [...predRows].sort((a,b) => a.updated_at.localeCompare(b.updated_at))) latest.set(p.fixture_id,p);
    const ctx: Ctx = {
      teams: new Map(teamRows.map(t => [t.id,t])), finished: [], strengths: fitStrengths([],now),
      absences: absenceRows, preds: latest, lineups: new Map(lineupRows.map(l => [l.fixture_id,l])), providerRaw: new Map()
    };
    const leagueById = new Map(leagues.map(l => [l.id,l]));
    return { matches: rows.flatMap(row => {
      const league = leagueById.get(row.league_id);
      return league && latest.has(row.id) ? [{ ...buildMatch(row,ctx,now,league.name), country: league.country }] : [];
    }), error: null };
  } catch (e) {
    return { matches: [], error: e instanceof Error ? e.message : String(e) };
  }
}

type HomeFixtureRow = FixtureRow & { league_id: number };

/** Loads homepage fixtures and teams in shared queries across all enabled leagues. */
export async function loadHomeMatches(daysBack: number, daysAhead: number, leagues: Array<{ id: number; name: string; country: string }>): Promise<{ matches: Array<Match & { country: string }>; error: string | null }> {
  if (leagues.length === 0) return { matches: [], error: null };
  try {
    const now = new Date();
    const from = new Date(now.getTime() - daysBack * 86400000).toISOString();
    const to = new Date(now.getTime() + daysAhead * 86400000).toISOString();
    const ids = leagues.map((league) => league.id);
    const rows = await dbSelectAll<HomeFixtureRow>("fixtures", {
      select: `league_id,${FIXTURE_COLS}`,
      league_id: `in.(${ids.join(",")})`,
      kickoff: [`gte.${from}`, `lt.${to}`],
      order: "kickoff.asc,id.asc"
    }, { revalidate: CACHE });
    const teamIds = Array.from(new Set(rows.flatMap((row) => [row.home_team_id, row.away_team_id])));
    const teamRows = teamIds.length ? await dbSelect<TeamRow>("teams", {
      select: "id,name,short,color", id: `in.(${teamIds.join(",")})`
    }, { revalidate: CACHE }) : [];
    const teams = new Map(teamRows.map((team) => [team.id, team]));
    const leagueById = new Map(leagues.map((league) => [league.id, league]));
    const contexts = new Map<number, Ctx>();
    const matches = rows.flatMap((row) => {
      const league = leagueById.get(row.league_id);
      if (!league) return [];
      let ctx = contexts.get(row.league_id);
      if (!ctx) {
        ctx = { teams, finished: [], strengths: fitStrengths([], now), absences: [], preds: new Map(), lineups: new Map(), providerRaw: new Map() };
        contexts.set(row.league_id, ctx);
      }
      return [{ ...buildMatch(row, ctx, now, league.name), country: league.country }];
    });
    return { matches, error: null };
  } catch (e) {
    return { matches: [], error: e instanceof Error ? e.message : String(e) };
  }
}
export async function loadMatch(
  id: number,
  leagueId: number = PREMIER_LEAGUE_ID,
  leagueName = "Premier League"
): Promise<{ match: Match | null; h2h: H2H | null; error: string | null }> {
  try {
    // Resolve the competition from the fixture itself. Never assume the
    // Premier League for a match opened from another competition.
    const rows = await dbSelect<FixtureRow>("fixtures", { select: `${FIXTURE_COLS},league_id`, id: `eq.${id}` }, { revalidate: CACHE });
    if (rows.length === 0) return { match: null, h2h: null, error: null };
    const actualLeagueId = rows[0].league_id ?? leagueId;
    const [leagueRows, ctx] = await Promise.all([
      rows[0].league_id
        ? dbSelect<{ id: number; name: string }>("leagues", { select: "id,name", id: `eq.${actualLeagueId}` }, { revalidate: 300 })
        : Promise.resolve([] as { id: number; name: string }[]),
      loadContext([id], true, actualLeagueId, [rows[0].home_team_id, rows[0].away_team_id])
    ]);
    const actualLeagueName = leagueRows[0]?.name ?? leagueName;
    const match = buildMatch(rows[0], ctx, new Date(), actualLeagueName);
    const [ , timeline, h2h ] = await Promise.all([
      addLineupIntelligence(match, rows[0], ctx),
      loadTimeline(match),
      loadH2H(id)
    ]);
    match.timeline = timeline;
    return { match, h2h, error: null };
  } catch (e) {
    return { match: null, h2h: null, error: e instanceof Error ? e.message : String(e) };
  }
}

type EventRow = {
  side: "home" | "away"; kind: string; formation: string | null;
  players_in: string[]; players_out: string[]; created_at: string;
};

function eventText(e: EventRow, team: string): string {
  const inn = e.players_in.join(", ");
  const out = e.players_out.join(", ");
  const n = Math.max(e.players_in.length, e.players_out.length);
  if (e.kind === "predicted") return `${team}: predicted XI published${e.formation ? ` (${e.formation})` : ""}.`;
  if (e.kind === "confirmed") {
    return n === 0
      ? `${team}: confirmed XI announced, the same as the predicted XI.`
      : `${team}: confirmed XI announced, ${n} ${n === 1 ? "change" : "changes"} from the predicted XI. In: ${inn}. Out: ${out}.`;
  }
  return n === 0
    ? `${team}: formation changed${e.formation ? ` to ${e.formation}` : ""}.`
    : `${team}: XI updated. In: ${inn}. Out: ${out}.`;
}

async function loadTimeline(match: Match): Promise<TimelineEvent[]> {
  try {
    const rows = await dbSelect<EventRow>(
      "lineup_events",
      { select: "side,kind,formation,players_in,players_out,created_at", fixture_id: `eq.${match.id}`, order: "created_at.desc", limit: "30" },
      { revalidate: CACHE }
    );
    return rows.map((e) => {
      const team = e.side === "home" ? match.home.name : match.away.name;
      return { at: e.created_at, team, kind: e.kind, text: eventText(e, team) };
    });
  } catch {
    return []; // the table may not exist yet
  }
}

/** Adds absence impact and the stability score, using the lineups stored for each team's earlier matches. */
async function addLineupIntelligence(match: Match, f: FixtureRow, ctx: Ctx): Promise<void> {
  const earlier = (teamId: number) =>
    ctx.finished
      .filter((x) => (x.home_team_id === teamId || x.away_team_id === teamId) && x.kickoff < f.kickoff)
      .sort((a, b) => b.kickoff.localeCompare(a.kickoff))
      .slice(0, 5);
  const homeFx = earlier(f.home_team_id);
  const awayFx = earlier(f.away_team_id);
  const ids = [...new Set([...homeFx, ...awayFx].map((x) => x.id))];
  if (ids.length === 0) return;

  const rows = await dbSelect<{ fixture_id: number; raw: unknown }>(
    "lineups",
    { select: "fixture_id,raw", fixture_id: `in.(${ids.join(",")})`, limit: "50" },
    { revalidate: CACHE }
  );
  const rawById = new Map(rows.map((r) => [r.fixture_id, r.raw]));
  const lineupsOf = (teamId: number, fx: FixtureRow[]): TeamLineup[] =>
    fx.flatMap((x) => {
      const l = parseTeamLineup(rawById.get(x.id), x.home_team_id === teamId ? "home" : "away");
      return l ? [l] : [];
    });

  const apply = (team: TeamView, side: "home" | "away", prev: TeamLineup[]) => {
    team.absences = team.absences.map((a) => {
      const r = absenceImpact(a.id, prev);
      return { ...a, impact: r.impact, started: r.impact === "Unknown" && r.of === 0 ? null : r.started, of: r.of };
    });
    const cur = parseTeamLineup(match.lineupRaw, side);
    const out = team.absences.filter((a) => a.reason !== "coach_decision" && a.status !== "coach_decision").map((a) => a.id);
    if (cur) team.stability = computeStability(cur, prev, out);
  };
  apply(match.home, "home", lineupsOf(f.home_team_id, homeFx));
  apply(match.away, "away", lineupsOf(f.away_team_id, awayFx));
}

async function loadH2H(id: number): Promise<H2H | null> {
  try {
    const r = await bsd<{
      total_matches?: number; home_wins?: number; draws?: number; away_wins?: number; avg_total_goals?: number;
      recent_matches?: { date?: string; home?: string; away?: string; score?: string }[];
    }>(`/events/${id}/h2h/`, { revalidate: 3600 });
    if (!r || !r.total_matches) return null;
    return {
      total: r.total_matches,
      homeWins: r.home_wins ?? 0,
      draws: r.draws ?? 0,
      awayWins: r.away_wins ?? 0,
      avgGoals: typeof r.avg_total_goals === "number" ? Math.round(r.avg_total_goals * 10) / 10 : null,
      recent: (r.recent_matches ?? []).slice(0, 6).map((m) => ({
        date: m.date ?? "", home: m.home ?? "", away: m.away ?? "", score: m.score ?? ""
      }))
    };
  } catch {
    return null;
  }
}

/** The latest backtest, saved by the sync job. Null until it has been run once. */
export async function loadModelStats(): Promise<ModelStats | null> {
  try {
    const rows = await dbSelect<{ value: ModelStats }>("model_stats", { select: "value", key: "eq.backtest", limit: "1" }, { revalidate: 300 });
    return rows[0]?.value ?? null;
  } catch {
    return null;
  }
}

export type TrackRecord = { n: number; accuracy: number; brier: number };

/** How well locked predictions did on matches that have finished. */
export async function loadTrackRecord(): Promise<TrackRecord | null> {
  try {
    const all = await dbSelect<PredRow>("predictions", { select: "*", locked_at: "not.is.null", limit: "1000" }, { revalidate: CACHE });
    const newest = new Map<number, PredRow>();
    for (const p of [...all].sort((a, b) => a.updated_at.localeCompare(b.updated_at))) newest.set(p.fixture_id, p);
    const preds = [...newest.values()];
    if (preds.length === 0) return null;
    const fx = await dbSelect<FixtureRow>(
      "fixtures",
      { select: FIXTURE_COLS, id: `in.(${preds.map((p) => p.fixture_id).join(",")})`, status: "eq.finished", limit: "1000" },
      { revalidate: CACHE }
    );
    const byId = new Map(fx.map((f) => [f.id, f]));
    let n = 0, hits = 0, brier = 0;
    for (const p of preds) {
      const f = byId.get(p.fixture_id);
      if (!f || f.home_score === null || f.away_score === null) continue;
      const out = f.home_score > f.away_score ? 0 : f.home_score === f.away_score ? 1 : 2;
      const probs = [p.p_home / 100, p.p_draw / 100, p.p_away / 100];
      brier += probs.reduce((s, pr, i) => s + (pr - (i === out ? 1 : 0)) ** 2, 0);
      if (probs.indexOf(Math.max(...probs)) === out) hits++;
      n++;
    }
    if (n === 0) return null;
    return { n, accuracy: Math.round((hits / n) * 100), brier: Math.round((brier / n) * 1000) / 1000 };
  } catch {
    return null;
  }
}
