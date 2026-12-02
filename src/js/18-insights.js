/* Insights: short, concrete observations about one game (Report tab) and across many games (Library statistics).
   No DOM here. Texts are plain; `b` marks the part to emphasise. tone: g = good, b = bad, w = warning, n = neutral. */

const INS_ERR = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
const INS_BAD = new Set(['mistake', 'miss', 'blunder']);
const insMove = (pl) => `${Math.ceil(pl.ply / 2)}${pl.color === 'w' ? '.' : '…'} ${pl.san}`;
// winning chances (0–100) for `side` after ply index i (0 = start position), from the review's white-view curve
const insWin = (res, side, i) => { const w = res.winsWhite && res.winsWhite[i]; return w == null ? null : side === 'w' ? w : 100 - w; };
const insResult = (result, side) => (result === '1/2-1/2' ? 'draw' : result === '1-0' ? (side === 'w' ? 'win' : 'loss') : result === '0-1' ? (side === 'b' ? 'win' : 'loss') : null);

/* Facts about one side of one analysed game; also the input of the library-wide insights. */
function gameFacts(game, res, side) {
  const plies = game.plies, moves = res.moves || [], h = game.headers || {};
  const mine = plies.map((p, i) => ({ p, m: moves[i], i })).filter(x => x.p.color === side && x.m);
  const tc = /^(\d+)(?:\+(\d+))?$/.exec(String(h.TimeControl || '')), base = tc ? +tc[1] : null;
  const timed = mine.filter(x => x.p.t != null);
  const pressure = x => x.p.clk != null && base != null && (x.p.clk < Math.max(10, base * 0.1));
  const played = mine.filter(x => x.m.cls !== 'book' && x.m.cls !== 'forced');
  const errs = played.filter(x => INS_ERR.has(x.m.cls));
  // conversion: best and worst moment (after the side's own moves and the opponent's replies)
  let hi = { w: -1, i: 0 }, lo = { w: 101, i: 0 };
  for (let i = 1; i < (res.winsWhite || []).length; i++) { const w = insWin(res, side, i); if (w == null) continue; if (w > hi.w) hi = { w, i }; if (w < lo.w) lo = { w, i }; }
  let run = 0, best = { n: 0, from: null, to: null }, cur = null;
  for (const x of played) {
    if (['brilliant', 'great', 'best', 'excellent'].includes(x.m.cls)) { if (!run) cur = x; run++; if (run > best.n) best = { n: run, from: cur.p, to: x.p }; } else run = 0;
  }
  const lastBook = mine.filter(x => x.m.cls === 'book').pop();
  return {
    side, result: insResult(game.result || h.Result, side), timeClass: typeof timeClassOf === 'function' ? timeClassOf(h.TimeControl) : null,
    acc: res.accuracy ? res.accuracy[side] : null, phaseAcc: (res.phaseAcc && res.phaseAcc[side]) || {}, opening: res.opening ? res.opening.name : null,
    moves: played.length, errors: errs.length, blunders: played.filter(x => x.m.cls === 'blunder').length, misses: played.filter(x => x.m.cls === 'miss'),
    firstError: errs[0] || null, worst: played.filter(x => INS_BAD.has(x.m.cls)).sort((a, b) => b.m.loss - a.m.loss)[0] || null,
    peak: hi.w >= 0 ? hi : null, low: lo.w <= 100 ? lo : null, bestRun: best, leftBook: lastBook ? lastBook.p : null,
    timed: timed.length, timeUsed: timed.reduce((a, x) => a + x.p.t, 0), longest: timed.slice().sort((a, b) => b.p.t - a.p.t)[0] || null,
    fastErrors: played.filter(x => x.p.t != null && x.p.t < 4 && INS_BAD.has(x.m.cls)),
    underPressure: played.filter(pressure), pressureErrors: played.filter(x => pressure(x) && INS_ERR.has(x.m.cls)),
    calmMoves: played.filter(x => x.p.clk != null && base != null && !pressure(x)).length, calmErrors: played.filter(x => x.p.clk != null && base != null && !pressure(x) && INS_ERR.has(x.m.cls)).length,
    base,
  };
}

