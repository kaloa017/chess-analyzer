/* Game accuracy: a modular, configurable family of accuracy models (needs scoring + analysis).

   The pipeline separates three steps so that any model can be re-scored from the same engine data, without running
   the engine again (this is what the calibration tool and the in-app calibration page do):

     1. features   accuracyFeatures(game, res) -> per-move, model-independent engine facts (scores of the best move,
                   the played move and the second-best move from the mover's point of view, legality, book, phase)
                   plus the White-view evaluation of every position.
     2. per move   loss (win% / expected points / centipawn floors / mate rules) -> move accuracy 0..100
     3. per side   aggregation (plain, volatility-weighted, harmonic, power mean, Lichess blend) -> optional linear
                   map onto Chess.com's scale -> game accuracy for White and Black, computed independently.

   What is known about Chess.com's CAPS2 (support article 8708970) is only qualitative: every move is compared with the
   engine's top moves, the maths differs from CAPS v1, and most scores fall between about 50 and 95. No formula is
   published. The model shipped as default ('caps2') is therefore an empirical fit: its structure and coefficients were
   chosen by cross-validated comparison against Chess.com's own accuracy on real reference games
   (tools/calibrate/evaluate.mjs, results in calibration/REPORT.md), not by assumption. */

const LICHESS_K = 0.00368208;

/* ---------- 1. features ---------- */
const scoreMover = (sc, k, cap, scale = 1) => {          // expected points 0..1 for the side the score belongs to
  if (!sc) return 0.5;
  if (sc.mate === 0) return sc.cp < 0 ? 0 : 1;
  if (sc.mate != null) return sc.mate > 0 ? 1 : 0;
  const cp = Math.max(-cap, Math.min(cap, sc.cp * scale));
  return 1 / (1 + Math.exp(-k * cp));
};
const cpOf = (sc, cap) => {
  if (!sc) return 0;
  if (sc.mate === 0) return sc.cp < 0 ? -cap : cap;
  if (sc.mate != null) return sc.mate > 0 ? cap : -cap;
  return Math.max(-cap, Math.min(cap, sc.cp));
};
// compact score: {cp} | {mate}
const cs = sc => (!sc ? null : sc.mate != null ? (sc.mate === 0 ? { mate: 0, cp: sc.cp < 0 ? -1 : 1 } : { mate: sc.mate }) : { cp: sc.cp });

/* Model-independent facts for every analysed move. f.moves[i] = { c, top, lc, bk, cls, b, a, s, ph }:
   b = best line, a = played move, s = second line (all mover's view); top = played move is the engine's first choice. */
function accuracyFeatures(game, res) {
  const moves = [];
  for (let i = 0; i < res.moves.length; i++) {
    const pl = game.plies[i], r = res.moves[i], e0 = res.ev[i], e1 = res.ev[i + 1];
    if (!e0 || !e1) break;
    const { best, second, isTop, afterSc } = moveScores(e0, e1, pl);
    moves.push({ c: pl.color, top: isTop ? 1 : 0, lc: pl.legalCount, bk: r.cls === 'book' ? 1 : 0, cls: r.cls,
      b: cs(best.score), a: cs(isTop ? best.score : afterSc), s: second && !second.approx ? cs(second.score) : null, ph: (r.phase || 'm')[0] });
  }
  const evW = [];
  for (let i = 0; i <= moves.length; i++) evW.push(res.evals[i] ? cs(res.evals[i]) : null);
  return { moves, evW };
}
// what the calibration cache stores per reference game
function referenceDump(game, res) {
  const h = game.headers || {};
  return { v: 1, plies: game.plies.length, result: game.result, white: h.White || '', black: h.Black || '',
    depth: res.depth, quickDepth: res.quickDepth, deepDepth: res.deepDepth, engine: res.engine, analysisVersion: res.version,
    appAccuracy: res.accuracy, features: accuracyFeatures(game, res) };
}

