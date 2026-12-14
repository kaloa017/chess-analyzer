/* Review page: navigation, variations (engine lines and your own moves), alternative lines, opponent threats,
   the coach card and the Review / Moves / How-it-works panels. */
const plyRec = i => ({ ...S.game.plies[i], ...(S.res && S.res.moves[i] ? S.res.moves[i] : {}) });
const sideName = side => esc(S.game.headers[side === 'w' ? 'White' : 'Black'] || (side === 'w' ? 'White' : 'Black'));
const whiteView = (fen, sc) => (fen.split(' ')[1] === 'w' ? sc : flipScore(sc));

/* ---------- navigation ---------- */
function goto(i, o = {}) {
  if (!S.game) return;
  const n = Math.max(0, Math.min(S.game.plies.length, i)), fwd = n === S.idx + 1 && !inVar();
  S.v = null; S.sel = null;
  S.idx = n;
  let anim = null;
  if (fwd && !o.noAnim) { const p = S.game.plies[n - 1]; anim = { from: p.from, to: p.to, flag: p.flag, capPiece: p.cap, promo: p.promo || (p.uci || '').slice(4) }; }
  if (fwd) {
    const p = S.game.plies[n - 1];
    if (!RENDER.defer || performance.now() - (goto.snd || 0) > 90) { goto.snd = performance.now(); moveSound(p.san, p.color); }   // no sound pile-up while a key repeats
    if (n === S.game.plies.length && /^(1-0|0-1|1\/2-1\/2)$/.test(S.game.result || '')) setTimeout(() => playSound('end'), 180);
  }
  // screen readers hear the move that is now shown (and its label), at most every 250 ms while a key repeats
  if (n && performance.now() - (goto.say || 0) > 250) {
    goto.say = performance.now();
    const p = S.game.plies[n - 1], m = S.res && S.res.moves[n - 1];
    announce(`${moveNum(p.full, p.color)} ${p.san}${m ? ', ' + CLS[m.cls].label.toLowerCase() : ''}.`);
  } else if (!n) announce('Start position.');
  renderAll(anim);
}
function step(d) {
  if (S.retry) return;
  if (S.v) {
    if (d > 0 && S.v.at < S.v.moves.length) { const m = S.v.moves[S.v.at++]; moveSound(m.san); renderAll({ from: m.from, to: m.to, flag: m.flag, capPiece: m.cap, promo: m.promo || (m.uci || '').slice(4) }); return; }
    if (d < 0) { if (S.v.at > 0) S.v.at--; if (S.v.at === 0) { const b = S.v.base; S.v = null; S.idx = b; } renderAll(); return; }
    if (d > 0) return;
  }
  goto(S.idx + d);
}
function backToGame() { if (!S.v) return; const b = S.v.ret != null ? S.v.ret : S.v.base; S.v = null; S.idx = b; tabBack(); renderAll(); }   // "Play best instead" returns to the move it replaced
function startVar(label) { if (!S.v) S.v = { base: S.idx, at: 0, moves: [], label }; S.v.moves.length = S.v.at; if (label) S.v.label = label; }

/* ---------- moves made on the board ---------- */
async function onBoardMove(uci, o = {}) {
  if (S.retry) return retryMove(uci, o);
  const fen = curFen(), pos = parseFen(fen), m = parseUci(pos, uci);
  if (!m) return;
  const anim = o.dragged ? null : { from: m.from, to: m.to, flag: m.flag, capPiece: m.cap, promo: m.promo || (m.uci || '').slice(4) };
  if (!inVar() && S.game.plies[S.idx] && S.game.plies[S.idx].uci === uci) { goto(S.idx + 1, { noAnim: o.dragged }); return; }
  if (S.v && S.v.moves[S.v.at] && S.v.moves[S.v.at].uci === uci) { const mv = S.v.moves[S.v.at++]; moveSound(mv.san); renderAll(anim); return; }
  const hist = curHist(), prevRec = inVar() ? (S.v.moves[S.v.at - 1].evalr ? { ...S.v.moves[S.v.at - 1], ...S.v.moves[S.v.at - 1].evalr.rec } : null) : (S.idx ? plyRec(S.idx - 1) : null);
  startVar(inVar() && !S.v.moves.slice(0, S.v.at).some(x => x.user) ? S.v.label + ' + your moves' : (S.v && S.v.label) || 'Your moves');
  if (S.tab !== 'explain') { if (S.tabBack == null) S.tabBack = S.tab; S.tab = 'explain'; renderAll.howDone = false; }   // the verdict on your move is shown there
  const mv = sanLine(fen, [uci], 1)[0];
  Object.assign(mv, { user: true, pending: true });
  S.v.moves.push(mv); S.v.at++;
  moveSound(mv.san);
  renderAll(anim);
  try {
    const eng = await getEngine();
    const k = S.res && S.res.ratingAware ? S.res.ratingAware[mv.color] || 1 : 1;
    const r = await evaluateUserMove(eng, fen, uci, { hist, depth: Math.min(SET.depth, 16), k, prevRec, store: EvalStore });
    mv.evalr = { rec: r.rec, explain: r.explain, replySan: r.rec.replyUci ? (sanLine(mv.fenAfter, [r.rec.replyUci], 1)[0] || {}).san : '' };
  } catch (e) { mv.err = e.name === 'AbortError' ? 'Evaluation cancelled.' : 'Could not evaluate this move: ' + e.message; }
  mv.pending = false;
  if (S.v && S.v.moves.includes(mv)) { renderCoach(); renderBoard(); renderVarBar(); }
}
function undoUserMove() {
  if (!inVar()) return;
  S.v.at--; S.v.moves.length = S.v.at;
  if (!S.v.at) { const b = S.v.base; S.v = null; S.idx = b; }
  renderAll();
}
function playLine(li, k) {
  const L = S.lines && S.lines.lines[li]; if (!L) return;
  const fen = curFen(), seq = sanLine(fen, L.pv, k + 1), ev = whiteView(fen, L.score);
  if (!seq.length) return;
  startVar(`Engine line ${li + 1}`);
  seq.forEach(m => { m.lineEval = ev; m.line = li + 1; S.v.moves.push(m); });
  S.v.at += seq.length;
  const last = seq[seq.length - 1];
  moveSound(last.san);
  renderAll(seq.length === 1 ? { from: last.from, to: last.to, flag: last.flag, capPiece: last.cap, promo: last.promo || (last.uci || '').slice(4) } : null);
}

/* ---------- engine lines for the displayed position (top 3, on demand) ---------- */
function linesFromAnalysis(fen) {
  if (!S.res || inVar() || !S.res.ev[S.idx]) return null;
  const e = S.res.ev[S.idx];
  return { fen, lines: e.lines.filter(l => !l.approx), depth: e.depth, prelim: true };
}
let linesTimer = null, linesSig = null;
function scheduleLines() {
  const fen = curFen();
  if (S.lines && S.lines.fen === fen && !S.lines.prelim) return;
  S.lines = linesFromAnalysis(fen) || { fen, lines: [], depth: 0, pending: true };
  clearTimeout(linesTimer);
  if (S.retry && !S.retry.locked) return;
  linesTimer = setTimeout(async () => {
    if (linesSig) { linesSig.stop = true; if (ENGINE && ENGINE.cancel) ENGINE.cancel(linesSig); }
    const sig = linesSig = { stop: false }, hist = curHist();
    try {
      const eng = await getEngine();
      if (curFen() !== fen || sig.stop) return;
      const r = await evalPosition(eng, fen, Math.min(SET.depth, 18), { hist, multipv: 3, priority: 3, signal: sig, store: EvalStore });
      if (curFen() !== fen) return;
      S.lines = { fen, lines: r.lines, depth: r.depth, terminal: r.terminal };
      renderLinesCard(); renderArrows();
    } catch (e) { if (e.name !== 'AbortError' && curFen() === fen) { S.lines = { fen, lines: [], depth: 0, err: e.message }; renderLinesCard(); } }
  }, 220);
}
function renderLinesCard() {
  const c = $('lines');
  if (!S.game || (S.retry && !S.retry.locked)) { c.hidden = true; return; }
  c.hidden = false;
  const L = S.lines && S.lines.fen === curFen() ? S.lines : null, fen = curFen();
  let body;
  if (!L || (L.pending && !L.lines.length)) body = '<div class="mute sm">Searching…</div>';
  else if (L.err) body = `<div class="mute sm">Engine unavailable: ${esc(L.err)}</div>`;
  else if (!L.lines.length || !L.lines[0].pv.length) body = '<div class="mute sm">No legal moves in this position.</div>';
  else body = L.lines.slice(0, linesCompact() ? 1 : 3).map((ln, li) => {
    const seq = sanLine(fen, ln.pv, 10);
    const mv = seq.map((m, k) => `${m.color === 'w' || k === 0 ? `<span class="no">${m.full}${m.color === 'w' ? '.' : '…'}</span>` : ''}<button class="lm" data-li="${li}" data-k="${k}" title="Play the line up to ${esc(m.san)}">${esc(m.san)}</button>`).join(' ');
    return `<div class="line" data-li="${li}"><span class="rank" style="background:${LINE_COLORS[li]}" title="${li ? (li === 1 ? 'Second' : 'Third') + '-best move' : 'Best move'}">${li + 1}</span><span class="lev">${esc(fmtEval(whiteView(fen, ln.score)))}</span><span class="lmv">${mv}</span></div>`;
  }).join('');
  const dep = L && L.depth ? ` · depth ${L.depth}${L.pending || L.prelim ? '…' : ''}` : '';
  const cmp = linesCompact();
  c.classList.toggle('compact', cmp);
  c.innerHTML = `<div class="lhd"><button class="colbtn inline" data-colk="${colKey('lines')}" aria-expanded="${!cmp}" title="${cmp ? 'Show three engine lines' : 'Show only the best line'}">${cmp ? '▸' : '▾'}</button><b>Engine lines</b><span class="mute sm">${dep}</span><span class="sp"></span>
    <button class="btn ghost xs" id="altArrows" aria-pressed="${S.altArrows}" title="Draw arrows for the top three moves">${S.altArrows ? 'Hide' : 'Show'} arrows</button></div>${body}`;
  bindColKeys(c);
  c.querySelectorAll('.lm').forEach(b => b.onclick = () => playLine(+b.dataset.li, +b.dataset.k));
  c.querySelectorAll('.line').forEach(d => { d.onmouseenter = () => { S.hoverLine = +d.dataset.li; renderArrows(); }; d.onmouseleave = () => { S.hoverLine = -1; renderArrows(); }; });
  $('altArrows').onclick = () => { S.altArrows = !S.altArrows; renderLinesCard(); renderArrows(); };
}

