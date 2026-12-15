/* Persistent storage.
   - Settings: localStorage (small, synchronous).
   - Everything else: IndexedDB database "chess-analyzer"
       games   { id, source, pgn, white, black, whiteElo, blackElo, result, date, opening, eco, added, analysed }
       reviews { key: gid|configKey, gid, configKey, saved, data }          one per game and analysis configuration
       moves   { gid, ply, ... }  key [gid, ply]                             the move catalogue (no PGN, no engine lines)
       evals   { k, d, t }                                                   engine evaluations, trimmed LRU-style
       http    { url, t, data }                                              Chess.com API responses
       refs    { id, pgn, white, black, timeClass, features }                Accuracy-lab reference games (v2)
       puzzles { id, fen, sol, diff, src, solved, fails, ... }               generated and mined puzzles with their progress (v3)
   Records are keyed by stable ids, so re-analysing a game overwrites its rows instead of adding new ones. */

const DB_NAME = 'chess-analyzer', DB_VERSION = 3;
const LIMITS = { evals: 150000, reviews: 5000 };   // raised in 3.2: batches of hundreds of games

/* ---------- game identity ---------- */
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36).padStart(7, '0') + (h1 >>> 0).toString(36).padStart(7, '0');
}
/* Stable identity of a game: the platform's own id when the PGN carries one, otherwise a hash of the normalised game
   (start position, every move, players, date, round). Comments, clocks, tag order and whitespace do not matter. */
