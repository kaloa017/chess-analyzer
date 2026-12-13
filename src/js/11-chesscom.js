/* Chess.com integration through the official Published-Data API (https://www.chess.com/news/view/published-data-api):
     /pub/player/{user}                    profile
     /pub/player/{user}/stats              current / best ratings and win-loss-draw records per time control
     /pub/player/{user}/games/archives     list of monthly archives
     /pub/player/{user}/games/{YYYY}/{MM}  games of one month (rating history is derived from these)
   No credentials are used. Requests are serial (Chess.com asks clients not to run them in parallel) with back-off on
   429, and responses are cached in IndexedDB: finished months forever, everything else for a short time. The API has
   no username search, so "search" means an exact username lookup plus matching opponents from games already loaded. */

const CC_API = 'https://api.chess.com/pub/player/';
const CC_TTL = { profile: 3600e3, stats: 1800e3, archives: 1800e3, month: 900e3, country: 30 * 864e5 };
const CC_CLASSES = ['rapid', 'blitz', 'bullet', 'daily'];
const CC_DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
const CC_LOSSES = new Set(['checkmated', 'resigned', 'timeout', 'abandoned', 'lose', 'kingofthehill', 'threecheck', 'bughousepartnerlose']);

class CcError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
const ccUserOk = u => /^[A-Za-z0-9_-]{3,25}$/.test(u);

function makeCcClient(o = {}) {
  const fetchFn = o.fetch || ((...a) => fetch(...a)), cache = o.cache || null, sleep = o.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  let chain = Promise.resolve();
  const serial = fn => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };
  // validAfter: a permanent (ttl Infinity) copy only counts if it was fetched after this time
  async function getJson(url, ttl, { force = false, validAfter = 0 } = {}) {
    if (cache && !force) {
      const hit = await cache.getHttp(url).catch(() => null);
      if (hit && (ttl === Infinity ? !(hit.t < validAfter) : Date.now() - hit.t < ttl)) return hit.data;
    }
    return serial(async () => {
      for (let attempt = 0; ; attempt++) {
        let r;
        try { r = await fetchFn(url, { headers: { Accept: 'application/json' } }); } catch (e) {
          if (attempt < 2) { await sleep(800 * (attempt + 1)); continue; }
          // offline or blocked: fall back to a stale cached copy if we have one
          const stale = cache && await cache.getHttp(url).catch(() => null);
          if (stale) return stale.data;
          throw new CcError('Could not reach Chess.com (network error or blocked request).', 0);
        }
        if (r.status === 429 && attempt < 4) { await sleep(1500 * 2 ** attempt); continue; }
        if (r.status === 404 || r.status === 410) throw new CcError('Not found on Chess.com.', r.status);
        if (!r.ok) throw new CcError(`Chess.com returned an error (HTTP ${r.status}).`, r.status);
        let data;
        try { data = await r.json(); } catch (e) { throw new CcError('Chess.com sent an unreadable response.', r.status); }
        if (cache) cache.putHttp(url, data).catch(() => {});
        return data;
      }
    });
  }
  const base = u => { if (!ccUserOk(u)) throw new CcError('That is not a valid Chess.com username (3–25 letters, digits, _ or -).', 400); return CC_API + encodeURIComponent(u.toLowerCase()); };
  return {
    profile: async (u, opt) => validateProfile(await getJson(base(u), CC_TTL.profile, opt)),
    // just the country code (or null) of a player; a country rarely changes, so a cached profile is fine for a month
    country: async u => validateProfile(await getJson(base(u), CC_TTL.country)).country,
    stats: async (u, opt) => validateStats(await getJson(base(u) + '/stats', CC_TTL.stats, opt)),
    archives: async (u, opt) => {
      const d = await getJson(base(u) + '/games/archives', CC_TTL.archives, opt);
      if (!d || !Array.isArray(d.archives)) throw new CcError('Unexpected archive list from Chess.com.', 200);
      return d.archives.filter(a => typeof a === 'string' && /\/games\/\d{4}\/\d{2}$/.test(a)).sort();
    },
    // finished months never change, so they are cached permanently — but only a copy fetched after the month ended:
    // one cached while the month was still running lacks its last games and is fetched again once
    month: async (url, opt) => {
      const m = /\/(\d{4})\/(\d{2})$/.exec(url), now = new Date();
      const done = m && (+m[1] < now.getUTCFullYear() || (+m[1] === now.getUTCFullYear() && +m[2] < now.getUTCMonth() + 1));
      const end = m ? Date.UTC(+m[1], +m[2], 1) : 0;   // month index m[2] (1-based) = the first day of the next month
      const d = await getJson(url, done ? Infinity : CC_TTL.month, { ...(opt || {}), validAfter: done ? end : 0 });
      if (!d || !Array.isArray(d.games)) throw new CcError('Unexpected game archive from Chess.com.', 200);
      return d.games.filter(validGame);
    },
  };
}

