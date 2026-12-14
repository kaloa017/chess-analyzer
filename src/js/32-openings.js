/* Openings page: a catalogue of every named line in the bundled Lichess opening dataset (06-openings-data.js, CC0),
   grouped into families. Search by name, ECO code or moves; step through a line on a board; see the book moves that
   continue it, your own results with it (from the Library), and open it in Review or practise it against the bot.
   State: OP = { q, group, sort, fam, line (id), ucis (the line being viewed, may extend a named line), ply, games } */
const OP = { q: '', group: 'all', sort: 'az', fam: null, line: null, ucis: null, ply: 0, games: null, built: false };

async function renderOpeningsPage() {
  const host = $('opBody'); if (!host) return;
  const cat = openingCatalogue();
  $('opSub').textContent = `${cat.lines.length.toLocaleString()} named lines in ${cat.families.length} families, from the Lichess opening book. Your results come from the games in your Library.`;
  if (!OP.built) {
    OP.built = true;
    host.innerHTML = `<div class="opbar">
        <label class="opq"><span class="sr-only">Search openings</span><input type="search" id="opQ" placeholder="Name, ECO (B90) or moves (e4 c5)" autocomplete="off" spellcheck="false"></label>
        <div class="seg" role="group" aria-label="First move" id="opGroup">${[['all', 'All'], ['1.e4', '1.e4'], ['1.d4', '1.d4'], ['1.c4', '1.c4'], ['1.Nf3', '1.Nf3'], ['other', 'Other']].map(([k, l]) => `<button data-g="${k}">${l}</button>`).join('')}</div>
        <label class="sm mute">Sort <select id="opSort"><option value="az">A–Z</option><option value="size">Most lines</option><option value="eco">ECO</option><option value="mine">Most played by you</option></select></label>
      </div>
      <div class="oplay"><div class="panel oplist"><div class="body flush" id="opList"></div></div><div class="panel opdetail" id="opDetail"></div></div>`;
    let t = 0;
    $('opQ').oninput = e => { clearTimeout(t); t = setTimeout(() => { OP.q = e.target.value; renderOpList(); }, 120); };
    $('opGroup').onclick = e => { const b = e.target.closest('button[data-g]'); if (!b) return; OP.group = b.dataset.g; renderOpList(); };
    $('opSort').onchange = e => { OP.sort = e.target.value; renderOpList(); };
    $('opDetail').addEventListener('keydown', e => {
      if (e.target.matches('input,select,textarea')) return;
      if (e.key === 'ArrowLeft') { opStep(-1); e.preventDefault(); } else if (e.key === 'ArrowRight') { opStep(1); e.preventDefault(); }
      else if (e.key === 'Home') { opGo(0); e.preventDefault(); } else if (e.key === 'End') { opGo(1e9); e.preventDefault(); }
    });
  }
  $('opQ').value = OP.q; $('opSort').value = OP.sort;
  // your games, for the results (Library rows: { opening, white, black, result })
  // read again every time (a game analysed or deleted since shows at once; 3.18.2), redrawn only when it changed
  if (!OP.games) OP.games = [];
  Store.allGames().then(gs => { gs = gs || []; const key = gs.map(g => [g.id, g.opening, g.result].join('|')).join(); if (key === OP.gamesKey) return; OP.gamesKey = key; OP.games = gs; if (S.view === 'openings') { renderOpList(); renderOpDetail(); } }).catch(() => {});
  renderOpList(); renderOpDetail();
}
// the end of a long line, where lines in a list differ: "… 5. Nc3 a6 6. Be3"
function opTail(ucis, keep = 5) {
  const sans = lineSans(ucis);
  if (sans.length <= keep + 1) return lineMovetext(sans);
  const k = sans.length - keep;
  return '… ' + sans.slice(k).map((m, j) => { const i = k + j; return i % 2 === 0 ? `${i / 2 + 1}. ${m}` : j === 0 ? `${(i + 1) / 2}… ${m}` : m; }).join(' ');
}
const opRecordText = r => (r.games ? `${r.games} game${r.games > 1 ? 's' : ''} · ${Math.round((100 * (r.win + r.draw / 2)) / r.games)}%` : '');
function renderOpList() {
  const el = $('opList'); if (!el) return;
  const cat = openingCatalogue(), mine = myNameSet(SET);
  document.querySelectorAll('#opGroup button').forEach(b => { b.classList.toggle('on', b.dataset.g === OP.group); b.setAttribute('aria-pressed', String(b.dataset.g === OP.group)); });
  if (OP.q.trim()) {
    const hits = searchOpenings(OP.q, cat).filter(l => OP.group === 'all' || (FIRST_MOVE_GROUPS[l.ucis[0]] || 'other') === OP.group);
    el.innerHTML = `<div class="ophint sm mute">${hits.length ? `${hits.length} line${hits.length > 1 ? 's' : ''}${hits.length > 300 ? ' (first 300 shown)' : ''}` : 'Nothing found. Try a name (“najdorf”), an ECO code (“C50”) or moves (“e4 e5 Nf3”).'}</div>` +
      hits.slice(0, 300).map(l => `<button class="oprow${OP.line === l.id ? ' on' : ''}" data-line="${l.id}"><span class="opn"><b>${esc(l.family)}</b>${l.variation ? `<span class="mute">: ${esc(l.variation)}</span>` : ''}</span><span class="opm">${esc(opTail(l.ucis))}</span><span class="eco">${l.eco}</span></button>`).join('');
  } else {
    let fams = cat.families.filter(f => OP.group === 'all' || f.group === OP.group).map(f => ({ f, r: openingRecord(OP.games || [], f.name, mine) }));
    if (OP.sort === 'size') fams.sort((a, b) => b.f.lines.length - a.f.lines.length);
    else if (OP.sort === 'eco') fams.sort((a, b) => (a.f.eco < b.f.eco ? -1 : a.f.eco > b.f.eco ? 1 : a.f.name.localeCompare(b.f.name)));
    else if (OP.sort === 'mine') fams.sort((a, b) => b.r.games - a.r.games || a.f.name.localeCompare(b.f.name));
    el.innerHTML = fams.map(({ f, r }) => `<button class="oprow fam${OP.fam === f.name ? ' on' : ''}" data-fam="${esc(f.name)}"><span class="opn"><b>${esc(f.name)}</b></span><span class="opm">${esc(lineMovetext(lineSans(f.root.ucis)))} · ${f.lines.length} line${f.lines.length > 1 ? 's' : ''}</span><span class="eco">${f.ecos.length > 1 ? `${f.ecos[0]}–${f.ecos[f.ecos.length - 1]}` : f.eco}</span>${r.games ? `<span class="opme">${opRecordText(r)}</span>` : ''}</button>`).join('');
  }
  el.querySelectorAll('[data-fam]').forEach(b => b.onclick = () => opSelectFamily(b.dataset.fam));
  el.querySelectorAll('[data-line]').forEach(b => b.onclick = () => opSelectLine(+b.dataset.line));
}
function opSelectFamily(name) {
  const f = openingCatalogue().byName.get(name); if (!f) return;
  OP.drill = null;
  OP.open = true; OP.fam = name; OP.line = f.root.id; OP.ucis = f.root.ucis.slice(); OP.ply = OP.ucis.length;
  renderOpList(); renderOpDetail(true);
}
function opSelectLine(id) {
  const l = openingCatalogue().lines[id]; if (!l) return;
  OP.drill = null;
  OP.open = true; OP.fam = l.family; OP.line = id; OP.ucis = l.ucis.slice(); OP.ply = OP.ucis.length;
  renderOpList(); renderOpDetail(true);
}
// follow a book move from the end of the shown moves: to the shortest named line with those moves, else extend
function opFollow(uci) {
  const ucis = OP.ucis.slice(0, OP.ply).concat(uci), cat = openingCatalogue();
  const named = cat.lines.filter(l => l.ucis.length === ucis.length && ucis.every((u, i) => l.ucis[i] === u))[0];
  if (named) { OP.line = named.id; OP.fam = named.family; } else OP.line = null;
  OP.ucis = ucis; OP.ply = ucis.length;
  renderOpList(); renderOpDetail();
}
const opStep = d => opGo(OP.ply + d);
function opGo(n) { if (!OP.ucis) return; OP.ply = Math.max(0, Math.min(OP.ucis.length, n)); renderOpDetail(); }
function opFenAt(ucis, n) { const pos = parseFen(START_FEN); for (const u of ucis.slice(0, n)) { const m = parseUci(pos, u); if (!m) break; makeMove(pos, m); } return toFen(pos); }

