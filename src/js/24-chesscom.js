/* Chess.com page: username search, profile overview and statistics, charts from the monthly game archives,
   opponents (search + their own statistics), recent games and batch analysis. Uses only the official public API
   (api.chess.com/pub); responses are validated and cached in IndexedDB, requests are serialised and back off on 429. */
const CCV = { user: '', profile: null, stats: null, archives: null, games: [], months: new Set(), range: '3', classes: new Set(CC_CLASSES), opp: '', oppQ: '', results: {}, stack: [], loading: null, batch: null, err: '' };
const ccClient = makeCcClient({ cache: { getHttp: u => Store.getHttp(u), putHttp: (u, d) => Store.putHttp(u, d) } });
const CC_COLORS = { rapid: '#81b64c', blitz: '#f7c631', bullet: '#ffa459', daily: '#4fa3ff', puzzles: '#b48ef0' };
/* Country flags (embedded SVGs, the same flat rectangular style Chess.com uses) with the country name on hover.
   Chess.com uses a few codes of its own (England, Scotland, Wales, regions, International). */
const CC_REGIONS = { XE: ['England', 'GB-ENG'], XS: ['Scotland', 'GB-SCT'], XW: ['Wales', 'GB-WLS'], XB: ['Basque Country'], XC: ['Catalonia'], XG: ['Galicia'], XA: ['Canary Islands'], XK: ['Kosovo', 'XK'], XX: ['International'], XP: ['Palestine', 'PS'], XY: ['Northern Ireland', 'GB-NIR'] };
let FLAGS = null;
function countryName(code) {
  const c = String(code || '').toUpperCase();
  if (CC_REGIONS[c]) return CC_REGIONS[c][0];
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) || c; } catch (e) { return c; }
}
function flagHtml(code, textFallback = true) {
  const c = String(code || '').toUpperCase(), name = countryName(c);
  if (!FLAGS) { try { FLAGS = JSON.parse(document.getElementById('flags-data').textContent); } catch (e) { FLAGS = {}; } }
  const key = CC_REGIONS[c] ? CC_REGIONS[c][1] : c, svg = key && FLAGS[key];
  return svg ? `<span class="flag" title="${esc(name)}" role="img" aria-label="${esc(name)}">${svg}</span>` : textFallback ? `<span class="flag none" title="${esc(name)}">${esc(name)}</span>` : '';
}
const ccDate = s => (s ? fmtDate(s * 1000) : '–');

