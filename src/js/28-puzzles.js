/* Puzzles page. Sources: random (generated here with Stockfish), my games (your own mistakes from analysed games) and
   the whole library (any analysed game, including "punish the mistake" positions). Difficulty 1..10 is this app's own
   estimate (see 15-puzzles.js). Puzzles are stored in IndexedDB so each one is verified only once. */
const PZ = { cur: null, pos: null, idx: 0, sel: null, targets: [], flip: false, flash: null, hint: null, state: 'idle', wrong: 0, failed: false, usedHint: false,
  busy: null, bg: null, lastMove: null, msg: null, built: false, down: null, locked: false, stats: null, timers: [], repeat: false };
const PZ_KEY = 'ca.puzzles';
const PZ_SRC = { random: ['Random', 'Positions generated with Stockfish, found offline on this computer'], mine: ['My games', 'Mistakes you made in your analysed games: find the move you missed'], review: ['Review mistakes', 'Your own mistakes again, spaced out over days until you get them right (spaced repetition)'], library: ['All analysed games', 'Mistakes by anyone in your Library, and how to punish them'] };
const PZ_LEVELS = [['Beginner', 1, 2], ['Easy', 3, 4], ['Medium', 5, 6], ['Hard', 7, 8], ['Expert', 9, 10]];

function pzStats() {
  if (PZ.stats) return PZ.stats;
  let s = {}; try { s = JSON.parse(localStorage.getItem(PZ_KEY) || '{}') || {}; } catch (e) { s = {}; }
  PZ.stats = { rating: 800, solved: 0, failed: 0, streak: 0, best: 0, by: {}, src: 'random', min: 1, max: 10, ...s };
  if (!PZ_SRC[PZ.stats.src]) PZ.stats.src = 'random';
  if (!Array.isArray(PZ.stats.hist)) PZ.stats.hist = PZ.stats.solved + PZ.stats.failed ? [[Date.now(), PZ.stats.rating]] : [];   // records from before 3.2 had no history
  return PZ.stats;
}
function pzSave() { try { localStorage.setItem(PZ_KEY, JSON.stringify(PZ.stats)); } catch (e) { /* storage full or disabled */ } }
const pzTimer = (fn, ms) => { const t = setTimeout(fn, ms); PZ.timers.push(t); return t; };
const pzClearTimers = () => { PZ.timers.forEach(clearTimeout); PZ.timers = []; };

/* ---------- the puzzle pool that ships with the app (tools/make-puzzles.mjs) ---------- */
async function pzImportSeed() {
  let seed; try { seed = JSON.parse((document.getElementById('puz-seed') || {}).textContent || '{}'); } catch (e) { return 0; }
  if (!seed || !Array.isArray(seed.puzzles) || !seed.puzzles.length) return 0;
  const ver = String(seed.generated || seed.puzzles.length);
  let done = null; try { done = localStorage.getItem('ca.puzzleSeed'); } catch (e) { /* ignore */ }
  if (done === ver) return 0;
  const have = new Set((await Store.puzzles().catch(() => [])).map(p => p.id)), out = [];
  for (const [fen, solS, altS, , depthNeeded, margin, mate] of seed.puzzles) {
    const sol = solS.split(' '), id = puzzleId(fen, sol[0]);
    if (have.has(id)) continue;
    const line = puzzleLine(fen, sol, sol.length); if (line.length !== sol.length) continue;
    const mateIn = mate || null, f = puzzleFeatures(fen, sol, mateIn);
    out.push({ id, fen, sol, san: line.map(x => x.san), alt: altS ? altS.split(' ') : [], color: parseFen(fen).turn, mateIn, depthNeeded, margin,
      diff: puzzleDifficulty({ ...f, mateIn, depthNeeded, margin }), themes: f.themes, len: f.len, sac: f.sac, src: 'random', gid: '', ply: 0, prev: '', note: 'A generated position', who: '', created: Date.now(), tries: 0, solved: 0, fails: 0, seed: 1 });
  }
  if (out.length) await Store.putPuzzles(out);
  try { localStorage.setItem('ca.puzzleSeed', ver); } catch (e) { /* ignore */ }
  return out.length;
}

