/* Chess.com page: username search, profile overview and statistics, charts from the monthly game archives,
   opponents (search + their own statistics), recent games and batch analysis. Uses only the official public API
   (api.chess.com/pub); responses are validated and cached in IndexedDB, requests are serialised and back off on 429. */
const CCV = { user: '', profile: null, stats: null, archives: null, games: [], months: new Set(), range: '3', classes: new Set(CC_CLASSES), opp: '', oppQ: '', results: {}, stack: [], loading: null, batch: null, err: '' };
const ccClient = makeCcClient({ cache: { getHttp: u => Store.getHttp(u), putHttp: (u, d) => Store.putHttp(u, d) } });
const CC_COLORS = { rapid: '#81b64c', blitz: '#f7c631', bullet: '#ffa459', daily: '#4fa3ff' };
const ccDate = s => (s ? fmtDate(s * 1000) : '–');

function renderCcPage() {
  const body = $('ccBody');
  if (CCV.loadingProfile) { body.innerHTML = `<div class="empty"><span class="spin"></span> Loading ${esc(CCV.loadingProfile)}…</div>`; return; }
  if (CCV.err) { body.innerHTML = `<div class="empty"><b>${esc(CCV.err)}</b>${CCV.errExtra || ''}</div>`; bindCcExtra(body); return; }
  if (!CCV.profile) {
    body.innerHTML = `<div class="empty big"><div class="emoji">♞</div><b>Look up any Chess.com player</b><p>Enter a username above to see their ratings, rating history, results and recent games. Only public data from Chess.com’s official API is used — no login or password.</p>${SET.ccUser ? `<button class="btn" id="ccMine">Open my profile (${esc(SET.ccUser)})</button>` : '<p class="mute sm">Tip: set your own username in Settings → General to open it with one click.</p>'}</div>`;
    const b = $('ccMine'); if (b) b.onclick = () => ccOpen(SET.ccUser);
    return;
  }
  const p = CCV.profile, st = CCV.stats;
  const back = '';
  const facts = [p.name && esc(p.name), p.country && `Country ${esc(p.country)}`, p.followers != null && `${p.followers} followers`, p.joined && `Joined ${ccDate(p.joined)}`, p.league && `${esc(p.league)} league`, p.status && p.status !== 'basic' && esc(p.status)].filter(Boolean);
  const card = c => {
    const s = st && st[c];
    if (!s) return `<div class="rcard"><div class="rc-h" style="color:${CC_COLORS[c]}">${c[0].toUpperCase() + c.slice(1)}</div><div class="rc-v na" title="Chess.com has no ${c} statistics for this player">No data</div><div class="sm mute">No rated ${c} games</div></div>`;
    const tot = (s.win || 0) + (s.loss || 0) + (s.draw || 0);
    return `<div class="rcard"><div class="rc-h" style="color:${CC_COLORS[c]}">${c[0].toUpperCase() + c.slice(1)}</div><div class="rc-v">${s.current != null ? s.current : '–'}</div>
      <div class="sm">Best <b>${s.best != null ? s.best : '–'}</b>${s.bestDate ? ` <span class="mute">(${ccDate(s.bestDate)})</span>` : ''}</div>
      <div class="sm">${tot} games · <span class="res-w">${s.win ?? '–'}W</span> <span class="res-l">${s.loss ?? '–'}L</span> <span class="res-d">${s.draw ?? '–'}D</span>${tot ? ` · ${Math.round((100 * (s.win || 0)) / tot)}% wins` : ''}</div></div>`;
  };
  const extra = st ? [st.tactics != null && `Puzzles best ${st.tactics}`, st.puzzleRush != null && `Puzzle Rush best ${st.puzzleRush}`, st.fide && `FIDE ${st.fide}`].filter(Boolean) : [];
  const isMe = SET.ccUser && SET.ccUser.toLowerCase() === p.username.toLowerCase();
  body.innerHTML = `${back}<div class="pcard">${p.avatar ? `<img src="${esc(p.avatar)}" alt="" class="avatar" referrerpolicy="no-referrer" onerror="this.remove()">` : '<div class="avatar ph">♟</div>'}
    <div><div class="pname">${p.title ? `<span class="ptitle">${esc(p.title)}</span>` : ''}${esc(p.username)}${p.verified ? ' <span title="Verified">✔</span>' : ''}${p.streamer ? ' <span class="chip">streamer</span>' : ''}</div>
    <div class="sm mute">${facts.join(' · ')}</div>${p.lastOnline ? `<div class="sm" title="Shown in your computer's time zone (${esc(Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time')})"><b>Last online</b> ${esc(fmtStampLocal(p.lastOnline * 1000))} <span class="mute">· ${esc(agoText(p.lastOnline * 1000))} · ${esc(tzLabel())}</span></div>` : ''}${extra.length ? `<div class="sm">${extra.join(' · ')}</div>` : ''}
    <div class="row tight">${p.url ? `<a class="btn ghost xs" href="${esc(p.url)}" target="_blank" rel="noreferrer">Open on Chess.com ↗</a>` : ''}${isMe ? '<span class="chip">your profile</span>' : `<button class="btn ghost xs" id="ccSetMe" title="Use this as your Chess.com username in the app">This is me</button>`}<button class="btn ghost xs" id="ccRefresh" title="Fetch fresh data from Chess.com">↻ Refresh</button></div></div></div>
    <div class="rcards">${CC_CLASSES.map(card).join('')}</div>
    <div class="ccctl"><label>Period <select id="ccRange">${[['1', 'Last month'], ['3', 'Last 3 months'], ['6', 'Last 6 months'], ['12', 'Last 12 months'], ['all', 'All time']].map(([v, l]) => `<option value="${v}"${v === CCV.range ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <span class="chips">${CC_CLASSES.map(c => `<label class="chipchk"><input type="checkbox" data-cls="${c}" ${CCV.classes.has(c) ? 'checked' : ''}><i style="background:${CC_COLORS[c]}"></i>${c}</label>`).join('')}</span>
      ${CCV.opp ? `<span class="chip">vs ${esc(CCV.opp)} <button class="x" id="ccOppClr" title="Show all opponents">✕</button></span>` : ''}<span id="ccLoadMsg" class="sm mute"></span></div>
    <div id="ccStats"></div>`;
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
function renderCcStats() {
  const host = $('ccStats'); if (!host) return;
  const msg = $('ccLoadMsg');
  if (CCV.loading) { msg.innerHTML = `<span class="spin"></span> ${esc(CCV.loading)} <button class="btn ghost xs" id="ccStop">Stop</button>`; $('ccStop').onclick = () => { if (CCV.loadTok) CCV.loadTok.stop = true; }; }
  else msg.textContent = CCV.archives ? `${CCV.games.length} games loaded from ${CCV.months.size} of ${CCV.archives.length} monthly archives.` : '';
  if (!CCV.archives && !CCV.loading) { host.innerHTML = ''; return; }
  const gs = ccFilterNow(), rec = ccRecord(gs, CCV.user);
  if (!gs.length) { host.innerHTML = `<div class="empty sm">${CCV.loading ? 'Loading games…' : 'No games in this period for the selected time controls.'}</div>`; return; }
  const pct = v => (v == null ? '–' : v.toFixed(1) + '%');
  const seg = (id, cur, opts) => `<span class="seg" id="${id}">${opts.map(([v, l, t]) => `<button data-v="${v}" class="${v === cur ? 'on' : ''}" title="${esc(t || '')}">${l}</button>`).join('')}</span>`;
  const accN = gs.filter(g => { const o = ccOutcome(g, CCV.user); return (g.accuracies && g.accuracies[o.side] != null) || CCV.results[g.url]; }).length;
  host.innerHTML = `<div class="stats">
      <div class="stat"><div class="k">Games</div><div class="v">${rec.games}</div><div class="s">${gs.length !== CCV.games.length ? 'in this selection' : 'loaded'}</div></div>
      <div class="stat"><div class="k">Score</div><div class="v">${rec.games ? (((rec.win + rec.draw / 2) / rec.games) * 100).toFixed(1) + '%' : '–'}</div><div class="s"><span class="res-w">${rec.win}</span> / <span class="res-d">${rec.draw}</span> / <span class="res-l">${rec.loss}</span></div></div>
      <div class="stat"><div class="k">As White</div><div class="v">${rec.white.win + rec.white.draw + rec.white.loss}</div><div class="s">${rec.white.win}W ${rec.white.draw}D ${rec.white.loss}L</div></div>
      <div class="stat"><div class="k">As Black</div><div class="v">${rec.black.win + rec.black.draw + rec.black.loss}</div><div class="s">${rec.black.win}W ${rec.black.draw}D ${rec.black.loss}L</div></div>
      <div class="stat"><div class="k">With accuracy</div><div class="v">${accN}</div><div class="s">reviewed on Chess.com or here</div></div>
    </div>
    <div class="panel"><div class="panelhd">Rating history<span class="sp"></span><span class="mute sm">rating after the last game of each day</span></div>
      <div class="body"><div id="chRating" class="chartbox"></div><p class="note" style="margin-top:4px">One point per day: the rating after that day’s last game. Chess.com has no rating-history endpoint, so this is built from the loaded games.</p></div></div>
    <div class="grid2">
      <div class="panel"><div class="panelhd">Accuracy<span class="sp"></span><span class="mute sm">daily average</span></div>
        <div class="body"><div id="chAcc" class="chartbox"></div><p class="note" style="margin-top:4px">Chess.com’s figure appears for games reviewed on Chess.com; “This app” for games analysed here (Analyse games below).</p></div></div>
      <div class="panel"><div class="panelhd">Results per month</div><div class="body"><div id="chPeriod" class="chartbox"></div>
        <div class="sect" style="margin-top:8px">How games ended</div><div class="sm">${Object.entries(rec.how).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => { const [r, h] = k.split(':'); return `<span class="chip ${r === 'win' ? 'okc' : r === 'loss' ? 'bad' : ''}">${r} by ${esc(h)} · ${v}</span>`; }).join(' ')}</div></div></div>
    </div>
    <div class="panel"><div class="panelhd">Fun statistics<span class="sp"></span><span class="mute sm">from the ${gs.length} games in this selection · your local time</span></div><div class="body" id="ccFun"></div></div>
    <div class="grid2">
      <div class="panel"><div class="panelhd">Opponents</div><div class="body"><input type="text" id="ccOppQ" placeholder="Search opponents in these games…" value="${esc(CCV.oppQ)}"><div id="ccOppList"></div></div></div>
      <div class="panel"><div class="panelhd">Analyse games</div><div class="body"><p class="sm" style="margin-top:0">Review the latest games of this selection (depth ${Math.min(SET.depth, 12)}). Results go to your Library. Games that Chess.com has reviewed can also be added to the Accuracy lab as reference games.</p>
        <div class="row"><select id="ccBatchN" style="width:auto">${[5, 10, 25, 50].map(n => `<option${n === 10 ? ' selected' : ''}>${n}</option>`).join('')}</select><button class="btn sm" id="ccBatch">${CCV.batch ? 'Stop' : 'Analyse latest games'}</button><button class="btn ghost sm" id="ccToLab" title="Add the games in this selection that have Chess.com accuracies to the Accuracy lab">Add reviewed games to Accuracy lab</button></div>
        <div class="prog" id="ccProg" ${CCV.batch ? '' : 'hidden'}><i style="width:${CCV.batch ? CCV.batch.frac * 100 : 0}%"></i></div><div class="sm mute" id="ccBatchMsg">${CCV.batch ? esc(CCV.batch.msg) : ''}</div></div></div>
    </div>
    <div class="panel flush"><div class="panelhd">Games${CCV.opp ? ' vs ' + esc(CCV.opp) : ''} <span class="mute">(${gs.length})</span></div><div class="body" id="ccGames"></div></div>`;
  drawCcCharts(gs); renderFunStats(gs);
  $('ccToLab').onclick = () => calAddFromChesscom(gs);
  const oppList = () => {
    const ops = ccOpponents(ccFilter(CCV.games, CCV.user, { classes: CCV.classes, from: CCV.range === 'all' ? null : Date.now() - +CCV.range * 30.44 * 864e5 }), CCV.user, CCV.oppQ).slice(0, 12);
    $('ccOppList').innerHTML = ops.length ? `<table class="glist sm">${ops.map(o => `<tr><td><b>${esc(o.username)}</b> <span class="mute">${o.lastRating ?? ''}</span></td><td class="nowrap">${o.games} · <span class="res-w">${o.win}</span>/<span class="res-d">${o.draw}</span>/<span class="res-l">${o.loss}</span></td>
      <td class="nowrap"><button class="btn ghost xs" data-ovs="${esc(o.username)}" title="Show only games against ${esc(o.username)}">Games</button> <button class="btn ghost xs" data-oprof="${esc(o.username)}" title="Open ${esc(o.username)}'s statistics">Profile</button></td></tr>`).join('')}</table>` : `<div class="empty sm">${CCV.oppQ ? 'No opponent in these games matches “' + esc(CCV.oppQ) + '”.' : 'No opponents.'}</div>`;
    $('ccOppList').querySelectorAll('[data-ovs]').forEach(b => b.onclick = () => { CCV.opp = b.dataset.ovs; renderCcPage(); });
    $('ccOppList').querySelectorAll('[data-oprof]').forEach(b => b.onclick = () => ccOpen(b.dataset.oprof));
  };
  oppList();
  $('ccOppQ').oninput = e => { CCV.oppQ = e.target.value; oppList(); };
  $('ccBatch').onclick = () => (CCV.batch ? (CCV.batch.sig.stop = true, ENGINE && ENGINE.cancel && ENGINE.cancel(CCV.batch.sig)) : ccBatch(+$('ccBatchN').value));
  renderCcGames(gs);
}
/* Charts of the Chess.com page. Rating: daily = last rating of each day (all games of the day kept in the tooltip),
   per game = every game at its end time. Accuracy: daily mean or per game; Chess.com's own accuracy and this app's. */
function drawCcCharts(gs) {
  const user = CCV.user, cls = CC_CLASSES.filter(c => CCV.classes.has(c));
  const recs = gs.map(g => ({ g, o: ccOutcome(g, user) })).filter(x => x.o);
  const ratingSeries = cls.map(c => {
    const pts = recs.filter(x => x.g.time_class === c && x.o.rating != null && (x.g.rules || 'chess') === 'chess').map(x => ({ t: x.g.end_time * 1000, y: x.o.rating, res: x.o.res, opp: x.o.opp, oppR: x.o.oppRating }));
    const data = dailySeries(pts, 'last');
    return { name: c[0].toUpperCase() + c.slice(1), color: CC_COLORS[c], points: data };
  }).filter(s => s.points.length);
  const resTxt = p => `${p.res === 'win' ? 'won' : p.res === 'loss' ? 'lost' : 'drew'} vs ${p.opp}${p.oppR ? ' (' + p.oppR + ')' : ''}`;
  timeChart($('chRating'), { series: ratingSeries, daily: true, h: 250, empty: 'No rated games in this selection.', yFmt: v => Math.round(v),
    tip: (p, s) => [`${s.name}: ${p.y}`] });
  const accPts = (getter) => recs.map(x => ({ t: x.g.end_time * 1000, y: getter(x), opp: x.o.opp, res: x.o.res })).filter(p => p.y != null);
  const accSeries = [
    { name: 'Chess.com', color: '#86b54f', points: accPts(x => (x.g.accuracies && x.g.accuracies[x.o.side] != null ? x.g.accuracies[x.o.side] : null)) },
    { name: 'This app', color: '#d4a24c', points: accPts(x => (CCV.results[x.g.url] ? CCV.results[x.g.url].acc : null)) },
  ].map(s => ({ ...s, points: dailySeries(s.points, 'mean') })).filter(s => s.points.length);
  timeChart($('chAcc'), { series: accSeries, daily: true, h: 220, yHardMax: 100, empty: 'No accuracies yet: open games in Chess.com’s Game Review, or analyse games here.', yFmt: v => Math.round(v),
    tip: (p, s) => [`${s.name}: ${p.y.toFixed(1)}`], legend: true });
  const per = ccByPeriod(gs, user);
  barChart($('chPeriod'), { labels: per.map(e => { const [y, m] = e.period.split('-'); return `${MONTHS[+m - 1]} ${y.slice(2)}`; }), h: 200,
    stacks: [{ name: 'Wins', color: '#86b54f', values: per.map(e => e.win) }, { name: 'Draws', color: '#9a988f', values: per.map(e => e.draw) }, { name: 'Losses', color: '#d9594c', values: per.map(e => e.loss) }],
    tipTitle: i => `${per[i].period} · ${per[i].games} games · ${(((per[i].win + per[i].draw / 2) / per[i].games) * 100).toFixed(0)}% score` });
}
function renderCcGames(gs, limit = 40) {
  const list = [...gs].sort((a, b) => b.end_time - a.end_time), host = $('ccGames');
  host.innerHTML = `<table class="glist"><thead><tr><th>Date</th><th>Type</th><th>Opponent</th><th>Result</th><th>Rating</th><th title="Accuracy from this app's analysis (Chess.com's own value in brackets when available)">Accuracy</th><th></th></tr></thead><tbody>${list.slice(0, limit).map(g => {
    const o = ccOutcome(g, CCV.user), r = CCV.results[g.url], cc = g.accuracies && g.accuracies[o.side] != null ? g.accuracies[o.side].toFixed(1) : '';
    return `<tr><td class="nowrap">${fmtDate(g.end_time * 1000)}</td><td>${esc(g.time_class)}${g.rated === false ? ' <span class="mute">unrated</span>' : ''}</td>
      <td>${o.side === 'white' ? '⬜' : '⬛'} <button class="link" data-oprof="${esc(o.opp)}" title="Open ${esc(o.opp)}'s statistics">${esc(o.opp)}</button> <span class="mute">${o.oppRating ?? ''}</span></td>
      <td class="res-${o.res[0]}" title="${esc(o.how)}">${o.res === 'win' ? 'Won' : o.res === 'draw' ? 'Draw' : 'Lost'} <span class="mute sm">${esc(o.how)}</span></td><td>${o.rating ?? '–'}</td>
      <td>${r ? r.acc.toFixed(1) + '%' : '–'}${cc ? ` <span class="mute sm">(${cc})</span>` : ''}</td>
      <td>${g.pgn ? `<button class="btn ghost xs" data-rev="${esc(g.url)}">Review</button>` : ''}</td></tr>`;
  }).join('')}</tbody></table>${list.length > limit ? `<button class="btn ghost sm" id="ccMoreGames">Show more (${list.length - limit} left)</button>` : ''}`;
  host.querySelectorAll('[data-rev]').forEach(b => b.onclick = () => { const g = CCV.games.find(x => x.url === b.dataset.rev); openGame(g.pgn, { flip: ccOutcome(g, CCV.user).side === 'black' }); });
  host.querySelectorAll('[data-oprof]').forEach(b => b.onclick = () => ccOpen(b.dataset.oprof));
  const more = $('ccMoreGames'); if (more) more.onclick = () => renderCcGames(gs, limit + 60);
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
async function ccOpen(user, o = {}) {
  const prev = CCV.profile ? CCV.profile.username : null;
  const prevState = prev ? { ...CCV } : null;
  CCV.loadingProfile = user; CCV.err = ''; renderCcPage();
  try {
    const [profile, stats] = await Promise.all([ccClient.profile(user, { force: !!o.force }), ccClient.stats(user, { force: !!o.force }).catch(e => (e.status === 404 ? null : Promise.reject(e)))]);
    if (prev && !o.noPush && S.view === 'chesscom' && prev.toLowerCase() !== profile.username.toLowerCase()) navPush();
    if (!prev || prev.toLowerCase() !== profile.username.toLowerCase()) Object.assign(CCV, { games: [], months: new Set(), archives: null, opp: '', oppQ: '', results: {} });
    Object.assign(CCV, { user: profile.username.toLowerCase(), profile, stats, loadingProfile: null });
    $('ccQ').value = profile.username;
    renderCcPage();
    ccLoadGames({ force: !!o.force });
  } catch (e) {
    CCV.loadingProfile = null;
    if (prevState) Object.assign(CCV, { profile: prevState.profile });
    CCV.err = e.status === 404 ? `No Chess.com player named “${user}” was found.` : e.message;
    CCV.errExtra = (o.knownHtml || '') + (CCV.profile ? '<p><button class="btn ghost sm" id="ccErrBack">← Back</button></p>' : '');
    renderCcPage();
  }
}
async function ccLoadGames(o = {}) {
  if (!CCV.profile) return;
  if (CCV.loadTok) CCV.loadTok.stop = true;
  const tok = CCV.loadTok = { stop: false }, user = CCV.user;
  try {
    CCV.loading = 'Loading game archives…'; renderCcStats();
    if (!CCV.archives || o.force) CCV.archives = await ccClient.archives(user, { force: !!o.force });
    const from = CCV.range === 'all' ? null : Date.now() - +CCV.range * 30.44 * 864e5;
    const months = ccMonthsInRange(CCV.archives, from).slice().reverse().filter(m => o.force || !CCV.months.has(m));
    for (let k = 0; k < months.length; k++) {
      if (tok.stop || CCV.user !== user) break;
      CCV.loading = `Loading ${months[k].split('/').slice(-2).join('-')} (${k + 1}/${months.length})…`; renderCcStats();
      const gs = await ccClient.month(months[k], { force: !!o.force });
      const seen = new Set(CCV.games.map(g => g.url));
      CCV.games.push(...gs.filter(g => !seen.has(g.url)));
      CCV.months.add(months[k]);
    }
  } catch (e) { if (CCV.user === user) toast('Could not load games: ' + e.message, 'err', 7000); }
  if (CCV.loadTok === tok) { CCV.loading = null; CCV.loadTok = null; }
  if (CCV.user === user && S.view === 'chesscom') renderCcStats();
}
async function ccBatch(n) {
  const list = [...ccFilterNow()].sort((a, b) => b.end_time - a.end_time).filter(g => g.pgn && !CCV.results[g.url]).slice(0, n);
  if (!list.length) { toast('All games in this selection are already analysed.'); return; }
  const sig = { stop: false }, cfg = { ...analysisCfg(), depth: Math.min(SET.depth, 12), deep: false };
  CCV.batch = { sig, frac: 0, msg: 'Starting the engine…' }; renderCcStats();
  const upd = () => { const p = $('ccProg'), m = $('ccBatchMsg'); if (p) { p.hidden = false; p.firstElementChild.style.width = CCV.batch.frac * 100 + '%'; } if (m) m.textContent = CCV.batch.msg; };
  let done = 0;
  try {
    const eng = await getEngine(), key = analysisConfigKey(eng, cfg);
    for (let i = 0; i < list.length && !sig.stop; i++) {
      const g = list[i], game = parsePgn(g.pgn), side = ccOutcome(g, CCV.user).side === 'white' ? 'w' : 'b';
      if (!game.plies.length) continue;
      const id = gameIdentity(game).id, saved = await Store.getReview(id + '|' + key).catch(() => null);
      let res = saved && saved.data && saved.data.version === ANALYSIS_VERSION ? saved.data : null;
      if (!res) {
        res = await analyseGame(game, eng, cfg, { signal: sig, store: EvalStore, onProgress: p => { CCV.batch.frac = (i + p.frac) / list.length; CCV.batch.msg = `Game ${i + 1}/${list.length}: ${p.label}`; upd(); } });
        await Store.saveAnalysis(g.pgn, game, res, key).catch(e => toast('Could not save: ' + e.message, 'err'));
      }
      if (res.accuracy[side] != null) CCV.results[g.url] = { acc: res.accuracy[side] };
      done++;
      CCV.batch.frac = (i + 1) / list.length; CCV.batch.msg = `Analysed ${done}/${list.length}`; upd();
    }
  } catch (e) { if (e.name !== 'AbortError') toast('Batch analysis failed: ' + e.message, 'err'); }
  CCV.batch = null;
  toast(`Batch finished: ${done} game${done === 1 ? '' : 's'} analysed and added to your collection.`, 'ok');
  if (S.view === 'chesscom') renderCcStats();
}

/* ---------- fun statistics ---------- */
const fmtStampLocal = ms => new Date(ms).toLocaleString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const tzLabel = () => { try { const p = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(new Date()).find(x => x.type === 'timeZoneName'); return p ? p.value : ''; } catch (e) { return ''; } };
function agoText(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 90) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago';
  if (s < 86400 * 60) return Math.round(s / 86400) + ' days ago'; return Math.round(s / 86400 / 30.4) + ' months ago';
}
function renderFunStats(gs) {
  const host = $('ccFun'); if (!host) return;
  const f = ccFunStats(gs, CCV.user);
  if (!f) { host.innerHTML = '<div class="empty sm">No games to look at yet.</div>'; return; }
  const pc = v => (v == null ? '–' : Math.round(v * 100) + '%');
  const d = ms => fmtDate(ms), hour = h => `${String(h).padStart(2, '0')}:00`;
  const card = (k, v, s, tip) => `<div class="fun"${tip ? ` title="${esc(tip)}"` : ''}><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s || ''}</div></div>`;
  const st = f.streaks, fin = f.finishes, cards = [];
  cards.push(card('Longest win streak', st.win.n || '–', st.win.n ? `${d(st.win.from)} – ${d(st.win.to)}` : ''));
  cards.push(card('Longest losing streak', st.loss.n || '–', st.loss.n ? `${d(st.loss.from)} – ${d(st.loss.to)}` : ''));
  cards.push(card('Longest unbeaten run', st.unbeaten.n || '–', st.unbeaten.n ? 'wins and draws' : ''));
  cards.push(card('Right now', st.current.n ? `${st.current.n} ${st.current.type === 'win' ? 'win' : st.current.type === 'loss' ? 'loss' : 'draw'}${st.current.n > 1 ? (st.current.type === 'loss' ? 'es' : 's') : ''}` : '–', 'in a row'));
  if (f.time.timedGames) cards.push(card('Time at the board', fmtDuration(f.time.total), `${f.time.timedGames} timed games · avg ${fmtDuration(f.time.avg)}`));
  if (f.time.longest) cards.push(card('Longest game', fmtDuration(f.time.longest.sec), `vs ${esc(f.time.longest.opp)} · ${d(f.time.longest.t)}`));
  if (f.moves.avg) cards.push(card('Average game', `${f.moves.avg.toFixed(0)} moves`, f.moves.longest ? `longest ${f.moves.longest.n} moves vs ${esc(f.moves.longest.opp)}` : ''));
  if (f.moves.shortestWin) cards.push(card('Fastest win', `${f.moves.shortestWin.n} moves`, `vs ${esc(f.moves.shortestWin.opp)} · ${esc(f.moves.shortestWin.how)}`));
  if (f.bestHour) cards.push(card('Luckiest hour', hour(f.bestHour.i), `${pc(f.bestHour.score)} score in ${f.bestHour.games} games`, 'Hour of the day in your time zone (at least a few games)'));
  if (f.worstHour && f.worstHour.i !== (f.bestHour || {}).i) cards.push(card('Toughest hour', hour(f.worstHour.i), `${pc(f.worstHour.score)} score in ${f.worstHour.games} games`));
  if (f.busiestDay) cards.push(card('Favourite weekday', WEEKDAYS[f.busiestDay.i], `${f.busiestDay.games} games${f.bestDay ? ` · best on ${WEEKDAYS[f.bestDay.i]}s (${pc(f.bestDay.score)})` : ''}`));
  cards.push(card('Night owl score', pc(f.nightShare), 'of games started between 00:00 and 05:00'));
  cards.push(card('Busiest day', f.busiestDate.games + ' games', `${esc(d(new Date(...f.busiestDate.day.split('-').map((x, i) => (i === 1 ? +x - 1 : +x))).getTime()))} · ${f.activeDays} active days`));
  if (f.topBeaten) cards.push(card('Highest-rated win', f.topBeaten.rating, `vs ${esc(f.topBeaten.opp)} · ${d(f.topBeaten.t)}`));
  if (f.upset) cards.push(card('Biggest upset', `+${f.upset.gap}`, `beat ${esc(f.upset.opp)} (${f.upset.oppRating}) as ${f.upset.mine}`));
  if (f.bestDayGain) cards.push(card('Best rating day', `+${f.bestDayGain.net}`, `${esc(f.bestDayGain.day)} · ${f.bestDayGain.cls}`));
  if (f.worstDayLoss) cards.push(card('Roughest rating day', `${f.worstDayLoss.net}`, `${esc(f.worstDayLoss.day)} · ${f.worstDayLoss.cls}`));
  Object.entries(f.peak).forEach(([c, p]) => cards.push(card(`Peak ${c}`, p.rating, d(p.t))));
  if (f.favouriteOpponent && f.favouriteOpponent.games > 1) cards.push(card('Most played opponent', esc(f.favouriteOpponent.name), `${f.favouriteOpponent.games} games · ${f.favouriteOpponent.win}W ${f.favouriteOpponent.draw}D ${f.favouriteOpponent.loss}L`));
  if (f.nemesis) cards.push(card('Nemesis', esc(f.nemesis.name), `${f.nemesis.win}W ${f.nemesis.draw}D ${f.nemesis.loss}L`));
  if (f.victim) cards.push(card('Favourite victim', esc(f.victim.name), `${f.victim.win}W ${f.victim.draw}D ${f.victim.loss}L`));
  cards.push(card('Checkmates', `${fin.matesGiven} given · ${fin.matesTaken} taken`, `${fin.flaggedThem} opponents flagged · you flagged ${fin.flaggedMe}`));
  cards.push(card('Resignations', `${fin.resignedThem} won · ${fin.resignedMe} lost`, fin.stalemates ? `${fin.stalemates} stalemates` : ''));
  cards.push(card('White vs Black', `${pc(f.colour.white)} / ${pc(f.colour.black)}`, `score with White (${f.colour.whiteGames}) and Black (${f.colour.blackGames})`));
  const ops = f.openings.length ? `<div class="sect">Most played openings</div><table class="glist sm"><tbody>${f.openings.map(o => `<tr><td>${o.side === 'white' ? '⬜' : '⬛'} ${esc(o.name)}</td><td class="nowrap">${o.games} games</td><td class="nowrap"><span class="res-w">${o.win}</span>/<span class="res-d">${o.draw}</span>/<span class="res-l">${o.loss}</span></td><td>${pc(o.score)}</td></tr>`).join('')}</tbody></table>` : '';
  host.innerHTML = `<div class="funs">${cards.join('')}</div>
    <div class="grid2" style="margin-top:12px"><div><div class="sect" style="margin-top:0">Games by hour of the day</div><div id="funHours" class="chartbox"></div></div><div><div class="sect" style="margin-top:0">Games by weekday</div><div id="funDays" class="chartbox"></div></div></div>${ops}`;
  const stack = arr => [{ name: 'Wins', color: '#86b54f', values: arr.map(e => e.win) }, { name: 'Draws', color: '#9a988f', values: arr.map(e => e.draw) }, { name: 'Losses', color: '#d9594c', values: arr.map(e => e.loss) }];
  barChart($('funHours'), { labels: f.hours.map((_, i) => String(i).padStart(2, '0')), stacks: stack(f.hours), h: 170, tipTitle: i => `${hour(i)}–${String((i + 1) % 24).padStart(2, '0')}:00` });
  barChart($('funDays'), { labels: WEEKDAYS.map(x => x.slice(0, 3)), stacks: stack(f.weekdays), h: 170, tipTitle: i => WEEKDAYS[i] });
}
