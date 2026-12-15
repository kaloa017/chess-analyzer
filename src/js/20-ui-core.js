const TAU = Math.PI * 2;
/* UI core: shared state, settings application, the interactive board (click/drag, promotion, animation),
   sounds, arrows and the evaluation bar. Review-specific logic lives in 21-review.js. */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nOf = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;   // "1 game", "3 games"
let SET = loadSettings();
/* S.v = variation being explored from main-line position S.v.base:
   { base, at, label, moves: [{ uci, san, from, to, cap, flag, piece, color, fenBefore, fenAfter, user, evalr, pending, err }] } */
const S = {
  game: null, res: null, idx: 0, flip: false, tab: 'moves', view: 'review', timer: null, v: null,
  sel: null, drag: null, gid: null, pgn: '', running: null, threats: false, threatRes: null, lines: null, linesFor: '', altArrows: false, hoverLine: -1,
  retry: null, notice: null, lastSig: '',
};
const CHESSCOM_PIECES = JSON.parse(document.getElementById('chesscom-pieces').textContent);
const pieceAsset = p => CHESSCOM_PIECES[(isWhite(p) ? 'w' : 'b') + p.toLowerCase()];
const PIECE_IMG = {};
for (const k of Object.keys(CHESSCOM_PIECES)) { const im = new Image(); im.src = CHESSCOM_PIECES[k]; PIECE_IMG[k] = im; }
const icon = (cls, extra = '') => `<span class="ico" style="background:${CLS[cls].color};${extra}" title="${CLS[cls].label}">${CLS[cls].sym}</span>`;
const moveNum = (full, color) => `${full}${color === 'w' ? '.' : '…'}`;
const BOARD_THEMES = { green: ['#eeeed2', '#769656', 'Green'], brown: ['#f0d9b5', '#b58863', 'Brown'], blue: ['#dee3e6', '#8ca2ad', 'Blue'], gray: ['#e4e4e4', '#a3a3a3', 'Gray'], purple: ['#efeff5', '#8877b7', 'Purple'] };
const LINE_COLORS = ['#4fa3ff', '#b28dff', '#ff7bd0'];

function toast(msg, kind = '', ms = 4200) {
  const t = $('toast'); t.textContent = msg; t.className = 'show ' + kind;
  clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.className = ''; }, ms);
}
/* ---------- fit the whole UI to the window ----------
   The interface is zoomed on big screens (Settings → Interface size, default Auto), the layout mode (wide / narrow / phone)
   is chosen from the *effective* width, and the board, side panel and puzzle board are sized from what is really free.
   (CSS vw/vh and media queries ignore the zoom, so everything is measured here and passed down as CSS variables.) */
const UI = { z: 1, chrome: 0, raf: 0 };
function uiScale() {
  const v = SET.uiScale;
  if (v && v !== 'auto') return Math.max(0.7, Math.min(1.6, (+v || 100) / 100));
  const raw = Math.min(innerWidth / 1500, innerHeight / 860);
  return raw <= 1.04 ? 1 : Math.min(1.5, Math.round(raw * 20) / 20);
}
function fitLayout() {
  UI.raf = 0;
  const root = document.documentElement, z = uiScale();
  if (z !== UI.z) { UI.z = z; root.style.zoom = z === 1 ? '' : String(z); }
  const W = root.clientWidth || innerWidth / z, H = innerHeight / z;
  const mode = W <= 640 ? 'phone' : W <= 1100 ? 'narrow' : 'wide';   // the <head> script in index.html uses the same rule
  // remembered here, not read back from data-w: the <head> script sets data-w before the first paint, and the first call
  // must still move the phone parts into place
  const modeChanged = UI.mode !== mode;
  UI.mode = mode;
  // a switch (phone ↔ wider, e.g. turning a tablet) swaps colours and sizes at once: no transitions in that frame, so
  // buttons do not fade from one palette to the other (and nothing is caught half-way, e.g. by a contrast check)
  if (modeChanged) { root.classList.add('wswitch'); requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('wswitch'))); }
  root.dataset.w = mode; root.dataset.pz = W <= 860 ? 'stack' : '';
  if (modeChanged) {
    placePhoneParts(mode === 'phone'); if (typeof placeQuickStart === 'function') placeQuickStart(); for (const k in VSHEETS) placeViewSheet(k);
    // the phone coach bubble, move strip and action bar are only drawn in phone mode: draw them now; the open tab too,
    // as its coloured text is inked for the layout's own palette (phones have their own dark greys)
    if (typeof renderPhoneReview === 'function') try { renderPhoneReview(); renderStrip(); renderEvalBar(); if (S.game && S.game.plies.length) renderPanel(); } catch (e) { /* drawn on the next render */ }
    if (typeof plMovesList === 'function') try { plMovesList(); } catch (e) { /* Play not opened yet */ }
  }
  const set = (k, v) => root.style.setProperty(k, v + 'px');
  set('--vw', W); set('--vh', H);
  // the top bar on wider screens: when the menu does not fit with the full labels, compact it one step at a time
  // (data-tb 1: icons for the brand, Back and Windows app; 2: menu items closer together; 3: "Lab"; see styles.css)
  const navEl = $('nav');
  delete root.dataset.tb;
  if (mode !== 'phone' && navEl) for (const t of ['1', '2', '3']) { if (navEl.scrollWidth <= navEl.clientWidth + 1) break; root.dataset.tb = t; }
  const top = document.querySelector('.topbar'), topH = top ? top.offsetHeight : 46, ev = SET.evalBar ? 26 : 0;
  const cap = +SET.boardMax > 0 ? +SET.boardMax : 1400, clamp = (v, a, b) => Math.round(Math.max(a, Math.min(b, v)));
  // the board column's own chrome (player rows, graph, toolbar) is measured once it is on screen
  const left = $('left'), frame = $('boardFrame');
  if (left && frame && !$('view-review').hidden && frame.offsetHeight) {
    if (mode === 'phone') {   // the column is fixed to the screen there: add up what is in it instead
      let sum = 0, n = 0;
      for (const k of left.children) { if (k.id === 'qsTop' || getComputedStyle(k).display === 'none') continue; const cs = getComputedStyle(k); sum += k.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom); n++; }
      UI.chrome = sum - frame.offsetHeight + (parseFloat(getComputedStyle(left).rowGap) || 0) * Math.max(0, n - 1);
    } else UI.chrome = left.offsetHeight - frame.offsetHeight - ($('qsTop') ? $('qsTop').offsetHeight : 0);
  }
  const chrome = UI.chrome || 216, freeH = H - topH - 40 - chrome, crd = 16;   // crd: the coordinate strips outside the board
  const sideW = clamp(W * 0.28, 360, 520);
  let sq;
  if (mode === 'wide') sq = Math.min(W - 36 - 22 - sideW - ev - crd, freeH, cap);
  else if (mode === 'narrow') sq = Math.min(W - 36 - ev - crd, Math.max(340, freeH), cap);
  else {
    // phone: the whole review fits one screen (top bar, coach, players, board, move strip, buttons, bottom tabs)
    const navH = ($('nav') && $('nav').offsetHeight) || 56;
    const pchrome = UI.chrome && UI.chrome < 400 ? UI.chrome : 250;
    // width: page padding (20) and the coordinate strip on each side (2 × crd, the right one empty) so the board is
    // centred exactly; the eval bar is horizontal above the board on phones, so it costs height (measured in pchrome)
    sq = Math.min(W - 20 - 2 * crd, H - topH - navH - pchrome - 20);
  }
  set('--sq', clamp(sq, mode === 'phone' ? 150 : 240, 4000)); set('--sidew', sideW);
  let pzw = W <= 860 ? Math.min(W - 40, Math.max(300, H - topH - 150)) : Math.min(W - 40 - 20 - 320, H - topH - 150, cap);
  if (mode === 'phone') {
    // Puzzles / Play on phones: the board shrinks so it, its labels and the main card fit one screen
    pzw = W - 20;
    for (const v of ['puzzles', 'play']) {
      const view = $('view-' + v), lay = view && !view.hidden && view.querySelector('.puzlay'), cv = lay && lay.querySelector('canvas');
      if (!cv || !cv.offsetWidth) continue;
      // re-fit when anything around the board changes height (panels placed into the sheet, a card that grows)
      if (!lay._fitRO && typeof ResizeObserver === 'function') { lay._fitRO = new ResizeObserver(() => fitSoon()); for (const k of lay.children) if (!k.contains(cv)) lay._fitRO.observe(k); }
      // add up what is in the layout besides the board (labels, buttons, card) and give the board the rest of the
      // page's height. The layout itself is stretched to the page, so its own height says nothing about the board:
      // using it made the board size depend on the previous size, and it jumped when the card under it changed.
      const vcs = getComputedStyle(view), gap = parseFloat(getComputedStyle(lay).rowGap) || 0;
      // offsetTop, not getBoundingClientRect: the page's entrance animation moves the content while this runs
      const offTop = e => { let y = 0; for (; e; e = e.offsetParent) y += e.offsetTop; return y; };
      const avail = offTop(view) + view.offsetHeight - parseFloat(vcs.paddingBottom) - offTop(lay);
      let used = 0, n = 0;
      for (const el of lay.children) { if (getComputedStyle(el).display === 'none') continue; used += el.offsetHeight; n++; }
      const rest = used + gap * Math.max(0, n - 1) - cv.offsetHeight;
      pzw = Math.min(W - 20, Math.floor(avail - rest) + 16);   // +16: the rank strip beside the canvas is part of --pzw
    }
  }
  set('--pzw', clamp(pzw, mode === 'phone' ? 140 : 260, 4000));
}
/* Phones: the review is one screen. The tools row (Threats, Retry, Share, PDF, PGN, Re-analyse) and the eval graph move
   into the slide-up analysis sheet (#right); on wider screens they go back to their place under the board. */