/* Observations for one side of one game, most useful first. */
function gameInsights(game, res, side) {
  const f = gameFacts(game, res, side), out = [];
  const add = (tone, b, text) => out.push({ tone, b, text });
  if (f.peak && f.peak.w >= 85 && f.result && f.result !== 'win') add('b', 'Winning position not converted.', `Reached about ${Math.round(f.peak.w)}% winning chances after ${insMove(game.plies[f.peak.i - 1])}, but the game ended in a ${f.result}.`);
  if (f.low && f.low.w <= 15 && (f.result === 'win' || f.result === 'draw')) add('g', f.result === 'win' ? 'Comeback win.' : 'Saved a lost position.', `Was down to about ${Math.round(f.low.w)}% after ${insMove(game.plies[f.low.i - 1])} and still ${f.result === 'win' ? 'won' : 'drew'}.`);
  if (f.worst) add('b', `Turning point: ${insMove(f.worst.p)}.`, `Cost ${Math.round(f.worst.m.loss * 100)}% winning chances${f.worst.m.bestSan ? `; ${f.worst.m.bestSan} was better` : ''}.`);
  if (f.misses.length) add('w', `${f.misses.length} missed chance${f.misses.length > 1 ? 's' : ''}.`, `The opponent's error was not punished on ${f.misses.slice(0, 3).map(x => insMove(x.p)).join(', ')}.`);
  if (f.underPressure.length >= 3) {
    const rp = f.pressureErrors.length / f.underPressure.length, rc = f.calmMoves ? f.calmErrors / f.calmMoves : null;
    if (rc != null && rp > rc + 0.15) add('w', 'Time trouble hurt.', `${f.pressureErrors.length} of ${f.underPressure.length} moves with little time left were inaccurate or worse (${Math.round(rp * 100)}% vs ${Math.round(rc * 100)}% with time on the clock).`);
    else add('n', `${f.underPressure.length} moves in time trouble.`, `${f.pressureErrors.length ? f.pressureErrors.length + ' of them inaccurate or worse' : 'all of them held up'}.`);
  }
  if (f.fastErrors.length) add('w', `${f.fastErrors.length} quick error${f.fastErrors.length > 1 ? 's' : ''}.`, `${f.fastErrors.slice(0, 3).map(x => `${insMove(x.p)} (${fmtMoveTime(x.p.t)})`).join(', ')} — played in under 4 seconds.`);
  if (f.longest && f.longest.p.t >= 20) {
    const ok = !INS_ERR.has(f.longest.m.cls);
    add(ok ? 'g' : 'b', `Longest think: ${fmtMoveTime(f.longest.p.t)} on ${insMove(f.longest.p)}.`, ok ? `It paid off (${CLS[f.longest.m.cls].label.toLowerCase()}).` : `It still became ${f.longest.m.cls === 'inaccuracy' ? 'an' : 'a'} ${CLS[f.longest.m.cls].label.toLowerCase()}.`);
  }
  const ph = Object.entries(f.phaseAcc).filter(([, v]) => v != null);
  if (ph.length >= 2) {
    ph.sort((a, b) => b[1] - a[1]);
    const [bn, bv] = ph[0], [wn, wv] = ph[ph.length - 1];
    if (bv - wv >= 12) add('n', `Strongest in the ${bn}, weakest in the ${wn}.`, `${Math.round(bv)} vs ${Math.round(wv)} accuracy.`);
  }
  if (f.bestRun.n >= 8) add('g', `${f.bestRun.n} strong moves in a row.`, `From ${insMove(f.bestRun.from)} to ${insMove(f.bestRun.to)}, every move was best, excellent or better.`);
  if (f.leftBook) add('n', `Left opening theory after ${insMove(f.leftBook)}.`, f.firstError ? `First inaccuracy or worse: ${insMove(f.firstError.p)}.` : 'No inaccuracies at all afterwards.');
  else if (f.firstError) add('n', `First inaccuracy or worse: ${insMove(f.firstError.p)}.`, '');
  if (f.timed >= 10) add('n', `Time used: ${fmtDuration(f.timeUsed)}.`, `Average ${fmtMoveTime(f.timeUsed / f.timed)} per move.`);
  return out;
}