function renderCcPage() {
  const body = $('ccBody');
  if (CCV.loadingProfile) { body.innerHTML = `<div class="empty"><span class="spin"></span> Loading ${esc(CCV.loadingProfile)}…</div>`; return; }
  if (CCV.err) { body.innerHTML = `<div class="empty"><b>${esc(CCV.err)}</b>${CCV.errExtra || ''}</div>`; bindCcExtra(body); return; }
  if (!CCV.profile) {
    body.innerHTML = `<div class="empty big"><div class="emoji">♞</div><b>Look up any Chess.com player</b><p>Enter a username above to see their ratings, rating history, results and recent games. Only public data from Chess.com’s official API is used — no login or password.</p>${SET.ccUser ? `<button class="btn" id="ccMine">Open my profile (${esc(SET.ccUser)})</button>` : `<p class="mute sm">Tip: set your own username in ${setLink()} to open it with one click.</p>`}${recentProfiles().length ? `<div class="sect">Recently viewed</div><div class="row" style="justify-content:center">${recentProfiles().slice(0, 10).map(r => `<button class="btn ghost sm" data-oprof="${esc(r.u)}">${esc(r.u)}</button>`).join('')}</div>` : ''}</div>`;
    const b = $('ccMine'); if (b) b.onclick = () => ccOpen(SET.ccUser);
    bindCcExtra(body);
    return;
  }
  const p = CCV.profile, st = CCV.stats;
  const back = '';
  const facts = [p.name && esc(p.name), p.followers != null && `${p.followers} followers`, p.joined && `Joined ${ccDate(p.joined)}`, p.league && `${esc(p.league)} league`, p.status && p.status !== 'basic' && esc(p.status)].filter(Boolean);
  const card = c => {
    const s = st && st[c];
    if (!s) return `<div class="rcard"><div class="rc-h" style="color:${inkFor(CC_COLORS[c])}">${c[0].toUpperCase() + c.slice(1)}</div><div class="rc-v na" title="Chess.com has no ${c} statistics for this player">No data</div><div class="sm mute">No rated ${c} games</div></div>`;
    const tot = (s.win || 0) + (s.loss || 0) + (s.draw || 0);
    return `<div class="rcard"><div class="rc-h" style="color:${inkFor(CC_COLORS[c])}">${c[0].toUpperCase() + c.slice(1)}</div><div class="rc-v">${s.current != null ? s.current : '–'}</div>
      <div class="sm">Best <b>${s.best != null ? s.best : '–'}</b>${s.bestDate ? ` <span class="mute">(${ccDate(s.bestDate)})</span>` : ''}</div>
      <div class="sm">${tot} games · <span class="res-w">${s.win ?? '–'}W</span> <span class="res-l">${s.loss ?? '–'}L</span> <span class="res-d">${s.draw ?? '–'}D</span>${tot ? ` · ${Math.round((100 * (s.win || 0)) / tot)}% wins` : ''}</div></div>`;
  };
  const extra = st ? [st.puzzleRush != null && `Puzzle Rush best ${st.puzzleRush}`, st.fide && `FIDE ${st.fide}`].filter(Boolean) : [];
  const isMe = SET.ccUser && SET.ccUser.toLowerCase() === p.username.toLowerCase();
  // puzzle ratings: Chess.com publishes only the highest and lowest; this app's own puzzle rating is shown on your profile
  const pzSt = isMe ? pzStats() : null, pzH = isMe ? pzHistory() : [];
  const ccPz = CCV.pz && CCV.pz.user === p.username.toLowerCase() && CCV.pz.pts.length ? CCV.pz.pts[CCV.pz.pts.length - 1] : null;
  const pzCard = (st && st.tactics != null) || ccPz || (isMe && pzH.length) ? `<div class="rcard" id="ccPzCard"><div class="rc-h" style="color:${inkFor(CC_COLORS.puzzles)}">Puzzles</div>
      <div class="rc-v">${ccPz ? ccPz.y : st && st.tactics != null ? st.tactics : pzSt.rating}</div>
      <div class="sm">${ccPz ? `Chess.com · ${esc(ccDate(ccPz.t / 1000))}` : st && st.tactics != null ? 'Chess.com highest' : `This app · ${pzSt.solved} solved`}</div>
      ${isMe && pzH.length ? `<div class="sm">This app <b>${pzSt.rating}</b> · ${pzSt.solved} solved</div>` : ''}
      ${st && st.tactics != null ? `<div class="sm">Chess.com best <b>${st.tactics}</b>${st.tacticsDate ? ` <span class="mute">(${ccDate(st.tacticsDate)})</span>` : ''}${st.tacticsLow != null ? ` · lowest ${st.tacticsLow}` : ''}</div>` : ''}</div>` : '';
  body.innerHTML = `${back}<div class="pcard">${p.avatar ? `<img src="${esc(p.avatar)}" alt="" class="avatar" referrerpolicy="no-referrer" onerror="this.remove()">` : '<div class="avatar ph">♟</div>'}
    <div><div class="pname">${p.title ? `<span class="ptitle">${esc(p.title)}</span>` : ''}${esc(p.username)}${p.country ? ' ' + flagHtml(p.country) : ''}${p.verified ? ' <span title="Verified">✔</span>' : ''}${p.streamer ? ' <span class="chip">streamer</span>' : ''}</div>
    <div class="ccmini" aria-label="Ratings">${CC_CLASSES.filter(c => st && st[c] && st[c].current != null).map(c => `<span><i style="color:${inkFor(CC_COLORS[c])}">${c[0].toUpperCase() + c.slice(1)}</i> <b>${st[c].current}</b></span>`).join('')}${ccPz || (st && st.tactics != null) ? `<span><i style="color:${inkFor(CC_COLORS.puzzles)}">Puzzles</i> <b>${ccPz ? ccPz.y : st.tactics}</b></span>` : ''}${st && CC_CLASSES.some(c => st[c] && st[c].current != null) ? '' : '<span class="mute">No rated games</span>'}</div>
    <button type="button" class="link sm ccdetbtn" id="ccDetBtn" aria-expanded="${!!CCV.detOpen}" aria-controls="ccDetail">Profile details ${CCV.detOpen ? '▴' : '▾'}</button>
    <div class="pfacts" id="ccDetail"><div class="sm mute">${facts.join(' · ')}</div>${p.lastOnline ? `<div class="sm" title="Shown in your computer's time zone (${esc(Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time')})"><b>Last online</b> ${esc(fmtStampLocal(p.lastOnline * 1000))} <span class="mute">· ${esc(agoText(p.lastOnline * 1000))} · ${esc(tzLabel())}</span></div>` : ''}${extra.length ? `<div class="sm">${extra.join(' · ')}</div>` : ''}
    <div class="row tight">${p.url ? `<a class="btn ghost xs" href="${esc(p.url)}" target="_blank" rel="noreferrer">Open on Chess.com ↗</a>` : ''}${isMe ? '<span class="chip">your profile</span>' : `<button class="btn ghost xs" id="ccSetMe" title="Use this as your Chess.com username in the app">This is me</button>`}<button class="btn ghost xs" id="ccRefresh" title="Fetch fresh data from Chess.com">↻ Refresh</button></div></div></div></div>
    <div class="rcards">${CC_CLASSES.map(card).join('')}${pzCard}</div>
    <div class="ccctl"><label>Period <select id="ccRange">${[['1', 'Last month'], ['3', 'Last 3 months'], ['6', 'Last 6 months'], ['12', 'Last 12 months'], ['all', 'All time']].map(([v, l]) => `<option value="${v}"${v === CCV.range ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <span class="chips">${CC_CLASSES.map(c => `<label class="chipchk"><input type="checkbox" data-cls="${c}" ${CCV.classes.has(c) ? 'checked' : ''}><i style="background:${CC_COLORS[c]}"></i>${c}</label>`).join('')}</span>
      ${CCV.opp ? `<span class="chip">vs ${esc(CCV.opp)} <button class="x" id="ccOppClr" title="Show all opponents">✕</button></span>` : ''}<span id="ccLoadMsg" class="sm mute"></span></div>
    <div id="ccStats"></div>`;
  // phones: secondary facts and the full rating cards behind "Profile details" (state kept across re-renders and tabs)
  $('view-chesscom').classList.toggle('ccdetopen', !!CCV.detOpen);
  $('ccDetBtn').onclick = () => { CCV.detOpen = !CCV.detOpen; $('view-chesscom').classList.toggle('ccdetopen', CCV.detOpen); $('ccDetBtn').setAttribute('aria-expanded', String(CCV.detOpen)); $('ccDetBtn').textContent = 'Profile details ' + (CCV.detOpen ? '▴' : '▾'); };
  $('ccRange').onchange = e => { CCV.range = e.target.value; ccLoadGames(); };
  body.querySelectorAll('[data-cls]').forEach(b => b.onchange = () => { b.checked ? CCV.classes.add(b.dataset.cls) : CCV.classes.delete(b.dataset.cls); renderCcStats(); });
  if ($('ccSetMe')) $('ccSetMe').onclick = () => { SET.ccUser = p.username; saveSettings(SET); toast(`Saved ${p.username} as your Chess.com username.`, 'ok'); renderCcPage(); };
  $('ccRefresh').onclick = () => ccOpen(p.username, { noPush: true, force: true });
  if ($('ccOppClr')) $('ccOppClr').onclick = () => { CCV.opp = ''; renderCcPage(); };
  renderCcStats();
}
function ccFilterNow() {
  const from = CCV.range === 'all' ? null : Date.now() - +CCV.range * 30.44 * 864e5;
  return ccFilter(CCV.games, CCV.user, { classes: CCV.classes, from, opponent: CCV.opp || null });
}
// the line above the statistics: what is loading, or what was loaded. While loading only its text changes, so the
// Stop button keeps the keyboard focus from one month to the next (3.18.5; it was made again for every month).
function renderCcLoadMsg() {
  const msg = $('ccLoadMsg'); if (!msg) return;
  if (CCV.loading) {
    const txt = msg.querySelector('.cclt');
    if (txt && $('ccStop')) { txt.textContent = CCV.loading; return; }
    msg.innerHTML = `<span class="spin"></span> <span class="cclt">${esc(CCV.loading)}</span> <button class="btn ghost xs" id="ccStop">Stop</button>`;
    $('ccStop').onclick = () => { if (CCV.loadTok) CCV.loadTok.stop = true; };
  } else msg.textContent = CCV.archives ? `${CCV.games.length} games loaded from ${CCV.months.size} of ${CCV.archives.length} monthly archives.` : '';
}
/* While months load, each one redraws the open tab, except Fun statistics and Ratings & stats. Those read every
   loaded game, so they are redrawn at most once a second, or once per four times their last drawing took, and the
   loading line moves on with every month. Redrawing them after every month made loading All time with Fun statistics
   open freeze a slowed-down phone for 40 s with a 10,000-game archive (3.18.5). The page is drawn in full when
   loading ends. CC_DRAWN: when the page was last drawn (any tab, any reason) and how long that took. */
const CC_DRAWN = { at: 0, ms: 0 };
// drawing done a task later (the charts, the lower part of Fun statistics) counts in the drawing time too, so the redraws
// while months load keep to the same share of the time (3.18.6)
function ccSpent(s) { const e = performance.now(); CC_DRAWN.ms += e - s; CC_DRAWN.at = e; }
function ccTimed(f) { const s = performance.now(); try { return f(); } finally { ccSpent(s); } }
function ccLoadProgress() {
  const host = $('ccStats');
  if (host && host.childElementCount && (CCV.tab === 'fun' || CCV.tab === 'stats') && performance.now() - CC_DRAWN.at < Math.max(1000, 4 * CC_DRAWN.ms)) renderCcLoadMsg();
  else renderCcStats();
}
function renderCcStats() {
  const t0 = performance.now();
  try { drawCcStats(); } finally { CC_DRAWN.at = performance.now(); CC_DRAWN.ms = CC_DRAWN.at - t0; }
}
function drawCcStats() {
  const host = $('ccStats'); if (!host) return;
  renderCcLoadMsg();
  if (!CCV.archives && !CCV.loading) { host.innerHTML = ''; return; }
  const gs = ccFilterNow(), rec = ccRecord(gs, CCV.user);
  if (!gs.length) { host.innerHTML = `<div class="empty sm">${CCV.loading ? 'Loading games…' : 'No games in this period for the selected time controls.'}</div>`; return; }
  const accN = gs.filter(g => { const o = ccOutcome(g, CCV.user); return (g.accuracies && g.accuracies[o.side] != null) || CCV.results[g.url]; }).length;
  const tab = CCV.tab || 'games', tabs = [['games', `Games <span class="mute">${gs.length}</span>`], ['stats', 'Ratings & stats'], ['fun', 'Fun statistics'], ['opp', 'Opponents']];
  const tabBar = `<div class="tabs inline cctabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-cct="${k}" class="${k === tab ? 'on' : ''}" aria-selected="${k === tab}">${l}</button>`).join('')}</div>`;
  const statsHtml = `<div class="stats">
      <div class="stat"><div class="k">Games</div><div class="v">${rec.games}</div><div class="s">${gs.length !== CCV.games.length ? 'in this selection' : 'loaded'}</div></div>
      <div class="stat"><div class="k">Score</div><div class="v">${rec.games ? (((rec.win + rec.draw / 2) / rec.games) * 100).toFixed(1) + '%' : '–'}</div><div class="s"><span class="res-w">${rec.win}</span> / <span class="res-d">${rec.draw}</span> / <span class="res-l">${rec.loss}</span></div></div>
      <div class="stat"><div class="k">As White</div><div class="v">${rec.white.win + rec.white.draw + rec.white.loss}</div><div class="s">${rec.white.win}W ${rec.white.draw}D ${rec.white.loss}L</div></div>
      <div class="stat"><div class="k">As Black</div><div class="v">${rec.black.win + rec.black.draw + rec.black.loss}</div><div class="s">${rec.black.win}W ${rec.black.draw}D ${rec.black.loss}L</div></div>
      <div class="stat"><div class="k">With accuracy</div><div class="v">${accN}</div><div class="s">reviewed on Chess.com or here</div></div>
    </div>
`;
  const ratingHtml = `<div class="panel"><div class="panelhd">Rating history<span class="sp"></span>${CCV.pz && CCV.pz.user === CCV.user && (CCV.pz.pts.length || CCV.pz.loading) ? `<label class="chipchk" title="Your Chess.com puzzle rating"><input type="checkbox" id="ccShowPz" ${CCV.showPz !== false ? 'checked' : ''}><i style="background:${CC_COLORS.puzzles}"></i>puzzles${CCV.pz.loading ? ' <span class="spin"></span>' : ''}</label>` : ''}<span class="mute sm">rating after the last game of each day</span></div>
      <div class="body"><div id="chRating" class="chartbox"><div class="chartwrap" style="height:250px"></div></div><p class="note" style="margin-top:4px">One point per day: the rating after that day’s last game. Chess.com has no rating-history endpoint, so this is built from the loaded games.${CCV.pz && CCV.pz.user === CCV.user && CCV.pz.err ? ` <span id="ccPzNote">Puzzle rating not shown: ${esc(CCV.pz.err)}${/web page|not reachable|fetch/i.test(CCV.pz.err) && !(window.desktop && window.desktop.fetchJson) ? ' (it works in the desktop app)' : ''}. <a href="https://www.chess.com/member/${encodeURIComponent(CCV.user)}/stats/puzzles" target="_blank" rel="noreferrer">Puzzle graph on Chess.com ↗</a></span>` : ''}</p></div></div>
    <div class="grid2">
      <div class="panel"><div class="panelhd">Accuracy<span class="sp"></span><span class="mute sm">daily average</span></div>
        <div class="body"><div id="chAcc" class="chartbox"><div class="chartwrap" style="height:220px"></div></div><p class="note" style="margin-top:4px">Chess.com’s figure appears for games reviewed on Chess.com; “This app” for games analysed here (Analyse games below).</p></div></div>
      <div class="panel"><div class="panelhd">Results per month</div><div class="body"><div id="chPeriod" class="chartbox"><div class="chartwrap" style="height:200px"></div></div>
        <div class="sect" style="margin-top:8px">How games ended</div><div class="sm">${Object.entries(rec.how).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => { const [r, h] = k.split(':'); return `<span class="chip ${r === 'win' ? 'okc' : r === 'loss' ? 'bad' : ''}">${r} by ${esc(h)} · ${v}</span>`; }).join(' ')}</div></div></div>
    </div>
`;
  const funHtml = `<div class="panel"><div class="panelhd">Fun statistics<span class="sp"></span><span class="mute sm">from the ${gs.length} games in this selection · your local time</span></div><div class="body" id="ccFun"></div></div>
`;
  const oppHtml = `<div class="panel"><div class="panelhd">Opponents</div><div class="body"><input type="text" id="ccOppQ" placeholder="Search opponents in these games…" value="${esc(CCV.oppQ)}"><div id="ccOppList"></div></div></div>`;
  const gamesHtml = `<div class="ccgrid"><div class="panel flush ccmain"><div class="panelhd">Games${CCV.opp ? ' vs ' + esc(CCV.opp) : ''} <span class="mute">(${gs.length})</span><span class="sp"></span><span class="mute sm">click a game to review it</span></div><div class="body" id="ccGames"></div></div>
    <aside class="ccside">${ccSideSummary(gs, rec)}
      <div class="panel"><div class="panelhd">Analyse several games</div><div class="body" id="ccBatchBox"></div></div>
      <div class="panel"><div class="panelhd">Most played</div><div class="body" id="ccTopOpp"></div></div></aside></div>`;
  // Fun statistics keep what they show while a redraw works them out again (months loading, a filter change): the old
  // box goes back in place of the new empty one (3.18.6)
  const keepFun = tab === 'fun' && $('ccFun') && $('ccFun').dataset.user === CCV.user ? $('ccFun') : null;
  host.innerHTML = tabBar + ({ games: gamesHtml, stats: statsHtml + ratingHtml, fun: funHtml, opp: oppHtml })[tab];
  if (keepFun && $('ccFun')) $('ccFun').replaceWith(keepFun);
  host.querySelectorAll('[data-cct]').forEach(b => b.onclick = () => { CCV.tab = b.dataset.cct; renderCcStats(); });
  if (tab === 'stats') drawCcCharts(gs);
  if (tab === 'fun') renderFunStats(gs);
  if ($('ccShowPz')) $('ccShowPz').onchange = e => { CCV.showPz = e.target.checked; drawCcCharts(gs); };
  const oppList = () => {
    const ops = ccOpponents(ccFilter(CCV.games, CCV.user, { classes: CCV.classes, from: CCV.range === 'all' ? null : Date.now() - +CCV.range * 30.44 * 864e5 }), CCV.user, CCV.oppQ).slice(0, 12);
    $('ccOppList').innerHTML = ops.length ? `<table class="glist sm">${ops.map(o => `<tr><td><b>${esc(o.username)}</b> <span class="mute">${o.lastRating ?? ''}</span></td><td class="nowrap">${o.games} · <span class="res-w">${o.win}</span>/<span class="res-d">${o.draw}</span>/<span class="res-l">${o.loss}</span></td>
      <td class="nowrap"><button class="btn ghost xs" data-ovs="${esc(o.username)}" title="Show only games against ${esc(o.username)}">Games</button> <button class="btn ghost xs" data-oprof="${esc(o.username)}" title="Open ${esc(o.username)}'s statistics">Profile</button></td></tr>`).join('')}</table>` : `<div class="empty sm">${CCV.oppQ ? 'No opponent in these games matches “' + esc(CCV.oppQ) + '”.' : 'No opponents.'}</div>`;
    $('ccOppList').querySelectorAll('[data-ovs]').forEach(b => b.onclick = () => { CCV.opp = b.dataset.ovs; CCV.tab = 'games'; renderCcPage(); });
    $('ccOppList').querySelectorAll('[data-oprof]').forEach(b => b.onclick = () => ccOpen(b.dataset.oprof));
  };
  if (tab === 'opp') { oppList(); $('ccOppQ').oninput = e => { CCV.oppQ = e.target.value; oppList(); }; }
  if (tab === 'games') {
    renderCcBatch(gs); renderCcGames(gs);
    const top = ccOpponents(gs, CCV.user, '').sort((a, b) => b.games - a.games).slice(0, 5);
    $('ccTopOpp').innerHTML = top.length ? top.map(o => `<button class="qs-row" data-ovs="${esc(o.username)}" title="Show only games against ${esc(o.username)}"><span class="qs-main"><b>${esc(o.username)}</b> <span class="mute">${o.lastRating ?? ''}</span></span><span class="qs-meta">${o.games} · <span class="res-w">${o.win}</span>/<span class="res-d">${o.draw}</span>/<span class="res-l">${o.loss}</span></span></button>`).join('') : '<div class="sm mute">No opponents.</div>';
    $('ccTopOpp').querySelectorAll('[data-ovs]').forEach(b => b.onclick = () => { CCV.opp = b.dataset.ovs; renderCcPage(); });
  }
}
/* Charts of the Chess.com page. Rating: daily = last rating of each day (all games of the day kept in the tooltip),
   per game = every game at its end time. Accuracy: daily mean or per game; Chess.com's own accuracy and this app's. */
let CC_CHART_JOB = 0;
function drawCcCharts(gs) {
  const box = $('chRating'); if (!box) return;
  const job = ++CC_CHART_JOB, user = CCV.user, cls = CC_CLASSES.filter(c => CCV.classes.has(c));
  const recs = gs.map(g => ({ g, o: ccOutcome(g, user) })).filter(x => x.o);
  // each chart is drawn in a task of its own, after the tab has been painted (the boxes already have their height): the
  // first chart of a visit also sets Chart.js up, and the three in one go held a slow phone for up to 0.6 s (3.18.6)
  (async () => {
    for (const draw of [() => ccRatingChart(recs, cls), () => ccAccChart(recs), () => ccPeriodChart(gs, user)]) {
      await yieldTask();
      if (job !== CC_CHART_JOB || $('chRating') !== box) return;
      ccTimed(draw);
    }
  })().catch(e => console.warn('charts', e));
}
function ccRatingChart(recs, cls) {
  const user = CCV.user;
  const ratingSeries = cls.map(c => {
    const pts = recs.filter(x => x.g.time_class === c && x.o.rating != null && (x.g.rules || 'chess') === 'chess').map(x => ({ t: x.g.end_time * 1000, y: x.o.rating, res: x.o.res, opp: x.o.opp, oppR: x.o.oppRating }));
    const data = dailySeries(pts, 'last');
    return { name: c[0].toUpperCase() + c.slice(1), color: CC_COLORS[c], points: data };
  }).filter(s => s.points.length);
  // the player's Chess.com puzzle rating over the same period
  if (CCV.pz && CCV.pz.user === user && CCV.pz.pts.length && CCV.showPz !== false) {
    const from = CCV.range === 'all' ? -Infinity : Date.now() - +CCV.range * 30.44 * 864e5;
    const pts = CCV.pz.pts.filter(p => p.t >= from);
    if (pts.length) ratingSeries.push({ name: 'Puzzles', color: CC_COLORS.puzzles, dashed: true, thin: true, points: dailySeries(pts, 'last') });
  }
  timeChart($('chRating'), { series: ratingSeries, daily: true, h: 250, empty: 'No rated games in this selection.', yFmt: v => Math.round(v), legend: ratingSeries.length > 1,
    tip: (p, s) => [`${s.name}: ${p.y}`] });
}
function ccAccChart(recs) {
  const accPts = (getter) => recs.map(x => ({ t: x.g.end_time * 1000, y: getter(x), opp: x.o.opp, res: x.o.res })).filter(p => p.y != null);
  const accSeries = [
    { name: 'Chess.com', color: '#86b54f', points: accPts(x => (x.g.accuracies && x.g.accuracies[x.o.side] != null ? x.g.accuracies[x.o.side] : null)) },
    { name: 'This app', color: '#d4a24c', points: accPts(x => (CCV.results[x.g.url] ? CCV.results[x.g.url].acc : null)) },
  ].map(s => ({ ...s, points: dailySeries(s.points, 'mean') })).filter(s => s.points.length);
  timeChart($('chAcc'), { series: accSeries, daily: true, h: 220, yHardMax: 100, empty: 'No accuracies yet: open games in Chess.com’s Game Review, or analyse games here.', yFmt: v => Math.round(v),
    tip: (p, s) => [`${s.name}: ${p.y.toFixed(1)}`], legend: true });
}
function ccPeriodChart(gs, user) {
  const per = ccByPeriod(gs, user);
  barChart($('chPeriod'), { labels: per.map(e => { const [y, m] = e.period.split('-'); return `${MONTHS[+m - 1]} ${y.slice(2)}`; }), h: 200,
    stacks: [{ name: 'Wins', color: '#86b54f', values: per.map(e => e.win) }, { name: 'Draws', color: '#9a988f', values: per.map(e => e.draw) }, { name: 'Losses', color: '#d9594c', values: per.map(e => e.loss) }],
    tipTitle: i => `${per[i].period} · ${per[i].games} games · ${(((per[i].win + per[i].draw / 2) / per[i].games) * 100).toFixed(0)}% score` });
}
// the side column of the Games tab: record of the selection and the recent form
function ccSideSummary(gs, rec) {
  const n = rec.games || 0, pct = v => (n ? Math.round((v / n) * 100) : 0);
  const score = n ? (((rec.win + rec.draw / 2) / n) * 100).toFixed(1) + '%' : '–';
  const opps = gs.map(g => (ccOutcome(g, CCV.user) || {}).oppRating).filter(v => v != null);
  const avgOpp = opps.length ? Math.round(opps.reduce((a, b) => a + b, 0) / opps.length) : null;
  const last = [...gs].sort((a, b) => b.end_time - a.end_time).slice(0, 12).map(g => ccOutcome(g, CCV.user)).filter(Boolean);
  const side = c => { const x = rec[c]; const t = x.win + x.draw + x.loss; return t ? `${t} · <span class="res-w">${x.win}</span>/<span class="res-d">${x.draw}</span>/<span class="res-l">${x.loss}</span>` : '–'; };
  return `<div class="panel"><div class="panelhd">This selection</div><div class="body ccsum">
    <div class="ccsum-top"><div><div class="k">Score</div><div class="v">${score}</div></div><div><div class="k">Games</div><div class="v">${n}</div></div>${avgOpp ? `<div><div class="k">Avg. opponent</div><div class="v">${avgOpp}</div></div>` : ''}</div>
    <div class="wdl" title="${rec.win} wins · ${rec.draw} draws · ${rec.loss} losses"><i class="w" style="width:${pct(rec.win)}%"></i><i class="d" style="width:${pct(rec.draw)}%"></i><i class="l" style="width:${pct(rec.loss)}%"></i></div>
    <div class="sm wdlt"><span class="res-w">${rec.win} won</span> · <span class="res-d">${rec.draw} drawn</span> · <span class="res-l">${rec.loss} lost</span></div>
    <table class="sm ccsides"><tr><td>⬜ As White</td><td>${side('white')}</td></tr><tr><td>⬛ As Black</td><td>${side('black')}</td></tr></table>
    ${last.length ? `<div class="k" style="margin-top:8px">Recent form <span class="mute">(newest first)</span></div><div class="form">${last.map(o => `<i class="${o.res}" title="${o.res === 'win' ? 'Won' : o.res === 'loss' ? 'Lost' : 'Draw'} vs ${esc(o.opp)}">${o.res === 'win' ? 'W' : o.res === 'loss' ? 'L' : 'D'}</i>`).join('')}</div>` : ''}
  </div></div>`;
}
// full moves in a Chess.com game (from its PGN; remembered on the game object)
function ccMoves(g) {
  if (g._moves === undefined) { const n = g.pgn ? pgnPlyCount(g.pgn) : 0; g._moves = n ? Math.ceil(n / 2) : null; }
  return g._moves;
}
function renderCcGames(gs, limit = 40) {
  const list = [...gs].sort((a, b) => b.end_time - a.end_time), host = $('ccGames'); if (!host) return;
  host.innerHTML = `<table class="glist"><thead><tr><th>Date</th><th>Type</th><th>Opponent</th><th>Result</th><th>Rating</th><th class="num" title="Number of moves (each move = one by White and one by Black)">Moves</th><th title="Accuracy from this app's analysis (Chess.com's own value in brackets when available)">Accuracy</th><th></th></tr></thead><tbody>${list.slice(0, limit).map(g => {
    const o = ccOutcome(g, CCV.user), r = CCV.results[g.url], cc = g.accuracies && g.accuracies[o.side] != null ? g.accuracies[o.side].toFixed(1) : '';
    return `<tr><td class="nowrap">${fmtDate(g.end_time * 1000)}</td><td>${esc(g.time_class)}${g.rated === false ? ' <span class="mute">unrated</span>' : ''}</td>
      <td>${o.side === 'white' ? '⬜' : '⬛'} <button class="link" data-oprof="${esc(o.opp)}" title="Open ${esc(o.opp)}'s statistics">${esc(o.opp)}</button> <span class="mute">${o.oppRating ?? ''}</span></td>
      <td class="res-${o.res[0]}" title="${esc(o.how)}">${o.res === 'win' ? 'Won' : o.res === 'draw' ? 'Draw' : 'Lost'} <span class="mute sm">${esc(o.how)}</span></td><td>${o.rating ?? '–'}</td><td class="num">${ccMoves(g) ?? '–'}</td>
      <td>${r ? r.acc.toFixed(1) + '%' : '–'}${cc ? ` <span class="mute sm">(${cc})</span>` : ''}</td>
      <td class="revcell">${g.pgn ? `<button class="btn sm revbtn" data-rev="${esc(g.url)}">Review</button>` : ''}</td></tr>`;
  }).join('')}</tbody></table>${list.length > limit ? `<button class="btn ghost sm" id="ccMoreGames">Show more (${list.length - limit} left)</button>` : ''}`;
  host.querySelectorAll('[data-rev]').forEach(b => b.onclick = () => { const g = CCV.games.find(x => x.url === b.dataset.rev); openGame(g.pgn, { flip: ccOutcome(g, CCV.user).side === 'black' }); });
  host.querySelectorAll('[data-oprof]').forEach(b => b.onclick = () => ccOpen(b.dataset.oprof));
  // the whole row opens the review (buttons and links inside keep their own action)
  host.querySelectorAll('tbody tr').forEach(tr => { const b = tr.querySelector('[data-rev]'); if (!b) return; tr.classList.add('clickrow'); tr.onclick = e => { if (!e.target.closest('button,a')) b.click(); }; });
  const more = $('ccMoreGames'); if (more) more.onclick = () => renderCcGames(gs, limit + 60);
}
// suggestions for the search box: recently viewed profiles
function ccRecentList() {
  const q = $('ccQ'); if (!q) return;
  let dl = $('ccRecent'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'ccRecent'; q.after(dl); q.setAttribute('list', 'ccRecent'); }
  dl.innerHTML = recentProfiles().map(r => `<option value="${esc(r.u)}"></option>`).join('');
}
function bindCcExtra(host) { host.querySelectorAll('[data-oprof]').forEach(b => b.onclick = () => ccOpen(b.dataset.oprof)); host.querySelectorAll('[data-ovs]').forEach(b => b.onclick = () => { CCV.err = ''; CCV.opp = b.dataset.ovs; renderCcPage(); }); const bk = host.querySelector('#ccErrBack'); if (bk) bk.onclick = () => { CCV.err = ''; renderCcPage(); }; }

// search box: exact profile lookup (the public API has no fuzzy search) + matching opponents from loaded games
async function ccSearch(q) {
  q = q.trim();
  if (!q) return;
  const known = CCV.profile ? ccOpponents(CCV.games, CCV.user, q).slice(0, 8) : [];
  const knownHtml = known.length ? `<div class="sect">Opponents of ${esc(CCV.user)} matching “${esc(q)}”</div><div class="row" style="justify-content:center">${known.map(o => `<button class="btn ghost sm" data-oprof="${esc(o.username)}">${esc(o.username)} <span class="mute">(${o.games} game${o.games > 1 ? 's' : ''})</span></button>`).join('')}</div>` : '';
  if (!ccUserOk(q)) {
    if (known.length) { CCV.err = `“${q}” is not a complete Chess.com username.`; CCV.errExtra = knownHtml + (CCV.profile ? '<p><button class="btn ghost sm" id="ccErrBack">← Back</button></p>' : ''); renderCcPage(); bindCcExtra($('ccBody')); return; }
    toast('Chess.com usernames are 3–25 letters, digits, “_” or “-”.', 'err'); return;
  }
  await ccOpen(q, { knownHtml });
}
let ccProfileRequest = 0;
async function ccOpen(user, o = {}) {
  const request = ++ccProfileRequest;
  const prev = CCV.profile ? CCV.profile.username : null;
  const prevState = prev ? { ...CCV } : null;
  CCV.loadingProfile = user; CCV.err = ''; renderCcPage();
  try {
    const [profile, stats] = await Promise.all([ccClient.profile(user, { force: !!o.force }), ccClient.stats(user, { force: !!o.force }).catch(e => (e.status === 404 ? null : Promise.reject(e)))]);
    if (request !== ccProfileRequest) return;
    if (prev && !o.noPush && S.view === 'chesscom' && prev.toLowerCase() !== profile.username.toLowerCase()) navPush();
    if (!prev || prev.toLowerCase() !== profile.username.toLowerCase()) Object.assign(CCV, { games: [], months: new Set(), archives: null, opp: '', oppQ: '', results: {} });
    Object.assign(CCV, { user: profile.username.toLowerCase(), profile, stats, loadingProfile: null });
    $('ccQ').value = profile.username;
    addRecentProfile(profile.username, profile.avatar ? { avatar: profile.avatar } : {}); ccRecentList();
    renderCcPage();
    ccLoadGames({ force: !!o.force });
    ccLoadPuzzles(profile.username, !!o.force);
  } catch (e) {
    if (request !== ccProfileRequest) return;
    CCV.loadingProfile = null;
    if (prevState) Object.assign(CCV, { profile: prevState.profile });
    CCV.err = e.status === 404 ? `No Chess.com player named “${user}” was found.` : e.message;
    CCV.errExtra = (o.knownHtml || '') + (CCV.profile ? '<p><button class="btn ghost sm" id="ccErrBack">← Back</button></p>' : '');
    renderCcPage(); announce(CCV.err);
  }
}
// Chess.com puzzle rating history (unofficial chart address; kept for the session per player)
const ccPzCache = new Map();
async function ccLoadPuzzles(name, force) {
  const user = name.toLowerCase();
  const hit = ccPzCache.get(user);
  if (hit && !force && Date.now() - hit.at < 36e5) { CCV.pz = hit; return; }
  CCV.pz = { user, pts: [], loading: true };
  let res;
  try { res = { user, pts: await ccPuzzleHistory(user), at: Date.now() }; if (!res.pts.length) res.err = 'Chess.com sent no puzzle ratings for this player.'; }
  catch (e) { res = { user, pts: [], at: Date.now(), err: e.message }; }
  ccPzCache.set(user, res);
  if (CCV.user !== user) return;
  CCV.pz = res;
  if (!$('ccStats') || CCV.loadingProfile) return;
  // refresh the puzzle card and the charts in place (a full re-render would jump the page while games load)
  const sc = document.scrollingElement, top = sc ? sc.scrollTop : 0, views = [...document.querySelectorAll('.view')].map(v => [v, v.scrollTop]);
  renderCcPage();
  if (sc) sc.scrollTop = top; views.forEach(([v, t]) => (v.scrollTop = t));
}
async function ccLoadGames(o = {}) {
  if (!CCV.profile) return;
  if (CCV.loadTok) CCV.loadTok.stop = true;
  const tok = CCV.loadTok = { stop: false }, user = CCV.user;
  try {
    CCV.loading = 'Loading game archives…'; renderCcStats();
    if (!CCV.archives || o.force) {
      const archives = await ccClient.archives(user, { force: !!o.force });
      if (tok.stop || CCV.user !== user) return;
      CCV.archives = archives;
    }
    const from = CCV.range === 'all' ? null : Date.now() - +CCV.range * 30.44 * 864e5;
    const months = ccMonthsInRange(CCV.archives, from).slice().reverse().filter(m => o.force || !CCV.months.has(m));
    for (let k = 0; k < months.length; k++) {
      if (tok.stop || CCV.user !== user) break;
      CCV.loading = `Loading ${months[k].split('/').slice(-2).join('-')} (${k + 1}/${months.length})…`; ccLoadProgress();
      const gs = await ccClient.month(months[k], { force: !!o.force });
      if (tok.stop || CCV.user !== user) return;
      const seen = new Set(CCV.games.map(g => g.url));
      CCV.games.push(...gs.filter(g => !seen.has(g.url)));
      CCV.months.add(months[k]);
    }
  } catch (e) { if (!tok.stop && CCV.user === user) toast('Could not load games: ' + e.message, 'err', 7000); }
  finally {
    if (CCV.loadTok === tok) {
      CCV.loading = null; CCV.loadTok = null;
      if (tok.stop && S.view === 'chesscom') renderCcStats();
    }
  }
  if (CCV.user === user) await ccFillResults().catch(() => 0);
  if (CCV.user === user && S.view === 'chesscom') renderCcStats();
}
/* ---------- batch analysis ----------
   Pick games by number and period (older months are loaded on demand), see how long it will take and how much storage
   it needs, then watch the time left while it runs. The speed of this computer is learnt from finished games. */
const BATCH_OPT_KEY = 'ca.batchOpt', BATCH_SPEED_KEY = 'ca.batchSpeed';
const lsJson = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } };
const lsPut = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or disabled */ } };
CCV.bopt = { limit: 25, from: '', to: '', depth: 12, ...lsJson(BATCH_OPT_KEY, {}) };
const dayMs = (d, end) => (d ? new Date(d + (end ? 'T23:59:59' : 'T00:00:00')).getTime() : null);
function ccBatchPlan() {
  const o = CCV.bopt, custom = !!(o.from || o.to);
  const pool = custom ? ccFilter(CCV.games, CCV.user, { classes: CCV.classes, opponent: CCV.opp || null }) : ccFilterNow();
  const done = new Set(Object.keys(CCV.results));
  return batchPlan(pool, done, { from: dayMs(o.from), to: dayMs(o.to, true), limit: o.limit === 'all' ? Infinity : +o.limit, depth: +o.depth, speed: lsJson(BATCH_SPEED_KEY, {}) });
}
// is the chosen start date older than the months loaded so far?
function ccNeedsOlder() {
  const f = dayMs(CCV.bopt.from); if (f == null || !CCV.archives) return false;
  return ccMonthsInRange(CCV.archives, f).some(m => !CCV.months.has(m));
}
function renderCcBatch(gs) {
  const box = $('ccBatchBox'); if (!box) return;
  const B = CCV.batch;
  if (B) {
    const pct = Math.round(B.frac * 100);
    box.innerHTML = `<div class="bstat"><b>${esc(B.title || 'Analysing…')}</b><span class="sp"></span><button class="btn sm danger" id="ccBatchStop">Stop</button></div>
      <div class="prog" id="ccProg"><i style="width:${pct}%"></i></div>
      <div class="bgrid"><div><span class="k">Progress</span><b id="bPct">${pct}%</b></div><div><span class="k">Elapsed</span><b id="bEl">${fmtEta((Date.now() - B.t0) / 1000)}</b></div>
        <div><span class="k">Time left</span><b id="bEta">${B.eta == null ? 'estimating…' : '≈ ' + fmtEta(B.eta)}</b></div><div><span class="k">Storage</span><b id="bSto">${B.grow != null ? '+' + fmtBytes(B.grow) : '–'}</b></div></div>
      <div class="sm mute" id="ccBatchMsg">${esc(B.msg || '')}</div>`;
    $('ccBatchStop').onclick = () => { B.sig.stop = true; if (ENGINE && ENGINE.cancel) ENGINE.cancel(B.sig); B.msg = 'Stopping after the current position…'; renderCcBatch(); };
    return;
  }
  const o = CCV.bopt, plan = ccBatchPlan(), older = ccNeedsOlder();
  const sel = (id, opts, v) => `<select id="${id}">${opts.map(([val, lab]) => `<option value="${val}"${String(val) === String(v) ? ' selected' : ''}>${lab}</option>`).join('')}</select>`;
  const quick = [['', 'This selection'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 3 months'], ['365', 'Last year'], ['year', 'This year']];
  const more = !!CCV.bmore || !!(o.from || o.to);
  const planTxt = `${o.from || o.to ? `<b>${plan.inRange}</b> games ${o.from ? 'from ' + esc(o.from) : ''}${o.to ? ' to ' + esc(o.to) : ''}` : `<b>${plan.inRange}</b> games in this selection`}
      · ${plan.already ? `${plan.already} already analysed · ` : ''}<b>${plan.todo.length}</b> to analyse${plan.todo.length ? ` · ≈ <b>${fmtEta(plan.sec)}</b> · ${fmtBytes(plan.bytes)}` : ''}`;
  box.innerHTML = `<div class="bquick">
      ${sel('bLimit', [[10, 'Latest 10'], [25, 'Latest 25'], [50, 'Latest 50'], [100, 'Latest 100'], [250, 'Latest 250'], [500, 'Latest 500'], ['all', 'All in the period']], o.limit)}
      ${sel('bDepth', [[8, 'Depth 8 · very fast'], [10, 'Depth 10 · fast'], [12, 'Depth 12 · normal'], [14, 'Depth 14 · careful'], [16, 'Depth 16 · thorough']], o.depth)}
      <button class="btn sm" id="ccBatch"${plan.todo.length || older ? '' : ' disabled'}>Analyse ${plan.todo.length && !older ? plan.todo.length + ' game' + (plan.todo.length === 1 ? '' : 's') : 'games'}</button>
      <span class="bplan1 sm">${planTxt}</span>
      <button class="link sm" id="ccBMore" aria-expanded="${more}">${more ? 'Fewer options' : 'Dates & more'} ${more ? '▴' : '▾'}</button></div>
    ${older ? '<div class="sm mute">Older months will be downloaded from Chess.com first, so the count can grow.</div>' : ''}
    ${more ? `<div class="bmore"><div class="bform"><label>From <input type="date" id="bFrom" value="${esc(o.from)}"></label><label>To <input type="date" id="bTo" value="${esc(o.to)}"></label></div>
    <div class="row tight" style="margin:4px 0 6px">${quick.map(([v, l]) => `<button class="chip pick" data-bq="${v}">${l}</button>`).join('')}</div>
    <div class="row"><button class="btn ghost sm" id="ccToLab" title="Add the games in this selection that have Chess.com accuracies to the Accuracy lab">Add reviewed games to Accuracy lab</button></div>
    <div class="sm mute" id="ccStore"></div></div>` : ''}`;
  $('ccBMore').onclick = () => { CCV.bmore = !more; if (more) { o.from = ''; o.to = ''; lsPut(BATCH_OPT_KEY, CCV.bopt); } renderCcBatch(gs); };
  const save = () => { lsPut(BATCH_OPT_KEY, CCV.bopt); renderCcBatch(gs); };
  $('bLimit').onchange = e => { o.limit = e.target.value === 'all' ? 'all' : +e.target.value; save(); };
  $('bDepth').onchange = e => { o.depth = +e.target.value; save(); };
  if ($('bFrom')) { $('bFrom').onchange = e => { o.from = e.target.value; save(); }; $('bTo').onchange = e => { o.to = e.target.value; save(); }; }
  box.querySelectorAll('[data-bq]').forEach(b => b.onclick = () => {
    const v = b.dataset.bq, d = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    if (!v) { o.from = ''; o.to = ''; } else if (v === 'year') { o.from = new Date().getFullYear() + '-01-01'; o.to = ''; } else { o.from = d(+v); o.to = ''; }
    if (v && o.limit !== 'all' && +o.limit < 100) o.limit = 'all';
    save();
  });
  $('ccBatch').onclick = () => ccBatch();
  if ($('ccToLab')) $('ccToLab').onclick = () => calAddFromChesscom(gs || ccFilterNow());
  Store.usage().then(u => {
    const el = $('ccStore'); if (!el || !u) return;
    el.innerHTML = `Storage used: <b>${fmtBytes(u.usage)}</b>${u.quota ? ` of ${fmtBytes(u.quota)}` : ''} · ${u.counts.games ?? 0} saved games. Storage grows with every analysed game; manage it in Settings → Data &amp; storage.`;
  }).catch(() => {});
}
// download the monthly archives from `from` up to now that are not loaded yet
async function ccEnsureFrom(from, sig) {
  if (!CCV.archives) CCV.archives = await ccClient.archives(CCV.user);
  const months = ccMonthsInRange(CCV.archives, from).slice().reverse().filter(m => !CCV.months.has(m));
  for (let k = 0; k < months.length && !sig.stop; k++) {
    CCV.batch.msg = `Downloading ${months[k].split('/').slice(-2).join('-')} from Chess.com (${k + 1}/${months.length})…`; renderCcBatch();
    const gs = await ccClient.month(months[k]);
    const seen = new Set(CCV.games.map(g => g.url));
    CCV.games.push(...gs.filter(g => !seen.has(g.url)));
    CCV.months.add(months[k]);
  }
}
// fill "This app" accuracies for games of this profile that are already analysed in the Library
async function ccFillResults() {
  const rows = await Store.allGames().catch(() => []);
  const byId = new Map(rows.filter(r => r.acc && r.id.startsWith('cc:')).map(r => [r.id, r]));
  let n = 0;
  for (const g of CCV.games) {
    if (CCV.results[g.url]) continue;
    const r = byId.get(ccIdFromUrl(g.url)); if (!r) continue;
    const o = ccOutcome(g, CCV.user), side = o && o.side === 'black' ? 'b' : 'w';
    if (r.acc[side] != null) { CCV.results[g.url] = { acc: r.acc[side] }; n++; }
  }
  return n;
}
async function ccBatch() {
  if (CCV.batch) return;
  const o = { ...CCV.bopt }, sig = { stop: false }, user = CCV.user, depth = +o.depth || 12;
  const cfg = { ...analysisCfg(), depth, deep: false, budgetSec: 0 };
  const B = CCV.batch = { sig, frac: 0, msg: 'Preparing…', t0: Date.now(), eta: null, grow: null, title: 'Preparing…' };
  const title0 = document.title, upd = () => {
    document.title = `(${Math.round(B.frac * 100)}%) ${title0}`;
    const box = $('ccBatchBox'); if (!box || !box.querySelector('#bPct')) return renderCcBatch();
    box.querySelector('#ccProg i').style.width = B.frac * 100 + '%'; box.querySelector('#bPct').textContent = Math.round(B.frac * 100) + '%';
    box.querySelector('#bEl').textContent = fmtEta((Date.now() - B.t0) / 1000); box.querySelector('#bEta').textContent = B.eta == null ? 'estimating…' : '≈ ' + fmtEta(B.eta);
    box.querySelector('#bSto').textContent = B.grow != null ? '+' + fmtBytes(B.grow) : '–'; box.querySelector('#ccBatchMsg').textContent = B.msg; box.querySelector('.bstat b').textContent = B.title;
  };
  renderCcBatch();
  let done = 0, failed = 0, usage0 = null, list = [];
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const u0 = await Store.usage().catch(() => null); usage0 = u0 && u0.usage;
    if (o.from) await ccEnsureFrom(dayMs(o.from), sig);
    await ccFillResults();
    const plan = ccBatchPlan(); list = plan.todo;
    if (!list.length) { toast('All games in this selection are already analysed.'); return; }
    const st = { pliesTotal: plan.plies, pliesDone: 0, planSpp: batchSecPerPly(depth, lsJson(BATCH_SPEED_KEY, {})), elapsed: 0, curPlies: 0, curFrac: 0 };
    const eng = await getEngine(), key = analysisConfigKey(eng, cfg);
    let tick = 0;
    for (let i = 0; i < list.length && !sig.stop && CCV.user === user; i++) {
      const g = list[i], game = parsePgn(g.pgn), side = ccOutcome(g, user).side === 'white' ? 'w' : 'b';
      st.curPlies = g._plies || game.plies.length; st.curFrac = 0;
      B.title = `Game ${i + 1} of ${list.length}`;
      if (!game.plies.length) { st.pliesDone += st.curPlies; continue; }
      try {
        const id = gameIdentity(game).id, saved = await Store.getReview(id + '|' + key).catch(() => null);
        let res = saved && saved.data && saved.data.version === ANALYSIS_VERSION ? saved.data : null;
        if (!res && saved && saved.data) { res = upgradeReview(game, saved.data, cfg); if (res) await Store.saveAnalysis(g.pgn, game, res, key); }
        if (!res) {
          const t0 = Date.now();
          res = await analyseGame(game, eng, cfg, { signal: sig, store: EvalStore, onProgress: p => {
            st.curFrac = p.frac; st.elapsed = (Date.now() - B.t0) / 1000;
            B.frac = Math.min(1, (st.pliesDone + st.curPlies * p.frac) / Math.max(1, st.pliesTotal));
            B.msg = `${ccOutcome(g, user).opp ? 'vs ' + ccOutcome(g, user).opp + ' · ' : ''}${p.label}`;
            if (Date.now() - tick > 500) { tick = Date.now(); B.eta = batchEta(st); upd(); }
          } });
          lsPut(BATCH_SPEED_KEY, batchSpeedUpdate(lsJson(BATCH_SPEED_KEY, {}), depth, game.plies.length, (Date.now() - t0) / 1000));
          await Store.saveAnalysis(g.pgn, game, res, key);
        }
        if (res.accuracy[side] != null) CCV.results[g.url] = { acc: res.accuracy[side] };
        done++;
      } catch (e) { if (e.name === 'AbortError') throw e; failed++; console.warn('batch game failed', g.url, e); }
      st.pliesDone += st.curPlies; st.curFrac = 0; st.elapsed = (Date.now() - B.t0) / 1000;
      B.frac = Math.min(1, st.pliesDone / Math.max(1, st.pliesTotal)); B.eta = batchEta(st);
      if (i % 5 === 4 || i === list.length - 1) { const u = await Store.usage().catch(() => null); if (u && u.usage != null && usage0 != null) B.grow = Math.max(0, u.usage - usage0); }
      B.msg = `Analysed ${done} of ${list.length}${failed ? ` · ${failed} failed` : ''}`; upd();
    }
  } catch (e) { if (e.name !== 'AbortError') toast('Batch analysis failed: ' + e.message, 'err'); }
  finally {
    document.title = title0;
    if (done || failed) {
      const u = await Store.usage().catch(() => null), grow = u && u.usage != null && usage0 != null ? Math.max(0, u.usage - usage0) : null;
      toast(`${sig.stop ? 'Batch stopped' : 'Batch finished'}: ${done} game${done === 1 ? '' : 's'} added to your Library${failed ? `, ${failed} failed` : ''}.` +
        (grow != null ? ` Reminder: storage grew by ${fmtBytes(grow)} (now ${fmtBytes(u.usage)}${u.quota ? ' of ' + fmtBytes(u.quota) : ''}).` : ''), 'ok', 9000);
      C.rows = null; C.hist = null;
    }
    CCV.batch = null;
    if (S.view === 'chesscom') renderCcStats();
  }
}

/* ---------- fun statistics ---------- */
const fmtStampLocal = ms => new Date(ms).toLocaleString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const tzLabel = () => { try { const p = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(new Date()).find(x => x.type === 'timeZoneName'); return p ? p.value : ''; } catch (e) { return ''; } };
function agoText(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 90) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago';
  if (s < 86400 * 60) return Math.round(s / 86400) + ' days ago'; return Math.round(s / 86400 / 30.4) + ' months ago';
}
/* Fun statistics are worked out in steps, a task each, so a big archive does not hold the page (10,000 games held a slow
   phone for 1 s in one go): the PGN facts (length, duration, opening) of the games not read yet, for the period and the
   activity calendar, a slice at a time; the statistics; the day and accuracy numbers; the cards with the calendar; last
   the countries and the two bar charts. Meanwhile the box keeps what it showed, marked aria-busy, so redraws while
   months load do not flicker; an empty box shows a spinner while the games are read. A newer drawing ends an older
   one (3.18.6). */