/* ---------- page skeleton + controls ---------- */
function renderPuzzles() {
  const host = $('puzBody');
  if (!PZ.built) {
    host.innerHTML = `<div class="puzlay">
      <div class="puzleft"><div class="puzwho" id="puzTop"></div><div class="cvframe"><div class="rk" id="puzBoardRk"></div><canvas id="puzBoard" width="800" height="800" aria-label="Puzzle board"></canvas><div class="fl" id="puzBoardFl"></div></div><div class="puzwho" id="puzBot"></div></div>
      <div class="puzright">
        <div class="panel"><div class="body" id="puzCtl"></div></div>
        <div class="panel"><div class="body" id="puzCard"></div></div>
        <div class="panel"><div class="panelhd">Your puzzle record</div><div class="body" id="puzStats"></div></div>
      </div></div>`;
    const cv = $('puzBoard');
    attachMoveInput(cv.parentElement, { label: 'Type your move', fen: () => toFen(PZ.pos), enabled: () => PZ.state === 'play' && !PZ.locked && !!PZ.pos, onMove: m => pzAttempt(m.from, m.to) });
    PZ.marks = makeMarks({ el: cv, squareAt: pzSquareAt, flip: () => !!PZ.flip, key: () => (PZ.pos ? toFen(PZ.pos) : ''), redraw: () => pzDraw(), unselect: () => { PZ.sel = null; PZ.targets = []; PZ.down = null; PZ.drag = null; } });
    cv.addEventListener('pointerdown', pzDown); cv.addEventListener('pointerup', pzUp); cv.addEventListener('pointermove', pzMove);
    cv.addEventListener('pointercancel', () => { PZ.drag = null; PZ.down = null; pzDraw(); });
    PZ.built = true;
    PZ.flip = false;
    setupViewSheet('puzzles', 'Options & record', '⚙  Options & record', [$('puzCtl').parentElement, $('puzStats').parentElement], $('puzCard').parentElement);
    pzTimer(pzDraw, 250);   // piece images may still be decoding
  }
  renderPzControls(); renderPzCard(); renderPzStats(); pzDraw(); fitSoon();
  if (!PZ.cur && !PZ.busy && PZ.state === 'idle' && !PZ.starting) { PZ.starting = true; pzImportSeed().catch(() => 0).then(() => pzNext({ quiet: true })).finally(() => { PZ.starting = false; }); }
}
function renderPzControls() {
  const st = pzStats(), el = $('puzCtl'); if (!el) return;
  const opts = (v) => Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}"${i + 1 === v ? ' selected' : ''}>${i + 1}</option>`).join('');
  el.innerHTML = `<div class="sect" style="margin-top:0">Where from</div>
    <div class="seg wide" id="pzSrc" role="group" aria-label="Where the puzzles come from">${Object.entries(PZ_SRC).map(([k, v]) => `<button data-v="${k}" class="${k === st.src ? 'on' : ''}" aria-pressed="${k === st.src}" title="${esc(v[1])}">${v[0]}</button>`).join('')}</div>
    <div class="sect">Difficulty</div>
    <div class="row tight"><label class="sm">from <select id="pzMin" style="width:auto">${opts(st.min)}</select></label><label class="sm">to <select id="pzMax" style="width:auto">${opts(st.max)}</select></label>
      <span class="pzlv" role="group" aria-label="Difficulty">${PZ_LEVELS.map(([n, a, b]) => `<button class="chip lv${st.min === a && st.max === b ? ' on' : ''}" aria-pressed="${st.min === a && st.max === b}" data-a="${a}" data-b="${b}" title="Levels ${a}–${b}">${n}</button>`).join('')}<button class="chip lv${st.min === 1 && st.max === 10 ? ' on' : ''}" aria-pressed="${st.min === 1 && st.max === 10}" data-a="1" data-b="10">Any</button></span></div>
    <p class="note" style="margin:6px 0 0">The 1–10 level is this app’s own estimate: how deep Stockfish must search before it settles on the move, how many moves you must find, and whether the first one gives something up. It is not a Chess.com or Lichess puzzle rating.</p>`;
  $('pzSrc').querySelectorAll('button').forEach(b => b.onclick = () => { st.src = b.dataset.v; pzSave(); renderPzControls(); pzNext({}); });
  pzDueCount().then(n => { const b = el.querySelector('#pzSrc [data-v="review"]'); if (b && n) b.insertAdjacentHTML('beforeend', ` <span class="due" title="${n} due now">${n}</span>`); });
  if (st.src === 'review') el.insertAdjacentHTML('beforeend', '<p class="note" style="margin:6px 0 0">Review mistakes ignores the difficulty range: every one of your mistakes comes back on its schedule (1, 3, 7, 14, 30, 60 days while you keep solving it; 10 minutes after a miss).</p>');
  const range = (a, b) => { st.min = Math.min(a, b); st.max = Math.max(a, b); pzSave(); renderPzControls(); };
  $('pzMin').onchange = e => { range(+e.target.value, Math.max(+e.target.value, st.max)); pzNext({}); };
  $('pzMax').onchange = e => { range(Math.min(+e.target.value, st.min), +e.target.value); pzNext({}); };
  el.querySelectorAll('.lv').forEach(b => b.onclick = () => { range(+b.dataset.a, +b.dataset.b); pzNext({}); });
}
function renderPzStats() {
  const st = pzStats(), el = $('puzStats'); if (!el) return;
  const att = st.solved + st.failed;
  const bars = Array.from({ length: 10 }, (_, i) => {
    const [s, t] = st.by[i + 1] || [0, 0], h = t ? Math.max(6, Math.round(58 * Math.min(1, t / Math.max(1, ...Object.values(st.by).map(x => x[1]))))) : 3;
    return `<div class="pzbar" title="Level ${i + 1}: ${s} solved of ${t}"><i style="height:${h}px"><b style="height:${t ? Math.round(100 * s / t) : 0}%"></b></i><span>${i + 1}</span></div>`;
  }).join('');
  const tried = Object.entries(st.by).filter(([, [, t]]) => t).map(([lv, [s, t]]) => `level ${lv}: ${s} of ${t} solved without a mistake`);
  const barsLabel = tried.length ? 'Puzzles tried per level: ' + tried.join('; ') : 'No puzzles tried yet';
  el.innerHTML = `<div class="stats"><div class="stat"><div class="k">Puzzle rating</div><div class="v">${st.rating}</div><div class="s">starts at 800</div></div>
    <div class="stat"><div class="k">Solved</div><div class="v">${st.solved}</div><div class="s">${att ? Math.round(100 * st.solved / att) + '% first-try' : 'none yet'}</div></div>
    <div class="stat"><div class="k">Streak</div><div class="v">${st.streak}</div><div class="s">best ${st.best}</div></div></div>
    <div class="sect">By level</div><div class="pzbars" role="img" aria-label="${esc(barsLabel)}">${bars}</div>
    <p class="note" style="margin:2px 0 0">${tried.length ? 'Puzzles tried per level; the coloured part was solved without a mistake.' : 'Solve puzzles to see how you do at each level.'}</p>
    <div class="sect">Puzzle days</div><div id="pzCal"></div>
    <div class="sect">Rating history</div><div id="pzRatingCh" class="chartbox"></div>
    <details class="manage"><summary>Manage training data</summary><div class="row tight"><button class="btn ghost sm danger" id="pzReset">Reset record</button><button class="btn ghost sm danger" id="pzClear">Delete all stored puzzles</button></div></details>`;
  renderPzCalendar(st);
  const hp = pzHistory().map(([t, y]) => ({ t, y }));
  timeChart($('pzRatingCh'), { series: [{ name: 'Puzzle rating', color: '#b48ef0', points: dailySeries(hp, 'last') }], daily: true, h: 150, legend: false, yFmt: v => Math.round(v),
    empty: 'Solve a few puzzles to see your rating develop.', tip: p => [`Puzzle rating: ${Math.round(p.y)}${p.n > 1 ? ` (${p.n} puzzles that day, ${Math.round(p.lo)}–${Math.round(p.hi)})` : ''}`] });
  $('pzReset').onclick = () => { if (!confirm('Reset your puzzle rating, streak and counters?')) return; Object.assign(st, { rating: 800, solved: 0, failed: 0, streak: 0, best: 0, by: {}, hist: [] }); pzSave(); renderPzStats(); };
  $('pzClear').onclick = async () => { if (!confirm('Delete every stored puzzle? Puzzles can be generated again at any time.')) return; const all = await Store.puzzles().catch(() => []); await Store.delPuzzles(all.map(p => p.id)).catch(() => {}); try { localStorage.removeItem('ca.puzzleSeed'); } catch (e) { /* ignore */ } PZ.cur = null; PZ.pos = null; PZ.state = 'idle'; toast(`Deleted ${all.length} puzzles.`); renderPuzzles(); };
}

