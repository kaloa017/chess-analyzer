/* App shell: engine lifecycle, views, importing, opening games (saved review reuse or progressive analysis with
   cancel), re-analysis, share links and PDF export. */
let ENGINE = null, ENGINE_P = null;
// the status line is not a live region (it changes with every analysis step): results and errors are announced,
// progress (quiet) is not (3.18.1)
function setStatus(m, quiet) { const el = $('status'); if (el) { el.textContent = m; el.title = m; } if (!quiet && typeof announce === 'function') announce(m); }
async function getEngine() {
  // an engine that crashed or stopped answering is replaced by a fresh one instead of failing every request after it
  if (ENGINE && ENGINE._dead) {
    const why = ENGINE._dead.message || 'it stopped';
    try { ENGINE.destroy(); } catch (e) { /* already gone */ }
    ENGINE = null; ENGINE_P = null; setStatus(`The engine stopped (${why}); starting it again…`);
  }
  if (ENGINE) return ENGINE;
  if (!ENGINE_P) ENGINE_P = createEngine(SET.engine, m => setStatus(m, true), { settings: SET }).then(e => { ENGINE = e; setStatus(`${e.name} ready.`, true); return e; }, err => { ENGINE_P = null; throw err; });
  return ENGINE_P;
}
function resetEngine() {
  cancelAnalysis();
  if (ENGINE) { try { ENGINE.destroy(); } catch (e) { /* already stopped */ } }
  ENGINE = null; ENGINE_P = null;
}
// the desktop engine reaches a few plies deeper in the time the browser engine needs for SET.depth
const NATIVE_EXTRA_DEPTH = 4;
const analysisCfg = () => ({ depth: Math.min(30, SET.depth + (ENGINE && ENGINE.id === 'native' ? NATIVE_EXTRA_DEPTH : 0)), selective: SET.selective, deep: SET.deep, budgetSec: SET.budgetSec, ratingAware: SET.ratingAware, explain: true, accuracyModel: SET.accuracyModel });

/* ---------- views + back navigation ----------
   NAV.back is a stack of "where was I" descriptors. Every move to another page or game pushes the place being left;
   Back (button, Alt+←, mouse back button) pops it and restores it: the same view, Library tab, Chess.com profile or game
   (at the move that was shown). Restoring never pushes. */
const VIEWS = ['review', 'collection', 'chesscom', 'openings', 'puzzles', 'play', 'calibration', 'settings'];
const NAV = { back: [], restoring: false };
const VIEW_NAMES = { review: 'Review', collection: 'Library', chesscom: 'Chess.com', puzzles: 'Puzzles', play: 'Play', calibration: 'Accuracy lab', settings: 'Settings' };
function navHere() {
  const v = S.view, y = Math.round(window.scrollY || 0);
  if (v === 'review') return S.game && S.game.plies.length ? { k: 'game', pgn: S.pgn, ply: S.v ? S.v.base : S.idx, flip: S.flip, y } : { k: 'view', v, y: 0 };
  if (v === 'chesscom') return { k: 'cc', user: CCV.profile ? CCV.profile.username : null, opp: CCV.opp, y };
  if (v === 'collection') return { k: 'col', tab: C.tab, cls: C.cls, y };
  return { k: 'view', v, y };
}
function navLabel(l) {
  if (l.k === 'game') { const h = parsePgn(l.pgn).headers; return h.White && h.Black ? `${h.White} – ${h.Black}` : 'the game'; }
  if (l.k === 'cc') return l.user ? `${l.user} (Chess.com)` : 'Chess.com';
  if (l.k === 'col') return 'Library';
  return VIEW_NAMES[l.v] || 'previous page';
}
function navPush() {
  if (NAV.restoring) return;
  const here = navHere();
  if (here.k === 'view' && here.v === 'review') return;      // the empty start page is not worth coming back to
  const last = NAV.back[NAV.back.length - 1];
  const same = last && last.k === here.k && (here.k === 'game' ? last.pgn === here.pgn : here.k === 'cc' ? last.user === here.user : here.k === 'col' ? last.tab === here.tab : last.v === here.v);
  if (same) { Object.assign(last, here); } else { NAV.back.push(here); if (NAV.back.length > 60) NAV.back.shift(); }
  navButton();
}
function navButton() {
  const b = $('btnBack'); if (!b) return;
  const l = NAV.back[NAV.back.length - 1];
  b.disabled = !l;
  b.title = l ? `Back to ${navLabel(l)} (Alt+←)` : 'Nothing to go back to';
  b.querySelector('span').textContent = l ? 'Back' : 'Back';
}
function navBack() {
  const l = NAV.back.pop();
  navButton();
  if (!l) return;
  NAV.restoring = true;
  try {
    if (l.k === 'game') openGame(l.pgn, { ply: l.ply, flip: l.flip });
    else if (l.k === 'cc') {
      showView('chesscom');
      if (l.user && !(CCV.profile && CCV.profile.username.toLowerCase() === l.user.toLowerCase())) ccOpen(l.user, { noPush: true });
      CCV.opp = l.opp || ''; renderCcPage();
    } else if (l.k === 'col') { C.tab = l.tab; C.cls = l.cls || ''; showView('collection'); }
    else showView(l.v);
  } finally { NAV.restoring = false; }
  for (const ms of [0, 120, 500]) setTimeout(() => window.scrollTo(0, l.y || 0), ms);
}
function showView(v) {
  if (!VIEWS.includes(v)) v = 'review';
  if (v !== S.view) navPush();
  if (S.retry && v !== 'review') stopRetry();
  if (S.view === 'puzzles' && v !== 'puzzles') puzzlePause();
  if (S.view === 'play' && v !== 'play') playPause();
  S.view = v;
  for (const x of VIEWS) { $('view-' + x).hidden = x !== v; const b = document.querySelector(`#nav [data-view="${x}"]`); if (b) { b.classList.toggle('on', x === v); b.setAttribute('aria-current', x === v ? 'page' : 'false'); } }
  if (v === 'collection') loadCollection();
  else if (v === 'chesscom') { if (!CCV.profile && !CCV.loadingProfile && !CCV.err && SET.ccUser && ccUserOk(SET.ccUser)) ccOpen(SET.ccUser, { noPush: true }); else renderCcPage(); }   // your own profile opens straight away
  else if (v === 'settings') renderSettings();
  else if (v === 'calibration') renderCalibration();
  else if (v === 'puzzles') renderPuzzles();
  else if (v === 'play') renderPlay();
  else if (v === 'openings') renderOpeningsPage();
  else if (S.game) renderAll(false);
  fitSoon();
  enterView($('view-' + v));
}

