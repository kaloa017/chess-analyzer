/* Motion: how pieces, checks, planning marks and the interface move (needs chess + store; used by the UI files).

   Ideas, so the motion reads as chess rather than as a generic web transition:
     - a moving piece is lifted (it grows a little and casts a shadow), glides, and lands with a small squash;
       knights hop over the board in an arc; in castling the rook follows the king a beat later;
     - a captured piece is knocked over: it tips away from the attacker and drops off the board;
     - a promoted pawn travels as a pawn and turns into the new piece with a short pop;
     - a king in check gets a red square and a short, damped shake; a mated king is left tilted;
     - tab indicators move like an inchworm (the leading edge first, the trailing edge follows);
     - a new page lays its cards down one after another, slightly tilted, like cards placed on a table.
   Everything here is skipped when the user turns on Reduce motion (Settings) or the system asks for reduced motion
   (WCAG 2.3.3); colours and states still change, only the movement goes. */

const CHECK_RED = '#eb6150';                 // the same red as a plain right-click square mark (MARK_COLORS.sq[''])

/* Text contrast (WCAG 1.4.3): classification and rating colours are used as text on several surfaces (dark and light
   themes, the phone coach's white bubble). inkFor(colour, background) returns the colour itself when it already
   reaches 4.5:1 against the background, otherwise the nearest darker (light surfaces) or lighter (dark surfaces) shade
   that does, so every label keeps its hue. The background defaults to the current theme's panel colour. */
