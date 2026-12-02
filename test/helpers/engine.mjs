// Runs the bundled Stockfish 19 Lite build under Node and wraps it in the app's own UciEngine class,
// so tests and benchmarks exercise exactly the same engine protocol code as the browser.
import { createRequire } from 'node:module';
import { mkdirSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ROOT } from './load.mjs';

export async function nodeStockfish(L) {
  const dir = join(tmpdir(), 'chess-analyzer-sf19');
  mkdirSync(dir, { recursive: true });
  const js = join(ROOT, 'src', 'assets', 'stockfish-19-lite.js'), wasm = join(ROOT, 'src', 'assets', 'stockfish-19-lite.wasm');
  const tjs = join(dir, 'sf.cjs'), twasm = join(dir, 'sf.wasm');
  // the loader asks for sf.wasm on first use and stockfish.wasm for later instances
  for (const [src, dst] of [[js, tjs], [wasm, twasm], [wasm, join(dir, 'stockfish.wasm')]]) if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) copyFileSync(src, dst);
  const require = createRequire(import.meta.url);
  const inst = require(tjs)();
  // The WASM build emits output synchronously inside processCommand, so sends issued from a listener would
  // re-enter it; queue them and flush on the next macrotask like a Worker would.
  const out = []; let flushing = false;
  const flush = () => { flushing = false; while (out.length) inst.processCommand(out.shift()); };
  const transport = { onLine: null, onDead: null, send: cmd => { out.push(cmd); if (!flushing) { flushing = true; setImmediate(flush); } }, destroy() {} };
  inst.listener = line => transport.onLine && transport.onLine(String(line));
  const eng = new L.UciEngine(transport, L.ENGINES.stockfish);
  await eng.init();
  return eng;
}
