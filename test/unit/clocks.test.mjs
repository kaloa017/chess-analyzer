import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';
const L = loadLogic();

test('move times come from %clk comments (with increment, first moves from the base time, variations ignored)', () => {
  const pgn = `[TimeControl "600+5"]\n[White "a"]\n[Black "b"]\n\n1. e4 {[%clk 0:09:58.0]} 1... e5 {[%clk 0:09:57.0]} 2. Nf3 {[%clk 0:09:50.5]} (2. Nc3 {[%clk 0:00:01]}) 2... Nc6 {[%clk 0:09:40.0]} 3. Bb5 $1 {[%clk 0:09:49.5]} *`;
  const g = L.parsePgn(pgn), t = g.plies.map(p => p.t);
  assert.equal(g.plies.length, 5);
  assert.deepEqual([...t], [7, 8, 12.5, 22, 6]);   // 600-598+5, 600-597+5, 598-590.5+5, 597-580+5, 590.5-589.5+5
  assert.equal(g.plies[0].clk, 598);
});
test('no clock tags → no times; daily games without a base time only give differences', () => {
  assert.equal(L.parsePgn('1. e4 e5 *').plies[0].t, undefined);
  const g = L.parsePgn('[TimeControl "1/86400"]\n\n1. e4 {[%clk 23:59:00]} e5 {[%clk 23:58:00]} 2. Nf3 {[%clk 23:50:00]} *');
  assert.deepEqual([...g.plies.map(p => p.t)], [undefined, undefined, 540]);
});
test('time formatting', () => {
  assert.equal(L.fmtMoveTime(0.8), '0.8s'); assert.equal(L.fmtMoveTime(23.4), '23s'); assert.equal(L.fmtMoveTime(65), '1m 05s'); assert.equal(L.fmtMoveTime(null), '');
  assert.equal(L.fmtClock(598), '9:58'); assert.equal(L.fmtClock(3725), '1:02:05');
});