const INK_CACHE = new Map();
const hexRgb = h => { h = String(h).trim().replace('#', ''); if (h.length === 3) h = h.replace(/./g, c => c + c); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const relLum = rgb => { const c = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrastRatio = (a, b) => { const x = relLum(hexRgb(a)), y = relLum(hexRgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const surfaceBg = () => { try { return getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() || '#18191c'; } catch (e) { return '#18191c'; } };
function inkFor(hex, bg = surfaceBg(), min = 4.5) {
  if (!/^#?[0-9a-f]{3,6}$/i.test(String(hex).trim()) || !/^#?[0-9a-f]{3,6}$/i.test(String(bg).trim())) return hex;
  const key = hex + '|' + bg + '|' + min;
  if (INK_CACHE.has(key)) return INK_CACHE.get(key);
  const rgb = hexRgb(hex), toward = relLum(hexRgb(bg)) > 0.4 ? 0 : 255;
  let out = hex;
  for (let k = 0; k <= 20 && contrastRatio(out, bg) < min; k++) {
    const t = k / 20;
    out = '#' + rgb.map(v => Math.round(v + (toward - v) * t).toString(16).padStart(2, '0')).join('');
  }
  INK_CACHE.set(key, out);
  return out;
}
/* The current move's row (Review and Play move lists) and chip (phone move strip) are tinted with --accent-bg, a
   translucent accent laid over the panel or the page. That blend is the hardest background their coloured text meets
   (darker than the panel in light themes, lighter in dark ones), so curInk() inks against it, over both surfaces: the
   colour then reads on every row, and stepping through the moves can move the highlight without redrawing anything
   (3.18.0; before, a label like "Inaccuracy" on the current move could drop to 3.6:1). curInkVar('--bad') does the
   same for a theme colour. Inked colours are written into the HTML, so lists that keep their HTML between renders put
   inkKey() into their redraw key: a new theme, accent or layout mode (phones have their own dark palette) then draws
   them again. */
const CUR_INK = { key: '', bgs: [], vars: {} };
const inkKey = () => { const r = document.documentElement; return `${r.dataset.theme}|${r.dataset.accent}|${r.dataset.w === 'phone'}`; };
function tintOver(tint, base) {
  const m = String(tint).match(/rgba?\(([^)]+)\)/);
  if (!m || !/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(base).trim())) return base;
  const [r, g, b, a = 1] = m[1].split(',').map(Number), B = hexRgb(base);
  return '#' + [r, g, b].map((v, i) => Math.round(v * a + B[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
}
function curBgs() {
  const key = inkKey();
  if (CUR_INK.key !== key) {
    const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim(), tint = v('--accent-bg'), panel = v('--panel') || '#18191c';
    CUR_INK.key = key; CUR_INK.bgs = [tintOver(tint, panel), tintOver(tint, v('--bg') || panel)]; CUR_INK.vars = {};
  }
  return CUR_INK.bgs;
}
const curInk = hex => curBgs().reduce((c, bg) => inkFor(c, bg), hex);
function curInkVar(name) {
  curBgs();   // brings the cache up to date with the theme first
  return CUR_INK.vars[name] || (CUR_INK.vars[name] = curInk(getComputedStyle(document.documentElement).getPropertyValue(name).trim()));
}
// a theme colour for text on a chip: chips sit on --panel2, lighter than the panel in dark themes, so the colour is inked
// against it as well as against the panel and a highlighted row (the red loss chip was 4.3:1 in the dark theme; 3.18.4)
function chipInk(name) {
  curBgs();
  const k = name + '|chip';
  if (!CUR_INK.vars[k]) { const p2 = getComputedStyle(document.documentElement).getPropertyValue('--panel2').trim(); CUR_INK.vars[k] = p2 ? inkFor(curInkVar(name), p2) : curInkVar(name); }
  return CUR_INK.vars[k];
}
const systemReducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
// the app's own Reduce motion always wins; the device's wish is followed unless the user chose to animate anyway
const motionOK = () => !(SET.reduceMotion || (systemReducedMotion() && !SET.motionOverride));
const pieceMotion = () => SET.animate && SET.animMs > 0 && motionOK();

const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeInOut3 = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeIn2 = t => t * t;

/* Where a moving piece is at time t (0..1 of the move duration):
   k = remaining fraction of the offset (1 at the start square, 0 at the target), lift = height of the hop (0..1),
   sx/sy = scale (lift + landing squash), sh = shadow strength (0..1). */
const TRAVEL = 0.84;
function piecePath(t, knight) {
  if (t < TRAVEL) {
    const u = easeInOut3(t / TRAVEL), arc = Math.sin(Math.PI * u), s = 1 + (knight ? 0.13 : 0.07) * arc;
    return { k: 1 - u, lift: knight ? arc : 0, sx: s, sy: s, sh: arc };
  }
  const v = Math.sin(Math.PI * (t - TRAVEL) / (1 - TRAVEL));   // landing: a little wider and lower, then back
  return { k: 0, lift: 0, sx: 1 + 0.05 * v, sy: 1 - 0.06 * v, sh: 0 };
}
// damped king shake at time t (0..1): horizontal offset (fraction of a square) and rotation (degrees)
function shakeAt(t) {
  if (t <= 0 || t >= 1) return { x: 0, r: 0 };
  const d = Math.pow(1 - t, 1.6), w = Math.sin(t * Math.PI * 7);
  return { x: 0.06 * d * w, r: 6 * d * w };
}
const MATE_TILT = -12;   // degrees, the mated king stays like this

/* ---------- the review board (DOM pieces) ---------- */
// slide the piece element `el` from an offset (dx, dy px, relative to where it now stands) into place
function slidePieceEl(el, dx, dy, size, ms, o = {}) {
  const N = o.knight ? 18 : 12, frames = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = piecePath(t, o.knight);
    const y = dy * p.k - p.lift * size * 0.34;
    frames.push({ offset: t, transform: `translate(${(dx * p.k).toFixed(2)}px,${y.toFixed(2)}px) scale(${p.sx.toFixed(3)},${p.sy.toFixed(3)})`,
      filter: `drop-shadow(0 ${(p.sh * size * 0.1).toFixed(1)}px ${(p.sh * size * 0.06).toFixed(1)}px rgba(0,0,0,${(0.4 * p.sh).toFixed(2)}))` });
  }
  el.style.zIndex = 6; el.style.transformOrigin = '50% 88%';
  const a = el.animate(frames, { duration: ms, delay: o.delay || 0, easing: 'linear', fill: 'backwards' });
  const done = () => { el.style.zIndex = ''; };
  a.onfinish = done; a.oncancel = done;
  return a;
}
// knock a captured piece over: it tips away from the attacker (dir = +1 tips right, −1 left) and falls off
function knockOverEl(el, dir, ms) {
  el.style.transformOrigin = '50% 92%';
  const a = el.animate([
    { offset: 0, transform: 'none', opacity: 1 },
    { offset: 0.28, transform: `rotate(${dir * 9}deg) translateY(-3%)`, opacity: 1, easing: 'cubic-bezier(.5,0,.9,.5)' },
    { offset: 1, transform: `translate(${dir * 14}%,26%) rotate(${dir * 68}deg) scale(.6)`, opacity: 0 }
  ], { duration: ms * 1.25, delay: ms * 0.62, fill: 'both' });
  a.onfinish = () => el.remove();
  return a;
}
// a pawn arriving on the last rank turns into its new piece
function promotePopEl(el, ms) {
  const img = el.querySelector('img'); if (!img) return;
  const real = img.src, white = /^white/.test(img.alt || '');
  img.src = pieceAsset(white ? 'P' : 'p');
  setTimeout(() => {
    img.src = real;
    img.animate([{ transform: 'scale(.5)', filter: 'brightness(2.4)' }, { offset: 0.6, transform: 'scale(1.16)', filter: 'brightness(1.3)' }, { transform: 'none', filter: 'none' }],
      { duration: 340, easing: 'cubic-bezier(.3,.7,.4,1)' });
  }, ms * TRAVEL);
}

/* ---------- canvas boards (puzzles, play) ----------
   drawBoardCanvas(cv, fen, { animate: true, redraw }) compares the position with the one it drew last on that canvas.
   When one move (or castling, en passant, a promotion, an undo) separates them, it plays the same motion as the review
   board, frame by frame, by calling redraw() on the next animation frame until the motion is over. */
const CV_MOTION = new WeakMap();
function checkInfo(pos) {
  if (!inCheck(pos, pos.turn)) return null;
  const sq = pos.b.indexOf(pos.turn === 'w' ? 'K' : 'k');
  return sq < 0 ? null : { sq, mate: !legalMoves(pos).length };
}
// the moves that turn position A (board array) into B; null when it is not something one move explains
function diffBoards(A, B) {
  const gone = [], came = [];
  for (let s = 0; s < 64; s++) if (A[s] !== B[s]) { if (A[s]) gone.push(s); if (B[s]) came.push(s); }
  if (!came.length || came.length > 2 || gone.length > 3) return null;
  const used = new Set(), moves = [], appear = [];
  for (const t of came) {
    const p = B[t];
    let f = gone.find(s => !used.has(s) && A[s] === p), promo = null;
    if (f == null) { const pawn = isWhite(p) ? 'P' : 'p'; f = gone.find(s => !used.has(s) && A[s] === pawn && (t >> 3) % 7 === 0); if (f != null) promo = p; }
    if (f == null) { appear.push({ sq: t, piece: p }); continue; }
    used.add(f); moves.push({ from: f, to: t, piece: promo ? A[f] : p, promo });
  }
  if (!moves.length) return null;
  const caps = gone.filter(s => !used.has(s)).map(s => ({ sq: s, piece: A[s] }));
  // castling: the king first, the rook a beat later
  moves.sort((a, b) => (/k/i.test(b.piece) ? 1 : 0) - (/k/i.test(a.piece) ? 1 : 0));
  return { moves, caps, appear };
}
// the position `fen` with the move `uci` taken back (to show a move being played into a given position). A captured
// piece is not known, so its square is left empty; the side to move is swapped. Only the board is used.
function unmoveFen(fen, uci) {
  if (!uci || uci.length < 4) return null;
  const p = parseFen(fen), f = sqFrom(uci.slice(0, 2)), t = sqFrom(uci.slice(2, 4)), pc = p.b[t];
  if (!pc || p.b[f]) return null;
  p.b[f] = uci.length > 4 ? (isWhite(pc) ? 'P' : 'p') : pc; p.b[t] = '';
  if (/k/i.test(pc) && Math.abs((t & 7) - (f & 7)) === 2) { const row = t & 56, ks = (t & 7) === 6, rf = row + (ks ? 5 : 3), rt = row + (ks ? 7 : 0); p.b[rt] = p.b[rf]; p.b[rf] = ''; }
  p.turn = p.turn === 'w' ? 'b' : 'w'; p.ep = -1;
  return toFen(p);
}
// the next position change on this canvas appears without the slide (the piece was dragged there by hand)
function canvasNoSlide(cv) { const st = cv && CV_MOTION.get(cv); if (st) st.noSlide = true; }
/* Dragging a piece on a canvas board: o.drag = { from, x, y } (canvas pixels). The piece is lifted (a little bigger,
   with a shadow) under the pointer, its square keeps a faint ghost, and the square under the pointer gets a frame. */
function canvasDragPoint(cv, e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * cv.width, y: (e.clientY - r.top) / r.height * cv.height }; }
// motion state for this draw, or null when the board is still
function canvasMotion(cv, fen, pos, flip, o) {
  let st = CV_MOTION.get(cv);
  if (!st) { CV_MOTION.set(cv, { fen, flip, run: null, raf: 0 }); return null; }
  if (st.fen !== fen || st.flip !== flip) {
    const prev = st.fen, sameView = st.flip === flip;
    st.fen = fen; st.flip = flip; st.run = null; const noSlide = st.noSlide; st.noSlide = false; st._ns = noSlide;
    if (sameView && o.animate && o.redraw && pieceMotion()) {
      const plan = st._ns ? null : diffBoards(parseFen(prev).b, pos.b), chk = checkInfo(pos), ms = SET.animMs;
      if (plan || chk) {
        const moveEnd = plan ? ms * (plan.moves.length > 1 ? 1.1 : 1) : 0, capEnd = plan && plan.caps.length ? ms * 1.9 : 0;
        const shake0 = plan ? ms * 0.85 : 0, shakeMs = chk ? (chk.mate ? 640 : 480) : 0;
        st.run = { plan, chk, ms, t0: performance.now(), shake0, shakeMs, end: Math.max(moveEnd, capEnd, chk ? shake0 + shakeMs : 0) };
      }
    }
  }
  const run = st.run; if (!run) return null;
  const el = performance.now() - run.t0;
  if (el >= run.end) { st.run = null; return null; }
  if (!st.raf) st.raf = requestAnimationFrame(() => { st.raf = 0; o.redraw(); });
  return { ...run, el };
}
// draw a piece image with its foot at the bottom centre of the square, optionally moved / tilted / scaled
function drawPieceAt(ctx, im, x, y, q, t = {}) {
  if (!im || !im.complete) return;
  if (!t.dx && !t.dy && !t.r && !t.sx && !t.sy && t.a == null && !t.sh) { ctx.drawImage(im, x, y, q, q); return; }
  ctx.save();
  if (t.a != null) ctx.globalAlpha = t.a;
  if (t.sh) { ctx.shadowColor = `rgba(0,0,0,${0.4 * t.sh})`; ctx.shadowBlur = q * 0.12 * t.sh; ctx.shadowOffsetY = q * 0.1 * t.sh; }
  ctx.translate(x + q / 2 + (t.dx || 0), y + q * 0.88 + (t.dy || 0));
  if (t.r) ctx.rotate(t.r * Math.PI / 180);
  ctx.scale(t.sx || 1, t.sy || 1);
  ctx.drawImage(im, -q / 2, -q * 0.88, q, q);
  ctx.restore();
}

/* ---------- interface: tab indicators and page entrances ---------- */
/* Every .tabs bar and the main navigation get one indicator line that travels to the selected button. It moves like an
   inchworm: the edge in the direction of travel goes first and the other edge follows. */
const INK_BARS = '.tabs, #nav';
function placeInk(bar, instant) {
  const on = bar.querySelector(':scope > button.on, :scope > [role=tab][aria-selected=true]');
  let ink = bar.querySelector(':scope > .ink');
  if (!on || !bar.offsetParent) { if (ink) ink.style.opacity = '0'; return; }
  if (!ink) { ink = document.createElement('i'); ink.className = 'ink'; ink.setAttribute('aria-hidden', 'true'); bar.appendChild(ink); bar.classList.add('has-ink'); instant = true; }
  const l = on.offsetLeft, r = bar.scrollWidth - (on.offsetLeft + on.offsetWidth);
  const pl = parseFloat(ink.dataset.l), goingRight = !isNaN(pl) && l > pl;
  ink.style.transitionDelay = instant || !motionOK() ? '0ms,0ms' : goingRight ? '70ms,0ms' : '0ms,70ms';   // left, right
  ink.style.transition = instant || !motionOK() ? 'none' : '';
  ink.style.left = l + 'px'; ink.style.right = r + 'px'; ink.style.opacity = '1';
  ink.dataset.l = l;
}
let INK_RAF = 0;
function syncInks(instant) {
  cancelAnimationFrame(INK_RAF);
  INK_RAF = requestAnimationFrame(() => document.querySelectorAll(INK_BARS).forEach(b => placeInk(b, instant)));
}
function initMotionUi() {
  // indicators follow any change of the selected button, wherever it comes from (clicks, keys, re-rendered bars)
  const mo = new MutationObserver(recs => {
    for (const r of recs) {
      const t = r.target;
      if (r.attributeName === 'hidden') { syncInks(true); return; }
      if (t.nodeType === 1 && (t.closest && t.closest(INK_BARS) || r.type === 'childList' && [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches(INK_BARS) || n.querySelector && n.querySelector('.tabs'))))) { syncInks(false); return; }
    }
  });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'hidden'] });
  addEventListener('resize', () => syncInks(true));
  syncInks(true);
  // choosing another tab: its panel slides in from the side of the chosen tab
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.tabs > button, .tabs > [role=tab]');
    if (!b || b.classList.contains('on') || !motionOK()) return;
    const bar = b.parentElement, kids = [...bar.querySelectorAll(':scope > button, :scope > [role=tab]')];
    const cur = kids.findIndex(k => k.classList.contains('on')), dir = kids.indexOf(b) > cur ? 'r' : 'l';
    const sel = [...b.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
    setTimeout(() => {   // after the tab's own handler has rendered the new panel
      const nb = (sel && document.querySelector('.tabs > ' + sel)) || b, nbar = nb.parentElement;
      const panel = nbar.nextElementSibling || nbar.parentElement.nextElementSibling;
      if (!panel) return;
      panel.classList.remove('panel-in-r', 'panel-in-l'); void panel.offsetWidth; panel.classList.add('panel-in-' + dir);
      clearTimeout(panel._pT); panel._pT = setTimeout(() => panel.classList.remove('panel-in-' + dir), 320);
    }, 0);
  }, true);
}
// a page that just became visible lays its cards down one after another
function enterView(el) {
  if (!el || !motionOK()) return;
  el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
  clearTimeout(el._enterT); el._enterT = setTimeout(() => el.classList.remove('enter'), 900);
}