/* ---------- response validation ---------- */
const str = v => (typeof v === 'string' ? v : null), num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
function validateProfile(d) {
  if (!d || typeof d !== 'object' || !str(d.username)) throw new CcError('Unexpected profile data from Chess.com.', 200);
  return { username: d.username, name: str(d.name), avatar: str(d.avatar) && /^https:\/\//.test(d.avatar) ? d.avatar : null, title: str(d.title),
    url: str(d.url), country: str(d.country) ? d.country.split('/').pop() : null, followers: num(d.followers), joined: num(d.joined), lastOnline: num(d.last_online),
    status: str(d.status), league: str(d.league), streamer: !!d.is_streamer, verified: !!d.verified };
}
function validateStats(d) {
  if (!d || typeof d !== 'object') throw new CcError('Unexpected statistics from Chess.com.', 200);
  const out = {};
  for (const c of CC_CLASSES) {
    const s = d['chess_' + c];
    if (!s || typeof s !== 'object') { out[c] = null; continue; }      // null = no data, distinct from zero
    const rec = s.record || {};
    out[c] = {
      current: s.last ? num(s.last.rating) : null, currentDate: s.last ? num(s.last.date) : null, rd: s.last ? num(s.last.rd) : null,
      best: s.best ? num(s.best.rating) : null, bestDate: s.best ? num(s.best.date) : null, bestGame: s.best ? str(s.best.game) : null,
      win: num(rec.win), loss: num(rec.loss), draw: num(rec.draw),
    };
  }
  out.tactics = d.tactics && d.tactics.highest ? num(d.tactics.highest.rating) : null;
  out.tacticsDate = d.tactics && d.tactics.highest ? num(d.tactics.highest.date) : null;
  out.tacticsLow = d.tactics && d.tactics.lowest ? num(d.tactics.lowest.rating) : null;
  out.puzzleRush = d.puzzle_rush && d.puzzle_rush.best ? num(d.puzzle_rush.best.score) : null;
  out.fide = num(d.fide) || null;
  return out;
}
function validGame(g) {
  return g && typeof g === 'object' && g.white && g.black && str(g.white.username) && str(g.black.username) && num(g.end_time) != null && str(g.time_class);
}

/* ---------- derived statistics (pure) ---------- */
function ccOutcome(g, user) {
  const u = user.toLowerCase(), side = g.white.username.toLowerCase() === u ? 'white' : g.black.username.toLowerCase() === u ? 'black' : null;
  if (!side) return null;
  const r = g[side].result, oppSide = side === 'white' ? 'black' : 'white';
  const res = r === 'win' ? 'win' : CC_DRAWS.has(r) ? 'draw' : 'loss';
  return { side, res, rating: num(g[side].rating), opp: g[oppSide].username, oppRating: num(g[oppSide].rating), oppResult: g[oppSide].result, how: res === 'win' ? g[oppSide].result : r };
}
/* filter = { classes: Set|null, from: ms|null, to: ms|null, opponent: string|null, rules: 'chess' } */
function ccFilter(games, user, f = {}) {
  const opp = f.opponent ? f.opponent.toLowerCase() : null;
  return games.filter(g => {
    if ((g.rules || 'chess') !== (f.rules || 'chess')) return false;
    if (f.classes && !f.classes.has(g.time_class)) return false;
    const t = g.end_time * 1000;
    if (f.from && t < f.from) return false;
    if (f.to && t > f.to) return false;
    const o = ccOutcome(g, user); if (!o) return false;
    if (opp && o.opp.toLowerCase() !== opp) return false;
    return true;
  });
}
// rating after every game, per time class: { rapid: [{t, r}], ... }
function ccRatingHistory(games, user) {
  const out = {}; for (const c of CC_CLASSES) out[c] = [];
  for (const g of [...games].sort((a, b) => a.end_time - b.end_time)) {
    const o = ccOutcome(g, user); if (!o || o.rating == null || !out[g.time_class] || (g.rules || 'chess') !== 'chess') continue;
    out[g.time_class].push({ t: g.end_time * 1000, r: o.rating });
  }
  return out;
}
function ccRecord(games, user) {
  const r = { games: 0, win: 0, loss: 0, draw: 0, white: { win: 0, loss: 0, draw: 0 }, black: { win: 0, loss: 0, draw: 0 }, how: {} };
  for (const g of games) {
    const o = ccOutcome(g, user); if (!o) continue;
    r.games++; r[o.res]++; r[o.side][o.res]++;
    const k = o.res + ':' + o.how; r.how[k] = (r.how[k] || 0) + 1;
  }
  r.pct = r.games ? { win: (100 * r.win) / r.games, loss: (100 * r.loss) / r.games, draw: (100 * r.draw) / r.games } : null;
  return r;
}
// results per calendar month (performance over time)
function ccByPeriod(games, user) {
  const m = new Map();
  for (const g of games) {
    const o = ccOutcome(g, user); if (!o) continue;
    const d = new Date(g.end_time * 1000), k = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
    if (!m.has(k)) m.set(k, { period: k, games: 0, win: 0, loss: 0, draw: 0, ratingEnd: {} });
    const e = m.get(k); e.games++; e[o.res]++;
    if (o.rating != null) e.ratingEnd[g.time_class] = o.rating;
  }
  return [...m.values()].sort((a, b) => (a.period < b.period ? -1 : 1));
}
// opponents met in the loaded games (for the opponent search), most frequent first
function ccOpponents(games, user, q = '') {
  const m = new Map(), s = q.toLowerCase();
  for (const g of games) {
    const o = ccOutcome(g, user); if (!o) continue;
    const k = o.opp.toLowerCase(); if (s && !k.includes(s)) continue;
    if (!m.has(k)) m.set(k, { username: o.opp, games: 0, win: 0, loss: 0, draw: 0, lastRating: o.oppRating, last: 0 });
    const e = m.get(k); e.games++; e[o.res]++;
    if (g.end_time > e.last) { e.last = g.end_time; e.lastRating = o.oppRating; }
  }
  return [...m.values()].sort((a, b) => b.games - a.games || b.last - a.last);
}
// which monthly archives cover a time range
function ccMonthsInRange(archives, fromMs) {
  if (!fromMs) return archives;
  const d = new Date(fromMs), key = d.getUTCFullYear() * 100 + d.getUTCMonth() + 1;
  return archives.filter(a => { const m = /\/(\d{4})\/(\d{2})$/.exec(a); return m && +m[1] * 100 + +m[2] >= key; });
}