/* ---------- import dialog ---------- */
function openImport() {
  $('pgnMsg').textContent = ''; $('pgnChoose').innerHTML = '';
  if (!$('dlg').open) $('dlg').showModal();
  setTimeout(() => $('pgnText').focus(), 30);
}
// the import dialog holds the multi-game chooser and the error messages: open it (without clearing them) when they matter
const showImportDlg = () => { if (!$('dlg').open) $('dlg').showModal(); };
/* A Lichess game link (lichess.org/<id>, with the player suffix, /white or /black, and #<ply>) opens that game: its PGN
   comes from Lichess's public export API, straight from this device (Lichess allows such requests from any page). */
const LICHESS_RX = /^\s*(?:https?:\/\/)?(?:www\.)?lichess\.org\/(?:embed\/(?:game\/)?)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?(?:\/(white|black))?\/?(?:#(\d+))?\s*$/;
async function importLichess(text) {
  const m = LICHESS_RX.exec(text); if (!m) return false;
  toast('Loading the game from Lichess…', '', 2500);
  try {
    const r = await fetch(`https://lichess.org/game/export/${m[1]}?clocks=true&evals=false&literate=false`, { headers: { Accept: 'application/x-chess-pgn' }, credentials: 'omit' });
    if (r.status === 404) throw new Error('Lichess has no game with that link');
    if (!r.ok) throw new Error(`Lichess answered with an error (HTTP ${r.status})`);
    const pgn = (await r.text()).trim();
    if (!parsePgn(pgn).plies.length) throw new Error('the game has no moves yet');
    if ($('dlg').open) $('dlg').close();
    await openGame(pgn, { flip: m[2] ? m[2] === 'black' : undefined, ply: m[3] ? +m[3] : undefined });
  } catch (e) { toast('Could not load the Lichess game: ' + (e.message === 'Failed to fetch' ? 'Lichess could not be reached (offline or blocked)' : e.message) + '.', 'err', 7000); }
  return true;
}
function importText(text) {
  if (LICHESS_RX.test(text || '')) { importLichess(text); return; }
  const games = splitPgn(text || '');
  const msg = $('pgnMsg'), host = $('pgnChoose');
  host.innerHTML = '';
  if (!games.length) { msg.textContent = 'No game found. Paste a PGN (with or without headers) or choose a .pgn file.'; showImportDlg(); return; }
  if (games.length === 1) {
    const g = parsePgn(games[0]);
    if (!g.plies.length) { msg.textContent = `No moves could be read${g.error ? ` (${g.error})` : ''}. Paste a PGN (with or without headers) or choose a .pgn file.`; showImportDlg(); return; }
    $('dlg').close(); openGame(games[0]); return;
  }
  showImportDlg();
  msg.innerHTML = `${games.length} games found. Pick one to review, or <button class="btn sm" id="pgnAll">Analyse all ${games.length} into the Library</button> <span class="mute sm">(≈ ${fmtEta(games.reduce((a, t) => a + pgnPlyCount(t), 0) * batchSecPerPly((CCV.bopt && +CCV.bopt.depth) || 12, lsJson(BATCH_SPEED_KEY, {})))})</span>`;
  $('pgnAll').onclick = () => { $('dlg').close(); analyseManyPgns(games); };
  host.innerHTML = '<table class="glist"><thead><tr><th>#</th><th>White</th><th>Black</th><th>Result</th><th>Date</th><th>Moves</th></tr></thead><tbody>' + games.map((t, i) => {
    const g = parsePgn(t), h = g.headers;
    return `<tr class="g" tabindex="0" data-i="${i}"><td>${i + 1}</td><td>${esc(h.White || '?')}</td><td>${esc(h.Black || '?')}</td><td>${esc(h.Result || '')}</td><td>${esc(h.Date || '')}</td><td>${Math.ceil(g.plies.length / 2)}</td></tr>`;
  }).join('') + '</tbody></table>';
  host.querySelectorAll('tr.g').forEach(tr => { const go = () => { $('dlg').close(); openGame(games[+tr.dataset.i]); }; tr.onclick = go; tr.onkeydown = e => { if (e.key === 'Enter') go(); }; });
}

/* ---------- opening games ---------- */
let RUN = null;     // { sig, gid }
function cancelAnalysis() {
  if (!RUN) return;
  RUN.sig.stop = true;
  if (ENGINE && ENGINE.cancel) ENGINE.cancel(RUN.sig);
}
function renderRunBar(p) {
  const bar = $('runbar');
  if (!S.running) { bar.hidden = true; return; }
  bar.hidden = false;
  if (p) { bar.querySelector('i').style.width = Math.round(p.frac * 100) + '%'; $('runMsg').textContent = p.label; }
}
function renderNotice() {
  const n = $('notice');
  if (!S.notice) { n.hidden = true; n.innerHTML = ''; return; }
  n.hidden = false;
  n.innerHTML = `<span>${esc(S.notice.text)}</span>${S.notice.action ? `<button class="btn xs" id="noticeGo">${esc(S.notice.action)}</button>` : ''}<button class="x" id="noticeX" title="Dismiss" aria-label="Dismiss">✕</button>`;
  if ($('noticeGo')) $('noticeGo').onclick = () => { const f = S.notice.run; S.notice = null; renderNotice(); f(); };
  $('noticeX').onclick = () => { S.notice = null; renderNotice(); };
}
/* o = { ply, variation (uci list from ply), flip, force (ignore saved reviews), shared } */
async function openGame(pgn, o = {}) {
  const game = parsePgn(pgn);
  if (!game.plies.length) { toast(game.error || 'This PGN contains no moves.', 'err'); return; }
  // a move that cannot be read ends the game there: say so clearly instead of quietly reviewing a shorter game
  if (game.error) toast(`${game.error}. Only the ${game.plies.length} move${game.plies.length === 1 ? '' : 's'} before it will be reviewed.`, 'err', 9000);
  setTimeout(swipeHint, 1200);
  { const gid0 = gameIdentity(game).id; if (S.view !== 'review' || S.gid !== gid0) navPush(); }
  cancelAnalysis();
  if (S.retry) stopRetry();
  if (S.timer) { clearInterval(S.timer); S.timer = null; $('bPlay').textContent = '▶'; }
  const gid = gameIdentity(game).id;
  Object.assign(S, { game, res: null, pgn, gid, idx: 0, v: null, sel: null, lines: null, threatRes: null, notice: null, fromSaved: false, study: !!o.study });
  if (o.flip != null) S.flip = o.flip;
  else { const me = myNameSet(SET), h = game.headers; S.flip = me.has(String(h.Black || '').toLowerCase()) && !me.has(String(h.White || '').toLowerCase()); }
  showView('review');
  const place = () => {
    S.idx = Math.max(0, Math.min(game.plies.length, o.ply != null ? o.ply : S.idx));
    if (o.variation && o.variation.length) {
      let fen = curFen(); const ms = sanLine(fen, o.variation, 40);
      if (ms.length) { S.v = { base: S.idx, at: ms.length, moves: ms, label: 'Shared line' }; }
    }
  };
  place(); renderAll(false); renderNotice();

  let eng;
  try { eng = await getEngine(); } catch (e) { toast('Could not start an engine: ' + e.message, 'err', 8000); return; }
  if (S.gid !== gid) return;
  const cfg = analysisCfg(), key = analysisConfigKey(eng, cfg);
  if (!o.force && SET.reuseReviews) {
    const saved = await Store.getReview(gid + '|' + key).catch(() => null);
    if (S.gid !== gid) return;
    if (saved && saved.data && saved.data.version === ANALYSIS_VERSION && saved.data.moves.length === game.plies.length) {
      S.res = rescoreAccuracy(S.game, saved.data, SET.accuracyModel); S.fromSaved = true;
      setStatus(`Loaded saved review (${saved.data.engine}, depth ${saved.data.depth}).`);
      renderAll(false); return;
    }
    const all = await Store.reviewsFor(gid).catch(() => []);
    if (S.gid !== gid) return;
    const others = all.filter(r => r.data && r.data.version === ANALYSIS_VERSION && r.data.moves.length === game.plies.length).sort((a, b) => b.saved - a.saved);
    // a review saved under older move rules: re-classify it from its stored evaluations instead of analysing again
    if (!others.length) {
      const old = all.filter(r => r.data && r.data.version !== ANALYSIS_VERSION && r.data.moves && r.data.moves.length === game.plies.length)
        .sort((a, b) => (configKeyBody(b.configKey) === configKeyBody(key)) - (configKeyBody(a.configKey) === configKeyBody(key)) || b.saved - a.saved);
      for (const r of old) {
        const up = upgradeReview(game, r.data, cfg); if (!up) continue;
        const newKey = ANALYSIS_VERSION + ':' + configKeyBody(r.configKey);
        Store.saveAnalysis(pgn, game, up, newKey).catch(() => {});
        if (newKey === key) {
          S.res = rescoreAccuracy(S.game, up, SET.accuracyModel); S.fromSaved = true;
          setStatus(`Loaded saved review (${up.engine}, depth ${up.depth}), updated to the current move rules.`);
          renderAll(false); return;
        }
        others.push({ data: up, saved: r.saved });
        break;
      }
    }
    if (others.length) {
      const r = others[0];
      S.res = rescoreAccuracy(S.game, r.data, SET.accuracyModel); S.fromSaved = true;
      S.notice = { text: `Showing a saved review made with different settings (${r.data.engine}, depth ${r.data.depth}).`, action: 'Re-analyse with current settings', run: () => reanalyse() };
      renderNotice(); renderAll(false); return;
    }
  }
  if (!SET.autoAnalyse && !o.force) {
    S.notice = { text: 'Automatic analysis is off.', action: 'Analyse this game', run: () => reanalyse() };
    renderNotice(); renderAll(false); return;
  }
  await runAnalysis(game, pgn, gid, eng, cfg, key);
}
async function runAnalysis(game, pgn, gid, eng, cfg, key) {
  const sig = { stop: false }, run = RUN = { sig, gid };
  S.running = true; renderRunBar({ frac: 0, label: 'Starting analysis…' }); renderTools();
  const t0 = Date.now();
  try {
    const res = await analyseGame(game, eng, cfg, {
      signal: sig, store: EvalStore,
      onProgress: p => { if (RUN === run) { renderRunBar(p); setStatus(p.label, true); } },
      onPartial: r => { if (RUN === run && S.gid === gid) { S.res = r; renderAll(false); } },
    });
    if (RUN !== run || S.gid !== gid) return;
    res.ms = res.ms || Date.now() - t0;
    S.res = res; S.fromSaved = false;
    setStatus(`Analysed in ${((Date.now() - t0) / 1000).toFixed(1)} s · ${res.engine} · depth ${res.depth}` + (game.error ? ` · ${game.error}` : ''));
    // an opening line studied from the catalogue (S.study) is analysed but not saved as a game in the Library
    if (!S.study) try { await Store.saveAnalysis(pgn, game, res, key); if (!runAnalysis.persistAsked) { runAnalysis.persistAsked = true; Store.persist(); } }
    catch (e) { toast('The review could not be saved: ' + e.message, 'err'); }
    if (res.counts && res.counts.brilliant && S.idx === 0) toast(`This game contains ${res.counts.brilliant} brilliant move${res.counts.brilliant > 1 ? 's' : ''}!`, 'ok');
  } catch (e) {
    if (e.name === 'AbortError') { if (RUN === run) { setStatus('Analysis cancelled.'); S.res = S.res && S.res.partial ? S.res : null; if (S.res) S.notice = { text: `Analysis cancelled after ${S.res.analysed}/${S.res.total} positions.`, action: 'Resume analysis', run: () => reanalyse() }; } }
    else if (eng._dead && !(runAnalysis.retried || (runAnalysis.retried = new Set())).has(gid)) {
      // the engine crashed or hung (watchdog): start a new one and continue once; finished positions come from the cache
      runAnalysis.retried.add(gid);
      setStatus('The engine stopped responding; restarting it and continuing…');
      setTimeout(() => { if (S.gid === gid && !S.running) reanalyse(); }, 300);
    }
    else { console.error(e); setStatus('Error: ' + e.message); toast('Analysis failed: ' + e.message, 'err', 8000); }
  } finally {
    if (RUN === run) { RUN = null; S.running = null; renderRunBar(); renderNotice(); if (S.gid === gid) renderAll(false); }
  }
}
async function reanalyse() {
  if (!S.game) return;
  S.notice = null; renderNotice();
  const keep = { ply: S.v ? S.v.base : S.idx, flip: S.flip };
  await openGame(S.pgn, { ...keep, force: true });
}
async function openSaved(gid, o = {}) {
  const row = await Store.getGame(gid).catch(() => null);
  if (!row) { toast('This game is no longer saved.', 'err'); return; }
  await openGame(row.pgn, { ply: o.ply });
}

/* ---------- share links ---------- */
async function shareReview() {
  if (!S.game) return;
  try {
    const token = await encodeShare({ game: S.game, ply: S.v ? S.v.base : S.idx, variation: S.v ? S.v.moves.slice(0, S.v.at).map(m => m.uci) : null, cfg: { depth: SET.depth, ratingAware: SET.ratingAware } });
    if (token.length > SHARE_MAX) { toast('This game is too long to share as a link. Export it as PDF instead.', 'err'); return; }
    const url = location.href.split('#')[0] + '#review=' + token;
    let copied = false;
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(url); copied = true; } } catch (e) { /* fall back below */ }
    if (!copied) {
      const ta = document.createElement('textarea'); ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      try { copied = document.execCommand('copy'); } catch (e) { copied = false; }
      ta.remove();
    }
    $('shareUrl').value = url; $('shareMsg').textContent = copied ? 'Link copied to the clipboard.' : 'Copy the link below.';
    $('shareDlg').showModal(); $('shareUrl').select();
  } catch (e) { toast('Could not create a link: ' + e.message, 'err'); }
}
async function handleHash() {
  const m = /^#review=([A-Za-z0-9_-]+)$/.exec(location.hash);
  if (!m) return false;
  try {
    const d = await decodeShare(m[1]);
    history.replaceState(null, '', location.pathname + location.search);
    if ($('dlg').open) $('dlg').close();
    await openGame(d.pgn, { ply: d.ply, variation: d.variation, shared: true });
    toast('Opened a shared review.', 'ok');
  } catch (e) { toast(e.message, 'err', 7000); history.replaceState(null, '', location.pathname + location.search); return false; }
  return true;
}