const PHONE_HOME = {};
function placePhoneParts(phone) {
  const tools = document.querySelector('#left .toolbar .tools') || document.querySelector('#sheetX .tools'), graph = $('evalgraph'), x = $('sheetX');
  if (!tools || !graph || !x) return;
  if (!PHONE_HOME.tools) { PHONE_HOME.tools = tools.parentElement; PHONE_HOME.graph = graph.parentElement; PHONE_HOME.graphNext = graph.nextElementSibling; }
  if (phone) { if (graph.parentElement !== x) x.appendChild(graph); if (tools.parentElement !== x) x.appendChild(tools); }
  else {
    if (tools.parentElement !== PHONE_HOME.tools) PHONE_HOME.tools.appendChild(tools);
    if (graph.parentElement !== PHONE_HOME.graph) PHONE_HOME.graph.insertBefore(graph, PHONE_HOME.graphNext);
    phoneSheet(false);
  }
  if (typeof drawGraph === 'function' && typeof S !== 'undefined' && S.game) try { drawGraph(); } catch (e) { /* drawn on next render */ }
}
// the analysis sheet on phones: tabs, move list, report, engine lines, tools, graph
let SHEET_FROM = null;   // what had focus when the sheet opened
function phoneSheet(open) {
  const root = document.documentElement;
  if (open && root.dataset.w !== 'phone') return;
  const was = root.classList.contains('sheet'), right = $('right');
  root.classList.toggle('sheet', !!open);
  if ($('sheetBg')) $('sheetBg').hidden = !open;
  // a dialog while open: the board behind it cannot be reached, focus goes in, and back to where it was on closing
  // (WCAG 2.4.3; 3.18.1)
  if ($('left')) $('left').inert = !!open;
  if (right) { if (open) { right.setAttribute('role', 'dialog'); right.setAttribute('aria-modal', 'true'); } else { right.removeAttribute('role'); right.removeAttribute('aria-modal'); } }
  if (open && !was) { SHEET_FROM = document.activeElement; if ($('sheetClose')) $('sheetClose').focus({ preventScroll: true }); }
  else if (!open && was) {
    const back = SHEET_FROM && SHEET_FROM.isConnected && SHEET_FROM !== document.body ? SHEET_FROM : document.querySelector('#pact [data-a="sheet"]');
    SHEET_FROM = null;
    if (back && (!document.activeElement || document.activeElement === document.body || (right && right.contains(document.activeElement)))) back.focus({ preventScroll: true });
  }
  if (open && typeof drawGraph === 'function' && S.game) try { drawGraph(); } catch (e) { /* ignore */ }
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.documentElement.classList.contains('sheet') && !document.querySelector('dialog[open]')) { phoneSheet(false); e.stopPropagation(); } }, true);

/* Phones, Puzzles and Play: one screen with the board and the main card; the other panels move into a slide-up sheet
   (opened with a button under the card). VSHEETS[view] = { sheet, bg, btn, parts: [{ el, home, next }] } */
const VSHEETS = {};
function setupViewSheet(view, title, btnLabel, panels, anchor) {
  const root = $('view-' + view); if (!root || VSHEETS[view]) return;
  const sh = document.createElement('div'); sh.className = 'vsheet'; sh.id = view + 'Sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-label', title);
  sh.innerHTML = `<div class="sheethd"><span class="grab" aria-hidden="true"></span><b>${esc(title)}</b><span class="sp"></span><button class="btn ghost sm" data-close>Close</button></div><div class="vsheetx"></div>`;
  const bg = document.createElement('div'); bg.className = 'sheetbg vbg'; bg.hidden = true;
  const btn = document.createElement('button'); btn.className = 'btn ghost vsheetbtn'; btn.type = 'button'; btn.textContent = btnLabel;
  anchor.after(btn); root.append(bg, sh);
  const V = VSHEETS[view] = { sheet: sh, bg, btn, parts: panels.filter(Boolean).map(el => ({ el, home: el.parentElement, next: el.nextElementSibling })) };
  btn.onclick = () => viewSheet(view, true); bg.onclick = () => viewSheet(view, false); sh.querySelector('[data-close]').onclick = () => viewSheet(view, false);
  placeViewSheet(view);
  return V;
}
function placeViewSheet(view) {
  const V = VSHEETS[view]; if (!V) return;
  const phone = document.documentElement.dataset.w === 'phone', x = V.sheet.querySelector('.vsheetx');
  for (const p of V.parts) {
    if (phone) { if (p.el.parentElement !== x) x.appendChild(p.el); }
    else if (p.el.parentElement !== p.home) p.home.insertBefore(p.el, p.next && p.next.parentElement === p.home ? p.next : null);
  }
  if (!phone) viewSheet(view, false);
}
function viewSheet(view, open) {
  const V = VSHEETS[view]; if (!V) return;
  const was = V.sheet.classList.contains('open');
  V.sheet.classList.toggle('open', !!open); V.bg.hidden = !open;
  V.btn.setAttribute('aria-expanded', String(!!open));
  // like a dialog: the page behind the sheet cannot be reached, focus goes into it and back to its button (WCAG 2.4.3)
  for (const el of V.sheet.parentElement.children) if (el !== V.sheet && el !== V.bg) el.inert = !!open;
  if (open && !was) V.sheet.querySelector('[data-close]').focus({ preventScroll: true });
  else if (!open && was && (!document.activeElement || document.activeElement === document.body || V.sheet.contains(document.activeElement))) V.btn.focus({ preventScroll: true });
}

/* Tab lists: Left/Right/Home/End move to the next tab and open it (the WAI-ARIA tabs pattern). Not for a tab that was
   clicked: after a click on a tab, the arrow keys still step through the game (3.18.1). (:focus-visible cannot tell:
   a key press makes the focus visible before the handler runs.) */
let TAB_CLICKED = null;
document.addEventListener('pointerdown', e => { TAB_CLICKED = e.target.closest ? e.target.closest('[role=tab]') : null; }, true);
document.addEventListener('focusin', e => { if (e.target !== TAB_CLICKED) TAB_CLICKED = null; });
document.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const tab = e.target.closest && e.target.closest('[role=tab]'), list = tab && tab.closest('[role=tablist]');
  if (!list || tab === TAB_CLICKED) return;
  const tabs = [...list.querySelectorAll('[role=tab]')].filter(t => !t.disabled && t.offsetParent !== null), i = tabs.indexOf(tab), n = tabs.length;
  if (i < 0) return;
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + n) % n;
  e.preventDefault(); e.stopImmediatePropagation();
  if (j !== i) { tabs[j].focus(); tabs[j].click(); }
}, true);

/* Keyboard focus survives a redraw: many panels are rebuilt with innerHTML, which used to drop the focus to the page
   (back to the top for keyboard and screen-reader users). If the focused control is replaced by an equal one (same id;
   or same tag, data-* attributes and text inside the same parent with an id), the new one gets the focus. Focus that
   left on purpose (a click on the board, a hidden view) is not brought back. (WCAG 2.4.3; 3.18.1) */
(() => {
  if (typeof MutationObserver === 'undefined' || typeof CSS === 'undefined' || !CSS.escape) return;
  let last = null;
  const selector = el => {
    if (el.id) return '#' + CSS.escape(el.id);
    const host = el.parentElement && el.parentElement.closest('[id]');
    return (host ? '#' + CSS.escape(host.id) + ' ' : '') + el.tagName.toLowerCase() + [...el.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  };
  document.addEventListener('focusin', e => { last = e.target; });
  document.addEventListener('focusout', e => { const el = e.target; if (!e.relatedTarget) setTimeout(() => { if (last === el && el.isConnected) last = null; }); });
  new MutationObserver(() => {
    if (!last || last.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
    const old = last; last = null;
    let hits; try { hits = [...document.querySelectorAll(selector(old))]; } catch (err) { return; }
    const text = old.textContent.trim(), keyed = old.id || [...old.attributes].some(a => a.name.startsWith('data-'));
    const hit = hits.find(x => x.textContent.trim() === text) || (keyed ? hits[0] : null);
    if (hit && !hit.closest('[hidden],[inert]')) hit.focus({ preventScroll: true });
  }).observe(document.body || document.documentElement, { childList: true, subtree: true });
})();
document.addEventListener('keydown', e => { if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return; for (const k in VSHEETS) if (VSHEETS[k].sheet.classList.contains('open')) { viewSheet(k, false); e.stopPropagation(); } }, true);

// coordinate strips for the canvas boards (Puzzles, Play)
function cvCoords(id, flip) {
  const rk = $(id + 'Rk'), fl = $(id + 'Fl'); if (!rk || !fl) return;
  rk.innerHTML = Array.from({ length: 8 }, (_, i) => `<span>${flip ? i + 1 : 8 - i}</span>`).join('');
  fl.innerHTML = Array.from({ length: 8 }, (_, i) => `<span>${FILES[flip ? 7 - i : i]}</span>`).join('');
}
function fitSoon() { if (!UI.raf) UI.raf = requestAnimationFrame(fitLayout); }
/* Layout reads after a render, run together at the start of the next frame (before it is painted): one layout per step
   through a game instead of one for every read between DOM writes (3.18.4). The same key replaces an earlier wish. */
const AFTER = { fns: new Map(), raf: 0 };
function afterRender(key, fn) {
  AFTER.fns.set(key, fn);
  if (!AFTER.raf) AFTER.raf = requestAnimationFrame(() => { AFTER.raf = 0; const f = [...AFTER.fns.values()]; AFTER.fns.clear(); f.forEach(g => g()); });
}
// the review board's width without forcing a layout: kept up to date by a ResizeObserver (3.18.4)
function boardWidth(board) {
  if (!UI.boardRO && window.ResizeObserver) { UI.boardRO = new ResizeObserver(() => { UI.boardW = board.clientWidth; }); UI.boardRO.observe(board); }
  return UI.boardW || board.clientWidth;
}
window.addEventListener('resize', fitSoon);
if (window.matchMedia) matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (SET.theme === 'system') applySettings(); });

