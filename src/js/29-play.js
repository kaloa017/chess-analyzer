/* Play page: a free board where every move is classified live (Best, Inaccuracy, Blunder…), a position editor to set up
   any position, session and all-time statistics, and games against a local Stockfish bot at ten levels.
   The analysis engine classifies moves; the bot runs in its own engine instance so the two never disturb each other. */
const PL = {
  built: false, pos: null, startFen: START_FEN, hist: [], mode: 'free', level: 5, side: 'w', me: 'w', flip: false,
  sel: null, targets: [], down: null, edit: null, hint: null, over: null, thinking: false, bot: null, botP: null, gen: 0,
  showBotCls: true, open: 'engine', line: '', rep: null,
};
const PLAY_KEY = 'ca.play';
/* Bot levels. 1–5 play like a person: the engine lists its best candidate moves (MultiPV) and the bot picks one at
   random, weighted by how much each loses (`temp`: higher = sloppier; see humanPick). Now and then (`wild`) it plays
   a move it "didn't think through", favouring captures and checks, the moves a beginner notices first.
   Measured on 60 positions from real Chess.com games (13 Dec 2026), these play at about 52 / 56 / 67 / 79 / 83 %
   Chess.com-style accuracy (23 / 22 / 12 / 6 / 5 % of moves lose more than 20 win-%; levels 1–2 differ mostly in depth).
   6–9 use Stockfish's own Elo limiter (UCI_Elo); 10 is full strength. The Elo figures are rough guides, not measured. */
const BOT_LEVELS = [
  { name: 'Beginner', elo: '≈ 400', human: true, depth: 1, mpv: 12, temp: 35, wild: 0.35 },
  { name: 'Novice', elo: '≈ 600', human: true, depth: 2, mpv: 10, temp: 24, wild: 0.22 },
  { name: 'Casual', elo: '≈ 800', human: true, depth: 3, mpv: 8, temp: 16, wild: 0.12 },
  { name: 'Improver', elo: '≈ 1000', human: true, depth: 4, mpv: 6, temp: 11, wild: 0.06 },
  { name: 'Intermediate', elo: '≈ 1200', human: true, depth: 5, mpv: 5, temp: 7, wild: 0.03 },
  { name: 'Club player', elo: '≈ 1400', uci: 1400, ms: 300 },
  { name: 'Strong club', elo: '≈ 1700', uci: 1700, ms: 400 },
  { name: 'Expert', elo: '≈ 2000', uci: 2000, ms: 500 },
  { name: 'Master', elo: '≈ 2400', uci: 2400, ms: 700 },
  { name: 'Maximum', elo: '3000+', skill: 20, ms: 1000 },
];
const PL_GLYPH = { brilliant: '!!', great: '!', best: '★', excellent: '✓', good: '✓', book: '≡', forced: '→', inaccuracy: '?!', mistake: '?', miss: '×', blunder: '??' };
const plStore = () => { try { const v = JSON.parse(localStorage.getItem(PLAY_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
const plSave = v => { try { localStorage.setItem(PLAY_KEY, JSON.stringify(v)); } catch (e) { /* storage full or disabled */ } };

/* ---------- pure helpers (tested) ---------- */
// castling rights that fit the pieces on the board (kings and rooks on their starting squares)
function castlingFor(b) {
  return { K: b[4] === 'K' && b[7] === 'R', Q: b[4] === 'K' && b[0] === 'R', k: b[60] === 'k' && b[63] === 'r', q: b[60] === 'k' && b[56] === 'r' };
}
// is a position from the editor playable? returns an error text or null
function editorProblem(p) {
  const n = c => p.b.filter(x => x === c).length;
  if (n('K') !== 1 || n('k') !== 1) return 'Each side needs exactly one king.';
  for (let f = 0; f < 8; f++) if (/[pP]/.test(p.b[f] || '') || /[pP]/.test(p.b[56 + f] || '')) return 'Pawns cannot stand on the first or last rank.';
  if (n('P') > 8 || n('p') > 8) return 'A side cannot have more than eight pawns.';
  if (inCheck(p, OPP(p.turn))) return `${p.turn === 'w' ? 'Black' : 'White'} is in check but it is ${p.turn === 'w' ? 'White' : 'Black'}’s turn.`;
  return null;
}
// per-move accuracy from the change in winning chances (Lichess's published formula), for the session statistics
const plMoveAcc = lossPct => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, lossPct)) - 3.1669));
function plStats(hist, who) {
  const mv = hist.filter(h => h.rec && (!who || h.color === who) && h.rec.cls !== 'book' && h.rec.cls !== 'forced');
  const counts = {}; for (const h of hist) if (h.rec && (!who || h.color === who)) counts[h.rec.cls] = (counts[h.rec.cls] || 0) + 1;
  const acc = mv.length ? mv.reduce((a, h) => a + plMoveAcc((h.rec.wStdBest - h.rec.wStdAfter)), 0) / mv.length : null;
  return { counts, moves: mv.length, acc };
}

/* ---------- the bot's opening ----------
   engine: Stockfish decides · book: a random book move while the game is in theory (variety) · line: a named opening
   from the Lichess list, followed move by move (book moves after you leave it) · rep: the moves YOUR opponents played
   against you in your analysed games, weighted by how often (practise your own repertoire). */
