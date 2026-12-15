/* "My Move Collection": every classified move of every analysed game (one row per game+ply, so re-analysing a game
   replaces its rows instead of adding new ones), with category counts, filters, trends and saved-game management. */
const C = { rows: null, games: new Map(), hist: null, gen: -1, ready: false, cls: '', tab: 'games', page: 1, f: { opp: '', eloMin: '', eloMax: '', from: '', to: '', opening: '', color: '', source: '', mine: null, account: '' } };
const COL_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const PAGE = 48;
// per game: { key, rec } for the Library statistics, kept while its review, the accuracy model and the saved game stay
// the same (3.18.4)
const HIST_MEMO = new Map();
// lets the browser paint and handle input between chunks of work: a message is not held back like a nested setTimeout
// (4 ms or more each time), which made the first Statistics visit about 0.4 s slower on a slow phone (3.18.4)
const yieldTask = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

async function loadCollection() {
  const host = $('colBody');
  if (!(await Store.available())) { host.innerHTML = '<div class="empty">Saved data is unavailable: this browser blocks IndexedDB (for example in some private-browsing modes).</div>'; return; }
  // the game list is all the Games tab needs; the move rows (thousands) are read when another tab needs them, and
  // nothing is read again until a game, review or move is saved or deleted (Store.gen; 3.18.4)
  const gen = Store.gen();
  if (!C.ready || C.gen !== gen) {
    if (!C.ready) host.innerHTML = '<div class="empty"><span class="spin"></span> Loading your collection…</div>';
    const games = await Store.allGames();
    for (const g of games) { const d = bestDate(headerTags(g.pgn)); if (d) g.date = d; }   // older saves forced an unknown day to the 1st
    C.games = new Map(games.map(g => [g.id, g])); C.rows = null; C.hist = null; C.gen = gen; C.ready = true;
    for (const k of HIST_MEMO.keys()) if (!C.games.has(k)) HIST_MEMO.delete(k);
  }
  if (C.f.mine == null) C.f.mine = SET.collectOnlyMine && myNameSet(SET).size > 0;
  renderCollection();
}
// the move rows, with each game's time and date (rows saved by older versions carry no time of day and could carry a
// stale date: both are taken from the saved game itself); one read at a time
let ROWS_P = null;
function colRows() {
  if (C.rows) return Promise.resolve(C.rows);
  if (!ROWS_P) {
    const gen = C.gen;
    ROWS_P = Store.moves().then(rows => {
      const tcache = new Map();
      for (const r of rows) {
        const g = C.games.get(r.gid); if (!g) continue;
        if (!tcache.has(r.gid)) { const ts = pgnTimestamp(headerTags(g.pgn)); tcache.set(r.gid, { t: ts && ts.exact ? ts.t : null, date: g.date || '' }); }
        const c = tcache.get(r.gid); r.t = c.t; if (c.date) r.date = c.date;
      }
      if (gen === C.gen) C.rows = rows;
      return rows;
    }).finally(() => { ROWS_P = null; });
  }
  return ROWS_P;
}
/* Whose moves are shown: a chosen account (one of the recently viewed profiles, or any player name), my own names, or
   everyone (null). */
