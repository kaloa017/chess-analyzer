// Pack the reference games and their cached engine features into src/data/caps2-reference.json, which the build
// embeds so the Accuracy lab can compare models offline without re-analysing the reference set.
//   node tools/calibrate/bundle.mjs [--depth 16]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../test/helpers/load.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const depth = +arg('--depth', 16);
const ref = JSON.parse(readFileSync(join(ROOT, 'calibration/reference/chesscom-caps2.json'), 'utf8'));
const safe = id => id.replace(/[^A-Za-z0-9_.-]/g, '_');
const tag = (pgn, k) => (new RegExp(`\\[${k} "([^"]*)"\\]`).exec(pgn) || [])[1] || '';
const games = [];
for (const g of ref.games) {
  const f = join(ROOT, 'calibration', 'cache', 'd' + depth, safe(g.id) + '.json');
  if (!existsSync(f)) continue;
  const d = JSON.parse(readFileSync(f, 'utf8'));
  const moves = d.features.moves.map(({ c, top, lc, bk, b, a, s }) => ({ c, top, lc, bk, b, a, s }));
  games.push({ id: g.id, set: g.set, timeClass: g.timeClass, label: `${tag(g.pgn, 'White') || '?'} – ${tag(g.pgn, 'Black') || '?'}`, white: g.white, black: g.black, plies: d.plies, features: { moves, evW: d.features.evW } });
}
mkdirSync(join(ROOT, 'src', 'data'), { recursive: true });
const out = { about: ref.about + ` Engine features: this app, Stockfish 19 Lite, depth ${depth}.`, source: ref.source, depth, games };
writeFileSync(join(ROOT, 'src', 'data', 'caps2-reference.json'), JSON.stringify(out));
console.log(`${games.length} games, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