let FUN_JOB = 0;
function renderFunStats(gs) {
  const host = $('ccFun'); if (!host) return;
  const job = ++FUN_JOB, all = gs.concat(funCalendarGames().gs), cold = !all.every(pgnFactsReady);
  const stale = () => job !== FUN_JOB || $('ccFun') !== host, next = () => yieldTask().then(() => !stale());
  host.setAttribute('aria-busy', 'true');
  if (cold && !host.childElementCount) host.innerHTML = '<div class="empty sm"><span class="spin"></span> Reading the games…</div>';
  (async () => {
    if (cold && !(await warmPgnFacts(all, stale, yieldTask))) return;
    if (await next()) await drawFunStats(gs, next);
  })().catch(e => console.warn('fun statistics', e));
}
async function drawFunStats(gs, next) {
  const host = $('ccFun'); if (!host) return;
  const f = ccTimed(() => ccFunStats(gs, CCV.user));
  if (!f) { host.innerHTML = '<div class="empty sm">No games to look at yet.</div>'; host.removeAttribute('aria-busy'); return; }
  if (!(await next())) return;
  // days, sessions and accuracy (ccDayStats / dayStreaks / ccAccuracyStats)
  const [dsx, ds, acc] = ccTimed(() => {
    const daily = ccDaily(gs, CCV.user), appAcc = {};
    for (const [u, r] of Object.entries(CCV.results)) if (r && r.acc != null) appAcc[u] = r.acc;
    return [ccDayStats(gs, CCV.user), dayStreaks([...daily.keys()]), ccAccuracyStats(gs, CCV.user, appAcc, 10)];
  });
  if (!(await next())) return;
  let t0 = performance.now();
  const pc = v => (v == null ? '–' : Math.round(v * 100) + '%');
  const d = ms => fmtDate(ms), hour = h => `${String(h).padStart(2, '0')}:00`;
  const card = (k, v, s, tip) => `<div class="fun"${tip ? ` title="${esc(tip)}"` : ''}><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s || ''}</div></div>`;
  const st = f.streaks, fin = f.finishes, cards = [];
  cards.push(card('Longest win streak', st.win.n || '–', st.win.n ? `${d(st.win.from)} – ${d(st.win.to)}` : ''));
  cards.push(card('Longest losing streak', st.loss.n || '–', st.loss.n ? `${d(st.loss.from)} – ${d(st.loss.to)}` : ''));
  cards.push(card('Longest unbeaten run', st.unbeaten.n || '–', st.unbeaten.n ? 'wins and draws' : ''));
  cards.push(card('Right now', st.current.n ? `${st.current.n} ${st.current.type === 'win' ? 'win' : st.current.type === 'loss' ? 'loss' : 'draw'}${st.current.n > 1 ? (st.current.type === 'loss' ? 'es' : 's') : ''}` : '–', 'in a row'));
  const dk = k => fmtDate(dayKeyDate(k).getTime());
  cards.push(card('Longest daily streak', ds.longest.n ? `${ds.longest.n} day${ds.longest.n > 1 ? 's' : ''}` : '–', ds.longest.n > 1 ? `${dk(ds.longest.from)} – ${dk(ds.longest.to)}` : 'playing every day in a row'));
  cards.push(card('Current daily streak', `${ds.current} day${ds.current === 1 ? '' : 's'}`, ds.current ? 'keep it going: play today' : ds.last ? `last played ${dk(ds.last)}` : ''));
  if (ds.longestBreak) cards.push(card('Longest break', `${ds.longestBreak.n} days`, `${dk(ds.longestBreak.from)} – ${dk(ds.longestBreak.to)}`));
  if (ds.first) { const span = daysBetween(ds.first, localDay(Date.now()).key) + 1; cards.push(card('Days played', `${ds.active}`, `${pc(ds.active / Math.max(1, span))} of the ${span} days since ${dk(ds.first)} · ${(f.games / ds.active).toFixed(1)} games per day played`)); }
  if (dsx && dsx.topMonth) { const [y, m] = dsx.topMonth.month.split('-').map(Number); cards.push(card('Most active month', `${MONTHS_SHORT[m - 1]} ${y}`, `${dsx.topMonth.games} games`)); }
  if (dsx) cards.push(card('Longest session', `${dsx.sessions.longest.games} games`, `${fmtStampLocal(dsx.sessions.longest.start)} · ${fmtDuration((dsx.sessions.longest.end - dsx.sessions.longest.start) / 1000)} · ${pc(dsx.sessions.longest.score)} score`, 'Games with at most 30 minutes between them'));
  if (dsx) cards.push(card('Sessions', `${dsx.sessions.count}`, `${dsx.sessions.avgGames.toFixed(1)} games per session on average`));
  if (dsx && dsx.tilt.afterLossN >= 5 && dsx.tilt.afterWinN >= 5) cards.push(card('Tilt check', `${pc(dsx.tilt.afterLoss)} after a loss`, `${pc(dsx.tilt.afterWin)} after a win (next game in the same session)`, 'Your score in the game right after a loss, and right after a win, when you kept playing'));
  if (dsx && dsx.firstOfDay.firstN >= 5 && dsx.firstOfDay.laterN >= 5) cards.push(card('First game of the day', pc(dsx.firstOfDay.first), `${pc(dsx.firstOfDay.later)} in the day's later games`));
  if (acc.best) cards.push(card('Highest accuracy', acc.best.acc.toFixed(1), `vs ${esc(acc.best.opp)} · ${d(acc.best.t)} · ${acc.best.moves} moves (${acc.best.src})`, `Games where you made at least ${acc.minMoves} moves`));
  if (acc.worst && acc.eligible > 1) cards.push(card('Lowest accuracy', acc.worst.acc.toFixed(1), `vs ${esc(acc.worst.opp)} · ${d(acc.worst.t)} · ${acc.worst.moves} moves`, `Games where you made at least ${acc.minMoves} moves`));
  if (acc.n) cards.push(card('Average accuracy', acc.avg.toFixed(1), `over ${acc.n} game${acc.n === 1 ? '' : 's'} with an accuracy`));
  if (f.time.timedGames) cards.push(card('Time at the board', fmtDuration(f.time.total), `${f.time.timedGames} timed games · avg ${fmtDuration(f.time.avg)}`));
  if (f.time.longest) cards.push(card('Longest game', fmtDuration(f.time.longest.sec), `vs ${esc(f.time.longest.opp)} · ${d(f.time.longest.t)}`));
  if (f.moves.avg) cards.push(card('Average game', `${f.moves.avg.toFixed(0)} moves`, f.moves.longest ? `longest ${f.moves.longest.n} moves vs ${esc(f.moves.longest.opp)}` : ''));
  if (f.moves.shortestWin) cards.push(card('Fastest win', `${f.moves.shortestWin.n} moves`, `vs ${esc(f.moves.shortestWin.opp)} · ${esc(f.moves.shortestWin.how)}`));
  if (f.bestHour) cards.push(card('Luckiest hour', hour(f.bestHour.i), `${pc(f.bestHour.score)} score in ${f.bestHour.games} games`, 'Hour of the day in your time zone (at least a few games)'));
  if (f.worstHour && f.worstHour.i !== (f.bestHour || {}).i) cards.push(card('Toughest hour', hour(f.worstHour.i), `${pc(f.worstHour.score)} score in ${f.worstHour.games} games`));
  if (f.busiestDay) cards.push(card('Favourite weekday', WEEKDAYS[f.busiestDay.i], `${f.busiestDay.games} games${f.bestDay ? ` · best on ${WEEKDAYS[f.bestDay.i]}s (${pc(f.bestDay.score)})` : ''}`));
  cards.push(card('Night owl score', pc(f.nightShare), 'of games finished between 00:00 and 05:00'));
  cards.push(card('Busiest day', f.busiestDate.games + ' games', `${esc(d(new Date(...f.busiestDate.day.split('-').map((x, i) => (i === 1 ? +x - 1 : +x))).getTime()))} · ${f.activeDays} active days`));
  if (f.topBeaten) cards.push(card('Highest-rated win', f.topBeaten.rating, `vs ${esc(f.topBeaten.opp)} · ${d(f.topBeaten.t)}`));
  if (f.upset) cards.push(card('Biggest upset', `+${f.upset.gap}`, `beat ${esc(f.upset.opp)} (${f.upset.oppRating}) as ${f.upset.mine}`));
  if (f.bestDayGain) cards.push(card('Best rating day', `+${f.bestDayGain.net}`, `${esc(fmtDate(dayKeyDate(f.bestDayGain.day).getTime()))} · ${f.bestDayGain.cls}`));
  if (f.worstDayLoss) cards.push(card('Roughest rating day', `${f.worstDayLoss.net}`, `${esc(fmtDate(dayKeyDate(f.worstDayLoss.day).getTime()))} · ${f.worstDayLoss.cls}`));
  Object.entries(f.peak).forEach(([c, p]) => cards.push(card(`Peak ${c}`, p.rating, d(p.t))));
  if (f.favouriteOpponent && f.favouriteOpponent.games > 1) cards.push(card('Most played opponent', esc(f.favouriteOpponent.name), `${f.favouriteOpponent.games} games · ${f.favouriteOpponent.win}W ${f.favouriteOpponent.draw}D ${f.favouriteOpponent.loss}L`));
  if (f.nemesis) cards.push(card('Nemesis', esc(f.nemesis.name), `${f.nemesis.win}W ${f.nemesis.draw}D ${f.nemesis.loss}L`));
  if (f.victim) cards.push(card('Favourite victim', esc(f.victim.name), `${f.victim.win}W ${f.victim.draw}D ${f.victim.loss}L`));
  cards.push(card('Checkmates', `${fin.matesGiven} given · ${fin.matesTaken} taken`, `${fin.flaggedThem} opponents flagged · you flagged ${fin.flaggedMe}`));
  cards.push(card('Resignations', `${fin.resignedThem} won · ${fin.resignedMe} lost`, fin.stalemates ? `${fin.stalemates} stalemates` : ''));
  cards.push(card('White vs Black', `${pc(f.colour.white)} / ${pc(f.colour.black)}`, `score with White (${f.colour.whiteGames}) and Black (${f.colour.blackGames})`));
  const ops = f.openings.length ? `<div class="sect">Most played openings</div><table class="glist sm"><tbody>${f.openings.map(o => `<tr><td>${o.side === 'white' ? '⬜' : '⬛'} ${esc(o.name)}</td><td class="nowrap">${o.games} games</td><td class="nowrap"><span class="res-w">${o.win}</span>/<span class="res-d">${o.draw}</span>/<span class="res-l">${o.loss}</span></td><td>${pc(o.score)}</td></tr>`).join('')}</tbody></table>` : '';
  host.innerHTML = `<div class="sect" style="margin-top:0">Activity</div><div id="funCal"></div>
    <div class="funs" style="margin-top:12px">${cards.join('')}</div>
    <div class="sect">When you play</div><div id="funPunch"></div>
    <div class="grid2" style="margin-top:12px"><div><div class="sect" style="margin-top:0">Games by hour of the day</div><div id="funHours" class="chartbox"><div class="chartwrap" style="height:170px"></div></div></div><div><div class="sect" style="margin-top:0">Games by weekday</div><div id="funDays" class="chartbox"><div class="chartwrap" style="height:170px"></div></div></div></div>${ops}
    <div class="sect">Opponents by country</div><div id="ccCountries"></div>`;
  host.dataset.user = CCV.user;
  renderFunCalendar();
  if (dsx) renderPunch(dsx.punch);
  ccSpent(t0);
  // the countries and the two bar charts, lower down (their boxes already have their height)
  if (!(await next())) return;
  t0 = performance.now();
  renderCountries(gs); ccLoadCountries(gs);
  const stack = arr => [{ name: 'Wins', color: '#86b54f', values: arr.map(e => e.win) }, { name: 'Draws', color: '#9a988f', values: arr.map(e => e.draw) }, { name: 'Losses', color: '#d9594c', values: arr.map(e => e.loss) }];
  barChart($('funHours'), { labels: f.hours.map((_, i) => String(i).padStart(2, '0')), stacks: stack(f.hours), h: 170, tipTitle: i => `${hour(i)}–${String((i + 1) % 24).padStart(2, '0')}:00` });
  barChart($('funDays'), { labels: WEEKDAYS.map(x => x.slice(0, 3)), stacks: stack(f.weekdays), h: 170, tipTitle: i => WEEKDAYS[i] });
  ccSpent(t0);
  host.removeAttribute('aria-busy');
}
/* The GitHub-style calendar of the Fun statistics: one square per day, coloured by the chosen measure, for the last 12
   months or one calendar year. CCV.cal = { metric, range }. It has its own period: it counts every game of the days it
   shows (the time-control and opponent filters still apply), not only the games of the page's Period, and loads the
   months it shows that were not loaded yet (3.18.2; it used to show 12 months of squares with only the Period's games). */