let OPENING_LINES = null;
function openingLines() {
  if (OPENING_LINES) return OPENING_LINES;
  const out = []; let ucis = [];
  for (const rec of OPENINGS_DATA.split('\n')) {
    const [eco, name, shared, moves] = rec.split('|');
    ucis = ucis.slice(0, +shared).concat(moves ? moves.split(' ') : []);
    if (name) out.push({ eco, name, ucis: ucis.slice() });
  }
  return (OPENING_LINES = out);
}
const lineLabel = l => `${l.eco} ${l.name}`;
async function plLoadRepertoire() {
  const games = await Store.allGames().catch(() => []), me = myNameSet(SET), items = [];
  for (const g of games) {
    const side = me.has(String(g.white).toLowerCase()) ? 'w' : me.has(String(g.black).toLowerCase()) ? 'b' : null;
    if (!side) continue;
    try { const game = parsePgn(g.pgn); if (game.headers.FEN) continue; items.push({ sans: game.plies.slice(0, 24).map(p => p.san), side, result: 'draw', cls: [], gid: g.id }); } catch (e) { /* skip */ }
  }
  PL.rep = { w: openingTree(items.filter(i => i.side === 'w')), b: openingTree(items.filter(i => i.side === 'b')), n: items.length };
}
function plOpeningMove() {
  if (PL.open === 'engine' || PL.startFen !== START_FEN) return null;
  const done = PL.hist.map(h => h.uci), fen = toFen(PL.pos);
  if (PL.open === 'line') {
    const l = openingLines().find(x => lineLabel(x) === PL.line);
    if (l && done.length < l.ucis.length && done.every((u, i) => u === l.ucis[i])) return l.ucis[done.length];
  }
  if (PL.open === 'rep' && PL.rep) {
    let nd = PL.rep[PL.me];
    for (const h of PL.hist) { nd = nd && nd.kids.get(h.san); if (!nd) break; }
    const kids = nd ? [...nd.kids.values()] : [];
    if (kids.length) {
      let r = Math.random() * kids.reduce((a, k) => a + k.n, 0);
      const pick = kids.find(k => (r -= k.n) < 0) || kids[0];
      const m = legalMoves(PL.pos).find(x => moveToSan(PL.pos, x) === pick.san);
      if (m) return uciOf(m);
    }
  }
  const next = bookIndex().next.get(posKey(fen)) || [];        // any book move: variety while the game is in theory
  return next.length ? next[Math.floor(Math.random() * next.length)] : null;
}

/* ---------- page ---------- */
// Play's buttons: text on wide screens; on phones one row of icon tiles with short labels, so all seven fit
const PL_ICONS = {
  new: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4', undo: 'M9 13.5 4.5 9 9 4.5M4.5 9H15a5 5 0 0 1 0 10h-3',
  hint: 'M9.5 18h5M10.5 21h3M12 3.5a5.5 5.5 0 0 0-3.2 10c.4.3.7.8.7 1.3v.7h5v-.7c0-.5.3-1 .7-1.3a5.5 5.5 0 0 0-3.2-10z',
  flip: 'M7.5 4v16m0 0-3-3m3 3 3-3M16.5 20V4m0 0-3 3m3-3 3 3', edit: 'M4.5 19.5h3.8L19 8.8 15.2 5 4.5 15.7v3.8zM13.2 7l3.8 3.8',
  analyse: 'M4.5 4.5v15h15M8 15l3.5-4 3 2.5L19 8', pgn: 'M12 4.5V15m-4.5-4.5L12 15l4.5-4.5M5 19.5h14',
};
const plBtn = (id, ic, full, short, title, primary = false, disabled = false) =>
  `<button class="btn ${primary ? '' : 'ghost '}sm plb" id="${id}"${title ? ` title="${title}"` : ''}${disabled ? ' disabled' : ''} aria-label="${full}"><svg class="bi" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${PL_ICONS[ic]}"/></svg><span class="lf">${full}</span><span class="ls" aria-hidden="true">${short}</span></button>`;