function gameIdentity(game) {
  const h = game.headers || {}, links = [h.Link, h.Site, h.GameURL, h.Annotator].filter(Boolean).join(' ');
  let m = /chess\.com\/(?:game\/)?(live|daily)\/(?:game\/)?(\d+)/i.exec(links) || /chess\.com\/(?:analysis\/)?game\/(live|daily)\/(\d+)/i.exec(links);
  if (m) return { id: `cc:${m[1].toLowerCase()}:${m[2]}`, source: 'chess.com' };
  m = /lichess\.org\/([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?\b/.exec(links);
  if (m) return { id: 'li:' + m[1], source: 'lichess' };
  const norm = s => String(s || '').trim().toLowerCase();
  const key = [posKey(game.plies.length ? game.plies[0].fenBefore : game.startFen), game.plies.map(p => p.uci).join(' '),
    norm(h.White), norm(h.Black), norm(h.Date || h.UTCDate), norm(h.Round), norm(h.Event)].join('|');
  const src = /chess\.com/i.test(links) ? 'chess.com' : /lichess/i.test(links) ? 'lichess' : 'pgn';
  return { id: 'h:' + cyrb53(key), source: src };
}
// "2024.03.05" -> "2024-03-05"; unknown parts stay unknown: "2024.03.??" -> "2024-03", "2024.??.??" -> "2024", nothing -> ''
// (a missing day must never turn into the 1st of the month: that would put every such game on one fake date)
function normDate(d) {
  const m = /^(\d{4})[.\-/](\d{2}|\?\?)[.\-/](\d{2}|\?\?)/.exec(String(d || ''));
  if (!m) return /^\d{4}$/.test(String(d || '').trim()) ? String(d).trim() : '';
  if (m[2] === '??') return m[1];
  return m[3] === '??' ? `${m[1]}-${m[2]}` : `${m[1]}-${m[2]}-${m[3]}`;
}
// the most precise date among the PGN's date tags
function bestDate(h) {
  h = h || {};
  return [h.UTCDate, h.Date, h.EndDate].map(normDate).filter(Boolean).sort((a, b) => b.length - a.length)[0] || '';
}

/* ---------- compact representations ---------- */
const evStr = sc => (sc ? (sc.mate != null ? 'M' + sc.mate : String(sc.cp)) : '');
const evParse = s => (!s ? null : s[0] === 'M' ? { mate: +s.slice(1) } : { cp: +s });
/* Saved review: the result without the analysis context; engine lines are trimmed (they are only needed to explain
   moves and to replay alternatives). The PGN lives once in the games store. */
function compactReview(res) {
  const { _ctx, ...rest } = res;
  return { ...rest, ev: res.ev.map(e => (e ? { depth: e.depth, mpv: e.mpv, terminal: e.terminal, lines: e.lines.slice(0, 3).map(l => ({ score: l.score, pv: l.pv.slice(0, 10), depth: l.depth, approx: l.approx })) } : null)) };
}
// Move catalogue rows for one analysed game.
function catalogueRows(gid, source, game, res) {
  const h = game.headers, date = bestDate(h), ts = pgnTimestamp(h), opening = res.opening ? res.opening.name : '';
  return res.moves.map((r, i) => {
    const pl = game.plies[i], me = pl.color, opp = me === 'w' ? 'b' : 'w', name = c => h[c === 'w' ? 'White' : 'Black'] || '';
    const ex = r.explain && r.explain.paras && r.explain.paras[0] ? r.explain.paras[0] : '';
    return {
      gid, ply: pl.ply, n: pl.full, color: me, san: pl.san, uci: pl.uci, fen: pl.fenBefore, cls: r.cls, kind: r.kind || '',
      evB: evStr(r.evBefore), evA: evStr(r.evAfter), loss: Math.round(r.loss * 1000) / 1000, best: r.bestSan || '',
      ex: ex.length > 260 ? ex.slice(0, 257) + '…' : ex, opening, player: name(me), playerElo: parseElo(h[(me === 'w' ? 'White' : 'Black') + 'Elo']),
      opp: name(opp), oppElo: parseElo(h[(opp === 'w' ? 'White' : 'Black') + 'Elo']), date, t: ts && ts.exact ? ts.t : null, source,
    };
  });
}
function gameRow(gid, source, pgn, game, res) {
  const h = game.headers;
  return { id: gid, source, pgn, white: h.White || '', black: h.Black || '', whiteElo: parseElo(h.WhiteElo), blackElo: parseElo(h.BlackElo),
    result: game.result || h.Result || '*', date: bestDate(h), opening: res && res.opening ? res.opening.name : '', eco: res && res.opening ? res.opening.eco : '',
    plies: game.plies.length, added: Date.now(), analysed: res ? Date.now() : 0, acc: res ? res.accuracy : null };
}

/* ---------- settings (localStorage) ---------- */
const DEFAULT_SETTINGS = {
  engine: 'stockfish', engineChosen: false, nativeOffer: true, depth: 16, accuracyModel: 'caps2', budgetSec: 0, ratingAware: true, deep: true, selective: true, autoAnalyse: true, reuseReviews: true,
  theme: 'dark', board: 'green', highlights: true, hlIntensity: 70, badges: true, arrowBest: true, arrowReply: true, arrowAlt: true, arrowThreat: true,
  evalBar: true, evalBarNumbers: true, coords: true, moveTimes: true, uiScale: 'auto', boardMax: 0, textSize: 'normal', density: 'comfortable', accent: 'brass', motionOverride: false, reduceMotion: false, startView: 'review',
  pzHints: true, pzAutoNext: false, pzReplyMs: 480, pzPrefetch: true,
  sound: true, soundTheme: 'wood', soundMove: true, soundCapture: true, soundCheck: true, volume: 60, animate: true, animMs: 180, animCapture: true,
  retryHints: true, retryAttempts: 3, threats: false, myNames: '', ccUser: '', updateUrl: '', collectOnlyMine: false, customAcc: '',
  movesStyle: 'list', inlineDetails: false, listValue: 'change', listLabels: true, collapsed: 'lines', reportClosed: '', insights: true,
  autoUpdate: true, skipVersion: '', whatsNew: 'update',
};
const DEFAULT_UPDATE_REPO = 'kaloa017/chess-analyzer';   // where updates come from when no other source is set
function cleanSettings(s) {          // keep only known keys of the right type (also used when restoring a settings file)
  const out = {};
  if (!s || typeof s !== 'object') return out;
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in s && typeof s[k] === typeof DEFAULT_SETTINGS[k]) out[k] = s[k];
  if (out.accuracyModel === 'txclaudes' || out.accuracyModel === 'ginzoh') out.accuracyModel = 'caps2';   // those models were removed
  return out;
}
function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem('ca.settings') || '{}') || {}; } catch (e) { s = {}; }
  return { ...DEFAULT_SETTINGS, ...cleanSettings(s) };
}
function saveSettings(s) { try { localStorage.setItem('ca.settings', JSON.stringify(s)); } catch (e) { /* storage full or disabled */ } }
/* Recently opened Chess.com profiles (newest first), for quick picking in the Library and the search box. */
const RECENT_KEY = 'ca.recentProfiles';
function recentProfiles() {
  try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(a) ? a.filter(x => x && typeof x.u === 'string') : []; } catch (e) { return []; }
}
function addRecentProfile(u, extra = {}) {
  if (!u) return;
  const lc = String(u).toLowerCase(), list = recentProfiles().filter(x => x.u.toLowerCase() !== lc);
  list.unshift({ u: String(u), t: Date.now(), ...extra });
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 20))); } catch (e) { /* storage full or disabled */ }
}
const myNameSet = s => new Set(String(s.myNames || '').split(/[,;\n]+/).concat(s.ccUser || '').map(x => x.trim().toLowerCase()).filter(Boolean));