/* Classification icons on canvas boards: the same symbols as the review board (CLS[cls].sym, white on the class colour)
   instead of text characters, which looked different and depended on the device's fonts. The images load once
   (data: URLs, offline); `redraw` is called when one finishes loading. */
const CLS_ICON_IMG = {};
function clsIconImage(cls, redraw) {
  if (CLS_ICON_IMG[cls]) return CLS_ICON_IMG[cls];
  const svg = String((CLS[cls] || {}).sym || '').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" ').replace(/currentColor/g, '#fff');
  const im = new Image(); im.onload = () => redraw && redraw();
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return (CLS_ICON_IMG[cls] = im);
}
// a classification badge (circle + icon) centred at cx, cy with radius r
function drawClsBadge(ctx, cls, cx, cy, r, redraw) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = r * 0.5; ctx.shadowOffsetY = r * 0.12;
  ctx.fillStyle = CLS[cls].color; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
  ctx.restore();
  const im = clsIconImage(cls, redraw), s = r * 2 * 0.74;
  if (im.complete && im.naturalWidth) ctx.drawImage(im, cx - s / 2, cy - s / 2, s, s);
}

/* ---------- keyboard move entry (WCAG 2.1.1) ----------
   Every board gets a "Type a move" field. It is out of sight until it receives keyboard focus (Tab), then it appears
   over the bottom of the board. Accepts SAN (Nf3, exd5, O-O, e8=Q; lower-case piece letters and 0-0 are tolerated) or
   coordinates (g1f3, e7e8q). The result is announced in a live region; announce() is also used for moves played by the
   opponent / the bot / the engine, so screen-reader users hear what happened on the board. */
