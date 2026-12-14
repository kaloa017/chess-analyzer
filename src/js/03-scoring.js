/* Scoring: win probability, move classes, accuracy, Elo estimate (needs chess.js) */

// --- thresholds: expected points lost, exactly as published by chess.com ---
const CLASS_LIMITS = { best: 0.0, excellent: 0.02, good: 0.05, inaccuracy: 0.10, mistake: 0.20 };
const MATE_CP = 1000;                         // mate is treated as +/-10 pawns
const clampCp = cp => Math.max(-MATE_CP, Math.min(MATE_CP, cp));
// engine score {cp} or {mate} (mover's view) -> centipawns, clamped
function scoreToCp(sc) {
  if (sc.mate === 0) return sc.cp < 0 ? -MATE_CP : MATE_CP;      // already checkmated: sign comes from cp
  if (sc.mate !== undefined && sc.mate !== null) return sc.mate > 0 ? MATE_CP : -MATE_CP;
  return clampCp(sc.cp);
}
// win chance in percent (0..100). Logistic fitted by Lichess on real games.
const cpToWin = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clampCp(cp))) - 1);
const scoreToWin = sc => cpToWin(scoreToCp(sc));
// the evaluation shown for a move record: the positions' own searches (as the eval bar / graph), else the classifier's pair
const evShownBefore = r => (r && (r.evPosBefore || r.evBefore)) || null;
const evShownAfter = r => (r && (r.evPosAfter || r.evAfter)) || null;

/* --- rating-aware interpretation (classification only; engine scores and accuracy are never altered) ---
   Weaker players convert advantages less reliably, so the same centipawn swing changes their practical winning
   chances less: the logistic curve is flattened for low ratings and sharpened for high ratings.
   slope(1500) = 1 reproduces the standard curve exactly. */
const RATING_MIN = 100, RATING_MAX = 3500;
function parseElo(v) {
  const s = String(v == null ? '' : v).trim();
  if (!/^\d{2,4}$/.test(s)) return null;
  const n = +s;
  return n >= RATING_MIN && n <= RATING_MAX ? n : null;
}
const ratingSlope = elo => (elo == null ? 1 : Math.max(0.7, Math.min(1.4, 1 + (elo - 1500) / 2500)));
// rating used to interpret a side's moves: own rating, else the opponent's (same pool), else neutral
function playerRatings(headers, enabled = true) {
  const w = parseElo(headers && headers.WhiteElo), b = parseElo(headers && headers.BlackElo);
  const pick = (own, other) => (!enabled ? null : own != null ? own : other);
  return { w: pick(w, b), b: pick(b, w), raw: { w, b } };
}
const cpToWinK = (cp, k = 1) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * k * clampCp(cp))) - 1);
const scoreToWinK = (sc, k = 1) => (sc.mate === 0 ? (sc.cp < 0 ? 0 : 100) : cpToWinK(scoreToCp(sc), k));

function moveAccuracy(winBefore, winAfter) {   // lichess formula, percent in/out
  const d = Math.max(0, winBefore - winAfter);
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * d) - 3.1669));
}
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const stdev = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
// winsWhite: win% (white view) for positions 0..n ; returns {white, black} accuracy
function gameAccuracy(winsWhite, over) {   // over[i] optionally overrides move i's accuracy
  const n = winsWhite.length - 1;
  const w = Math.max(2, Math.min(8, Math.floor(n / 10)));
  const acc = { w: [], b: [] }, wt = { w: [], b: [] };
  for (let i = 0; i < n; i++) {
    const side = i % 2 === 0 ? 'w' : 'b';
    const bef = side === 'w' ? winsWhite[i] : 100 - winsWhite[i];
    const aft = side === 'w' ? winsWhite[i + 1] : 100 - winsWhite[i + 1];
    acc[side].push(over && over[i] != null ? over[i] : moveAccuracy(bef, aft));
    const lo = Math.max(0, i - Math.floor(w / 2)), hi = Math.min(n, lo + w);
    wt[side].push(Math.max(0.5, Math.min(12, stdev(winsWhite.slice(lo, hi + 1)))));
  }
  const fin = s => {
    if (!acc[s].length) return null;
    const sw = wt[s].reduce((x, y) => x + y, 0);
    const weighted = acc[s].reduce((x, a, i) => x + a * wt[s][i], 0) / sw;
    const harmonic = acc[s].length / acc[s].reduce((x, a) => x + 1 / Math.max(a, 1), 0);
    return (weighted + harmonic) / 2;
  };
  return { w: fin('w'), b: fin('b') };
}

// --- Elo estimate from average centipawn loss ---
// ACPL -> rating curve: 3100 * exp(-0.01 * ACPL) (empirical fit on online games).
// Short games are pulled toward 1500 because a few moves say little about strength.
function ratingFromAcpl(acpl) { return 3100 * Math.exp(-0.01 * acpl); }
function estimateElo(cpLosses) {
  const n = cpLosses.length;
  if (!n) return null;
  const capped = cpLosses.map(l => Math.min(l, 500));
  const acpl = mean(capped);
  const raw = ratingFromAcpl(acpl);
  const k = n / (n + 8);
  const est = Math.max(100, Math.min(3200, k * raw + (1 - k) * 1500));
  const margin = Math.max(100, Math.round(1100 / Math.sqrt(n) / 50) * 50);
  return { elo: Math.round(est / 10) * 10, acpl, margin, moves: n };
}

// --- static material helpers (for sacrifice / hanging-piece detection) ---
const PVAL = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const pv = c => (c ? PVAL[c.toUpperCase()] : 0);
// most material the side to move can win by capture sequences (>= 0)
function captureGain(pos, depth = 6) {
  if (depth <= 0) return 0;
  let best = 0;
  const caps = legalMoves(pos).filter(m => m.cap).sort((a, b) => pv(b.cap) - pv(a.cap) || pv(a.piece) - pv(b.piece));
  for (const m of caps) {
    const v = pv(m.cap) + (m.promo ? 8 : 0);
    // the reply gains >= 0, so this capture cannot beat best: skipping it changes no value (a 240-ply melee went from a
    // 15 s freeze to 0.3 s; the same 2,447 results with and without; 3.18.2)
    if (v <= best) continue;
    const u = makeMove(pos, m);
    const g = v - captureGain(pos, depth - 1);
    undoMove(pos, m, u);
    if (g > best) best = g;
  }
  return best;
}
// how much material the mover gives up with this move (0 if none). pos = position BEFORE the move.
function sacrificeValue(pos, m) {
  const p = clonePos(pos);
  const got = pv(m.cap) + (m.promo ? 8 : 0);
  const me = p.turn;
  const nullPos = clonePos(p); nullPos.turn = me === 'w' ? 'b' : 'w'; nullPos.ep = -1;
  const nullGain = inCheck(nullPos, me) ? 0 : captureGain(nullPos);   // threat already existing
  makeMove(p, m);
  const after = captureGain(p);
  return Math.max(0, after - got - Math.max(0, nullGain));
}
// least material the side to move loses whatever it plays (a fork, a pin, a piece that is lost anyway).
// Material that cannot be saved is not a sacrifice.
function unavoidableLoss(pos, depth = 4) {
  const p = clonePos(pos);
  let best = Infinity;
  for (const m of legalMoves(p)) {
    const got = pv(m.cap) + (m.promo ? 8 : 0);
    const u = makeMove(p, m);
    const l = Math.max(0, captureGain(p, depth) - got);
    undoMove(p, m, u);
    if (l < best) best = l;
    if (best === 0) break;
  }
  return best === Infinity ? 0 : best;
}