function renderOpDetail(focus) {
  const el = $('opDetail'); if (!el) return;
  if (OP.drill) return renderOpDrill(el);
  if (!OP.ucis) {
    $('view-openings').classList.remove('op-open');
    el.innerHTML = `<div class="body"><div class="empty">Pick an opening on the left to see its moves, its variations and how you do with it.</div>
      <div class="sect">Popular</div><div class="opchips">${['Italian Game', 'Ruy Lopez', 'Sicilian Defense', 'French Defense', 'Caro-Kann Defense', 'Scandinavian Defense', "Queen's Gambit Declined", "Queen's Gambit Accepted", 'Slav Defense', "King's Indian Defense", 'Nimzo-Indian Defense', 'London System', 'English Opening', 'Pirc Defense', 'Dutch Defense', "King's Gambit Accepted"].filter(n => openingCatalogue().byName.has(n)).map(n => `<button class="chip" data-fam="${esc(n)}">${esc(n)}</button>`).join('')}</div></div>`;
    el.querySelectorAll('[data-fam]').forEach(b => b.onclick = () => opSelectFamily(b.dataset.fam));
    return;
  }
  const cat = openingCatalogue(), line = OP.line != null ? cat.lines[OP.line] : null, fam = cat.byName.get(OP.fam);
  const sans = lineSans(OP.ucis), fen = opFenAt(OP.ucis, OP.ply), here = bookOpening(fen);
  const title = line ? line.name : here ? here.name : (fam ? fam.name : 'Opening');
  const fi = title.indexOf(':'), famName = fi < 0 ? title : title.slice(0, fi), varName = fi < 0 ? '' : title.slice(fi + 1).trim();
  const eco = line ? line.eco : here ? here.eco : '';
  const mine = myNameSet(SET), rLine = openingRecord(OP.games || [], title, mine), rFam = openingRecord(OP.games || [], famName, mine);
  // book continuations from the position shown
  const next = (bookIndex().next.get(posKey(fen)) || []).map(u => { const p = parseFen(fen), m = parseUci(p, u); if (!m) return null; const san = moveToSan(p, m); makeMove(p, m); const o = bookOpening(toFen(p)); return { u, san, name: o ? o.name : '' }; }).filter(Boolean);
  const moves = sans.map((s, i) => `${i % 2 ? '' : `<span class="no">${i / 2 + 1}.</span>`}<button class="opmv${i + 1 === OP.ply ? ' on' : ''}" data-ply="${i + 1}" aria-label="Move ${Math.floor(i / 2) + 1}${i % 2 ? ' for Black' : ''}: ${esc(s)}">${esc(s)}</button>`).join(' ');
  const variations = fam && fam.lines.length > 1 ? fam.lines.filter(l => l.id !== fam.root.id) : [];
  const flip = OP.flip != null ? OP.flip : false;
  // keep keyboard focus across the re-render: same id, or the same move / book chip, else the panel itself
  const act = document.activeElement, had = act && el.contains(act) ? (act.id ? '#' + act.id : act.dataset.ply ? `[data-ply="${act.dataset.ply}"]` : act.dataset.line ? `[data-line="${act.dataset.line}"]` : '') || 'panel' : '';
  $('view-openings').classList.toggle('op-open', !!OP.open);   // phones: the detail replaces the list until Back
  el.innerHTML = `<div class="body">
    <button class="btn ghost sm opback" id="opBack">‹ All openings</button>
    <div class="ophead"><h3>${esc(famName)}</h3>${eco ? `<span class="eco big">${esc(eco)}</span>` : ''}</div>
    ${varName ? `<div class="opvar">${esc(varName)}</div>` : ''}
    <div class="opgrid">
      <div class="opboardcol">
        <div class="cvframe"><div class="rk" id="opBoardRk"></div><canvas id="opBoard" width="640" height="640" aria-label="Opening board: ${esc(describePosition(fen))}"></canvas><div class="fl" id="opBoardFl"></div></div>
        <div class="row tight opnav"><button class="btn ghost sm" id="opFirst" aria-label="Start position">⏮</button><button class="btn ghost sm" id="opPrev" aria-label="Previous move">‹</button><span class="sm mute">${OP.ply} / ${sans.length}</span><button class="btn ghost sm" id="opNext" aria-label="Next move">›</button><button class="btn ghost sm" id="opLast" aria-label="Last move">⏭</button><button class="btn ghost sm" id="opFlip" aria-label="Flip the board">⇅</button></div>
      </div>
      <div class="opinfo">
        <div class="opmoves" aria-label="Moves of this line">${moves || '<span class="mute">Start position</span>'}</div>
        <div class="row tight opact"><button class="btn sm" id="opLearn">Learn this line</button><button class="btn ghost sm" id="opAnalyse">Analyse on the board</button><button class="btn ghost sm" id="opPractise">Practise vs the bot</button></div>${(() => { const r = opLearned(OP.ucis.slice(0, OP.ply)); return r ? `<p class="sm mute">✓ Learned ${r.n}× · best: ${r.best ? r.best + ' mistake' + (r.best > 1 ? 's' : '') : 'no mistakes'}</p>` : ''; })()}
        ${next.length ? `<div class="sect">Book moves from here</div><div class="opnext">${next.map(n => `<button class="chip" data-next="${n.u}" title="${esc(n.name)}"><b>${esc(n.san)}</b>${n.name && n.name !== title ? ` <span class="mute">${esc(n.name.replace(famName + ': ', ''))}</span>` : ''}</button>`).join('')}</div>` : `<p class="sm mute">${OP.ply < sans.length ? 'Step forward to see where the line goes.' : 'The opening book ends here.'}</p>`}
        <div class="sect">Your games</div>
        <p class="sm">${rFam.games ? `<b>${esc(famName)}</b>: ${rFam.games} game${rFam.games > 1 ? 's' : ''} (${rFam.white} as White, ${rFam.black} as Black) · <span class="res-w">${rFam.win}</span>/<span class="res-d">${rFam.draw}</span>/<span class="res-l">${rFam.loss}</span> · ${Math.round((100 * (rFam.win + rFam.draw / 2)) / rFam.games)}% score${varName && rLine.games ? `<br>This line exactly: ${opRecordText(rLine)}` : ''} <button class="link" id="opLib">Show in Library</button>` : `None in your Library yet. Analysed games with this opening are counted here (set your names in ${setLink()}).`}</p>
        ${variations.length ? `<div class="sect">${variations.length} line${variations.length > 1 ? 's' : ''} in this family</div><div class="opvars">${variations.slice(0, 400).map(l => `<button class="oprow sm${OP.line === l.id ? ' on' : ''}" data-line="${l.id}"><span class="opn">${opLearned(l.ucis) ? '<span class="oplearn" title="Learned">✓</span> ' : ''}${esc(l.variation || l.name)}</span><span class="opm">${esc(opTail(l.ucis))}</span><span class="eco">${l.eco}</span></button>`).join('')}</div>` : ''}
      </div>
    </div></div>`;
  const cv = $('opBoard'), ply = OP.ply, pre = ply ? OP.ucis[ply - 1] : null, hl = pre ? [sqFrom(pre.slice(0, 2)), sqFrom(pre.slice(2, 4))] : [];
  const draw = () => { if ($('opBoard') === cv) drawBoardCanvas(cv, fen, { hl, hlColor: '#f7c631', flip, animate: true, redraw: draw }); };
  // keep the motion state of the previous board: the step is animated even though the canvas is new
  if (OP.cv && OP.cvFen) { CV_MOTION.set(cv, { fen: OP.cvFen, flip: OP.cvFlip, run: null, raf: 0 }); }
  draw(); OP.cv = cv; OP.cvFen = fen; OP.cvFlip = flip;
  cvCoords('opBoard', flip);
  el.querySelectorAll('[data-ply]').forEach(b => b.onclick = () => opGo(+b.dataset.ply));
  el.querySelectorAll('[data-next]').forEach(b => b.onclick = () => opFollow(b.dataset.next));
  el.querySelectorAll('[data-line]').forEach(b => b.onclick = () => opSelectLine(+b.dataset.line));
  $('opFirst').onclick = () => opGo(0); $('opPrev').onclick = () => opStep(-1); $('opNext').onclick = () => opStep(1); $('opLast').onclick = () => opGo(1e9);
  $('opFlip').onclick = () => { OP.flip = !flip; renderOpDetail(); };
  $('opBack').onclick = () => { OP.open = false; $('view-openings').classList.remove('op-open'); renderOpList(); };
  if ($('opLib')) $('opLib').onclick = () => { if (typeof C !== 'undefined' && C.f) { C.f.opening = famName; C.tab = 'games'; C.page = 1; } showView('collection'); };
  $('opAnalyse').onclick = () => openGame(`[Event "Opening: ${title.replace(/"/g, "'")}"]\n[White "?"]\n[Black "?"]\n[Result "*"]\n\n${lineMovetext(sans)} *`, { ply: OP.ply, study: true, flip });
  $('opPractise').onclick = () => opPractise(OP.ucis.slice(0, OP.ply), title);
  $('opLearn').disabled = !OP.ply;
  $('opLearn').onclick = () => opDrillStart(OP.ucis.slice(0, OP.ply), title);
  if (had) { const t = had !== 'panel' && el.querySelector(had); if (t) t.focus({ preventScroll: true }); else { el.tabIndex = -1; el.focus({ preventScroll: true }); } }
  if (focus && isPhone()) el.scrollTop = 0;
}
// Play the bot from the end of the shown moves: you take the side to move; the line's moves are on the board
function opPractise(ucis, title) {
  showView('play');
  const me = ucis.length % 2 ? 'b' : 'w';
  PL.mode = 'bot'; PL.side = me;
  plNew(START_FEN);
  PL.me = me; PL.flip = me === 'b';
  const saveMode = PL.mode; PL.mode = 'free';   // replay the line without the bot answering each move
  for (const u of ucis) { const m = parseUci(PL.pos, u); if (!m) break; plPlay(m, 'me'); }
  PL.mode = saveMode; PL.thinking = false;
  plRenderAll();
  toast(`${title}: you play ${me === 'w' ? 'White' : 'Black'} from here.`, 'ok', 4000);
}

