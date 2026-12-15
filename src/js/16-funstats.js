/* "Fun statistics" from a list of Chess.com games (pure; no DOM). Every number is computed from the loaded games only,
   in the viewer's local time zone (hour of day, weekday and the day boundary follow the computer's clock). */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pgnTagMap = pgn => { const h = {}; String(pgn || '').replace(/\[(\w+)\s+"([^"]*)"\]/g, (_, k, v) => { h[k] = v; return ''; }); return h; };
// full moves played, from the last move number in the movetext
function pgnFullMoves(pgn) {
  const body = String(pgn || '').replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ');
  // the numbers before a move's dot (as strings: no match object per move, 2-3 times faster than matchAll)
  let n = 0; for (const s of body.match(/\d+(?=\.(?!\d))/g) || []) if (+s > n) n = +s;
  return n;
}
// "https://www.chess.com/openings/Sicilian-Defense-Open-Smyslov-Variation-3.d4-cxd4" -> "Sicilian Defense Open Smyslov Variation"
function ccOpeningName(h) {
  const u = h.ECOUrl || ''; if (!u) return '';
  let slug = decodeURIComponent(u.split('/openings/')[1] || u.split('/').pop() || '').split('?')[0];
  slug = slug.replace(/-(\d+\.|\d+\.\.\.).*$/, '').replace(/-/g, ' ').trim();
  return slug.length > 46 ? slug.slice(0, 44).replace(/\s+\S*$/, '') + '…' : slug;
}
// seconds between StartTime and EndTime (UTC tags); null when the PGN has no usable times
function pgnDuration(h) {
  if (/^\d+\/\d+$/.test(h.TimeControl || '')) return null;   // daily chess: days per move, not a sitting
  const t = s => { const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };
  const a = t(h.StartTime), b = t(h.EndTime); if (a == null || b == null) return null;
  let d = b - a; if (d < 0) d += 86400;
  return d <= 3 * 86400 ? d : null;
}
const scoreOf = e => (e.win + e.draw / 2) / Math.max(1, e.win + e.draw + e.loss);
/* What the statistics read from a game's PGN, worked out once per game and kept with it (3.18.5). The Fun statistics
   used to parse every PGN three or four times per drawing, and again at the next drawing: about 1 s on a slowed-down
   phone with a 10,000-game archive. A WeakMap, so a game that is dropped is forgotten; a game whose PGN changed is
   read again. The move counts are only worked out when asked for. */
const PGN_FACTS = new WeakMap();
function pgnFacts(g) {
  let f = PGN_FACTS.get(g);
  if (!f || f.pgn !== g.pgn) {
    const h = g.pgn ? pgnTagMap(g.pgn) : null;
    f = { pgn: g.pgn, dur: h ? pgnDuration(h) : null, opening: h ? ccOpeningName(h) : '', full: null, plies: null };
    PGN_FACTS.set(g, f);
  }
  return f;
}
const gameFullMoves = g => { const f = pgnFacts(g); if (f.full == null) f.full = g.pgn ? pgnFullMoves(g.pgn) : 0; return f.full; };
// moves made by one side (white: the odd plies, black: the even ones; a set-up position is not considered)
const gamePlayerMoves = (g, side) => { const f = pgnFacts(g); if (f.plies == null) f.plies = g.pgn ? pgnPlies(g.pgn) : 0; return side === 'white' ? Math.ceil(f.plies / 2) : Math.floor(f.plies / 2); };
// has everything the statistics read from this game's PGN been worked out already?
const pgnFactsReady = g => { const f = PGN_FACTS.get(g); return !!f && f.pgn === g.pgn && f.full != null && f.plies != null; };
/* Work out every game's PGN facts ahead of drawing, a slice of about 30 ms at a time with pause() in between (the first
   Fun statistics visit with a 10,000-game archive held a slowed-down phone for 0.7 s doing this in one go; 3.18.6).
   Resolves false, early, once stale() says the drawing it was for is gone. */
async function warmPgnFacts(games, stale, pause) {
  let t = Date.now();
  for (const g of games) {
    if (!pgnFactsReady(g)) { gameFullMoves(g); gamePlayerMoves(g, 'white'); }
    if (Date.now() - t > 30) { await pause(); if (stale()) return false; t = Date.now(); }
  }
  return !stale();
}

function ccFunStats(games, user) {
  const recs = games.map(g => ({ g, o: ccOutcome(g, user) })).filter(x => x.o && (x.g.rules || 'chess') === 'chess').sort((a, b) => a.g.end_time - b.g.end_time);
  if (!recs.length) return null;
  const out = { games: recs.length };
  // streaks
  let run = { type: null, n: 0, from: 0 }; const best = { win: { n: 0 }, loss: { n: 0 }, unbeaten: { n: 0 } };
  let unb = { n: 0, from: 0 };
  for (const { g, o } of recs) {
    const t = g.end_time * 1000;
    if (run.type === o.res) run.n++; else run = { type: o.res, n: 1, from: t };
    if (o.res !== 'draw' && run.n > best[o.res].n) best[o.res] = { n: run.n, from: run.from, to: t };
    if (o.res === 'loss') unb = { n: 0, from: 0 }; else { if (!unb.n) unb.from = t; unb.n++; if (unb.n > best.unbeaten.n) best.unbeaten = { n: unb.n, from: unb.from, to: t }; }
  }
  out.streaks = { win: best.win, loss: best.loss, unbeaten: best.unbeaten, current: { type: run.type, n: run.n } };
  // clock: hour of day and weekday (local time)
  const hours = Array.from({ length: 24 }, () => ({ win: 0, draw: 0, loss: 0 })), days = Array.from({ length: 7 }, () => ({ win: 0, draw: 0, loss: 0 }));
  for (const { g, o } of recs) { const d = new Date(g.end_time * 1000); hours[d.getHours()][o.res]++; days[d.getDay()][o.res]++; }
  out.hours = hours; out.weekdays = days;
  const tot = e => e.win + e.draw + e.loss, pick = (arr, cmp, min) => { let b = -1; arr.forEach((e, i) => { if (tot(e) >= min && (b < 0 || cmp(e, arr[b]) > 0)) b = i; }); return b < 0 ? null : { i: b, games: tot(arr[b]), score: scoreOf(arr[b]) }; };
  const minH = Math.max(5, Math.round(recs.length / 60));
  out.bestHour = pick(hours, (a, b) => scoreOf(a) - scoreOf(b), minH); out.worstHour = pick(hours, (a, b) => scoreOf(b) - scoreOf(a), minH);
  out.busiestDay = pick(days, (a, b) => tot(a) - tot(b), 1); out.bestDay = pick(days, (a, b) => scoreOf(a) - scoreOf(b), minH); out.worstDay = pick(days, (a, b) => scoreOf(b) - scoreOf(a), minH);
  const night = hours.slice(0, 5).reduce((a, e) => a + tot(e), 0); out.nightShare = night / recs.length;
  // time at the board and game length
  let sec = 0, timed = 0, longest = null, moves = 0, movesN = 0, longMoves = null, shortWin = null;
  for (const { g, o } of recs) {
    const d = pgnFacts(g).dur, mv = gameFullMoves(g);
    if (d != null) { sec += d; timed++; if (!longest || d > longest.sec) longest = { sec: d, opp: o.opp, t: g.end_time * 1000, url: g.url }; }
    if (mv) { moves += mv; movesN++; if (!longMoves || mv > longMoves.n) longMoves = { n: mv, opp: o.opp, t: g.end_time * 1000, res: o.res, url: g.url }; if (o.res === 'win' && (!shortWin || mv < shortWin.n)) shortWin = { n: mv, opp: o.opp, how: o.how, t: g.end_time * 1000, url: g.url }; }
  }
  out.time = { total: sec, timedGames: timed, avg: timed ? sec / timed : null, longest };
  out.moves = { avg: movesN ? moves / movesN : null, longest: longMoves, shortestWin: shortWin };
  // openings (Chess.com's ECOUrl tag)
  const op = new Map();
  for (const { g, o } of recs) { const nm = pgnFacts(g).opening; if (!nm) continue; const k = o.side + '|' + nm; if (!op.has(k)) op.set(k, { name: nm, side: o.side, win: 0, draw: 0, loss: 0 }); op.get(k)[o.res]++; }
  out.openings = [...op.values()].map(e => ({ ...e, games: tot(e), score: scoreOf(e) })).sort((a, b) => b.games - a.games).slice(0, 6);
  // opponents
  const opp = new Map();
  for (const { o } of recs) { const k = o.opp.toLowerCase(); if (!opp.has(k)) opp.set(k, { name: o.opp, win: 0, draw: 0, loss: 0 }); opp.get(k)[o.res]++; }
  const ops = [...opp.values()].map(e => ({ ...e, games: tot(e), score: scoreOf(e) }));
  out.favouriteOpponent = ops.slice().sort((a, b) => b.games - a.games)[0];
  out.nemesis = ops.filter(e => e.games >= 3 && e.loss > e.win).sort((a, b) => a.score - b.score || b.games - a.games)[0] || null;
  out.victim = ops.filter(e => e.games >= 3 && e.win > e.loss).sort((a, b) => b.score - a.score || b.games - a.games)[0] || null;
  // rating highlights
  let upset = null, topBeaten = null;
  for (const { g, o } of recs) {
    if (o.res !== 'win' || o.oppRating == null) continue;
    if (!topBeaten || o.oppRating > topBeaten.rating) topBeaten = { rating: o.oppRating, opp: o.opp, t: g.end_time * 1000, mine: o.rating, url: g.url };
    const gap = o.rating != null ? o.oppRating - o.rating : null;
    if (gap != null && (!upset || gap > upset.gap)) upset = { gap, opp: o.opp, oppRating: o.oppRating, mine: o.rating, t: g.end_time * 1000, url: g.url };
  }
  out.upset = upset && upset.gap > 0 ? upset : null; out.topBeaten = topBeaten;
  const peak = {}, dayNet = [];
  for (const cls of CC_CLASSES) {
    const rs = recs.filter(x => x.g.time_class === cls && x.o.rating != null); if (!rs.length) continue;
    const top = rs.reduce((a, x) => (x.o.rating > a.o.rating ? x : a)); peak[cls] = { rating: top.o.rating, t: top.g.end_time * 1000 };
    const byDay = new Map(); let prev = rs[0].o.rating;
    for (const x of rs) { const k = localDay(x.g.end_time * 1000).key; const e = byDay.get(k) || { start: prev, end: x.o.rating, t: x.g.end_time * 1000, cls }; e.end = x.o.rating; byDay.set(k, e); prev = x.o.rating; }
    for (const [k, e] of byDay) dayNet.push({ day: k, net: e.end - e.start, cls });
  }
  out.peak = peak;
  const byNet = dayNet.slice().sort((a, b) => b.net - a.net);
  out.bestDayGain = byNet.length && byNet[0].net > 0 ? byNet[0] : null;
  out.worstDayLoss = byNet.length && byNet[byNet.length - 1].net < 0 ? byNet[byNet.length - 1] : null;
  const perDay = new Map(); for (const { g } of recs) { const k = localDay(g.end_time * 1000).key; perDay.set(k, (perDay.get(k) || 0) + 1); }
  const busiest = [...perDay.entries()].sort((a, b) => b[1] - a[1])[0]; out.busiestDate = { day: busiest[0], games: busiest[1] }; out.activeDays = perDay.size;
  // how games ended
  const how = {}; for (const { o } of recs) { const k = o.res + ':' + o.how; how[k] = (how[k] || 0) + 1; }
  const n = k => how[k] || 0;
  out.finishes = { matesGiven: n('win:checkmated'), matesTaken: n('loss:checkmated'), flaggedThem: n('win:timeout'), flaggedMe: n('loss:timeout'), resignedThem: n('win:resigned'), resignedMe: n('loss:resigned'), stalemates: n('draw:stalemate'), abandoned: n('win:abandoned') };
  const white = recs.filter(x => x.o.side === 'white'), black = recs.filter(x => x.o.side === 'black');
  const sc = a => (a.length ? a.reduce((s, x) => s + (x.o.res === 'win' ? 1 : x.o.res === 'draw' ? 0.5 : 0), 0) / a.length : null);
  out.colour = { white: sc(white), black: sc(black), whiteGames: white.length, blackGames: black.length };
  return out;
}
/* Games per opponent country. countryOf: Map lower-case username -> country code (null = Chess.com has none / account
   gone); opponents not in the map yet are counted as pending. Countries are sorted by games, then by name of code. */
function ccCountryStats(games, user, countryOf) {
  const m = new Map(), opps = new Set(), pending = new Set();
  let total = 0, known = 0, none = 0;
  for (const g of games) {
    if ((g.rules || 'chess') !== 'chess') continue;
    const o = ccOutcome(g, user); if (!o) continue;
    const k = o.opp.toLowerCase(); total++; opps.add(k);
    if (!countryOf.has(k)) { pending.add(k); continue; }
    const c = countryOf.get(k);
    if (!c) { none++; continue; }
    known++;
    if (!m.has(c)) m.set(c, { code: c, games: 0, win: 0, draw: 0, loss: 0, opponents: new Set() });
    const e = m.get(c); e.games++; e[o.res]++; e.opponents.add(k);
  }
  const rows = [...m.values()].map(e => ({ code: e.code, games: e.games, win: e.win, draw: e.draw, loss: e.loss, opponents: e.opponents.size, score: scoreOf(e) }))
    .sort((a, b) => b.games - a.games || (a.code < b.code ? -1 : 1));
  return { rows, total, known, none, opponents: opps.size, pending: [...pending] };
}
const fmtDuration = s => {
  if (s == null || !Number.isFinite(s)) return '–';
  s = Math.round(s);
  return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
};

/* ---------- days: the GitHub-style calendar and day-based statistics ----------
   All in local time, like the rest of this file. Day keys are 'YYYY-MM-DD' (localDay). */
const dayKeyDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const dayKeyOf = date => localDay(date.getTime()).key;
const addDays = (k, n) => { const d = dayKeyDate(k); d.setDate(d.getDate() + n); return dayKeyOf(d); };
const daysBetween = (a, b) => Math.round((Date.UTC(...b.split('-').map((x, i) => (i === 1 ? x - 1 : +x))) - Date.UTC(...a.split('-').map((x, i) => (i === 1 ? x - 1 : +x)))) / 864e5);

/* Per local day: games, wins/draws/losses, rating change (summed over the time classes played that day, each game
   measured against the previous game of its class) and seconds at the board (from the PGN's start/end times). */
function ccDaily(games, user) {
  const recs = games.map(g => ({ g, o: ccOutcome(g, user) })).filter(x => x.o && (x.g.rules || 'chess') === 'chess').sort((a, b) => a.g.end_time - b.g.end_time);
  const days = new Map(), last = {};
  for (const { g, o } of recs) {
    const k = localDay(g.end_time * 1000).key;
    if (!days.has(k)) days.set(k, { key: k, games: 0, win: 0, draw: 0, loss: 0, net: 0, rated: 0, sec: 0 });
    const e = days.get(k); e.games++; e[o.res]++;
    if (o.rating != null) { const cls = g.time_class || '?'; if (last[cls] != null) { e.net += o.rating - last[cls]; e.rated++; } last[cls] = o.rating; }
    const d = pgnFacts(g).dur; if (d != null) e.sec += d;
  }
  return days;
}

/* The calendar's grid: one column per week (weeks start on `firstDay`, 1 = Monday), seven rows; days outside
   [from, to] are null. months: the first column of each month, for the labels above the grid. */
function calendarGrid(from, to, firstDay = 1) {
  const start = dayKeyDate(from); start.setDate(start.getDate() - ((start.getDay() - firstDay + 7) % 7));
  const weeks = [], months = [];
  for (let d = new Date(start), col = 0; dayKeyOf(d) <= to; col++) {
    const wk = [];
    for (let r = 0; r < 7; r++) {
      const k = dayKeyOf(d);
      wk.push(k >= from && k <= to ? k : null);
      if (k >= from && k <= to && d.getDate() === 1) months.push({ col, month: d.getMonth(), year: d.getFullYear() });
      d.setDate(d.getDate() + 1);
    }
    weeks.push(wk);
  }
  if (weeks.length && (!months.length || months[0].col > 1)) { const f = dayKeyDate(from); months.unshift({ col: 0, month: f.getMonth(), year: f.getFullYear(), partial: true }); }
  return { weeks, months };
}

/* Streaks of days with at least one entry: the longest, the current one (still alive if it reaches today or
   yesterday), and the longest break between two active days. keys: day keys with activity (any order). */
function dayStreaks(keys, today = localDay(Date.now()).key) {
  const ks = [...new Set(keys)].sort();
  if (!ks.length) return { longest: { n: 0 }, current: 0, longestBreak: null, active: 0 };
  let longest = { n: 1, from: ks[0], to: ks[0] }, run = { n: 1, from: ks[0] }, gap = null;
  for (let i = 1; i < ks.length; i++) {
    const d = daysBetween(ks[i - 1], ks[i]);
    if (d === 1) run.n++; else { run = { n: 1, from: ks[i] }; const off = d - 1; if (!gap || off > gap.n) gap = { n: off, from: addDays(ks[i - 1], 1), to: addDays(ks[i], -1) }; }
    if (run.n > longest.n) longest = { n: run.n, from: run.from, to: ks[i] };
  }
  const lastKey = ks[ks.length - 1], sinceLast = daysBetween(lastKey, today);
  return { longest, current: sinceLast <= 1 ? run.n : 0, longestBreak: gap, active: ks.length, first: ks[0], last: lastKey };
}

/* More day-and-session statistics from the games (chronological):
   sessions   games with at most `gapMin` minutes between the end of one and the end of the next
   tilt       your score in the next game (same session) after a win and after a loss
   firstOfDay your score in the first game of each day, and in the day's later games
   punch      7 × 24 (Monday first, local hours): games, wins, draws, losses
   months     games per 'YYYY-MM' */
function ccDayStats(games, user, gapMin = 30) {
  const recs = games.map(g => ({ g, o: ccOutcome(g, user) })).filter(x => x.o && (x.g.rules || 'chess') === 'chess').sort((a, b) => a.g.end_time - b.g.end_time);
  if (!recs.length) return null;
  const pts = r => (r === 'win' ? 1 : r === 'draw' ? 0.5 : 0);
  const sessions = []; let cur = null;
  for (const x of recs) {
    const t = x.g.end_time;
    if (cur && t - cur.end <= gapMin * 60) { cur.games++; cur.end = t; cur.pts += pts(x.o.res); }
    else { const d = pgnFacts(x.g).dur; cur = { games: 1, start: t - (d || 0), end: t, pts: pts(x.o.res) }; sessions.push(cur); }
    x.session = sessions.length - 1;
  }
  const longest = sessions.reduce((a, s) => (s.games > a.games || (s.games === a.games && s.end - s.start > a.end - a.start) ? s : a), sessions[0]);
  const after = { win: { n: 0, pts: 0 }, loss: { n: 0, pts: 0 } };
  for (let i = 1; i < recs.length; i++) { const p = recs[i - 1], x = recs[i]; if (p.session !== x.session || p.o.res === 'draw') continue; after[p.o.res].n++; after[p.o.res].pts += pts(x.o.res); }
  const first = { n: 0, pts: 0 }, later = { n: 0, pts: 0 }; let prevDay = null;
  for (const x of recs) { const k = localDay(x.g.end_time * 1000).key, b = k !== prevDay ? first : later; b.n++; b.pts += pts(x.o.res); prevDay = k; }
  const punch = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ games: 0, win: 0, draw: 0, loss: 0 })));
  const months = new Map();
  for (const x of recs) {
    const d = new Date(x.g.end_time * 1000), c = punch[(d.getDay() + 6) % 7][d.getHours()]; c.games++; c[x.o.res]++;
    const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; months.set(mk, (months.get(mk) || 0) + 1);
  }
  const topMonth = [...months.entries()].sort((a, b) => b[1] - a[1])[0];
  const sc = b => (b.n ? b.pts / b.n : null);
  return {
    sessions: { count: sessions.length, avgGames: recs.length / sessions.length, longest: { games: longest.games, start: longest.start * 1000, end: longest.end * 1000, score: longest.pts / longest.games } },
    tilt: { afterWin: sc(after.win), afterWinN: after.win.n, afterLoss: sc(after.loss), afterLossN: after.loss.n },
    firstOfDay: { first: sc(first), firstN: first.n, later: sc(later), laterN: later.n },
    punch, months, topMonth: topMonth ? { month: topMonth[0], games: topMonth[1] } : null,
  };
}

