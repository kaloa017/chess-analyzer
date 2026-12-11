import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadLogic, ROOT } from '../helpers/load.mjs';
import { nodeStockfish } from '../helpers/engine.mjs';

const L = loadLogic();
let shared;
const engine = async () => (shared ||= await nodeStockfish(L));
after(() => shared && shared.destroy());
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);
const mv = (c, b, a, extra = {}) => ({ c, top: b === a ? 1 : 0, lc: 20, bk: 0, b: { cp: b }, a: { cp: a }, s: null, ...extra });

test('Lichess baseline reproduces the published per-move formula (+1 bonus) and perfect play scores 100', () => {
  const f = { moves: [mv('w', 30, 30), mv('b', -30, -30), mv('w', 30, 30), mv('b', -30, -30)], evW: [{ cp: 30 }, { cp: 30 }, { cp: 30 }, { cp: 30 }, { cp: 30 }] };
  const r = L.scoreAccuracy(f, 'lichess');
  assert.equal(r.w, 100); assert.equal(r.b, 100);
  // one move losing exactly 10 win-% points
  const P = L.modelParams('lichess'), w0 = 50, cp = Math.log((w0 - 10) / (100 - w0 + 10)) / P.k;
  const one = L.scoreAccuracy({ moves: [mv('w', 0, Math.round(cp))], evW: [{ cp: 0 }, { cp: 0 }] }, 'lichess').perMove[0];
  near(one, 103.1668 * Math.exp(-0.04354 * 10) - 3.1669 + 1, 0.15, 'per-move');
});

test('accuracy is computed per side, and colour-mirrored games give swapped results exactly', () => {
  const moves = [mv('w', 20, 15), mv('b', -15, -120), mv('w', 120, 120), mv('b', -120, -400), mv('w', 400, 90)];
  const evW = [{ cp: 20 }, { cp: 15 }, { cp: 120 }, { cp: 120 }, { cp: 400 }, { cp: 90 }];
  const mir = { moves: [mv('b', 0, 0, { top: 1 }), ...moves.map(m => ({ ...m, c: m.c === 'w' ? 'b' : 'w' }))], evW: [{ cp: -20 }, ...evW.map(e => ({ cp: -e.cp }))] };
  mir.moves[0] = { ...mir.moves[0], c: 'w' };      // a neutral first move by White so Black moves second
  for (const m of Object.keys(L.ACCURACY_MODELS)) {
    const a = L.scoreAccuracy({ moves, evW }, m), b = L.scoreAccuracy({ moves: moves.map(x => ({ ...x, c: x.c === 'w' ? 'b' : 'w' })), evW: evW.map(e => ({ cp: -e.cp })) }, m);
    near(a.w, b.b, 1e-9, m + ' white→black'); near(a.b, b.w, 1e-9, m + ' black→white');
  }
  // changing only Black's moves never changes White's accuracy under equal-weight models
  const worse = moves.map(x => (x.c === 'b' ? { ...x, a: { cp: x.a.cp - 300 } } : x));
  assert.equal(L.scoreAccuracy({ moves, evW }, 'caps2').w, L.scoreAccuracy({ moves: worse, evW }, 'caps2').w);
});

test('caps2: a blunder costs more than an inaccuracy, decided-position losses still count, mates are handled', () => {
  const base = [mv('w', 30, 30), mv('w', 30, 30), mv('w', 30, 30), mv('w', 30, 30)], evW = new Array(5).fill({ cp: 30 });
  const clean = L.scoreAccuracy({ moves: base, evW }, 'caps2').w;
  const inacc = L.scoreAccuracy({ moves: [...base.slice(0, 3), mv('w', 30, -40)], evW }, 'caps2').w;
  const blund = L.scoreAccuracy({ moves: [...base.slice(0, 3), mv('w', 30, -500)], evW }, 'caps2').w;
  assert.ok(clean > inacc && inacc > blund, `${clean} > ${inacc} > ${blund}`);
  // giving away a rook at +12 barely moves the win curve, but the centipawn floor still charges it
  const decided = L.scoreAccuracy({ moves: [...base.slice(0, 3), mv('w', 1200, 700)], evW }, 'caps2').w;
  if (L.modelParams('caps2').cpFloor > 0) assert.ok(decided < clean - 2, `decided ${decided} < ${clean}`);
  // a forced mate kept is perfect; walking into a mate is very costly
  const mateKept = L.scoreAccuracy({ moves: [{ ...mv('w', 0, 0), b: { mate: 3 }, a: { mate: 3 }, top: 1 }], evW: [{ mate: 3 }, { mate: 2 }] }, 'caps2').w;
  const intoMate = L.scoreAccuracy({ moves: [{ ...mv('w', 0, 0), b: { cp: 50 }, a: { mate: -2 }, top: 0 }], evW: [{ cp: 50 }, { mate: -2 }] }, 'caps2').w;
  assert.equal(mateKept, 100); assert.ok(intoMate < 20, 'into mate ' + intoMate);
});

