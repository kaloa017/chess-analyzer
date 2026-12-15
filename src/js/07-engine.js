/* Engine layer. Bundled Stockfish.js 19 Lite single-threaded WASM runs offline in a Web Worker.
   Fallback: small built-in alpha-beta searcher if the browser cannot start WebAssembly.
   All engine work goes through one priority queue so interactive requests (your own moves, threats) jump ahead of
   background game analysis, and every job can be cancelled through its `signal` object ({ stop: boolean }). */
const ENGINES = {
  native: {
    id: 'native', name: 'Stockfish (desktop)', reliable: true,
    version: 'Official Stockfish · full NNUE network · native, all CPU cores',
    notes: 'Desktop app only, a one-time download of about 80 MB from the official Stockfish release. Much stronger per move and typically 10–20× faster than the browser engine, so reviews go deeper in the same time. Falls back to Stockfish 19 Lite if it cannot start.',
  },
  stockfish: {
    id: 'stockfish', name: 'Stockfish 19 Lite', reliable: true,
    version: 'Stockfish 19 · stockfish.js 19.0.1 · NNUE lite net · single-threaded WebAssembly',
    notes: 'Full-strength engine (well above 3000 Elo). Runs in a background worker, offline. Supports depth 8–24 and 3 principal variations.',
  },
  basic: {
    id: 'basic', name: 'Built-in engine (basic)', reliable: false,
    version: 'JavaScript alpha-beta, depth 2–4, material + centralisation evaluation',
    notes: 'Weak fallback (roughly club level) for browsers without WebAssembly. Move labels are rough and rating estimates are hidden.',
  },
};
const ENGINE_STATUS = { stockfish: null, native: null };
// the desktop app's native engine: { available, cores, memMB } once asked; null before / outside the desktop app
let NATIVE_INFO = null;
const hasNativeBridge = () => typeof window !== 'undefined' && !!(window.desktop && window.desktop.engine);
async function nativeInfo() {
  if (!hasNativeBridge()) return { available: false };
  if (!NATIVE_INFO) { try { NATIVE_INFO = await window.desktop.engine.info(); } catch (e) { NATIVE_INFO = { available: false }; } }
  return NATIVE_INFO;
}
/* One-time download of the desktop engine (it is not inside the exe). NATIVE_DL: { busy, phase, got, total, err } */
let NATIVE_DL = null, nativeDlBus = false;
const nativeDlText = d => (!d ? '' : d.err ? 'Download failed: ' + d.err + '. You can download Stockfish for Windows in your browser (stockfishchess.org) and use “Choose a file…” in Settings → Engine.' : `${d.phase || 'Starting'}…${d.total ? ` ${(d.got / 1048576).toFixed(0)} of ${(d.total / 1048576).toFixed(0)} MB (${Math.floor((d.got / d.total) * 100)}%)` : ''}`);
async function installNativeEngine(onUpdate, how) {
  if (!hasNativeBridge() || !window.desktop.engine.install) return { ok: false, message: 'only in the desktop app' };
  if (NATIVE_DL && NATIVE_DL.busy) { NATIVE_DL.cb = onUpdate; return NATIVE_DL.p; }
  if (!nativeDlBus) { nativeDlBus = true; window.desktop.engine.onInstallProgress(x => { if (NATIVE_DL && NATIVE_DL.busy) { Object.assign(NATIVE_DL, x); if (NATIVE_DL.cb) NATIVE_DL.cb(); } }); }
  NATIVE_DL = { busy: true, phase: 'Starting', got: 0, total: 0, cb: onUpdate };
  if (onUpdate) onUpdate();
  NATIVE_DL.p = window.desktop.engine.install(how).then(async r => {
    const cb = NATIVE_DL && NATIVE_DL.cb;
    NATIVE_INFO = null; ENGINE_STATUS.native = null;
    NATIVE_DL = r && (r.ok || r.cancelled) ? null : { busy: false, err: (r && r.message) || 'unknown error' };
    await nativeInfo();
    if (cb) cb();
    return r;
  });
  return NATIVE_DL.p;
}
async function uninstallNativeEngine() {
  if (!hasNativeBridge() || !window.desktop.engine.uninstall) return { ok: false };
  const r = await window.desktop.engine.uninstall();
  NATIVE_INFO = null; ENGINE_STATUS.native = null; await nativeInfo();
  return r;
}

