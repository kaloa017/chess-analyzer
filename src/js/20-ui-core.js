/* UI core: shared state, settings application, the interactive board (click/drag, promotion, animation),
   sounds, arrows and the evaluation bar. Review-specific logic lives in 21-review.js. */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
const moveNum = (ply, color) => `${Math.ceil(ply / 2)}${color === 'w' ? '.' : '…'}`;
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
  const mode = W <= 640 ? 'phone' : W <= 1100 ? 'narrow' : 'wide';
  root.dataset.w = mode; root.dataset.pz = W <= 860 ? 'stack' : '';
  const set = (k, v) => root.style.setProperty(k, v + 'px');
  set('--vw', W); set('--vh', H);
  const top = document.querySelector('.topbar'), topH = top ? top.offsetHeight : 46, ev = SET.evalBar ? 26 : 0;
  const cap = +SET.boardMax > 0 ? +SET.boardMax : 1400, clamp = (v, a, b) => Math.round(Math.max(a, Math.min(b, v)));
  // the board column's own chrome (player rows, graph, toolbar) is measured once it is on screen
  const left = $('left'), frame = $('boardFrame');
  if (left && frame && !$('view-review').hidden && frame.offsetHeight) UI.chrome = left.offsetHeight - frame.offsetHeight;
  const chrome = UI.chrome || 200, freeH = H - topH - 40 - chrome;
  const sideW = clamp(W * 0.28, 360, 520);
  let sq;
  if (mode === 'wide') sq = Math.min(W - 36 - 22 - sideW - ev, freeH, cap);
  else if (mode === 'narrow') sq = Math.min(W - 36 - ev, Math.max(340, freeH), cap);
  else sq = W - 20 - ev;
  set('--sq', clamp(sq, 240, 4000)); set('--sidew', sideW);
  set('--pzw', clamp(W <= 860 ? Math.min(W - 40, Math.max(300, H - topH - 150)) : Math.min(W - 40 - 20 - 320, H - topH - 150, cap), 260, 4000));
}
function fitSoon() { if (!UI.raf) UI.raf = requestAnimationFrame(fitLayout); }
window.addEventListener('resize', fitSoon);
if (window.matchMedia) matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (SET.theme === 'system') applySettings(); });

