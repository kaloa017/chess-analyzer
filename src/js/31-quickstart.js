/* ---------- quick start: the Review page before a game is open ----------
   One click to a review: your latest Chess.com games, recently analysed games from the Library, and a box to paste a
   PGN. Pasting a PGN anywhere on the Review page (Ctrl+V) also opens it. */
const QS = { cc: null, ccUser: null, ccErr: '', loading: null };

/* Where the quick start lives: in the analysis panel, except on phones before a game is open, where it moves above
   the empty board (#qsTop, first in the board column, so it is also first for keyboard focus). The element is moved,
   not re-rendered, so text typed into the PGN box survives a resize. */
function placeQuickStart() {
  const top = $('qsTop'), panel = $('panel'); if (!top || !panel) return;
  const q = document.querySelector('.qs'), noGame = !S.game || !S.game.plies.length;
  if (!q || !noGame) { top.textContent = ''; top.hidden = true; return; }
  const phone = document.documentElement.dataset.w === 'phone';
  if (phone && q.parentElement !== top) { top.appendChild(q); panel.innerHTML = '<div class="empty sm">Open a game above the board.</div>'; }
  else if (!phone && q.parentElement !== panel && S.tab !== 'how') { panel.textContent = ''; panel.appendChild(q); }
  top.hidden = !(phone && q.parentElement === top);
}
function renderQuickStart(host) {
  document.querySelectorAll('.qs').forEach(q => q.remove());
  host.innerHTML = `<div class="qs" data-u="${esc(SET.ccUser || '')}">
    <div id="qsEng"></div>
    <div class="qs-sec"><div class="qs-h">Analyse a game</div>
      <textarea id="qsPgn" rows="3" placeholder="Paste a PGN or a Lichess game link (or press Ctrl+V anywhere on this page)" aria-label="PGN"></textarea>
      <div class="row tight"><button class="btn sm" id="qsGo">Analyse</button><button class="btn ghost sm" id="qsMore" title="Open a .pgn file or several games">Open file…</button></div></div>
    <div class="qs-sec"><div class="qs-h">Your latest Chess.com games<span class="sp"></span>${SET.ccUser ? `<button class="link sm" id="qsAll">All games ›</button>` : ''}</div><div id="qsCc"></div></div>
    <div class="qs-sec"><div class="qs-h">Recently analysed<span class="sp"></span><button class="link sm" id="qsLibAll">Library ›</button></div><div id="qsLib"><div class="sm mute">Loading…</div></div></div>
  </div>`;
  $('qsGo').onclick = () => { const t = $('qsPgn').value.trim(); if (!t) { $('qsPgn').focus(); return; } quickOpenText(t); };
  $('qsPgn').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('qsGo').click(); };
  // straight to the file picker (the input lives in the import dialog; it opens only for a chooser or an error)
  $('qsMore').onclick = () => { $('pgnMsg').textContent = ''; $('pgnChoose').innerHTML = ''; $('pgnFile').click(); };
  if ($('qsAll')) $('qsAll').onclick = () => {
    const user = SET.ccUser.toLowerCase();
    CCV.tab = 'games'; CCV.opp = '';
    showView('chesscom');
    if ((CCV.loadingProfile || CCV.user).toLowerCase() !== user || CCV.err) ccOpen(user, { noPush: true });
  };
  $('qsLibAll').onclick = () => showView('collection');
  qsRenderCc(); qsRenderLib(); qsRenderEngineOffer();
  placeQuickStart();
}
// desktop app without the native engine yet: offer the one-time download (until "Not now")
async function qsRenderEngineOffer() {
  if (!hasNativeBridge() || SET.nativeOffer === false || SET.engine === 'basic') return;
  const i = await nativeInfo(), host = $('qsEng');
  if (!host || i.available || !i.installable) { if (host) host.innerHTML = ''; return; }
  host.innerHTML = `<div class="qs-offer"><div><b>Stronger engine for the desktop app</b><div class="sm mute">Official Stockfish on all your CPU cores: deeper, more reliable reviews. One-time download of about 80 MB.</div><div class="sm" id="qsEngDl">${esc(nativeDlText(NATIVE_DL))}</div></div>
    <div class="row tight"><button class="btn sm" id="qsEngGo"${NATIVE_DL && NATIVE_DL.busy ? ' disabled' : ''}>Download</button><button class="btn ghost sm" id="qsEngNo">Not now</button></div></div>`;
  $('qsEngNo').onclick = () => { SET.nativeOffer = false; saveSettings(SET); host.innerHTML = ''; };
  $('qsEngGo').onclick = async () => {
    $('qsEngGo').disabled = true;
    const r = await installNativeEngine(() => { const t = $('qsEngDl'); if (t) t.textContent = nativeDlText(NATIVE_DL); });
    if (r && r.ok) { if (!SET.engineChosen || SET.engine === 'native') resetEngine(); toast(`${r.name} is installed. New analyses will use it.`, 'ok', 6000); if ($('qsEng')) $('qsEng').innerHTML = ''; }
    else { if ($('qsEngGo')) $('qsEngGo').disabled = false; if ($('qsEngDl')) $('qsEngDl').textContent = nativeDlText(NATIVE_DL); }
  };
}
// a PGN (one game opens directly, several go to the chooser in the import dialog)
function quickOpenText(t) {
  if (LICHESS_RX.test(t)) { importLichess(t); return true; }
  const games = splitPgn(t);
  if (games.length === 1) { const g = parsePgn(games[0]); if (g.plies.length) { openGame(games[0]); return true; } }
  if (games.length > 1) { openImport(); $('pgnText').value = t; importText(t); return true; }
  toast('No game found in that text. Paste a PGN (with or without headers).', 'err');
  return false;
}

