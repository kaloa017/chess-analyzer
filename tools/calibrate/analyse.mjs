// Analyse the reference games with the app's own pipeline (bundled Stockfish 19 Lite, same code as the browser) and
// cache the raw, model-independent engine data per move, so accuracy models can be re-scored without re-analysis.
//
//   node tools/calibrate/analyse.mjs [--depth 16] [--shard 0/2] [--set calibration/reference/chesscom-caps2.json]
//
// Output: calibration/cache/d<depth>/<game id>.json  (skipped when it already exists)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadLogic, ROOT } from '../../test/helpers/load.mjs';
import { nodeStockfish } from '../../test/helpers/engine.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const depth = +arg('--depth', 16);
const [shard, shards] = arg('--shard', '0/1').split('/').map(Number);
const setFile = join(ROOT, arg('--set', 'calibration/reference/chesscom-caps2.json'));
const outDir = join(ROOT, 'calibration', 'cache', 'd' + depth);
mkdirSync(outDir, { recursive: true });

const L = loadLogic();
const { games } = JSON.parse(readFileSync(setFile, 'utf8'));
const safe = id => id.replace(/[^A-Za-z0-9_.-]/g, '_');
const todo = games.filter((g, i) => i % shards === shard && !existsSync(join(outDir, safe(g.id) + '.json')));
console.log(`depth ${depth}, shard ${shard}/${shards}: ${todo.length} games to analyse`);

const eng = await nodeStockfish(L);
for (const [k, g] of todo.entries()) {
  const t0 = Date.now();
  const game = L.parsePgn(g.pgn);
  L.EVAL_CACHE.clear();                       // every game starts cold: results must not depend on analysis order
  const res = await L.analyseGame(game, eng, { depth, explain: false });
  writeFileSync(join(outDir, safe(g.id) + '.json'), JSON.stringify(L.referenceDump(game, res)));
  console.log(`  [${shard}] ${k + 1}/${todo.length} ${g.id} ${game.plies.length} plies ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
eng.destroy();
process.exit(0);