function applySettings() {
  const root = document.documentElement, [l, d] = BOARD_THEMES[SET.board] || BOARD_THEMES.green;
  const sysLight = window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches;
  root.dataset.theme = SET.theme === 'light' || (SET.theme === 'system' && sysLight) ? 'light' : 'dark';
  root.dataset.accent = SET.accent || 'brass'; root.dataset.density = SET.density || 'comfortable'; root.dataset.text = SET.textSize || 'normal';
  document.body.classList.toggle('reduce-motion', !!SET.reduceMotion);
  root.style.setProperty('--light', l); root.style.setProperty('--dark', d);
  root.style.setProperty('--hla', String(Math.max(0.15, Math.min(1, SET.hlIntensity / 100))));
  root.style.setProperty('--anim', SET.animate && !SET.reduceMotion ? SET.animMs + 'ms' : '0ms');
  document.body.classList.toggle('no-evalbar', !SET.evalBar);
  document.body.classList.toggle('no-coords', !SET.coords);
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
  const p = fetch(sndEmbedded()[name] || SND_CDN + name + '.mp3').then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(b => audioCtx().decodeAudioData(b)).catch(() => null);
  SND_BUF.set(name, p);
  return p;
}
function playBuffer(buf) {
  const ac = audioCtx(), s = ac.createBufferSource(), g = ac.createGain();
  s.buffer = buf; g.gain.value = SET.volume / 100;
  s.connect(g).connect(ac.destination); s.start();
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
  const name = SND_FILE[kind] || 'move-self';
  try { audioCtx(); loadSound(name).then(buf => (buf ? playBuffer(buf) : playElement(name).catch(() => synthSound(kind)))); }
  catch (e) { /* audio unavailable */ }
}
// Chess.com's priority: check > promotion > castle > capture > move. "Own" = the side at the bottom of the board.
function moveSound(san, color, ownSide) {
  const own = ownSide != null ? ownSide : color == null || color === (S.flip ? 'b' : 'w');
  playSound(/[+#]/.test(san) ? 'check' : san.includes('=') ? 'promote' : /^O-O/.test(san) ? 'castle' : san.includes('x') ? 'capture' : own ? 'move' : 'opponent');
}
// warm the cache so the first move is not silent while its file loads
function preloadSounds() { if (SET.sound) for (const n of ['move-self', 'move-opponent', 'capture', 'move-check', 'castle', 'promote', 'game-end']) loadSound(n); }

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
  [...board.querySelectorAll('.sq')].forEach(e => e.remove());
  const targets = S.sel != null ? legalMoves(pos).filter(m => m.from === S.sel) : [];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 64; i++) {
    let r = 7 - (i >> 3), f = i & 7; if (S.flip) { r = 7 - r; f = 7 - f; }
    const s = r * 8 + f, d = document.createElement('div');
    d.className = 'sq ' + ((r + f) % 2 === 0 ? 'd' : 'l');
    d.dataset.sq = s;
    if (lm && SET.highlights && (s === lm.from || s === lm.to) && !hideBadge) { d.classList.add('hl'); if (lm.cls) d.style.setProperty('--hlc', CLS[lm.cls].color); }
    if (S.sel === s) d.classList.add('selsq');
    const p = pos.b[s];
    if (p) d.insertAdjacentHTML('beforeend', `<span class="pc${S.drag && S.drag.from === s ? ' ghosted' : ''}"><img src="${pieceAsset(p)}" alt="${(isWhite(p) ? 'white ' : 'black ') + pname(p)}" draggable="false"></span>`);
    if (targets.some(m => m.to === s)) d.insertAdjacentHTML('beforeend', `<span class="${p ? 'tgt cap' : 'tgt'}"></span>`);
    if (lm && lm.cls && s === lm.to && SET.badges && !hideBadge) d.insertAdjacentHTML('beforeend', `<span class="badge" style="background:${CLS[lm.cls].color}">${CLS[lm.cls].sym}</span>`);
    // coordinates printed inside the edge squares (left file column: ranks; bottom row: files)
    if ((i & 7) === 0) d.insertAdjacentHTML('beforeend', `<span class="crd r">${r + 1}</span>`);
    if (i >> 3 === 7) d.insertAdjacentHTML('beforeend', `<span class="crd f">${FILES[f]}</span>`);
    frag.appendChild(d);
  }
  board.appendChild(frag);
  board.setAttribute('aria-label', `Chess board, ${pos.turn === 'w' ? 'White' : 'Black'} to move` + (lm ? `, last move ${sqName(lm.from)} to ${sqName(lm.to)}` : ''));
  renderCoordinates();
  renderArrows();
  if (anim && SET.animate && SET.animMs > 0) animateMove(anim);
  const top = S.flip ? 0 : 1;
  fillPlayer('pTop', top); fillPlayer('pBot', 1 - top);
  renderEvalBar();
}
function animateMove(a) {
  const board = $('board'), size = board.clientWidth / 8;
  const slide = (from, to) => {
    const el = board.querySelector(`.sq[data-sq="${to}"] .pc`); if (!el) return;
    const [x1, y1] = sqXY(from), [x2, y2] = sqXY(to);
    el.style.transition = 'none'; el.style.transform = `translate(${(x1 - x2) * size}px,${(y1 - y2) * size}px)`; el.style.zIndex = 6;
    void el.offsetWidth;
    el.style.transition = `transform ${SET.animMs}ms cubic-bezier(.2,.7,.3,1)`; el.style.transform = '';
    setTimeout(() => { el.style.zIndex = ''; }, SET.animMs + 20);
  };
  slide(a.from, a.to);
  if (a.flag === 'k') slide(a.to + 1, a.to - 1);
  if (a.flag === 'q') slide(a.to - 2, a.to + 1);
  if (a.capPiece && SET.animCapture) {
    const capSq = a.flag === 'e' ? a.to + (isWhite(a.capPiece) ? 8 : -8) : a.to;
    const host = board.querySelector(`.sq[data-sq="${capSq}"]`);
    if (host) host.insertAdjacentHTML('beforeend', `<span class="pc capghost" style="animation-duration:${Math.max(160, SET.animMs * 1.6)}ms"><img src="${pieceAsset(a.capPiece)}" alt=""></span>`);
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
  $('arrows').innerHTML = ar;
}
function fillPlayer(id, side) {          // side 0 = white, 1 = black
  const h = S.game.headers, key = side ? 'Black' : 'White', c = side ? 'b' : 'w';
  const rt = h[key + 'Elo'] ? `<span class="rt">${esc(h[key + 'Elo'])}</span>` : '';
  const a = S.res && !S.res.partial ? S.res.accuracy[c] : null;
  const acc = a != null ? `<span class="tag" title="Accuracy in this game"><small>accuracy</small>${a.toFixed(1)}</span>` : '';
  $(id).innerHTML = `<span class="sw ${c}"></span>${esc(h[key] || key)} ${rt}${acc}`;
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
function renderEvalBar() {
  const fill = $('evalfill'), txt = $('evaltxt'), sc = shownEval();
  if (!sc || (S.retry && !S.retry.locked)) { fill.style.height = '50%'; txt.textContent = ''; $('evalbar').title = 'No evaluation yet'; return; }
  const w = sc.mate === 0 ? (sc.cp < 0 ? 0 : 100) : scoreToWin(sc);
  fill.style.height = w + '%';
  fill.style.top = S.flip ? '0' : 'auto'; fill.style.bottom = S.flip ? 'auto' : '0';
  const label = fmtEval(sc).replace('+M', 'M').replace('-M', 'M');
  txt.textContent = SET.evalBarNumbers ? label : '';
  $('evalbar').title = 'Evaluation ' + fmtEval(sc) + ' (White’s view)';
  txt.style.color = w > 50 ? '#333' : '#eee';
  txt.style.top = S.flip ? (w > 50 ? '0' : 'auto') : (w > 50 ? 'auto' : '0');
  txt.style.bottom = S.flip ? (w > 50 ? 'auto' : '0') : (w > 50 ? '0' : 'auto');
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

/* ---------- brilliant celebration ---------- */
function celebrateBrilliant() {
  if (!SET.celebrate) return;
  const board = $('board'), coach = $('coach'), fx = $('brilliantFx');
  const sparkles = Array.from({ length: 22 }, (_, i) => {
    const angle = (i / 22) * Math.PI * 2 - Math.PI / 2;
    const x = (50 + Math.cos(angle) * 43).toFixed(1), y = (50 + Math.sin(angle) * 43).toFixed(1);
    const glyph = i % 4 === 0 ? '✦' : i % 3 === 0 ? '✧' : '·';
    return `<i style="--x:${x}%;--y:${y}%;--turn:${100 + i * 37}deg;animation-delay:${(i % 4) * 28}ms">${glyph}</i>`;
  }).join('');
  board.classList.remove('brilliant-hit'); coach.classList.remove('brilliant-coach');
  fx.innerHTML = sparkles;
  void board.offsetWidth;
  board.classList.add('brilliant-hit'); coach.classList.add('brilliant-coach');
  clearTimeout(celebrateBrilliant.t);
  celebrateBrilliant.t = setTimeout(() => { board.classList.remove('brilliant-hit'); coach.classList.remove('brilliant-coach'); fx.innerHTML = ''; }, 1350);
}

/* The correct (engine's best) move is always shown in green bold italics. bestMv: a move on its own; hiBest: marks the
   move(s) inside a sentence (text is escaped here, so the result is safe HTML). */
const bestMv = san => `<span class="bestmv">${esc(san)}</span>`;
function hiBest(text, sans) {
  const t = esc(text), list = (Array.isArray(sans) ? sans : [sans]).filter(Boolean).map(x => esc(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!list.length) return t;
  return t.replace(new RegExp('(^|[^A-Za-z0-9#+=\\-])(' + list.sort((a, b) => b.length - a.length).join('|') + ')(?![A-Za-z0-9]|-[Oo])', 'g'), (m, a, b) => `${a}<span class="bestmv">${b}</span>`);
}
const fmtDate = ms => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/* small board images (collection thumbnails, PDF diagrams) drawn on a canvas */
function drawBoardCanvas(cv, fen, o = {}) {
  const sz = cv.width, q = sz / 8, ctx = cv.getContext('2d'), pos = parseFen(fen), [l, d] = BOARD_THEMES[SET.board] || BOARD_THEMES.green;
  const flip = !!o.flip;
  for (let s = 0; s < 64; s++) {
    let f = s & 7, r = s >> 3; const x = (flip ? 7 - f : f) * q, y = (flip ? r : 7 - r) * q;
    ctx.fillStyle = (f + r) % 2 ? l : d; ctx.fillRect(x, y, q, q);
    if (o.hl && o.hl.includes(s)) { ctx.fillStyle = (o.hlColor || '#f7c631') + '99'; ctx.fillRect(x, y, q, q); }
    const p = pos.b[s];
    if (p) { const im = PIECE_IMG[(isWhite(p) ? 'w' : 'b') + p.toLowerCase()]; if (im && im.complete) ctx.drawImage(im, x, y, q, q); }
  }
}
