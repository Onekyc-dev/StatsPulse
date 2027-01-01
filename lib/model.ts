import { goalOutlook, type GoalOutlook } from "./poisson";

export const MODEL_VERSION = "dixon-coles-xg-rest-player-v2.3";

export type ModelParams = { halfLifeDays: number; priorGames: number };
export const DEFAULT_PARAMS: ModelParams = { halfLifeDays: 365, priorGames: 6 };

export type HistMatch = {
  homeId: number;
  awayId: number;
  homeGoals: number;
  awayGoals: number;
  homeXg?: number | null;
  awayXg?: number | null;
  homeShots?: number | null;
  awayShots?: number | null;
  homeSot?: number | null;
  awaySot?: number | null;
  date: string;
};
export type TeamStrength = {
  att: number; def: number;
  homeAtt: number; homeDef: number;
  awayAtt: number; awayDef: number;
};
export type Strengths = { avgHome: number; avgAway: number; teams: Map<number, TeamStrength>; rho: number };
export type MatchContext = { homeRestDays?: number | null; awayRestDays?: number | null; homeUnavailableAttackXg?: number | null; awayUnavailableAttackXg?: number | null };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type ShotModel = { intercept: number; shots: number; sot: number } | null;

// Ridge-stabilised xG estimator learned only from prior matches supplied to fitStrengths.
// It is activated only with at least 60 team observations to avoid fitting tiny samples.
function fitShotXg(hist: HistMatch[]): ShotModel {
  const samples: Array<[number, number, number]> = [];
  for (const h of hist) {
    if (typeof h.homeXg === "number" && Number.isFinite(h.homeXg) && typeof h.homeShots === "number" && typeof h.homeSot === "number") samples.push([h.homeShots, h.homeSot, h.homeXg]);
    if (typeof h.awayXg === "number" && Number.isFinite(h.awayXg) && typeof h.awayShots === "number" && typeof h.awaySot === "number") samples.push([h.awayShots, h.awaySot, h.awayXg]);
  }
  if (samples.length < 60) return null;
  const a = [[samples.length, 0, 0, 0], [0, 10, 0, 0], [0, 0, 10, 0]];
  for (const [shots, sot, xg] of samples) {
    const x = [1, shots, sot];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) a[i][j] += x[i] * x[j];
      a[i][3] += x[i] * xg;
    }
  }
  for (let i = 0; i < 3; i++) {
    let pivot = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(a[r][i]) > Math.abs(a[pivot][i])) pivot = r;
    if (Math.abs(a[pivot][i]) < 1e-9) return null;
    [a[i], a[pivot]] = [a[pivot], a[i]];
    const d = a[i][i];
    for (let j = i; j < 4; j++) a[i][j] /= d;
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const factor = a[r][i];
      for (let j = i; j < 4; j++) a[r][j] -= factor * a[i][j];
    }
  }
  const [intercept, shots, sot] = [a[0][3], a[1][3], a[2][3]];
  return [intercept, shots, sot].every(Number.isFinite) ? { intercept, shots, sot } : null;
}

/**
 * Recency-weighted attack/defence strengths. xG is blended with goals when
 * verified historical match statistics exist. Home and away team strengths
 * are estimated separately with league-average shrinkage for sparse samples.
 */