/* Four intensity levels like GitHub: the quartiles of the non-zero values (so one huge day does not wash out the rest). */
function heatThresholds(values) {
  const v = values.filter(x => x > 0).sort((a, b) => a - b);
  if (!v.length) return [1, 1, 1, 1];
  const q = p => v[Math.min(v.length - 1, Math.floor(p * (v.length - 1)))];
  return [v[0], q(0.25), q(0.5), q(0.75)];
}
const heatLevel = (x, th) => (!(x > 0) ? 0 : x >= th[3] ? 4 : x >= th[2] ? 3 : x >= th[1] ? 2 : 1);

// plies in a PGN's main line (variations, comments and NAGs left out)
function pgnPlies(pgn) {
  const body = String(pgn || '').replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  let v = body, prev; do { prev = v; v = v.replace(/\([^()]*\)/g, ' '); } while (v !== prev);
  let n = 0; for (const t of v.replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').match(/\S+/g) || []) if (t !== '1-0' && t !== '0-1' && t !== '1/2-1/2' && t !== '*') n++;
  return n;
}
/* Accuracy records over the games: Chess.com's own accuracy when the game was reviewed there, otherwise this app's
   (appAcc: Map or object url -> accuracy). Only games in which the player made at least `minMoves` moves count for
   the highest / lowest (a 4-move game says little), the average uses every game with an accuracy. perDay: average
   accuracy per local day (for the calendar). */
function ccAccuracyStats(games, user, appAcc, minMoves = 10) {
  const get = u => (appAcc instanceof Map ? appAcc.get(u) : appAcc && appAcc[u]);
  let best = null, worst = null, sum = 0, n = 0, eligible = 0;
  const perDay = new Map();
  for (const g of games) {
    if ((g.rules || 'chess') !== 'chess') continue;
    const o = ccOutcome(g, user); if (!o) continue;
    const cc = g.accuracies && g.accuracies[o.side] != null ? +g.accuracies[o.side] : null, app = get(g.url);
    const acc = cc != null ? cc : app != null ? +app : null;
    if (acc == null || !Number.isFinite(acc)) continue;
    sum += acc; n++;
    const k = localDay(g.end_time * 1000).key, e = perDay.get(k) || { sum: 0, n: 0 }; e.sum += acc; e.n++; perDay.set(k, e);
    const moves = gamePlayerMoves(g, o.side);
    if (moves < minMoves) continue;
    eligible++;
    const rec = { acc, src: cc != null ? 'Chess.com' : 'this app', opp: o.opp, res: o.res, t: g.end_time * 1000, url: g.url, moves };
    if (!best || acc > best.acc) best = rec;
    if (!worst || acc < worst.acc) worst = rec;
  }
  return { best, worst, avg: n ? sum / n : null, n, eligible, minMoves, perDay };
}
/* Puzzle attempts per local day, from the puzzle record's history ([time, rating after the attempt], oldest first):
   tries, solved (the rating went up) and the rating change that day. */
function puzzleDays(hist, startRating = 800) {
  // solved: the flag stored since 3.18.2, else "the rating went up"; a history that does not begin near the start
  // rating (trimmed, or from before the history was kept) starts from its own first rating, not with a fake gain
  const days = new Map(), h0 = (hist || [])[0]; let prev = h0 && Math.abs(h0[1] - startRating) > 100 ? h0[1] : startRating;
  for (const h of hist || []) {
    const [t, r] = h, k = localDay(t).key, e = days.get(k) || { key: k, n: 0, solved: 0, net: 0 };
    e.n++; if (h.length > 2 ? h[2] : r > prev) e.solved++; e.net += r - prev; prev = r; days.set(k, e);
  }
  return days;
}