/* ---------- 2 + 3. the model ---------- */
/* Parameters (all optional; defaults reproduce the Lichess method exactly):
     k          slope of the logistic win curve (Lichess 0.00368208)
     cpCap      evaluations are clamped to ±cpCap centipawns before the win curve (mates count as ±cpCap)
     cpScale    multiplies centipawns before the curve (corrects engine-version scale differences)
     decay      steepness of 103.1668·e^(−decay·loss) − 3.1669 (Lichess 0.04354; loss in win-% points)
     bonus      added to every non-perfect move score before clamping (lila's +1 "uncertainty bonus")
     cpFloor    accuracy-loss points charged per pawn of centipawn loss, at least (0 = off). Keeps losses visible in
                already-decided positions where the win curve is flat. Evaluations are clamped to ±floorCap first.
     floorCap   clamp for the centipawn floor (cp)
     allowMate  minimum loss when a move allows a forced mate that did not exist (0 = off)
     missMate   minimum loss when a move throws away a forced mate for the mover (0 = off)
     matedCap   maximum move score while the mover is already being mated (100 = off)
     lossCap    maximum loss for one move (win-% points)
     book       'played' (book moves scored like any move) | 'best' (book moves = 100) | 'skip' (left out)
     forced     'played' | 'skip' (only-legal moves left out of the average)
     agg        'lichess' (mean of volatility-weighted mean and harmonic mean) | 'mean' | 'wmean' | 'harmonic' | 'power'
     power      exponent for agg 'power' (1 = mean, −1 = harmonic, lower = harsher on bad moves)
     hFloor     floor for move scores inside the harmonic / power mean (Lichess app value 1… chesskit 10)
     volWeight  agg 'power' only: 1 = volatility weights, 0 = equal weights
     mapA, mapB optional linear map a·x + b onto the reference scale (then clamped 0..100) */
const ACC_DEFAULTS = { k: LICHESS_K, cpCap: 1000, cpScale: 1, decay: 0.04354, bonus: 1, cpFloor: 0, floorCap: 1500, allowMate: 0, missMate: 0,
  matedCap: 100, lossCap: 100, book: 'played', forced: 'played', agg: 'lichess', power: 1, hFloor: 1, volWeight: 1, mapA: 1, mapB: 0 };

/* Candidate models. Sources:
   lichess     https://lichess.org/page/accuracy and lila's AccuracyPercent.scala (the previous default of this app)
   wintrchess  github.com/wintrcat/wintrchess accuracy.ts: plain mean, slope 0.0035, 103.16·e^(−4·Δpoints)−3.17
   caps2       this app's fitted model; see calibration/REPORT.md for how it was chosen and how well it does */
/* numbers the Accuracy lab refits on the user's games (the fitted part of the caps2 structure) */
const CAPS2_FIT_PARAMS = ['decay', 'power', 'cpFloor', 'matedCap', 'missMate'];
const ACCURACY_MODELS = {
  lichess: { name: 'Lichess (baseline)', params: {} },
  wintrchess: { name: 'WintrChess (plain mean)', params: { k: 0.0035, decay: 0.04, bonus: 0, agg: 'mean' } },
  // selected and fitted by tools/calibrate/evaluate.mjs (calibration/REPORT.md); test/unit/accuracy.test.mjs checks they match
  caps2: { name: 'CAPS2 fit (default)', params: { agg: 'power', volWeight: 0, forced: 'skip', decay: 0.09, power: 0.5, cpFloor: 3.5, matedCap: 50, missMate: 40 } },
};

