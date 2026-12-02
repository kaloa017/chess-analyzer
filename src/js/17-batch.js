/* Batch analysis helpers (no DOM): picking games by period, estimating how long a batch takes and how much storage it
   needs, and learning the real speed of this computer from finished games. */

// number of half-moves in a PGN without parsing it: count SAN tokens of the main line (comments and variations removed)
function pgnPlyCount(pgn) {
  let t = String(pgn || '').replace(/^\s*\[[^\]]*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  for (let i = 0; i < 6 && /\([^()]*\)/.test(t); i++) t = t.replace(/\([^()]*\)/g, ' ');     // nested variations
  const toks = t.split(/\s+/).filter(x => x && !/^\d+\.+$/.test(x) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(x) && !/^\$\d+$/.test(x));
  return toks.map(x => x.replace(/^\d+\.+/, '')).filter(x => /^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?[!?]*$/.test(x)).length;
}

/* Seconds per half-move for a batch depth. Measured values (from finished batches on this computer) win; otherwise a
   conservative guess for single-threaded Stockfish 19 Lite in the browser. */
const BATCH_GUESS = { 8: 0.06, 10: 0.11, 12: 0.22, 14: 0.42, 16: 0.8, 18: 1.5 };
function batchSecPerPly(depth, speed) {
  const m = speed && speed[depth];
  if (m && m.plies >= 200) return m.sec / m.plies;
  const keys = Object.keys(BATCH_GUESS).map(Number), near = keys.reduce((a, b) => (Math.abs(b - depth) < Math.abs(a - depth) ? b : a), 12);
  const guess = BATCH_GUESS[near] * Math.pow(1.38, depth - near);
  return m && m.plies ? (m.sec + guess * 200) / (m.plies + 200) : guess;     // blend a few measured games with the guess
}
// add a finished game to the speed record (keeps the last ~5000 plies per depth so it follows hardware changes)
function batchSpeedUpdate(speed, depth, plies, sec) {
  const out = { ...(speed || {}) }, e = { ...(out[depth] || { plies: 0, sec: 0 }) };
  e.plies += plies; e.sec += sec;
  if (e.plies > 5000) { const k = 5000 / e.plies; e.plies *= k; e.sec *= k; }
  out[depth] = e;
  return out;
}

// Rough storage per analysed game: the review (evaluations of every position, trimmed engine lines) plus its catalogue rows.
const BATCH_BYTES_PER_PLY = 900;

/* Plan a batch. games = [{pgn, end_time (s), url}], done = Set of urls already analysed.
   o = { from, to (ms or null), limit (number or Infinity), depth, speed } */
function batchPlan(games, done, o = {}) {
  const from = o.from != null ? o.from : -Infinity, to = o.to != null ? o.to : Infinity;
  const inRange = games.filter(g => g.pgn && g.end_time * 1000 >= from && g.end_time * 1000 <= to).sort((a, b) => b.end_time - a.end_time);
  const chosen = inRange.slice(0, o.limit == null ? Infinity : o.limit);
  const todo = chosen.filter(g => !done.has(g.url));
  const plies = todo.reduce((a, g) => a + (g._plies != null ? g._plies : (g._plies = pgnPlyCount(g.pgn))), 0);
  const spp = batchSecPerPly(o.depth || 12, o.speed);
  return { inRange: inRange.length, chosen: chosen.length, todo, already: chosen.length - todo.length, plies, sec: plies * spp, bytes: plies * BATCH_BYTES_PER_PLY };
}
// time left while running: plies still to do × the speed measured in this batch (blended with the plan's figure early on)
function batchEta(st) {
  const left = Math.max(0, st.pliesTotal - st.pliesDone - (st.curPlies || 0) * (st.curFrac || 0));
  const done = st.pliesDone + (st.curPlies || 0) * (st.curFrac || 0), el = st.elapsed;
  const measured = done > 0 && el > 0 ? el / done : null, w = Math.min(1, done / 300);
  const spp = measured == null ? st.planSpp : w * measured + (1 - w) * st.planSpp;
  return left * spp;
}
function fmtEta(sec) {
  if (sec == null || !isFinite(sec)) return '–';
  sec = Math.max(0, Math.round(sec));
  if (sec < 60) return `${sec} s`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 48) return r ? `${h} h ${r} min` : `${h} h`;
  return `${Math.round(h / 24)} days`;
}
const fmtBytes = b => (b == null ? '–' : b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(b < 1048576 * 10 ? 1 : 0) + ' MB');
// Chess.com game URL -> the id the Library stores the game under (see gameIdentity)
function ccIdFromUrl(url) {
  const m = /chess\.com\/(?:game\/)?(live|daily)\/(?:game\/)?(\d+)/i.exec(String(url || ''));
  return m ? `cc:${m[1].toLowerCase()}:${m[2]}` : null;
}