/* ---------- PDF ---------- */
function dataUrlBytes(u) { const b = atob(u.split(',')[1]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
async function exportPdf() {
  if (!S.res || S.res.partial) return;
  const btn = $('bPdf'); btn.disabled = true;
  try {
    for (let i = 0; i < S.res.moves.length; i++) { ensureExplanation(S.res, S.game, i); if (i % 20 === 19) await new Promise(r => setTimeout(r, 0)); }
    const cv = document.createElement('canvas'); cv.width = cv.height = 272;
    const boardImage = (fen, uci, cls) => {
      const m = parseUci(parseFen(fen), uci);
      drawBoardCanvas(cv, fen, { hl: m ? [m.from, m.to] : [], hlColor: CLS[cls] ? CLS[cls].color : '#f7c631', flip: S.flip });
      if (m) {   // draw the played move as an arrow
        const ctx = cv.getContext('2d'), q = cv.width / 8, c = s => { const f = s & 7, r = s >> 3; return [((S.flip ? 7 - f : f) + 0.5) * q, ((S.flip ? r : 7 - r) + 0.5) * q]; };
        const [x0, y0] = c(m.from), [x1, y1] = c(m.to), a = Math.atan2(y1 - y0, x1 - x0);
        ctx.strokeStyle = ctx.fillStyle = 'rgba(255,170,0,.85)'; ctx.lineWidth = q * 0.16; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - Math.cos(a) * q * 0.35, y1 - Math.sin(a) * q * 0.35); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - Math.cos(a - 0.5) * q * 0.45, y1 - Math.sin(a - 0.5) * q * 0.45); ctx.lineTo(x1 - Math.cos(a + 0.5) * q * 0.45, y1 - Math.sin(a + 0.5) * q * 0.45); ctx.fill();
      }
      return { jpeg: dataUrlBytes(cv.toDataURL('image/jpeg', 0.85)), w: cv.width, h: cv.height };
    };
    const bytes = reviewPdf(S.game, S.res, { boardImage });
    const h = S.game.headers, safe = s => String(s || '').replace(/[^\w.-]+/g, '_').slice(0, 30);
    download(new Blob([bytes], { type: 'application/pdf' }), `review_${safe(h.White || 'White')}_vs_${safe(h.Black || 'Black')}${h.Date ? '_' + safe(h.Date) : ''}.pdf`);
    toast('PDF downloaded.', 'ok');
  } catch (e) { console.error(e); toast('Could not create the PDF: ' + e.message, 'err'); }
  btn.disabled = false;
}

