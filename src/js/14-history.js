/* Historical statistics: turning per-game records into chart series (pure; no DOM).

   Historical charts use DAILY series have exactly one point per calendar day (the player's local day). Several games on one day are
     consolidated according to what the metric means: a rating takes the LAST rating recorded that day (that is the
     rating the player ended the day with), an accuracy takes the MEAN of that day's games. The individual games are
     kept on the point (`items`), together with the day's count, low and high, so nothing is discarded and tooltips
     can show what the point summarises.
   X values are the UTC timestamp of the local calendar date, so a day is the same number in every time zone. */

const DAY_MS = 864e5;
// local calendar day of an epoch-ms timestamp -> { key: 'YYYY-MM-DD', x: Date.UTC(y, m, d) }
function localDay(ms) {
  const d = new Date(ms), y = d.getFullYear(), m = d.getMonth(), dd = d.getDate();
  return { key: `${y}-${String(m + 1).padStart(2, '0')}-${String(dd).padStart(2, '0')}`, x: Date.UTC(y, m, dd) };
}
// a 'YYYY-MM-DD' date string (no time known) -> the same day key / x
function dateDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return m ? { key: m[0], x: Date.UTC(+m[1], +m[2] - 1, +m[3]) } : null;
}
/* points: [{ t (epoch ms) | day ('YYYY-MM-DD'), y, ...anything }]; agg: 'last' | 'mean' | 'sum' | 'max' | 'min'.
   Returns [{ x, day, y, n, lo, hi, first, last, items }] sorted by day; points without a usable y are ignored for
   the value but still counted in `items` (so a day of unrated games is not silently dropped from the record). */
function dailySeries(points, agg = 'mean') {
  const by = new Map();
  const ts = p => (p.t != null ? p.t : (dateDay(p.day) || { x: 0 }).x);
  const sorted = points.filter(p => p && (p.t != null || p.day)).slice().sort((a, b) => ts(a) - ts(b));
  for (const p of sorted) {
    const d = p.t != null ? localDay(p.t) : dateDay(p.day);
    if (!d) continue;
    if (!by.has(d.key)) by.set(d.key, { x: d.x, day: d.key, items: [] });
    by.get(d.key).items.push(p);
  }
  const out = [];
  for (const e of by.values()) {
    const ys = e.items.map(p => p.y).filter(v => v != null && isFinite(v));
    if (!ys.length) continue;
    const y = agg === 'last' ? ys[ys.length - 1] : agg === 'sum' ? ys.reduce((a, b) => a + b, 0) : agg === 'max' ? Math.max(...ys) : agg === 'min' ? Math.min(...ys) : ys.reduce((a, b) => a + b, 0) / ys.length;
    out.push({ ...e, y, n: ys.length, lo: Math.min(...ys), hi: Math.max(...ys), first: ys[0], last: ys[ys.length - 1] });
  }
  return out.sort((a, b) => a.x - b.x);
}
/* Calendar buckets for bar charts (results per week / month). key(ms) -> 'YYYY-MM' or ISO week 'YYYY-Www'. */
function monthKey(ms) { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
function bucketSeries(points, keyFn, init, add) {
  const m = new Map();
  for (const p of points) { const k = keyFn(p); if (!k) continue; if (!m.has(k)) m.set(k, init(k)); add(m.get(k), p); }
  return [...m.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
/* Simple moving average over the last `w` points of a series (trend line). Does not invent points. */
function movingAverage(series, w = 7) {
  const out = [];
  for (let i = 0; i < series.length; i++) {
    const s = series.slice(Math.max(0, i - w + 1), i + 1);
    out.push({ x: series[i].x, y: s.reduce((a, p) => a + p.y, 0) / s.length });
  }
  return out;
}
/* Timestamp of a saved game from its PGN tags: UTCDate + UTCTime (Chess.com, Lichess), else EndDate/EndTime, else the
   date at 12:00 UTC (time unknown), else null. Returns { t, exact }. */
function pgnTimestamp(h) {
  h = h || {};
  let fallback = null;
  for (const [date, time] of [[h.UTCDate, h.UTCTime], [h.EndDate, h.EndTime], [h.Date, null]]) {
    const d = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(date || '');
    if (!d) continue;
    const midnight = Date.UTC(+d[1], +d[2] - 1, +d[3]);
    if (new Date(midnight).toISOString().slice(0, 10) !== date.replace(/\./g, '-')) continue;
    const tm = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(time || '');
    if (tm && +tm[1] < 24 && +tm[2] < 60 && +tm[3] < 60) return { t: midnight + (+tm[1] * 3600 + +tm[2] * 60 + +tm[3]) * 1000, exact: true };
    if (!fallback) fallback = { t: midnight + 12 * 3600e3, exact: false };
  }
  return fallback;
}
const headerTags = pgn => { const h = {}; String(pgn || '').replace(/\[(\w+)\s+"([^"]*)"\]/g, (_, k, v) => { h[k] = v; return ''; }); return h; };