// a GitHub-style calendar of the last 12 months: puzzles tried per day, with the day's rating change in the tip
function renderPzCalendar(st) {
  const host = $('pzCal'); if (!host) return;
  const days = puzzleDays(st.hist), today = localDay(Date.now()).key, from = addDays(today, -364);
  if (!days.size) { host.innerHTML = '<p class="sm mute" style="margin:0">Solve puzzles to fill your calendar, one square per day.</p>'; return; }
  const inRange = [...days.values()].filter(e => e.key >= from), th = heatThresholds(inRange.map(e => e.n)), ds = dayStreaks([...days.keys()]);
  const sign = v => (v > 0 ? '+' + v : String(v));
  host.innerHTML = calendarHtml({ from, to: today, cell: k => { const e = days.get(k); return e ? { cls: 'l' + heatLevel(e.n, th) } : null; }, label: `Puzzle calendar of the last 12 months: puzzles on ${inRange.length} days; current streak ${ds.current} days, longest ${ds.longest.n}.` }) +
    `<p class="calsum">Current streak <b>${ds.current}</b> day${ds.current === 1 ? '' : 's'} · longest ${ds.longest.n} · ${inRange.length} puzzle days this year</p>`;
  bindHeatTips(host, k => { const e = days.get(k), when = dayKeyDate(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); return e ? `${when}: ${e.n} puzzle${e.n > 1 ? 's' : ''} · ${e.solved} solved · rating ${sign(e.net)}` : `${when}: no puzzles`; });
}

/* ---------- choosing / generating ---------- */
function pzInRange(p, w) { return p.src === w.src && p.diff >= w.min && p.diff <= w.max; }
async function pzNext(o = {}) {
  if (PZ.busy || PZ.picking) { if (!o.quiet && PZ.busy) toast('A puzzle is being prepared…'); return; }
  PZ.picking = true;
  try { return await pzPick(o); } finally { PZ.picking = false; }
}
async function pzPick(o) {
  const st = pzStats(), want = { src: st.src, min: st.min, max: st.max };
  pzStopBg(); pzClearTimers();
  PZ.msg = null;
  const all = await Store.puzzles().catch(() => []);
  if (want.src === 'review') return pzPickReview(all);
  const range = all.filter(p => pzInRange(p, want) && (!PZ.cur || p.id !== PZ.cur.id));
  const fresh = range.filter(p => !p.solved);
  if (fresh.length) return pzLoad(fresh[Math.floor(Math.random() * fresh.length)]);
  const hit = await pzGenerate(want, all);
  if (hit) return pzLoad(hit);
  if (range.length) { PZ.repeat = true; return pzLoad(range[Math.floor(Math.random() * range.length)]); }
  // nothing at the wanted level: offer the closest unsolved puzzle of this source
  const away = p => (p.diff < want.min ? want.min - p.diff : p.diff > want.max ? p.diff - want.max : 0);
  const near = all.filter(p => p.src === want.src && !p.solved && (!PZ.cur || p.id !== PZ.cur.id)).sort((a, b) => away(a) - away(b) || Math.random() - 0.5)[0];
  if (near) { PZ.msg = `No level ${want.min === want.max ? want.min : want.min + '–' + want.max} puzzle was available${want.src === 'random' ? ' (the very hardest ones are rare)' : ''}, so here is the closest one: level ${near.diff}.`; return pzLoad(near); }
  PZ.cur = null; PZ.pos = null; PZ.state = 'none'; renderPzCard(); pzDraw();
}
/* Review mistakes: your own mistakes ("My games" puzzles) on a spaced-repetition schedule, at any level. When nothing
   is due, new mistakes from recently analysed games are turned into puzzles; otherwise the next due time is shown. */