/* "stockfish" is the setting everyone had before the desktop engine existed: on the desktop it means "the best engine
   available" until the user picks one explicitly (engineChosen). */
async function resolveEngineId(id, settings) {
  if (id === 'native' || (id === 'stockfish' && !(settings && settings.engineChosen))) {
    const i = await nativeInfo();
    if (i.available && ENGINE_STATUS.native !== false && typeof ENGINE_STATUS.native !== 'string') return 'native';
    return 'stockfish';
  }
  return id;
}      // null = not tried yet, true = running, string = failure reason
function engineAvailable(id) {
  if (id === 'basic') return true;
  if (id === 'native') return !!(NATIVE_INFO && NATIVE_INFO.available) && typeof ENGINE_STATUS.native !== 'string';
  if (typeof WebAssembly !== 'object' || typeof Worker !== 'function' || typeof DecompressionStream !== 'function') return false;
  return ENGINE_STATUS.stockfish === null || ENGINE_STATUS.stockfish === true;
}
const abortError = () => { const e = new Error('Analysis cancelled'); e.name = 'AbortError'; return e; };

// Browser transport: ONE self-contained blob worker (no importScripts and no blob fetches, which browsers block when
// the page is opened straight from disk): a small boot header that carries the WASM bytes and answers the loader's
// fetch of the .wasm file, followed by the Stockfish.js loader.
class WorkerTransport {
  constructor() {
    const js = document.getElementById('sf19-js').textContent.trim(), wel = document.getElementById('sf19-wasm'), wasm = wel.textContent.trim();
    // the WASM is stored deflate-compressed (1.6 instead of 2.5 MB of base64; 3.18.4): the worker inflates it as it compiles
    const inflate = wel.dataset.enc === 'deflate-raw';
    const toBytes = b64 => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
    const boot = `(function () {
  var bin = atob(${JSON.stringify(wasm)}), n = bin.length, bytes = new Uint8Array(n);
  for (var i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);
  var MARK = 'sf19-embedded://stockfish.wasm', INFLATE = ${inflate};
  self.__SF19_WASM_URL__ = MARK;
  var realFetch = self.fetch ? self.fetch.bind(self) : null;
  self.fetch = function (u, o) {
    if (String(u) === MARK) return Promise.resolve(new Response(INFLATE ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')) : bytes, { status: 200, headers: { 'Content-Type': 'application/wasm' } }));
    return realFetch ? realFetch(u, o) : Promise.reject(new Error('fetch unavailable'));
  };
  var orig = WebAssembly.instantiateStreaming;
  WebAssembly.instantiateStreaming = function (resp, imports) {
    var copy = resp.clone();
    var first = orig ? orig.call(WebAssembly, resp, imports) : Promise.reject(new Error('no streaming'));
    return first.catch(function () { return copy.arrayBuffer().then(function (buf) { return WebAssembly.instantiate(buf, imports); }); });
  };
})();
`;
    this.url = URL.createObjectURL(new Blob([boot, toBytes(js)], { type: 'application/javascript' }));
    this.worker = new Worker(this.url);
    this.onLine = null; this.onDead = null;
    this.worker.onmessage = e => this.onLine && this.onLine(typeof e.data === 'string' ? e.data : '');
    this.worker.onerror = ev => this.onDead && this.onDead(new Error('Stockfish worker error' + (ev && ev.message ? ': ' + ev.message : '')));
  }
  send(cmd) { if (this.worker) this.worker.postMessage(cmd); }
  destroy() { if (this.worker) this.worker.terminate(); this.worker = null; URL.revokeObjectURL(this.url); }
}