function applySettings() {
  const root = document.documentElement, [l, d] = BOARD_THEMES[SET.board] || BOARD_THEMES.green;
  const sysLight = window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches;
  root.dataset.theme = SET.theme === 'light' || (SET.theme === 'system' && sysLight) ? 'light' : 'dark';
  root.dataset.accent = SET.accent || 'brass'; root.dataset.density = SET.density || 'comfortable'; root.dataset.text = SET.textSize || 'normal';
  document.body.classList.toggle('reduce-motion', !!SET.reduceMotion);
  document.documentElement.classList.toggle('motion-ok', !!SET.motionOverride && !SET.reduceMotion);   // CSS: ignore the device's reduced-motion wish
  root.style.setProperty('--light', l); root.style.setProperty('--dark', d);
  root.style.setProperty('--hla', String(Math.max(0.15, Math.min(1, SET.hlIntensity / 100))));
  root.style.setProperty('--anim', SET.animate && !SET.reduceMotion ? SET.animMs + 'ms' : '0ms');
  document.body.classList.toggle('no-evalbar', !SET.evalBar);
  // the status bar / browser chrome takes the top bar's colour (matters for light theme on phones)
  const tc = document.querySelector('meta[name="theme-color"]'), panel = getComputedStyle(root).getPropertyValue('--panel').trim();
  if (tc && panel) tc.setAttribute('content', panel);
  fitLayout();
  if (S.game) renderAll();
}

/* ---------- sounds ----------
   Chess.com's default sound theme. Order of preference:
   1. embedded in this file (run `npm run sounds` once, then build) — works offline;
   2. played straight from Chess.com's CDN (needs internet);
   3. a synthesised fallback, so there is always some feedback.
   Kinds: move (bottom side), opponent, capture, check, castle, promote, end, start, illegal, good, bad. */
const SND_CDN = 'https://images.chesscomfiles.com/chess-themes/sounds/_MP3_/default/';
const SND_FILE = { move: 'move-self', opponent: 'move-opponent', capture: 'capture', check: 'move-check', castle: 'castle', promote: 'promote', end: 'game-end', start: 'game-start', illegal: 'illegal', bad: 'illegal', good: 'notify' };
let AC = null, SND_EMBED = null;
const SND_BUF = new Map();
function sndEmbedded() {
  if (SND_EMBED) return SND_EMBED;
  try { SND_EMBED = JSON.parse((document.getElementById('snd-data') || {}).textContent || '{}'); } catch (e) { SND_EMBED = {}; }
  return SND_EMBED;
}
function audioCtx() { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; }
// decode once and keep the AudioBuffer: instant, overlapping playback when stepping quickly through moves
function loadSound(name) {
  if (SND_BUF.has(name)) return SND_BUF.get(name);
  const url = sndEmbedded()[name] || (name.startsWith('wood/') ? null : SND_CDN + name + '.mp3');
  const p = !url ? Promise.resolve(null) : fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(b => audioCtx().decodeAudioData(b)).catch(() => null);
  SND_BUF.set(name, p);
  return p;
}
// rate/gain: small random variation so repeated sounds (stepping through moves) never sound mechanical
function playBuffer(buf, o = {}) {
  const ac = audioCtx(), s = ac.createBufferSource(), g = ac.createGain();
  s.buffer = buf; s.playbackRate.value = o.rate || 1; g.gain.value = SET.volume / 100 * (o.gain || 1);
  s.connect(g).connect(ac.destination); s.start();
}
/* Sound sets: 'wood' is this app's own (built in, offline, tools/sounds/synth.py); 'chesscom' is Chess.com's default
   theme, either built in by `npm run sounds` (personal use) or loaded from Chess.com's CDN when online.
   A wood sound may come in variants (move-self-1..3); one is picked at random each time. */
