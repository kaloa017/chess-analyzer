/* "Fun statistics" from a list of Chess.com games (pure; no DOM). Every number is computed from the loaded games only,
   in the viewer's local time zone (hour of day, weekday and the day boundary follow the computer's clock). */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pgnTagMap = pgn => { const h = {}; String(pgn || '').replace(/\[(\w+)\s+"([^"]*)"\]/g, (_, k, v) => { h[k] = v; return ''; }); return h; };
// full moves played, from the last move number in the movetext
function pgnFullMoves(pgn) {
  const body = String(pgn || '').replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ');
  let n = 0; for (const m of body.matchAll(/(\d+)\.(?!\d)/g)) n = Math.max(n, +m[1]);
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
  const t = s => { const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };
  const a = t(h.StartTime), b = t(h.EndTime); if (a == null || b == null) return null;
  let d = b - a; if (d < 0) d += 86400;
  return d <= 3 * 86400 ? d : null;
}
const scoreOf = e => (e.win + e.draw / 2) / Math.max(1, e.win + e.draw + e.loss);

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
    const h = pgnTagMap(g.pgn), d = g.pgn ? pgnDuration(h) : null, mv = g.pgn ? pgnFullMoves(g.pgn) : 0;
    if (d != null) { sec += d; timed++; if (!longest || d > longest.sec) longest = { sec: d, opp: o.opp, t: g.end_time * 1000, url: g.url }; }
    if (mv) { moves += mv; movesN++; if (!longMoves || mv > longMoves.n) longMoves = { n: mv, opp: o.opp, t: g.end_time * 1000, res: o.res, url: g.url }; if (o.res === 'win' && (!shortWin || mv < shortWin.n)) shortWin = { n: mv, opp: o.opp, how: o.how, t: g.end_time * 1000, url: g.url }; }
  }
  out.time = { total: sec, timedGames: timed, avg: timed ? sec / timed : null, longest };
  out.moves = { avg: movesN ? moves / movesN : null, longest: longMoves, shortestWin: shortWin };
  // openings (Chess.com's ECOUrl tag)
  const op = new Map();
  for (const { g, o } of recs) { const nm = g.pgn ? ccOpeningName(pgnTagMap(g.pgn)) : ''; if (!nm) continue; const k = o.side + '|' + nm; if (!op.has(k)) op.set(k, { name: nm, side: o.side, win: 0, draw: 0, loss: 0 }); op.get(k)[o.res]++; }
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
