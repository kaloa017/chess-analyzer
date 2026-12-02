// Generates the puzzle pool that ships inside the app (src/data/puzzles-seed.json) with the bundled Stockfish.
//   node tools/make-puzzles.mjs [--minutes 30] [--per-level 60] [--out src/data/puzzles-seed.json]
// It runs the same generator as the app (src/js/15-puzzles.js) — self-play positions after a deliberate mistake,
// ordinary positions with one clear move, and random endgames — keeps every verified puzzle, and stops when each
// difficulty level has --per-level puzzles or the time is up. The file is resumable: existing puzzles are kept.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLogic, ROOT } from '../test/helpers/load.mjs';
import { nodeStockfish } from '../test/helpers/engine.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const MINUTES = +arg('minutes', 30), PER = +arg('per-level', 60), OUT = arg('out', join(ROOT, 'src', 'data', 'puzzles-seed.json'));
const L = loadLogic(), eng = await nodeStockfish(L);
// compact rows: [fen, solution (uci, space separated), alternatives, level, depthNeeded, margin, mateIn (0 = none)]
let rows = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')).puzzles : [];
const have = new Set(rows.map(r => L.puzzleId(r[0], r[1].split(' ')[0])));
const count = () => { const c = Array(11).fill(0); rows.forEach(r => c[r[3]]++); return c; };
const save = () => writeFileSync(OUT, JSON.stringify({ app: 'chess-analyzer', version: 1, generated: new Date().toISOString(), puzzles: rows }));
const full = () => count().slice(1).every(n => n >= PER);
const t0 = Date.now(), log = () => console.log(`${Math.round((Date.now() - t0) / 1000)}s  total ${rows.length}  per level ${count().slice(1).join(' ')}`);
let games = 0, lastSave = Date.now();
const onFound = p => {
  if (have.has(p.id)) return;
  if (count()[p.diff] >= PER) return;                   // this level is full: do not let easy puzzles crowd out the rest
  have.add(p.id); rows.push([p.fen, p.sol.join(' '), (p.alt || []).join(' '), p.diff, p.depthNeeded, p.margin, p.mateIn || 0]);
};
const accept = () => false;                              // keep playing; every verified puzzle is reported through onFound
while ((Date.now() - t0) / 60000 < MINUTES && !full()) {
  const kind = games++ % 4;
  try {
    if (kind === 3) await L.puzzleRandomEndgame(eng, { attempts: 10, accept, onFound });
    else await L.puzzleSelfPlay(eng, { deep: kind === 1, accept, onFound, errRange: kind === 2 ? [5, 25] : undefined });
  } catch (e) { console.error('game failed:', e.message); }
  if (Date.now() - lastSave > 20000) { save(); log(); lastSave = Date.now(); }
}
save(); log(); eng.destroy(); process.exit(0);
