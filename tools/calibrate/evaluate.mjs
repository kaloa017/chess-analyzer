// Compare accuracy models against Chess.com's own accuracy (CAPS2) on the analysed reference games, fit candidate
// model structures without overfitting, and write calibration/REPORT.md + calibration/results.json.
//
//   node tools/calibrate/evaluate.mjs [--depth 16] [--set calibration/reference/chesscom-caps2.json]
//
// Protocol
//   * A fixed VALIDATION set (every 4th game of each subset, ordered by id) is put aside first and is used for nothing
//     but the final numbers. Model selection and fitting only ever see the CALIBRATION games.
//   * Structures are compared by grouped 5-fold cross-validation on the calibration games (both players of a game are
//     always in the same fold), repeated with 4 shuffles; parameters are refitted inside every training fold.
//   * The selected structure is refitted on all calibration games; those coefficients are the ones shipped, and the
//     validation numbers in the report are for exactly those coefficients.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadLogic, ROOT } from '../../test/helpers/load.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const depth = +arg('--depth', 16);
const setFile = join(ROOT, arg('--set', 'calibration/reference/chesscom-caps2.json'));
const L = loadLogic(null, /^(0|1)/);
const ref = JSON.parse(readFileSync(setFile, 'utf8'));
const safe = id => id.replace(/[^A-Za-z0-9_.-]/g, '_');

/* ---------- data ---------- */
const games = [];
for (const g of ref.games) {
  const f = join(ROOT, 'calibration', 'cache', 'd' + depth, safe(g.id) + '.json');
  if (!existsSync(f)) continue;
  const d = JSON.parse(readFileSync(f, 'utf8'));
  games.push({ ...g, dump: d, plies: d.plies });
}
if (!games.length) { console.error('No analysed reference games. Run tools/calibrate/analyse.mjs first.'); process.exit(1); }
const bySet = {};
for (const g of [...games].sort((a, b) => (a.id < b.id ? -1 : 1))) (bySet[g.set] ||= []).push(g);
const valIds = new Set(Object.values(bySet).flatMap(list => list.filter((_, i) => i % 4 === 3).map(g => g.id)));
const CAL = games.filter(g => !valIds.has(g.id)), VAL = games.filter(g => valIds.has(g.id));

/* ---------- scoring (shared code with the app: 09-accuracy.js) ---------- */
const refsOf = list => list.map(g => ({ ...g, features: g.dump.features }));
const sides = (list, params) => L.predictSides(refsOf(list), { params }).map(r => ({ ...r, set: list.find(g => g.id === r.id).set }));
const metrics = rows => L.accuracyMetrics(rows);
const mean = a => L.statMean(a);

/* Candidate structures. Each fits at most four numbers. Toggles (book/forced handling) are evaluated on top. */
const STRUCTURES = [
  { id: 'lichess', label: 'Lichess as published (no fitting)', base: {}, fit: [] },
  { id: 'lichess-decay', label: 'Lichess blend, fitted decay', base: {}, fit: ['decay'] },
  { id: 'lichess-decay-k', label: 'Lichess blend, fitted decay + win slope', base: {}, fit: ['decay', 'k'] },
  { id: 'mean-decay', label: 'Plain mean, fitted decay', base: { agg: 'mean' }, fit: ['decay'] },
  { id: 'mean-decay-floor', label: 'Plain mean, fitted decay + centipawn floor', base: { agg: 'mean' }, fit: ['decay', 'cpFloor'] },
  { id: 'power-decay', label: 'Power mean (vol.-weighted), fitted decay + exponent', base: { agg: 'power' }, fit: ['decay', 'power'] },
  { id: 'power-decay-floor', label: 'Power mean, fitted decay + exponent + cp floor', base: { agg: 'power' }, fit: ['decay', 'power', 'cpFloor'] },
  { id: 'power-eq-decay-floor', label: 'Power mean (equal weights), decay + exponent + cp floor', base: { agg: 'power', volWeight: 0 }, fit: ['decay', 'power', 'cpFloor'] },
  { id: 'mean-floor-map', label: 'Plain mean + cp floor + linear map (Ginzoh structure, refitted)', base: { agg: 'mean' }, fit: ['cpFloor'], map: true },
  { id: 'mean-decay-floor-map', label: 'Plain mean + decay + cp floor + linear map', base: { agg: 'mean' }, fit: ['decay', 'cpFloor'], map: true },
  { id: 'lichess-decay-map', label: 'Lichess blend + decay + linear map', base: {}, fit: ['decay'], map: true },
  { id: 'ginzoh-refit', label: 'Ginzoh structure (mate floors 25, mated cap 80, loss cap 60, cp×0.8), refitted floor + map', base: { cpScale: 0.8, agg: 'mean', allowMate: 25, missMate: 25, matedCap: 80, lossCap: 60, bonus: 0 }, fit: ['cpFloor'], map: true },
  { id: 'power-eq-floor-map', label: 'Power mean (equal weights) + exponent + cp floor + linear map', base: { agg: 'power', volWeight: 0 }, fit: ['power', 'cpFloor'], map: true },
];
const fitStructure = (st, list) => L.fitStructure(st, refsOf(list));