async function pzPickReview(all) {
  const deck = all.filter(p => p.src === 'mine' && (!PZ.cur || p.id !== PZ.cur.id)), q = srsQueue(deck);
  if (q.length) return pzLoad(q[0]);
  const hit = await pzGenerate({ src: 'mine', min: 1, max: 10 }, all);
  if (hit) return pzLoad(hit);
  const next = deck.filter(p => p.srs).sort((a, b) => a.srs.due - b.srs.due)[0];
  PZ.msg = next ? `All caught up: nothing to review right now. The next mistake comes back ${agoText2(next.srs.due)}.` : (PZ.msg || 'No mistakes to review yet. Analyse some of your own games first.');
  PZ.cur = null; PZ.pos = null; PZ.state = 'none'; renderPzCard(); pzDraw();
}
const agoText2 = t => { const m = Math.max(1, Math.round((t - Date.now()) / 60000)); return m < 60 ? `in ${m} min` : m < 1440 * 2 ? `in ${Math.round(m / 60)} h` : `in ${Math.round(m / 1440)} days`; };
// how many review puzzles are due (shown on the source button)
async function pzDueCount() { const all = await Store.puzzles().catch(() => []); return srsQueue(all.filter(p => p.src === 'mine')).length; }
function pzSrsUpdate(p, ok) { if (p.src !== 'mine') return; p.srs = srsNext(p.srs, ok); Store.putPuzzles([p]).catch(() => {}); }
function pzStopBg() { if (PZ.bg) { PZ.bg.stop = true; if (ENGINE && ENGINE.cancel) ENGINE.cancel(PZ.bg); PZ.bg = null; } }
function puzzlePause() { pzStopBg(); if (PZ.busy) { PZ.busy.sig.stop = true; if (ENGINE && ENGINE.cancel) ENGINE.cancel(PZ.busy.sig); } }   // reply / solution timers are left running so a puzzle is never stuck half-way
function pzProgress(txt) { if (PZ.busy) { PZ.busy.msg = txt; renderPzCard(); } }

/* Find (and store) puzzles until one matches `want`. Everything verified on the way is kept for later. */
async function pzGenerate(want, existing, o = {}) {
  const sig = o.sig || { stop: false }, accept = p => p.diff >= want.min && p.diff <= want.max, known = new Set(existing.map(p => puzFen4(p.fen)));
  const busy = o.bg ? null : (PZ.busy = { sig, found: 0, tried: 0, msg: 'Starting the engine…', t0: Date.now(), want });
  if (!o.bg) { PZ.state = 'busy'; renderPzCard(); }
  const budget = o.budget || (want.src === 'random' ? (existing.some(p => p.src === 'random') ? 25000 : 80000) : 60000), t0 = Date.now(), made = [];
  const stopNow = () => sig.stop || Date.now() - t0 > budget;
  const onFound = p => { if (known.has(puzFen4(p.fen))) return; known.add(puzFen4(p.fen)); made.push(p); Store.putPuzzles([p]).catch(() => {}); if (busy) { busy.found++; pzProgress(`Found ${busy.found} puzzle${busy.found === 1 ? '' : 's'} so far, none at level ${want.min}–${want.max} yet…`); } };
  let hit = null;
  try {
    const eng = await getEngine();
    if (want.src === 'random') {
      let g = 0;
      while (!hit && !stopNow()) {
        if (busy) busy.tried++;
        const base = { signal: sig, accept, onFound };
        hit = (g++ % 3 === 2) ? await puzzleRandomEndgame(eng, { ...base, attempts: 6 }) : await puzzleSelfPlay(eng, base);
      }
    } else hit = await pzMine(want, eng, sig, onFound, accept, stopNow, busy, existing);
  } catch (e) {
    if (e.name !== 'AbortError') { console.error(e); if (!o.bg) toast('Could not prepare puzzles: ' + e.message, 'err', 7000); }
  }
  if (busy) { PZ.busy = null; }
  if (!o.bg && !hit && !sig.stop && made.length) PZ.msg = `No level ${want.min}–${want.max} puzzle turned up in ${Math.round((Date.now() - t0) / 1000)} s, but ${made.length} puzzle${made.length === 1 ? ' was' : 's were'} found at other levels (shown if you widen the range).`;
  return hit;
}
async function pzMine(want, eng, sig, onFound, accept, stopNow, busy, existing) {
  pzProgress('Reading your analysed games…');
  const [games, reviews] = await Promise.all([Store.allGames(), Store.allReviews()]);
  const latest = new Map();
  for (const r of reviews) if (r.data && r.data.moves && r.data.ev && (!latest.has(r.gid) || latest.get(r.gid).saved < r.saved)) latest.set(r.gid, r);
  const mine = myNameSet(SET), cands = [], seen = new Set(existing.map(p => puzFen4(p.fen)));
  for (const g of games) {
    const rv = latest.get(g.id); if (!rv) continue;
    const game = parsePgn(g.pgn); if (!game.plies.length || game.plies.length !== rv.data.moves.length) continue;
    let opt;
    if (want.src === 'mine') {
      const sides = ['w', 'b'].filter(c => mine.has(String(c === 'w' ? g.white : g.black).toLowerCase()));
      if (!sides.length) continue;
      opt = { missedSides: sides, punishSides: [] };
    } else opt = { missedSides: ['w', 'b'], punishSides: ['w', 'b'] };
    for (const c of puzzleCandidates(game, rv.data, opt)) if (!seen.has(puzFen4(c.fen))) cands.push({ ...c, gid: g.id });
  }
  if (!cands.length) {
    PZ.msg = want.src === 'mine'
      ? (mine.size ? 'No usable mistakes in your analysed games yet. Analyse more of your games (Review or Chess.com → Analyse games), then try again.' : 'Set your username in Settings → Library & accounts (or press “This is me” on the Chess.com page) so I know which games are yours.')
      : 'Your Library has no analysed games with a clear mistake yet. Analyse some games first.';
    return null;
  }
  for (let k = cands.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [cands[k], cands[j]] = [cands[j], cands[k]]; }
  let n = 0;
  for (const c of cands) {
    if (stopNow()) break;
    n++; if (busy) busy.tried = n;
    pzProgress(`Checking position ${n} of ${cands.length}…`);
    const p = await puzzleBuild(eng, c.fen, { src: want.src, gid: c.gid, ply: c.ply, prev: c.prev, who: c.who, note: c.note }, { signal: sig });
    if (!p) continue;
    onFound(p);
    if (accept(p)) return p;
  }
  return null;
}
/* keep a few puzzles in reserve while the user solves the current one */
async function pzTopUp() {
  if (!SET.pzPrefetch || PZ.busy || PZ.bg || S.view !== 'puzzles') return;
  const st = pzStats(), want = { src: st.src === 'review' ? 'mine' : st.src, min: st.src === 'review' ? 1 : st.min, max: st.src === 'review' ? 10 : st.max };
  const all = await Store.puzzles().catch(() => []);
  if (all.filter(p => pzInRange(p, want) && !p.solved && (!PZ.cur || p.id !== PZ.cur.id)).length >= 3) return;
  const sig = PZ.bg = { stop: false };
  await pzGenerate(want, all, { sig, bg: true, budget: 45000 });
  if (PZ.bg === sig) PZ.bg = null;
}