function colWho() {
  const a = C.f.account.trim().toLowerCase();
  if (a) return new Set([a]);
  return C.f.mine ? myNameSet(SET) : null;
}
// names worth offering in the account picker: recently viewed Chess.com profiles first, then players in the library
function colAccounts() {
  const seen = new Set(), out = [];
  const add = (u, why) => { const k = String(u || '').trim(); if (!k || seen.has(k.toLowerCase())) return; seen.add(k.toLowerCase()); out.push({ u: k, why }); };
  recentProfiles().forEach(r => add(r.u, 'recent'));
  const cnt = new Map(); for (const r of C.rows || []) { const k = String(r.player || ''); cnt.set(k, (cnt.get(k) || 0) + 1); }
  [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).forEach(([u]) => add(u, 'library'));
  return out;
}
function colAcctBar() {
  const accts = colAccounts(), acct = C.f.account.trim(), mineN = myNameSet(SET).size, mineOn = !acct && C.f.mine;
  const chip = (v, label, on, tip) => `<button class="chip pick${on ? ' on' : ''}" data-acct="${esc(v)}" title="${esc(tip || '')}">${label}</button>`;
  return `<div class="acctbar"><span class="mute sm">Whose moves</span>
      ${mineN ? chip('@me', 'Me', mineOn, 'Your own moves (Settings → Library & accounts)') : ''}${chip('@all', 'Everyone', !acct && !mineOn, 'Every move in the library')}
      ${accts.filter(a => a.why === 'recent').slice(0, 6).map(a => chip(a.u, esc(a.u), acct.toLowerCase() === a.u.toLowerCase(), 'Recently viewed profile')).join('')}
      <input type="text" id="fAcct" list="fAcctList" value="${esc(acct)}" placeholder="Any account name…" spellcheck="false" autocomplete="off" aria-label="Account name"><datalist id="fAcctList">${accts.map(a => `<option value="${esc(a.u)}">${a.why === 'recent' ? 'recently viewed' : 'in your library'}</option>`).join('')}</datalist></div>`;
}
const colNoneFor = acct => `<div class="warnbox info">No analysed games of <b>${esc(acct)}</b> in the library yet. <button class="btn xs" id="acctOpen">Open ${esc(acct)} on the Chess.com page</button> and use “Analyse games” there to add them.</div>`;
function bindAcctBar(host) {
  host.querySelectorAll('[data-acct]').forEach(b => b.onclick = () => {
    const v = b.dataset.acct;
    if (v === '@me') { C.f.account = ''; C.f.mine = true; } else if (v === '@all') { C.f.account = ''; C.f.mine = false; } else C.f.account = v;
    C.page = 1; renderCollection();
  });
  const inp = host.querySelector('#fAcct'); if (inp) inp.onchange = e => { C.f.account = e.target.value.trim(); C.page = 1; renderCollection(); };
  const ao = host.querySelector('#acctOpen'); if (ao) ao.onclick = () => { const u = C.f.account; showView('chesscom'); ccOpen(u); };
}
function colFiltered(ignoreCls = false) {
  const f = C.f, who = colWho(), opp = f.opp.trim().toLowerCase(), op = f.opening.trim().toLowerCase();
  const lo = f.eloMin === '' ? null : +f.eloMin, hi = f.eloMax === '' ? null : +f.eloMax;
  return C.rows.filter(r => {
    if (!ignoreCls && C.cls && r.cls !== C.cls) return false;
    if (who && !who.has(String(r.player).toLowerCase())) return false;
    if (opp && !String(r.opp).toLowerCase().includes(opp)) return false;
    if (op && !String(r.opening).toLowerCase().includes(op)) return false;
    if (f.color && r.color !== f.color) return false;
    if (f.source && r.source !== f.source) return false;
    if (lo != null && !(r.oppElo >= lo)) return false;
    if (hi != null && !(r.oppElo <= hi)) return false;
    if (f.from && (!r.date || r.date < f.from)) return false;
    if (f.to && (!r.date || r.date > f.to)) return false;
    return true;
  });
}
function renderCollection() {
  const host = $('colBody');
  document.querySelectorAll('#coltabs button').forEach(b => { b.classList.toggle('on', b.dataset.ctab === C.tab); b.setAttribute('aria-selected', String(b.dataset.ctab === C.tab)); });
  if (!C.ready) return;
  if (!C.games.size) {
    host.innerHTML = '<div class="empty big"><div class="emoji">🏆</div><b>Your collection is empty.</b><p>Every game you analyse is added here automatically — each brilliant move, blunder and everything in between, counted once per game.</p><button class="btn" id="colImport">Import a game</button></div>';
    $('colImport').onclick = () => openImport();
    return;
  }
  if (C.tab === 'games') return renderSavedGames(host);
  if (!C.rows) {
    host.innerHTML = '<div class="empty"><span class="spin"></span> Loading your moves…</div>';
    colRows().then(() => { if (S.view === 'collection' && C.rows && C.tab !== 'games') renderCollection(); },
      err => { host.innerHTML = `<div class="empty">Could not read the saved moves: ${esc((err && err.message) || String(err))}</div>`; });
    return;
  }
  if (C.tab === 'stats') return renderLibraryStats(host);
  if (C.tab === 'openings') return renderOpenings(host);
  const base = colFiltered(true), cnt = {};
  base.forEach(r => { cnt[r.cls] = (cnt[r.cls] || 0) + 1; });
  const gamesIn = new Set(base.map(r => r.gid)).size;
  const cards = COL_ORDER.map(k => `<button class="ccard${C.cls === k ? ' on' : ''}" data-cls="${k}" style="--c:${CLS[k].color}" aria-pressed="${C.cls === k}">${icon(k)}<b>${cnt[k] || 0}</b><span>${CLS[k].label}</span></button>`).join('');
  const f = C.f, sel = (id, opts, v) => `<select id="${id}">${opts.map(([val, lab]) => `<option value="${val}"${val === v ? ' selected' : ''}>${lab}</option>`).join('')}</select>`;
  const acctBar = colAcctBar(), acct = C.f.account.trim();
  const noneFor = acct && !base.length ? colNoneFor(acct) : '';
  host.innerHTML = `${acctBar}${noneFor}<div class="ccards">${cards}</div>
    <p class="note" style="margin-top:4px">${base.length} moves from ${gamesIn} game${gamesIn === 1 ? '' : 's'}${C.cls ? ` · showing <b>${CLS[C.cls].label}</b> moves (<a href="#" id="clrCls">show all</a>)` : ' · click a category to list its moves'}.</p>
    <details class="filters" ${Object.entries(f).some(([k, v]) => k !== 'mine' && k !== 'account' && v) ? 'open' : ''}><summary>Filters</summary><div class="fgrid">
      <label>Classification ${sel('fCls', [['', 'Any'], ...COL_ORDER.map(k => [k, CLS[k].label])], C.cls)}</label>
      <label>Opponent <input type="text" id="fOpp" value="${esc(f.opp)}" placeholder="name contains…"></label>
      <label>Opponent rating <span class="pair"><input type="number" id="fLo" value="${esc(f.eloMin)}" placeholder="min" min="0" max="4000"><input type="number" id="fHi" value="${esc(f.eloMax)}" placeholder="max" min="0" max="4000"></span></label>
      <label>Date <span class="pair"><input type="date" id="fFrom" value="${esc(f.from)}"><input type="date" id="fTo" value="${esc(f.to)}"></span></label>
      <label>Opening <input type="text" id="fOpen" value="${esc(f.opening)}" placeholder="e.g. Sicilian"></label>
      <label>Colour ${sel('fCol', [['', 'Both'], ['w', 'White'], ['b', 'Black']], f.color)}</label>
      <label>Source ${sel('fSrc', [['', 'All'], ['chess.com', 'Chess.com'], ['lichess', 'Lichess'], ['pgn', 'Imported PGN']], f.source)}</label>
      <button class="btn ghost sm" id="fReset">Reset filters</button></div></details>
    <div class="sect">Move quality per day</div><div id="colTrend" class="chartbox"></div>
    <div class="sect">${C.cls ? CLS[C.cls].label + ' moves' : 'All moves'} <span class="mute">(newest first)</span></div><div id="colList" class="mlist"></div>`;
  host.querySelectorAll('.ccard').forEach(b => b.onclick = () => { C.cls = C.cls === b.dataset.cls ? '' : b.dataset.cls; C.page = 1; renderCollection(); });
  const clr = $('clrCls'); if (clr) clr.onclick = e => { e.preventDefault(); C.cls = ''; renderCollection(); };
  const bind = (id, key, ev = 'change') => { $(id)[ev === 'input' ? 'oninput' : 'onchange'] = e => { C.f[key] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; C.page = 1; clearTimeout(bind.t); bind.t = setTimeout(renderColResults, ev === 'input' ? 250 : 0); }; };
  bind('fOpp', 'opp', 'input'); bind('fLo', 'eloMin', 'input'); bind('fHi', 'eloMax', 'input'); bind('fFrom', 'from'); bind('fTo', 'to');
  bind('fOpen', 'opening', 'input'); bind('fCol', 'color'); bind('fSrc', 'source');
  bindAcctBar(host);
  $('fCls').onchange = e => { C.cls = e.target.value; C.page = 1; renderCollection(); };
  $('fReset').onclick = () => { C.f = { opp: '', eloMin: '', eloMax: '', from: '', to: '', opening: '', color: '', source: '', mine: C.f.mine, account: C.f.account }; C.cls = ''; renderCollection(); };
  renderColResults(true);
}
// re-render counts + trend + list (inputs keep focus because the filter form is not rebuilt)
function renderColResults(first) {
  if (!first) {
    const base = colFiltered(true), cnt = {};
    base.forEach(r => { cnt[r.cls] = (cnt[r.cls] || 0) + 1; });
    document.querySelectorAll('.ccard').forEach(b => { b.querySelector('b').textContent = cnt[b.dataset.cls] || 0; });
  }
  drawTrend(colFiltered(true));
  const list = colFiltered().sort((a, b) => (b.t != null && a.t != null ? b.t - a.t : (b.date || '').localeCompare(a.date || '')) || (a.gid < b.gid ? -1 : a.gid > b.gid ? 1 : a.ply - b.ply));
  const host = $('colList');
  if (!list.length) { host.innerHTML = '<div class="empty sm">No moves match these filters.</div>'; return; }
  const shown = list.slice(0, C.page * PAGE);
  host.innerHTML = shown.map((r, k) => {
    const g = C.games.get(r.gid), title = g ? `${g.white || '?'} – ${g.black || '?'}` : r.gid;
    return `<button class="mcard" data-k="${k}" title="Open this move in the game review">
      <canvas width="132" height="132" data-k="${k}" aria-hidden="true"></canvas>
      <div class="mtx"><div class="mhd">${icon(r.cls)}<b>${r.n}${r.color === 'w' ? '.' : '…'} ${esc(r.san)}</b> <span class="mute">${CLS[r.cls].label}${r.kind ? ' · ' + esc(r.kind) : ''}</span></div>
      <div class="sm">${esc(title)}${g && g.result ? ' · ' + esc(g.result) : ''}</div>
      <div class="sm mute">vs ${esc(r.opp || '?')}${r.oppElo ? ' (' + r.oppElo + ')' : ''} · ${r.t != null ? esc(fmtDate(r.t)) : esc(r.date || 'undated')} · ${esc(r.source)}</div>
      ${r.opening ? `<div class="sm mute">${esc(r.opening)}</div>` : ''}
      ${r.ex ? `<div class="sm ex">${esc(r.ex)}</div>` : ''}</div></button>`;
  }).join('') + (list.length > shown.length ? `<button class="btn ghost" id="colMore">Show more (${list.length - shown.length} left)</button>` : '');
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const r = shown[+e.target.dataset.k], p = parseFen(r.fen), m = parseUci(p, r.uci);
    if (m) makeMove(p, m);
    drawBoardCanvas(e.target, toFen(p), { hl: m ? [m.from, m.to] : [], hlColor: CLS[r.cls].color, flip: r.color === 'b' });
  }), { rootMargin: '200px' });
  host.querySelectorAll('canvas').forEach(c => io.observe(c));
  host.querySelectorAll('.mcard').forEach(b => b.onclick = () => { const r = shown[+b.dataset.k]; openSaved(r.gid, { ply: r.ply }); });
  const more = $('colMore'); if (more) more.onclick = () => { C.page++; renderColResults(); };
}
// move quality per day (share of each group among all non-book, non-forced moves of that day; one point per local day)
const rowDay = r => (r.t != null ? localDay(r.t).key : /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') ? r.date : null);   // a month-only date has no day to plot
function drawTrend(rows) {
  const by = new Map();
  for (const r of rows) {
    const k = rowDay(r);
    if (!k || r.cls === 'book' || r.cls === 'forced') continue;
    if (!by.has(k)) by.set(k, { n: 0 });
    const e = by.get(k); e.n++; e[r.cls] = (e[r.cls] || 0) + 1;
  }
  const days = [...by.keys()].sort();
  const ser = (name, color, keys) => ({ name, color, points: days.map(k => { const e = by.get(k), v = keys.reduce((a, c) => a + (e[c] || 0), 0); return { x: dateDay(k).x, day: k, y: (100 * v) / e.n, n: e.n, v }; }) });
  timeChart($('colTrend'), { daily: true, h: 220, yHardMin: 0, yFmt: v => Math.round(v) + '%', empty: 'The chart appears once games with a known date are in the collection.', legend: true,
    series: [ser('Best + excellent', CLS.best.color, ['best', 'excellent']), ser('Brilliant + great', CLS.great.color, ['brilliant', 'great']), ser('Inaccuracies', CLS.inaccuracy.color, ['inaccuracy']), ser('Mistakes + misses', CLS.mistake.color, ['mistake', 'miss']), ser('Blunders', CLS.blunder.color, ['blunder'])],
    tip: (p, s) => [`${s.name}: ${p.y.toFixed(1)}%`] });
}

/* ---------- Library statistics: accuracy over time, results, from saved reviews ----------
   Accuracy is recomputed from each game's saved engine data with the CURRENT accuracy model, so a model change never
   mixes two scales in one chart. One record per game; the daily view averages a day's games, the per-game view keeps
   every game at its timestamp (UTCDate/UTCTime tags; games with only a date are placed at 12:00 UTC). */
async function loadLibraryHistory() {
  const gen = C.gen, model = SET.accuracyModel, out = [];
  // which reviews each game has: keys and save times only (reading every review in one go held a slow phone for
  // 0.35 s with 326 games). A game's numbers are kept while its reviews, the model and the saved game stay the same, so
  // a later visit reads only the reviews that are new or changed, a few at a time (3.18.6).
  const byGid = new Map();
  for (const r of await Store.reviewIndex().catch(() => [])) {
    if (!C.games.has(r.gid)) continue;
    if (!byGid.has(r.gid)) byGid.set(r.gid, []);
    byGid.get(r.gid).push(r);
  }
  const todo = [];
  for (const [gid, revs] of byGid) {
    const g = C.games.get(gid);
    revs.sort((a, b) => b.saved - a.saved);
    const key = [revs.map(r => r.key + '@' + r.saved).join(','), model, g.pgn.length, g.date || ''].join('|'), memo = HIST_MEMO.get(gid);
    if (memo && memo.key === key) { if (memo.rec) out.push({ ...memo.rec, g }); continue; }
    todo.push({ gid, g, revs, key });
  }
  // the first visit lets a slow phone paint every ~40 ms (326 games took 0.6 s in one go; 3.18.4)
  let t0 = performance.now();
  for (let i = 0; i < todo.length; i += 16) {
    const part = todo.slice(i, i + 16), got = await Store.reviewsByKey(part.map(x => x.revs[0].key)).catch(() => []);
    for (let j = 0; j < part.length; j++) {
      const { gid, g, revs, key } = part[j];
      // the newest review with moves: an incomplete one falls back to the next older
      let rv = got[j];
      for (let k = 1; (!rv || !rv.data || !rv.data.moves) && k < revs.length; k++) rv = await Store.getReview(revs[k].key).catch(() => null);
      if (!rv || !rv.data || !rv.data.moves) { HIST_MEMO.set(gid, { key, rec: null }); continue; }
      if (performance.now() - t0 > 40) { await yieldTask(); t0 = performance.now(); }
      const rec = libHistRecord(gid, g, rv, model);
      HIST_MEMO.set(gid, { key, rec });
      if (rec) out.push({ ...rec, g });
    }
  }
  // the order of the saved reviews' keys, as when they were read all at once (games of the same day keep their order)
  const ord = r => r.gid + '|';
  out.sort((a, b) => (ord(a) < ord(b) ? -1 : ord(a) > ord(b) ? 1 : 0));
  if (gen === C.gen) C.hist = { model, rows: out };
}
// one game's accuracy, facts and time for the Library statistics, from its saved review (null if they do not fit)
function libHistRecord(gid, g, rv, model) {
  let acc = null, facts = null;
  try {
    const game = parsePgn(g.pgn);
    if (game.plies.length === rv.data.moves.length) {
      const f = rv.data.features || accuracyFeatures(game, rv.data);
      const sc = scoreAccuracy(f, model); acc = { w: sc.w, b: sc.b };
      const res = { ...rv.data, accuracy: acc };
      try { facts = { w: slimFacts(gameFacts(game, res, 'w')), b: slimFacts(gameFacts(game, res, 'b')) }; } catch (e) { facts = null; }
    }
  } catch (e) { acc = null; }
  if (!acc) return null;
  const ts = pgnTimestamp(headerTags(g.pgn)) || (/^\d{4}-\d{2}-\d{2}$/.test(g.date || '') ? { t: Date.UTC(+g.date.slice(0, 4), +g.date.slice(5, 7) - 1, +g.date.slice(8, 10), 12), exact: false } : null);
  return { gid, acc, facts, t: ts ? ts.t : null, exact: !!(ts && ts.exact), day: g.date || null };
}
async function renderLibraryStats(host) {
  if (!C.hist || C.hist.model !== SET.accuracyModel) { host.innerHTML = '<div class="empty"><span class="spin"></span> Computing statistics…</div>'; await loadLibraryHistory(); if (C.tab !== 'stats' || !C.hist) return; }
  const mine = colWho() || myNameSet(SET), rows = C.hist.rows, who = C.f.account.trim();
  const mySide = g => (mine.has(String(g.white).toLowerCase()) ? 'w' : mine.has(String(g.black).toLowerCase()) ? 'b' : null);
  const useMine = mine.size > 0 && rows.some(r => mySide(r.g));
  const pt = (r, side) => ({ t: r.t, day: r.exact ? null : r.day, y: r.acc[side], gid: r.gid, exact: r.exact, label: `${r.g.white} – ${r.g.black} ${r.g.result}` });
  let series;
  if (useMine) {
    const my = rows.filter(r => mySide(r.g));
    series = [{ name: who || 'Me', color: '#d4a24c', pts: my.map(r => pt(r, mySide(r.g))) }, { name: 'Opponents', color: '#8a8c92', dashed: true, thin: true, pts: my.map(r => pt(r, mySide(r.g) === 'w' ? 'b' : 'w')) }];
  } else series = [{ name: 'White', color: '#e7e5e0', pts: rows.map(r => pt(r, 'w')) }, { name: 'Black', color: '#8a8c92', pts: rows.map(r => pt(r, 'b')) }];
  const daily = true;
  const tsSeries = series.map(s => ({ ...s, points: dailySeries(s.pts.filter(p => p.y != null), 'mean') }));
  // results (my perspective) per month
  const res = useMine ? rows.filter(r => mySide(r.g) && r.t != null).map(r => { const side = mySide(r.g), res = r.g.result; return { t: r.t, k: res === '1/2-1/2' ? 'draw' : (res === '1-0') === (side === 'w') ? 'win' : res === '*' ? null : 'loss' }; }).filter(x => x.k) : [];
  const months = bucketSeries(res, x => monthKey(x.t), key => ({ key, win: 0, draw: 0, loss: 0 }), (e, x) => { e[x.k]++; });
  const allAcc = series[0].pts.filter(p => p.y != null).map(p => p.y), avg = allAcc.length ? allAcc.reduce((a, b) => a + b, 0) / allAcc.length : null;
  const noRows = who && !rows.some(r => mySide(r.g));
  host.innerHTML = `${colAcctBar()}${noRows ? colNoneFor(who) : ''}<div class="stats">
      <div class="stat"><div class="k">Analysed games</div><div class="v">${rows.length}</div><div class="s">${C.games.size} saved</div></div>
      <div class="stat"><div class="k">${useMine ? (who ? esc(who) + '’s' : 'My') : 'White’s'} mean accuracy</div><div class="v">${avg == null ? '–' : avg.toFixed(1)}</div><div class="s">${esc((ACCURACY_MODELS[SET.accuracyModel] || ACCURACY_MODELS.caps2).name)}</div></div>
      ${useMine ? `<div class="stat"><div class="k">Results</div><div class="v">${res.length}</div><div class="s"><span class="res-w">${res.filter(x => x.k === 'win').length}W</span> <span class="res-d">${res.filter(x => x.k === 'draw').length}D</span> <span class="res-l">${res.filter(x => x.k === 'loss').length}L</span></div></div>` : ''}
    </div>
    <div class="funs" id="libFun"></div>
    ${useMine ? `<div class="panel"><div class="panelhd">Insights<span class="sp"></span><span class="mute sm">from ${who ? esc(who) + '’s' : 'your'} analysed games</span></div><div class="body" id="libIns"></div></div>` : ''}
    ${useMine ? '' : `<div class="warnbox info">Set your player names in ${setLink()} to see your own accuracy and results instead of White and Black.</div>`}
    <div class="panel"><div class="panelhd">Accuracy over time<span class="sp"></span><span class="mute sm">daily average</span></div>
      <div class="body"><div id="libAcc" class="chartbox"><div class="chartwrap" style="height:250px"></div></div></div></div>
    ${useMine ? '<div class="panel"><div class="panelhd">Results per month</div><div class="body"><div id="libRes" class="chartbox"><div class="chartwrap" style="height:200px"></div></div></div></div>' : ''}`;
  bindAcctBar(host);
  libFun(rows, useMine, mySide);
  if (useMine && $('libIns')) {
    const items = rows.filter(r => r.facts && mySide(r.g)).map(r => ({ ...r.facts[mySide(r.g)], t: r.t }));
    const list = libraryInsights(items), sym = { g: '✓', b: '!', w: '⚠', n: 'i' };
    $('libIns').innerHTML = list.length ? `<div class="insights">${list.map(x => `<div class="insight"><i class="${x.tone}">${sym[x.tone]}</i><span><b>${esc(x.b)}</b> ${esc(x.text)}</span></div>`).join('')}</div>` : '<div class="sm mute">Analyse a few more games to get insights (most need at least 3–15 games).</div>';
  }
  // the charts come after the numbers have been painted, Chart.js's set-up and each chart in a task of its own: together
  // they held a slow phone for a third of a second (3.18.6)
  const accEl = $('libAcc'), resEl = $('libRes'), gone = () => !accEl.isConnected || C.tab !== 'stats';
  await yieldTask(); if (gone()) return;
  chartOk();
  await yieldTask(); if (gone()) return;
  timeChart(accEl, { series: tsSeries, daily, h: 250, yHardMax: 100, yFmt: v => Math.round(v), legend: true, empty: 'No analysed games with a date yet.',
    tip: (p, s) => [`${s.name}: ${p.y.toFixed(1)}`] });
  if (!useMine || !resEl) return;
  await yieldTask(); if (gone()) return;
  barChart(resEl, { labels: months.map(m => `${MONTHS[+m.key.slice(5) - 1]} ${m.key.slice(2, 4)}`), h: 200, stacks: [{ name: 'Wins', color: '#86b54f', values: months.map(m => m.win) }, { name: 'Draws', color: '#9a988f', values: months.map(m => m.draw) }, { name: 'Losses', color: '#d9594c', values: months.map(m => m.loss) }] });
}
// a few extra numbers from the saved games and the move catalogue
function libFun(rows, useMine, mySide) {
  const el = $('libFun'); if (!el) return;
  const mine = colWho() || myNameSet(SET), mv = C.rows.filter(r => !useMine || mine.has(String(r.player).toLowerCase()));
  const n = (c) => mv.filter(r => r.cls === c).length, played = mv.filter(r => r.cls !== 'book' && r.cls !== 'forced').length;
  const card = (k, v, s) => `<div class="fun"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s || ''}</div></div>`;
  const out = [card(useMine ? 'My moves analysed' : 'Moves analysed', mv.length, nOf(C.games.size, 'game')), card('Brilliant + great', n('brilliant') + n('great'), `${n('brilliant')} brilliant`), card('Blunders', n('blunder'), played ? `${(100 * n('blunder') / played).toFixed(1)} per 100 moves` : '')];
  const games = [...C.games.values()];
  const op = new Map(); for (const g of games) if (g.opening) op.set(g.opening, (op.get(g.opening) || 0) + 1);
  const top = [...op.entries()].sort((a, b) => b[1] - a[1])[0]; if (top) out.push(card('Most played opening', esc(top[0]), `${top[1]} game${top[1] > 1 ? 's' : ''}`));
  const longest = games.slice().sort((a, b) => (b.plies || 0) - (a.plies || 0))[0]; if (longest && longest.plies) out.push(card('Longest game', `${Math.ceil(longest.plies / 2)} moves`, `${esc(longest.white)} – ${esc(longest.black)}`));
  const best = rows.map(r => ({ r, a: useMine ? (mySide(r.g) ? r.acc[mySide(r.g)] : null) : Math.max(r.acc.w, r.acc.b) })).filter(x => x.a != null).sort((a, b) => b.a - a.a)[0];
  if (best) out.push(card('Most accurate game', best.a.toFixed(1), `${esc(best.r.g.white)} – ${esc(best.r.g.black)}`));
  el.innerHTML = out.join('');
}
function renderSavedGames(host) {
  const games = [...C.games.values()].sort((a, b) => (b.t != null && a.t != null ? b.t - a.t : (b.date || '').localeCompare(a.date || '')) || b.added - a.added);
  // with only a game or two the page looks empty: say what the Library grows into and how to fill it quickly
  const few = games.length < 3 ? `<p class="note libhint">Every game you analyse is kept here. With more games, <b>Statistics</b>, <b>Openings</b> and <b>Catalogue</b> show your accuracy over time, the openings you play and where your moves tend to go wrong. To add many at once, open a profile on the <button type="button" class="link" id="gToCc">Chess.com page</button> and use “Analyse games”.</p>` : '';
  host.innerHTML = `<div class="row"><span class="note" style="margin:0">${nOf(games.length, 'saved game')}. Each game is stored once; re-analysing updates it.</span><span class="sp" style="flex:1"></span>
    <button class="btn ghost sm" id="gExport">Export collection</button><button type="button" class="btn ghost sm" data-file="gImport">Import…</button><input type="file" id="gImport" accept=".json,application/json" hidden></div>
    <table class="glist savedg"><thead><tr><th>Date</th><th>White</th><th>Black</th><th>Result</th><th>Opening</th><th>Accuracy</th><th>Source</th><th></th></tr></thead><tbody>${games.map(g => `<tr>
      <td>${esc(g.date || '–')}</td><td>${esc(g.white)}${g.whiteElo ? ` <span class="mute">${g.whiteElo}</span>` : ''}</td><td>${esc(g.black)}${g.blackElo ? ` <span class="mute">${g.blackElo}</span>` : ''}</td>
      <td>${esc(g.result)}</td><td class="sm">${esc(g.opening || '')}</td><td class="sm">${g.acc && (g.acc.w != null || g.acc.b != null) ? [g.acc.w, g.acc.b].map(v => (v != null ? v.toFixed(0) : '–')).join(' / ') : '–'}</td><td class="sm">${esc(g.source)}</td>
      <td class="nowrap"><button class="btn ghost xs" data-open="${esc(g.id)}">Open</button> <button class="btn ghost xs danger" data-del="${esc(g.id)}" title="Delete this game, its saved reviews and its moves">Delete</button></td></tr>`).join('')}</tbody></table>${few}`;
  const toCc = $('gToCc'); if (toCc) toCc.onclick = () => showView('chesscom');
  host.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openSaved(b.dataset.open, {}));
  host.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const g = C.games.get(b.dataset.del);
    if (!confirm(`Delete ${g.white} – ${g.black} (${g.date || 'undated'}) and its moves from your collection?`)) return;
    await Store.deleteGame(g.id); toast('Game deleted.'); loadCollection();
  });
  $('gExport').onclick = exportData;
  $('gImport').onchange = e => importData(e.target.files[0]);
}
async function exportData() {
  const data = await Store.exportAll();
  download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `chess-analyzer-collection-${new Date().toISOString().slice(0, 10)}.json`);
  toast(`Exported ${nOf(data.games.length, 'game')} and ${nOf(data.moves.length, 'move')}.`);
}
async function importData(file) {
  if (!file) return;
  try {
    if (file.size > 200e6) throw new Error('That file is too large.');
    const r = await Store.importAll(JSON.parse(await file.text()));
    toast(`Imported ${nOf(r.games, 'game')} and ${nOf(r.moves, 'move')} (existing entries were updated, not duplicated).`, 'ok');
    if (S.view === 'collection') loadCollection();
  } catch (e) { toast('Import failed: ' + (e instanceof SyntaxError ? 'the file is not valid JSON.' : e.message), 'err', 7000); }
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]+/g, '_');
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------- Openings: a tree of the chosen player's games ----------
   Pick a colour, then click through the moves; every row shows how often the position was reached, the player's score
   from there, and how the player's own move there tends to go (share of inaccuracies or worse). Weak spots lists the
   positions that most often go wrong. */
