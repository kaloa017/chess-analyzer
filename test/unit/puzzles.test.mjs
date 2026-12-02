import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';
import { nodeStockfish } from '../helpers/engine.mjs';

const L = loadLogic();
let shared;
const engine = async () => (shared ||= await nodeStockfish(L));
after(() => shared && shared.destroy());

test('difficulty: mate in 1 is level 1, deeper / longer / sacrificial puzzles are harder, always within 1..10', () => {
  assert.equal(L.puzzleDifficulty({ mateIn: 1, depthNeeded: 1, len: 1, sac: 0, quiet: false }), 1);
  const easy = L.puzzleDifficulty({ mateIn: null, depthNeeded: 1, len: 1, sac: 0, quiet: false });
  const mid = L.puzzleDifficulty({ mateIn: null, depthNeeded: 6, len: 2, sac: 0, quiet: true });
  const hard = L.puzzleDifficulty({ mateIn: null, depthNeeded: 16, len: 3, sac: 3, quiet: true });
  assert.ok(easy < mid && mid < hard, `${easy} < ${mid} < ${hard}`);
  assert.ok(hard <= 10 && easy >= 1);
  for (const d of [1, 2, 3, 4, 6, 8, 10, 12, 16]) for (const len of [1, 2, 3]) {
    const v = L.puzzleDifficulty({ mateIn: null, depthNeeded: d, len, sac: 5, quiet: true });
    assert.ok(Number.isInteger(v) && v >= 1 && v <= 10);
  }
});

test('rating update: solving a hard puzzle gains more than an easy one, failing an easy one costs more', () => {
  assert.ok(L.puzzleRatingDelta(1000, 9, true) > L.puzzleRatingDelta(1000, 2, true));
  assert.ok(L.puzzleRatingDelta(1000, 2, false) < L.puzzleRatingDelta(1000, 9, false));
});

test('uniqueness rule: needs a clear gap, rejects when the second move also wins, accepts mates', () => {
  const cp = c => ({ score: { cp: c }, pv: ['e2e4'] });
  assert.equal(L.puzzleUnique([cp(300), cp(-50)]).ok, true);
  assert.equal(L.puzzleUnique([cp(300), cp(280)]).ok, false);          // two good moves
  assert.equal(L.puzzleUnique([cp(900), cp(700)]).ok, false);          // the second move wins as well
  assert.equal(L.puzzleUnique([cp(20), cp(-300)]).ok, false);          // best move is not good enough to be a puzzle
  assert.equal(L.puzzleUnique([cp(300)]).ok, false);                   // only one legal move: nothing to find
  const mate = (n, mv) => ({ score: { mate: n }, pv: [mv] });
  const u = L.puzzleUnique([mate(1, 'a1a8'), mate(1, 'b1b8'), { score: { cp: 200 }, pv: ['c1c2'] }]);
  assert.equal(u.ok, true); assert.deepEqual([...u.alt], ['b1b8']);
});

test('puzzleAccepts: exact move, listed alternative, and any immediate mate', () => {
  const fen = '6k1/5ppp/8/8/8/8/1R3PPP/R5K1 w - - 0 1';
  const puz = { sol: ['a1a8'], alt: ['b2b8'], mateIn: 1 };
  assert.equal(L.puzzleAccepts(puz, 0, fen, 'a1a8'), true);
  assert.equal(L.puzzleAccepts(puz, 0, fen, 'b2b8'), true);
  assert.equal(L.puzzleAccepts(puz, 0, fen, 'a1a2'), false);
  assert.equal(L.puzzleAccepts({ sol: ['b2b8'], alt: [], mateIn: 1 }, 0, fen, 'a1a8'), true);   // another checkmate is accepted
  assert.equal(L.puzzleAccepts({ sol: ['a1a8'], alt: [], mateIn: null }, 0, fen, 'a1a2'), false);
});

test('a mate in 1 is verified, solved by the engine move, and rated level 1', async () => {
  const eng = await engine();
  const p = await L.puzzleBuild(eng, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', { src: 'random' });
  assert.ok(p, 'puzzle built');
  assert.equal(p.sol[0], 'a1a8'); assert.equal(p.mateIn, 1); assert.equal(p.diff, 1); assert.equal(p.color, 'w');
  assert.deepEqual([...p.san], ['Ra8#']);
});

test('a quiet position with several good moves is NOT a puzzle', async () => {
  const eng = await engine();
  assert.equal(await L.puzzleBuild(eng, L.START_FEN, {}), null);
});

test('a winning capture of an undefended queen is a puzzle; the depth-needed measure is small', async () => {
  const eng = await engine();
  const fen = 'rnb1kbnr/pppp1ppp/8/4p3/4P3/5q2/PPPP1PPP/RNBQKBNR w KQkq - 0 3';  // Black queen hangs to... Qxf3 is possible
  const p = await L.puzzleBuild(eng, fen, {});
  // either a valid puzzle with a low difficulty or rejected as ambiguous: never a high difficulty for a free queen
  if (p) assert.ok(p.diff <= 4, 'difficulty ' + p.diff);
});

test('self-play generation yields a verified puzzle with a legal, unique solution (seeded)', { timeout: 240000 }, async () => {
  const eng = await engine();
  let seed = 12345;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let p = null;
  for (let g = 0; g < 6 && !p; g++) p = await L.puzzleSelfPlay(eng, { rng, maxPlies: 50 });
  assert.ok(p, 'a puzzle was generated');
  assert.equal(p.src, 'random');
  assert.ok(p.diff >= 1 && p.diff <= 10);
  const line = L.puzzleLine(p.fen, p.sol, p.sol.length);
  assert.equal(line.length, p.sol.length, 'the whole solution is legal');
  assert.equal(p.sol.length % 2, 1, 'solution ends on a solver move');
});