/* ---------- playing ---------- */
function pzLoad(p) {
  pzClearTimers();
  Object.assign(PZ, { note: null, lastDelta: null, cur: p, pos: parseFen(p.fen), idx: 0, sel: null, targets: [], flash: null, hint: null, state: 'play', wrong: 0, failed: false, usedHint: false, locked: false, flip: p.color === 'b', t0: Date.now() });
  PZ.lastMove = p.prev && p.prev.length >= 4 ? { from: sqFrom(p.prev.slice(0, 2)), to: sqFrom(p.prev.slice(2, 4)) } : null;
  // like Chess.com: show the position a moment, then the opponent plays the move that set the puzzle up
  const before = PZ.lastMove && pieceMotion() ? unmoveFen(p.fen, p.prev) : null;
  PZ.introFen = before; PZ.preview = null; PZ.drag = null;
  if (before) {
    PZ.locked = true;
    pzTimer(() => { PZ.introFen = null; PZ.locked = false; const m = parseUci(parseFen(before), p.prev); playSound(m && m.cap ? 'capture' : 'opponent'); pzDraw(); renderPzCard(); }, 380);
  }
  renderPzCard(); renderPzStats(); pzDraw();
  pzTimer(pzTopUp, 600);
}
function pzDown(e) {
  if (e.button !== 0) return;
  if (PZ.state !== 'play' || PZ.locked) return;
  e.preventDefault();
  const sq = pzSquareAt(e); if (sq == null) return;
  PZ.down = sq; PZ.downAt = canvasDragPoint($('puzBoard'), e);
  const own = PZ.pos.b[sq] && colorOf(PZ.pos.b[sq]) === PZ.pos.turn;
  if (PZ.sel != null && PZ.targets.some(m => m.to === sq)) { pzAttempt(PZ.sel, sq); PZ.down = null; return; }
  if (own) { PZ.sel = sq; PZ.targets = legalMoves(PZ.pos).filter(m => m.from === sq); }
  else { PZ.sel = null; PZ.targets = []; }
  pzDraw();
}
function pzMove(e) {
  if (PZ.down == null || PZ.sel !== PZ.down || PZ.locked) return;
  const cv = $('puzBoard'), pt = canvasDragPoint(cv, e);
  if (!PZ.drag) { const s0 = PZ.downAt; if (!s0 || Math.hypot(pt.x - s0.x, pt.y - s0.y) < cv.width * 0.012) return; try { cv.setPointerCapture(e.pointerId); } catch (_) {} }
  PZ.drag = { from: PZ.down, x: pt.x, y: pt.y };
  if (!PZ.dragRaf) PZ.dragRaf = requestAnimationFrame(() => { PZ.dragRaf = 0; pzDraw(); });
}
function pzUp(e) {
  if (e.button !== 0) return;
  const dragged = !!PZ.drag; PZ.drag = null;
  if (PZ.state !== 'play' || PZ.locked || PZ.down == null) { if (dragged) pzDraw(); return; }
  const sq = pzSquareAt(e), from = PZ.down; PZ.down = null;
  if (sq != null && sq !== from && PZ.sel === from && PZ.targets.some(m => m.to === sq)) { if (dragged) canvasNoSlide($('puzBoard')); pzAttempt(from, sq); }
  else if (dragged) pzDraw();   // dropped elsewhere: the piece goes back
}
function pzSquareAt(e) {
  const cv = $('puzBoard'), r = cv.getBoundingClientRect();
  const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
  if (x < 0 || x > 7 || y < 0 || y > 7) return null;
  return PZ.flip ? (y * 8 + (7 - x)) : ((7 - y) * 8 + x);
}
function pzApply(m, own) {
  const san = moveToSan(PZ.pos, m), color = PZ.pos.turn;
  makeMove(PZ.pos, m);
  PZ.lastMove = { from: m.from, to: m.to }; PZ.sel = null; PZ.targets = []; PZ.hint = null;
  moveSound(san, color, own);
  if (!own) announce(`Your opponent played ${san}.`);
  return san;
}
async function pzAttempt(from, to) {
  const puz = PZ.cur, cands = legalMoves(PZ.pos).filter(m => m.from === from && m.to === to);
  if (!cands.length) return;
  const want = puz.sol[PZ.idx];
  const m = cands.length === 1 ? cands[0] : cands.find(c => uciOf(c) === want) || cands.find(c => c.promo === 'q') || cands[0];
  const fenNow = toFen(PZ.pos), uci = uciOf(m);
  let verdict = puzzleAccepts(puz, PZ.idx, fenNow, uci);
  if (verdict === 'ask') {
    PZ.locked = true; PZ.sel = null; PZ.targets = []; pzDraw();
    try {
      const after = parseFen(fenNow); makeMove(after, m);
      const eng = await getEngine(), r = await eng.analyse(toFen(after), 10, { multipv: 1, movetime: 3000 });
      const left = (puz.sol.length - PZ.idx - 1) / 2;
      verdict = !!(r.lines[0] && r.lines[0].score.mate != null && r.lines[0].score.mate < 0 && -r.lines[0].score.mate <= left);
    } catch (e) { verdict = false; }
    PZ.locked = false;
    if (verdict) { pzApply(m, true); PZ.note = 'A different move mates just as fast.'; return pzSolved(); }
  }
  if (!verdict) return pzWrong(m);
  pzApply(m, true);
  PZ.idx++;
  if (PZ.idx >= puz.sol.length) return pzSolved();
  // the opponent answers, then it is the solver's turn again
  PZ.locked = true; pzDraw(); renderPzCard();
  pzTimer(() => {
    const reply = parseUci(PZ.pos, puz.sol[PZ.idx]);
    if (reply) { pzApply(reply, false); PZ.idx++; }
    PZ.locked = false; renderPzCard(); pzDraw();
  }, SET.pzReplyMs);
}
function pzWrong(m) {
  PZ.wrong++;
  PZ.flash = { from: m.from, to: m.to }; PZ.sel = null; PZ.targets = [];
  // the wrong move is played on the board, marked red, and taken back
  const after = parseFen(toFen(PZ.pos)); makeMove(after, m); PZ.preview = toFen(after); PZ.locked = true;
  playSound('bad');
  pzFail();
  renderPzCard(); pzDraw();
  pzTimer(() => { PZ.flash = null; PZ.preview = null; PZ.locked = false; pzDraw(); renderPzCard(); }, Math.max(650, (pieceMotion() ? SET.animMs : 0) + 520));
}
function pzDelta(solved, factor = 1) {
  const st = pzStats(), d = Math.round(puzzleRatingDelta(st.rating, PZ.cur.diff, solved) * factor);
  st.rating = Math.max(100, st.rating + d);
  pzHistPush(st, solved);
  return d;
}
// rating after every rated attempt: [time, rating, solved 1/0 (since 3.18.2)], for the rating graphs (Puzzles page and your Chess.com profile)
function pzHistPush(st, solved) {
  if (!Array.isArray(st.hist)) st.hist = [];
  st.hist.push([Date.now(), st.rating, solved ? 1 : 0]);
  if (st.hist.length > 4000) st.hist.splice(0, st.hist.length - 4000);
}
const pzHistory = () => { const st = pzStats(); return Array.isArray(st.hist) ? st.hist.filter(h => Array.isArray(h) && h.length >= 2) : []; };
function pzBump(solved) { const st = pzStats(), k = PZ.cur.diff, e = st.by[k] || [0, 0]; e[1]++; if (solved) e[0]++; st.by[k] = e; }
function pzFail() {
  if (PZ.failed || PZ.state === 'done') return;
  PZ.failed = true;
  const st = pzStats(); st.failed++; st.streak = 0; PZ.lastDelta = pzDelta(false); pzBump(false);
  PZ.cur.fails = (PZ.cur.fails || 0) + 1; pzSave(); renderPzStats();
  pzSrsUpdate(PZ.cur, false);
}
function pzSolved() {
  const st = pzStats(), p = PZ.cur;
  PZ.state = 'done'; PZ.locked = false; playSound('good');
  p.tries = (p.tries || 0) + 1;
  if (!PZ.failed) {
    st.solved++; st.streak++; st.best = Math.max(st.best, st.streak); PZ.lastDelta = pzDelta(true, PZ.usedHint ? 0.5 : 1); pzBump(true);
    p.solved = 1;
    pzSrsUpdate(p, !PZ.usedHint);
  } else p.solved = 0;
  pzSave(); Store.putPuzzles([p]).catch(() => {});
  renderPzCard(); renderPzStats(); pzDraw();
  if (SET.pzAutoNext && !PZ.failed && !PZ.usedHint) pzTimer(() => { if (S.view === 'puzzles' && PZ.state === 'done' && PZ.cur === p) { PZ.repeat = false; pzNext({}); } }, 1500);
}
function pzHint() {
  if (!SET.pzHints || PZ.state !== 'play' || PZ.locked) return;
  PZ.usedHint = true; PZ.hint = sqFrom(PZ.cur.sol[PZ.idx].slice(0, 2));
  renderPzCard(); pzDraw();
}
function pzShow() {
  if (PZ.state !== 'play' || PZ.locked) return;
  pzFail();
  PZ.state = 'shown'; PZ.locked = true; PZ.hint = null; PZ.sel = null; PZ.targets = [];
  const puz = PZ.cur, rest = puz.sol.slice(PZ.idx);
  renderPzCard();
  rest.forEach((u, k) => pzTimer(() => {
    const m = parseUci(PZ.pos, u); if (!m) return;
    pzApply(m, (PZ.idx + k) % 2 === 0); pzDraw();
    if (k === rest.length - 1) { PZ.state = 'done'; PZ.locked = false; puz.tries = (puz.tries || 0) + 1; puz.solved = 0; Store.putPuzzles([puz]).catch(() => {}); renderPzCard(); }
  }, 600 + k * 750));
}
async function pzSkip() {
  if (PZ.cur && PZ.state === 'play') { PZ.cur.tries = (PZ.cur.tries || 0) + 1; Store.putPuzzles([PZ.cur]).catch(() => {}); }
  pzNext({});
}
function pzAnalyse() {
  const p = PZ.cur; if (!p) return;
  const tokens = p.san.map((s, i) => (i === 0 && p.color === 'b' ? `${parseFen(p.fen).full}... ${s}` : p.color === 'w' && i % 2 === 0 ? `${parseFen(p.fen).full + i / 2}. ${s}` : p.color === 'b' && i % 2 === 1 ? `${parseFen(p.fen).full + (i + 1) / 2}. ${s}` : s));
  openGame(`[Event "Puzzle (level ${p.diff})"]\n[SetUp "1"]\n[FEN "${p.fen}"]\n[Result "*"]\n\n${tokens.join(' ')} *`);
}

