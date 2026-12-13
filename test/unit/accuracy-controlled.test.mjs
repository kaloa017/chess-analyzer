// Accuracy calibration on controlled games (real Stockfish): the model must order these as a chess player would.
// Exact values are not asserted (they depend on engine version and depth); the ordering and broad ranges are.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLogic } from '../helpers/load.mjs';
import { nodeStockfish } from '../helpers/engine.mjs';

const L = loadLogic();
const G = JSON.parse(readFileSync(new URL('../fixtures/accuracy-controlled.json', import.meta.url))).games;
let eng;
after(() => eng && eng.destroy());

test('controlled games: perfect > occasional inaccuracies > occasional mistakes > random; the side that erred scores lower', { timeout: 600000 }, async () => {
  eng = await nodeStockfish(L);
  const acc = {};
  for (const k of ['selfplay', 'inaccuracies', 'mistakes', 'blunder1', 'random']) {
    const g = L.parsePgn(G[k]);
    const r = await L.analyseGame(g, eng, { depth: 11, explain: false, deep: false });
    acc[k] = r.accuracy;
  }
  const msg = JSON.stringify(acc);
  assert.ok(acc.selfplay.w >= 95 && acc.selfplay.b >= 95, 'engine-best play scores ≥95 ' + msg);
  assert.ok(acc.inaccuracies.w < acc.selfplay.w - 2, 'inaccuracies cost accuracy ' + msg);
  assert.ok(acc.mistakes.w < acc.inaccuracies.w, 'mistakes cost more than inaccuracies ' + msg);
  assert.ok(acc.inaccuracies.w < acc.inaccuracies.b && acc.mistakes.w < acc.mistakes.b, 'only the side that erred loses accuracy ' + msg);
  assert.ok(acc.blunder1.w < 97, 'one blunder is visible in the game score ' + msg);
  assert.ok(acc.random.w < 60 && acc.random.b < 60, 'random moves score low ' + msg);
  assert.ok(Math.max(acc.random.w, acc.random.b) < Math.min(acc.mistakes.w, acc.inaccuracies.w), 'random play is below any engine-guided play ' + msg);
});