test('shipped caps2 parameters are the ones in the calibration results', () => {
  const r = JSON.parse(readFileSync(join(ROOT, 'calibration', 'results-d16.json'), 'utf8'));
  assert.deepEqual(JSON.parse(JSON.stringify(L.ACCURACY_MODELS.caps2.params)), r.shipped);
});

test('Game Rating: relative to the player’s rating, monotone in accuracy, separate time classes', () => {
  const at = a => L.gameRatingEstimate(a, { rating: 1500, timeClass: 'blitz' }).rating;
  assert.ok(at(60) < at(75) && at(75) < at(90));
  const typical = L.gameRatingEstimate(75.5, { rating: 1500, timeClass: 'blitz' });
  near(typical.rating, 1500, 60, 'typical accuracy ≈ own rating');
  assert.ok(L.gameRatingEstimate(80, {}).rating > L.gameRatingEstimate(65, {}).rating);
  assert.equal(L.gameRatingEstimate(80, { moves: 3 }), null);
  assert.equal(L.timeClassOf('180+2'), 'blitz'); assert.equal(L.timeClassOf('600'), 'rapid'); assert.equal(L.timeClassOf('60'), 'bullet'); assert.equal(L.timeClassOf('1/86400'), 'daily'); assert.equal(L.timeClassOf('-'), null);
});

test('classification: Miss after the opponent’s mistake, Great margin depends on rating', () => {
  const C = o => L.classifyMove({ winBest: 50, winAfter: 50, isTop: false, winSecond: null, book: false, forced: false, sac: 0, sacStatic: 0, pvDiff: 0, afterMate: 0, altMate: false, pvChecks: 0, kingMoves: 0, oppOnly: false, prevLoss: 0, isRecapture: false, givesMate: false, ...o });
  // opponent blundered (50 → 85 for us), we give it all back to ~50: miss
  assert.equal(C({ prevLoss: 0.35, prevBefore: 50, winBest: 85, winAfter: 52 }).cls, 'miss');
  // we give back only part of it: an ordinary mistake
  assert.equal(C({ prevLoss: 0.35, prevBefore: 50, winBest: 85, winAfter: 70 }).cls, 'mistake');
  // we make it far worse than before the opponent's error: a blunder
  assert.equal(C({ prevLoss: 0.35, prevBefore: 50, winBest: 85, winAfter: 20 }).cls, 'blunder');
  // only move with a 12-point gap: great for an 800 player, not for a 2200 player
  assert.equal(C({ isTop: true, winBest: 55, winAfter: 55, winSecond: 43, elo: 800 }).cls, 'great');
  assert.equal(C({ isTop: true, winBest: 55, winAfter: 55, winSecond: 43, elo: 2200 }).cls, 'best');
});

