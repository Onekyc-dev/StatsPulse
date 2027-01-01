import { goalOutlook, type GoalOutlook } from "./poisson";

export const MODEL_VERSION = "dixon-coles-xg-v2.0";

export type ModelParams = { halfLifeDays: number; priorGames: number };
export const DEFAULT_PARAMS: ModelParams = { halfLifeDays: 365, priorGames: 6 };

export type HistMatch = {
  homeId: number;
  awayId: number;
  homeGoals: number;
  awayGoals: number;
  homeXg?: number | null;
  awayXg?: number | null;
  date: string;
};
export type TeamStrength = { att: number; def: number; homeAtt: number; homeDef: number; awayAtt: number; awayDef: number };
export type Strengths = { avgHome: number; avgAway: number; teams: Map<number, TeamStrength>; rho: number };\nexport type MatchContext = { homeRestDays?: number | null; awayRestDays?: number | null };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Recency-weighted team strengths, with xG blended into the target when verified
 * match statistics exist. Goals remain in the blend to retain outcome information.
 * Dixon-Coles rho adjusts low-score dependence; it is deliberately conservative
 * pending league-specific out-of-sample estimation.
 */
export function fitStrengths(hist: HistMatch[], now: Date, params: ModelParams = DEFAULT_PARAMS): Strengths {
  const teams = new Map<number, TeamStrength>();
  if (hist.length === 0) return { avgHome: 1.5, avgAway: 1.2, teams, rho: -0.08 };

  const weightOf = (h: HistMatch) => {
    const ageDays = Math.max(0, (now.getTime() - new Date(h.date).getTime()) / 86400000);
    return Math.pow(0.5, ageDays / params.halfLifeDays);
  };
  const targets = (h: HistMatch) => ({
    home: typeof h.homeXg === "number" && Number.isFinite(h.homeXg) ? 0.65 * h.homeXg + 0.35 * h.homeGoals : h.homeGoals,
    away: typeof h.awayXg === "number" && Number.isFinite(h.awayXg) ? 0.65 * h.awayXg + 0.35 * h.awayGoals : h.awayGoals
  });

  let W = 0, hg = 0, ag = 0;
  for (const h of hist) {
    const w = weightOf(h);
    const t = targets(h);
    W += w;
    hg += w * t.home;
    ag += w * t.away;
  }
  const avgHome = hg / W;
  const avgAway = ag / W;
  const m = Math.max(0.1, (avgHome + avgAway) / 2);

  const acc = new Map<number, { gf: number; ga: number; n: number }>();
  const add = (id: number, gf: number, ga: number, w: number) => {
    const a = acc.get(id) ?? { gf: 0, ga: 0, n: 0 };
    a.gf += w * gf;
    a.ga += w * ga;
    a.n += w;
    acc.set(id, a);
  };
  for (const h of hist) {
    const w = weightOf(h);
    const t = targets(h);
    add(h.homeId, t.home, t.away, w);
    add(h.awayId, t.away, t.home, w);
  }
  for (const [id, a] of acc) {
    teams.set(id, {
      att: (a.gf + params.priorGames * m) / ((a.n + params.priorGames) * m),
      def: (a.ga + params.priorGames * m) / ((a.n + params.priorGames) * m)
    });
  }
  return { avgHome, avgAway, teams, rho: -0.08 };
}

export function expectedGoals(s: Strengths, homeId: number, awayId: number) {
  const h = s.teams.get(homeId) ?? { att: 1, def: 1 };
  const a = s.teams.get(awayId) ?? { att: 1, def: 1 };
  return {
    homeXg: clamp(s.avgHome * h.att * a.def, 0.2, 4.5),
    awayXg: clamp(s.avgAway * a.att * h.def, 0.2, 4.5)
  };
}

export function predict(s: Strengths, homeId: number, awayId: number): { homeXg: number; awayXg: number; outlook: GoalOutlook } {
  const { homeXg, awayXg } = expectedGoals(s, homeId, awayId);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const hx = r2(homeXg);
  const ax = r2(awayXg);
  return { homeXg: hx, awayXg: ax, outlook: goalOutlook(hx, ax, s.rho) };
}

/** 0-10 rating where 5 is the league average. */
export function attackRating(s: Strengths, teamId: number): number {
  const t = s.teams.get(teamId);
  return Math.round(clamp(5 + 6 * ((t?.att ?? 1) - 1), 0.5, 9.9) * 10) / 10;
}
export function defenceRating(s: Strengths, teamId: number): number {
  const t = s.teams.get(teamId);
  return Math.round(clamp(5 + 6 * (1 - (t?.def ?? 1)), 0.5, 9.9) * 10) / 10;
}
