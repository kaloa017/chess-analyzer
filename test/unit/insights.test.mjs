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