/* ---------- PGN ---------- */
// download a PGN file and put the text on the clipboard as well
async function savePgn(text, name) {
  download(new Blob([text], { type: 'application/x-chess-pgn' }), name);
  let copied = false; try { if (navigator.clipboard && window.isSecureContext !== false) { await navigator.clipboard.writeText(text); copied = true; } } catch (e) { copied = false; }
  toast(copied ? 'PGN downloaded and copied to the clipboard.' : 'PGN downloaded.', 'ok');
}
/* Analyse many games from one PGN file into the Library (import dialog → "Analyse all"). Progress, time left and a
   Stop button float at the bottom of the window, so the rest of the app stays usable. */
const JOB = { run: null };
async function analyseManyPgns(texts) {
  if (JOB.run) { toast('A batch is already running.'); return; }
  const depth = (CCV.bopt && +CCV.bopt.depth) || 12, cfg = { ...analysisCfg(), depth, deep: false, budgetSec: 0 };
  const list = texts.map(t => ({ t, plies: pgnPlyCount(t) })).filter(x => x.plies > 0);
  const st = { pliesTotal: list.reduce((a, x) => a + x.plies, 0), pliesDone: 0, planSpp: batchSecPerPly(depth, lsJson(BATCH_SPEED_KEY, {})), elapsed: 0, curPlies: 0, curFrac: 0 };
  const sig = { stop: false }, t0 = Date.now();
  JOB.run = { sig };
  let panel = $('jobPanel');
  if (!panel) { panel = document.createElement('div'); panel.id = 'jobPanel'; panel.className = 'jobpanel'; document.body.appendChild(panel); }
  const show = (msg, frac, eta) => { panel.innerHTML = `<div class="row tight"><b>Analysing imported games</b><span class="sp" style="flex:1"></span><button class="btn ghost xs" id="jobStop">Stop</button></div><div class="prog"><i style="width:${Math.round(frac * 100)}%"></i></div><div class="sm mute">${esc(msg)}${eta != null ? ` · ≈ ${fmtEta(eta)} left` : ''}</div>`; $('jobStop').onclick = () => { sig.stop = true; if (ENGINE && ENGINE.cancel) ENGINE.cancel(sig); }; };
  show(`0 of ${list.length} games`, 0, st.pliesTotal * st.planSpp);
  let done = 0, failed = 0, tick = 0;
  try {
    const eng = await getEngine(), key = analysisConfigKey(eng, cfg);
    for (let i = 0; i < list.length && !sig.stop; i++) {
      const { t, plies } = list[i], game = parsePgn(t);
      st.curPlies = plies; st.curFrac = 0;
      if (!game.plies.length) { failed++; st.pliesDone += plies; continue; }
      try {
        const id = gameIdentity(game).id, saved = await Store.getReview(id + '|' + key).catch(() => null);
        if (!(saved && saved.data && saved.data.version === ANALYSIS_VERSION)) {
          const g0 = Date.now();
          const res = await analyseGame(game, eng, cfg, { signal: sig, store: EvalStore, onProgress: p => {
            st.curFrac = p.frac; st.elapsed = (Date.now() - t0) / 1000;
            if (Date.now() - tick > 500) { tick = Date.now(); show(`Game ${i + 1} of ${list.length}: ${game.headers.White || '?'} – ${game.headers.Black || '?'}`, (st.pliesDone + plies * p.frac) / st.pliesTotal, batchEta(st)); }
          } });
          lsPut(BATCH_SPEED_KEY, batchSpeedUpdate(lsJson(BATCH_SPEED_KEY, {}), depth, game.plies.length, (Date.now() - g0) / 1000));
          await Store.saveAnalysis(t, game, res, key);
        }
        done++;
      } catch (e) { if (e.name === 'AbortError') break; failed++; console.warn('import batch: game failed', e); }
      st.pliesDone += plies; st.curFrac = 0; st.elapsed = (Date.now() - t0) / 1000;
      show(`${done} of ${list.length} games analysed${failed ? ` · ${failed} failed` : ''}`, st.pliesDone / st.pliesTotal, batchEta(st));
    }
  } catch (e) { if (e.name !== 'AbortError') toast('Batch failed: ' + e.message, 'err'); }
  JOB.run = null; panel.remove(); C.rows = null; C.hist = null;
  toast(`${sig.stop ? 'Stopped' : 'Finished'}: ${done} game${done === 1 ? '' : 's'} added to your Library${failed ? `, ${failed} could not be read` : ''}.`, 'ok', 8000);
  if (S.view === 'collection') loadCollection();
}