/* ---------- opponent threats ---------- */
let threatTimer = null, threatSig = null;
function scheduleThreats() {
  if (!S.threats || !S.game) return;
  const fen = curFen();
  if (S.threatRes && S.threatRes.fen === fen) return;
  S.threatRes = { fen, pending: true };
  clearTimeout(threatTimer);
  threatTimer = setTimeout(async () => {
    if (threatSig) { threatSig.stop = true; if (ENGINE && ENGINE.cancel) ENGINE.cancel(threatSig); }
    const sig = threatSig = { stop: false };
    try {
      const eng = await getEngine();
      const base = S.lines && S.lines.fen === fen && S.lines.lines.length && !S.lines.prelim ? { lines: S.lines.lines } : undefined;
      const r = await threatSearch(eng, fen, { depth: Math.min(SET.depth, 16), signal: sig, store: EvalStore, base });
      if (curFen() !== fen || !S.threats) return;
      S.threatRes = { fen, r };
    } catch (e) { if (e.name === 'AbortError') return; S.threatRes = { fen, err: e.message }; }
    renderArrows(); renderCoach();
  }, 260);
}
function toggleThreats(on = !S.threats) {
  S.threats = on; SET.threats = on; saveSettings(SET);
  $('tThreats').checked = on;
  if (on && S.game && S.game.plies.length && S.tab !== 'explain') { S.tabBack = S.tab; S.tab = 'explain'; renderAll.howDone = false; }
  if (!on) tabBack();
  if (!on) { S.threatRes = null; if (threatSig) { threatSig.stop = true; if (ENGINE && ENGINE.cancel) ENGINE.cancel(threatSig); } }
  renderAll();
}
function threatHtml() {
  if (!S.threats) return '';
  const t = S.threatRes, side = parseFen(curFen()).turn === 'w' ? 'Black' : 'White';
  let body;
  if (!t || t.fen !== curFen() || t.pending) body = '<span class="mute">Looking for threats…</span>';
  else if (t.err) body = `<span class="mute">Threat search failed: ${esc(t.err)}</span>`;
  else if (!t.r) body = `<span class="mute">No threat view here (the side to move is in check or the game is over).</span>`;
  else if (t.r.none) body = `<span class="mute">${side} has no serious threat in this position: even with a free move, the engine finds nothing that wins material or improves ${side}’s chances by much.</span>`;
  else body = t.r.threats.map(x => `<div class="threat"><b>${esc(x.text)}</b>${x.line ? `<div class="cline">${esc(x.line)}</div>` : ''}</div>`).join('');
  return `<div class="threatbox"><div class="sect" style="margin-top:0">⚠ ${side}’s threats</div>${body}</div>`;
}

/* ---------- coach card + move details ----------
   The explanation of a move is built by moveDetail(); the coach card shows it for the current move, and the compact
   move list can show the same details inline under any move (click to expand). */
function moveDetail(idx, withThreats) {
  const pl = S.game.plies[idx - 1], mv = S.res ? S.res.moves[idx - 1] : null;
  if (!pl) return null;
  if (!mv) return { color: '#3d3b37', sym: '…', html: `<div class="ctitle">${moveNum(pl.full, pl.color)} ${esc(pl.san)}</div><p class="mute">${S.running ? 'This move has not been analysed yet; it will be classified as soon as the engine reaches it.' : 'Not analysed.'}</p>${withThreats ? threatHtml() : ''}` };
  const m = CLS[mv.cls], ex = ensureExplanation(S.res, S.game, idx - 1) || { paras: [], lines: [] };
  const btn = BAD.includes(mv.cls) && mv.bestSan ? `<div class="row tight"><button class="btn ghost sm" data-act="best" data-i="${idx}" title="Play the engine's move on the board">▶ Play ${bestMv(mv.bestSan)} instead</button>${S.res.partial ? '' : `<button class="btn ghost sm" data-act="retry" data-i="${idx}" title="Hide the answer and find the best move yourself">↻ Retry this ${m.label.toLowerCase()}</button>`}</div>` : '';
  const timeChip = pl.t != null ? `<span class="chip" title="Time spent on this move · clock left ${fmtClock(pl.clk)}">⏱ ${fmtMoveTime(pl.t)}</span>` : '';
  const chips = ['book', 'forced'].includes(mv.cls) ? (timeChip ? `<div class="csub">${timeChip}</div>` : '') : `<div class="csub"><span class="chip" title="Evaluation before and after the move (White's view)">${esc(fmtEval(evShownBefore(mv)))} → ${esc(fmtEval(evShownAfter(mv)))}</span>${BAD.includes(mv.cls) ? `<span class="chip bad" style="color:${chipInk('--bad')}">−${Math.round(mv.loss * 100)}% winning chances</span>` : ''}<span class="chip">${esc(mv.phase)}</span>${S.res.partial ? '<span class="chip" title="The analysis is still running; this verdict can change">preliminary</span>' : ''}${timeChip}</div>`;
  const lines = ex.lines && ex.lines.length ? `<div class="clines">${ex.lines.map(l => `<div class="cline"><b>${esc(l.label)}</b> ${esc(l.san)} <span class="chip">${esc(l.ev)}</span></div>`).join('')}</div>` : '';
  const ctx = moveCtx(idx - 1);
  return { color: m.color, sym: m.sym, html: `<div class="ctitle" style="color:${inkFor(m.color)}">${plyRefHtml(idx - 1)} — ${m.label}${mv.kind ? ` <span class="chip" title="Kind of brilliant move">${esc(mv.kind)}</span>` : ''}</div>${chips}${ex.paras.map(t => `<p>${hiBest(t, mv.bestSan, ctx)}</p>`).join('')}${lines}${btn}${withThreats ? threatHtml() : ''}` };
}
function bindDetail(host) {
  host.querySelectorAll('[data-act=best]').forEach(b => b.onclick = e => { e.stopPropagation(); playBestAt(+b.dataset.i); });
  host.querySelectorAll('[data-act=retry]').forEach(b => b.onclick = e => { e.stopPropagation(); startRetry(+b.dataset.i - 1); });
}
// play the engine's choice instead of the move at main-line index idx (1-based)
function playBestAt(idx) {
  const mv = S.res && S.res.moves[idx - 1]; if (!mv || !mv.bestUci) return;
  S.v = null; S.idx = idx - 1;
  const seq = sanLine(curFen(), [mv.bestUci], 1); if (!seq.length) { S.idx = idx; renderAll(); return; }
  startVar('Engine’s choice'); S.v.ret = idx; seq[0].lineEval = mv.evBefore; S.v.moves.push(seq[0]); S.v.at = 1;
  moveSound(seq[0].san);
  renderAll({ from: seq[0].from, to: seq[0].to, flag: seq[0].flag, capPiece: seq[0].cap, promo: seq[0].promo || (seq[0].uci || '').slice(4) });
}
/* The explanation lives in its own tab ("Explanation"); the card element only exists while that tab is shown. */
function renderCoach() {
  const c = $('coach');
  if (!c) return;
  if (!S.game || !S.game.plies.length) { c.innerHTML = '<div class="cbody"><div class="ctitle">Welcome</div><p>Import a game to start: paste a PGN, upload a file, or pick a game from your Chess.com archive. Then step through the moves with the arrow keys, or play your own moves on the board.</p></div>'; return; }
  if (S.retry) { renderRetryCoach(c); renderPhoneReview(); return; }   // the phone bubble and bar show the retry feedback too
  if (inVar()) { renderVarCoach(c); return; }
  const pl = curPly();
  if (!pl) {
    const h = S.game.headers, op = S.res && S.res.opening;
    c.innerHTML = `<div class="big" style="background:#3d3b37">♟</div><div class="cbody"><div class="ctitle">${esc(h.White || 'White')} vs ${esc(h.Black || 'Black')}</div>
      <p>${esc([h.Event, h.Date].filter(x => x && !/\?\?/.test(x)).join(' · '))}${S.game.result ? ' · result ' + esc(S.game.result) : ''}${op ? ` · ${esc(op.eco)} ${esc(op.name)}` : ''}</p>
      <p class="mute">Step through the game with ← →, click a move in an engine line to explore it, or drag a piece to try your own move.</p>${threatHtml()}</div>`;
    return;
  }
  const d = moveDetail(S.idx, true);
  c.innerHTML = `<div class="big" style="background:${d.color}">${d.sym}</div><div class="cbody">${d.html}</div>`;
  bindDetail(c);
}
/* Switch tabs. Retry, your own moves on the board and the threat view need the Explanation tab: they switch to it
   (auto) and the previous tab comes back when they end. */