class UciEngine {
  constructor(transport, meta = ENGINES.stockfish) {
    Object.assign(this, { t: transport, id: meta.id, name: meta.name, reliable: meta.reliable !== false });
    this.queue = []; this.cur = null; this.seq = 0; this.listener = null; this._mpv = 0; this._dead = null; this._opt = {};
    this.graceMs = 10000;   // watchdog: how long past its time limit a search may run before it is stopped, then declared dead
    transport.onLine = line => this.listener && this.listener(line);
    transport.onDead = err => { this._dead = err; if (this.listener) this.listener('__dead__'); };
  }
  init(timeoutMs = 60000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.listener = null; reject(new Error('Stockfish initialization timed out')); }, timeoutMs);
      this.listener = line => {
        if (line === '__dead__') { clearTimeout(timer); this.listener = null; reject(this._dead); }
        else if (line.startsWith('id name ')) this.engineIdName = line.slice(8).trim();
        else if (line.includes('uciok')) { for (const [k, v] of this.initOpts || []) this.t.send(`setoption name ${k} value ${v}`); if (!(this.initOpts || []).some(([k]) => k === 'Hash')) this.t.send('setoption name Hash value 64'); this.t.send('setoption name MultiPV value 3'); this._mpv = 3; this.t.send('isready'); }
        else if (line.includes('readyok')) { clearTimeout(timer); this.listener = null; resolve(); }
      };
      this.t.send('uci');
    });
  }
  // job queue: higher priority first, FIFO within a priority
  _run(fn, o = {}) {
    return new Promise((resolve, reject) => {
      const job = { fn, prio: o.priority || 0, signal: o.signal || null, resolve, reject, seq: this.seq++ };
      let i = this.queue.findIndex(j => j.prio < job.prio); if (i < 0) i = this.queue.length;
      this.queue.splice(i, 0, job);
      this._pump();
    });
  }
  async _pump() {
    if (this.cur || !this.queue.length) return;
    const job = this.cur = this.queue.shift();
    try {
      if (job.signal && job.signal.stop) throw abortError();
      job.resolve(await job.fn(job));
    } catch (e) { job.reject(e); }
    this.cur = null; this._pump();
  }
  // drop queued jobs that belong to `signal` and stop the running one if it is theirs
  cancel(signal) {
    this.queue = this.queue.filter(j => { if (j.signal !== signal) return true; j.reject(abortError()); return false; });
    if (this.cur && this.cur.signal === signal) this.t.send('stop');
  }
  stop() { this.t.send('stop'); }
  /* Watchdog for one search: `stop` once it runs graceMs past its time limit; if there is still no answer after another
     graceMs, the engine is declared dead (a hung worker or process), the search fails, and later jobs fail at once so
     the app can start a new engine (getEngine). Returns a function that clears the timers. */
  _watch(limitMs, reject) {
    let t2 = null;
    const t1 = setTimeout(() => {
      this.t.send('stop');
      t2 = setTimeout(() => { this._dead = new Error('The engine stopped responding'); this.listener = null; reject(this._dead); }, this.graceMs);
    }, limitMs + this.graceMs);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }
  pending() { return this.queue.length + (this.cur ? 1 : 0); }
  // Clear the hash once per game; afterwards the transposition table is shared between neighbouring positions.
  newGame(o = {}) {
    return this._run(() => new Promise((resolve, reject) => {
      if (this._dead) return reject(this._dead);
      this.listener = txt => { if (txt === '__dead__') reject(this._dead); else if (txt.includes('readyok')) { this.listener = null; resolve(); } };
      this.t.send('ucinewgame'); this.t.send('isready');
    }), o);
  }
  /* fen + optional `moves` (UCI, played from fen) so the engine knows the repetition history.
     Resolves { lines: [{score, pv, depth}], depth, partial } — lines is empty when there is no legal move. */
  analyse(fen, depth, o = {}) {
    const mpv = o.multipv || 3, cap = o.movetime || 25000, moves = o.moves || [];
    return this._run(job => new Promise((resolve, reject) => {
      if (this._dead) return reject(this._dead);
      const lines = {}, lower = {}; let maxDepth = 0;
      const unwatch = this._watch(cap, reject);
      this.listener = txt => {
        if (txt === '__dead__') { unwatch(); this.listener = null; return reject(this._dead); }
        if (txt.startsWith('info') && txt.includes(' score ') && txt.includes(' pv ') && !/upperbound/.test(txt)) {
          const d = txt.match(/ depth (\d+)/), sc = txt.match(/ score (cp|mate) (-?\d+)/), mp = txt.match(/ multipv (\d+)/), pv = txt.match(/ pv (.+)$/);
          if (d && sc && pv) {
            const idx = mp ? +mp[1] : 1;
            const e = { score: sc[1] === 'cp' ? { cp: +sc[2] } : { mate: +sc[2] }, pv: pv[1].trim().split(/\s+/), depth: +d[1] };
            if (/lowerbound/.test(txt)) lower[idx] = e; else { lines[idx] = e; maxDepth = Math.max(maxDepth, +d[1]); }
          }
        } else if (txt.startsWith('bestmove')) {
          unwatch(); this.listener = null;
          // a search stopped mid-iteration (time cap) can leave a slot with the previous depth's line: one line per first
          // move (the deeper one), and if the engine's own move was failing high when it stopped, that line comes first
          const seen = new Map(), best = txt.split(/\s+/)[1];
          for (const l of Object.keys(lines).sort((a, b) => a - b).map(k => lines[k])) { const o = seen.get(l.pv[0]); if (!o || l.depth > o.depth) seen.set(l.pv[0], l); }
          const arr = [...seen.values()], hi = Object.values(lower).find(l => l.pv[0] === best);
          if (arr.length && arr[0].pv[0] !== best && hi && hi.depth >= arr[0].depth) { const j = arr.findIndex(l => l.pv[0] === best); if (j >= 0) arr.splice(j, 1); arr.unshift(hi); }
          resolve({ lines: arr, depth: maxDepth, partial: !!(job.signal && job.signal.stop) });
        }
      };
      // analysis is always at full strength, even after play() limited it
      if (this._opt.UCI_LimitStrength === 'true') { this.t.send('setoption name UCI_LimitStrength value false'); this._opt.UCI_LimitStrength = 'false'; }
      if (this._opt['Skill Level'] && this._opt['Skill Level'] !== '20') { this.t.send('setoption name Skill Level value 20'); this._opt['Skill Level'] = '20'; }
      if (this._mpv !== mpv) { this.t.send('setoption name MultiPV value ' + mpv); this._mpv = mpv; }
      this.t.send('position fen ' + fen + (moves.length ? ' moves ' + moves.join(' ') : ''));
      this.t.send(`go depth ${depth} movetime ${cap}`);
    }), o);
  }
  /* Choose a move to PLAY (the bot on the Play page), optionally at reduced strength:
     o = { elo (1320–3190, UCI_LimitStrength) | skill (0–20), depth, movetime, moves }. Resolves the UCI move. */
  play(fen, o = {}) {
    return this._run(() => new Promise((resolve, reject) => {
      if (this._dead) return reject(this._dead);
      const opts = o.elo ? [['UCI_LimitStrength', 'true'], ['UCI_Elo', Math.max(1320, Math.min(3190, Math.round(o.elo)))], ['Skill Level', 20]] : [['UCI_LimitStrength', 'false'], ['Skill Level', o.skill == null ? 20 : o.skill]];
      for (const [k, v] of opts) if (this._opt[k] !== String(v)) { this.t.send(`setoption name ${k} value ${v}`); this._opt[k] = String(v); }
      if (this._mpv !== 1) { this.t.send('setoption name MultiPV value 1'); this._mpv = 1; }
      const unwatch = this._watch(o.movetime || 3000, reject);
      this.listener = txt => {
        if (txt === '__dead__') { unwatch(); this.listener = null; return reject(this._dead); }
        if (txt.startsWith('bestmove')) { unwatch(); this.listener = null; const m = txt.split(/\s+/)[1]; resolve(m && m !== '(none)' ? m : null); }
      };
      this.t.send('position fen ' + fen + (o.moves && o.moves.length ? ' moves ' + o.moves.join(' ') : ''));
      this.t.send(o.depth ? `go depth ${o.depth} movetime ${o.movetime || 3000}` : `go movetime ${o.movetime || 500}`);
    }), o);
  }
  destroy() { if (this.t.destroy) this.t.destroy(); }
}
class StockfishEngine extends UciEngine {
  constructor() { super(new WorkerTransport(), ENGINES.stockfish); }
}