/* ---------- rule upgrades ----------
   When the move rules change (ANALYSIS_VERSION), every saved review is re-classified in the background from its stored
   engine evaluations, so the Library, the move catalogue and the statistics follow the new rules without re-analysis. */
async function upgradeSavedReviews() {
  let keys; try { keys = await Store.reviewKeys(); } catch (e) { return 0; }
  const ver = k => +String(k).split('|').pop().split(':')[0], byGid = new Map();
  for (const k of keys) { const gid = String(k).split('|')[0]; if (!byGid.has(gid)) byGid.set(gid, []); byGid.get(gid).push(k); }
  const todo = [...byGid.entries()].filter(([, ks]) => !ks.some(k => ver(k) === ANALYSIS_VERSION));
  let n = 0;
  for (const [gid, ks] of todo) {
    if (RUN || CCV.batch) await new Promise(r => setTimeout(r, 2000));       // stay out of the way of a running analysis
    try {
      const row = await Store.getGame(gid); if (!row) continue;
      const revs = (await Promise.all(ks.map(k => Store.getReview(k).catch(() => null)))).filter(r => r && r.data).sort((a, b) => b.saved - a.saved);
      const game = parsePgn(row.pgn);
      for (const r of revs) {
        const up = upgradeReview(game, r.data, analysisCfg()); if (!up) continue;
        await Store.saveAnalysis(row.pgn, game, up, ANALYSIS_VERSION + ':' + configKeyBody(r.configKey));
        await Store.delReview(r.key);
        n++; break;
      }
    } catch (e) { console.warn('could not upgrade', gid, e); }
    await new Promise(r => setTimeout(r, 15));
  }
  if (n) { toast(`Updated ${n} saved review${n === 1 ? '' : 's'} to the new move rules (no re-analysis needed).`, 'ok', 6000); C.rows = null; C.hist = null; if (S.view === 'collection') loadCollection(); }
  return n;
}