const soundTheme = () => (SET.soundTheme === 'chesscom' ? 'chesscom' : 'wood');
function soundKey(name) {
  if (soundTheme() !== 'wood') return name;
  const emb = sndEmbedded(), vars = [1, 2, 3, 4].map(k => `wood/${name}-${k}`).filter(k => emb[k]);
  if (vars.length) return vars[Math.floor(Math.random() * vars.length)];
  return emb['wood/' + name] ? 'wood/' + name : name;
}
// <audio> plays cross-origin files without CORS: used when fetch() of the CDN file is refused
function playElement(name) { const a = new Audio(sndEmbedded()[name] || SND_CDN + name + '.mp3'); a.volume = SET.volume / 100; return a.play(); }
function synthSound(kind) {
  const ac = audioCtx(), vol = SET.volume / 100 * 0.5, t = ac.currentTime;
  const tone = (freq, start, dur, type = 'sine', gain = 1) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t + start);
    if (type === 'triangle') o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + start + dur);
    g.gain.setValueAtTime(0.0001, t + start); g.gain.exponentialRampToValueAtTime(vol * gain, t + start + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
    o.connect(g).connect(ac.destination); o.start(t + start); o.stop(t + start + dur + 0.02);
  };
  if (kind === 'capture') { tone(300, 0, 0.11, 'triangle', 1); tone(180, 0.015, 0.12, 'square', 0.25); }
  else if (kind === 'check') { tone(660, 0, 0.09, 'sine', 0.8); tone(880, 0.09, 0.14, 'sine', 0.8); }
  else if (kind === 'good') { tone(660, 0, 0.1); tone(990, 0.1, 0.16); }
  else if (kind === 'bad' || kind === 'illegal') tone(240, 0, 0.18, 'sawtooth', 0.35);
  else tone(520, 0, 0.07, 'triangle', 0.9);
}
function playSound(kind) {
  if (!SET.sound) return;
  const grp = kind === 'opponent' || kind === 'castle' || kind === 'promote' ? 'move' : kind;
  if (grp === 'move' && !SET.soundMove || grp === 'capture' && !SET.soundCapture || grp === 'check' && !SET.soundCheck) return;
  const name = soundKey(SND_FILE[kind] || 'move-self'), wood = name.startsWith('wood/');
  const o = wood && /move-|capture/.test(name) ? { rate: 1 + (Math.random() - 0.5) * 0.06, gain: 1 + (Math.random() - 0.5) * 0.12 } : {};
  try { audioCtx(); loadSound(name).then(buf => (buf ? playBuffer(buf, o) : wood ? synthSound(kind) : playElement(name).catch(() => synthSound(kind)))); }
  catch (e) { /* audio unavailable */ }
}
// Chess.com's priority: check > promotion > castle > capture > move. "Own" = the side at the bottom of the board.
function moveSound(san, color, ownSide) {
  const own = ownSide != null ? ownSide : color == null || color === (S.flip ? 'b' : 'w');
  playSound(/[+#]/.test(san) ? 'check' : san.includes('=') ? 'promote' : /^O-O/.test(san) ? 'castle' : san.includes('x') ? 'capture' : own ? 'move' : 'opponent');
}
// warm the cache so the first move is not silent while its file loads
function preloadSounds() {
  if (!SET.sound) return;
  const names = ['move-self', 'move-opponent', 'capture', 'move-check', 'castle', 'promote', 'game-end', 'notify', 'illegal'];
  if (soundTheme() === 'wood') { const emb = sndEmbedded(); Object.keys(emb).filter(k => k.startsWith('wood/')).forEach(loadSound); }
  else names.forEach(loadSound);
}

/* ---------- position model ---------- */
const mainFen = i => (i === 0 ? (S.game.plies.length ? S.game.plies[0].fenBefore : S.game.startFen) : S.game.plies[i - 1].fenAfter);
const inVar = () => !!(S.v && S.v.at > 0);
function curFen() { return inVar() ? S.v.moves[S.v.at - 1].fenAfter : mainFen(S.idx); }
function curMove() { return S.res && !inVar() && S.idx > 0 ? S.res.moves[S.idx - 1] || null : null; }
function curPly() { return !inVar() && S.idx > 0 ? S.game.plies[S.idx - 1] : null; }
// repetition history for engine requests about the displayed position
function curHist() {
  const h = historyFor(S.game, S.v ? S.v.base : S.idx);
  if (!inVar()) return h;
  const add = S.v.moves.slice(0, S.v.at).map(m => m.uci);
  return { rootFen: h.rootFen, moves: h.moves.concat(add) };
}
// the move that led to the displayed position (for highlights and animation)
function lastMoveShown() {
  if (inVar()) { const m = S.v.moves[S.v.at - 1]; return { from: m.from, to: m.to, cls: m.evalr ? m.evalr.rec.cls : null, user: m.user }; }
  const pl = curPly(); if (!pl) return null;
  const r = curMove(); return { from: pl.from, to: pl.to, cls: r ? r.cls : null };
}
function sanLine(fen, ucis, max = 12) {
  const p = parseFen(fen), out = [];
  for (const u of ucis.slice(0, max)) {
    const m = parseUci(p, u); if (!m) break;
    const before = toFen(p), san = moveToSan(p, m), color = p.turn, full = p.full;
    makeMove(p, m); out.push({ uci: u, san, color, full, from: m.from, to: m.to, cap: m.cap, flag: m.flag, piece: m.piece, fenBefore: before, fenAfter: toFen(p) });
  }
  return out;
}

/* ---------- board ---------- */
function sqXY(s) { let f = s & 7, r = s >> 3; if (S.flip) { f = 7 - f; r = 7 - r; } return [f, 7 - r]; }
function arrowSvg(from, to, color, o = {}) {
  const pt = s => { const [x, y] = sqXY(s); return [x * 100 + 50, y * 100 + 50]; };
  const [x1, y1] = pt(from), [x2, y2] = pt(to), w = o.width || 18, op = o.opacity || 0.85;
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, ex = x2 - ux * 28, ey = y2 - uy * 28, hw = w * 1.45;
  return `<g opacity="${op}"><line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>` +
    `<polygon points="${x2},${y2} ${ex - uy * hw},${ey + ux * hw} ${ex + uy * hw},${ey - ux * hw}" fill="${color}"/></g>`;
}
const ringSvg = (s, color) => { const [x, y] = sqXY(s); return `<circle cx="${x * 100 + 50}" cy="${y * 100 + 50}" r="44" fill="none" stroke="${color}" stroke-width="7" opacity=".9"/>`; };
function renderCoordinates() {
  $('rankCoords').innerHTML = Array.from({ length: 8 }, (_, i) => `<span>${S.flip ? i + 1 : 8 - i}</span>`).join('');
  $('fileCoords').innerHTML = Array.from({ length: 8 }, (_, i) => `<span>${FILES[S.flip ? 7 - i : i]}</span>`).join('');
}
// anim = { from, to, flag, capPiece } animates the last move
function renderBoard(anim = null) {
  const board = $('board'), pos = parseFen(curFen()), lm = lastMoveShown();
  const hideBadge = S.retry && !S.retry.locked;
  const olds = [...board.querySelectorAll(':scope > .sq')];
  const targets = S.sel != null ? legalMoves(pos).filter(m => m.from === S.sel) : [];
  // a different position than the last render: arrival effects (highlight fade, badge pop, check shake) may play
  // the window lasts until the move has landed and the check shake is over; re-renders inside it keep the effects
  const fen = curFen(), now = performance.now();
  if (fen !== UI.boardFen) {
    UI.boardFen = fen; clearTimeout(UI.freshT);
    UI.freshUntil = motionOK() ? now + (pieceMotion() ? SET.animMs : 0) + 1000 : 0;
    if (UI.freshUntil) UI.freshT = setTimeout(() => board.classList.remove('fresh'), UI.freshUntil - now);
  }
  const fresh = now < (UI.freshUntil || 0);
  board.classList.toggle('fresh', fresh);
  const chk = checkInfo(pos), mkNew = UI.marks && UI.marks.fresh && UI.marks.fresh.startsWith('sq') ? UI.marks.takeFresh() : null;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 64; i++) {
    let r = 7 - (i >> 3), f = i & 7; if (S.flip) { r = 7 - r; f = 7 - f; }
    const s = r * 8 + f, d = document.createElement('div');
    d.className = 'sq ' + ((r + f) % 2 === 0 ? 'd' : 'l');
    d.dataset.sq = s;
    if (lm && SET.highlights && (s === lm.from || s === lm.to) && !hideBadge) { d.classList.add('hl'); if (lm.cls) d.style.setProperty('--hlc', CLS[lm.cls].color); }
    if (S.sel === s) d.classList.add('selsq');
    const mk = UI.marks && UI.marks.squareColor(s); if (mk) { d.classList.add('mk'); d.style.setProperty('--mk', mk); if (mkNew === 'sq' + s) d.classList.add('mknew'); }
    if (chk && chk.sq === s) d.classList.add('chk');
    const p = pos.b[s];
    const kc = chk && chk.sq === s ? (chk.mate ? ' mated' : fresh ? ' shake' : '') : '';
    if (p) d.insertAdjacentHTML('beforeend', `<span class="pc${S.drag && S.drag.from === s ? ' ghosted' : ''}${kc}"><img src="${pieceAsset(p)}" alt="${(isWhite(p) ? 'white ' : 'black ') + pname(p)}" draggable="false"></span>`);
    if (targets.some(m => m.to === s)) d.insertAdjacentHTML('beforeend', `<span class="${p ? 'tgt cap' : 'tgt'}"></span>`);
    if (lm && lm.cls && s === lm.to && SET.badges && !hideBadge) d.insertAdjacentHTML('beforeend', `<span class="badge" style="background:${CLS[lm.cls].color}">${CLS[lm.cls].sym}</span>`);
    // only squares that changed are replaced: a square left alone keeps its running animations (a piece still
    // landing, a king still shaking) when something else causes a re-render
    const sig = s + '|' + d.className + '|' + (d.getAttribute('style') || '') + '|' + d.innerHTML, old = olds[i];
    d.dataset.sig = sig;
    if (old && old.dataset.sig === sig && !(anim && pieceMotion())) continue;
    if (old) old.replaceWith(d); else frag.appendChild(d);
  }
  board.appendChild(frag);
  board.setAttribute('aria-label', `Chess board, ${pos.turn === 'w' ? 'White' : 'Black'} to move` + (chk ? (chk.mate ? ', checkmate' : ', in check') : '') + (lm ? `, last move ${sqName(lm.from)} to ${sqName(lm.to)}` : ''));
  renderCoordinates();
  renderArrows();
  if (anim && pieceMotion()) animateMove(anim);
  const top = S.flip ? 0 : 1;
  fillPlayer('pTop', top); fillPlayer('pBot', 1 - top);
  renderEvalBar();
}
function animateMove(a) {
  const board = $('board'), size = boardWidth(board) / 8, ms = SET.animMs;
  const pcAt = sq => board.querySelector(`.sq[data-sq="${sq}"] .pc:not(.capghost)`);
  const slide = (from, to, o = {}) => {
    const el = pcAt(to); if (!el) return null;
    const [x1, y1] = sqXY(from), [x2, y2] = sqXY(to), img = el.querySelector('img');
    const knight = /knight/.test(img ? img.alt : '') && !a.promo;
    slidePieceEl(el, (x1 - x2) * size, (y1 - y2) * size, size, ms, { knight, delay: o.delay });
    return el;
  };
  const el = slide(a.from, a.to);
  if (a.flag === 'k') slide(a.to + 1, a.to - 1, { delay: ms * 0.22 });   // the rook follows the king
  if (a.flag === 'q') slide(a.to - 2, a.to + 1, { delay: ms * 0.22 });
  if (el && a.promo) promotePopEl(el, ms);
  if (a.capPiece && SET.animCapture) {
    const capSq = a.flag === 'e' ? a.to + (isWhite(a.capPiece) ? 8 : -8) : a.to;
    const host = board.querySelector(`.sq[data-sq="${capSq}"]`);
    if (host) {
      host.insertAdjacentHTML('beforeend', `<span class="pc capghost"><img src="${pieceAsset(a.capPiece)}" alt=""></span><span class="impact"></span>`);
      const dir = sqXY(a.from)[0] <= sqXY(capSq)[0] ? 1 : -1;   // tips away from the attacker
      knockOverEl(host.querySelector('.capghost'), dir, ms);
    }
  }
}
function renderArrows() {
  let ar = '';
  const retryHide = S.retry && !S.retry.locked;
  if (S.threats && S.threatRes && S.threatRes.fen === curFen() && S.threatRes.r && S.threatRes.r.threats) {
    // threat view replaces the normal arrows so the board stays readable
    if (SET.arrowThreat) S.threatRes.r.threats.forEach((t, k) => {
      ar += arrowSvg(t.from, t.to, '#ff4d4d', { dash: '26 14', opacity: k ? 0.55 : 0.9, width: k ? 13 : 17 });
      if (t.target != null && t.target !== t.to) ar += ringSvg(t.target, '#ff4d4d');
    });
  } else if (!retryHide) {
    const showAlt = S.altArrows || S.hoverLine >= 0;
    if (showAlt && S.lines && S.lines.fen === curFen()) {
      S.lines.lines.forEach((L, k) => {
        if (!L.pv[0] || (S.hoverLine >= 0 && S.hoverLine !== k)) return;
        if (!SET.arrowAlt && S.hoverLine < 0) return;
        ar += arrowSvg(sqFrom(L.pv[0].slice(0, 2)), sqFrom(L.pv[0].slice(2, 4)), LINE_COLORS[k], { opacity: k ? 0.7 : 0.9, width: k ? 14 : 18 });
      });
    } else {
      const mv = curMove(), um = inVar() ? S.v.moves[S.v.at - 1] : null;
      const rec = mv || (um && um.evalr ? um.evalr.rec : null), played = mv ? curPly().uci : um ? um.uci : '';
      if (rec && rec.bestUci && rec.bestUci !== played && SET.arrowBest && (BAD.includes(rec.cls) || um)) ar += arrowSvg(sqFrom(rec.bestUci.slice(0, 2)), sqFrom(rec.bestUci.slice(2, 4)), '#37d8aa');
      if (rec && BAD.includes(rec.cls) && rec.replyUci && SET.arrowReply) ar += arrowSvg(sqFrom(rec.replyUci.slice(0, 2)), sqFrom(rec.replyUci.slice(2, 4)), '#fa412d', { opacity: 0.75, width: 15 });
    }
  }
  if (S.retry && S.retry.hint != null && !S.retry.locked) ar += ringSvg(S.retry.hint, '#ffd54a');
  if (UI.marks) ar += UI.marks.svg();
  $('arrows').innerHTML = ar;
}
function fillPlayer(id, side) {          // side 0 = white, 1 = black
  const h = S.game.headers, key = side ? 'Black' : 'White', c = side ? 'b' : 'w';
  const rt = h[key + 'Elo'] ? `<span class="rt">${esc(h[key + 'Elo'])}</span>` : '';
  const a = S.res && !S.res.partial ? S.res.accuracy[c] : null;
  const acc = a != null ? `<span class="tag" title="Accuracy in this game"><small>accuracy</small>${a.toFixed(1)}</span>` : '';
  $(id).innerHTML = `<span class="sw ${c}"></span><span class="pn">${esc(h[key] || key)}</span> ${rt}${acc}`;
}
function shownEval() {
  if (inVar()) {
    const m = S.v.moves[S.v.at - 1];
    if (m.evalr) return m.evalr.rec.evAfter;
    if (m.lineEval) return m.lineEval;
    return null;
  }
  if (S.res && S.res.evals[S.idx]) return S.res.evals[S.idx];
  return null;
}
/* The eval bar: White's share of the bar is White's winning chance (same value on every layout). Desktop: vertical,
   White's part grows from White's side of the board (bottom, or top when flipped). Phones: horizontal above the board,
   White's part grows from the left (from the right when the board is flipped), the number on the side ahead. */
function evalBarState(sc, flip) {
  if (!sc) return null;
  const w = sc.mate === 0 ? (sc.cp < 0 ? 0 : 100) : scoreToWin(sc);
  const whiteAhead = w > 50 || (w === 50 && !(sc.cp < 0));
  return { w, whiteAhead, label: fmtEval(sc), short: sc.mate != null && sc.mate !== 0 ? 'M' + Math.abs(sc.mate) : sc.mate === 0 ? (sc.cp < 0 ? '0-1' : '1-0') : Math.abs(sc.cp / 100).toFixed(1), flip: !!flip };
}
function renderEvalBar() {
  const bar = $('evalbar'), fill = $('evalfill'), txt = $('evaltxt'), sc = shownEval();
  const horiz = document.documentElement.dataset.w === 'phone';
  bar.classList.toggle('horiz', horiz);
  for (const k of ['top', 'bottom', 'left', 'right', 'width', 'height']) { fill.style[k] = ''; txt.style[k] = ''; }
  // the white part covers the bar and is scaled to White's share, from the side White plays from: a transform animates
  // without a layout on every frame (3.18.4)
  const share = p => {
    fill.style.transformOrigin = horiz ? (S.flip ? 'right center' : 'left center') : (S.flip ? 'center top' : 'center bottom');
    fill.style.transform = horiz ? `scaleX(${p / 100})` : `scaleY(${p / 100})`;
  };
  const st = !sc || (S.retry && !S.retry.locked) ? null : evalBarState(sc, S.flip);
  bar.setAttribute('role', 'meter'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100');
  if (!st) {
    share(50);
    txt.textContent = ''; bar.title = 'No evaluation yet';
    bar.setAttribute('aria-valuenow', '50'); bar.setAttribute('aria-valuetext', 'No evaluation yet');
    return;
  }
  const { w } = st;
  if (horiz) {
    share(w);
    // the number sits at the end of the side that is ahead
    const whiteSideLeft = !S.flip, atLeft = st.whiteAhead === whiteSideLeft;
    txt.style.left = atLeft ? '0' : 'auto'; txt.style.right = atLeft ? 'auto' : '0';
    txt.textContent = SET.evalBarNumbers ? (st.whiteAhead ? '+' : '−') + st.short.replace(/^[+-]/, '') : '';
  } else {
    share(w);
    txt.textContent = SET.evalBarNumbers ? st.label.replace('+M', 'M').replace('-M', 'M') : '';
    txt.style.top = S.flip ? (w > 50 ? '0' : 'auto') : (w > 50 ? 'auto' : '0');
    txt.style.bottom = S.flip ? (w > 50 ? 'auto' : '0') : (w > 50 ? '0' : 'auto');
  }
  txt.style.color = st.whiteAhead ? '#333' : '#eee';
  bar.title = 'Evaluation ' + st.label + ' (White’s view)';
  bar.setAttribute('aria-valuenow', String(Math.round(w)));
  bar.setAttribute('aria-valuetext', `Evaluation ${st.label} from White's side, White's winning chance ${Math.round(w)}%`);
}

/* ---------- planning marks, like Chess.com ----------
   Right-drag from one square to another: arrow (knight jumps get an L-shaped arrow). Right-click a square: highlight it.
   The same mark again removes it. Hold Shift for green, Ctrl (⌘) for red, Alt for blue; plain is orange (arrows) / red
   (squares). A left click on the board, or a different position, clears them all. Marks are per board. */
const MARK_COLORS = { arrow: { '': '#ffaa00', s: '#9fcf3f', c: '#eb6150', a: '#48c1f9' }, sq: { '': '#eb6150', s: '#9fcf3f', c: '#ffaa00', a: '#48c1f9' } };
const markMod = e => (e.shiftKey ? 's' : e.ctrlKey || e.metaKey ? 'c' : e.altKey ? 'a' : '');
/* o = { el: element receiving pointer events, squareAt(e) -> square|null, flip() -> bool, key() -> position id, redraw() } */
function makeMarks(o) {
  const M = { key: null, arrows: new Map(), squares: new Map(), drag: null, pick: null };
  const sync = () => { const k = o.key(); if (k !== M.key) { M.key = k; M.arrows.clear(); M.squares.clear(); M.drag = null; M.pick = null; } };
  M.any = () => { sync(); return !!(M.arrows.size || M.squares.size || M.drag); };
  M.clear = () => { const had = M.arrows.size || M.squares.size; M.arrows.clear(); M.squares.clear(); M.drag = null; if (had) o.redraw(); return had; };
  // the mark added last ('sq12' / '12-28'), so only it plays its entrance; t = when (for canvas boards)
  M.fresh = null; M.freshT = 0;
  M.takeFresh = () => { const f = M.fresh; M.fresh = null; return f; };
  M.toggleArrow = (from, to, mod = '') => { sync(); const k = from + '-' + to, c = MARK_COLORS.arrow[mod]; if (M.arrows.get(k) === c) M.arrows.delete(k); else { M.arrows.set(k, c); M.fresh = k; M.freshT = performance.now(); } };
  M.toggleSquare = (sq, mod = '') => { sync(); const c = MARK_COLORS.sq[mod]; if (M.squares.get(sq) === c) M.squares.delete(sq); else { M.squares.set(sq, c); M.fresh = 'sq' + sq; M.freshT = performance.now(); } };
  M.squareColor = sq => { sync(); return M.pick === sq ? MARK_COLORS.sq.c : M.squares.get(sq) || null; };
  // shapes in a 0..800 board space: [{ d: shaft path, head: polygon points, color }]
  M.arrowShapes = () => {
    sync();
    const list = [...M.arrows].map(([k, c]) => { const [f, t] = k.split('-').map(Number); return [f, t, c, k]; });
    if (M.drag && M.drag.to != null && M.drag.to !== M.drag.from) list.push([M.drag.from, M.drag.to, MARK_COLORS.arrow[M.drag.mod], '']);
    return list.map(([f, t, c, k]) => Object.assign(markArrowShape(f, t, o.flip(), c), { key: k }));
  };
  M.svg = () => {
    const fresh = M.fresh && !M.fresh.startsWith('sq') ? M.takeFresh() : null;
    return M.arrowShapes().map(a => `<g opacity=".8" class="mkarrow${a.key && a.key === fresh ? ' new' : ''}"><path d="${a.d}" pathLength="1" fill="none" stroke="${a.color}" stroke-width="${a.w}" stroke-linejoin="miter"/><polygon points="${a.head}" fill="${a.color}"/></g>`).join('');
  };
  M.paintCanvas = ctx => {   // after the pieces (arrows) — squares are painted by drawBoardCanvas under the pieces
    const k = ctx.canvas.width / 800, el = performance.now() - M.freshT, growing = M.fresh && el < 300 && motionOK();
    ctx.save(); ctx.scale(k, k);
    for (const a of M.arrowShapes()) {
      const p = growing && a.key === M.fresh ? clamp01(el / 200) : 1, ph = growing && a.key === M.fresh ? clamp01((el - 140) / 160) : 1;
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = ctx.fillStyle = a.color; ctx.lineWidth = a.w; ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
      if (p < 1) ctx.setLineDash([a.len * (1 - Math.pow(1 - p, 3)), a.len + 1]); else ctx.setLineDash([]);
      ctx.stroke(new Path2D(a.d)); ctx.setLineDash([]);
      if (ph > 0) {   // the head pops in once the shaft is nearly drawn
        const [tx, ty] = a.head.split(' ')[0].split(',').map(Number), s = ph < 1 ? 1 - Math.pow(1 - ph, 3) + 0.25 * Math.sin(Math.PI * ph) : 1;
        ctx.save(); ctx.globalAlpha = 0.8 * Math.min(1, ph * 2); ctx.translate(tx, ty); ctx.scale(Math.max(0.05, s), Math.max(0.05, s)); ctx.translate(-tx, -ty);
        ctx.fill(new Path2D('M' + a.head.replace(/ /g, ' L') + ' Z')); ctx.restore();
      }
    }
    ctx.restore();
    if (growing) requestAnimationFrame(() => o.redraw());
    else if (M.fresh && M.fresh.startsWith('sq') && el >= 300) M.fresh = null;
  };
  M.squareFresh = sq => (M.fresh === 'sq' + sq && motionOK() ? clamp01((performance.now() - M.freshT) / 200) : 1);
  o.el.addEventListener('contextmenu', e => e.preventDefault());
  /* Without dragging (WCAG 2.5.7) and on touch screens: long-press a square, then tap another square for an arrow,
     or the same square to mark it. The long-press cancels any piece pick-up it started; the taps that make the mark
     never reach the board (no move is made). */
  const LP_MS = 450, LP_MOVE = 8;
  let lp = null, swallow = false;
  const nameSq = s => 'abcdefgh'[s & 7] + ((s >> 3) + 1);
  const fireLongPress = () => {
    const s = lp.sq, id = lp.id; lp = null; sync();
    M.pick = s; swallow = true;
    try { o.el.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id, bubbles: true })); } catch (_) { /* old browser */ }
    if (o.unselect) o.unselect();
    if (navigator.vibrate) try { navigator.vibrate(12); } catch (_) { /* not allowed */ }
    if (typeof announce === 'function') announce(`Planning mark from ${nameSq(s)}: tap another square for an arrow, or ${nameSq(s)} again to mark it.`);
    o.redraw();
  };
  o.el.addEventListener('click', e => { if (swallow) { e.stopImmediatePropagation(); e.preventDefault(); swallow = false; } }, true);
  o.el.addEventListener('pointerdown', e => {
    if (M.pick != null && e.button === 0) {   // the tap that finishes a long-press mark
      e.preventDefault(); e.stopImmediatePropagation();
      const from = M.pick, s = o.squareAt(e); M.pick = null; swallow = true;
      if (s != null) { if (s === from) M.toggleSquare(from); else M.toggleArrow(from, s); }
      o.redraw();
      return;
    }
    if (e.button === 0) { const s = o.squareAt(e); if (lp) clearTimeout(lp.t); lp = s == null ? null : { sq: s, id: e.pointerId, x: e.clientX, y: e.clientY, t: setTimeout(fireLongPress, LP_MS) }; }
    if (e.button === 2) {
      const s = o.squareAt(e); if (s == null) return;
      e.preventDefault(); e.stopImmediatePropagation(); sync();
      M.drag = { from: s, to: s, mod: markMod(e) };
      try { o.el.setPointerCapture(e.pointerId); } catch (_) {}
    }
  }, true);
  o.el.addEventListener('pointermove', e => {
    if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > LP_MOVE) { clearTimeout(lp.t); lp = null; }
    if (!M.drag) return;
    const s = o.squareAt(e);
    if (s != null && s !== M.drag.to) { M.drag.to = s; o.redraw(); }
  });
  const endPress = e => {
    if (lp) { clearTimeout(lp.t); lp = null; if (e.type === 'pointerup') M.clear(); }   // a plain click clears the marks
    if (swallow) { e.stopImmediatePropagation(); if (e.type === 'pointercancel') swallow = false; else setTimeout(() => { swallow = false; }, 0); return true; }
    return false;
  };
  o.el.addEventListener('pointercancel', e => { if (lp) { clearTimeout(lp.t); lp = null; } }, true);
  o.el.addEventListener('pointerup', e => {
    if (e.button === 0 && endPress(e)) return;
    if (!M.drag || e.button !== 2) return;
    e.stopImmediatePropagation();
    const d = M.drag; M.drag = null; d.mod = markMod(e) || d.mod;
    const s = o.squareAt(e);
    if (s == null || s === d.from) M.toggleSquare(d.from, d.mod); else M.toggleArrow(d.from, s, d.mod);
    o.redraw();
  }, true);
  return M;
}
function markArrowShape(from, to, flip, color) {
  const pt = s => { let f = s & 7, r = s >> 3; if (flip) { f = 7 - f; r = 7 - r; } return [f * 100 + 50, (7 - r) * 100 + 50]; };
  const [x1, y1] = pt(from), [x2, y2] = pt(to), df = Math.abs((to & 7) - (from & 7)), dr = Math.abs((to >> 3) - (from >> 3));
  const w = 22, hl = 40, hw = 26;   // shaft width, head length, head half-width
  let pts;
  if ((df === 1 && dr === 2) || (df === 2 && dr === 1)) pts = df === 2 ? [[x1, y1], [x2, y1], [x2, y2]] : [[x1, y1], [x1, y2], [x2, y2]];   // knight: long leg first
  else pts = [[x1, y1], [x2, y2]];
  const [px, py] = pts[pts.length - 2], dx = x2 - px, dy = y2 - py, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
  const tipX = x2 - ux * 8, tipY = y2 - uy * 8, bx = tipX - ux * hl, by = tipY - uy * hl;   // tip slightly short of the centre
  const start = pts[0], sx = pts[1][0] - start[0], sy = pts[1][1] - start[1], sl = Math.hypot(sx, sy) || 1;
  const s0 = [start[0] + sx / sl * 20, start[1] + sy / sl * 20];   // start just off the centre of the first square
  const shaft = [s0, ...pts.slice(1, -1), [bx + ux, by + uy]];
  const r = v => Math.round(v * 10) / 10;
  let total = 0; for (let i = 1; i < shaft.length; i++) total += Math.hypot(shaft[i][0] - shaft[i - 1][0], shaft[i][1] - shaft[i - 1][1]);
  return { color, w, len: total, d: 'M' + shaft.map(([x, y]) => r(x) + ' ' + r(y)).join(' L'),
    head: `${r(tipX)},${r(tipY)} ${r(bx - uy * hw)},${r(by + ux * hw)} ${r(bx + uy * hw)},${r(by - ux * hw)}` };
}