/* Observations across many games: items = facts from gameFacts() with { t } (time of the game, ms) added. */
function libraryInsights(items) {
  const out = [], add = (tone, b, text) => out.push({ tone, b, text });
  const withAcc = items.filter(x => x.acc != null);
  if (!withAcc.length) return out;
  const avg = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null), pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const score = a => (a.length ? a.reduce((s, x) => s + (x.result === 'win' ? 1 : x.result === 'draw' ? 0.5 : 0), 0) / a.length : null);
  // trend: the last 10 games vs the 10 before
  const byT = withAcc.filter(x => x.t != null).sort((a, b) => a.t - b.t);
  if (byT.length >= 14) {
    const n = Math.min(10, Math.floor(byT.length / 2)), last = avg(byT.slice(-n).map(x => x.acc)), prev = avg(byT.slice(-2 * n, -n).map(x => x.acc)), d = last - prev;
    add(d >= 1.5 ? 'g' : d <= -1.5 ? 'b' : 'n', d >= 1.5 ? 'Improving.' : d <= -1.5 ? 'Accuracy is slipping.' : 'Steady form.', `Last ${n} games average ${last.toFixed(1)} accuracy, the ${n} before ${prev.toFixed(1)}.`);
  }
  // colour
  const w = withAcc.filter(x => x.side === 'w'), b = withAcc.filter(x => x.side === 'b');
  if (w.length >= 3 && b.length >= 3) {
    const aw = avg(w.map(x => x.acc)), ab = avg(b.map(x => x.acc)), sw = score(w), sb = score(b);
    if (Math.abs(aw - ab) >= 3 || Math.abs(sw - sb) >= 0.12) add('n', `Better with ${aw + sw * 20 >= ab + sb * 20 ? 'White' : 'Black'}.`, `White: ${aw.toFixed(1)} accuracy, ${Math.round(sw * 100)}% score (${w.length}). Black: ${ab.toFixed(1)}, ${Math.round(sb * 100)}% (${b.length}).`);
  }
  // time controls
  const tcs = ['bullet', 'blitz', 'rapid', 'daily'].map(c => ({ c, a: withAcc.filter(x => x.timeClass === c) })).filter(x => x.a.length >= 3);
  if (tcs.length >= 2) {
    tcs.forEach(x => { x.acc = avg(x.a.map(y => y.acc)); });
    tcs.sort((p, q) => q.acc - p.acc);
    add('n', `Most accurate in ${tcs[0].c}.`, tcs.map(x => `${x.c} ${x.acc.toFixed(1)} (${x.a.length})`).join(' · '));
  }
  // phases
  const ph = ['opening', 'middlegame', 'endgame'].map(p => ({ p, v: avg(withAcc.map(x => x.phaseAcc[p]).filter(v => v != null)) })).filter(x => x.v != null);
  if (ph.length >= 2) { const s = ph.slice().sort((p, q) => p.v - q.v); if (s[s.length - 1].v - s[0].v >= 5) add('w', `Your ${s[0].p} is the weak spot.`, ph.map(x => `${x.p} ${x.v.toFixed(1)}`).join(' · ') + '. Practise it with Retry mistakes or Puzzles.'); }
  // conversion and comebacks
  const thrown = items.filter(x => x.peak && x.peak.w >= 85 && x.result && x.result !== 'win'), saved = items.filter(x => x.low && x.low.w <= 15 && (x.result === 'win' || x.result === 'draw'));
  const hadWin = items.filter(x => x.peak && x.peak.w >= 85 && x.result);
  if (hadWin.length >= 3) add(thrown.length / hadWin.length > 0.2 ? 'b' : 'g', `Converted ${hadWin.length - thrown.length} of ${hadWin.length} winning positions.`, thrown.length ? `${thrown.length} slipped away (${pct(thrown.length, hadWin.length)}%).` : 'Not a single one slipped away.');
  if (saved.length) add('g', `${saved.length} comeback${saved.length > 1 ? 's' : ''}.`, 'Games won or drawn from a lost position (15% or less).');
  // time pressure
  const pm = items.reduce((s, x) => s + x.underPressure.length, 0), pe = items.reduce((s, x) => s + x.pressureErrors.length, 0);
  const cm = items.reduce((s, x) => s + x.calmMoves, 0), ce = items.reduce((s, x) => s + x.calmErrors, 0);
  if (pm >= 15 && cm >= 30) { const rp = pe / pm, rc = ce / cm; add(rp > rc * 1.5 ? 'w' : 'n', rp > rc * 1.5 ? 'Time trouble costs you.' : 'You handle time trouble well.', `${Math.round(rp * 100)}% of moves with little time left are inaccurate or worse, vs ${Math.round(rc * 100)}% otherwise.`); }
  const fast = items.reduce((s, x) => s + x.fastErrors.length, 0), bad = items.reduce((s, x) => s + x.blunders, 0);
  if (fast >= 3) add('w', `${fast} mistakes or blunders played in under 4 seconds.`, 'A short safety check (what does the opponent threaten?) before quick moves would save points.');
  // openings
  const op = new Map(); for (const x of items) if (x.opening && x.result) { if (!op.has(x.opening)) op.set(x.opening, []); op.get(x.opening).push(x); }
  const ops = [...op.entries()].filter(([, a]) => a.length >= 3).map(([name, a]) => ({ name, n: a.length, s: score(a), acc: avg(a.map(x => x.acc).filter(v => v != null)) }));
  if (ops.length >= 2) {
    ops.sort((p, q) => q.s - p.s);
    const top = ops[0], low = ops[ops.length - 1];
    if (top.s - low.s >= 0.2) { add('g', `Best opening: ${top.name}.`, `${Math.round(top.s * 100)}% score in ${top.n} games.`); add('b', `Toughest opening: ${low.name}.`, `${Math.round(low.s * 100)}% score in ${low.n} games${low.acc != null ? `, ${low.acc.toFixed(1)} accuracy` : ''}.`); }
  }
  const moves = items.reduce((s, x) => s + x.moves, 0);
  if (moves >= 100) add('n', `${(100 * bad / moves).toFixed(1)} blunders per 100 moves.`, `Over ${items.length} games and ${moves} moves.`);
  return out;
}
// the parts of gameFacts() that libraryInsights() needs, without references to the game (cheap to keep for many games)
function slimFacts(f) {
  const n = a => ({ length: a.length });
  return { side: f.side, result: f.result, timeClass: f.timeClass, acc: f.acc, phaseAcc: f.phaseAcc, opening: f.opening, moves: f.moves, errors: f.errors, blunders: f.blunders,
    misses: n(f.misses), peak: f.peak, low: f.low, underPressure: n(f.underPressure), pressureErrors: n(f.pressureErrors), calmMoves: f.calmMoves, calmErrors: f.calmErrors, fastErrors: n(f.fastErrors) };
}

