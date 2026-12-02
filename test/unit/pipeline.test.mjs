import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';
import { nodeStockfish } from '../helpers/engine.mjs';

const L = loadLogic();
let shared;
const engine = async () => (shared ||= await nodeStockfish(L));
after(() => shared && shared.destroy());
const OPERA = `[White "Paul Morphy"][Black "Duke Karl / Count Isouard"][Result "1-0"]
1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5
11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

test('pipeline with real Stockfish: classifications, opening, ending, progressive results', { timeout: 240000 }, async () => {
  const eng = await engine();
  const g = L.parsePgn(OPERA);
  const partials = [], phases = new Set();
  const res = await L.analyseGame(g, eng, { depth: 12 }, { onPartial: r => partials.push(r.analysed), onProgress: p => phases.add(p.phase) });
  assert.equal(res.partial, false);
  assert.equal(res.moves.length, g.plies.length);
  assert.ok(partials.length >= 1 && partials.every(n => n <= g.plies.length));
  assert.ok(phases.has('quick') && phases.has('deepen'));
  assert.match(res.opening.name, /Philidor/);
  assert.equal(res.end.reason, 'checkmate');
  const cls = san => res.moves[g.plies.findIndex(p => p.san === san)].cls;
  assert.equal(cls('Qb8+'), 'brilliant');
  assert.equal(cls('Nxb8'), 'forced');
  assert.equal(res.moves[0].cls, 'book');
  assert.ok(res.accuracy.w > res.accuracy.b);
  for (const r of res.moves) assert.ok(r.explain && r.explain.paras.length, 'every move is explained');
  // own-move evaluation and threats reuse the same machinery
  const i = g.plies.findIndex(p => p.san === 'b5');
  const own = await L.evaluateUserMove(eng, g.plies[i].fenBefore, res.moves[i].bestUci, { depth: 12 });
  assert.ok(['best', 'excellent', 'good', 'great'].includes(own.rec.cls), own.rec.cls);
  const thr = await L.threatSearch(eng, g.plies[28].fenBefore, { depth: 12 });   // before 15.Bxd7+: Black to move after Rd1
  assert.ok(thr && (thr.none || thr.threats.length));
});

test('analysis can be cancelled', { timeout: 120000 }, async () => {
  const eng = await engine();
  L.EVAL_CACHE.clear();
  const g = L.parsePgn(OPERA), signal = { stop: false };
  const p = L.analyseGame(g, eng, { depth: 18 }, { signal });
  setTimeout(() => { signal.stop = true; eng.cancel(signal); }, 300);
  await assert.rejects(p, e => e.name === 'AbortError');
  // the engine is usable again afterwards
  const r = await L.evalPosition(eng, L.START_FEN, 8);
  assert.ok(r.lines.length >= 1);
});