function moveLoss(m, P) {
  const wb = scoreMover(m.b, P.k, P.cpCap, P.cpScale), wa = m.top ? wb : scoreMover(m.a, P.k, P.cpCap, P.cpScale);
  let loss = Math.max(0, (wb - wa) * 100);
  if (m.top) return 0;
  if (P.cpFloor > 0) {
    const d = Math.max(0, cpOf(m.b, P.floorCap) * P.cpScale - cpOf(m.a, P.floorCap) * P.cpScale);
    loss = Math.max(loss, (d / 100) * P.cpFloor);
  }
  const bMate = m.b && m.b.mate != null ? m.b.mate : null, aMate = m.a && m.a.mate != null ? m.a.mate : null;
  if (P.allowMate > 0 && aMate != null && aMate < 0 && !(bMate != null && bMate < 0)) loss = Math.max(loss, P.allowMate);
  if (P.missMate > 0 && bMate != null && bMate > 0 && !(aMate != null && aMate > 0)) loss = Math.max(loss, P.missMate);
  return Math.min(loss, P.lossCap);
}
function moveScore(m, P) {
  if (m.bk && P.book === 'best') return 100;
  const loss = moveLoss(m, P);
  let a = loss <= 0 ? 100 : 103.1668 * Math.exp(-P.decay * loss) - 3.1669 + P.bonus;
  a = Math.max(0, Math.min(100, a));
  if (P.matedCap < 100 && m.b && m.b.mate != null && m.b.mate < 0) a = Math.min(a, P.matedCap);
  return a;
}
// Lichess volatility weights (lila AccuracyPercent.gameAccuracy): window = clamp(positions / 10, 2, 8); the first
// (window − 2) moves reuse the first window, then a sliding window; weight = std. deviation of White's win%, 0.5..12.
function volatilityWeights(winsWhite, n) {
  const w = Math.max(2, Math.min(8, Math.floor(winsWhite.length / 10)));
  const sd = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const wins = [];
  for (let k = 0; k < w - 2; k++) wins.push(winsWhite.slice(0, w));
  for (let i = 0; i + w <= winsWhite.length; i++) wins.push(winsWhite.slice(i, i + w));
  const out = [];
  for (let i = 0; i < n; i++) { const win = wins[Math.min(i, wins.length - 1)] || winsWhite; out.push(Math.max(0.5, Math.min(12, win.length ? sd(win) : 0))); }
  return out;
}
function aggregate(acc, wts, P) {
  if (!acc.length) return null;
  const n = acc.length, sw = wts.reduce((x, y) => x + y, 0);
  const mean = acc.reduce((x, y) => x + y, 0) / n;
  const wmean = acc.reduce((x, a, i) => x + a * wts[i], 0) / sw;
  const harm = n / acc.reduce((x, a) => x + 1 / Math.max(a, P.hFloor), 0);
  switch (P.agg) {
    case 'mean': return mean;
    case 'wmean': return wmean;
    case 'harmonic': return harm;
    case 'power': {
      const ws = wts.map(w => P.volWeight * w + (1 - P.volWeight)), tot = ws.reduce((x, y) => x + y, 0), v = acc.map(a => Math.max(a, P.hFloor));
      if (Math.abs(P.power) < 1e-9) return Math.exp(v.reduce((x, a, i) => x + ws[i] * Math.log(a), 0) / tot);
      return (v.reduce((x, a, i) => x + ws[i] * a ** P.power, 0) / tot) ** (1 / P.power);
    }
    default: return (wmean + harm) / 2;
  }
}
const modelParams = model => {
  const m = typeof model === 'string' ? ACCURACY_MODELS[model] || ACCURACY_MODELS.caps2 : model || ACCURACY_MODELS.caps2;
  return { ...ACC_DEFAULTS, ...(m.params || m) };
};
/* Score features with a model. Returns { w, b, perMove: [0..100 per move], counted: { w, b } }. White and Black are
   computed independently from their own moves; only the volatility weights look at the whole game. `only(move, i)`
   restricts the score to some moves (used for accuracy by game phase). */
function scoreAccuracy(features, model = 'caps2', only = null) {
  const P = modelParams(model), ms = features.moves;
  const winsWhite = features.evW.slice(0, ms.length + 1).map(sc => scoreMover(sc, LICHESS_K, 1000) * 100);
  const vol = volatilityWeights(winsWhite, ms.length);
  const perMove = ms.map(m => moveScore(m, P));
  const out = { perMove, counted: { w: 0, b: 0 } };
  for (const side of ['w', 'b']) {
    const acc = [], wts = [];
    ms.forEach((m, i) => {
      if (m.c !== side || (only && !only(m, i))) return;
      if (m.bk && P.book === 'skip') return;
      if (m.lc === 1 && P.forced === 'skip') return;
      acc.push(perMove[i]); wts.push(vol[i]);
    });
    out.counted[side] = acc.length;
    const raw = aggregate(acc, wts, P);
    out[side] = raw == null ? null : Math.max(0, Math.min(100, P.mapA * raw + P.mapB));
  }
  return out;
}

/* Re-score a finished review (fresh or loaded from storage) with another accuracy model, without the engine: accuracy,
   accuracy by phase and per-move scores. Older saved reviews without stored features get them rebuilt from their
   engine lines. Game Rating always uses the calibrated 'caps2' scale and is left untouched. */