/* ---------- built-in fallback engine (weaker, but works offline) ---------- */
class MiniEngine {
  constructor() { Object.assign(this, { id: 'basic', name: ENGINES.basic.name, reliable: false, nodes: 0, limit: 60000, _chain: Promise.resolve() }); }
  async init() {}
  async newGame() {}
  stop() {}
  cancel() {}
  pending() { return 0; }
  destroy() {}
  _eval(p) {
    let s = 0;
    for (let i = 0; i < 64; i++) {
      const c = p.b[i]; if (!c) continue;
      const t = c.toUpperCase(), w = c === t, r = i >> 3, f = i & 7;
      let v = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 }[t];
      const cen = 3.5 - Math.abs(f - 3.5) + 3.5 - Math.abs(r - 3.5);
      if (t === 'N' || t === 'B') v += cen * 6;
      if (t === 'P') v += (w ? r - 1 : 6 - r) * 6 + (f > 2 && f < 5 ? 6 : 0);
      if (t === 'Q') v += cen * 2;
      s += w ? v : -v;
    }
    return p.turn === 'w' ? s : -s;
  }
  _order(ms) { return ms.sort((a, b) => (pv(b.cap) * 10 - pv(b.piece)) - (pv(a.cap) * 10 - pv(a.piece))); }
  _q(p, alpha, beta, d) {
    this.nodes++;
    const stand = this._eval(p);
    if (d <= 0 || stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    for (const m of this._order(pseudoMoves(p).filter(x => (x.cap || x.promo) && isLegal(p, x)))) {
      const u = makeMove(p, m); const sc = -this._q(p, -beta, -alpha, d - 1); undoMove(p, m, u);
      if (sc >= beta) return sc;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }
  _s(p, d, alpha, beta, ply) {
    this.nodes++;
    const ms = legalMoves(p);
    if (!ms.length) return inCheck(p) ? -30000 + ply : 0;
    if (p.half >= 100) return 0;
    if (d <= 0) return this._q(p, alpha, beta, 4);
    let best = -Infinity;
    for (const m of this._order(ms)) {
      const u = makeMove(p, m); const sc = -this._s(p, d - 1, -beta, -alpha, ply + 1); undoMove(p, m, u);
      if (sc > best) best = sc;
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
      if (this.nodes > this.limit * 8) break;
    }
    return best;
  }
  async play(fen, o = {}) { const r = await this.analyse(fen, o.depth || 8, { multipv: 1, moves: o.moves }); return r.lines[0] ? r.lines[0].pv[0] : null; }
  analyse(fen, depth, o = {}) {
    const run = async () => {
      if (o.signal && o.signal.stop) throw abortError();
      await new Promise(r => setTimeout(r, 0));
      const p = parseFen(fen);
      for (const u of o.moves || []) { const m = parseUci(p, u); if (m) makeMove(p, m); }
      const ms = this._order(legalMoves(p));
      if (!ms.length) return { lines: [], depth: 0 };
      const d = Math.max(2, Math.min(4, Math.round(depth / 4)));
      this.nodes = 0;
      const top = [], n = Math.max(1, o.multipv || 3);
      for (const m of ms) {
        const alpha = top.length < n ? -Infinity : top[n - 1].s - 1;
        const u = makeMove(p, m);
        const sc = -this._s(p, d - 1, -Infinity, -alpha, 1);
        undoMove(p, m, u);
        if (top.length < n || sc > top[n - 1].s) { top.push({ m, s: sc }); top.sort((a, b) => b.s - a.s); top.length = Math.min(top.length, n); }
      }
      const toScore = s => Math.abs(s) > 29000 ? { mate: s > 0 ? Math.ceil((30000 - s) / 2) : -Math.ceil((30000 + s) / 2) } : { cp: s };
      return { lines: top.map(t => ({ score: toScore(t.s), pv: [uciOf(t.m)], depth: d })), depth: d };
    };
    const p = this._chain.then(run, run); this._chain = p.catch(() => {}); return p;
  }
}

/* UCI over the desktop app's IPC bridge to a native Stockfish process */
const NATIVE_T = new Map();
let nativeBusOn = false;
class NativeTransport {
  constructor() { this.onLine = null; this.onDead = null; this.id = null; this.pending = []; }
  async start() {
    if (!nativeBusOn) { nativeBusOn = true; window.desktop.engine.onEvent((id, kind, payload) => { const t = NATIVE_T.get(id); if (!t) return; if (kind === 'line') { if (t.onLine) t.onLine(payload); } else { NATIVE_T.delete(id); if (t.onDead) t.onDead(new Error('The desktop engine stopped (' + payload + ')')); } }); }
    this.id = await window.desktop.engine.start();
    NATIVE_T.set(this.id, this);
    const q = this.pending; this.pending = null; for (const c of q) window.desktop.engine.send(this.id, c);
  }
  send(cmd) { if (this.id == null) { if (this.pending) this.pending.push(cmd); return; } window.desktop.engine.send(this.id, cmd); }
  destroy() { if (this.id != null) { NATIVE_T.delete(this.id); window.desktop.engine.stop(this.id); } this.id = null; }
}
// o.threads: CPU threads for this instance (default: all cores but one); o.hash: MB
async function createNativeEngine(o = {}) {
  const info = await nativeInfo();
  if (!info.available) throw new Error('not installed with this copy of the app');
  const t = new NativeTransport();
  await t.start();
  const e = new UciEngine(t, ENGINES.native);
  const threads = o.threads || Math.max(1, Math.min((info.cores || 2) - 1, 32)), hash = o.hash || (info.memMB >= 12000 ? 512 : info.memMB >= 6000 ? 256 : 128);
  e.initOpts = [['Threads', threads], ['Hash', hash]];
  try { await e.init(20000); } catch (err) { t.destroy(); throw err; }
  e.name = (e.engineIdName || 'Stockfish') + ' (desktop)';
  e.threads = threads;
  return e;
}
async function createEngine(id, onStatus, o = {}) {
  if (id === 'basic') { onStatus && onStatus('Using the basic built-in engine.'); return new MiniEngine(); }
  if ((await resolveEngineId(id, o.settings)) === 'native') {
    try {
      onStatus && onStatus('Starting the desktop engine (native Stockfish)…');
      const e = await createNativeEngine(o);
      ENGINE_STATUS.native = true;
      return e;
    } catch (err) {
      ENGINE_STATUS.native = err.message || String(err);
      onStatus && onStatus('The desktop engine could not be started (' + ENGINE_STATUS.native + '). Using Stockfish 19 Lite.');
    }
  }
  try {
    if (typeof WebAssembly !== 'object' || typeof Worker !== 'function') throw new Error('this browser has no WebAssembly/Web Worker support');
    const e = new StockfishEngine();
    onStatus && onStatus('Starting bundled Stockfish 19 Lite…');
    await e.init();
    ENGINE_STATUS.stockfish = true;
    return e;
  } catch (err) {
    ENGINE_STATUS.stockfish = err.message || String(err);
    onStatus && onStatus('Bundled Stockfish 19 Lite could not be started (' + ENGINE_STATUS.stockfish + '). Using the basic built-in engine; results are rougher.');
    return new MiniEngine();
  }
}

/* Pick a human-like move. lines: engine lines [{score, pv}] for the side to move (best first); moves: [{uci, capture,
   check}] all legal moves; lv: { temp, wild }; rnd: () => [0,1). Weight of a line = exp(-(win% lost vs the best) / temp),
   so a move losing `temp` win-% is e (2.7×) less likely than the best. A mate the engine sees is never thrown away for
   a move losing more than 50 win-%... unless the dice say "wild". */
function humanPick(lines, moves, lv, rnd = Math.random) {
  if (!moves.length) return null;
  if (lv.wild && rnd() < lv.wild) {
    const w = moves.map(m => 1 + (m.capture ? 2 : 0) + (m.check ? 1 : 0)), tot = w.reduce((a, b) => a + b, 0);
    let r = rnd() * tot; for (let i = 0; i < moves.length; i++) { r -= w[i]; if (r < 0) return moves[i].uci; }
    return moves[moves.length - 1].uci;
  }
  const cand = lines.filter(l => l && l.pv && l.pv[0] && moves.some(m => m.uci === l.pv[0]));
  if (!cand.length) return moves[Math.floor(rnd() * moves.length)].uci;
  const wins = cand.map(l => scoreToWin(l.score)), best = Math.max(...wins);
  const w = wins.map(x => Math.exp(-(best - x) / Math.max(0.5, lv.temp))), tot = w.reduce((a, b) => a + b, 0);
  let r = rnd() * tot; for (let i = 0; i < cand.length; i++) { r -= w[i]; if (r < 0) return cand[i].pv[0]; }
  return cand[0].pv[0];
}