/* ---------- start-up ---------- */
/* Web version (GitHub Pages, https): installable on a phone's home screen and usable offline. The manifest, icons and
   service worker sit next to the page there; the offline file and the desktop app skip all of this. */
function setupWebApp() {
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  const add = (rel, href, extra = {}) => { const l = document.createElement('link'); l.rel = rel; l.href = href; Object.assign(l, extra); document.head.appendChild(l); };
  add('manifest', 'manifest.webmanifest'); add('apple-touch-icon', 'apple-touch-icon.png'); add('icon', 'icon-192.png', { type: 'image/png' });
  // Chrome/Edge (Android and computers): the page can be installed as an app. Keep the event for the Install buttons,
  // and offer it once on phones (dismissed for good with "Not now").
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); INSTALL.evt = e; refreshInstallUi();
    if (isPhone() && !localStorage.getItem('ca.installOffer')) showInstallOffer();
  });
  addEventListener('appinstalled', () => { INSTALL.evt = null; INSTALL.done = true; hideInstallOffer(); refreshInstallUi(); toast('Installed. Open Chess Analyzer from your app list or home screen.', 'ok', 6000); });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update().catch(() => {})).catch(() => {});
    // a new service worker took over (new release): reload once so the new page is shown, unless something is open
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded || (S.game && S.game.plies.length) || S.running) return; reloaded = true; location.reload(); });
  }
}
function showInstallOffer() {
  if ($('instOffer') || isInstalledApp()) return;
  const d = document.createElement('div'); d.id = 'instOffer'; d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Install the app');
  d.innerHTML = '<img src="icon-192.png" alt="" width="36" height="36"><div><b>Get the app</b><span class="sm">Own icon, full screen, works offline.</span></div><button class="btn sm" id="instOfferGo">Install</button><button class="btn ghost sm" id="instOfferNo">Not now</button>';
  document.body.appendChild(d);
  $('instOfferGo').onclick = async () => { const e = INSTALL.evt; hideInstallOffer(); if (!e) return; INSTALL.evt = null; try { e.prompt(); const r = await e.userChoice; if (r && r.outcome === 'accepted') INSTALL.done = true; } catch (err) { /* declined */ } refreshInstallUi(); };
  $('instOfferNo').onclick = () => { try { localStorage.setItem('ca.installOffer', 'no'); } catch (e) { /* private mode */ } hideInstallOffer(); toast('You can install it any time: Settings → Install as an app.', '', 5000); };
}
function hideInstallOffer() { const d = $('instOffer'); if (d) d.remove(); }
/* Phones: swipe left/right on the board to step forward/back through the game. A touch that starts on a piece is a
   move (drag) and never a swipe. A one-time hint explains it. */