const ccAppAcc = () => { const m = {}; for (const [u, r] of Object.entries(CCV.results)) if (r && r.acc != null) m[u] = r.acc; return m; };
// the calendar's days and the games it counts: every game of those days, with a day to spare on each side (days are
// local, game times UTC); the time-control and opponent filters still apply
function funCalendarGames() {
  const cal = CCV.cal || (CCV.cal = { metric: 'games', range: 'last' });
  const today = localDay(Date.now()).key, years = [...new Set((CCV.archives || []).map(a => (/\/(\d{4})\/\d{2}$/.exec(a) || [])[1]).filter(Boolean))].sort().reverse();
  if (cal.range !== 'last' && !years.includes(cal.range)) cal.range = 'last';
  const from = cal.range === 'last' ? addDays(today, -364) : `${cal.range}-01-01`, to = cal.range === 'last' ? today : (`${cal.range}-12-31` < today ? `${cal.range}-12-31` : today);
  const gs = ccFilter(CCV.games, CCV.user, { classes: CCV.classes, opponent: CCV.opp || null, from: dayKeyDate(from).getTime() - 864e5, to: dayKeyDate(to).getTime() + 2 * 864e5 });
  return { cal, today, years, from, to, gs };
}
function renderFunCalendar() {
  const host = $('funCal'); if (!host) return;
  const { cal, years, from, to, gs } = funCalendarGames();
  const daily = ccDaily(gs, CCV.user), acc = ccAccuracyStats(gs, CCV.user, ccAppAcc(), 10);
  ccLoadCalendarMonths(from, to);
  const inRange = [...daily.values()].filter(e => e.key >= from && e.key <= to);
  const hasTime = inRange.some(e => e.sec > 0), hasAcc = [...acc.perDay.keys()].some(k => k >= from && k <= to);
  const metrics = [['games', 'Games'], ['results', 'Results'], ['rating', 'Rating'], hasTime ? ['time', 'Time'] : null, hasAcc ? ['acc', 'Accuracy'] : null].filter(Boolean);
  if (!metrics.some(m => m[0] === cal.metric)) cal.metric = 'games';
  const M = cal.metric, sign = v => (v > 0 ? '+' + v : String(v)), lvl4 = (x, a, b, c) => (x >= c ? 4 : x >= b ? 3 : x >= a ? 2 : 1);
  const thG = heatThresholds(inRange.map(e => e.games)), thT = heatThresholds(inRange.map(e => e.sec)), thR = heatThresholds(inRange.map(e => Math.abs(e.net)));
  const score = e => (e.win + e.draw / 2) / e.games, dayAcc = k => { const a = acc.perDay.get(k); return a ? a.sum / a.n : null; };
  const cell = k => {
    const e = daily.get(k); if (!e) return null;
    if (M === 'games') return { cls: 'l' + heatLevel(e.games, thG) };
    if (M === 'time') return { cls: e.sec ? 'l' + heatLevel(e.sec, thT) : 'z' };
    if (M === 'results') { const s = score(e); return { cls: s === 0.5 ? 'z' : s > 0.5 ? 'p' + lvl4(s, 0.625, 0.75, 0.875) : 'n' + lvl4(1 - s, 0.625, 0.75, 0.875) }; }
    if (M === 'rating') return { cls: !e.rated || !e.net ? 'z' : (e.net > 0 ? 'p' : 'n') + heatLevel(Math.abs(e.net), thR) };
    if (M === 'acc') { const a = dayAcc(k); return a == null ? { cls: 'z' } : { cls: 'l' + (a >= 90 ? 4 : a >= 80 ? 3 : a >= 70 ? 2 : 1) }; }
    return null;
  };
  const tip = k => {
    const e = daily.get(k), when = dayKeyDate(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    if (!e) return `${when}: no games`;
    const a = dayAcc(k);
    return `${when}: ${e.games} game${e.games > 1 ? 's' : ''} · ${e.win}W ${e.draw}D ${e.loss}L` + (e.rated ? ` · rating ${sign(e.net)}` : '') + (e.sec ? ` · ${Math.round(e.sec / 60)} min` : '') + (a != null ? ` · accuracy ${a.toFixed(1)}` : '');
  };
  // the line under the calendar, for the chosen measure and period
  const G = inRange.reduce((t, e) => t + e.games, 0), st = dayStreaks(inRange.map(e => e.key), to);
  const good = inRange.filter(e => score(e) > 0.5).length, bad = inRange.filter(e => score(e) < 0.5).length;
  const net = inRange.reduce((t, e) => t + e.net, 0), bestR = inRange.reduce((a, e) => (!a || e.net > a.net ? e : a), null), worstR = inRange.reduce((a, e) => (!a || e.net < a.net ? e : a), null);
  const secT = inRange.reduce((t, e) => t + e.sec, 0), most = inRange.reduce((a, e) => (!a || e.games > a.games ? e : a), null);
  const dk = k => fmtDate(dayKeyDate(k).getTime());
  const sum = !inRange.length ? 'No games in this period.'
    : M === 'games' ? `<b>${G}</b> games on <b>${inRange.length}</b> days · longest streak ${st.longest.n} day${st.longest.n === 1 ? '' : 's'} · most in a day: ${most.games} (${dk(most.key)})`
    : M === 'results' ? `<b>${good}</b> good days (more wins than losses) · <b>${bad}</b> bad days · ${inRange.length - good - bad} even`
    : M === 'rating' ? `Net <b>${sign(net)}</b> over the period, all time controls together${bestR && bestR.net > 0 ? ` · best day ${sign(bestR.net)} (${dk(bestR.key)})` : ''}${worstR && worstR.net < 0 ? ` · worst day ${worstR.net} (${dk(worstR.key)})` : ''}`
    : M === 'time' ? `<b>${fmtDuration(secT)}</b> at the board · ${fmtDuration(secT / Math.max(1, inRange.filter(e => e.sec).length))} per day played`
    : (() => { const ks = [...acc.perDay.keys()].filter(k => k >= from && k <= to), b = ks.reduce((a, k) => (a == null || dayAcc(k) > dayAcc(a) ? k : a), null); return `Average accuracy per day: 90+ darkest, below 70 lightest · ${ks.length} days with reviewed games${b ? ` · best day ${dayAcc(b).toFixed(1)} (${dk(b)})` : ''}`; })();
  const periodTxt = cal.range === 'last' ? 'the last 12 months' : cal.range;
  host.innerHTML = `<div class="calbar"><div class="seg" role="group" aria-label="Measure">${metrics.map(([k, l]) => `<button data-m="${k}" class="${k === M ? 'on' : ''}" aria-pressed="${k === M}">${l}</button>`).join('')}</div>
      <label class="sm mute">Period <select id="funCalRange"><option value="last">Last 12 months</option>${years.map(y => `<option value="${y}"${y === cal.range ? ' selected' : ''}>${y}</option>`).join('')}</select></label>${CCV.calLoading ? `<span class="sm mute">${esc(CCV.calLoading)}</span>` : ''}</div>
    ${calendarHtml({ from, to, cell, label: `Calendar of ${periodTxt}: ${G} games on ${inRange.length} days. ${sum.replace(/<[^>]+>/g, '')}`, legend: M === 'results' || M === 'rating' ? 'diverge' : 'level', legendWords: M === 'rating' ? ['Lost rating', 'Gained'] : ['Bad day', 'Good day'] })}
    <p class="calsum">${sum}</p>`;
  host.querySelectorAll('.seg button').forEach(b => b.onclick = () => { cal.metric = b.dataset.m; renderFunCalendar(); });
  $('funCalRange').value = cal.range;
  $('funCalRange').onchange = e => { cal.range = e.target.value; renderFunCalendar(); };
  bindHeatTips(host, tip);
}
// load the months the calendar shows that the page's Period did not load (one at a time, redrawing as they come)
const CAL_FAILED = new Set();
async function ccLoadCalendarMonths(from, to) {
  if (!CCV.archives || CCV.loadTok || CCV.calTok) return;   // the page's own loading redraws the calendar when it is done
  const key = d => +d.slice(0, 4) * 100 + +d.slice(5, 7), a = key(from), b = key(to);
  const months = CCV.archives.filter(u => { const m = /\/(\d{4})\/(\d{2})$/.exec(u), k = m ? +m[1] * 100 + +m[2] : 0; return k >= a && k <= b && !CCV.months.has(u) && !CAL_FAILED.has(u); }).reverse();
  if (!months.length) return;
  const tok = CCV.calTok = {}, user = CCV.user;
  try {
    for (let k = 0; k < months.length; k++) {
      CCV.calLoading = `Loading ${months[k].split('/').slice(-2).join('-')} (${k + 1}/${months.length})…`; renderFunCalendar();
      let gs;
      try { gs = await ccClient.month(months[k]); } catch (e) { CAL_FAILED.add(months[k]); continue; }
      if (CCV.calTok !== tok || CCV.user !== user) return;
      const seen = new Set(CCV.games.map(g => g.url));
      CCV.games.push(...gs.filter(g => !seen.has(g.url)));
      CCV.months.add(months[k]);
    }
  } finally {
    if (CCV.calTok === tok) { CCV.calTok = null; CCV.calLoading = null; if (CCV.user === user) renderFunCalendar(); }
  }
}
// weekday × hour of the day (local time): how much you play, and how you score, at each hour of the week
function renderPunch(punch) {
  const host = $('funPunch'); if (!host) return;
  const days = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'], all = punch.flat(), th = heatThresholds(all.map(c => c.games));
  let top = null; punch.forEach((row, r) => row.forEach((c, h) => { if (!top || c.games > top.c.games) top = { c, r, h }; }));
  const hh = h => String(h).padStart(2, '0') + ':00';
  host.innerHTML = punchHtml({ cell: (r, h) => ({ cls: 'l' + heatLevel(punch[r][h].games, th) }), label: top ? `Weekday and hour of your games. Busiest: ${days[top.r]} at ${hh(top.h)} (${top.c.games} games).` : 'Weekday and hour' }) +
    (top && top.c.games ? `<p class="calsum">Busiest hour of the week: <b>${days[top.r]} ${hh(top.h)}–${hh((top.h + 1) % 24)}</b> (${top.c.games} games, ${Math.round(100 * (top.c.win + top.c.draw / 2) / top.c.games)}% score) · your time zone ${esc(tzLabel())}</p>` : '');
  bindHeatTips(host, k => { const [r, h] = k.split(':').map(Number), c = punch[r][h]; return `${days[r]} ${hh(h)}–${hh((h + 1) % 24)}: ${c.games ? `${c.games} game${c.games > 1 ? 's' : ''} · ${c.win}W ${c.draw}D ${c.loss}L · ${Math.round(100 * (c.win + c.draw / 2) / c.games)}% score` : 'no games'}`; });
}
/* Opponents by country. Game records have no country, so each opponent's profile is looked up once (one request at a
   time, cached for a month) and the table fills in while that runs. */
const ccCountryOf = new Map();
let ccCtyJob = null;
function renderCountries(gs) {
  const host = $('ccCountries'); if (!host) return;
  const s = ccCountryStats(gs, CCV.user, ccCountryOf), job = ccCtyJob && ccCtyJob.user === CCV.user ? ccCtyJob : null;
  const busy = job && job.running && s.pending.length, done = s.opponents - s.pending.length;
  const pc = v => Math.round(v * 100) + '%', top = s.rows.length ? s.rows[0].games : 1;
  const shown = CCV.ctyAll ? s.rows : s.rows.slice(0, 12);
  const status = busy ? `<span class="spin"></span> Looking up opponents’ countries… ${done} / ${s.opponents}`
    : job && job.err && s.pending.length ? `Could not look up ${s.pending.length} opponents (${esc(job.err)}). <button class="btn ghost xs" id="ccCtyRetry">Try again</button>` : '';
  const head = s.rows.length ? `<b>${s.rows.length}</b> ${s.rows.length === 1 ? 'country' : 'countries'} · ${s.known} games${s.none ? ` · ${s.none} vs players without a country` : ''}` : (busy ? '' : 'No opponent countries known.');
  const rows = shown.map(r => `<tr><td>${flagHtml(r.code, false)}${esc(countryName(r.code))}</td><td class="cbar"><i style="width:${(100 * r.games) / top}%"></i></td><td>${r.games}</td><td>${r.opponents}</td><td class="nowrap"><span class="res-w">${r.win}</span>/<span class="res-d">${r.draw}</span>/<span class="res-l">${r.loss}</span></td><td>${pc(r.score)}</td></tr>`);
  host.innerHTML = `<div class="sm mute" style="margin-bottom:6px">${head}${head && status ? ' · ' : ''}${status}</div>${rows.length ? `<table class="glist sm ctys"><thead><tr><th>Country</th><th class="cbar"></th><th>Games</th><th>Players</th><th>W/D/L</th><th>Score</th></tr></thead><tbody>${rows.join('')}</tbody></table>` : ''}${s.rows.length > 12 ? `<button class="btn ghost xs" id="ccCtyAll" style="margin-top:6px">${CCV.ctyAll ? 'Show fewer' : `Show all ${s.rows.length} countries`}</button>` : ''}`;
  const all = $('ccCtyAll'); if (all) all.onclick = () => { CCV.ctyAll = !CCV.ctyAll; renderCountries(gs); };
  const retry = $('ccCtyRetry'); if (retry) retry.onclick = () => { ccCtyJob = null; ccLoadCountries(gs); renderCountries(gs); };
}
async function ccLoadCountries(gs) {
  const user = CCV.user;
  if (ccCtyJob && ccCtyJob.user === user && (ccCtyJob.running || ccCtyJob.err)) { ccCtyJob.gs = gs; ccCtyJob.dirty = true; return; }
  const job = ccCtyJob = { user, gs, running: true, dirty: false, err: '' };
  let painted = 0;
  const paint = force => { if (ccCtyJob === job && CCV.user === user && (force || Date.now() - painted > 600)) { painted = Date.now(); renderCountries(job.gs); } };
  try {
    for (;;) {
      job.dirty = false;
      const todo = ccCountryStats(job.gs, user, ccCountryOf).pending;
      if (!todo.length) break;
      for (const u of todo) {
        if (ccCtyJob !== job || CCV.user !== user || S.view !== 'chesscom' || CCV.tab !== 'fun') return;
        if (job.dirty) break;
        if (ccCountryOf.has(u)) continue;
        try { ccCountryOf.set(u, await ccClient.country(u)); }
        catch (e) { if ([400, 404, 410].includes(e.status)) ccCountryOf.set(u, null); else { job.err = e.message; return; } }
        paint();
      }
    }
  } finally { job.running = false; paint(true); }
}