/* ---------- Learn this line: play your side of the line from memory ----------
   OP.drill = { ucis, title, side, ply, pos, sel, targets, down, drag, tries (on this move), mistakes, done, flash, hint }
   The app plays the other side's moves. A wrong move is not played: the squares flash red and you try again; after two
   tries the piece to move is shown, after three the move itself. Results are kept per line in localStorage
   (`ca.opLearn`: { "e2e4 c7c5 …|w": { n, best, last } }) and shown as a tick in the lists. */
const OP_LEARN_KEY = 'ca.opLearn';
// the sound for a move just played on pos (check > capture > castle > move); mine = the learner's own move
const opSound = (m, pos, mine) => playSound(inCheck(pos, pos.turn) ? 'check' : m.cap ? 'capture' : m.flag === 'k' || m.flag === 'q' ? 'castle' : mine ? 'move' : 'opponent');
const opLearnAll = () => { try { const v = JSON.parse(localStorage.getItem(OP_LEARN_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
const opLearnKey = (ucis, side) => ucis.join(' ') + '|' + side;
const opLearned = ucis => { const a = opLearnAll(); return a[opLearnKey(ucis, 'w')] || a[opLearnKey(ucis, 'b')] || null; };
function opDrillStart(ucis, title, side) {
  if (!ucis.length) return;
  side = side || (ucis.length % 2 ? 'w' : 'b');                     // by default you play the side that makes the line's last move
  OP.drill = { ucis: ucis.slice(), title, side, ply: 0, pos: parseFen(START_FEN), sel: null, targets: [], down: null, drag: null, tries: 0, mistakes: 0, done: false, flash: null, hint: 0, gen: (OP.drill ? OP.drill.gen : 0) + 1 };
  OP.flip = side === 'b';
  renderOpDetail();
  opDrillNext();
}
function opDrillStop() { OP.drill = null; renderOpDetail(); }
const opDrillMyTurn = () => { const d = OP.drill; return d && !d.done && d.ply < d.ucis.length && d.pos.turn === d.side; };
// play the line's moves for the other side until it is your turn (or the line ends)
function opDrillNext() {
  const d = OP.drill; if (!d) return;
  if (d.ply >= d.ucis.length) return opDrillFinish();
  if (d.pos.turn === d.side) { opDrillUpdate(); opDrillDraw(); return; }
  const gen = d.gen;
  setTimeout(() => {
    if (!OP.drill || OP.drill.gen !== gen) return;
    const m = parseUci(d.pos, d.ucis[d.ply]); if (!m) return opDrillStop();
    const san = moveToSan(d.pos, m); makeMove(d.pos, m); d.ply++; d.last = [m.from, m.to];
    opSound(m, d.pos, false);
    announce(`${d.side === 'w' ? 'Black' : 'White'} plays ${san}.`);
    opDrillDraw(); opDrillNext();
  }, d.ply ? 420 : 250);
}
function opDrillTry(from, to) {
  const d = OP.drill; if (!opDrillMyTurn()) return;
  const want = parseUci(d.pos, d.ucis[d.ply]);
  const cands = legalMoves(d.pos).filter(m => m.from === from && m.to === to);
  if (!cands.length) { d.sel = null; d.targets = []; opDrillDraw(); return; }
  const m = cands.find(c => !c.promo || c.promo === (want && want.promo)) || cands[0];
  d.sel = null; d.targets = [];
  if (want && uciOf(m) === uciOf(want)) {
    const san = moveToSan(d.pos, m); makeMove(d.pos, m); d.ply++; d.last = [m.from, m.to]; d.tries = 0; d.hint = 0;
    opSound(m, d.pos, true);
    announce(`Correct: ${san}.`);
    opDrillDraw(); opDrillNext(); opDrillUpdate();
    return;
  }
  // wrong: not played; flash the squares, count it once per move, show more help after each try
  if (!d.tries) d.mistakes++;
  d.tries++; d.hint = Math.max(d.hint, d.tries >= 3 ? 2 : d.tries >= 2 ? 1 : 0);
  d.flash = { sq: [from, to], t: performance.now() };
  const want2 = want && moveToSan(d.pos, want);
  announce(d.hint >= 2 ? `Not this line. The move is ${want2}.` : d.hint >= 1 ? `Not this line. Try a move with the piece on ${'abcdefgh'[want.from & 7]}${(want.from >> 3) + 1}.` : 'Not this line. Try again.');
  playSound('bad');
  opDrillUpdate(); opDrillDraw();
  setTimeout(() => { if (OP.drill === d) { d.flash = null; opDrillDraw(); } }, 650);
}
function opDrillFinish() {
  const d = OP.drill; if (!d || d.done) return;
  d.done = true;
  const all = opLearnAll(), k = opLearnKey(d.ucis, d.side), r = all[k] || { n: 0, best: null };
  r.n++; r.best = r.best == null ? d.mistakes : Math.min(r.best, d.mistakes); r.last = new Date().toISOString().slice(0, 10);
  all[k] = r; try { localStorage.setItem(OP_LEARN_KEY, JSON.stringify(all)); } catch (e) { /* storage full or off */ }
  announce(d.mistakes ? `Line done with ${d.mistakes} mistake${d.mistakes > 1 ? 's' : ''}.` : 'Line done without a mistake.');
  opDrillUpdate(); opDrillDraw();
  playSound(d.mistakes ? 'end' : 'good');
}
function opDrillSquareAt(e) {
  const cv = $('opBoard'), r = cv.getBoundingClientRect();
  const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
  if (x < 0 || x > 7 || y < 0 || y > 7) return null;
  return OP.flip ? y * 8 + (7 - x) : (7 - y) * 8 + x;
}
function opDrillDraw() {
  const d = OP.drill, cv = $('opBoard'); if (!d || !cv) return;
  drawBoardCanvas(cv, toFen(d.pos), { hl: d.last || [], hlColor: '#f7c631', flip: !!OP.flip, animate: true, redraw: opDrillDraw, drag: d.drag });
  const ctx = cv.getContext('2d'), q = cv.width / 8, fl = !!OP.flip;
  const xy = s => [(fl ? 7 - (s & 7) : s & 7) * q, (fl ? s >> 3 : 7 - (s >> 3)) * q];
  if (d.sel != null) { const [x, y] = xy(d.sel); ctx.fillStyle = 'rgba(120,200,60,.45)'; ctx.fillRect(x, y, q, q); }
  for (const m of d.targets) { const [x, y] = xy(m.to); ctx.fillStyle = 'rgba(20,20,20,.22)'; ctx.beginPath(); ctx.arc(x + q / 2, y + q / 2, q * 0.15, 0, TAU); ctx.fill(); }
  if (d.flash) for (const s of d.flash.sq) { const [x, y] = xy(s); ctx.fillStyle = 'rgba(235,97,80,.55)'; ctx.fillRect(x, y, q, q); }
  const want = opDrillMyTurn() && d.hint ? parseUci(d.pos, d.ucis[d.ply]) : null;
  if (want) {
    const [x, y] = xy(want.from); ctx.strokeStyle = '#48c1f9'; ctx.lineWidth = q * 0.08; ctx.strokeRect(x + q * 0.04, y + q * 0.04, q * 0.92, q * 0.92);
    if (d.hint >= 2) { const [x1, y1] = xy(want.to); ctx.strokeRect(x1 + q * 0.04, y1 + q * 0.04, q * 0.92, q * 0.92); }
  }
  cv.setAttribute('aria-label', `Learning board: ${describePosition(toFen(d.pos))}`);
}
function opDrillUpdate() {
  const d = OP.drill, el = $('opDrillInfo'); if (!d || !el) return;
  const mine = d.ucis.filter((u, i) => (i % 2 ? 'b' : 'w') === d.side).length, done = d.ucis.slice(0, d.ply).filter((u, i) => (i % 2 ? 'b' : 'w') === d.side).length;
  const want = opDrillMyTurn() ? parseUci(d.pos, d.ucis[d.ply]) : null;
  const rec = opLearnAll()[opLearnKey(d.ucis, d.side)];
  el.innerHTML = d.done
    ? `<p class="opdone ${d.mistakes ? '' : 'clean'}"><b>${d.mistakes ? `Done, with ${d.mistakes} mistake${d.mistakes > 1 ? 's' : ''}.` : 'Learned without a mistake!'}</b></p><p class="sm mute">${rec ? `Played ${rec.n}× · best: ${rec.best ? rec.best + ' mistake' + (rec.best > 1 ? 's' : '') : 'no mistakes'}.` : ''}</p>
      <div class="row tight"><button class="btn sm" id="opDrAgain">Again</button>${opNextLine() ? '<button class="btn ghost sm" id="opDrNext">Next line</button>' : ''}<button class="btn ghost sm" id="opDrStop">Done</button></div>`
    : `<p class="sm"><b>${opDrillMyTurn() ? 'Your move' : 'Wait…'}</b> · move ${done + (opDrillMyTurn() ? 1 : 0)} of ${mine} for ${d.side === 'w' ? 'White' : 'Black'}${d.mistakes ? ` · <span class="res-l">${d.mistakes} mistake${d.mistakes > 1 ? 's' : ''}</span>` : ''}</p>
      <p class="sm mute" aria-live="polite">${d.tries ? (d.hint >= 2 ? `Not this line. Play <b>${esc(moveToSan(d.pos, want))}</b>.` : d.hint >= 1 ? 'Not this line. The piece to move is outlined.' : 'Not this line. Try again.') : 'Play the moves of this line from memory. Wrong moves are not played.'}</p>
      <div class="row tight"><button class="btn ghost sm" id="opDrHint"${opDrillMyTurn() ? '' : ' disabled'}>${d.hint ? 'Show the move' : 'Hint'}</button><button class="btn ghost sm" id="opDrSide">Play ${d.side === 'w' ? 'Black' : 'White'} instead</button><button class="btn ghost sm" id="opDrRestart">Restart</button><button class="btn ghost sm" id="opDrStop">Stop</button></div>`;
  const on = (id, f) => { if ($(id)) $(id).onclick = f; };
  on('opDrHint', () => { if (!opDrillMyTurn()) return; if (!d.tries && !d.hint) d.mistakes++; d.hint = Math.min(2, d.hint + 1); d.tries = Math.max(d.tries, 1); opDrillUpdate(); opDrillDraw(); });
  on('opDrSide', () => opDrillStart(d.ucis, d.title, d.side === 'w' ? 'b' : 'w'));
  on('opDrRestart', () => opDrillStart(d.ucis, d.title, d.side));
  on('opDrAgain', () => opDrillStart(d.ucis, d.title, d.side));
  on('opDrStop', opDrillStop);
  on('opDrNext', () => { const n = opNextLine(); if (!n) return; OP.line = n.id; OP.fam = n.family; OP.ucis = n.ucis.slice(); OP.ply = n.ucis.length; renderOpList(); opDrillStart(n.ucis, n.name, d.side); });
}
// the next named line in the same family (A–Z list order of the family), after the one being learned
function opNextLine() {
  const d = OP.drill, cat = openingCatalogue(), fam = d && cat.byName.get(OP.fam); if (!fam) return null;
  const i = fam.lines.findIndex(l => l.ucis.join(' ') === d.ucis.join(' '));
  return i >= 0 && i + 1 < fam.lines.length ? fam.lines[i + 1] : null;
}
function opDrillBind() {
  const cv = $('opBoard'); if (!cv || cv._drill) return;
  cv._drill = true;
  cv.addEventListener('pointerdown', e => {
    const d = OP.drill; if (!d || e.button !== 0) return;
    const sq = opDrillSquareAt(e); if (sq == null) return;
    e.preventDefault();
    if (!opDrillMyTurn()) return;
    if (d.sel != null && d.targets.some(m => m.to === sq)) { opDrillTry(d.sel, sq); d.down = null; return; }
    const own = d.pos.b[sq] && colorOf(d.pos.b[sq]) === d.pos.turn;
    d.down = sq; d.downAt = canvasDragPoint(cv, e);
    if (own) { d.sel = sq; d.targets = legalMoves(d.pos).filter(m => m.from === sq); } else { d.sel = null; d.targets = []; }
    opDrillDraw();
  });
  cv.addEventListener('pointermove', e => {
    const d = OP.drill; if (!d || d.down == null || d.sel !== d.down) return;
    const pt = canvasDragPoint(cv, e);
    if (!d.drag) { const s0 = d.downAt; if (!s0 || Math.hypot(pt.x - s0.x, pt.y - s0.y) < cv.width * 0.012) return; try { cv.setPointerCapture(e.pointerId); } catch (_) {} }
    d.drag = { from: d.down, x: pt.x, y: pt.y };
    if (!d.raf) d.raf = requestAnimationFrame(() => { d.raf = 0; opDrillDraw(); });
  });
  cv.addEventListener('pointerup', e => {
    const d = OP.drill; if (!d) return;
    const dragged = !!d.drag; d.drag = null;
    if (e.button !== 0 || d.down == null) { if (dragged) opDrillDraw(); return; }
    const sq = opDrillSquareAt(e), from = d.down; d.down = null;
    if (sq != null && sq !== from && d.sel === from) { if (dragged) canvasNoSlide(cv); opDrillTry(from, sq); } else if (dragged) opDrillDraw();
  });
  cv.addEventListener('pointercancel', () => { const d = OP.drill; if (d) { d.drag = null; d.down = null; opDrillDraw(); } });
  attachMoveInput(cv.parentElement, { label: 'Type your move', fen: () => (OP.drill ? toFen(OP.drill.pos) : START_FEN), enabled: () => opDrillMyTurn(), onMove: m => opDrillTry(m.from, m.to) });
}
function renderOpDrill(el) {
  const d = OP.drill;
  $('view-openings').classList.toggle('op-open', !!OP.open);
  el.innerHTML = `<div class="body">
    <button class="btn ghost sm opback" id="opBack">‹ All openings</button>
    <div class="ophead"><h3>Learn: ${esc(d.title)}</h3></div>
    <div class="opgrid">
      <div class="opboardcol"><div class="cvframe"><div class="rk" id="opBoardRk"></div><canvas id="opBoard" width="640" height="640" aria-label="Learning board"></canvas><div class="fl" id="opBoardFl"></div></div></div>
      <div class="opinfo"><div class="opmoves sm">${esc(lineMovetext(lineSans(d.ucis)))}</div><div id="opDrillInfo"></div></div>
    </div></div>`;
  // the line itself is hidden while you play it from memory, and shown at the end
  el.querySelector('.opmoves').hidden = !d.done;
  $('opBack').onclick = () => { OP.open = false; OP.drill = null; $('view-openings').classList.remove('op-open'); renderOpList(); renderOpDetail(); };
  cvCoords('opBoard', !!OP.flip);
  opDrillBind(); opDrillUpdate(); opDrillDraw();
}