/* Chess.com puzzle (tactics) rating over time. The official API only publishes the highest and lowest puzzle rating,
   so this reads the chart behind Chess.com's own stats page (an unofficial address; its format is not documented).
   The parser accepts the shapes seen in the wild: an array of points, or an object holding one, where a point has a
   time (timestamp in s or ms, or a date string) and a rating. Returns [{ t (ms), y }] oldest first, or [] if unusable. */
function parseTacticsChart(d) {
  // Chess.com's stats service (GetPuzzlesStats): daily close in puzzlesStats.historicalPuzzleStats, else puzzlesRating.historicalStats
  if (d && typeof d === 'object' && !Array.isArray(d) && (d.puzzlesStats || d.puzzlesRating)) {
    const ps = d.puzzlesStats && d.puzzlesStats.historicalPuzzleStats, pr = d.puzzlesRating && d.puzzlesRating.historicalStats;
    if (Array.isArray(ps) && ps.length) return parseTacticsChart(ps.map(x => ({ timestamp: x.timestamp, rating: x.ratingClose ?? x.ratingOpen })));
    if (Array.isArray(pr) && pr.length) return parseTacticsChart(pr.map(x => ({ timestamp: x.timestamp, rating: x.stat })));
    return [];
  }
  const arr = Array.isArray(d) ? d : d && typeof d === 'object' ? (Object.values(d).find(v => Array.isArray(v) && v.length) || []) : [];
  const toMs = v => { if (typeof v === 'number' && isFinite(v)) return v < 1e11 ? v * 1000 : v; if (typeof v === 'string') { const t = Date.parse(v.length === 10 ? v + 'T12:00:00Z' : v); return isNaN(t) ? null : t; } return null; };
  const out = [];
  for (const p of arr) {
    let t = null, y = null;
    if (Array.isArray(p)) { t = toMs(p[0]); y = +p[1]; }
    else if (p && typeof p === 'object') {
      t = toMs(p.timestamp ?? p.date ?? p.day ?? p.time ?? p.x ?? p.created ?? null);
      const r = p.rating ?? p.y ?? p.value ?? p.elo ?? p.close ?? p.max ?? null;
      y = r == null ? null : +r;
    }
    // before 2005 = a placeholder (Chess.com dates the starting rating 1969-12-31)
    if (t != null && t >= Date.UTC(2005, 0, 1) && Number.isFinite(y) && y > 50 && y < 4000) out.push({ t, y });
  }
  return out.sort((a, b) => a.t - b.t);
}
// fetch JSON from a Chess.com page address: straight from the page when the browser allows it, otherwise through the
// desktop app (which is not bound by the browser's cross-site rules)
async function ccSiteJson(url) {
  try { const r = await fetch(url, { credentials: 'omit' }); if (r.ok) return await r.json(); } catch (e) { /* blocked by the browser: try the desktop app */ }
  if (typeof window !== 'undefined' && window.desktop && window.desktop.fetchJson) { const r = await window.desktop.fetchJson(url); if (r && r.ok) return r.data; throw new Error(r && r.message || 'not reachable'); }
  throw new Error('Chess.com does not allow this from a web page');
}
async function ccPuzzleHistory(user, days = 3650) {
  // desktop app: read what Chess.com's own puzzle-stats page receives (the only source of the full history)
  if (typeof window !== 'undefined' && window.desktop && window.desktop.ccPuzzleStats) {
    const r = await window.desktop.ccPuzzleStats(user);
    if (r && r.ok) { const pts = parseTacticsChart(r.data); if (pts.length) return pts; }
  }
  const d = await ccSiteJson(`https://www.chess.com/callback/tactics/stats/${encodeURIComponent(user)}/chart?daysAgo=${days}`);
  return parseTacticsChart(d);
}