function announce(text) {
  let el = document.getElementById('srLive');
  if (!el) { el = document.createElement('div'); el.id = 'srLive'; el.className = 'sr-only'; el.setAttribute('aria-live', 'polite'); el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = ''; setTimeout(() => { el.textContent = text; }, 30);
}
// the whole position in words, for screen readers: "White to move, in check. White: king g1, queen d1, rooks a1 and f1,
// pawns a2, b2 and c3. Black: …" (pieces in the order king, queen, rooks, bishops, knights, pawns)
function describePosition(fen) {
  const p = parseFen(fen), side = c => (c === 'w' ? 'White' : 'Black'), list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const part = c => {
    const out = [];
    for (const t of 'KQRBNP') {
      const sq = []; for (let s = 0; s < 64; s++) if (p.b[s] === (c === 'w' ? t : t.toLowerCase())) sq.push(sqName(s));
      if (sq.length) out.push(`${PNAME[t]}${sq.length > 1 ? 's' : ''} ${list(sq)}`);
    }
    return `${side(c)}: ${out.join(', ')}.`;
  };
  const chk = checkInfo(p);
  return `${side(p.turn)} to move${chk ? (chk.mate ? ', checkmate' : ', in check') : !legalMoves(p).length ? ', stalemate' : ''}. ${part('w')} ${part('b')}`;
}
function parseTypedMove(pos, text) {
  const t = String(text || '').trim().replace(/\s+/g, '');
  if (!t) return null;
  if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(t)) return parseUci(pos, t.toLowerCase());
  let m = parseSan(pos, t);
  if (!m && /^[kqrbn]/.test(t)) m = parseSan(pos, t[0].toUpperCase() + t.slice(1));   // "nf3"
  return m;
}
/* host: the element to put the field in; o = { fen() -> current position, onMove(move), enabled() -> bool, label } */
function attachMoveInput(host, o) {
  if (!host || host.querySelector(':scope > .kbmove')) return;
  const id = 'kb' + Math.random().toString(36).slice(2, 8);
  const box = document.createElement('div');
  box.className = 'kbmove';
  box.innerHTML = `<label for="${id}">${esc(o.label || 'Type a move')}</label><input id="${id}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="e.g. Nf3, e4, O-O" aria-describedby="${id}h"><span id="${id}h" class="kbhint">Enter to play · ? reads the position · Esc to leave</span>`;
  host.appendChild(box);
  const inp = box.querySelector('input');
  inp.addEventListener('keydown', e => {
    e.stopPropagation();   // typing letters must not trigger the page shortcuts (F flips the board, A shows arrows…)
    if (e.key === 'Escape') { inp.value = ''; inp.blur(); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (inp.value.trim() === '?') { inp.value = ''; try { announce(describePosition(o.fen())); } catch (err) { /* no position */ } return; }
    if (o.enabled && !o.enabled()) { announce('You cannot move on this board right now.'); return; }
    let pos; try { pos = parseFen(o.fen()); } catch (err) { return; }
    const m = parseTypedMove(pos, inp.value);
    if (!m) { announce(`${inp.value.trim() || 'That'} is not a legal move here.`); inp.select(); return; }
    const san = moveToSan(pos, m);
    inp.value = '';
    announce(`You played ${san}.`);
    o.onMove(m);
  });
}