test('history: daily series keep one point per day with the right aggregation', () => {
  const t = (d, h) => new Date(2026, 10, d, h).getTime();
  const pts = [{ t: t(3, 22), y: 1510 }, { t: t(3, 9), y: 1500 }, { t: t(3, 15), y: 1490 }, { t: t(4, 10), y: 1520 }, { t: t(6, 10), y: null }];
  const d = L.dailySeries(pts, 'last');
  assert.equal(d.length, 2, 'the day without a value is not a point');
  assert.equal(d[0].y, 1510, 'last rating of the day, by time');
  assert.equal(d[0].n, 3); assert.equal(d[0].lo, 1490); assert.equal(d[0].hi, 1510);
  assert.equal(d[0].items.length, 3, 'underlying games kept');
  assert.equal(d[0].x, Date.UTC(2026, 10, 3));
  const m = L.dailySeries([{ t: t(3, 9), y: 80 }, { t: t(3, 20), y: 60 }], 'mean');
  assert.equal(m[0].y, 70);
  const byDate = L.dailySeries([{ day: '2026-01-02', y: 5 }, { day: '2026-01-02', y: 7 }], 'mean');
  assert.equal(byDate.length, 1); assert.equal(byDate[0].y, 6);
  assert.deepEqual({ ...L.pgnTimestamp({ UTCDate: '2026.11.03', UTCTime: '09:22:05' }) }, { t: Date.UTC(2026, 10, 3, 9, 22, 5), exact: true });
  assert.equal(L.pgnTimestamp({ Date: '2026.11.03' }).exact, false);
  assert.equal(L.pgnTimestamp({ Date: '????.??.??' }), null);
  const overnight = { UTCDate: '2026.11.03', UTCTime: '23:55:00', EndDate: '2026.11.04', EndTime: '00:05:00' };
  assert.equal(L.pgnTimestamp(overnight).t, Date.UTC(2026, 10, 3, 23, 55));
  assert.equal(L.pgnTimestamp({ ...overnight, UTCTime: '?' }).t, Date.UTC(2026, 10, 4, 0, 5));
  assert.equal(L.pgnTimestamp({ Date: '2026.02.30' }), null);
});

/* Engine level: Stockfish's fixed-depth search is not mirror-symmetric (move ordering follows square order), so a
   mirrored game gets slightly different evaluations. On this 7-move game that moves one side's accuracy by ~6 points,
   which is why only a loose bound and the decisive labels are checked here; the exact invariance of the scoring itself
   is tested above on identical engine numbers. */
test('mirrored game analysed by the engine gives (nearly) swapped accuracies', { timeout: 240000 }, async () => {
  const eng = await engine();
  const pgn = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1';
  const g = L.parsePgn(pgn);
  // colour-mirror: flip ranks, swap colours, start with Black to move after a null first ply equivalent
  const flipSq = u => u[0] + (9 - +u[1]);
  const mirFen = fen => { const [b, t, c, ep, h, f] = fen.split(' '); const rows = b.split('/').reverse().map(r => r.replace(/[a-z]/gi, ch => (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()))); const cs = c === '-' ? '-' : c.replace(/[a-z]/gi, ch => (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase())).split('').sort().join(''); return `${rows.join('/')} ${t === 'w' ? 'b' : 'w'} ${cs.replace(/^(k?q?)(K?Q?)$/, '$2$1') || '-'} ${ep === '-' ? '-' : flipSq(ep)} ${h} ${f}`; };
  const start = mirFen(g.plies[0].fenBefore);
  const p = L.parseFen(start), sans = [];
  for (const pl of g.plies) { const u = flipSq(pl.uci.slice(0, 2)) + flipSq(pl.uci.slice(2, 4)) + pl.uci.slice(4); const m = L.parseUci(p, u); sans.push(L.moveToSan(p, m)); L.makeMove(p, m); }
  const g2 = L.parsePgn(`[FEN "${start}"][SetUp "1"]\n1... ${sans.map((s, i) => (i % 2 ? `${Math.floor(i / 2) + 2}. ${s}` : s)).join(' ')}`);
  assert.equal(g2.plies.length, g.plies.length);
  const a = await L.analyseGame(g, eng, { depth: 12, explain: false }), b = await L.analyseGame(g2, eng, { depth: 12, explain: false });
  near(a.accuracy.w, b.accuracy.b, 10, 'white ↔ black'); near(a.accuracy.b, b.accuracy.w, 10, 'black ↔ white');
  const big = ['blunder', 'great', 'brilliant'];
  assert.deepEqual(a.moves.map(r => big.includes(r.cls) ? r.cls : '-'), b.moves.map(r => big.includes(r.cls) ? r.cls : '-'), 'decisive labels agree');
});