const crossValidate = (st, list) => L.crossValidate(st, refsOf(list)).map(r => ({ ...r, set: list.find(g => g.id === r.id).set }));
const bootstrapDiff = (a, b) => L.bootstrapMaeDiff(a, b);
const bands = (rows, key, edges, fmt) => edges.slice(0, -1).map((lo, i) => { const hi = edges[i + 1], sel = rows.filter(r => r[key] >= lo && r[key] < hi); return { band: fmt(lo, hi), ...metrics(sel) }; }).filter(b => b.n);

/* ---------- run ---------- */
console.log(`${games.length} analysed reference games (${CAL.length} calibration, ${VAL.length} validation), depth ${depth}`);
const results = { depth, games: games.length, cal: CAL.length, val: VAL.length, presets: {}, structures: {}, toggles: {} };
for (const id of Object.keys(L.ACCURACY_MODELS).filter(k => k !== 'caps2')) {
  const P = L.ACCURACY_MODELS[id].params;
  results.presets[id] = { name: L.ACCURACY_MODELS[id].name, cal: metrics(sides(CAL, P)), val: metrics(sides(VAL, P)), all: metrics(sides(games, P)) };
  console.log('preset', id.padEnd(12), 'all MAE', results.presets[id].all.mae.toFixed(2), 'r', results.presets[id].all.pearson.toFixed(3));
}
const appRows = games.flatMap(g => [['w', 'white'], ['b', 'black']].map(([s, k]) => ({ id: g.id, side: s, pred: g.dump.appAccuracy[s], ref: g[k].accuracy })));
results.presets.previousApp = { name: 'This app before this change (Lichess-style, own windowing)', all: metrics(appRows), val: metrics(appRows.filter(r => valIds.has(r.id))) };