/* ---------- board input: click-click or drag, with promotion ---------- */
function squareAt(x, y) {
  const b = $('board'), r = b.getBoundingClientRect(), k = b.offsetWidth ? r.width / b.offsetWidth : 1, sz = b.clientWidth * k / 8;   // k = interface zoom
  const cx = Math.floor((x - r.left - b.clientLeft * k) / sz), cy = Math.floor((y - r.top - b.clientTop * k) / sz);
  if (cx < 0 || cx > 7 || cy < 0 || cy > 7) return null;
  const f = S.flip ? 7 - cx : cx, rk = S.flip ? cy : 7 - cy;
  return rk * 8 + f;
}
function choosePromotion(to, color) {
  return new Promise(resolve => {
    const host = $('promo'), [x] = sqXY(to);
    host.innerHTML = ['q', 'r', 'b', 'n'].map(p => `<button data-p="${p}" title="${PNAME[p.toUpperCase()]}"><img src="${pieceAsset(color === 'w' ? p.toUpperCase() : p)}" alt="${PNAME[p.toUpperCase()]}"></button>`).join('') + '<button data-p="" class="x" title="Cancel">✕</button>';
    host.style.left = (x * 12.5) + '%'; host.hidden = false;
    host.style.top = sqXY(to)[1] < 4 ? '0' : 'auto'; host.style.bottom = sqXY(to)[1] < 4 ? 'auto' : '0';
    host.onclick = e => { const b = e.target.closest('button'); if (!b) return; host.hidden = true; host.onclick = null; resolve(b.dataset.p || null); };
  });
}
async function tryBoardMove(from, to) {
  const pos = parseFen(curFen()), cands = legalMoves(pos).filter(m => m.from === from && m.to === to);
  S.sel = null;
  if (!cands.length) { if (from !== to && S.dropped) playSound('illegal'); renderBoard(); return; }
  let m = cands[0];
  if (cands.length > 1) {
    const pr = await choosePromotion(to, pos.turn);
    if (!pr) { renderBoard(); return; }
    m = cands.find(c => c.promo === pr) || cands[0];
  }
  onBoardMove(uciOf(m), { dragged: !!S.dropped });
}
function canMoveFrom(s) {
  if (!S.game || (S.retry && S.retry.locked)) return false;
  const pos = parseFen(curFen()), p = pos.b[s];
  return !!p && (isWhite(p) ? 'w' : 'b') === pos.turn && legalMoves(pos).some(m => m.from === s);
}
function bindBoardInput() {
  const b = $('board');
  attachMoveInput(b.closest('.boardwrap') || b.parentElement, { label: 'Type a move', fen: () => curFen(), enabled: () => !!S.game && !(S.retry && S.retry.locked), onMove: m => onBoardMove(uciOf(m)) });
  UI.marks = makeMarks({ el: b, squareAt: e => squareAt(e.clientX, e.clientY), flip: () => !!S.flip, key: () => (S.game ? curFen() : ''), redraw: () => renderBoard(), unselect: () => { S.sel = null; } });
  b.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !S.game || !$('promo').hidden) return;
    const s = squareAt(e.clientX, e.clientY); if (s == null) return;
    if (S.sel != null && S.sel !== s && !canMoveFrom(s)) { S.dropped = false; tryBoardMove(S.sel, s); return; }
    if (!canMoveFrom(s)) { if (S.sel != null) { S.sel = null; renderBoard(); } return; }
    e.preventDefault();
    const wasSel = S.sel === s;
    S.sel = s;
    const pos = parseFen(curFen()), img = document.createElement('img');
    img.src = pieceAsset(pos.b[s]); img.className = 'dragimg';
    const sz = b.clientWidth / 8; img.style.width = img.style.height = sz + 'px';
    img.style.left = e.clientX / UI.z - sz / 2 + 'px'; img.style.top = e.clientY / UI.z - sz / 2 + 'px';
    S.drag = { from: s, img, moved: false, wasSel, x: e.clientX, y: e.clientY };
    renderBoard();
    document.body.appendChild(img);
    b.setPointerCapture(e.pointerId);
  });
  b.addEventListener('pointermove', e => {
    if (!S.drag) return;
    const sz = b.clientWidth / 8;
    if (Math.hypot(e.clientX - S.drag.x, e.clientY - S.drag.y) > 4) S.drag.moved = true;
    S.drag.img.style.left = e.clientX / UI.z - sz / 2 + 'px'; S.drag.img.style.top = e.clientY / UI.z - sz / 2 + 'px';
  });
  const end = e => {
    if (!S.drag) return;
    const d = S.drag; S.drag = null; d.img.remove();
    const s = squareAt(e.clientX, e.clientY);
    if (s != null && s !== d.from && d.moved) { S.dropped = true; tryBoardMove(d.from, s); return; }
    if (s === d.from && d.wasSel && !d.moved) S.sel = null;     // second click on the same piece deselects
    renderBoard();
  };
  b.addEventListener('pointerup', end);
  b.addEventListener('pointercancel', e => { if (S.drag) { S.drag.img.remove(); S.drag = null; renderBoard(); } });
}