function renderPlay() {
  const host = $('playBody');
  if (!PL.built) {
    host.innerHTML = `<div class="puzlay">
      <div class="puzleft"><div class="puzwho" id="plTop"></div><div class="cvframe"><div class="rk" id="plBoardRk"></div><canvas id="plBoard" width="800" height="800" aria-label="Play board"></canvas><div class="fl" id="plBoardFl"></div><div id="plPromo" class="plpromo" hidden></div></div><div class="puzwho" id="plBot"></div></div>
      <div class="puzright">
        <div class="panel"><div class="body" id="plCtl"></div></div>
        <div class="panel"><div class="body" id="plCard"></div></div>
        <div class="panel"><div class="panelhd">Moves</div><div class="body flush" id="plMoves"></div></div>
        <div class="panel"><div class="panelhd">Statistics</div><div class="body" id="plStats"></div></div>
      </div></div>`;
    const cv = $('plBoard');
    cv.addEventListener('contextmenu', e => { if (PL.edit) { e.preventDefault(); const s = plSquareAt(e); if (s != null) { PL.edit.b[s] = ''; plDraw(); } } });
    // planning arrows (not in the board editor, where right-click removes a piece)
    attachMoveInput(cv.parentElement, { label: 'Type your move', fen: () => toFen(PL.pos), enabled: () => !PL.edit && plMyTurn(), onMove: m => plTry(m.from, m.to) });
    PL.marks = makeMarks({ el: cv, squareAt: e => (PL.edit ? null : plSquareAt(e)), flip: () => !!PL.flip, key: () => (PL.edit ? 'edit' : PL.pos ? toFen(PL.pos) : ''), redraw: () => plDraw(), unselect: () => { PL.sel = null; PL.targets = []; PL.down = null; PL.drag = null; } });
    cv.addEventListener('pointerdown', plDown); cv.addEventListener('pointerup', plUp); cv.addEventListener('pointermove', plMove);
    cv.addEventListener('pointercancel', () => { PL.drag = null; PL.down = null; plDraw(); });
    PL.built = true;
    setupViewSheet('play', 'Moves & statistics', '☰  Moves & statistics', [$('plMoves').parentElement, $('plStats').parentElement], $('plCard').parentElement);
    if (!PL.pos) plNew();
    setTimeout(plDraw, 250);   // piece images may still be decoding
  }
  plRenderAll(); plResume();
}
// carry on after a pause (Play left while the bot was thinking, Edit position → Cancel on its turn): unfinished move
// labels are finished, and the bot moves if it is its turn (3.18.2; it used to wait for ever)
function plResume() {
  if (PL.edit || PL.over || PL.promo) return;
  for (const h of PL.hist) if (h.pending && h.cgen !== PL.gen) plClassify(h);
  if (PL.mode === 'bot' && !PL.thinking && PL.pos.turn !== PL.me) plBotMove();
}
function plRenderAll() { plCtl(); plCard(); plMovesList(); plStatsPanel(); plDraw(); fitSoon(); }
function plNew(fen = PL.startFen) {
  PL.gen++;
  Object.assign(PL, { startFen: fen, pos: parseFen(fen), hist: [], sel: null, targets: [], hint: null, over: null, thinking: false });
  if (PL.mode === 'bot') {
    PL.me = PL.side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : PL.side;
    PL.flip = PL.me === 'b';
    if (PL.pos.turn !== PL.me) plBotMove();
  }
  if (PL.built) plRenderAll();
}
function plCtl() {
  const el = $('plCtl'); if (!el) return;
  if (PL.edit) {
    el.innerHTML = `<div class="row"><b>Edit position</b><span class="sp" style="flex:1"></span><button class="btn sm" id="plEdDone">Done</button><button class="btn ghost sm" id="plEdCancel">Cancel</button></div>
      <p class="sm mute" style="margin:6px 0">Pick a piece, then click squares to place it (click again to remove). Right-click or the eraser removes a piece.</p>
      <div id="plPalette" class="plpal"></div>
      <div class="row tight"><label class="sm">To move <select id="plEdTurn"><option value="w"${PL.edit.turn === 'w' ? ' selected' : ''}>White</option><option value="b"${PL.edit.turn === 'b' ? ' selected' : ''}>Black</option></select></label>
        <button class="btn ghost xs" id="plEdStart">Start position</button><button class="btn ghost xs" id="plEdClear">Empty board</button></div>
      <div class="row tight" style="margin-top:6px"><input type="text" id="plEdFen" spellcheck="false" placeholder="…or paste a FEN" style="flex:1"><button class="btn ghost xs" id="plEdLoad">Load FEN</button></div>
      <div class="sm" id="plEdMsg" style="margin-top:4px"></div>`;
    $('plEdDone').onclick = plEditDone; $('plEdCancel').onclick = () => { PL.edit = null; plRenderAll(); plResume(); };
    $('plEdTurn').onchange = e => { PL.edit.turn = e.target.value; };
    $('plEdStart').onclick = () => { PL.edit = { ...parseFen(START_FEN), pick: PL.edit.pick }; plRenderAll(); };
    $('plEdClear').onclick = () => { const p = parseFen('8/8/8/8/8/8/8/8 w - - 0 1'); PL.edit = { ...p, pick: PL.edit.pick }; plDraw(); };
    $('plEdLoad').onclick = () => { try { const p = parseFen($('plEdFen').value.trim()); PL.edit = { ...p, pick: PL.edit.pick }; plRenderAll(); } catch (e) { $('plEdMsg').textContent = 'That FEN could not be read.'; } };
    return;
  }
  const lv = BOT_LEVELS[PL.level - 1];
  el.innerHTML = `<div class="seg wide" id="plMode" role="group" aria-label="Mode"><button data-m="free" class="${PL.mode === 'free' ? 'on' : ''}" aria-pressed="${PL.mode === 'free'}" title="Play both sides; every move is classified">Free play</button><button data-m="bot" class="${PL.mode === 'bot' ? 'on' : ''}" aria-pressed="${PL.mode === 'bot'}" title="Play against Stockfish at a chosen level">Play the bot</button></div>
    ${PL.mode === 'bot' ? `<details class="plbotset"${!isPhone() || PL.botSetOpen ? ' open' : ''}><summary>Bot: level ${PL.level} · ${esc(BOT_LEVELS[PL.level - 1].name)} · you play ${PL.side === 'w' ? 'White' : PL.side === 'b' ? 'Black' : 'random'} <span class="mute">· change</span></summary><div class="bform" style="margin-top:8px"><label>Level <select id="plLevel">${BOT_LEVELS.map((l, i) => `<option value="${i + 1}"${PL.level === i + 1 ? ' selected' : ''}>${i + 1} · ${l.name} (${l.elo})</option>`).join('')}</select></label>
      <label>You play <select id="plSide"><option value="w"${PL.side === 'w' ? ' selected' : ''}>White</option><option value="b"${PL.side === 'b' ? ' selected' : ''}>Black</option><option value="r"${PL.side === 'r' ? ' selected' : ''}>Random</option></select></label></div>
      <div class="bform" style="margin-top:6px"><label>The bot’s opening <select id="plOpen">${[['engine', 'Its own choice'], ['book', 'Any book opening (varied)'], ['line', 'A named opening…'], ['rep', 'My repertoire (what my opponents play)']].map(([v, l]) => `<option value="${v}"${PL.open === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        ${PL.open === 'line' ? `<label>Opening <input type="text" id="plLine" list="plLines" value="${esc(PL.line)}" placeholder="Type to search, e.g. Sicilian Najdorf" spellcheck="false"><datalist id="plLines">${openingLines().map(l => `<option value="${esc(lineLabel(l))}"></option>`).join('')}</datalist></label>` : ''}</div>
      ${PL.open === 'rep' ? `<p class="note" style="margin:4px 0 0">${PL.rep ? `From ${PL.rep.n} of your analysed games: the bot answers with the moves your opponents actually played, as often as they played them.` : 'Reading your games…'}</p>` : ''}
      ${PL.open === 'line' && PL.line && !openingLines().some(l => lineLabel(l) === PL.line) ? '<p class="note res-l" style="margin:4px 0 0">No opening with that name: pick one from the list.</p>' : ''}
      <label class="chk sm" style="margin-top:6px"><input type="checkbox" id="plBotCls" ${PL.showBotCls ? 'checked' : ''}> Classify the bot’s moves too</label></details>` : '<p class="sm mute" style="margin:8px 0 0">Move pieces for both sides. Each move is checked by Stockfish and labelled like in a game review.</p>'}
    <div class="row tight plbtns" style="margin-top:8px">${plBtn('plNewB', 'new', PL.mode === 'bot' ? 'New game' : 'Reset board', PL.mode === 'bot' ? 'New' : 'Reset', '', true)}${plBtn('plUndo', 'undo', 'Undo', 'Undo', 'Take back (←)', false, !PL.hist.length)}
      ${plBtn('plHint', 'hint', 'Hint', 'Hint', 'Show the engine’s best move (H)')}${plBtn('plFlip', 'flip', 'Flip', 'Flip', 'Flip the board (F)')}
      ${plBtn('plEdit', 'edit', 'Edit position', 'Edit', 'Set up any position')}${plBtn('plAnalyse', 'analyse', 'Analyse game', 'Analyse', 'Open this game in the review', false, !PL.hist.length)}${plBtn('plPgnB', 'pgn', 'PGN', 'PGN', 'Download the game as PGN (also copied)', false, !PL.hist.length)}</div>
    ${PL.mode === 'bot' ? `<p class="note" style="margin:6px 0 0">Level ${PL.level}: ${esc(lv.name)}, roughly ${esc(lv.elo)}. Ratings are rough guides; the bot runs on this computer.</p>` : ''}`;
  el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { if (PL.mode === b.dataset.m) return; PL.mode = b.dataset.m; plNew(); });
  const bs = el.querySelector('.plbotset'); if (bs) bs.ontoggle = () => { if (isPhone()) { PL.botSetOpen = bs.open; fitSoon(); } };
  if ($('plLevel')) $('plLevel').onchange = e => { PL.level = +e.target.value; plCtl(); };
  if ($('plSide')) $('plSide').onchange = e => { PL.side = e.target.value; plCtl(); };
  if ($('plBotCls')) $('plBotCls').onchange = e => { PL.showBotCls = e.target.checked; };
  if ($('plOpen')) $('plOpen').onchange = e => { PL.open = e.target.value; if (PL.open === 'rep' && !PL.rep) plLoadRepertoire().then(plCtl); plCtl(); };
  if ($('plLine')) $('plLine').onchange = e => { PL.line = e.target.value.trim(); plCtl(); };
  $('plNewB').onclick = () => plNew(PL.startFen);
  $('plUndo').onclick = plUndo; $('plHint').onclick = plHint; $('plFlip').onclick = () => { PL.flip = !PL.flip; plDraw(); };
  $('plEdit').onclick = () => { PL.gen++; PL.thinking = false; PL.edit = { ...clonePos(PL.pos), pick: 'Q' }; plRenderAll(); };
  $('plAnalyse').onclick = () => openGame(plPgn(), { flip: PL.flip });
  $('plPgnB').onclick = () => savePgn(plPgn() + '\n', `play_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.pgn`);
}
function plEditDone() {
  const e = PL.edit, p = clonePos(e); p.turn = e.turn; p.castle = castlingFor(p.b); p.ep = -1; p.half = 0; p.full = 1;
  const bad = editorProblem(p);
  if (bad) { $('plEdMsg').textContent = bad; return; }
  PL.edit = null;
  plNew(toFen(p));
}
// palette under the board while editing
function plPalette() {
  const el = $('plPalette'); if (!el) return;
  if (!PL.edit) return;
  const pcs = ['K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p'];
  el.innerHTML = pcs.map(c => `<button class="${PL.edit.pick === c ? 'on' : ''}" data-pc="${c}" title="${isWhite(c) ? 'White' : 'Black'} ${pname(c)}"><img src="${pieceAsset(c)}" alt="" draggable="false"></button>`).join('') +
    `<button class="${PL.edit.pick === '' ? 'on' : ''}" data-pc="" title="Eraser">✕</button>`;
  el.querySelectorAll('[data-pc]').forEach(b => b.onclick = () => { PL.edit.pick = b.dataset.pc; plPalette(); });
}

/* ---------- board input ---------- */
function plSquareAt(e) {
  const cv = $('plBoard'), r = cv.getBoundingClientRect();
  const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
  if (x < 0 || x > 7 || y < 0 || y > 7) return null;
  return PL.flip ? (y * 8 + (7 - x)) : ((7 - y) * 8 + x);
}
const plMyTurn = () => !PL.promo && !PL.over && !PL.thinking && (PL.mode === 'free' || PL.pos.turn === PL.me);
function plDown(e) {
  if (e.button !== 0) return;
  const sq = plSquareAt(e); if (sq == null) return;
  e.preventDefault();
  if (PL.edit) { PL.edit.b[sq] = PL.edit.b[sq] === PL.edit.pick ? '' : PL.edit.pick; plDraw(); return; }
  if (!plMyTurn()) return;
  PL.down = sq; PL.downAt = canvasDragPoint($('plBoard'), e);
  const own = PL.pos.b[sq] && colorOf(PL.pos.b[sq]) === PL.pos.turn;
  if (PL.sel != null && PL.targets.some(m => m.to === sq)) { plTry(PL.sel, sq); PL.down = null; return; }
  if (own) { PL.sel = sq; PL.targets = legalMoves(PL.pos).filter(m => m.from === sq); } else { PL.sel = null; PL.targets = []; }
  plDraw();
}
function plMove(e) {
  if (PL.edit || PL.down == null || PL.sel !== PL.down) return;
  const cv = $('plBoard'), pt = canvasDragPoint(cv, e);
  if (!PL.drag) { const s0 = PL.downAt; if (!s0 || Math.hypot(pt.x - s0.x, pt.y - s0.y) < cv.width * 0.012) return; try { cv.setPointerCapture(e.pointerId); } catch (_) {} }
  PL.drag = { from: PL.down, x: pt.x, y: pt.y };
  if (!PL.dragRaf) PL.dragRaf = requestAnimationFrame(() => { PL.dragRaf = 0; plDraw(); });
}
function plUp(e) {
  const dragged = !!PL.drag; PL.drag = null;
  if (e.button !== 0 || PL.edit || PL.down == null) { if (dragged) plDraw(); return; }
  const sq = plSquareAt(e), from = PL.down; PL.down = null;
  if (sq != null && sq !== from && PL.sel === from && PL.targets.some(m => m.to === sq)) { if (dragged) canvasNoSlide($('plBoard')); plTry(from, sq); }
  else if (dragged) plDraw();
}
function plTry(from, to) {
  const cands = legalMoves(PL.pos).filter(m => m.from === from && m.to === to);
  if (!cands.length) return;
  if (cands.length > 1 && cands.every(c => c.promo)) return plAskPromo(cands);
  plPlay(cands[0], 'me');
}
// promotion: choose queen, rook, bishop or knight (Esc or a click outside cancels)
function plAskPromo(cands) {
  const el = $('plPromo'), white = PL.pos.turn === 'w';
  PL.promo = cands;
  el.innerHTML = `<div class="box"><div class="sm mute">Promote to</div><div class="row tight">${['q', 'r', 'b', 'n'].map(k => { const pc = white ? k.toUpperCase() : k; return `<button data-pr="${k}" title="${pname(pc)}"><img src="${pieceAsset(pc)}" alt="${pname(pc)}" draggable="false"></button>`; }).join('')}</div><button class="link sm" data-pr="">Cancel</button></div>`;
  el.hidden = false;
  el.querySelectorAll('[data-pr]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const k = b.dataset.pr, m = k && cands.find(c => c.promo.toLowerCase() === k);
    el.hidden = true; PL.promo = null;
    if (m) plPlay(m, 'me'); else { PL.sel = null; PL.targets = []; plDraw(); }
  });
}
function plPlay(m, by) {
  const fenBefore = toFen(PL.pos), color = PL.pos.turn, san = moveToSan(PL.pos, m), uci = uciOf(m);
  makeMove(PL.pos, m);
  const h = { uci, san, color, by, fenBefore, fenAfter: toFen(PL.pos), from: m.from, to: m.to, rec: null, pending: true };
  PL.hist.push(h); PL.sel = null; PL.targets = []; PL.hint = null;
  moveSound(san, color, by === 'me');
  if (by !== 'me') announce(`${PL.mode === 'bot' ? 'The bot' : color === 'w' ? 'White' : 'Black'} played ${san}.`);
  plCheckOver();
  if (by === 'me' || PL.showBotCls || PL.mode === 'free') plClassify(h); else h.pending = false;
  plRenderAll();
  if (PL.mode === 'bot' && !PL.over && PL.pos.turn !== PL.me) plBotMove();
}
function plCheckOver() {
  const key = posKey(PL.pos), rep = [PL.startFen, ...PL.hist.map(h => h.fenAfter)].filter(f => posKey(f) === key).length;
  const st = positionStatus(PL.pos, rep);
  const end = st.over || st.claim;
  if (!end) return;
  const winner = st.over === 'checkmate' ? OPP(PL.pos.turn) : null;
  PL.over = { reason: end, winner };
  setTimeout(() => playSound('end'), 200);
  if (PL.mode === 'bot') {
    const s = plStore(), k = String(PL.level); s.bot = s.bot || {}; const r = s.bot[k] = s.bot[k] || { w: 0, d: 0, l: 0 };
    if (!winner) r.d++; else if (winner === PL.me) r.w++; else r.l++;
    plSave(s);
  }
}
async function plClassify(h) {
  const gen = h.cgen = PL.gen;
  try {
    const eng = await getEngine();
    const i = PL.hist.indexOf(h), prev = i > 0 ? PL.hist[i - 1] : null;
    const r = await evaluateUserMove(eng, h.fenBefore, h.uci, { depth: Math.min(SET.depth, 16), store: EvalStore, prevRec: prev && prev.rec ? { ...prev, ...prev.rec } : null });
    if (gen !== PL.gen) return;
    // opening theory: from the normal start position, as long as every move so far stayed in the book
    if (PL.startFen === START_FEN && isBookPos(h.fenAfter) && PL.hist.slice(0, i).every(x => x.rec && x.rec.cls === 'book')) {
      r.rec = { ...r.rec, cls: 'book', loss: 0 }; r.explain = { paras: [`${h.san} is a known opening move${bookName(h.fenAfter) ? ` (${bookName(h.fenAfter)})` : ''}.`], lines: [] };
    }
    h.rec = r.rec; h.explain = r.explain; h.pending = false;
    const s = plStore(); s.cls = s.cls || {}; s.cls[r.rec.cls] = (s.cls[r.rec.cls] || 0) + (h.by === 'me' || PL.mode === 'free' ? 1 : 0); plSave(s);
  } catch (e) { if (gen !== PL.gen) return; h.pending = false; h.err = e.message; }
  if (S.view === 'play') plRenderAll();
}
async function plBotMove() {
  const gen = PL.gen, lv = BOT_LEVELS[PL.level - 1], fen = toFen(PL.pos), start = PL.startFen, past = PL.hist.map(h => h.uci);
  PL.thinking = true; plCard();
  const t0 = Date.now();
  let uci = null;
  try {
    const legal = legalMoves(PL.pos), book = plOpeningMove();
    if (book && legal.some(m => uciOf(m) === book)) uci = book;
    else {
      if (!PL.botP) PL.botP = createEngine(SET.engine, null, { settings: SET, threads: 2, hash: 64 }).then(e => (PL.bot = e), err => { PL.botP = null; throw err; });
      const bot = await PL.botP;
      if (lv.human) {
        const r = await bot.analyse(start, lv.depth, { multipv: Math.min(lv.mpv, legal.length), movetime: 1500, moves: past });
        const moves = legal.map(m => { const p = parseFen(fen); makeMove(p, m); return { uci: uciOf(m), capture: !!m.cap, check: inCheck(p, p.turn) }; });
        uci = humanPick(r.lines, moves, lv);
      } else uci = await bot.play(start, { ...(lv.uci ? { elo: lv.uci, movetime: lv.ms } : { skill: lv.skill, depth: lv.depth, movetime: lv.ms || 1500 }), moves: past });
    }
  } catch (e) { if (gen === PL.gen) { PL.thinking = false; toast('The bot could not move: ' + e.message, 'err'); plCard(); } return; }
  const wait = Math.max(0, 450 - (Date.now() - t0));        // never answer instantly: it feels like a person thinking
  await new Promise(r => setTimeout(r, wait));
  if (gen !== PL.gen) return;
  PL.thinking = false;
  const m = uci && parseUci(PL.pos, uci);
  if (m) plPlay(m, 'bot'); else plRenderAll();
}
function plUndo() {
  if (!PL.hist.length) return;
  PL.gen++; PL.thinking = false;
  // against the bot, take back your move and its answer
  let n = PL.mode === 'bot' && PL.hist[PL.hist.length - 1].by === 'bot' && PL.hist.length >= 2 ? 2 : 1;
  PL.hist.splice(-n, n);
  PL.pos = parseFen(PL.hist.length ? PL.hist[PL.hist.length - 1].fenAfter : PL.startFen);
  PL.over = null; PL.sel = null; PL.targets = []; PL.hint = null;
  for (const h of PL.hist) if (h.pending) plClassify(h);      // classifications cancelled by the undo
  if (PL.mode === 'bot' && PL.pos.turn !== PL.me) plBotMove();
  plRenderAll();
}
async function plHint() {
  if (PL.over || PL.edit) return;
  const fen = toFen(PL.pos);
  try {
    const eng = await getEngine(), r = await evalPosition(eng, fen, Math.min(SET.depth, 16), { store: EvalStore, priority: 6 });
    if (toFen(PL.pos) !== fen || !r.lines[0] || !r.lines[0].pv[0]) return;
    const m = parseUci(PL.pos, r.lines[0].pv[0]); if (!m) return;
    PL.hint = { from: m.from, to: m.to, san: moveToSan(PL.pos, m), ev: whiteView(fen, r.lines[0].score) };
    plDraw(); plCard();
  } catch (e) { toast('No hint: ' + e.message, 'err'); }
}
function plPgn() {
  const h = { Event: 'Chess Analyzer Play', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'), White: PL.mode === 'bot' ? (PL.me === 'w' ? 'You' : `Bot level ${PL.level}`) : 'White', Black: PL.mode === 'bot' ? (PL.me === 'b' ? 'You' : `Bot level ${PL.level}`) : 'Black' };
  const res = PL.over ? (PL.over.winner === 'w' ? '1-0' : PL.over.winner === 'b' ? '0-1' : '1/2-1/2') : '*';
  if (PL.startFen !== START_FEN) { h.SetUp = '1'; h.FEN = PL.startFen; }
  h.Result = res;
  const p = parseFen(PL.startFen); let n = p.full, out = '';
  PL.hist.forEach((m, i) => { if (m.color === 'w') out += `${n}. `; else if (i === 0) out += `${n}... `; out += m.san + ' '; if (m.color === 'b') n++; });
  return Object.entries(h).map(([k, v]) => `[${k} "${v}"]`).join('\n') + '\n\n' + out + res;
}

/* ---------- side panels ---------- */
function plCard() {
  const el = $('plCard'); if (!el) return;
  if (PL.edit) { el.innerHTML = '<p class="sm mute" style="margin:0">Editing. Press Done to play from this position.</p>'; return; }
  const last = PL.hist[PL.hist.length - 1];
  let html = '';
  if (PL.over) {
    const r = PL.over, txt = r.winner ? `${r.winner === 'w' ? 'White' : 'Black'} wins by checkmate` : `Draw — ${DRAW_TEXT[r.reason] || r.reason}`;
    const you = PL.mode === 'bot' ? (r.winner ? (r.winner === PL.me ? ' — you won!' : ' — the bot won.') : '') : '';
    html += `<div class="plover ${r.winner && PL.mode === 'bot' ? (r.winner === PL.me ? 'won' : 'lost') : ''}"><b>${esc(txt)}${you}</b></div>`;
  }
  if (!last) html += `<p class="sm mute" style="margin:0">${PL.mode === 'bot' ? (PL.pos.turn === PL.me ? 'Your move.' : 'The bot is thinking…') : 'Make a move on the board. White starts.'}</p>`;
  else if (last.pending) html += `<div class="row"><span class="spin"></span><b>${esc(last.san)}</b><span class="mute sm">checking with Stockfish…</span></div>`;
  else if (last.rec) {
    const k = CLS[last.rec.cls], ex = last.explain || { paras: [] };
    html += `<div class="plverdict"><span class="big" style="background:${k.color}">${k.sym}</span><div><div class="ctitle" style="color:${inkFor(k.color)}">${last.by === 'bot' ? 'Bot: ' : ''}${esc(last.san)} — ${k.label}</div>
      <div class="csub"><span class="chip">${esc(fmtEval(last.rec.evBefore))} → ${esc(fmtEval(last.rec.evAfter))}</span>${BAD.includes(last.rec.cls) ? `<span class="chip bad" style="color:${chipInk('--bad')}">−${Math.round(last.rec.loss * 100)}%</span>` : ''}${last.rec.cls !== 'book' && last.rec.bestSan && last.rec.bestUci !== last.uci ? `<span class="chip">best ${esc(last.rec.bestSan)}</span>` : ''}</div>
      ${ex.paras.slice(0, 2).map(t => `<p class="sm">${hiBest(t, last.rec.bestSan, { fens: [last.fenBefore, last.fenAfter] })}</p>`).join('')}</div></div>`;
  } else if (last.err) html += `<p class="sm mute">${esc(last.san)}: could not be checked (${esc(last.err)}).</p>`;
  else html += `<p class="sm"><b>${esc(last.san)}</b></p>`;
  if (PL.thinking && last) html += '<p class="sm mute" style="margin:6px 0 0"><span class="spin"></span> The bot is thinking…</p>';
  if (PL.hint) html += `<p class="sm" style="margin:6px 0 0">Hint: ${bestMv(PL.hint.san)} <span class="chip">${esc(fmtEval(PL.hint.ev))}</span></p>`;
  el.innerHTML = html;
}
function plMovesList() {
  const el = $('plMoves'); if (!el) return;
  if (!PL.hist.length) { el.innerHTML = '<div class="empty sm">No moves yet.</div>'; return; }
  el.innerHTML = `<div class="mlistc">${PL.hist.map((h, i) => {
    const k = h.rec ? CLS[h.rec.cls] : null;
    const ic = h.rec ? icon(h.rec.cls) : h.pending ? '<span class="ico pend" title="Checking…"></span>' : '<span class="ico pend"></span>';
    return `<div class="mr${i === PL.hist.length - 1 ? ' cur' : ''}"><span class="no">${h.color === 'w' || i === 0 ? moveNum(parseFen(h.fenBefore).full, h.color) : ''}</span>${ic}<span class="san"${k && PL_GLYPH[h.rec.cls] && BAD.concat(['brilliant', 'great']).includes(h.rec.cls) ? ` style="color:${curInk(k.color)}"` : ''}>${esc(h.san)}</span><span class="cl">${k ? k.label : ''}${h.by === 'bot' ? ' · bot' : ''}</span><span class="val">${h.rec && BAD.includes(h.rec.cls) ? '−' + Math.round(h.rec.loss * 100) + '%' : ''}</span><span></span><span></span></div>`;
  }).join('')}</div>`;
  el.scrollTop = el.scrollHeight;
}
function plStatsPanel() {
  const el = $('plStats'); if (!el) return;
  const who = PL.mode === 'bot' ? [[PL.me, 'You']] : [['w', 'White'], ['b', 'Black']];
  const row = ([c, label]) => {
    const s = plStats(PL.hist, c);
    return `<div class="plsrow"><b>${label}</b> <span class="mute sm">${s.moves} move${s.moves === 1 ? '' : 's'}${s.acc != null ? ` · accuracy ≈ ${s.acc.toFixed(1)}` : ''}</span>
      <div class="plcnt">${['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder'].map(k => `<span title="${CLS[k].label}" class="${s.counts[k] ? '' : 'z'}">${icon(k)}${s.counts[k] || 0}</span>`).join('')}</div></div>`;
  };
  const st = plStore(), all = st.cls || {}, tot = Object.values(all).reduce((a, b) => a + b, 0);
  const bot = st.bot || {}, played = Object.entries(bot).filter(([, r]) => r.w + r.d + r.l);
  el.innerHTML = `<div class="sect" style="margin-top:0">This session</div>${who.map(row).join('')}
    <div class="sect">All time</div><div class="sm">${tot ? `${tot} classified moves: ${['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'].map(k => `${all[k] || 0} ${CLS[k].label.toLowerCase()}`).join(' · ')}${all.blunder ? ` · ${(100 * all.blunder / tot).toFixed(1)}% blunders` : ''}` : 'Nothing yet.'}</div>
    ${played.length ? `<div class="sect">Against the bot</div><table class="cnt sm">${played.sort((a, b) => a[0] - b[0]).map(([k, r]) => `<tr><td>Level ${k} · ${esc(BOT_LEVELS[k - 1].name)}</td><td class="n"><span class="res-w">${r.w}W</span> <span class="res-d">${r.d}D</span> <span class="res-l">${r.l}L</span></td></tr>`).join('')}</table>` : ''}
    <p class="note" style="margin:8px 0 0">Accuracy here uses Lichess’s per-move formula on the change in winning chances, a quick estimate.</p>
    ${PL.edit ? '' : '<details class="manage"><summary>Manage training data</summary><div class="row tight"><button class="btn ghost sm danger" id="plReset">Reset all-time statistics</button></div></details>'}`;
  // not while editing a position: the editor shows Done and Cancel, not record resets
  if ($('plReset')) $('plReset').onclick = () => { if (!confirm('Reset the Play statistics (classified moves and results against the bot)?')) return; plSave({}); plStatsPanel(); };
}

/* ---------- drawing ---------- */
function plDraw() {
  const cv = $('plBoard'); if (!cv) return;
  plPalette();
  const pos = PL.edit || PL.pos, fen = toFen(pos), last = !PL.edit && PL.hist[PL.hist.length - 1];
  drawBoardCanvas(cv, fen, { hl: last ? [last.from, last.to] : [], hlColor: last && last.rec ? CLS[last.rec.cls].color : '#f7c631', flip: PL.flip, marks: PL.edit ? null : PL.marks, animate: !PL.edit, redraw: plDraw, drag: PL.edit ? null : PL.drag });
  const ctx = cv.getContext('2d'), q = cv.width / 8;
  const xy = s => [(PL.flip ? 7 - (s & 7) : s & 7) * q, (PL.flip ? s >> 3 : 7 - (s >> 3)) * q];
  if (PL.sel != null) { const [x, y] = xy(PL.sel); ctx.fillStyle = 'rgba(120,200,60,.45)'; ctx.fillRect(x, y, q, q); }
  for (const m of PL.targets) {
    const [x, y] = xy(m.to); ctx.fillStyle = 'rgba(20,20,20,.22)'; ctx.beginPath();
    if (PL.pos.b[m.to] || m.flag === 'e') { ctx.arc(x + q / 2, y + q / 2, q * 0.5, 0, TAU); ctx.moveTo(x + q / 2 + q * 0.4, y + q / 2); ctx.arc(x + q / 2, y + q / 2, q * 0.4, 0, TAU, true); } else ctx.arc(x + q / 2, y + q / 2, q * 0.15, 0, TAU);
    ctx.fill('evenodd');   // a full ring: outer circle minus a complete inner circle
  }
  if (PL.hint) {   // arrow for the hint
    const [x0, y0] = xy(PL.hint.from), [x1, y1] = xy(PL.hint.to), a = Math.atan2(y1 - y0, x1 - x0), cx0 = x0 + q / 2, cy0 = y0 + q / 2, cx1 = x1 + q / 2, cy1 = y1 + q / 2;
    ctx.strokeStyle = ctx.fillStyle = 'rgba(78,190,120,.85)'; ctx.lineWidth = q * 0.16; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx0, cy0); ctx.lineTo(cx1 - Math.cos(a) * q * 0.35, cy1 - Math.sin(a) * q * 0.35); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx1, cy1); ctx.lineTo(cx1 - Math.cos(a - 0.5) * q * 0.45, cy1 - Math.sin(a - 0.5) * q * 0.45); ctx.lineTo(cx1 - Math.cos(a + 0.5) * q * 0.45, cy1 - Math.sin(a + 0.5) * q * 0.45); ctx.fill();
  }
  if (last && last.rec) {   // classification badge on the moved piece, like the review board
    const [x, y] = xy(last.to), r = q * 0.2, cx = x + q - r * 0.9, cy = y + r * 0.9;
    drawClsBadge(ctx, last.rec.cls, cx, cy, r, plDraw);
  }
  if (PL.marks && !PL.edit) PL.marks.paintCanvas(ctx);
  cvCoords('plBoard', PL.flip);
  const top = $('plTop'), bot = $('plBot');
  if (top && bot) {
    const lowColor = PL.flip ? 'b' : 'w', name = c => (PL.mode === 'bot' ? (c === PL.me ? 'You' : `Bot · level ${PL.level}`) : c === 'w' ? 'White' : 'Black');
    const tm = c => (!PL.edit && !PL.over && pos.turn === c ? ' — to move' : '');
    top.textContent = name(OPP(lowColor)) + tm(OPP(lowColor)); bot.textContent = name(lowColor) + tm(lowColor);
  }
}
function playPause() { PL.gen++; PL.thinking = false; if (PL.bot && PL.bot.stop) PL.bot.stop(); }

/* ---------- keyboard: ← undo, H hint, F flip, N new game ---------- */
document.addEventListener('keydown', e => {
  if (S.view !== 'play' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
  const k = e.key.toLowerCase();
  if (PL.promo) { if (k === 'escape') { $('plPromo').hidden = true; PL.promo = null; } else { const b = $('plPromo').querySelector(`[data-pr="${k}"]`); if (b && k) b.click(); } return; }
  if (k === 'arrowleft' && !PL.edit) { e.preventDefault(); plUndo(); }
  else if (k === 'h') { e.preventDefault(); plHint(); }
  else if (k === 'f') { PL.flip = !PL.flip; plDraw(); }
  else if (k === 'n' && !PL.edit) plNew(PL.startFen);
});