/* ---------- drawing ---------- */
function pzDraw() {
  const cv = $('puzBoard'); if (!cv) return;
  // introFen: the position before the opponent's last move (it is then played in); preview: a wrong move, shown briefly
  const fen = PZ.introFen || PZ.preview || (PZ.pos ? toFen(PZ.pos) : START_FEN), hl = PZ.introFen ? [] : PZ.lastMove ? [PZ.lastMove.from, PZ.lastMove.to] : [];
  drawBoardCanvas(cv, fen, { hl, hlColor: '#f7c631', flip: PZ.flip, marks: PZ.marks, animate: true, redraw: pzDraw, drag: PZ.drag });
  const ctx = cv.getContext('2d'), q = cv.width / 8;
  const xy = s => [(PZ.flip ? 7 - (s & 7) : s & 7) * q, (PZ.flip ? s >> 3 : 7 - (s >> 3)) * q];
  const tint = (s, c) => { const [x, y] = xy(s); ctx.fillStyle = c; ctx.fillRect(x, y, q, q); };
  if (PZ.sel != null) tint(PZ.sel, 'rgba(120,200,60,.45)');
  if (PZ.hint != null) { const [x, y] = xy(PZ.hint); ctx.strokeStyle = '#6fcf3f'; ctx.lineWidth = q * 0.07; ctx.strokeRect(x + q * 0.04, y + q * 0.04, q * 0.92, q * 0.92); }
  if (PZ.flash) { tint(PZ.flash.from, 'rgba(217,89,76,.55)'); tint(PZ.flash.to, 'rgba(217,89,76,.55)'); }
  for (const m of PZ.targets) {
    const [x, y] = xy(m.to); ctx.fillStyle = 'rgba(20,20,20,.22)'; ctx.beginPath();
    if (PZ.pos.b[m.to] || m.flag === 'e') { ctx.arc(x + q / 2, y + q / 2, q * 0.5, 0, TAU); ctx.moveTo(x + q / 2 + q * 0.4, y + q / 2); ctx.arc(x + q / 2, y + q / 2, q * 0.4, 0, TAU, true); } else ctx.arc(x + q / 2, y + q / 2, q * 0.15, 0, TAU);
    ctx.fill('evenodd');   // a full ring: outer circle minus a complete inner circle
  }
  if (PZ.marks) PZ.marks.paintCanvas(ctx);
  cvCoords('puzBoard', PZ.flip);
  const top = $('puzTop'), bot = $('puzBot');
  if (top && bot) {
    const p = PZ.cur, c = p ? p.color : 'w';
    top.textContent = p ? (c === 'w' ? 'Black' : 'White') + (PZ.state === 'play' && PZ.pos.turn !== c ? ' to move' : '') : '';
    bot.textContent = p ? (c === 'w' ? 'White' : 'Black') + ' · you' + (PZ.state === 'play' && PZ.pos.turn === c ? ' — to move' : '') : '';
  }
}

