import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';

const L = loadLogic();
// a fake review: every move "best" except the ones listed
function fakeReview(game, over = {}, wins = null) {
  const moves = game.plies.map((p, i) => ({ cls: over[i] || 'best', loss: over[i] === 'blunder' ? 0.4 : over[i] === 'miss' ? 0.2 : 0, bestSan: 'Qd1', phase: i < 8 ? 'opening' : 'middlegame' }));
  return { moves, accuracy: { w: 80, b: 70 }, phaseAcc: { w: { opening: 95, middlegame: 70 }, b: {} }, winsWhite: wins || game.plies.map(() => 50).concat(50), opening: { name: 'Test Opening' } };
}
const G = L.parsePgn(`[White "me"][Black "you"][Result "0-1"][TimeControl "60"]
1. e4 {[%clk 0:00:59]} e5 {[%clk 0:00:59]} 2. Nf3 {[%clk 0:00:50]} Nc6 {[%clk 0:00:58]} 3. Bc4 {[%clk 0:00:20]} Nf6 {[%clk 0:00:57]}
4. Ng5 {[%clk 0:00:05]} d5 {[%clk 0:00:55]} 5. exd5 {[%clk 0:00:04]} Na5 {[%clk 0:00:50]} 6. d6 {[%clk 0:00:03]} Qxd6 {[%clk 0:00:49]} 0-1`);

test('game insights: thrown win, time trouble, quick errors, phases', () => {
  const wins = [50, 55, 60, 70, 80, 90, 92, 92, 60, 40, 20, 10, 5];
  const res = fakeReview(G, { 6: 'mistake', 8: 'blunder', 10: 'blunder' }, wins);
  const ins = L.gameInsights(G, res, 'w');
  const txt = ins.map(x => x.b + ' ' + x.text).join('\n');
  assert.match(txt, /Winning position not converted/);
  assert.match(txt, /Turning point/);
  assert.match(txt, /time trouble|Time trouble/);
  assert.match(txt, /quick error/);
  assert.match(txt, /Strongest in the opening, weakest in the middlegame/);
  for (const x of ins) assert.ok(['g', 'b', 'w', 'n'].includes(x.tone));
});

test('library insights: trend, colours, conversion, openings', () => {
  const item = (i, o) => ({ side: i % 2 ? 'b' : 'w', result: i % 3 ? 'win' : 'loss', timeClass: i % 2 ? 'blitz' : 'rapid', acc: 60 + i, phaseAcc: { opening: 90, endgame: 60 },
    opening: i % 2 ? 'A' : 'B', moves: 30, errors: 3, blunders: 1, misses: { length: 0 }, peak: { w: 90, i: 5 }, low: { w: 40, i: 3 },
    underPressure: { length: 2 }, pressureErrors: { length: 1 }, calmMoves: 20, calmErrors: 2, fastErrors: { length: 1 }, t: Date.UTC(2026, 0, 1 + i), ...o });
  const items = Array.from({ length: 24 }, (_, i) => item(i));
  const txt = L.libraryInsights(items).map(x => x.b + ' ' + x.text).join('\n');
  assert.match(txt, /Improving/);
  assert.match(txt, /Converted \d+ of 24 winning positions/);
  assert.match(txt, /endgame is the weak spot/);
  assert.match(txt, /Most accurate in blitz/);
  assert.match(txt, /blunders per 100 moves/);
  assert.equal(L.libraryInsights([]).length, 0);
});

test('opening tree: counts, scores, own-move errors, weak spots', () => {
  const it = (sans, result, cls = []) => ({ sans: sans.split(' '), side: 'w', result, cls, gid: sans + result });
  const items = [it('e4 e5 Nf3 Nc6 Bc4 Nd4', 'loss', [null, null, null, null, 'mistake']), it('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5', 'loss', [null, null, null, null, 'blunder']),
    it('e4 e5 Nf3 Nc6 Bc4 Nd4 c3', 'loss', [null, null, null, null, 'inaccuracy']), it('e4 c5 Nf3', 'win', ['best'])];
  const root = L.openingTree(items);
  assert.equal(root.n, 4);
  const e4 = root.kids.get('e4');
  assert.equal(e4.n, 4); assert.equal(e4.win, 1); assert.equal(e4.my.best, 1);
  const bc4 = e4.kids.get('e5').kids.get('Nf3').kids.get('Nc6').kids.get('Bc4');
  assert.equal(L.treeScore(bc4), 0); assert.equal(L.treeErrRate(bc4), 1);
  const spots = L.treeWeakSpots(root);
  assert.ok(spots.length >= 1);
  assert.deepEqual([...spots[0].path], ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'], 'the deepest position of the losing chain');
});

test('spaced repetition: boxes move up on success, back to 0 on a miss', () => {
  const now = Date.UTC(2026, 0, 1);
  let s = L.srsNext(null, true, now);
  assert.equal(s.box, 1); assert.equal(s.due, now + 864e5);
  s = L.srsNext(s, true, now); assert.equal(s.box, 2); assert.equal(s.due, now + 3 * 864e5);
  s = L.srsNext(s, false, now); assert.equal(s.box, 0); assert.equal(s.due, now + 600e3);
  const q = L.srsQueue([{ id: 'a', srs: { due: now - 5 } }, { id: 'b' }, { id: 'c', srs: { due: now + 1e9 } }, { id: 'd', srs: { due: now - 50 } }], now);
  assert.deepEqual(q.map(p => p.id), ['d', 'a', 'b']);
});
