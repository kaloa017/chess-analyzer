// Runs the bundled Stockfish 19 Lite build under Node and wraps it in the app's own UciEngine class,
// so tests and benchmarks exercise exactly the same engine protocol code as the browser.
import { createRequire } from 'node:module';
import { mkdirSync, copyFileSync, existsSync, statSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ROOT } from './load.mjs';

export async function nodeStockfish(L) {
  // one folder per process: test files run in parallel, and two copying into one shared file failed on Windows with
  // EBUSY (the 3.18.6 release run); it is removed when the process ends
  const dir = join(tmpdir(), `chess-analyzer-sf19-${process.pid}`);
  if (!existsSync(dir)) { mkdirSync(dir, { recursive: true }); process.once('exit', () => { try { rmSync(dir, { recursive: true, force: true }); } catch (e) { /* still in use */ } }); }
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