/* ---------- IndexedDB ---------- */
let _dbp = null;
function openDb() {
  if (_dbp) return _dbp;
  const mine = _dbp = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is not available in this browser'));
    const rq = indexedDB.open(DB_NAME, DB_VERSION);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains('games')) { const s = db.createObjectStore('games', { keyPath: 'id' }); s.createIndex('analysed', 'analysed'); }
      if (!db.objectStoreNames.contains('reviews')) { const s = db.createObjectStore('reviews', { keyPath: 'key' }); s.createIndex('gid', 'gid'); s.createIndex('saved', 'saved'); }
      if (!db.objectStoreNames.contains('moves')) {
        const s = db.createObjectStore('moves', { keyPath: ['gid', 'ply'] });
        s.createIndex('cls', 'cls'); s.createIndex('gid', 'gid'); s.createIndex('date', 'date');
      }
      if (!db.objectStoreNames.contains('evals')) { const s = db.createObjectStore('evals', { keyPath: 'k' }); s.createIndex('t', 't'); }
      if (!db.objectStoreNames.contains('http')) db.createObjectStore('http', { keyPath: 'url' });
      if (!db.objectStoreNames.contains('refs')) db.createObjectStore('refs', { keyPath: 'id' });          // v2: Accuracy lab reference games
      if (!db.objectStoreNames.contains('puzzles')) { const s = db.createObjectStore('puzzles', { keyPath: 'id' }); s.createIndex('src', 'src'); s.createIndex('diff', 'diff'); }   // v3: puzzles
    };
    // onclose: the browser closed the connection itself (iOS does this to a home-screen app in the background:
    // "Connection to Indexed Database server lost"); the next use opens a new one instead of failing for good
    rq.onsuccess = () => { const db = rq.result; db.onversionchange = () => { db.close(); _dbp = null; }; db.onclose = () => { if (_dbp === mine) _dbp = null; }; resolve(db); };
    rq.onerror = () => reject(rq.error || new Error('Could not open the database'));
    rq.onblocked = () => reject(new Error('The database is blocked by another open tab of this app'));
  });
  mine.catch(() => { if (_dbp === mine) _dbp = null; });
  return mine;
}
const reqP = rq => new Promise((res, rej) => { rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
/* Bumped when saved games, reviews or moves change, here or in another tab of the app: the Library keeps what it has
   read and computed until then (3.18.4). */
let LIB_GEN = 0;
const LIB_STORES = new Set(['games', 'reviews', 'moves']);
const LIB_BUS = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ca-library') : null;
if (LIB_BUS) LIB_BUS.onmessage = () => { LIB_GEN++; };
function libChanged() { LIB_GEN++; if (LIB_BUS) try { LIB_BUS.postMessage(1); } catch (e) { /* closed */ } }
async function withStore(names, mode, fn, again = false) {
  const conn = openDb(), db = await conn;
  const forget = () => { if (_dbp === conn) _dbp = null; };   // only this connection: a newer one may be open already
  let t;
  try { t = db.transaction(names, mode); } catch (e) {
    // the connection was closed under us ("The database connection is closing"): open a new one and try once more
    if (again || !e || e.name !== 'InvalidStateError') throw e;
    forget(); try { db.close(); } catch (e2) { /* already closed */ }
    return withStore(names, mode, fn, true);
  }
  // a lost connection fails the transaction with an UnknownError: forget it, so the next call reconnects
  const lost = err => { if (err && err.name === 'UnknownError') forget(); return err; };
  return new Promise((resolve, reject) => {
    let out;
    Promise.resolve(fn(...(Array.isArray(names) ? names : [names]).map(n => t.objectStore(n)))).then(v => { out = v; }, err => { try { t.abort(); } catch (e) { /* already done */ } reject(err); });
    t.oncomplete = () => { if (mode === 'readwrite' && [].concat(names).some(n => LIB_STORES.has(n))) libChanged(); resolve(out); };
    t.onerror = () => reject(lost(t.error));
    t.onabort = () => reject(lost(t.error) || new Error('Transaction aborted'));
  });
}

const Store = {
  available: () => openDb().then(() => true, () => false),
  gen: () => LIB_GEN,
  getGame: id => withStore('games', 'readonly', s => reqP(s.get(id))),
  allGames: () => withStore('games', 'readonly', s => reqP(s.getAll())),
  getReview: key => withStore('reviews', 'readonly', s => reqP(s.get(key))),
  reviewsFor: gid => withStore('reviews', 'readonly', s => reqP(s.index('gid').getAll(gid))),
  allReviews: () => withStore('reviews', 'readonly', s => reqP(s.getAll())),
  reviewKeys: () => withStore('reviews', 'readonly', s => reqP(s.getAllKeys())),
  /* Which reviews there are and when each was saved, without reading them: [{ key, gid, saved }], oldest first (a key
     cursor on the 'saved' index). A game id never contains '|' (cc:…, li:…, h:…), so it is the key up to the first '|'.
     The Library statistics then read only the reviews they have not seen yet (3.18.6). */
  reviewIndex: () => withStore('reviews', 'readonly', s => new Promise((res, rej) => {
    const out = [], c = s.index('saved').openKeyCursor();
    c.onsuccess = () => {
      const cur = c.result; if (!cur) { res(out); return; }
      const k = String(cur.primaryKey), i = k.indexOf('|');
      out.push({ key: cur.primaryKey, gid: i >= 0 ? k.slice(0, i) : k, saved: cur.key });
      cur.continue();
    };
    c.onerror = () => rej(c.error);
  })),
  // several reviews by key in one transaction (undefined where one is gone)
  reviewsByKey: keys => withStore('reviews', 'readonly', s => Promise.all(keys.map(k => reqP(s.get(k))))),
  delReview: key => withStore('reviews', 'readwrite', s => { s.delete(key); }),
  /* Save an analysed game: one game row, one review per configuration, and its catalogue rows (replacing older ones). */
  async saveAnalysis(pgn, game, res, configKey) {
    const { id, source } = gameIdentity(game);
    const rows = catalogueRows(id, source, game, res);
    await withStore(['games', 'reviews', 'moves'], 'readwrite', async (G, R, M) => {
      const old = await reqP(G.get(id));
      const row = gameRow(id, source, pgn, game, res);
      if (old) row.added = old.added;
      G.put(row);
      R.put({ key: id + '|' + configKey, gid: id, configKey, saved: Date.now(), data: compactReview(res) });
      const keys = await reqP(M.index('gid').getAllKeys(id));
      for (const k of keys) if (k[1] > rows.length) M.delete(k);
      for (const r of rows) M.put(r);
    });
    this.trim().catch(() => {});
    return id;
  },
  async deleteGame(id) {
    await withStore(['games', 'reviews', 'moves'], 'readwrite', async (G, R, M) => {
      G.delete(id);
      for (const k of await reqP(R.index('gid').getAllKeys(id))) R.delete(k);
      for (const k of await reqP(M.index('gid').getAllKeys(id))) M.delete(k);
    });
  },
  moves: () => withStore('moves', 'readonly', s => reqP(s.getAll())),
  movesByCls: cls => withStore('moves', 'readonly', s => reqP(s.index('cls').getAll(cls))),
  async countByCls() {
    return withStore('moves', 'readonly', async s => {
      const out = {};
      for (const k of Object.keys(CLS)) out[k] = await reqP(s.index('cls').count(k));
      return out;
    });
  },
  getEval: k => withStore('evals', 'readonly', s => reqP(s.get(k))).then(r => (r ? r.d : null)),
  putEval: (k, d) => withStore('evals', 'readwrite', s => { s.put({ k, d, t: Date.now() }); }),
  refs: () => withStore('refs', 'readonly', s => reqP(s.getAll())),
  getRef: id => withStore('refs', 'readonly', s => reqP(s.get(id))),
  putRef: r => withStore('refs', 'readwrite', s => { s.put(r); }),
  delRef: id => withStore('refs', 'readwrite', s => { s.delete(id); }),
  puzzles: () => withStore('puzzles', 'readonly', s => reqP(s.getAll())),
  putPuzzles: arr => withStore('puzzles', 'readwrite', s => { for (const p of arr) s.put(p); }),
  delPuzzles: ids => withStore('puzzles', 'readwrite', s => { for (const id of ids) s.delete(id); }),
  getHttp: url => withStore('http', 'readonly', s => reqP(s.get(url))),
  putHttp: (url, data) => withStore('http', 'readwrite', s => { s.put({ url, data, t: Date.now() }); }),
  clear: name => withStore(name, 'readwrite', s => { s.clear(); }),
  count: name => withStore(name, 'readonly', s => reqP(s.count())),
  // keep the evaluation cache and saved reviews bounded (oldest entries go first)
  async trim() {
    for (const [name, idx, max] of [['evals', 't', LIMITS.evals], ['reviews', 'saved', LIMITS.reviews]]) {
      const n = await this.count(name);
      if (n <= max) continue;
      await withStore(name, 'readwrite', s => new Promise(res => {
        let left = n - max + Math.round(max * 0.1);
        const c = s.index(idx).openKeyCursor();
        c.onsuccess = () => { const cur = c.result; if (!cur || left-- <= 0) return res(); s.delete(cur.primaryKey); cur.continue(); };
        c.onerror = () => res();
      }));
    }
  },
  async usage() {
    const counts = {};
    for (const n of ['games', 'reviews', 'moves', 'evals', 'http', 'refs', 'puzzles']) counts[n] = await this.count(n).catch(() => null);
    let est = null;
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) est = await navigator.storage.estimate().catch(() => null);
    return { counts, usage: est ? est.usage : null, quota: est ? est.quota : null };
  },
  /* Delete everything this app keeps in this browser / app profile: the whole IndexedDB database and every
     localStorage key of the app (all start with "ca."). The open connection is closed first so the deletion is not
     blocked. Resolves when done; the page should be reloaded afterwards. */
  async eraseEverything() {
    try { const db = await _dbp; if (db) db.close(); } catch (e) { /* not open */ }
    _dbp = null;
    await new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return resolve();
      const rq = indexedDB.deleteDatabase(DB_NAME);
      rq.onsuccess = () => resolve(); rq.onerror = () => reject(rq.error || new Error('could not delete the database'));
      rq.onblocked = () => resolve();   // another tab still has it open: it is deleted as soon as that tab closes
    });
    libChanged();
    try { Object.keys(localStorage).filter(k => k.startsWith('ca.')).forEach(k => localStorage.removeItem(k)); } catch (e) { /* storage disabled */ }
  },
  /* Ask the browser to keep this app's data even when space runs low (otherwise it may delete it without asking; Safari
     also deletes data of sites not used for 7 days unless the app was added to the home screen). Asked once, after the
     first thing worth keeping was saved. Resolves true/false, or null where the browser has no such option. */
  async persist() {
    try {
      if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.persist) return null;
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    } catch (e) { return null; }
  },
  async persisted() { try { return navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (e) { return null; } },
  async exportAll() {
    const [games, moves] = await Promise.all([this.allGames(), this.moves()]);
    return { app: 'chess-analyzer', version: 1, exported: new Date().toISOString(), settings: loadSettings(), games, moves };
  },
  // import a previous export; rows are keyed, so importing twice does not duplicate anything
  async importAll(data) {
    if (!data || data.app !== 'chess-analyzer' || !Array.isArray(data.games) || !Array.isArray(data.moves)) throw new Error('This is not a Chess Analyzer export file.');
    const okGame = g => g && typeof g.id === 'string' && typeof g.pgn === 'string';
    const okMove = m => m && typeof m.gid === 'string' && Number.isInteger(m.ply) && typeof m.cls === 'string' && CLS[m.cls];
    const games = data.games.filter(okGame), moves = data.moves.filter(okMove);
    await withStore(['games', 'moves'], 'readwrite', (G, M) => { games.forEach(g => G.put(g)); moves.forEach(m => M.put(m)); });
    return { games: games.length, moves: moves.length };
  },
};
// adapter used by the analysis pipeline (evalPosition's `store` option)
const EvalStore = { getEval: k => Store.getEval(k), putEval: (k, d) => Store.putEval(k, d) };