function rescoreAccuracy(game, res, model) {
  if (!res || res.partial || !res.moves || !res.moves.length) return res;
  const id = ACCURACY_MODELS[model] ? model : 'caps2';
  let features = res.features;
  if (!features) { try { features = accuracyFeatures(game, res); } catch (e) { return res; } }
  const sc = scoreAccuracy(features, id), phaseAcc = { w: {}, b: {} };
  for (const ph of ['opening', 'middlegame', 'endgame']) {
    const r = scoreAccuracy(features, id, (m, i) => res.moves[i].cls !== 'book' && res.moves[i].phase === ph);
    for (const side of ['w', 'b']) if (r.counted[side]) phaseAcc[side][ph] = r[side];
  }
  let gameRating = res.gameRating;
  if (!gameRating) {
    const caps = id === 'caps2' ? sc : scoreAccuracy(features, 'caps2'), tc = timeClassOf(game.headers && game.headers.TimeControl);
    const raw = { w: parseElo(game.headers && game.headers.WhiteElo), b: parseElo(game.headers && game.headers.BlackElo) };
    gameRating = { w: gameRatingEstimate(caps.w, { rating: raw.w, timeClass: tc, moves: sc.counted.w }), b: gameRatingEstimate(caps.b, { rating: raw.b, timeClass: tc, moves: sc.counted.b }), timeClass: tc };
  }
  return { ...res, features, accuracy: { w: sc.w, b: sc.b }, moveAcc: sc.perMove, phaseAcc, accModel: id, gameRating };
}

/* ---------- Game Rating (a separate system from accuracy) ----------
   Chess.com (support article 10773754) says only that Game Rating estimates performance in one game from the quality
   of the moves, judged against the play expected at the player's rating, that strong moves push it up and mistakes
   pull it down, and gives one example: a 2404 Blitz player rated 2650 for a game, his 2391 opponent 2200. No formula.

   This estimate is built from measured data, not from Chess.com's method:
   ACC_BY_RATING = mean and standard deviation of Chess.com's own accuracy per rating band (±200), per time class,
   computed from 16,000 rated Chess.com games (accuracy, rating and time class as published by the public API,
   collected by the Ginzoh/chess-review project; bands with < 40 games dropped, then made monotone by isotonic
   regression). Then:
     – rating known:   R + 300 · (A − μ(R)) / σ(R)   (one standard deviation of accuracy above what is typical at R
                       = +300; the 300 matches the size of Chess.com's published example, it is not fitted)
     – rating unknown: the rating whose typical accuracy is A (inverse of μ; "what rating plays like this")
   A must be on Chess.com's accuracy scale, so this uses the calibrated 'caps2' accuracy regardless of the model shown.
   One game says little: a game's accuracy varies by about ±10 points at any rating. */
const ACC_BY_RATING = {
  rapid: [[200, 58.5, 16.4], [400, 62.6, 15.0], [600, 65.9, 13.5], [800, 69.7, 12.1], [1000, 72.1, 11.4], [1200, 73.0, 10.7], [1400, 74.7, 9.9], [1600, 76.1, 9.3], [1800, 76.5, 9.0], [2000, 78.8, 8.7], [2200, 81.7, 7.7], [2400, 84.6, 6.7], [2600, 86.0, 6.7], [2800, 88.3, 5.9]],
  blitz: [[200, 63.4, 15.3], [400, 67.2, 13.2], [600, 69.2, 12.7], [800, 70.6, 12.0], [1000, 72.3, 11.2], [1200, 74.3, 10.3], [1400, 75.1, 10.2], [1600, 76.0, 10.0], [1800, 76.8, 9.2], [2000, 77.5, 9.1], [2200, 79.4, 8.9], [2400, 81.8, 7.5], [2600, 82.2, 6.9], [2800, 83.1, 6.9], [3000, 84.6, 6.9], [3200, 86.1, 6.9], [3400, 87.0, 6.9]],
  bullet: [[200, 59.9, 16.9], [400, 65.5, 15.9], [600, 68.7, 13.6], [800, 70.3, 11.8], [1000, 71.5, 11.5], [1200, 73.1, 11.3], [1400, 73.1, 11.2], [1600, 73.1, 11.2], [1800, 73.1, 11.2], [2000, 73.1, 11.2], [2200, 74.6, 10.2], [2400, 78.2, 7.7], [2600, 78.2, 7.7], [2800, 78.5, 7.7], [3000, 80.2, 7.7], [3200, 80.9, 7.7], [3400, 80.9, 7.7]],
};
// time class from a PGN TimeControl tag ("600", "180+2", "1/86400"); estimated duration = base + 40 × increment
function timeClassOf(tc) {
  const s = String(tc || '').trim();
  if (/^\d+\/\d+$/.test(s)) return 'daily';
  const m = /^(\d+)(?:\+(\d+))?$/.exec(s);
  if (!m) return null;
  const t = +m[1] + 40 * +(m[2] || 0);
  return t < 180 ? 'bullet' : t < 600 ? 'blitz' : 'rapid';
}
function accTable(tc) { return ACC_BY_RATING[tc === 'blitz' || tc === 'bullet' ? tc : 'rapid']; }
function accAtRating(tab, r) {
  if (r <= tab[0][0]) return { mu: tab[0][1], sd: tab[0][2] };
  for (let i = 1; i < tab.length; i++) if (r <= tab[i][0]) {
    const [r0, m0, s0] = tab[i - 1], [r1, m1, s1] = tab[i], t = (r - r0) / (r1 - r0);
    return { mu: m0 + t * (m1 - m0), sd: s0 + t * (s1 - s0) };
  }
  const l = tab[tab.length - 1]; return { mu: l[1], sd: l[2] };
}
function ratingForAccuracy(tab, a) {
  if (a <= tab[0][1]) return Math.max(100, tab[0][0] - ((tab[0][1] - a) / 0.02));          // below the table: ~50 pts per accuracy point
  for (let i = 1; i < tab.length; i++) if (a <= tab[i][1]) {
    const [r0, m0] = tab[i - 1], [r1, m1] = tab[i];
    if (m1 === m0) continue;
    return r0 + ((a - m0) / (m1 - m0)) * (r1 - r0);
  }
  const l = tab[tab.length - 1]; return Math.min(3400, l[0] + (a - l[1]) * 60);
}
/* -> { rating, basis: 'relative'|'curve', tc, typical } or null. Short games (< 8 counted moves) are not estimated. */
function gameRatingEstimate(acc, o = {}) {
  if (acc == null || !isFinite(acc) || (o.moves != null && o.moves < 8)) return null;
  const tc = o.timeClass || 'rapid', tab = accTable(tc), R = o.rating;
  let rating, basis;
  if (R != null) { const { mu, sd } = accAtRating(tab, R); rating = R + 300 * (acc - mu) / sd; basis = 'relative'; }
  else { rating = ratingForAccuracy(tab, acc); basis = 'curve'; }
  rating = Math.max(100, Math.min(3400, rating));
  return { rating: Math.round(rating / 10) * 10, basis, tc, typical: R != null ? +accAtRating(tab, R).mu.toFixed(1) : null };
}