export function fitStrengths(hist: HistMatch[], now: Date, params: ModelParams = DEFAULT_PARAMS): Strengths {
  const teams = new Map<number, TeamStrength>();
  if (hist.length === 0) return { avgHome: 1.5, avgAway: 1.2, teams, rho: -0.08 };

  const weightOf = (h: HistMatch) => {
    const ageDays = Math.max(0, (now.getTime() - new Date(h.date).getTime()) / 86400000);
    return Math.pow(0.5, ageDays / params.halfLifeDays);
  };
  const shotModel = fitShotXg(hist);
  const shotEstimate = (shots?: number | null, sot?: number | null) =>
    shotModel && typeof shots === "number" && typeof sot === "number"
      ? clamp(shotModel.intercept + shotModel.shots * shots + shotModel.sot * sot, 0.1, 4.5)
      : null;
  const targets = (h: HistMatch) => {
    const homeXg = typeof h.homeXg === "number" && Number.isFinite(h.homeXg) ? h.homeXg : shotEstimate(h.homeShots, h.homeSot);
    const awayXg = typeof h.awayXg === "number" && Number.isFinite(h.awayXg) ? h.awayXg : shotEstimate(h.awayShots, h.awaySot);
    return {
      home: homeXg !== null ? 0.65 * homeXg + 0.35 * h.homeGoals : h.homeGoals,
      away: awayXg !== null ? 0.65 * awayXg + 0.35 * h.awayGoals : h.awayGoals
    };
  };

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

  type Acc = { gf: number; ga: number; n: number; hgf: number; hga: number; hn: number; agf: number; aga: number; an: number };
  const acc = new Map<number, Acc>();
  const add = (id: number, gf: number, ga: number, w: number, side: "home" | "away") => {
    const a = acc.get(id) ?? { gf: 0, ga: 0, n: 0, hgf: 0, hga: 0, hn: 0, agf: 0, aga: 0, an: 0 };
    a.gf += w * gf; a.ga += w * ga; a.n += w;
    if (side === "home") { a.hgf += w * gf; a.hga += w * ga; a.hn += w; }
    else { a.agf += w * gf; a.aga += w * ga; a.an += w; }
    acc.set(id, a);
  };
  for (const h of hist) {
    const w = weightOf(h);
    const t = targets(h);
    add(h.homeId, t.home, t.away, w, "home");
    add(h.awayId, t.away, t.home, w, "away");
  }
  for (const [id, a] of acc) {
    teams.set(id, {
      att: (a.gf + params.priorGames * m) / ((a.n + params.priorGames) * m),
      def: (a.ga + params.priorGames * m) / ((a.n + params.priorGames) * m),
      homeAtt: (a.hgf + params.priorGames * avgHome) / ((a.hn + params.priorGames) * avgHome),
      homeDef: (a.hga + params.priorGames * avgAway) / ((a.hn + params.priorGames) * avgAway),
      awayAtt: (a.agf + params.priorGames * avgAway) / ((a.an + params.priorGames) * avgAway),
      awayDef: (a.aga + params.priorGames * avgHome) / ((a.an + params.priorGames) * avgHome)
    });
  }

  // Estimate Dixon-Coles rho from training history only using a small
  // likelihood grid. Require a sufficient sample and shrink toward zero.
  let rho = 0;
  if (hist.length >= 100) {
    const poissonPmf = (k: number, lambda: number) => {
      let p = Math.exp(-lambda);
      for (let n = 1; n <= k; n++) p *= lambda / n;
      return Math.max(1e-12, p);
    };
    const lowScores = hist.flatMap((match) => {
      if (match.homeGoals > 1 || match.awayGoals > 1) return [];
      const h = teams.get(match.homeId);
      const a = teams.get(match.awayId);
      return [{
        homeGoals: match.homeGoals, awayGoals: match.awayGoals,
        hx: clamp(avgHome * (h?.homeAtt ?? 1) * (a?.awayDef ?? 1), 0.2, 4.5),
        ax: clamp(avgAway * (a?.awayAtt ?? 1) * (h?.homeDef ?? 1), 0.2, 4.5),
        weight: weightOf(match)
      }];
    });
    let bestLoss = Number.POSITIVE_INFINITY;
    for (let step = -40; step <= 40; step++) {
      const candidate = step / 200;
      let loss = 0;
      for (const match of lowScores) {
        let tau = 1;
        if (match.homeGoals === 0 && match.awayGoals === 0) tau = 1 - match.hx * match.ax * candidate;
        else if (match.homeGoals === 0 && match.awayGoals === 1) tau = 1 + match.hx * candidate;
        else if (match.homeGoals === 1 && match.awayGoals === 0) tau = 1 + match.ax * candidate;
        else if (match.homeGoals === 1 && match.awayGoals === 1) tau = 1 - candidate;
        if (tau <= 0) { loss = Number.POSITIVE_INFINITY; break; }
        loss -= match.weight * Math.log(tau);
      }
      if (loss < bestLoss) { bestLoss = loss; rho = candidate; }
    }
    rho *= hist.length / (hist.length + 250);
  }
  return { avgHome, avgAway, teams, rho };
}

export function expectedGoals(s: Strengths, homeId: number, awayId: number) {
  const neutral: TeamStrength = { att: 1, def: 1, homeAtt: 1, homeDef: 1, awayAtt: 1, awayDef: 1 };
  const h = s.teams.get(homeId) ?? neutral;
  const a = s.teams.get(awayId) ?? neutral;
  return {
    homeXg: clamp(s.avgHome * h.homeAtt * a.awayDef, 0.2, 4.5),
    awayXg: clamp(s.avgAway * a.awayAtt * h.homeDef, 0.2, 4.5)
  };
}

export function predict(s: Strengths, homeId: number, awayId: number, context: MatchContext = {}): { homeXg: number; awayXg: number; outlook: GoalOutlook } {
  const base = expectedGoals(s, homeId, awayId);
  const fatigue = (days?: number | null) => days === null || days === undefined ? 1 : 1 - clamp((4 - days) * 0.015, 0, 0.06);
  const homeRest = fatigue(context.homeRestDays);
  const awayRest = fatigue(context.awayRestDays);
  const homeXg = base.homeXg * homeRest * (1 + (1 - awayRest) * 0.45)
    - clamp(context.homeUnavailableAttackXg ?? 0, 0, 0.2);
  const awayXg = base.awayXg * awayRest * (1 + (1 - homeRest) * 0.45)
    - clamp(context.awayUnavailableAttackXg ?? 0, 0, 0.2);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const hx = r2(clamp(homeXg, 0.2, 4.5));
  const ax = r2(clamp(awayXg, 0.2, 4.5));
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