const OT = { color: 'w', path: [], tree: null, key: '' };
function otItems(color) {
  const who = colWho() || myNameSet(SET), out = [];
  const clsBy = new Map(); for (const r of C.rows) { if (!clsBy.has(r.gid)) clsBy.set(r.gid, []); clsBy.get(r.gid)[r.ply - 1] = r.cls; }
  for (const g of C.games.values()) {
    const side = who.has(String(g.white).toLowerCase()) ? 'w' : who.has(String(g.black).toLowerCase()) ? 'b' : null;
    if (side !== color) continue;
    const res = g.result === '1/2-1/2' ? 'draw' : g.result === '1-0' ? (side === 'w' ? 'win' : 'loss') : g.result === '0-1' ? (side === 'b' ? 'win' : 'loss') : null;
    if (!res) continue;
    if (!g._sans) { try { const game = parsePgn(g.pgn); g._sans = game.startFen === START_FEN || !game.headers.FEN ? game.plies.slice(0, 24).map(p => p.san) : []; } catch (e) { g._sans = []; } }
    if (!g._sans.length) continue;
    out.push({ sans: g._sans, side, result: res, cls: clsBy.get(g.id) || [], gid: g.id });
  }
  return out;
}
function renderOpenings(host) {
  const key = OT.color + '|' + C.f.account + '|' + C.f.mine + '|' + C.games.size + '|' + C.rows.length;
  if (OT.key !== key) { OT.tree = openingTree(otItems(OT.color)); OT.key = key; OT.path = OT.path.filter(Boolean); }
  let node = OT.tree; const nodes = [node];
  for (const san of OT.path) { const k = node.kids.get(san); if (!k) { OT.path = OT.path.slice(0, nodes.length - 1); break; } node = k; nodes.push(k); }
  const fen = (() => { const p = parseFen(START_FEN); for (const san of OT.path) { const m = legalMoves(p).find(x => moveToSan(p, x) === san); if (!m) break; makeMove(p, m); } return toFen(p); })();
  const pct = v => (v == null ? '–' : Math.round(v * 100) + '%');
  const bar = nd => { const t = nd.n || 1; return `<span class="wdl wdli" title="${nd.win} won · ${nd.draw} drawn · ${nd.loss} lost"><i class="w" style="width:${100 * nd.win / t}%"></i><i class="d" style="width:${100 * nd.draw / t}%"></i><i class="l" style="width:${100 * nd.loss / t}%"></i></span>`; };
  const myTurnNext = (OT.path.length % 2 === 0) === (OT.color === 'w');
  const kids = [...node.kids.values()].sort((a, b) => b.n - a.n);
  const name = bookName(fen);
  const crumbs = `<button class="link" data-ot="-1">Start</button>${OT.path.map((s, i) => ` <span class="mute">${i % 2 === 0 ? Math.floor(i / 2) + 1 + '.' : ''}</span><button class="link" data-ot="${i}">${esc(s)}</button>`).join('')}`;
  const weak = treeWeakSpots(OT.tree).slice(0, 8);
  const who = C.f.account.trim();
  // the tree follows one player's games (an account, or your own names): with none, say how to pick one or that the
  // library has no games of theirs in this colour yet, instead of an empty tree full of zeros
  const people = colWho() || myNameSet(SET), sideName = OT.color === 'w' ? 'White' : 'Black';
  const inLib = n => [...C.games.values()].some(g => [g.white, g.black].some(p => String(p || '').toLowerCase() === n.toLowerCase()));
  const noTree = OT.tree.n ? '' : !people.size
    ? `<div class="warnbox info">The opening tree follows one player’s games. Pick an account above, or set your player names in ${setLink()}.</div>`
    : who && !inLib(who) ? colNoneFor(who)
    : `<div class="warnbox info">No analysed games ${who ? `of <b>${esc(who)}</b>` : 'of yours'} as ${sideName} in the library yet.</div>`;
  host.innerHTML = `${colAcctBar()}<div class="otlay">
    <div class="otleft"><div class="seg" id="otCol" role="group" aria-label="Colour"><button data-c="w" class="${OT.color === 'w' ? 'on' : ''}" aria-pressed="${OT.color === 'w'}">As White</button><button data-c="b" class="${OT.color === 'b' ? 'on' : ''}" aria-pressed="${OT.color === 'b'}">As Black</button></div>
      <canvas id="otBoard" width="480" height="480"></canvas>
      <div class="sm" style="margin-top:6px">${name ? `<b>${esc(name)}</b>` : `<span class="mute">${OT.path.length ? 'Out of the opening book' : 'Starting position'}</span>`}</div></div>
    <div class="otright">${noTree || `
      <div class="otcrumbs">${crumbs}</div>
      <div class="sm mute" style="margin:2px 0 8px">${nOf(node.n, 'game')} ${who ? 'of ' + esc(who) + ' ' : ''}reached this position · score ${pct(treeScore(node))} ${node.n ? bar(node) : ''}</div>
      ${kids.length ? `<table class="glist ottab"><thead><tr><th>Move</th><th>Games</th><th>Result</th><th>Score</th><th title="${myTurnNext ? 'How your own move here was classified' : 'How your reply after this move went'}">${myTurnNext ? 'Your move' : 'Their move'}</th></tr></thead><tbody>${kids.map(k => {
        const er = treeErrRate(k), t = Object.values(k.my).reduce((a, b) => a + b, 0), sc = treeScore(k);
        return `<tr class="g" data-mv="${esc(k.san)}"><td><b>${esc(k.san)}</b></td><td class="n">${k.n}</td><td>${bar(k)}</td><td class="n ${sc != null && sc <= 0.35 && k.n >= 3 ? 'res-l' : sc >= 0.65 && k.n >= 3 ? 'res-w' : ''}">${pct(sc)}</td>
          <td class="sm">${t ? `${er >= 0.5 ? '<span class="res-l">' : '<span>'}${pct(er)} inaccurate or worse</span>` : '<span class="mute">–</span>'}</td></tr>`;
      }).join('')}</tbody></table>` : '<div class="empty sm">No game continues from here (within the first 12 moves).</div>'}
      ${node.games.length && OT.path.length ? `<div class="sm" style="margin-top:8px"><button class="btn ghost xs" id="otGame">Open a game from here</button></div>` : ''}
      <div class="sect">Weak spots</div>
      ${weak.length ? `<div class="otweak">${weak.map((w, i) => `<button class="kmom" data-wk="${i}"><span><b>${esc(w.path.map((s, j) => (j % 2 === 0 ? Math.floor(j / 2) + 1 + '.' : '') + s).join(' '))}</b><br><span class="mute">${w.why === 'score' ? `you score ${pct(w.v)} in ${w.node.n} games after this` : `your move here goes wrong ${pct(1 - w.v)} of the time (${w.node.n} games)`}</span></span></button>`).join('')}</div>` : '<div class="sm mute">No clear weak spot yet (a position needs at least 3 games).</div>'}`}
    </div></div>`;
  bindAcctBar(host);
  drawBoardCanvas($('otBoard'), fen, { flip: OT.color === 'b' });
  host.querySelectorAll('#otCol button').forEach(b => b.onclick = () => { OT.color = b.dataset.c; OT.path = []; renderCollection(); });
  host.querySelectorAll('[data-ot]').forEach(b => b.onclick = () => { OT.path = OT.path.slice(0, +b.dataset.ot + 1); renderCollection(); });
  host.querySelectorAll('tr[data-mv]').forEach(tr => tr.onclick = () => { OT.path = [...OT.path, tr.dataset.mv]; renderCollection(); });
  host.querySelectorAll('[data-wk]').forEach(b => b.onclick = () => { OT.path = weak[+b.dataset.wk].path; renderCollection(); });
  const og = $('otGame'); if (og) og.onclick = () => openSaved(node.games[node.games.length - 1], { ply: OT.path.length });
}