/* ---------- the side card ---------- */
function renderPzCard() {
  const el = $('puzCard'); if (!el) return;
  const p = PZ.cur;
  if (PZ.state === 'busy' && PZ.busy) {
    el.innerHTML = `<div class="row"><span class="spin"></span><b>Preparing a puzzle…</b></div><p class="sm mute">${esc(PZ.busy.msg)}</p><div class="prog"><i style="width:100%;animation:pzmove 1.6s linear infinite"></i></div>
      <p class="note">Every position is checked by Stockfish so that there is exactly one good answer. Everything found on the way is kept for later.</p><div class="row"><button class="btn ghost sm" id="pzCancel">Cancel</button></div>`;
    $('pzCancel').onclick = () => { PZ.busy.sig.stop = true; if (ENGINE && ENGINE.cancel) ENGINE.cancel(PZ.busy.sig); };
    return;
  }
  if (!p) {
    el.innerHTML = `<div class="empty big" style="padding:14px"><div class="emoji">♟</div><b>${PZ.msg ? 'No puzzle found' : 'Ready when you are'}</b><p class="sm">${esc(PZ.msg || 'Pick a source and a difficulty, then start.')}</p><button class="btn" id="pzStart">Find a puzzle</button></div>`;
    $('pzStart').onclick = () => pzNext({});
    return;
  }
  const side = p.color === 'w' ? 'White' : 'Black', done = PZ.state === 'done' || PZ.state === 'shown';
  const head = `<div class="row tight"><span class="chip diffchip d${p.diff}" title="This app's own difficulty estimate">Level ${p.diff}/10 · ${diffName(p.diff)}</span><span class="chip">${esc(PZ_SRC[p.src] ? PZ_SRC[p.src][0] : p.src)}</span>${PZ.repeat ? '<span class="chip" title="Every puzzle in this range has been solved">repeat</span>' : ''}${p.src === 'mine' && p.srs ? `<span class="chip" title="Spaced repetition: higher boxes come back less often">box ${p.srs.box} · seen ${p.srs.seen}×</span>` : ''}</div>`;
  const where = p.gid && p.note ? `<p class="sm mute" style="margin:4px 0">${esc(p.note)}${p.who ? ` · ${esc(p.who)} to find the move` : ''}</p>` : (p.note ? `<p class="sm mute" style="margin:4px 0">${esc(p.note)}</p>` : '');
  let fb = '';
  if (PZ.state === 'play') {
    fb = PZ.locked ? '<p class="sm mute">…</p>' : PZ.wrong ? `<p class="fb bad">✗ That is not the move. Try again${PZ.wrong >= 2 && !PZ.usedHint ? ' — a hint is available.' : '.'}</p>` : `<p class="fb">${side} to move. ${p.sol.length > 1 ? 'Find the best continuation.' : 'Find the best move.'}</p>`;
    if (PZ.hint != null) fb += '<p class="sm mute">The highlighted piece is the one to move.</p>';
    if (PZ.idx > 0) fb += '<p class="sm mute">Correct so far — keep going.</p>';
  } else {
    const delta = PZ.lastDelta != null ? ` <span class="${PZ.lastDelta >= 0 ? 'res-w' : 'res-l'}">${PZ.lastDelta >= 0 ? '+' : ''}${PZ.lastDelta} rating</span>` : '';
    const line = p.san.map((s, i) => (i % 2 === 0 ? bestMv(s) : esc(s))).join(' ');
    fb = PZ.failed || PZ.state === 'shown'
      ? `<p class="fb bad">The solution: ${line}</p>`
      : `<p class="fb ok">✓ Solved${PZ.wrong ? ' with mistakes' : PZ.usedHint ? ' (with a hint)' : ' first try'}! ${line}${delta}</p>`;
    if (PZ.note) fb += `<p class="sm">${esc(PZ.note)}</p>`;
    if (p.themes && p.themes.length) fb += `<div class="row tight">${p.themes.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>`;
  }
  const btns = done
    ? `<button class="btn" id="pzNextB" title="Next puzzle (N)">Next puzzle →</button><button class="btn ghost sm" id="pzAn" title="Open this position in the game review to analyse it">Analyse</button>${p.gid ? '<button class="btn ghost sm" id="pzGame" title="Open the game this position comes from">Open the game</button>' : ''}`
    : `${SET.pzHints ? `<button class="btn ghost sm" id="pzHint" title="Hint (H)"${PZ.hint != null || PZ.locked ? ' disabled' : ''}>💡 Hint</button>` : ''}<button class="btn ghost sm" id="pzShow"${PZ.locked ? ' disabled' : ''}>Show solution</button><button class="btn ghost sm" id="pzSkipB">Skip</button>`;
  el.innerHTML = `${head}${PZ.msg ? `<p class="sm mute" style="margin:4px 0">${esc(PZ.msg)}</p>` : ''}${where}${fb}<div class="row" style="margin-top:8px">${btns}</div>`;
  const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
  on('pzHint', pzHint); on('pzShow', pzShow); on('pzSkipB', pzSkip); on('pzNextB', () => { PZ.repeat = false; pzNext({}); }); on('pzAn', pzAnalyse); on('pzGame', () => openSaved(p.gid, { ply: p.ply }));
}

/* ---------- keyboard: N / Enter = next (after solving), H = hint, S = show solution ---------- */
document.addEventListener('keydown', e => {
  if (S.view !== 'puzzles' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
  const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
  const k = e.key.toLowerCase(), done = PZ.state === 'done' || PZ.state === 'shown';
  if ((k === 'n' || (k === 'enter' && t && t.tagName !== 'BUTTON')) && (done || !PZ.cur)) { e.preventDefault(); PZ.repeat = false; pzNext({}); }
  else if (k === 'h') { e.preventDefault(); pzHint(); }
  else if (k === 's' && PZ.state === 'play') { e.preventDefault(); pzShow(); }
});