async function qsRenderCc(force) {
  const host = $('qsCc'); if (!host) return;
  if (!SET.ccUser) {
    Object.assign(QS, { cc: null, ccUser: null, ccErr: '', loading: null });
    host.innerHTML = `<div class="row tight"><input type="text" id="qsUser" placeholder="Your Chess.com username" autocomplete="off" spellcheck="false"><button class="btn sm" id="qsUserGo">Show my games</button></div>`;
    const go = () => { const u = $('qsUser').value.trim(); if (!ccUserOk(u)) { toast('That is not a valid Chess.com username.', 'err'); return; } SET.ccUser = u; saveSettings(SET); renderQuickStart($('panel')); };
    $('qsUserGo').onclick = go; $('qsUser').onkeydown = e => { if (e.key === 'Enter') go(); };
    return;
  }
  const user = SET.ccUser.toLowerCase();
  if (QS.ccUser !== user || force) { QS.cc = null; QS.ccErr = ''; QS.ccUser = user; QS.loading = null; }
  if (!QS.cc && !QS.ccErr) {
    host.innerHTML = '<div class="sm mute"><span class="spin"></span> Loading your games…</div>';
    if (QS.loading) return;
    const request = QS.loading = {};
    try {
      const arch = await ccClient.archives(user, { force: !!force });
      let games = [];
      for (const url of arch.slice(-2).reverse()) {
        if (QS.loading !== request) return;
        games = games.concat((await ccClient.month(url)).filter(g => g.pgn && (g.rules || 'chess') === 'chess'));
        if (games.length >= 10) break;
      }
      if (QS.loading !== request) return;
      QS.cc = games.sort((a, b) => b.end_time - a.end_time).slice(0, 10);
    } catch (e) { if (QS.loading !== request) return; QS.ccErr = e.message || 'Could not load your games.'; }
    QS.loading = null;
    if (!$('qsCc')) return;
  }
  if (QS.ccErr) { $('qsCc').innerHTML = `<div class="sm mute">${esc(QS.ccErr)} <button class="link sm" id="qsRetry">Try again</button></div>`; $('qsRetry').onclick = () => qsRenderCc(true); return; }
  if (!QS.cc.length) { $('qsCc').innerHTML = '<div class="sm mute">No recent games.</div>'; return; }
  const ccRows = isPhone() ? QS.cc.slice(0, 5) : QS.cc;
  $('qsCc').innerHTML = `<div class="qs-list">${ccRows.map((g, k) => {
    const o = ccOutcome(g, user) || { res: 'draw', opp: '?', side: 'white' };
    return `<button class="qs-row" data-k="${k}" title="Review this game"><i class="qs-dot ${o.res}"></i><span class="qs-main"><b>${esc(o.opp)}</b> <span class="mute">${o.oppRating ?? ''}</span></span>
      <span class="qs-meta">${esc(g.time_class)} · ${esc(agoText(g.end_time * 1000))}</span><span class="qs-go">Review ›</span></button>`;
  }).join('')}</div>`;
  $('qsCc').querySelectorAll('.qs-row').forEach(b => b.onclick = () => { const g = QS.cc[+b.dataset.k], o = ccOutcome(g, user); openGame(g.pgn, { flip: !!o && o.side === 'black' }); });
}

async function qsRenderLib() {
  const host = $('qsLib'); if (!host) return;
  let rows = [];
  try { if (await Store.available()) rows = await Store.allGames(); } catch (e) { rows = []; }
  if (!$('qsLib')) return;
  rows = rows.filter(r => r.pgn).sort((a, b) => (b.analysed || b.added || 0) - (a.analysed || a.added || 0)).slice(0, isPhone() ? 3 : 6);
  if (!rows.length) { $('qsLib').innerHTML = '<div class="sm mute">Games you analyse are kept here.</div>'; return; }
  const f = v => (v != null && isFinite(v) ? v.toFixed(0) : '–');
  const acc = r => (r.acc && (r.acc.w != null || r.acc.b != null) ? `${f(r.acc.w)} · ${f(r.acc.b)}` : '');
  $('qsLib').innerHTML = `<div class="qs-list">${rows.map(r => `<button class="qs-row" data-id="${esc(r.id)}" title="Open the saved review"><span class="qs-main"><b>${esc(r.white || 'White')}</b> <span class="mute">vs</span> <b>${esc(r.black || 'Black')}</b></span>
    <span class="qs-meta">${esc(r.result || '')}${acc(r) ? ` · <span title="Accuracy White · Black">${acc(r)}</span>` : ''}</span><span class="qs-go">Open ›</span></button>`).join('')}</div>`;
  $('qsLib').querySelectorAll('.qs-row').forEach(b => b.onclick = () => openSaved(b.dataset.id));
}

// Ctrl+V on the Review page (outside text fields) opens a pasted PGN
document.addEventListener('paste', e => {
  if (S.view !== 'review' || (document.querySelector('dialog[open]'))) return;
  const t = e.target; if (t && t.closest && t.closest('input,textarea,select,[contenteditable]')) return;
  const text = (e.clipboardData || window.clipboardData).getData('text') || '';
  if (!/\d+\.\s*\S/.test(text) && !LICHESS_RX.test(text)) return;
  e.preventDefault();
  quickOpenText(text.trim());
});