/* Opening tree of one player's games. items = [{ sans: [...], side: 'w'|'b' (the player), result: 'win'|'draw'|'loss',
   cls: [classification per ply or null], gid }]. Every node counts the games that reached it, the player's results,
   and — where it was the player's turn — how the player's moves there were classified. */
function openingTree(items, maxPly = 24) {
  const mk = (san, ply) => ({ san, ply, n: 0, win: 0, draw: 0, loss: 0, kids: new Map(), my: {}, games: [] });
  const root = mk(null, 0);
  for (const it of items) {
    let node = root;
    const add = nd => { nd.n++; nd[it.result]++; if (nd.games.length < 50) nd.games.push(it.gid); };
    add(root);
    for (let i = 0; i < Math.min(maxPly, it.sans.length); i++) {
      const san = it.sans[i], mover = i % 2 === 0 ? 'w' : 'b';
      if (!node.kids.has(san)) node.kids.set(san, mk(san, i + 1));
      const kid = node.kids.get(san);
      add(kid);
      if (mover === it.side && it.cls && it.cls[i]) kid.my[it.cls[i]] = (kid.my[it.cls[i]] || 0) + 1;
      node = kid;
    }
  }
  return root;
}
const treeScore = nd => (nd.n ? (nd.win + nd.draw / 2) / nd.n : null);
// share of the player's moves into this node that were an inaccuracy or worse
const treeErrRate = nd => { const t = Object.values(nd.my).reduce((a, b) => a + b, 0); if (!t) return null; return ['inaccuracy', 'mistake', 'miss', 'blunder'].reduce((a, k) => a + (nd.my[k] || 0), 0) / t; };
/* Weak spots: positions reached in at least `min` games where the player scores badly, or where the player's own move
   there usually goes wrong. Returns [{ path: [san...], node, why }] worst first. */
function treeWeakSpots(root, min = 3) {
  const out = [];
  const walk = (nd, path) => {
    for (const kid of nd.kids.values()) {
      const p = [...path, kid.san];
      if (kid.n >= min) {
        const sc = treeScore(kid), er = treeErrRate(kid);
        if (sc != null && sc <= 0.35) out.push({ path: p, node: kid, why: 'score', v: sc });
        else if (er != null && er >= 0.5 && Object.values(kid.my).reduce((a, b) => a + b, 0) >= min) out.push({ path: p, node: kid, why: 'errors', v: 1 - er });
      }
      if (kid.n >= min) walk(kid, p);
    }
  };
  walk(root, []);
  // a chain of moves played in exactly the same games is one spot: keep only its deepest position
  const deeper = (a, b) => b.path.length > a.path.length && b.node.n === a.node.n && a.path.every((s, i) => b.path[i] === s);
  return out.filter(a => !out.some(b => deeper(a, b))).sort((a, b) => a.v - b.v || b.node.n - a.node.n);
}