/* ---------- calibration utilities (shared by tools/calibrate/evaluate.mjs and the Calibration page) ----------
   A reference = { id, white: { accuracy, rating }, black: { accuracy, rating }, features, timeClass?, set? } where
   `accuracy` is Chess.com's figure for that player and `features` comes from accuracyFeatures(). */
const statMean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
function statPearson(x, y) {
  const mx = statMean(x), my = statMean(y); let a = 0, b = 0, c = 0;
  for (let i = 0; i < x.length; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; }
  return b && c ? a / Math.sqrt(b * c) : NaN;
}
function statRanks(v) {
  const idx = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), r = new Array(v.length);
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1; i = j + 1; }
  return r;
}
// one row per player-side that has a reference accuracy: { id, side, pred, ref, rating, moves, timeClass, set }
function predictSides(refs, model) {
  const out = [];
  for (const g of refs) {
    if (!g.features || !g.features.moves || !g.features.moves.length) continue;
    const r = scoreAccuracy(g.features, model);
    for (const [s, k] of [['w', 'white'], ['b', 'black']]) {
      const refAcc = g[k] && g[k].accuracy;
      if (r[s] == null || refAcc == null || !isFinite(refAcc)) continue;
      out.push({ id: g.id, side: s, pred: r[s], ref: +refAcc, rating: g[k].rating ?? null, moves: r.counted[s], timeClass: g.timeClass || null, set: g.set || null });
    }
  }
  return out;
}
function accuracyMetrics(rows) {
  if (!rows.length) return null;
  const e = rows.map(r => r.pred - r.ref), p = rows.map(r => r.pred), y = rows.map(r => r.ref);
  return { n: rows.length, mae: statMean(e.map(Math.abs)), rmse: Math.sqrt(statMean(e.map(x => x * x))), bias: statMean(e),
    pearson: statPearson(p, y), spearman: statPearson(statRanks(p), statRanks(y)),
    within5: rows.filter(r => Math.abs(r.pred - r.ref) <= 5).length / rows.length, within10: rows.filter(r => Math.abs(r.pred - r.ref) <= 10).length / rows.length };
}
const CAL_GRID = (() => {
  const range = (a, b, st) => { const o = []; for (let v = a; v <= b + 1e-9; v += st) o.push(+v.toFixed(6)); return o; };
  return { decay: range(0.02, 0.16, 0.005), k: range(0.0015, 0.0055, 0.00025), cpFloor: range(0, 24, 0.5), power: range(-3, 1, 0.25),
    mapA: range(0.8, 2.6, 0.02), mapB: range(-150, 20, 1), matedCap: [100, 95, 90, 85, 80, 75, 70, 65, 60, 50], hFloor: [1, 5, 10, 20, 30, 40],
    allowMate: [0, 10, 15, 20, 25, 30, 40, 50], missMate: [0, 10, 15, 20, 25, 30, 40, 50], lossCap: [100, 80, 70, 60, 50, 40, 30], cpScale: range(0.6, 1.2, 0.05) };
})();
const calMae = (refs, P) => { const s = predictSides(refs, { params: P }); return s.length ? statMean(s.map(r => Math.abs(r.pred - r.ref))) : Infinity; };
// coordinate descent over the grids (robust, no derivatives; the objective is the mean absolute error)
const localGrid = (n, v) => {
  if (n === 'mapA') { const o = []; for (let k = -10; k <= 10; k++) o.push(+(v + k * 0.02).toFixed(3)); return o; }
  if (n === 'mapB') { const o = []; for (let k = -12; k <= 12; k++) o.push(+(v + k * 1).toFixed(2)); return o; }
  return CAL_GRID[n];
};
function fitParams(refs, base, names, rounds = 5) {
  let best = { ...base }, err = calMae(refs, best);
  for (let r = 0; r < rounds; r++) {
    let improved = false;
    for (const n of names) for (const v of localGrid(n, best[n] ?? ACC_DEFAULTS[n])) {
      const t = { ...best, [n]: v }, e = calMae(refs, t);
      if (e < err - 1e-9) { best = t; err = e; improved = true; }
    }
    if (!improved) break;
  }
  return best;
}
// structures with a linear map: least-squares map, then MAE refinement of everything
function fitParamsWithMap(refs, base, names) {
  let P = { ...base, mapA: 1, mapB: 0 };
  for (let it = 0; it < 4; it++) {
    if (names.length) P = fitParams(refs, P, names, 3);
    const s = predictSides(refs, { params: { ...P, mapA: 1, mapB: 0 } }), x = s.map(r => r.pred), y = s.map(r => r.ref), mx = statMean(x), my = statMean(y);
    let sxy = 0, sxx = 0; for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; }
    const a = sxx ? sxy / sxx : 1;
    P = fitParams(refs, { ...P, mapA: +a.toFixed(3), mapB: +(my - a * mx).toFixed(2) }, ['mapA', 'mapB'], 2);
  }
  return P;
}
const fitStructure = (st, refs) => (st.map ? fitParamsWithMap(refs, st.base, st.fit) : st.fit.length ? fitParams(refs, st.base, st.fit) : { ...st.base });
function seededShuffle(arr, seed) {
  const a = [...arr]; let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// grouped k-fold cross-validation (both players of a game stay in the same fold); returns out-of-fold rows
function crossValidate(st, refs, folds = 5, repeats = 4) {
  const oof = [];
  if (refs.length < folds) return oof;
  for (let r = 0; r < repeats; r++) {
    const sh = seededShuffle(refs, 1234 + 77 * r);
    for (let f = 0; f < folds; f++) {
      const test = sh.filter((_, i) => i % folds === f), train = sh.filter((_, i) => i % folds !== f);
      const P = fitStructure(st, train);
      oof.push(...predictSides(test, { params: P }).map(x => ({ ...x, rep: r })));
    }
  }
  return oof;
}
// paired bootstrap of the difference in absolute error (a − b); negative = a is better
function bootstrapMaeDiff(a, b, iters = 2000) {
  const key = r => r.id + r.side + (r.rep ?? ''), mb = new Map(b.map(r => [key(r), r])), pairs = a.map(r => [r, mb.get(key(r))]).filter(p => p[1]);
  if (!pairs.length) return null;
  let s = 7; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648), out = [];
  for (let i = 0; i < iters; i++) {
    let d = 0; for (let k = 0; k < pairs.length; k++) { const [x, y] = pairs[Math.floor(rnd() * pairs.length)]; d += Math.abs(x.pred - x.ref) - Math.abs(y.pred - y.ref); }
    out.push(d / pairs.length);
  }
  out.sort((x, y) => x - y);
  return { mean: statMean(out), lo: out[Math.floor(iters * 0.025)], hi: out[Math.floor(iters * 0.975)] };
}