function showTab(t, auto = false) {
  if (!['review', 'moves', 'explain', 'how'].includes(t)) return;
  if (auto) { if (S.tab !== t && S.tabBack == null) S.tabBack = S.tab; } else S.tabBack = null;
  const changed = S.tab !== t;
  S.tab = t; renderAll.howDone = false;
  if (S.game && S.game.plies.length) renderAll(false); else renderPanel();
  // another tab starts at its top: the panel scrolls back, and in the phone sheet the tab bar comes to the top
  if (changed) {
    const pn = $('panel'); if (pn) pn.scrollTop = 0;
    const sh = $('right'), tc = $('tabcard');
    // the sheet's sticky header covers the top of the sheet; the card's top border goes under the header's bottom
    // border (the sheet's own 1 px top border makes up the difference), so the two read as one line
    const hd = $('sheetHd'), hdH = hd ? hd.offsetHeight : 0;
    if (sh && tc && isPhone() && sh.scrollHeight > sh.clientHeight) sh.scrollTop = Math.max(0, sh.scrollTop + tc.getBoundingClientRect().top - sh.getBoundingClientRect().top - hdH);
  }
  fitSoon();
}
function tabBack() { if (S.tabBack != null) { const t = S.tabBack; S.tabBack = null; S.tab = t; renderAll.howDone = false; } }
// small helpers for csv list settings (collapsed blocks, closed report sections)
const setHas = (k, v) => String(SET[k] || '').split(',').includes(v);
function setToggle(k, v) { const a = String(SET[k] || '').split(',').filter(Boolean), i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); SET[k] = a.join(','); saveSettings(SET); }
/* Collapsible blocks above the tabs (engine lines, scoreboard): the same on every tab, so nothing jumps around. */
const colKey = b => b;
const isCollapsed = b => setHas('collapsed', b);
const linesCompact = () => isCollapsed('lines');
function bindColKeys(host) {
  host.querySelectorAll('[data-colk]').forEach(b => b.onclick = e => { e.stopPropagation(); setToggle('collapsed', b.dataset.colk); renderAll.howDone = false; renderAll(false); fitSoon(); });
}
function renderVarCoach(c) {
  const m = S.v.moves[S.v.at - 1], back = '<button class="btn ghost sm" id="vBack" title="Return to the game (Esc)">↩ Back to game</button>';
  if (m.user) {
    const undo = '<button class="btn ghost sm" id="vUndo" title="Take back this move">⟲ Undo</button>';
    if (m.pending) c.innerHTML = `<div class="big" style="background:#3d3b37"><span class="spin"></span></div><div class="cbody"><div class="ctitle">Your move: ${moveNum(m.full, m.color)} ${esc(m.san)}</div><p class="mute">Evaluating…</p><div class="row tight">${undo}${back}</div></div>`;
    else if (m.err) c.innerHTML = `<div class="cbody"><div class="ctitle">Your move: ${esc(m.san)}</div><p>${esc(m.err)}</p><div class="row tight">${undo}${back}</div></div>`;
    else {
      const r = m.evalr.rec, k = CLS[r.cls], better = r.bestSan && r.bestUci !== m.uci;
      c.innerHTML = `<div class="big" style="background:${k.color}">${k.sym}</div><div class="cbody"><div class="ctitle" style="color:${inkFor(k.color)}">Your move: ${moveNum(m.full, m.color)} ${esc(m.san)} — ${k.label}</div>
        <div class="csub"><span class="chip">${esc(fmtEval(evShownBefore(r)))} → ${esc(fmtEval(evShownAfter(r)))}</span>${r.loss >= 0.005 ? `<span class="chip${BAD.includes(r.cls) ? ` bad" style="color:${chipInk('--bad')}` : '"'}>−${Math.round(r.loss * 100)}% winning chances</span>` : ''}</div>
        ${m.evalr.explain.paras.map(t => `<p>${hiBest(t, r.bestSan, { fens: [m.fenBefore, m.fenAfter], game: S.game })}</p>`).join('')}
        <p class="mute">${better ? `Engine’s preferred move: ${bestMv(r.bestSan)}. ` : 'This is the engine’s top choice. '}${m.evalr.replySan ? `Expected reply: <b>${esc(m.evalr.replySan)}</b>.` : ''}</p>
        <div class="row tight">${undo}${back}</div></div>`;
    }
    if ($('vUndo')) $('vUndo').onclick = undoUserMove;
  } else {
    c.innerHTML = `<div class="big" style="background:${LINE_COLORS[(m.line || 1) - 1] || '#4fa3ff'}">${m.line || '★'}</div><div class="cbody"><div class="ctitle">${esc(S.v.label)}: ${moveNum(m.full, m.color)} ${esc(m.san)}</div>
      <div class="csub"><span class="chip" title="Engine evaluation of the line (White's view)">${esc(fmtEval(m.lineEval || { cp: 0 }))}</span></div>
      <p class="mute">You are exploring a variation that was not played in the game. Step with ← → or click moves in the bar above the board; drag pieces to try your own continuation.</p>${threatHtml()}<div class="row tight">${back}</div></div>`;
  }
  $('vBack').onclick = backToGame;
}
function renderVarBar() {
  const bar = $('varbar');
  if (!S.v || !S.v.moves.length) { bar.hidden = true; document.body.classList.remove('invar'); return; }
  bar.hidden = false; document.body.classList.add('invar');
  const base = S.v.base, bp = base ? S.game.plies[base - 1] : null;
  bar.innerHTML = `<span class="vlabel" title="Moves not played in the game">Variation${bp ? ` after ${moveNum(bp.full, bp.color)} ${esc(bp.san)}` : ' from the start'}</span>` +
    S.v.moves.map((m, k) => `<button class="vm${k === S.v.at - 1 ? ' cur' : ''}${m.user ? ' user' : ''}" data-k="${k}">${m.color === 'w' || k === 0 ? `${m.full}${m.color === 'w' ? '.' : '…'}` : ''}${esc(m.san)}${m.evalr ? icon(m.evalr.rec.cls, 'width:14px;height:14px;font-size:8px;margin:0 0 0 4px') : ''}</button>`).join('') +
    '<button class="btn ghost xs" id="vbBack">↩ Back to game</button>';
  bar.querySelectorAll('.vm').forEach(b => b.onclick = () => { S.v.at = +b.dataset.k + 1; renderAll(); });
  $('vbBack').onclick = backToGame;
}

/* ---------- game header + scoreboard (always visible) ---------- */
const CLS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const SCORE_CLS = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'];
function tcLabel(tc) {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(String(tc || ''));
  if (!m) return /^\d+\/\d+$/.test(String(tc || '')) ? 'daily' : '';
  const b = +m[1], inc = +(m[2] || 0), base = b % 60 ? (b < 60 ? b + 's' : (b / 60).toFixed(1).replace('.0', '') + '′') : b / 60 + '′';
  return base + (inc ? ` + ${inc}″` : '');
}
// duration from clocks: "[%clk 0:04:51]" comments are kept by the parser on each ply (pl.clk, seconds) when present
function gameDuration(game) {
  const h = game.headers || {};
  const t0 = pgnTimestamp({ UTCDate: h.UTCDate, UTCTime: h.UTCTime }), t1 = pgnTimestamp({ EndDate: h.EndDate, EndTime: h.EndTime });
  if (t0 && t1 && t0.exact && t1.exact && t1.t > t0.t && t1.t - t0.t < 864e5 * 3) return t1.t - t0.t;
  return null;
}
const fmtDur = ms => { const s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`; };
function renderGameHead() {
  const el = $('gamehead'); if (!el) return;
  if (!S.game || !S.game.plies.length) { el.innerHTML = '<div class="gh1">No game loaded</div><div class="gh2">Pick one of your games below, paste a PGN, or press <b>Import game</b>.</div>'; return; }
  const h = S.game.headers, r = S.res, op = r && r.opening;
  const tc = timeClassOf(h.TimeControl), dur = gameDuration(S.game), date = (h.UTCDate || h.Date || '').replace(/\.\?\?/g, '');
  const bits = [
    date && !/^\?/.test(date) ? `<span>${esc(date.replace(/\./g, '-'))}</span>` : '',
    h.TimeControl && h.TimeControl !== '-' ? `<span title="Time control ${esc(h.TimeControl)}"><b>${esc(tcLabel(h.TimeControl) || h.TimeControl)}</b>${tc ? ' ' + tc : ''}</span>` : '',
    dur ? `<span title="From the start and end times in the PGN">${fmtDur(dur)}</span>` : '',
    `<span>${Math.ceil(S.game.plies.length / 2)} moves</span>`,
    h.Event && !/^(\?|Live Chess)$/.test(h.Event) ? `<span>${esc(h.Event)}</span>` : '',
  ].filter(Boolean).join('');
  const end = r && r.endText ? ` title="${esc(r.endText)}"` : '';
  el.innerHTML = `<div class="gh1"><span>${esc(h.White || 'White')}</span><span class="mute">vs</span><span>${esc(h.Black || 'Black')}</span><span class="res"${end}>${esc(S.game.result || h.Result || '*')}</span></div>
    <div class="gh2">${bits}</div>${op ? `<div class="gh2"><span><b>${esc(op.eco)}</b> ${esc(op.name)}</span></div>` : ''}`;
}
function renderScoreboard() {
  const el = $('scoreboard'); if (!el) return;
  if (!S.game || !S.game.plies.length) { el.innerHTML = ''; return; }
  const r = S.res, done = r && !r.partial;
  const gr = side => { const g = done && r.reliable && r.gameRating ? r.gameRating[side] : null; return g ? `<span class="gr" title="Game Rating: ${g.basis === 'relative' ? 'performance relative to the player’s rating' : 'the rating that typically plays with this accuracy'} (${g.tc || 'rapid'} data). See Method.">${g.rating}</span>` : '<span class="gr">–</span>'; };
  const row = side => {
    const c = r ? r.counts[side] : {}, a = done ? r.accuracy[side] : null;
    return `<tr><td title="${sideName(side)}"><span class="sw ${side}"></span>${sideName(side)}</td><td class="accv">${a == null ? (r ? '<span class="spin"></span>' : '–') : a.toFixed(1)}</td><td>${gr(side)}</td>` +
      SCORE_CLS.map(k => { const n = c[k] || 0; return `<td class="${n ? '' : 'z'}">${n ? `<button data-jump="${side}:${k}" title="Jump to ${sideName(side)}’s ${CLS[k].label.toLowerCase()} moves">${n}</button>` : '0'}</td>`; }).join('') + '</tr>';
  };
  if (isCollapsed('score')) {
    const a = side => (done && r.accuracy[side] != null ? r.accuracy[side].toFixed(1) : r ? '…' : '–');
    el.innerHTML = `<div class="sbmini"><button class="colbtn inline" data-colk="${colKey('score')}" aria-expanded="false" title="Show the full scoreboard">▸</button><span class="sbp" title="Accuracy"><span class="sw w"></span><span class="nm">${sideName('w')}</span><b>${a('w')}</b></span><span class="sbp" title="Accuracy"><span class="sw b"></span><span class="nm">${sideName('b')}</span><b>${a('b')}</b></span></div>`;
    bindColKeys(el); return;
  }
  el.innerHTML = `<table><thead><tr><th><button class="colbtn" data-colk="${colKey('score')}" aria-expanded="true" title="Show only the accuracies">▾</button></th><th title="Accuracy (${esc(ACCURACY_MODELS[r && r.accModel] ? ACCURACY_MODELS[r.accModel].name : 'CAPS2 fit')})">Acc.</th><th title="Game Rating">Rating</th>${SCORE_CLS.map(k => `<th title="${CLS[k].label}">${icon(k)}</th>`).join('')}</tr></thead>
    <tbody>${row('w')}${row('b')}</tbody></table>`;
  bindColKeys(el);
  el.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => {
    const [side, k] = b.dataset.jump.split(':'), list = r.moves.map((m, i) => i).filter(i => S.game.plies[i].color === side && r.moves[i].cls === k);
    if (!list.length) return;
    const next = list.find(i => i + 1 > S.idx) ?? list[0];
    goto(next + 1);
  });
}

/* ---------- panels ---------- */
/* "The game in brief": three plain sentences built only from the analysis — how it ended (and who played more
   accurately), the turning point (the move that changed the evaluation most, in words), and the standout moment.
   Moves in it can be hovered / tapped to see the position. Returns HTML. */
const winWords = (w, W, B) => (w >= 90 ? `winning for ${W}` : w >= 70 ? `clearly better for ${W}` : w >= 58 ? `slightly better for ${W}` : w > 42 ? 'about equal'
  : w > 30 ? `slightly better for ${B}` : w > 10 ? `clearly better for ${B}` : `winning for ${B}`);
function gameStory(r, game) {
  // when you are one of the players (Settings → my names), the summary talks to you: "You won…", "your accuracy…"
  const h = game.headers, mine = myNameSet(SET), me = mine.has(String(h.White || '').toLowerCase()) ? 'w' : mine.has(String(h.Black || '').toLowerCase()) ? 'b' : null;
  const W = me === 'w' ? 'you' : esc(h.White || 'White'), B = me === 'b' ? 'you' : esc(h.Black || 'Black');
  const nm = c => (c === 'w' ? W : B), Nm = c => { const n = nm(c); return n === 'you' ? 'You' : n; };
  const poss = c => (nm(c) === 'you' ? 'Your' : nm(c) + "'s"), cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);
  const n = game.plies.length, full = Math.ceil(n / 2), res = game.result, end = r.end || {};
  const aw = r.accuracy && r.accuracy.w, ab = r.accuracy && r.accuracy.b, accOk = aw != null && ab != null;
  const how = { checkmate: 'by checkmate', resignation: 'on resignation', time: 'on time', abandoned: 'by abandonment' }[end.reason] || '';
  const drawHow = { threefold: 'by repetition', perpetual: 'by perpetual check', stalemate: 'by stalemate', insufficient: 'by insufficient material', fifty: 'by the fifty-move rule', agreement: 'by agreement', 'timeout-insufficient': 'on time with insufficient material' }[end.reason] || '';
  const out = [];
  // 1. outcome
  const more = accOk && Math.abs(aw - ab) >= 1 ? (aw > ab ? 'w' : 'b') : null, accTxt = accOk ? ` (${aw.toFixed(1)} to ${ab.toFixed(1)} accuracy)` : '';
  if (res === '1-0' || res === '0-1') {
    const win = res === '1-0' ? 'w' : 'b';
    out.push(`${Nm(win)} won ${how} after ${full} moves${more ? (more === win ? `, playing the more accurate game${accTxt}` : `, despite the lower accuracy${accTxt}`) : accOk ? ', with both sides equally accurate' : ''}.`);
  } else if (res === '1/2-1/2') out.push(`The game was drawn ${drawHow || ''} after ${full} moves${more ? `; ${nm(more)} played the more accurate game${accTxt}` : ''}.`.replace(/ +/g, ' '));
  else out.push(`The game stopped without a result after ${full} moves${more ? `; so far ${nm(more)} has played more accurately${accTxt}` : ''}.`);
  // 2. turning point: the inaccurate move that cost the most where it changed who is better (ahead → level or behind,
  //    level → behind, from the mover's side); a costly move that leaves the balance as it was is only a slip and
  //    counts a third
  const ww = r.winsWhite || [], mv = (k, c) => (c === 'w' ? ww[k] : 100 - ww[k]), band = v => (v >= 58 ? 1 : v > 42 ? 0 : -1);
  let tp = -1, best = 0, slip = false;
  r.moves.forEach((m, k) => {
    if (!m || !BAD.includes(m.cls) || ww[k] == null || ww[k + 1] == null) return;
    const c = game.plies[k].color, b = mv(k, c), a = mv(k + 1, c), d = b - a;
    if (d <= 0) return;
    const stillAhead = band(a) === band(b), sc = stillAhead ? d / 3 : d;
    if (sc > best) { best = sc; tp = k; slip = stillAhead; }
  });
  if (tp >= 0 && best >= 10) {
    const m = r.moves[tp], pl = game.plies[tp], c = pl.color;
    const better = m.bestSan && m.bestUci ? `; ${bestMv(m.bestSan, { fen: pl.fenBefore, uci: m.bestUci })} was better` : '';
    const art = /^[aeiou]/i.test(CLS[m.cls].label) ? 'an' : 'a';
    out.push(slip
      ? `${poss(c)} biggest slip was ${plyRefHtml(tp)}, ${art} ${CLS[m.cls].label.toLowerCase()}${better}, but the position stayed ${winWords(ww[tp + 1], W, B)}.`
      : `The turning point was ${plyRefHtml(tp)}, ${art} ${CLS[m.cls].label.toLowerCase()} by ${nm(c)}: it took the game from ${winWords(ww[tp], W, B)} to ${winWords(ww[tp + 1], W, B)}${better}.`);
  } else {
    const worst = Math.max(0, ...r.moves.map(m => (m && BAD.includes(m.cls) ? m.loss : 0)));
    out.push(worst > 0 ? `There was no single turning point: no move cost more than ${Math.max(1, Math.round(worst * 100))}% of the winning chances.` : 'Neither side made an inaccuracy, so the evaluation never swung.');
  }
  // 3. standout: a brilliant or great move, else the side whose accuracy dropped most between phases, else the error count
  const pick = k => r.moves.findIndex(m => m && m.cls === k);
  const br = pick('brilliant'), gr = br < 0 ? pick('great') : -1;
  if (br >= 0) { const m = r.moves[br], pl = game.plies[br]; out.push(`The highlight was ${plyRefHtml(br)}, a brilliant ${m.kind ? esc(m.kind.toLowerCase()) : 'move'} by ${nm(pl.color)}.`); }
  else if (gr >= 0) { const pl = game.plies[gr]; out.push(`The best find was ${plyRefHtml(gr)}: ${nm(pl.color) === 'you' ? 'you' : nm(pl.color)} spotted the only move that kept the position.`); }
  else {
    let drop = null;
    if (r.phaseAcc) for (const c of ['w', 'b']) {
      const pa = r.phaseAcc[c], ph = ['opening', 'middlegame', 'endgame'].filter(k => pa[k] != null);
      for (let a = 0; a < ph.length; a++) for (let b = a + 1; b < ph.length; b++) { const d = pa[ph[a]] - pa[ph[b]]; if (d >= 12 && (!drop || d > drop.d)) drop = { c, d, from: ph[a], to: ph[b], va: pa[ph[a]], vb: pa[ph[b]] }; }
    }
    const errs = c => ['blunder', 'mistake', 'miss'].reduce((t, k) => t + (r.counts[c][k] || 0), 0);
    if (drop) out.push(`${poss(drop.c)} accuracy fell from ${drop.va.toFixed(0)} in the ${drop.from} to ${drop.vb.toFixed(0)} in the ${drop.to}.`);
    else if (errs('w') + errs('b')) out.push(`Serious errors: ${cap1(W)} ${errs('w')}, ${B} ${errs('b')} (blunders, mistakes and misses).`);
    else out.push('Both sides kept a steady level from start to finish.');
  }
  return out.join(' ');
}
function renderReview() {
  const r = S.res, h = S.game.headers, g = S.game;
  if (!r) { $('panel').innerHTML = `<div class="empty">${S.running ? 'Starting analysis…' : 'No analysis yet.'}</div>`; return; }
  const part = r.partial;
  const warn = r.reliable ? '' : `<div class="warnbox">This review used the basic built-in engine${ENGINE_STATUS.stockfish && ENGINE_STATUS.stockfish !== true ? ` because Stockfish could not start (${esc(ENGINE_STATUS.stockfish)})` : ''}. Labels are rough and rating estimates are hidden.</div>`;
  const progress = part ? `<div class="warnbox info">Analysing… ${r.analysed}/${r.total} moves have preliminary labels. Accuracy, ratings and the summary appear when the analysis finishes.</div>` : '';
  const W = esc(h.White || 'White'), B = esc(h.Black || 'Black');
  const pa = (side, ph) => { const v = r.phaseAcc && r.phaseAcc[side][ph]; return v == null ? '–' : v.toFixed(1); };
  const grTxt = side => { const gg = !part && r.reliable && r.gameRating ? r.gameRating[side] : null; return gg ? `${gg.rating}` : '–'; };
  const real = side => esc(h[(side === 'w' ? 'White' : 'Black') + 'Elo'] || '–');   // escaped: tags come from files and share links
  const acpl = side => (r.elo && r.elo[side] ? r.elo[side].acpl.toFixed(0) : '–');
  const T = (label, f, hint = '') => `<tr><th scope="row">${label}${hint ? `<span class="rhint">${hint}</span>` : ''}</th><td class="n">${f('w')}</td><td class="n">${f('b')}</td></tr>`;
  const head = `<thead><tr><td></td><th scope="col" class="n" title="${W}"><span class="sw w"></span>${W}</th><th scope="col" class="n" title="${B}"><span class="sw b"></span>${B}</th></tr></thead>`;
  const km = (r.keyMoments || []).map(n => { const m = r.moves[n - 1], p = g.plies[n - 1]; return `<button class="kmom" data-i="${n}">${icon(m.cls)}<span><b>${moveNum(p.full, p.color)} ${esc(p.san)}</b> <span class="mute">${CLS[m.cls].label}${BAD.includes(m.cls) ? ` · −${Math.round(m.loss * 100)}%` : ''}${m.bestSan && BAD.includes(m.cls) ? ` · better ${esc(m.bestSan)}` : ''}</span></span></button>`; }).join('');
  const rows = CLS_ORDER.map(k => `<tr><td class="n">${r.counts.w[k] || 0}</td><th scope="row" class="qcls">${icon(k)}${CLS[k].label}</th><td class="n">${r.counts.b[k] || 0}</td></tr>`).join('');
  const resultTxt = g.result && g.result !== '*' ? `${esc(g.result)}${r.endText ? ` · ${esc(r.endText)}` : ''}` : 'Not finished';
  const info = [['Result', resultTxt], ['Moves', String(Math.ceil(g.plies.length / 2))], r.opening ? ['Opening', `${esc(r.opening.eco)} ${esc(r.opening.name)}`] : null,
    h.TimeControl && h.TimeControl !== '-' ? ['Time control', esc(tcLabel(h.TimeControl))] : null, [h.Event, h.Date].some(x => x && !/\?\?/.test(x)) ? ['Event', esc([h.Event, h.Date].filter(x => x && !/\?\?/.test(x)).join(' · '))] : null].filter(Boolean);
  $('panel').innerHTML = `<div class="pad report">${warn}${progress}
    ${part ? '' : `<section class="brief" aria-labelledby="briefH"><h3 id="briefH">The game in brief</h3><p>${gameStory(r, g)}</p></section>`}
    ${rsec('players', 'Players', `<table class="cnt mtab rtab">${head}<tbody>
      ${T('Accuracy', s => (part || r.accuracy[s] == null ? '–' : r.accuracy[s].toFixed(1)), '0–100, higher is better')}
      ${T('Game rating', grTxt, 'estimated level of play in this game')}
      ${T('Rating', real, 'from the game file')}
      ${T('Average loss', acpl, 'centipawns per move, lower is better')}</tbody></table>`)}
    ${part ? '' : rsec('phases', 'Accuracy by phase', `<table class="cnt mtab rtab">${head}<tbody>${T('Opening', s => pa(s, 'opening'))}${T('Middlegame', s => pa(s, 'middlegame'))}${T('Endgame', s => pa(s, 'endgame'))}</tbody></table>`)}
    ${rsec('quality', 'Move quality', `<table class="cnt rtab">${`<thead><tr><th scope="col" class="n" title="${W}">${W}</th><td></td><th scope="col" class="n" title="${B}">${B}</th></tr></thead>`}<tbody>${rows}</tbody></table>`)}
    ${km ? rsec('moments', 'Key moments', `<div class="kms">${km}</div>`) : ''}
    ${!part && SET.insights ? rsec('insights', 'Insights', insightsHtml()) : ''}
    ${rsec('game', 'Game', `<table class="cnt rtab info"><tbody>${info.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>`)}
    ${rsec('analysis', 'Analysis details', `<table class="cnt rtab info"><tbody>
      <tr><th scope="row">Engine</th><td>${esc(r.engine)}</td></tr>
      <tr><th scope="row">Depth</th><td>${r.depth}${r.quickDepth && r.quickDepth < r.depth ? ` (quick pass at ${r.quickDepth})` : ''}${r.verified ? `; ${r.verified} critical positions re-checked at ${r.deepDepth}` : ''}</td></tr>
      <tr><th scope="row">Accuracy model</th><td>${esc((ACCURACY_MODELS[r.accModel] || ACCURACY_MODELS.caps2).name)}</td></tr>
      <tr><th scope="row">Labels</th><td>${r.ratingAware ? 'rating-aware' : 'standard'}${r.budgetHit ? '; time limit reached, some positions kept the quick evaluation' : ''}</td></tr>
      ${r.ms ? `<tr><th scope="row">Time taken</th><td>${(r.ms / 1000).toFixed(1)} s${S.fromSaved ? ' (loaded from saved reviews)' : ''}</td></tr>` : ''}</tbody></table>`)}
  </div>`;
  $('panel').querySelectorAll('.kmom').forEach(e => e.onclick = () => { goto(+e.dataset.i); phoneSheet(false); });
  $('panel').querySelectorAll('details.rsec').forEach(d => d.ontoggle = () => { if (d.open === setHas('reportClosed', d.dataset.sec)) setToggle('reportClosed', d.dataset.sec); });
}
// a collapsible section of the report; which ones are closed is remembered
const rsec = (id, title, html) => `<details class="rsec" data-sec="${id}"${setHas('reportClosed', id) ? '' : ' open'}><summary>${title}</summary>${html}</details>`;
// insights for my side when I am one of the players, otherwise for both
function insightsHtml() {
  const mine = myNameSet(SET), h = S.game.headers;
  const sides = mine.has(String(h.White || '').toLowerCase()) ? ['w'] : mine.has(String(h.Black || '').toLowerCase()) ? ['b'] : ['w', 'b'];
  const sym = { g: '✓', b: '!', w: '⚠', n: 'i' };
  const block = side => {
    let list = []; try { list = gameInsights(S.game, S.res, side); } catch (e) { console.warn('insights failed', e); }
    if (!list.length) return '';
    return `${sides.length > 1 ? `<div class="sm mute" style="margin:4px 0 2px">${sideName(side)}</div>` : ''}<div class="insights">${list.slice(0, 7).map(x => `<div class="insight"><i class="${x.tone}">${sym[x.tone]}</i><span><b>${esc(x.b)}</b> ${hiBest(x.text, [], { game: S.game })}</span></div>`).join('')}</div>`;
  };
  return sides.map(block).join('') || '<div class="sm mute">Nothing stands out in this game.</div>';
}
// evaluation graph under the board (Chart.js); redrawn only when the data changes, otherwise just the cursor moves
/* The evaluation graph in words, for screen readers (it is role="img"): who was better in each third of the game, the
   biggest single swing, and the final evaluation. */
function graphSummary() {
  const w = S.res.winsWhite || [], n = w.length - 1, h = S.game.headers;
  if (n < 1) return 'Evaluation graph (no moves analysed yet)';
  const side = v => (v >= 58 ? `${h.White || 'White'} better` : v <= 42 ? `${h.Black || 'Black'} better` : 'about equal');
  const avg = (a, b) => { const s = w.slice(a, b + 1).filter(x => x != null); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : 50; };
  const t1 = Math.floor(n / 3), t2 = Math.floor(2 * n / 3);
  let big = 0, at = -1;
  for (let i = 1; i <= n; i++) if (w[i] != null && w[i - 1] != null && Math.abs(w[i] - w[i - 1]) > big) { big = Math.abs(w[i] - w[i - 1]); at = i; }
  const p = at > 0 ? S.game.plies[at - 1] : null, fin = S.res.evals[n];
  return `Evaluation graph. Opening: ${side(avg(0, t1))}; middle: ${side(avg(t1, t2))}; end: ${side(avg(t2, n))}.` +
    (p && big >= 10 ? ` Biggest swing: ${moveNum(p.full, p.color)} ${p.san} (${Math.round(big)} points of winning chance).` : '') +
    (fin ? (fin.mate === 0 ? ' The game ended in checkmate.' : ` Final evaluation ${fmtEval(fin)}.`) : '') + ' Click a point to jump to that move.';
}
function drawGraph() {
  const el = $('evalgraph'); if (!el) return;
  if (!S.res || !S.game || !S.game.plies.length || !(S.res.winsWhite || []).length) {
    // keep the box (the board does not change size when a game opens) but say what will be in it
    const msg = S.game && S.game.plies.length ? 'The evaluation graph appears as the analysis runs.' : 'The evaluation graph of the game appears here.';
    destroyChart(el); delete el.dataset.sig; el.setAttribute('aria-label', msg);
    el.innerHTML = `<div class="egph">${msg}</div>`;
    return;
  }
  const w = S.res.winsWhite, n = S.game.plies.length;
  const marks = S.res.moves.map((m, i) => ({ i: i + 1, color: CLS[m.cls].color, cls: m.cls })).filter(m => ['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(m.cls));
  const sig = S.res.analysed + ':' + (S.res.partial ? 'p' : 'f') + ':' + S.res.evDepth.join(',') + ':' + marks.map(m => m.i + m.cls).join(',');
  if (el.dataset.sig !== sig) { el.dataset.sig = sig; el.setAttribute('aria-label', graphSummary()); }
  evalChart(el, { wins: w, total: n, marks, cur: inVar() ? S.v.base : S.idx, sig, onPick: i => goto(i),
    label: i => { if (!i) return 'Start · ' + fmtEval(S.res.evals[0] || { cp: 0 }); const p = S.game.plies[i - 1], m = S.res.moves[i - 1], e = S.res.evals[i]; return `${moveNum(p.full, p.color)} ${p.san}${e ? ' · ' + fmtEval(e) : ''}${m ? ' · ' + CLS[m.cls].label : ''}`; } });
}
/* Keep an element visible inside its own scrolling box only: never scroll the page (on a phone that would push the
   board off the screen while stepping through the moves). */
// keep: how far from the box's edges (a fraction of its height) the element should stay, so the move list scrolls along
// while stepping instead of leaving the current move on the bottom edge
function scrollWithin(el, keep = 0) {
  let box = el.parentElement;
  while (box && box !== document.body) { const o = getComputedStyle(box).overflowY; if ((o === 'auto' || o === 'scroll') && box.scrollHeight > box.clientHeight + 2) break; box = box.parentElement; }
  if (!box || box === document.body) return;
  const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), m = Math.max(4, Math.min(b.height * keep, (b.height - r.height) / 2));
  if (r.top < b.top + m) box.scrollTop -= b.top + m - r.top; else if (r.bottom > b.bottom - m) box.scrollTop += r.bottom - (b.bottom - m);
}
/* ---------- phone review, styled after the Chess.com app ----------
   A coach bubble above the board says what the current move was ("Nf6 is a mistake") with the first line of the
   explanation (tap for all of it); under the board a bar with back, Retry / Best for errors, and a big green Next. */
const PHRASE = { brilliant: 'is brilliant', great: 'is a great move', best: 'is best', excellent: 'is excellent', good: 'is good', book: 'is a book move', forced: 'is the only move', inaccuracy: 'is an inaccuracy', mistake: 'is a mistake', miss: 'is a miss', blunder: 'is a blunder' };
const isPhone = () => document.documentElement.dataset.w === 'phone';
function renderPhoneReview() {
  const c = $('pcoach'), a = $('pact'); if (!c || !a) return;
  if (!isPhone() || !S.game || !S.game.plies.length) { c.innerHTML = ''; c._html = ''; a.innerHTML = ''; return; }
  const h = S.game.headers, n = S.game.plies.length;
  let ic = '<span class="pcav">♟</span>', head = '', body = '', ev = '';
  if (S.retry) {
    const R = S.retry, f = R.feedback, i = R.list[R.k], rec = S.res && S.res.moves[i];
    ic = '<span class="pcav">↻</span>'; head = 'Retry';
    body = f && f.pending ? 'Checking your move…' : f && f.err ? esc(f.err) : f && f.ok ? '✓ ' + hiBest(f.text, f.best, moveCtx(i))
      : f ? `✗ ${esc(f.san)} is ${/^[aeiou]/i.test(CLS[f.cls].label) ? 'an' : 'a'} ${CLS[f.cls].label.toLowerCase()}.${f.left != null && f.left !== Infinity ? ` ${f.left} attempt${f.left === 1 ? '' : 's'} left.` : ''}`
        : 'Find a better move on the board.';
    if (R.locked && !(f && f.ok) && rec) body = `The engine’s move: <b>${esc(rec.bestSan)}</b>.`;
  }
  else if (inVar()) { ic = '<span class="pcav">⇄</span>'; head = esc(S.v.label || 'Exploring'); body = 'You are off the game line. Tap Back to game to return.'; }
  else if (!S.idx) {
    const acc = c2 => (S.res && S.res.accuracy && S.res.accuracy[c2] != null ? S.res.accuracy[c2].toFixed(1) : '…');
    head = S.res && !S.res.partial ? 'Game reviewed' : S.running ? 'Analysing…' : 'Ready';
    body = `${esc(h.White || 'White')} <b>${acc('w')}</b> · ${esc(h.Black || 'Black')} <b>${acc('b')}</b>${S.res && S.res.opening ? `<br><span class="mute">${esc(S.res.opening.name)}</span>` : ''}`;
  } else {
    const pl = S.game.plies[S.idx - 1], mv = S.res && S.res.moves[S.idx - 1];
    if (mv) {
      const ex = ensureExplanation(S.res, S.game, S.idx - 1) || { paras: [] };
      ic = icon(mv.cls); head = `<span style="color:${inkFor(CLS[mv.cls].color, '#ffffff')}">${plyRefHtml(S.idx - 1, pl.san)} ${PHRASE[mv.cls] || ''}</span>`;
      // the heading already says "Nf6 is a mistake": drop that opening from the first paragraph
      const lead = new RegExp('^' + pl.san.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+(is|was)\\b[^:.]*[:.]\\s*', 'i');
      body = ex.paras.map((t, k) => { let x = k ? t : t.replace(lead, ''); x = x.charAt(0).toUpperCase() + x.slice(1); return x ? `<p>${hiBest(x, mv.bestSan, moveCtx(S.idx - 1))}</p>` : ''; }).join('');
      const ea = evShownAfter(mv);
      ev = `<span class="pcev ${ea && (ea.mate != null ? ea.mate < 0 : ea.cp < 0) ? 'b' : 'w'}">${esc(fmtEval(ea))}</span>`;
    } else { head = esc(pl.san); body = S.running ? 'Not analysed yet.' : ''; }
  }
  const open = !!S.pcoachOpen;
  c.className = 'pcoach' + (open ? ' open' : '');
  // the bubble is a live region: rewrite it only when it says something new, not on every analysis step
  const coach = `<div class="pcic">${ic}</div><div class="pcbub"><div class="pchd"><span class="pcht">${head}</span>${ev}</div><div class="pcbd">${body}</div></div>`;
  if (c._html !== coach) { c._html = coach; c.innerHTML = coach; }
  c.onclick = () => { S.pcoachOpen = !S.pcoachOpen; renderPhoneReview(); };
  // action bar
  const mv = S.idx && S.res ? S.res.moves[S.idx - 1] : null, bad = mv && BAD.includes(mv.cls) && !inVar() && !S.retry;
  const atEnd = !inVar() && S.idx >= n;
  a.innerHTML = S.retry ? (S.retry.locked ? `<button class="pbtn" data-a="stop">Stop retry</button><button class="pbtn green" data-a="rnext">${S.retry.k >= S.retry.list.length - 1 ? 'Finish' : 'Next ›'}</button>` : `<button class="pbtn" data-a="stop">Stop retry</button><button class="pbtn" data-a="hint">Hint</button><button class="pbtn green" data-a="skip">Skip ›</button>`)
    : inVar() ? `<button class="pbtn" data-a="back">‹</button><button class="pbtn green wide" data-a="game">Back to game</button>`
    : `<button class="pbtn icon" data-a="sheet" aria-label="Analysis: moves, report, engine lines and tools" title="Moves, report, tools">☰</button><button class="pbtn icon" data-a="prev" aria-label="Previous move">‹</button>
      ${bad && mv.bestUci ? `<button class="pbtn" data-a="best">Best</button>${S.res.partial ? '' : '<button class="pbtn" data-a="retry">Retry</button>'}` : ''}
      ${atEnd ? '<button class="pbtn green wide" data-a="report">Report</button>' : `<button class="pbtn green wide" data-a="next">${S.idx ? 'Next' : 'Start review'} ›</button>`}`;
  a.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
    const k = b.dataset.a;
    if (k === 'first') goto(0); else if (k === 'prev' || k === 'back') step(-1); else if (k === 'next') step(1);
    else if (k === 'sheet') phoneSheet(true);
    else if (k === 'best') playBestAt(S.idx); else if (k === 'retry') startRetry(S.idx - 1);
    else if (k === 'report') { showTab('review'); phoneSheet(true); } else if (k === 'game') backToGame();
    else if (k === 'stop') stopRetry(); else if (k === 'hint') { const h2 = $('coach') && $('coach').querySelector('[data-rhint], #rHint'); if (h2) h2.click(); else showTab('explain'); }
    else if (k === 'skip') { const s2 = $('coach') && $('coach').querySelector('#rSkip, [data-rskip]'); if (s2) s2.click(); else if ($('rNext')) $('rNext').click(); else stopRetry(); }
    else if (k === 'rnext') { if ($('rNext')) $('rNext').click(); else stopRetry(); }
  });
}
/* Move strip under the board (phones): every move as a chip with its icon, the current one centred; tap to jump. */
function renderStrip() {
  const el = $('mstrip'); if (!el) return;
  if (!S.game || !S.game.plies.length) { el.innerHTML = ''; el.dataset.key = ''; return; }
  // the classifications are part of the key: a re-labelled review (new analysis version) must redraw the chips;
  // so is inkKey(): the chips' text colours are inked for the theme and layout mode
  const key = [S.gid, S.game.plies.length, S.res ? S.res.moves.map(m => (m ? m.cls : '-')).join(',') : '', inkKey()].join('|');
  if (el.dataset.key !== key || el._game !== S.game) {
    el.dataset.key = key; el._game = S.game;
    el.innerHTML = S.game.plies.map((pl, j) => { const m = S.res && S.res.moves[j]; return `<button data-i="${j + 1}" aria-label="${moveNum(pl.full, pl.color)} ${esc(pl.san)}${m ? ', ' + CLS[m.cls].label : ''}">${pl.color === 'w' || j === 0 ? `<span class="no">${moveNum(pl.full, pl.color)}</span>` : ''}${m ? icon(m.cls) : ''}<span${m && GLYPH[m.cls] ? ` style="color:${curInk(CLS[m.cls].color)}"` : ''}>${esc(pl.san)}</span></button>`; }).join('');
    el.onclick = e => { const b = e.target.closest('button'); if (b) goto(+b.dataset.i); };
  }
  const old = el.querySelector('.cur'); if (old) { old.classList.remove('cur'); old.removeAttribute('aria-current'); }
  const cur = !inVar() && el.querySelector(`[data-i="${S.idx}"]`);
  if (cur) { cur.classList.add('cur'); cur.setAttribute('aria-current', 'true'); }
  if (!isPhone()) return;   // the strip is hidden on wider screens
  // scrolled in the next frame together with the move list: one layout per step (3.18.4)
  afterRender('strip', () => { if (cur && cur.isConnected) el.scrollLeft = cur.offsetLeft - el.clientWidth / 2 + cur.offsetWidth / 2; else if (!S.idx) el.scrollTo({ left: 0 }); });
}
const GLYPH = { brilliant: '!!', great: '!', inaccuracy: '?!', mistake: '?', miss: '×', blunder: '??' };
// the number shown next to a move in the compact list (SET.listValue)
function listValue(j) {
  const m = S.res && S.res.moves[j], pl = S.game.plies[j], v = SET.listValue;
  if (!m || v === 'none') return { t: '', c: '' };
  if (v === 'eval') { const e = S.res.evals[j + 1]; return { t: e ? fmtEval(e) : '', c: '' }; }
  if (v === 'loss') return m.cls === 'book' || m.cls === 'forced' || m.loss < 0.005 ? { t: '', c: '' } : { t: `−${Math.round(m.loss * 100)}%`, c: BAD.includes(m.cls) ? 'neg' : '' };
  // 'change': what the move did to the evaluation, in pawns from the mover's side (0.00 for the best move)
  if (m.cls === 'book' || m.cls === 'forced' || !m.evBefore || !m.evAfter) return { t: '', c: '' };
  if (m.evAfter.mate != null || m.evBefore.mate != null) return { t: fmtEval(m.evAfter), c: '' };
  const d = ((m.evAfter.cp - m.evBefore.cp) / 100) * (pl.color === 'w' ? 1 : -1);
  const r = Math.round(d * 100) / 100;
  return { t: r === 0 ? '0.00' : (r > 0 ? '+' : '−') + Math.abs(r).toFixed(2), c: BAD.includes(m.cls) ? 'neg' : r === 0 ? 'zero' : r > 0 ? 'pos' : '' };
}
function moveRow(j) {
  const pl = S.game.plies[j], m = S.res ? S.res.moves[j] : null, k = m ? CLS[m.cls] : null, notable = m && (GLYPH[m.cls] || m.cls === 'book');
  const ic = m ? icon(m.cls) : '<span class="ico pend" title="Not analysed yet"></span>', val = listValue(j);
  const tm = SET.moveTimes && pl.t != null ? `<span class="tm" title="Time spent · clock left ${fmtClock(pl.clk)}">${fmtMoveTime(pl.t)}</span>` : '';
  // coloured text is inked for the current move's tinted row too (curInk), so it reads whichever row is highlighted
  const lab = SET.listLabels && k ? `<span class="cl"${GLYPH[m.cls] ? ` style="color:${curInk(k.color)}"` : ''}>${k.label}</span>` : '<span class="cl"></span>';
  const exp = SET.inlineDetails ? `<span class="chev" aria-hidden="true">▸</span>` : '';
  const valInk = val.c === 'neg' ? curInkVar('--bad') : val.c === 'pos' ? curInkVar('--good') : '';
  return `<button class="mr${S.idx === j + 1 && !inVar() ? ' cur' : ''}${pl.color === 'b' ? ' bl' : ''}" data-i="${j + 1}" aria-expanded="false"><span class="no">${pl.color === 'w' || j === 0 ? moveNum(pl.full, pl.color) : ''}</span>${ic}<span class="san"${notable && GLYPH[m.cls] ? ` style="color:${curInk(k.color)}"` : ''}>${esc(pl.san)}${m && GLYPH[m.cls] ? `<span class="glyph">${GLYPH[m.cls]}</span>` : ''}</span>${lab}<span class="val ${val.c}"${valInk ? ` style="color:${valInk}"` : ''}>${esc(val.t)}</span>${tm}${exp}</button>`;
}
// which row's details are open: 'current' follows the shown move; 'click' keeps the clicked move open while stepping
const openRow = () => (!SET.inlineDetails || inVar() ? null : S.openRow != null ? S.idx || null : null);
function placeDetail(box) {
  const want = openRow(), old = box.querySelector('.mdetail');
  if (old && +old.dataset.i === want && old.dataset.sig === detailSig(want)) return;
  if (old) { const r = box.querySelector(`.mr[data-i="${old.dataset.i}"]`); if (r) { r.classList.remove('open'); r.setAttribute('aria-expanded', 'false'); } old.remove(); }
  if (!want) return;
  const row = box.querySelector(`.mr[data-i="${want}"]`); if (!row) return;
  const d = moveDetail(want, want === S.idx); if (!d) return;
  row.classList.add('open'); row.setAttribute('aria-expanded', 'true');
  const el = document.createElement('div');
  el.className = 'mdetail'; el.dataset.i = want; el.dataset.sig = detailSig(want);
  el.innerHTML = `<div class="big" style="background:${d.color}">${d.sym}</div><div class="cbody">${d.html}</div>`;
  row.after(el); bindDetail(el);
}
const detailSig = i => (i && S.res && S.res.moves[i - 1] ? S.res.moves[i - 1].cls + (S.res.partial ? 'p' : 'f') + (S.threats && S.threatRes && S.threatRes.fen === curFen() ? (S.threatRes.pending ? 't…' : 't') : '') : '-');
function renderMoves() {
  if (SET.movesStyle !== 'list') return renderMovesGrid();
  const key = ['L', S.gid, S.game.plies.length, S.res ? S.res.moves.filter(Boolean).length + ':' + (S.res.partial ? 1 : 0) + ':' + S.res.accModel + ':' + S.res.evals.length : '-', SET.moveTimes, SET.listValue, SET.listLabels, SET.inlineDetails, SET.insights, inkKey()].join('|');
  let box = $('panel').firstElementChild;
  if (!(box && box.classList.contains('mlistc') && renderMoves.key === key)) {
    renderMoves.key = key;
    const pl = S.game.plies;
    const ins = S.res && !S.res.partial && SET.insights ? `<div class="minsights"><div class="sect">Insights</div>${insightsHtml()}</div>` : '';
    $('panel').innerHTML = `<div class="mlistc">${pl.map((_, j) => moveRow(j)).join('')}</div>${ins}`;
    box = $('panel').firstElementChild;
    box.onclick = e => {
      const r = e.target.closest('.mr'); if (!r || !box.contains(r)) return;
      const i = +r.dataset.i;
      if (SET.inlineDetails) S.openRow = S.idx === i && S.openRow != null ? null : i;   // a second click on the open move closes it
      if (S.idx !== i || inVar()) goto(i); else placeDetail(box);
      if (isPhone() && !SET.inlineDetails) phoneSheet(false);   // phones: show the move on the board
    };
    box.ondblclick = e => { const r = e.target.closest('.mr'); if (r) showTab('explain'); };   // double-click: read the explanation
  } else {
    const old = box.querySelector('.mr.cur'); if (old) old.classList.remove('cur');
    const now = inVar() ? null : box.querySelector(`.mr[data-i="${S.idx}"]`); if (now) now.classList.add('cur');
  }
  placeDetail(box);
  const cur = box.querySelector('.mr.cur');
  if (cur) afterRender('moves', () => { if (!cur.isConnected) return; const d = box.querySelector('.mdetail'); if (d && +d.dataset.i === S.idx) { scrollWithin(d); scrollWithin(cur); } else scrollWithin(cur, 0.3); });
}
function renderMovesGrid() {
  // Stepping through a game only moves the highlight: rebuild the whole list only when its content changed.
  const key = ['G', S.gid, S.game.plies.length, S.res ? S.res.moves.filter(Boolean).length + ':' + (S.res.partial ? 1 : 0) + ':' + S.res.accModel + ':' + S.res.evals.length : '-', SET.moveTimes, inkKey()].join('|');
  const box = $('panel').firstElementChild;
  if (box && box.classList.contains('moves') && renderMoves.key === key) {
    const old = box.querySelector('.mv.cur'); if (old) old.classList.remove('cur');
    const now = inVar() ? null : box.querySelector(`.mv[data-i="${S.idx}"]`);
    if (now) { now.classList.add('cur'); afterRender('moves', () => now.isConnected && scrollWithin(now, 0.3)); }
    return;
  }
  renderMoves.key = key;
  const pl = S.game.plies, ms = S.res ? S.res.moves : [], ev = S.res ? S.res.evals : [];
  let h = '<div class="moves">';
  const cell = j => {
    if (!pl[j]) return '<div></div>';
    const m = ms[j], notable = m && GLYPH[m.cls];
    const ic = !m ? '<span class="ico pend" title="Not analysed yet"></span>' : notable || m.cls === 'book' ? icon(m.cls) : '';
    const e0 = ev[j + 1] ? `<span class="ev">${esc(fmtEval(ev[j + 1]))}</span>` : '';
    const tm = SET.moveTimes && pl[j].t != null ? `<span class="tm" title="Time spent on this move · clock left ${fmtClock(pl[j].clk)}">${fmtMoveTime(pl[j].t)}</span>` : '';
    const e = tm || e0 ? `<span class="rtt">${tm}${e0}</span>` : '';
    return `<button class="mv ${S.idx === j + 1 && !inVar() ? 'cur' : ''}" data-i="${j + 1}" title="${m ? CLS[m.cls].label : ''}">${ic}<span class="san"${notable ? ` style="color:${curInk(CLS[m.cls].color)}"` : ''}>${esc(pl[j].san)}${notable ? `<span class="glyph">${GLYPH[m.cls]}</span>` : ''}</span>${e}</button>`;
  };
  const startBlack = pl.length && pl[0].color === 'b';
  for (let i = 0; i < pl.length; ) {
    h += `<div class="no">${pl[i].full}</div>`;
    if (i === 0 && startBlack) { h += '<div class="mv mute">…</div>' + cell(0); i += 1; continue; }
    h += cell(i) + cell(i + 1); i += 2;
  }
  $('panel').innerHTML = h + '</div>';
  $('panel').querySelectorAll('.mv[data-i]').forEach(e => e.onclick = () => { goto(+e.dataset.i); phoneSheet(false); });
  const cur = $('panel').querySelector('.cur'); if (cur) scrollWithin(cur, 0.3);
}
function renderHow() {
  const m = S.res && ACCURACY_MODELS[S.res.accModel] ? S.res.accModel : SET.accuracyModel;
  $('panel').innerHTML = `<div class="pad how">
  <p><b>Engine.</b> Stockfish 19 Lite (WebAssembly, single thread) is bundled in this file and runs in a background worker, fully offline. A quick pass covers every position (two lines each) so labels appear within seconds; a full-depth pass follows, starting with the critical positions; finally the positions that decide the labels (possible blunders, sacrifices, only-moves, positions where the search before and after the move disagree) are re-checked deeper. The played move is scored from the same root search as the best move whenever the engine ranked it, otherwise from a search of the position after it. Evaluations are cached in your browser.</p>
  <p><b>Move labels</b> follow Chess.com’s Classification V2 thresholds on <i>expected points</i> lost (Best 0 · Excellent ≤ 0.02 · Good ≤ 0.05 · Inaccuracy ≤ 0.10 · Mistake ≤ 0.20 · Blunder above). Chess.com derives expected points from the evaluation <i>and the player’s rating</i> but does not publish how; here a logistic curve is flattened for lower and sharpened for higher ratings (an assumption). <b>Great</b>: the only move that keeps the result (the second-best move is clearly worse; the margin is smaller for lower ratings). <b>Brilliant</b>: a sound sacrifice that is best or nearly best and not in an already winning position. <b>Miss</b>: after the opponent’s mistake you give the advantage back, ending about where you were before it. Chess.com says Brilliant and Great are more generous for newer players and that Miss uses rating-dependent thresholds; the directions are implemented, the exact amounts are this app’s assumptions.</p>
  <p><b>Accuracy</b> (model: ${esc((ACCURACY_MODELS[m] || ACCURACY_MODELS.caps2).name)}). Chess.com publishes no formula for CAPS2. The default model was chosen by measuring several published approaches and fitted variants against Chess.com’s own accuracy on real reference games, with cross-validation and a held-out validation set: each move scores 103.17·e<sup>−d·loss</sup> − 3.17 where the loss is the larger of the expected-points loss and a per-pawn centipawn floor (so errors still count in decided positions), and the moves are averaged with a power mean that weighs bad moves more than a plain average. Compare models and their measured errors on the <b>Accuracy lab</b> page.</p>
  <p><b>Game Rating</b> is separate from accuracy. Chess.com estimates it from move quality relative to the play expected at your rating. Here: accuracy is compared with Chess.com’s typical accuracy at your rating and time control (measured on 16,000 Chess.com games); one standard deviation above typical adds about 300 points. Without a rating, it is the rating whose typical accuracy matches the game. One game is a small sample.</p>
  <p><b>Draws.</b> Stalemate, insufficient material, repetition, the 50/75-move rules and perpetual check are detected; dead-drawn positions do not cost accuracy for engine fractions.</p>
  <p><b>Your data</b> stays in this browser (IndexedDB). Nothing is uploaded; share links contain only the moves and public game tags.</p>
  <p><b>Licenses.</b> Stockfish GPL-3.0 (<a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noreferrer">engine source</a>) · Chart.js MIT · opening names from the Lichess chess-openings database (CC0) · Chess.com Neo pieces.</p></div>`;
}
function renderExplainTab() {
  if (!$('coach')) $('panel').innerHTML = '<div id="coach" class="coachtab"></div>';
  renderCoach();
}
function renderPanel() {
  const noGame = !S.game || !S.game.plies.length;
  $('view-review').classList.toggle('nogame', noGame);
  if (noGame) phoneSheet(false);
  document.querySelectorAll('#rtabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === S.tab); b.setAttribute('aria-selected', b.dataset.tab === S.tab); });
  if (!S.game || !S.game.plies.length) { if (S.tab !== 'how') { { const q = document.querySelector('.qs'); if (!q || q.dataset.u !== (SET.ccUser || '')) renderQuickStart($('panel')); else { qsRenderEngineOffer(); placeQuickStart(); } } return; } }
  else if ($('qsTop') && $('qsTop').firstChild) placeQuickStart();   // a game is open: the quick start above the board goes
  ({ review: renderReview, moves: renderMoves, explain: renderExplainTab, how: renderHow })[S.tab]();
}
function renderTools() {
  const has = !!(S.game && S.game.plies.length), done = !!(S.res && !S.res.partial);
  $('bRetry').disabled = !done || !S.res.moves.some(m => BAD.includes(m.cls));
  $('bShare').disabled = !has; $('bPdf').disabled = !done; $('bPgn').disabled = !has; $('bReanalyse').disabled = !has || !!S.running;
  $('tThreats').disabled = !has;
}
// While an arrow key is held down the keyboard repeats ~30 times a second; rendering every step would pile up work, so
// repeats only update the state and one render per animation frame shows the latest position (without slide animation).
const RENDER = { defer: false, raf: 0 };
function renderAll(anim = null) {
  if (!S.game) return;
  if (RENDER.defer) {
    if (!RENDER.raf) RENDER.raf = requestAnimationFrame(() => { RENDER.raf = 0; renderAll(null); });
    return;
  }
  scheduleLines(); scheduleThreats();
  renderBoard(anim); renderVarBar(); renderLinesCard(); renderStrip(); renderPhoneReview(); renderTools(); renderGameHead(); renderScoreboard(); drawGraph();
  if (S.tab !== 'how' || !renderAll.howDone) { renderPanel(); renderAll.howDone = S.tab === 'how'; }
}

function bindReviewUi() {
  bindBoardInput();
  $('bFirst').onclick = () => { if (!S.retry) goto(0); }; $('bLast').onclick = () => { if (!S.retry) goto(1e9); };
  $('bPrev').onclick = () => step(-1); $('bNext').onclick = () => step(1);
  $('bFlip').onclick = () => { S.flip = !S.flip; renderAll(); };
  $('bPlay').onclick = () => {
    if (S.timer) { clearInterval(S.timer); S.timer = null; $('bPlay').textContent = '▶'; return; }
    if (!S.game || S.retry) return;
    $('bPlay').textContent = '⏸';
    S.timer = setInterval(() => { if (S.v ? S.v.at >= S.v.moves.length : S.idx >= S.game.plies.length) { clearInterval(S.timer); S.timer = null; $('bPlay').textContent = '▶'; } else step(1); }, 900);
  };
  document.querySelectorAll('#rtabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  $('tThreats').onchange = e => toggleThreats(e.target.checked);
  document.addEventListener('keydown', e => {
    if (S.view !== 'review' || e.altKey || e.ctrlKey || e.metaKey || e.target.matches('input,textarea,select') || document.querySelector('dialog[open]')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { RENDER.defer = e.repeat; try { step(e.key === 'ArrowLeft' ? -1 : 1); } finally { RENDER.defer = false; } }
    else if (e.key === 'Home' && !S.retry) goto(0); else if (e.key === 'End' && !S.retry) goto(1e9);
    else if (e.key === 'f' || e.key === 'F') { S.flip = !S.flip; renderAll(); }
    else if (e.key === 't' || e.key === 'T') { if (S.game) toggleThreats(); }
    else if (e.key === 'Escape') { if (S.retry) stopRetry(); else if (S.v) backToGame(); else if (S.openRow != null) { S.openRow = null; renderPanel(); } }
    else if (e.key === 'Enter' && S.tab === 'moves' && SET.inlineDetails && S.idx) { S.openRow = S.openRow != null ? null : S.idx; renderPanel(); }
    else if (e.key === 'e' || e.key === 'E') { if (S.game && S.game.plies.length) showTab(S.tab === 'explain' ? 'moves' : 'explain'); }
    else if (e.key === 'd' || e.key === 'D') { if (S.game) announce(describePosition(curFen())); }
    else if (e.key === 'a' || e.key === 'A') { S.altArrows = !S.altArrows; renderLinesCard(); renderArrows(); toast(S.altArrows ? 'Engine arrows on (A)' : 'Engine arrows off (A)', '', 1200); }
    else if (e.key === ' ' && !e.target.closest('button,a,summary,label,[role=tab],[role=button],[role=link]')) { e.preventDefault(); $('bPlay').click(); }
    else return;
  });
}