/* Android: the system Back button / gesture. Without history entries it would close the app at once. One "guard" entry
   is kept in the history; Back pops it and we do what the app's own Back would (close a dialog or sheet, return to the
   previous page, or to Review), then put the guard back. From the empty Review page, Back leaves the app as usual.
   Not on iPhone: there, in-app history entries make iOS 26 draw a shadow over the status bar (WebKit bug 305546). */
function backAction() {
  const dlg = document.querySelector('dialog[open]');
  if (dlg) { dlg.close(); return true; }
  if (document.documentElement.classList.contains('sheet')) { phoneSheet(false); return true; }
  for (const k in VSHEETS) if (VSHEETS[k].sheet.classList.contains('open')) { viewSheet(k, false); return true; }
  if (S.view === 'openings' && OP.drill) { opDrillStop(); return true; }
  if (S.view === 'openings' && OP.open && isPhone()) { OP.open = false; $('view-openings').classList.remove('op-open'); renderOpList(); return true; }
  if (NAV.back.length) { navBack(); return true; }
  if (S.view !== 'review') { showView('review'); return true; }
  return false;
}
function setupAndroidBack() {
  if (installPlatform() !== 'android') return;
  const guard = () => { try { if (!(history.state && history.state.caGuard)) history.pushState({ caGuard: 1 }, ''); } catch (e) { /* history unavailable */ } };
  guard();
  addEventListener('popstate', () => {
    if (backAction()) guard();
    else history.back();            // nothing left to go back to: leave the app
  });
}
function setupSwipe() {
  // listened for on the document: tapping a square re-renders the board, and touch events of a removed square no
  // longer reach the board element
  let t0 = null;
  document.addEventListener('touchstart', e => { t0 = e.touches.length === 1 && !S.drag && S.view === 'review' && $('board').contains(e.target) ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null; }, { passive: true });
  document.addEventListener('touchmove', e => { if (t0 && e.touches.length === 1) { t0.lx = e.touches[0].clientX; t0.ly = e.touches[0].clientY; } }, { passive: true });
  document.addEventListener('touchend', e => {
    const st = t0; t0 = null; if (!st || S.drag || !S.game || !S.game.plies.length) return;
    const t = e.changedTouches[0], ex = st.lx != null ? st.lx : t.clientX, ey = st.ly != null ? st.ly : t.clientY, dx = ex - st.x, dy = ey - st.y;
    if (Math.abs(dx) < 45 || Math.abs(dy) > Math.abs(dx) * 0.6 || Date.now() - st.t > 800) return;
    step(dx < 0 ? 1 : -1);
  }, { passive: true });
}
function swipeHint() {
  if (document.documentElement.dataset.w !== 'phone' || !S.game || !S.game.plies.length) return;
  try { if (localStorage.getItem('ca.swipeHint')) return; localStorage.setItem('ca.swipeHint', '1'); } catch (e) { return; }
  const h = document.createElement('div'); h.className = 'swipehint'; h.textContent = '← Swipe the board to step through the moves →';
  $('boardFrame').appendChild(h); setTimeout(() => h.remove(), 2800);
}
async function init() {
  setupWebApp();
  setupSwipe(); setupAndroidBack();
  $('goLab').onclick = () => showView('calibration');
  // desktop app: native confirm/alert dialogs that do not break typing afterwards (Electron on Windows)
  if (window.desktop && window.desktop.confirm) { window.confirm = m => window.desktop.confirm(String(m)); window.alert = m => { window.desktop.alert(String(m)); }; }
  // clicking a text field while the page has lost the keyboard: ask the window to give it back
  addEventListener('mousedown', e => { if (window.desktop && window.desktop.refocus && e.target.closest && e.target.closest('input,textarea,select') && !document.hasFocus()) window.desktop.refocus(); }, true);
  registerCustomModel();
  // browsers only allow audio after a user gesture: load the sound files on the first click or key
  const warm = () => { preloadSounds(); removeEventListener('pointerdown', warm); removeEventListener('keydown', warm); };
  addEventListener('pointerdown', warm); addEventListener('keydown', warm);
  applySettings();
  initMotionUi();
  initMovePreviews();
  if (window.ResizeObserver) new ResizeObserver(fitSoon).observe($('left'));
  S.threats = SET.threats; $('tThreats').checked = S.threats;
  bindReviewUi();
  document.querySelectorAll('#nav [data-view]').forEach(b => b.onclick = () => showView(b.dataset.view));
  $('btnBack').onclick = navBack; navButton();
  addEventListener('keydown', e => { if (e.altKey && e.key === 'ArrowLeft' && !document.querySelector('dialog[open]')) { e.preventDefault(); navBack(); } }, true);
  addEventListener('mouseup', e => { if (e.button === 3 && !document.querySelector('dialog[open]')) { e.preventDefault(); navBack(); } });
  addEventListener('mousedown', e => { if (e.button === 3 || e.button === 4) e.preventDefault(); });
  document.querySelectorAll('#coltabs [data-ctab]').forEach(b => b.onclick = () => { C.tab = b.dataset.ctab; renderCollection(); });
  $('btnImport').onclick = openImport;
  $('dlgClose').onclick = () => $('dlg').close();
  $('pgnGo').onclick = () => importText($('pgnText').value);
  $('pgnText').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) importText($('pgnText').value); };
  $('sheetClose').onclick = () => phoneSheet(false); $('sheetBg').onclick = () => phoneSheet(false);
  placePhoneParts(document.documentElement.dataset.w === 'phone');
  $('pgnFile').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(t => { $('pgnText').value = t; importText(t); }, err => { $('pgnMsg').textContent = 'Could not read the file: ' + err.message; showImportDlg(); }); e.target.value = ''; };
  $('runCancel').onclick = cancelAnalysis;
  $('bRetry').onclick = () => startRetry();
  $('bShare').onclick = shareReview;
  $('bPdf').onclick = exportPdf;
  $('bPgn').onclick = () => { if (!S.game) return; const h = S.game.headers, safe = x => String(x || '').replace(/[^\w.-]+/g, '_').slice(0, 30); savePgn(S.res && !S.res.partial ? annotatedPgn(S.game, S.res) : S.pgn, `${safe(h.White || 'White')}_vs_${safe(h.Black || 'Black')}${h.Date ? '_' + safe(h.Date) : ''}.pgn`); };
  $('bReanalyse').onclick = reanalyse;
  $('shareClose').onclick = () => $('shareDlg').close();
  $('shareCopy').onclick = async () => { $('shareUrl').select(); let ok = false; try { await navigator.clipboard.writeText($('shareUrl').value); ok = true; } catch (e) { try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } } $('shareMsg').textContent = ok ? 'Link copied to the clipboard.' : 'Select the link and copy it manually.'; };
  $('ccGo').onclick = () => ccSearch($('ccQ').value);
  $('ccQ').onkeydown = e => { if (e.key === 'Enter') ccSearch($('ccQ').value); };
  ccRecentList();
  window.addEventListener('hashchange', handleHash);
  S.game = { startFen: START_FEN, plies: [], headers: {}, result: '*' };
  renderBoard(); renderEvalBar(); renderCoach(); renderTools(); renderPanel();
  // web version: offer the Windows app (not shown inside the app itself, nor on phones)
  if (!window.desktop && /^https?:$/.test(location.protocol) && $('btnExe')) $('btnExe').hidden = false;
  if (!(await Store.available())) toast('Saving is unavailable in this browser (IndexedDB blocked); reviews will not be kept.', 'err', 8000);
  // ?view=play etc.: the installed app's shortcuts (long-press the icon on Android) open a page directly
  const askView = new URLSearchParams(location.search).get('view');
  if (!(await handleHash())) { const v = VIEWS.includes(askView) ? askView : SET.startView; if (VIEWS.includes(v) && v !== 'review') showView(v); }   // no import pop-up: the Review page shows the quick start
  document.documentElement.dataset.ready = '1';      // start-up finished (the e2e tests wait for this)
  getEngine().catch(() => {});
  setTimeout(() => upgradeSavedReviews().catch(() => {}), 2500);
  const news = whatsNewOnStart();
  setTimeout(() => { if (!$('newsDlg').open) autoUpdate().catch(() => {}); }, news ? 4000 : 1500);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // ask the browser not to evict saved games
}
document.addEventListener('DOMContentLoaded', init);