const oofs = {};
for (const st of STRUCTURES) {
  const t0 = Date.now(), oof = crossValidate(st, CAL);
  oofs[st.id] = oof;
  results.structures[st.id] = { label: st.label, nParams: st.fit.length + (st.map ? 2 : 0), cv: metrics(oof) };
  console.log('cv', st.id.padEnd(22), 'MAE', results.structures[st.id].cv.mae.toFixed(2), 'RMSE', results.structures[st.id].cv.rmse.toFixed(2), 'r', results.structures[st.id].cv.pearson.toFixed(3), `${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
// pick: lowest CV MAE; prefer fewer parameters when within 0.15 points
const ranked = STRUCTURES.map(s => ({ s, m: results.structures[s.id].cv.mae, k: results.structures[s.id].nParams })).sort((a, b) => a.m - b.m);
let pick = ranked[0];
for (const r of ranked) if (r.m - ranked[0].m <= 0.15 && r.k < pick.k) pick = r;
results.selected = pick.s.id;
for (const st of STRUCTURES) results.structures[st.id].vsLichessCv = bootstrapDiff(oofs[st.id], oofs.lichess);

// toggles on the selected structure (book moves as best / skipped, forced moves skipped, mated cap)
const TOGGLES = [{ id: 'book-best', p: { book: 'best' } }, { id: 'book-skip', p: { book: 'skip' } }, { id: 'forced-skip', p: { forced: 'skip' } }, { id: 'matedCap', fitExtra: ['matedCap'] },
  { id: 'allowMate', fitExtra: ['allowMate'] }, { id: 'missMate', fitExtra: ['missMate'] }, { id: 'lossCap', fitExtra: ['lossCap'] }, { id: 'cpScale', fitExtra: ['cpScale'] }, { id: 'winSlope', fitExtra: ['k'] }, { id: 'hFloor', fitExtra: ['hFloor'] }];
let finalStruct = { ...pick.s };
let bestCv = results.structures[pick.s.id].cv.mae;
for (const t of TOGGLES) {
  if (t.id === 'hFloor' && !['lichess', 'power'].includes(finalStruct.base.agg || 'lichess')) continue;
  const st = { ...finalStruct, base: { ...finalStruct.base, ...(t.p || {}) }, fit: [...finalStruct.fit, ...(t.fitExtra || [])] };
  const oof = crossValidate(st, CAL), m = metrics(oof);
  const d = bootstrapDiff(oof, oofs[finalStruct.id] || crossValidate(finalStruct, CAL));
  results.toggles[t.id] = { cv: m, diff: d };
  console.log('toggle', t.id.padEnd(12), 'MAE', m.mae.toFixed(2), 'Δ', d.mean.toFixed(2), `[${d.lo.toFixed(2)}, ${d.hi.toFixed(2)}]`);
  // adopt only when the improvement is real: the bootstrap interval of the MAE difference lies below zero
  if (d.hi < 0 && m.mae < bestCv) { finalStruct = { ...st, id: finalStruct.id + '+' + t.id }; bestCv = m.mae; oofs[finalStruct.id] = oof; results.structures[finalStruct.id] = { label: finalStruct.label + ' + ' + t.id, cv: m }; }
}
results.selected = finalStruct.id;
const shipped = fitStructure(finalStruct, CAL);
const clean = Object.fromEntries(Object.entries(shipped).filter(([k, v]) => L.ACC_DEFAULTS[k] !== v));
results.shipped = clean;
const valRows = sides(VAL, shipped), calRows = sides(CAL, shipped), allRows = sides(games, shipped);
results.final = { cal: metrics(calRows), val: metrics(valRows), all: metrics(allRows),
  valByRating: bands(valRows, 'rating', [0, 800, 1400, 2000, 4000], (a, b) => (b >= 4000 ? `${a}+` : `${a}–${b - 1}`)),
  allByRating: bands(allRows, 'rating', [0, 800, 1400, 2000, 4000], (a, b) => (b >= 4000 ? `${a}+` : `${a}–${b - 1}`)),
  allByMoves: bands(allRows, 'moves', [0, 15, 30, 50, 1000], (a, b) => (b >= 1000 ? `${a}+ moves` : `${a}–${b - 1} moves`)),
  allBySet: ['general', 'checkmate'].map(s => ({ band: s, ...metrics(allRows.filter(r => r.set === s)) })),
  allByTime: ['bullet', 'blitz', 'rapid'].map(s => ({ band: s, ...metrics(allRows.filter(r => r.timeClass === s)) })).filter(b => b.n),
  valVsLichess: bootstrapDiff(valRows, sides(VAL, {})) };
results.rows = allRows.map(r => ({ ...r, val: valIds.has(r.id) }));
writeFileSync(join(ROOT, 'calibration', `results-d${depth}.json`), JSON.stringify(results, null, 1));
console.log('selected', results.selected, JSON.stringify(clean));
console.log('validation', JSON.stringify(results.final.val));