/* The correct (engine's best) move is always shown in green bold italics. bestMv: a move on its own; hiBest: marks the
   move(s) inside a sentence (text is escaped here, so the result is safe HTML).

   Move references: every move written in a text can be hovered (mouse), focused (keyboard) or tapped (touch) to see the
   position it leads to (see the move preview below). hiBest(text, sans, ctx) links the moves it can identify for sure:
     - "12. Nxe5" / "12… Nxe5" / "12...Nxe5": the game's own move with that number;
     - any other move that is legal in one of ctx.fens (the position before the move being explained, then after it).
   A bare pawn move ("d4") is only linked when it has a move number or is one of `sans` (the best move), because the
   same letters are also used for squares ("the queen on d4"). Anything that cannot be resolved stays plain text. */
const bestMv = (san, ref) => (ref ? mvRefHtml(san, ref, 'bestmv') : `<span class="bestmv">${esc(san)}</span>`);
const SAN_RX = /(^|[^A-Za-z0-9#+=\-.…])(?:(\d{1,3})\s?(\.\.\.|…|\.)\s?)?(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8][+#]?|[a-h]x[a-h][1-8](?:=?[QRBN])?[+#]?|[a-h][1-8](?:=?[QRBN])?[+#]?)(?![A-Za-z0-9]|-[Oo])/g;
// ref = { fen: position before the move, uci }
function mvRefHtml(label, ref, cls = '') {
  return `<span class="mvref${cls ? ' ' + cls : ''}" tabindex="0" role="button" data-fen="${esc(ref.fen)}" data-uci="${esc(ref.uci)}" aria-label="${esc(label)}: show the position">${esc(label)}</span>`;
}
// a move of the current game (0-based ply index) as a reference
const plyRef = i => { const p = S.game && S.game.plies[i]; return p ? { fen: p.fenBefore, uci: p.uci || uciOf({ from: p.from, to: p.to, promo: p.promo || '' }) } : null; };
const plyRefHtml = (i, label) => { const p = S.game.plies[i], r = plyRef(i); return r ? mvRefHtml(label || `${moveNum(p.full, p.color)} ${p.san}`, r) : esc(label || ''); };
function resolveMove(num, dots, san, ctx, isBest) {
  const plain = san.replace(/[+#]$/, '');
  if (num && ctx.game) {
    const col = dots === '.' ? 'w' : 'b';
    const i = ctx.game.plies.findIndex(p => p.full === +num && p.color === col && p.san.replace(/[+#]$/, '') === plain);
    if (i >= 0) { const p = ctx.game.plies[i]; return { fen: p.fenBefore, uci: p.uci || uciOf({ from: p.from, to: p.to, promo: p.promo || '' }) }; }
  }
  if (!num && /^[a-h][1-8]/.test(san) && !isBest) return null;     // a bare pawn move could be a square name
  for (const fen of ctx.fens || []) {
    if (!fen) continue;
    try { const m = parseSan(parseFen(fen), plain); if (m) return { fen, uci: uciOf(m) }; } catch (e) { /* not legal here */ }
  }
  return null;
}
// context for the explanation of game move i: the position before it (alternatives), after it (replies), the game
const moveCtx = i => { const p = S.game && S.game.plies[i]; return p ? { fens: [p.fenBefore, p.fenAfter], game: S.game } : { game: S.game }; };
function hiBest(text, sans, ctx = null) {
  const list = (Array.isArray(sans) ? sans : [sans]).filter(Boolean).map(x => x.replace(/[+#]$/, ''));
  const src = String(text || ''); let out = '', last = 0;
  SAN_RX.lastIndex = 0;
  for (let m; (m = SAN_RX.exec(src));) {
    const [all, pre, num, dots, san] = m, start = m.index + pre.length, isBest = list.includes(san.replace(/[+#]$/, ''));
    const ref = ctx ? resolveMove(num, dots, san, ctx, isBest) : null;
    if (!ref && !isBest) continue;
    const label = src.slice(start, m.index + all.length);
    out += esc(src.slice(last, start)) + (ref ? mvRefHtml(label, ref, isBest ? 'bestmv' : '') : `<span class="bestmv">${esc(label)}</span>`);
    last = m.index + all.length;
  }
  return out + esc(src.slice(last));
}

/* Move preview: a small board showing the position after a referenced move (the move highlighted), next to the
   reference. Mouse: shown while hovering (and while the pointer is on the preview itself); keyboard: on focus;
   touch: a tap shows it, a tap elsewhere hides it. Esc always hides it (WCAG 1.4.13: dismissible, hoverable, persistent). */
const MVPOP = { el: null, ref: null, hideT: 0 };
function mvPopEl() {
  if (MVPOP.el) return MVPOP.el;
  const d = document.createElement('div');
  d.id = 'mvpop'; d.setAttribute('role', 'tooltip'); d.hidden = true;
  d.innerHTML = '<canvas width="400" height="400"></canvas><div class="mvcap"></div>';
  d.addEventListener('pointerenter', () => clearTimeout(MVPOP.hideT));
  d.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hideMovePreview(120); });
  document.body.appendChild(d);
  return (MVPOP.el = d);
}
function showMovePreview(ref) {
  const fen = ref.dataset.fen, uci = ref.dataset.uci;
  if (!fen || !uci) return;
  let p, m; try { p = parseFen(fen); m = parseUci(p, uci); } catch (e) { return; }
  if (!m) return;
  clearTimeout(MVPOP.hideT);
  const d = mvPopEl(), san = moveToSan(p, m), mover = p.turn, full = p.full;
  makeMove(p, m);
  const flip = S.view === 'puzzles' ? !!PZ.flip : S.view === 'play' ? !!PL.flip : !!S.flip;
  drawBoardCanvas(d.querySelector('canvas'), toFen(p), { hl: [m.from, m.to], hlColor: '#f7c631', flip });
  d.querySelector('.mvcap').textContent = `After ${moveNum(full, mover)} ${san}`;
  ref.setAttribute('aria-describedby', 'mvpop');
  if (MVPOP.ref && MVPOP.ref !== ref) MVPOP.ref.classList.remove('on');
  MVPOP.ref = ref; ref.classList.add('on');
  d.hidden = false;
  placeMovePreview();
  d.classList.remove('in'); void d.offsetWidth; d.classList.add('in');
}
// next to the reference, kept inside the window (above it when there is no room below); false when it is off screen.
// Worked out in window pixels; with the interface zoomed (big screens) left/top are scaled by the zoom, so they are
// divided by it: without that the preview opened far below and right of the move, often outside the window (3.18.7)
function placeMovePreview() {
  const d = MVPOP.el, ref = MVPOP.ref; if (!d || !ref || d.hidden) return true;
  const z = UI.z || 1, r = ref.getBoundingClientRect(), W = innerWidth, H = innerHeight, pw = d.offsetWidth * z, ph = d.offsetHeight * z;
  if (!ref.isConnected || r.bottom < 0 || r.top > H || (!r.width && !r.height)) return false;
  let x = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), W - pw - 8), y = r.bottom + 8;
  if (y + ph > H - 8) y = Math.max(8, r.top - ph - 8);
  d.style.left = x / z + 'px'; d.style.top = y / z + 'px';
  return true;
}
function hideMovePreview(delay = 0) {
  clearTimeout(MVPOP.hideT);
  const go = () => { if (MVPOP.el) MVPOP.el.hidden = true; if (MVPOP.ref) { MVPOP.ref.classList.remove('on'); MVPOP.ref.removeAttribute('aria-describedby'); } MVPOP.ref = null; };
  if (delay) MVPOP.hideT = setTimeout(go, delay); else go();
}
function initMovePreviews() {
  const refOf = e => e.target.closest && e.target.closest('.mvref');
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const r = refOf(e); if (r) showMovePreview(r); });
  document.addEventListener('pointerout', e => { if (e.pointerType !== 'mouse') return; const r = refOf(e); if (r && !r.contains(e.relatedTarget)) hideMovePreview(150); });
  document.addEventListener('focusin', e => { const r = refOf(e); if (r && r.matches(':focus-visible')) showMovePreview(r); });
  document.addEventListener('focusout', e => { if (refOf(e)) hideMovePreview(100); });
  // a tap (or click) on a reference toggles its preview and does nothing else (not the coach bubble behind it)
  document.addEventListener('click', e => {
    const r = refOf(e);
    if (r) { e.preventDefault(); e.stopPropagation(); if (MVPOP.ref === r && !MVPOP.el.hidden) hideMovePreview(); else showMovePreview(r); return; }
    if (MVPOP.ref && !(e.target.closest && e.target.closest('#mvpop'))) hideMovePreview();
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && MVPOP.ref) { hideMovePreview(); e.stopPropagation(); }
    else if ((e.key === 'Enter' || e.key === ' ') && refOf(e)) { e.preventDefault(); const r = refOf(e); if (MVPOP.ref === r) hideMovePreview(); else showMovePreview(r); }
  }, true);
  // scrolling moves the preview with its reference; it closes once the reference leaves the screen or the page
  addEventListener('scroll', () => { if (MVPOP.ref && !placeMovePreview()) hideMovePreview(); }, true);
  addEventListener('resize', () => { if (MVPOP.ref && !placeMovePreview()) hideMovePreview(); });
}
const fmtDate = ms => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/* small board images (collection thumbnails, PDF diagrams) drawn on a canvas */
function drawBoardCanvas(cv, fen, o = {}) {
  const sz = cv.width, q = sz / 8, ctx = cv.getContext('2d'), pos = parseFen(fen), [l, d] = BOARD_THEMES[SET.board] || BOARD_THEMES.green;
  const flip = !!o.flip, chk = checkInfo(pos);
  const mo = canvasMotion(cv, fen, pos, flip, o);   // o.animate + o.redraw: play the move that led here
  const xy = s => [(flip ? 7 - (s & 7) : s & 7) * q, (flip ? s >> 3 : 7 - (s >> 3)) * q];
  const img = p => PIECE_IMG[(isWhite(p) ? 'w' : 'b') + p.toLowerCase()];
  for (let s = 0; s < 64; s++) {
    const f = s & 7, r = s >> 3, [x, y] = xy(s);
    ctx.fillStyle = (f + r) % 2 ? l : d; ctx.fillRect(x, y, q, q);
    if (o.hl && o.hl.includes(s)) { ctx.save(); if (mo && mo.plan) ctx.globalAlpha = clamp01(mo.el / (mo.ms * 0.9)); ctx.fillStyle = (o.hlColor || '#f7c631') + '99'; ctx.fillRect(x, y, q, q); ctx.restore(); }
    if (chk && chk.sq === s) { ctx.save(); if (mo && mo.chk) ctx.globalAlpha = clamp01((mo.el - mo.shake0 + 60) / 220); ctx.fillStyle = CHECK_RED + 'cc'; ctx.fillRect(x, y, q, q); ctx.restore(); }
    const mk = o.marks && o.marks.squareColor(s);
    if (mk) {
      const t = o.marks.squareFresh ? o.marks.squareFresh(s) : 1, k = 0.6 + 0.4 * (1 - Math.pow(1 - t, 3));
      ctx.save(); ctx.globalAlpha = t; ctx.fillStyle = mk + 'cc'; ctx.fillRect(x + q * (1 - k) / 2, y + q * (1 - k) / 2, q * k, q * k); ctx.restore();
      if (t < 1) requestAnimationFrame(() => o.redraw && o.redraw());
    }
  }
  const plan = mo && mo.plan, moving = new Set(plan ? plan.moves.map(m => m.to).concat(plan.appear.map(a => a.sq)) : []);
  const drag = o.drag && pos.b[o.drag.from] ? o.drag : null;
  if (drag) {   // frame on the square under the pointer
    const cx = Math.floor(drag.x / q), cy = Math.floor(drag.y / q);
    if (cx >= 0 && cx < 8 && cy >= 0 && cy < 8) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = Math.max(2, q * 0.06); ctx.strokeRect(cx * q + ctx.lineWidth / 2, cy * q + ctx.lineWidth / 2, q - ctx.lineWidth, q - ctx.lineWidth); ctx.restore(); }
    moving.add(drag.from);
    const [gx, gy] = xy(drag.from); drawPieceAt(ctx, img(pos.b[drag.from]), gx, gy, q, { a: 0.3 });
  }
  // standing pieces (the king in check shakes; a mated king is tilted)
  for (let s = 0; s < 64; s++) {
    const p = pos.b[s]; if (!p || moving.has(s)) continue;
    const [x, y] = xy(s);
    if (chk && chk.sq === s) {
      let t = {};
      if (mo && mo.chk) { const sh = shakeAt((mo.el - mo.shake0) / mo.shakeMs); t = { dx: sh.x * q, r: sh.r }; if (chk.mate) t.r += MATE_TILT * clamp01((mo.el - mo.shake0 - mo.shakeMs * 0.85) / 220); }
      else if (chk.mate) t = { r: MATE_TILT };
      drawPieceAt(ctx, img(p), x, y, q, t);
    } else drawPieceAt(ctx, img(p), x, y, q);
  }
  if (plan) {
    const ms = mo.ms;
    for (const c of plan.caps) {   // knocked over, away from the attacker
      const [x, y] = xy(c.sq), att = plan.moves[0], dir = xy(att.from)[0] <= x ? 1 : -1, u = clamp01((mo.el - ms * 0.62) / (ms * 1.25));
      const tip = u < 0.28 ? (u / 0.28) : 1, fall = u < 0.28 ? 0 : easeIn2((u - 0.28) / 0.72);
      drawPieceAt(ctx, img(c.piece), x, y, q, { r: dir * (9 * tip + 59 * fall), dx: dir * 0.14 * q * fall, dy: 0.26 * q * fall - 0.03 * q * tip * (1 - fall), sx: 1 - 0.4 * fall, sy: 1 - 0.4 * fall, a: 1 - fall });
    }
    for (const a of plan.appear) { const [x, y] = xy(a.sq); drawPieceAt(ctx, img(a.piece), x, y, q, { a: clamp01(mo.el / ms) }); }
    plan.moves.forEach((m, k) => {
      const delay = k ? ms * 0.22 : 0, t = clamp01((mo.el - delay) / ms), [x1, y1] = xy(m.from), [x2, y2] = xy(m.to);
      const p = piecePath(t, /n/i.test(m.piece) && !m.promo), shown = m.promo && t >= TRAVEL ? m.promo : m.piece;
      let sx = p.sx, sy = p.sy;
      if (m.promo && t >= TRAVEL) { const v = clamp01((mo.el - ms * TRAVEL) / 340); const pop = v < 0.6 ? 0.5 + 0.66 * (v / 0.6) : 1.16 - 0.16 * ((v - 0.6) / 0.4); sx = sy = pop; }
      drawPieceAt(ctx, img(shown), x2, y2, q, { dx: (x1 - x2) * p.k, dy: (y1 - y2) * p.k - p.lift * q * 0.34, sx, sy, sh: p.sh });
    });
  }
  // the dragged piece, lifted under the pointer (drawn last, above everything)
  if (drag) drawPieceAt(ctx, img(pos.b[drag.from]), drag.x - q / 2, drag.y - q * 0.5, q, { sx: 1.12, sy: 1.12, sh: 0.9 });
}
