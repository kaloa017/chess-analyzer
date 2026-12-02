import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';

const L = loadLogic();
const PGN = `[White "a"][Black "b"]
1. e4 {[%clk 0:09:58]} e5 (1... c5 2. Nf3) 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5
11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

test('ply count from PGN text without parsing', () => {
  assert.equal(L.pgnPlyCount(PGN), L.parsePgn(PGN).plies.length);
  assert.equal(L.pgnPlyCount(''), 0);
  assert.equal(L.pgnPlyCount('1. e4 e5 2. Nf3 *'), 3);
});

test('batch plan: period, limit, already analysed, estimate', () => {
  const day = 864e5, now = Date.UTC(2026, 11, 1);
  const games = Array.from({ length: 6 }, (_, i) => ({ url: 'u' + i, pgn: '1. e4 e5 2. Nf3 Nc6 *', end_time: (now - i * day) / 1000 }));
  const p = L.batchPlan(games, new Set(['u0']), { from: now - 3.5 * day, to: null, limit: Infinity, depth: 12 });
  assert.equal(p.inRange, 4);           // u0..u3
  assert.equal(p.already, 1);
  assert.equal(p.todo.length, 3);
  assert.equal(p.plies, 12);
  assert.ok(p.sec > 0 && p.bytes > 0);
  const q = L.batchPlan(games, new Set(), { limit: 2, depth: 12 });
  assert.deepEqual([...q.todo.map(g => g.url)], ['u0', 'u1'], 'newest first');
});

test('batch speed is learnt and the ETA follows it', () => {
  const guess = L.batchSecPerPly(12, {});
  let sp = {};
  for (let i = 0; i < 10; i++) sp = L.batchSpeedUpdate(sp, 12, 80, 80 * 0.05);
  assert.ok(Math.abs(L.batchSecPerPly(12, sp) - 0.05) < 1e-9, 'measured speed wins after enough plies');
  assert.ok(L.batchSecPerPly(14, {}) > guess, 'deeper is slower');
  const eta = L.batchEta({ pliesTotal: 1000, pliesDone: 500, planSpp: 1, elapsed: 50 });
  assert.ok(Math.abs(eta - 50) < 1e-9, 'uses the measured 0.1 s per ply once 300+ plies are done');
  assert.equal(L.fmtEta(59), '59 s'); assert.equal(L.fmtEta(3600), '1 h'); assert.equal(L.fmtEta(5400), '1 h 30 min');
});

test('Chess.com game URL maps to the Library id', () => {
  assert.equal(L.ccIdFromUrl('https://www.chess.com/game/live/123456'), 'cc:live:123456');
  assert.equal(L.ccIdFromUrl('https://www.chess.com/game/daily/77'), 'cc:daily:77');
  assert.equal(L.ccIdFromUrl('https://lichess.org/abc'), null);
});

test('recent profiles: newest first, unique, capped', () => {
  const store = new Map();
  const M = loadLogic({ localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) } });
  for (let i = 0; i < 25; i++) M.addRecentProfile('user' + i);
  M.addRecentProfile('USER3');
  const r = M.recentProfiles();
  assert.equal(r.length, 20);
  assert.equal(r[0].u, 'USER3');
  assert.equal(r.filter(x => x.u.toLowerCase() === 'user3').length, 1);
});
