/**
 * Baseline goal model.
 * Each team's expected goals (xG) feeds a Poisson distribution; combining the
 * two gives the probability of every scoreline, which we sum into markets.
 * This is a starting baseline, to be backtested before it is shown as a prediction.
 */
const MAX_GOALS = 8;

export type GoalOutlook = {
  homeWin: number; // whole percentages, homeWin + draw + awayWin = 100
  draw: number;
  awayWin: number;
  btts: number;
  over25: number;
  over15: number;
  over35: number;
  homeOver05: number;
  homeOver15: number;
  awayOver05: number;
  awayOver15: number;
  likelyScore: [number, number];
  likelyScoreChance: number;
};

function poissonSeries(lambda: number): number[] {
  const out: number[] = [];
  let p = Math.exp(-lambda);
  out.push(p);
  for (let k = 1; k <= MAX_GOALS; k++) {
    p = (p * lambda) / k;
    out.push(p);
  }
  return out;
}

/** Rounds shares that sum to 1 into whole percentages that sum to exactly 100. */
export function roundToHundred(shares: number[]): number[] {
  const scaled = shares.map((s) => s * 100);
  const floors = scaled.map((v) => Math.floor(v));
  let remainder = 100 - floors.reduce((a, b) => a + b, 0);
  const order = scaled
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (remainder <= 0) break;
    floors[i] += 1;
    remainder -= 1;
  }
  return floors;
}

export function goalOutlook(homeXg: number, awayXg: number, rho = 0): GoalOutlook {
  const h = poissonSeries(homeXg);
  const a = poissonSeries(awayXg);

  let home = 0, draw = 0, away = 0, btts = 0, over15 = 0, over25 = 0, over35 = 0, homeOver05 = 0, homeOver15 = 0, awayOver05 = 0, awayOver15 = 0, total = 0;
  let best = 0;
  let bestScore: [number, number] = [0, 0];

  for (let i = 0; i <= MAX_GOALS; i++) {
    for (let j = 0; j <= MAX_GOALS; j++) {
      // Dixon-Coles correction adjusts the four low-score cells to account\n      // for dependence that independent Poisson goal counts miss.\n      let tau = 1;\n      if (i === 0 && j === 0) tau = 1 - homeXg * awayXg * rho;\n      else if (i === 0 && j === 1) tau = 1 + homeXg * rho;\n      else if (i === 1 && j === 0) tau = 1 + awayXg * rho;\n      else if (i === 1 && j === 1) tau = 1 - rho;\n      const p = h[i] * a[j] * Math.max(0.05, tau);
      total += p;
      if (i > j) home += p;
      else if (i === j) draw += p;
      else away += p;
      if (i > 0 && j > 0) btts += p;
      if (i + j >= 2) over15 += p;
      if (i + j >= 3) over25 += p;
      if (i + j >= 4) over35 += p;
      if (i >= 1) homeOver05 += p;
      if (i >= 2) homeOver15 += p;
      if (j >= 1) awayOver05 += p;
      if (j >= 2) awayOver15 += p;
      if (p > best) {
        best = p;
        bestScore = [i, j];
      }
    }
  }

  const [homeWin, drawPct, awayWin] = roundToHundred([home / total, draw / total, away / total]);

  return {
    homeWin,
    draw: drawPct,
    awayWin,
    btts: Math.round((btts / total) * 100),
    over15: Math.round((over15 / total) * 100),
    over25: Math.round((over25 / total) * 100),
    over35: Math.round((over35 / total) * 100),
    homeOver05: Math.round((homeOver05 / total) * 100),
    homeOver15: Math.round((homeOver15 / total) * 100),
    awayOver05: Math.round((awayOver05 / total) * 100),
    awayOver15: Math.round((awayOver15 / total) * 100),
    likelyScore: bestScore,
    likelyScoreChance: Math.round((best / total) * 100)
  };
}
