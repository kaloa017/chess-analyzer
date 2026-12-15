/* Analysis pipeline (needs chess, pgn, scoring, draws, positional, explain, openings, engine).
   1. quick pass: every position at a reduced depth (shared hash, cheap)
   2. selective pass: positions whose label depends on precision (possible errors, sacrifices, tactics, big swings,
      only-moves) are searched again at full depth, most important first, within the time budget
   3. optional deep verification of the most critical positions at depth + 2
   Partial results are published while the passes run, every engine job can be cancelled, and evaluations are
   cached in memory (and persistently through an optional store) keyed by position + relevant repetition history. */
const ANALYSIS_VERSION = 10;            // bump when classification/explanation logic changes (invalidates saved reviews)
const EVAL_CACHE = new Map();          // key -> result (deepest search kept)
const EVAL_CACHE_MAX = 6000;
const flipScore = s => ({ ...(s.mate != null ? { mate: -s.mate } : {}), ...(s.cp != null ? { cp: -s.cp } : {}) });
const scoreWin = sc => (sc.mate === 0 ? (sc.cp < 0 ? 0 : 100) : scoreToWin(sc));
const sleep0 = () => new Promise(r => setTimeout(r, 0));

/* Moves since the last irreversible move, as UCI, for the engine's repetition detection. Returns { moves, rootFen }:
   the engine is given rootFen + moves so that it knows which positions already occurred. */
function historyFor(game, i) {
  const plies = game.plies;
  if (!i) return { rootFen: plies.length ? plies[0].fenBefore : game.startFen, moves: [] };
  const half = +plies[i - 1].fenAfter.split(' ')[4] || 0;
  const start = Math.max(0, i - Math.min(half, 100));
  return { rootFen: plies[start] ? plies[start].fenBefore : game.startFen, moves: plies.slice(start, i).map(p => p.uci) };
}
// History only changes the result if a repetition is possible, so it is part of the key only in that case.
function evalKey(fen, hist, engineId) {
  let k = posKey(fen) + '|' + engineId;
  if (hist && hist.moves.length >= 4) {
    const p = parseFen(hist.rootFen), keys = new Set([posKey(p)]);
    let dup = false;
    for (const u of hist.moves) { const m = parseUci(p, u); if (!m) break; makeMove(p, m); const kk = posKey(p); if (keys.has(kk)) dup = true; keys.add(kk); }
    const half = +fen.split(' ')[4] || 0;
    if (dup || keys.size >= 4) k += '|h' + hist.moves.slice(-12).join('');   // positions that could repeat
    if (half >= 80) k += '|50:' + half;
  }
  return k;
}
// a stored search satisfies a request when it is deep enough and has enough lines (or the position has fewer legal moves)
const evalFits = (r, depth, mpv) => !!r && r.lines && r.depth >= depth && ((r.mpv || 1) >= mpv || r.lines.length < (r.mpv || 1));
function cacheGet(key, depth, mpv = 1) { const r = EVAL_CACHE.get(key); return evalFits(r, depth, mpv) ? r : null; }
function cachePut(key, res) {
  const old = EVAL_CACHE.get(key);
  if (old && (old.depth > res.depth || (old.depth === res.depth && (old.mpv || 1) > (res.mpv || 1)))) return;
  EVAL_CACHE.delete(key); EVAL_CACHE.set(key, res);
  if (EVAL_CACHE.size > EVAL_CACHE_MAX) EVAL_CACHE.delete(EVAL_CACHE.keys().next().value);
}

/* Evaluate one position. o = { hist, signal, priority, multipv, store } -> { lines, depth, terminal? } (side-to-move view) */
async function evalPosition(engine, fen, depth, o = {}) {
  const multipv = o.multipv || 2, key = evalKey(fen, o.hist, engine.id || engine.name);
  const hit = cacheGet(key, depth, multipv);
  if (hit) return hit;
  if (o.store) {
    const s = await o.store.getEval(key).catch(() => null);
    if (evalFits(s, depth, multipv)) { cachePut(key, s); return s; }
  }
  const pos = parseFen(fen);
  if (!hasLegalMove(pos)) {
    const res = { terminal: inCheck(pos) ? 'mate' : 'stalemate', depth: 99, mpv: 99, lines: [{ score: inCheck(pos) ? { mate: 0, cp: -MATE_CP } : { cp: 0 }, pv: [] }] };
    cachePut(key, res); return res;
  }
  if (insufficientMaterial(pos)) {
    const res = { terminal: 'insufficient', depth: 99, mpv: 99, lines: [{ score: { cp: 0 }, pv: [legalMoves(pos).map(uciOf)[0]] }] };
    cachePut(key, res); return res;
  }
  const h = o.hist && o.hist.moves.length ? o.hist : { rootFen: fen, moves: [] };
  const r = await engine.analyse(h.rootFen, depth, { multipv, moves: h.moves, priority: o.priority || 0, signal: o.signal });
  if (r.partial || (o.signal && o.signal.stop)) throw abortError();     // a stopped search is incomplete: never use it
  /* With MultiPV every line keeps the depth it last reached: if the search ends inside an iteration (time cap), the
     main line can be one ply deeper than the others. A shallower line is kept for display but marked approximate, so
     it is never used as "the second-best move" or as the score of the played move (see moveScores). */
  const top = r.lines[0] ? r.lines[0].depth || 0 : 0;
  const res = { lines: r.lines.map((l, k) => ({ score: l.score, pv: l.pv.slice(0, 12), depth: l.depth, ...(k && (l.depth || 0) < top ? { approx: true } : {}) })), depth: r.depth || depth, mpv: multipv };
  if (!res.lines.length) throw new Error('Engine returned no lines for ' + fen);
  cachePut(key, res);
  if (o.store) o.store.putEval(key, res).catch(() => {});
  return res;
}

// score of the move that was actually played (mover's view), taken from the root search when the engine ranked it
/* Winning chances saturate: past about ±10 pawns every move scores ~97.5%, so the win-% loss alone cannot tell a
   good move from one that throws a piece away. These use the engine's real (uncapped) centipawns, mover's view. */
function rawCpLoss(bestSc, afterSc) {
  const bm = bestSc.mate, am = afterSc.mate;
  if (bm != null && bm > 0) {                                  // a forced mate was available
    if (am != null && am > 0) return Math.min(150, 40 * Math.max(0, am - bm));   // still mating, but a slower mate is not Best
    const a = am != null ? -1e4 : afterSc.cp;
    return a >= 1500 ? 100 : a >= 800 ? 200 : 1e4;             // missed the mate but still winning big / clearly / not
  }
  if (am != null && am > 0) return 0;
  if (bm != null && bm < 0) return am != null && am < 0 ? Math.min(350, 60 * Math.max(0, am - bm)) : 0;   // being mated: hastening the mate is a loss
  if (am != null && am < 0) return 1e4;                        // walks into a forced mate
  return Math.max(0, bestSc.cp - afterSc.cp);
}
const scRaw = sc => (sc.mate != null && sc.mate !== 0 ? (sc.mate > 0 ? 1e5 : -1e5) : sc.mate === 0 ? (sc.cp < 0 ? -1e5 : 1e5) : sc.cp);
// both the best move and the played move are past the point where winning chances stop changing (same side ahead)
const decisiveScores = (bestSc, afterSc) => { const b = scRaw(bestSc), a = scRaw(afterSc); return (b >= 800 && a >= 800) || (b <= -800 && a <= -800); };
// a line usable as an exact score: not approximate, and not shallower than the main line (older saved reviews)
const exactLine = (l, L0) => !!l && !l.approx && !(l.depth && L0[0] && L0[0].depth && l.depth < L0[0].depth);
function moveScores(e0, e1, pl) {
  const L0 = e0.lines, best = L0[0];
  const hit = L0.find((l, k) => l.pv[0] === pl.uci && (k === 0 || exactLine(l, L0)));
  let afterSc;
  if (hit) afterSc = hit.score;
  else if (e1.terminal === 'mate') afterSc = { mate: 1, cp: MATE_CP };
  else if (e1.terminal === 'stalemate' || e1.terminal === 'insufficient') afterSc = { cp: 0 };
  else { const s = e1.lines[0].score; afterSc = s.mate < 0 ? { ...flipScore(s), mate: 1 - s.mate } : flipScore(s); }   // counted from the root, like the root lines (3.18.3)
  return { best, second: L0.slice(1).find(l => exactLine(l, L0)) || null, isTop: best.pv[0] === pl.uci, afterSc, hit };
}
const playedLineUcis = (e0, e1, pl) => { const hit = e0.lines.find(l => l.pv[0] === pl.uci); return hit ? hit.pv : [pl.uci, ...((e1.lines[0] && e1.lines[0].pv) || [])]; };

/* Classify one ply from its two evaluations. ctx = { k (rating slope for the mover), book, prevRec, opening }
   Returns the per-move record without the (lazy) explanation. Shared by game analysis and "try your own move". */
function classifyPly(pl, e0, e1, ctx = {}) {
  const me = pl.color, posBefore = parseFen(pl.fenBefore), k = ctx.k || 1;
  const { best, second, isTop, afterSc } = moveScores(e0, e1, pl);
  const winK = sc => scoreToWinK(sc, k);
  const winBest = winK(best.score), winSecond = second ? winK(second.score) : null, winAfter = winK(afterSc);
  const m = parseUci(posBefore, pl.uci);
  const prev = ctx.prevRec;
  const isRecapture = !!(prev && prev.cap && prev.to === pl.to && pl.cap);
  const forced = pl.legalCount === 1;
  const book = !!ctx.book;
  const pvU = playedLineUcis(e0, e1, pl);
  const sacInfo = book || forced ? { sac: 0, diff: 0 } : pvSacrifice(pl.fenBefore, pvU);
  // only examine static sacrifices for moves the engine likes (cheap gate)
  const nearBest = isTop || (winBest - winAfter) <= 2;
  const sacStatic = !book && !forced && nearBest && !isRecapture ? sacrificeValue(posBefore, m) : 0;
  const atk = nearBest ? pvAttackStats(pl.fenBefore, pvU) : { checks: 0, kingMoves: 0 };
  // a move out of check, or material that is lost whatever the mover does, is not a sacrifice
  const checked = inCheck(posBefore), kingMove = !!(m && m.piece.toUpperCase() === 'K');
  const rawSac = Math.max(sacInfo.sac, sacStatic);
  const lostAnyway = rawSac >= 2 && nearBest ? unavoidableLoss(posBefore) : 0;
  // the opponent's defensive task after the move: a single saving reply?
  const o1 = e1.lines || [], oppOnly = o1.length >= 2 && scoreWin(o1[0].score) - scoreWin(o1[1].score) >= 20 && scoreWin(o1[0].score) <= 45;
  // another move mates at least as fast: the engine's own move (when this one is not it), or its second line (3.18.3)
  const altMate = !!(best.score.mate > 0 && ((!isTop && afterSc.mate > 0 && best.score.mate <= afterSc.mate) || (second && second.score.mate > 0 && second.score.mate <= best.score.mate)));
  const r = classifyMove({ winBest, winAfter, isTop, winSecond, book, forced, sac: sacInfo.sac, sacStatic, pvDiff: sacInfo.diff,
    afterMate: afterSc.mate != null ? afterSc.mate : 0, altMate, prevLoss: ctx.prevLoss || 0, isRecapture, givesMate: pl.san.endsWith('#'), elo: ctx.elo != null ? ctx.elo : null,
    prevBefore: prev && prev.evBefore ? winK(me === 'w' ? prev.evBefore : flipScore(prev.evBefore)) : null,
    pvChecks: atk.checks, kingMoves: atk.kingMoves, oppOnly, checked, kingMove, lostAnyway, legalCount: pl.legalCount,
    rawLoss: isTop ? 0 : rawCpLoss(best.score, afterSc), decisive: decisiveScores(best.score, afterSc) });
  const bestMove = best.pv[0] ? parseUci(posBefore, best.pv[0]) : null;
  const evB = me === 'w' ? best.score : flipScore(best.score), evA = me === 'w' ? afterSc : flipScore(afterSc);
  const rootHit = e0.lines.find(l => l.pv[0] === pl.uci);
  // standard (rating-neutral) win values for accuracy and graphs
  const wB = scoreWin(best.score), wA = isTop ? wB : scoreWin(afterSc);
  return {
    i: pl.ply - 1, cls: r.cls, kind: r.kind || null, loss: r.loss, bestUci: best.pv[0] || '', bestSan: bestMove ? moveToSan(posBefore, bestMove) : '',
    replyUci: (rootHit ? rootHit.pv[1] : (e1.lines[0] && e1.lines[0].pv[0])) || '',
    sac: Math.max(0, rawSac - lostAnyway), pvDiff: sacInfo.diff, winBest, winAfter, winSecond, wStdBest: wB, wStdAfter: wA,
    isTop, phase: phaseOf(posBefore), evBefore: evB, evAfter: evA, opening: ctx.opening || null,
    cpLoss: isTop ? 0 : Math.max(0, scoreToCp(best.score) - scoreToCp(afterSc)),
  };
}
/* Re-classify a review saved by an older version of the rules from its stored engine evaluations: no engine needed, so
   a rule change (ANALYSIS_VERSION bump) does not force every saved game to be analysed again. Returns null when the
   saved data is incomplete (partial analysis, missing positions). */
function upgradeReview(game, data, cfg = {}) {
  if (!data || !Array.isArray(data.ev) || data.partial) return null;
  if (data.version === ANALYSIS_VERSION) return data;
  const n = game.plies.length;
  if (data.ev.length !== n + 1 || data.ev.some(e => !e || !Array.isArray(e.lines) || !e.lines.length)) return null;
  const ctx = analysisContext(game, { ...DEFAULT_ANALYSIS, ...cfg, accuracyModel: cfg.accuracyModel || data.accModel });
  const evDepth = Array.isArray(data.evDepth) && data.evDepth.length === n + 1 ? data.evDepth : data.ev.map(e => e.depth || 0);
  const res = summarise(game, data.ev, evDepth, ctx, { partial: false, depth: data.depth, quick: data.quickDepth, deep: data.deepDepth,
    verified: data.verified, deepened: data.deepened, budgetHit: data.budgetHit, engine: { name: data.engine, id: data.engineId, reliable: data.reliable } });
  res.ms = data.ms; res.upgradedFrom = data.version;
  return res;
}
// the part of a saved review's configuration key that does not depend on the rules version
const configKeyBody = key => String(key || '').split(':').slice(1).join(':');

// Build the explanation of a classified ply (lazy: done when shown, or in bulk at the end of an analysis).
function explainPly(pl, rec, e0, e1, ctx = {}) {
  const posBefore = parseFen(pl.fenBefore), posAfter = parseFen(pl.fenAfter), m = parseUci(posBefore, pl.uci);
  const bestMove = rec.bestUci ? parseUci(posBefore, rec.bestUci) : null;
  const { afterSc } = moveScores(e0, e1, pl);
  try {
    return buildExplanation({ pl, cls: rec.cls, loss: rec.loss, pos: posBefore, after: posAfter, m, L0: e0.lines, L1: e1, bestMove, bestSan: rec.bestSan, afterSc,
      evB: rec.evBefore, evA: rec.evAfter, winBest: rec.winBest, winAfter: rec.winAfter, winSecond: rec.winSecond, phase: rec.phase, opening: rec.opening,
      sac: rec.sac, pvDiff: rec.pvDiff, prevRec: ctx.prevRec, moved: ctx.moved || new Set(), isTop: rec.isTop, brilliantKind: rec.kind, drawNote: rec.drawNote });
  } catch (err) { console.error('explanation failed', err); return { paras: [`${pl.san}: ${CLS[rec.cls].label}.`], lines: [] }; }
}

/* Which pieces of each side have moved already (for "moved the same piece twice" remarks), per ply. */
function movedSets(game) {
  const moved = { w: new Set(), b: new Set() }, out = [];
  for (const pl of game.plies) {
    const me = pl.color, S = moved[me];
    out.push(new Set(S));
    const m = parseUci(parseFen(pl.fenBefore), pl.uci); if (!m) continue;
    if (S.has(m.from)) S.delete(m.from); S.add(m.to);
    if (m.flag === 'k') S.add(m.to - 1); if (m.flag === 'q') S.add(m.to + 1);
    if (m.cap) moved[OPP(me)].delete(m.flag === 'e' ? m.to + (me === 'w' ? -8 : 8) : m.to);
  }
  return out;
}

const DEFAULT_ANALYSIS = { depth: 16, selective: true, deep: true, budgetSec: 0, ratingAware: true, explain: true, accuracyModel: 'caps2' };
// configuration identity for saved reviews: everything that changes the result
const analysisConfigKey = (engine, cfg) => [ANALYSIS_VERSION, engine.id || engine.name, cfg.depth, cfg.selective ? 's' : 'f', cfg.deep ? 'd' : '-', cfg.ratingAware ? 'r' : '-'].join(':');

/* Priority of re-searching a position at full depth, from the quick pass. */
function criticality(game, ev, i) {
  const pl = game.plies[i]; if (!ev[i] || !ev[i + 1] || pl.legalCount === 1) return 0;
  const { best, second, isTop, afterSc, hit } = moveScores(ev[i], ev[i + 1], pl);
  const wB = scoreWin(best.score), wA = scoreWin(afterSc), loss = isTop ? 0 : Math.max(0, wB - wA) / 100;
  const gap = second ? wB - scoreWin(second.score) : 0;
  let pr = 0;
  // the search after the move disagrees with the root search about it (horizon effect): re-search both deeper
  if (hit && ev[i + 1].lines[0] && !ev[i + 1].terminal) {
    const d = Math.abs(scoreWin(hit.score) - scoreWin(flipScore(ev[i + 1].lines[0].score)));
    if (d >= 15) pr = 0.6 + d / 200;
  }
  if (loss >= 0.02) pr = Math.max(pr, 0.4 + loss);                            // possible inaccuracy or worse
  if (gap >= 8 && wB < 97 && wB > 3) pr = Math.max(pr, 0.25 + gap / 200);    // only-move / great-move candidates
  if (best.score.mate != null || afterSc.mate != null) pr = Math.max(pr, 0.5);
  if (/[x+#=]/.test(pl.san)) pr = Math.max(pr, 0.15);                         // tactical: captures, checks, promotions
  if (i > 0 && ev[i - 1]) {
    const s0 = ev[i - 1].lines[0].score, sw = Math.abs(scoreWin(flipScore(s0)) - wB);
    if (sw >= 8) pr = Math.max(pr, 0.3 + sw / 200);                            // evaluation swing
  }
  if ((isTop || loss <= 0.03) && pvSacrifice(pl.fenBefore, playedLineUcis(ev[i], ev[i + 1], pl)).sac >= 2) pr = Math.max(pr, 0.6);
  if (pr === 0 && hangingPieces(parseFen(pl.fenBefore), pl.color).length) pr = 0.2;   // something was en prise
  return pr;
}

/* Does the classification of ply i depend on the engine's second-best line? Only for top / near-top moves
   (great, brilliant, only-move and alternative-mate checks). */
function wantsSecondLine(game, ev, i) {
  const pl = game.plies[i]; if (!pl || !ev[i] || !ev[i + 1] || pl.legalCount === 1) return false;
  const { best, second, isTop, afterSc } = moveScores(ev[i], ev[i + 1], pl);
  const wB = scoreWin(best.score), loss = isTop ? 0 : Math.max(0, wB - scoreWin(afterSc));
  if (loss > 3) return false;
  if (best.score.mate != null && best.score.mate > 0) return true;
  if (second && wB < 98 && wB - scoreWin(second.score) >= 5) return true;
  return pvSacrifice(pl.fenBefore, playedLineUcis(ev[i], ev[i + 1], pl)).sac >= 2;
}

/* Analyse a whole game.
   cfg   = { depth, selective, deep, budgetSec, ratingAware, explain }
   hooks = { onProgress({phase, done, total, frac, label}), onPartial(result), signal, store } */
async function analyseGame(game, engine, cfg = {}, hooks = {}) {
  cfg = { ...DEFAULT_ANALYSIS, ...cfg };
  const { signal, store } = hooks;
  const plies = game.plies, n = plies.length, depth = cfg.depth;
  const reliable = engine.reliable !== false;
  const quick = cfg.selective && reliable && depth > 10 ? Math.max(8, depth - 6) : depth;
  const fens = [n ? plies[0].fenBefore : game.startFen, ...plies.map(p => p.fenAfter)];
  const hist = fens.map((_, i) => historyFor(game, i));
  const ev = new Array(n + 1).fill(null), evDepth = new Array(n + 1).fill(0);
  const t0 = Date.now(), budgetMs = cfg.budgetSec > 0 ? cfg.budgetSec * 1000 : Infinity;
  const stopped = () => signal && signal.stop;
  const progress = (phase, done, total, frac, label) => hooks.onProgress && hooks.onProgress({ phase, done, total, frac, label });
  /* Single-line searches are ~3x cheaper than MultiPV 2, so deeper searches only ask for a second line where it can
     change the verdict (only-move / great / brilliant candidates); elsewhere the quick pass's second line is kept. */
  const ev1 = async (i, d, mpv = 2, priority = 0) => {
    const old = ev[i];
    let r = await evalPosition(engine, fens[i], d, { hist: hist[i], signal, store, priority, multipv: mpv });
    if (r.lines.length < 2 && old && old.lines.length >= 2 && r.lines[0]) {
      const s = old.lines.find(l => l.pv[0] !== r.lines[0].pv[0]);
      if (s) r = { ...r, lines: [r.lines[0], { ...s, approx: true }] };
    }
    ev[i] = r;
    evDepth[i] = Math.min(r.depth, 99);
  };
  const ctx = analysisContext(game, cfg);
  if (engine.newGame) await engine.newGame({ signal });

  /* pass 1: whole game, quickly, two lines per position */
  let lastPartial = Date.now();
  for (let i = 0; i <= n; i++) {
    if (stopped()) throw abortError();
    await ev1(i, quick, 2);
    progress('quick', i + 1, n + 1, quick === depth ? (i + 1) / (n + 1) : 0.3 * (i + 1) / (n + 1), `Analysing position ${i + 1}/${n + 1}`);
    if (hooks.onPartial && (Date.now() - lastPartial > 400 || i === n)) {
      hooks.onPartial(summarise(game, ev, evDepth, ctx, { partial: true, depth, quick, engine }));
      lastPartial = Date.now();
      await sleep0();
    }
  }
  /* pass 2: every position at full depth; critical ones first, the rest in game order so the hash stays warm */
  let deepened = 0, budgetHit = false;
  if (quick < depth) {
    const pr = new Map(), need2 = new Set();
    for (let i = 0; i < n; i++) {
      const c = criticality(game, ev, i);
      if (c) { pr.set(i, Math.max(pr.get(i) || 0, c)); pr.set(i + 1, Math.max(pr.get(i + 1) || 0, c)); }
      if (wantsSecondLine(game, ev, i)) need2.add(i);
    }
    const crit = [...pr.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(e => e[0]).sort((a, b) => a - b);
    const cs = new Set(crit), order = crit.concat(fens.map((_, i) => i).filter(i => !cs.has(i)));
    for (let k = 0; k < order.length; k++) {
      if (stopped()) throw abortError();
      if (Date.now() - t0 > budgetMs) { budgetHit = true; break; }
      await ev1(order[k], depth, need2.has(order[k]) ? 2 : 1); deepened++;
      progress('deepen', k + 1, order.length, 0.3 + 0.55 * (k + 1) / order.length, `Full-depth analysis ${k + 1}/${order.length}`);
      if (hooks.onPartial && Date.now() - lastPartial > 600) { hooks.onPartial(summarise(game, ev, evDepth, ctx, { partial: true, depth, quick, engine })); lastPartial = Date.now(); await sleep0(); }
    }
  }
  /* pass 3: deep verification of the moments that decide the classifications */
  const deep = Math.min(24, depth + 2);
  let verified = 0;
  if (cfg.deep && reliable && !budgetHit && deep > depth) {
    const want = [];
    for (let i = 0; i < n; i++) { const c = criticality(game, ev, i); if (c >= 0.42) want.push([i, c]); }
    const picks = want.sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]);
    const mp = new Map();
    for (const i of picks) { mp.set(i, Math.max(mp.get(i) || 1, wantsSecondLine(game, ev, i) ? 2 : 1)); if (!mp.has(i + 1)) mp.set(i + 1, 1); }
    const todo = [...mp.keys()].sort((a, b) => a - b);
    for (let k = 0; k < todo.length; k++) {
      if (stopped()) throw abortError();
      if (Date.now() - t0 > budgetMs) { budgetHit = true; break; }
      await ev1(todo[k], deep, mp.get(todo[k])); verified++;
      progress('verify', k + 1, todo.length, 0.85 + 0.13 * (k + 1) / todo.length, `Double-checking critical moments ${k + 1}/${todo.length}`);
    }
  }
  if (stopped()) throw abortError();
  const res = summarise(game, ev, evDepth, ctx, { partial: false, depth, quick, engine, deep: verified ? deep : null, verified, deepened, budgetHit });
  if (cfg.explain) {
    // a pause for the page about every 30 ms, by time rather than every 6 moves: some moves take far longer to explain
    // than others (6 of them once held a slow phone for 0.3 s; 3.18.6)
    let t1 = Date.now();
    for (let i = 0; i < n; i++) {
      if (stopped()) throw abortError();
      ensureExplanation(res, game, i);
      if (Date.now() - t1 > 30) { progress('explain', i + 1, n, 0.98 + 0.02 * (i + 1) / n, 'Writing explanations'); await sleep0(); t1 = Date.now(); }
    }
  }
  res.ms = Date.now() - t0;
  return res;
}

function analysisContext(game, cfg) {
  const ratings = playerRatings(game.headers, cfg.ratingAware !== false);
  const draw = gameDrawInfo(game);
  const fens = [game.plies.length ? game.plies[0].fenBefore : game.startFen, ...game.plies.map(p => p.fenAfter)];
  // book: the game is in book while every position so far is a book position
  const book = []; let inBook = true;
  for (const pl of game.plies) { inBook = inBook && isBookPos(pl.fenAfter); book.push(inBook); }
  const opening = gameOpening(fens.slice(0, Math.max(1, book.lastIndexOf(true) + 2)));
  const accModelId = ACCURACY_MODELS[cfg.accuracyModel] ? cfg.accuracyModel : 'caps2';
  return { ratings, k: { w: ratingSlope(ratings.w), b: ratingSlope(ratings.b) }, draw, book, opening, moved: null, cache: [], accModelId, accModel: accModelId };
}

/* Build the review object from whatever evaluations exist (partial or final). Records are memoised per pair of
   evaluation depths, so publishing partial results repeatedly stays cheap. */
const prevSig = r => (r ? r.cls + ':' + r.loss.toFixed(4) : '');
function summarise(game, ev, evDepth, ctx, meta) {
  const plies = game.plies, n = plies.length, out = [];
  let prevLoss = 0;
  for (let i = 0; i < n; i++) {
    if (!ev[i] || !ev[i + 1]) break;
    const pl = plies[i], sig = evDepth[i] + ':' + evDepth[i + 1];
    let rec = ctx.cache[i];
    if (!rec || rec._sig !== sig || rec._prev !== prevSig(out[i - 1])) {
      const opening = ctx.book[i] ? bookName(pl.fenAfter) || null : null;
      rec = classifyPly(pl, ev[i], ev[i + 1], { k: ctx.k[pl.color], elo: ctx.ratings[pl.color], book: ctx.book[i], prevRec: out[i - 1] ? { ...plies[i - 1], ...out[i - 1] } : null, prevLoss, opening });
      const dn = drawNote(game, ctx.draw, i, ev[i], { winBest: rec.winBest, winAfter: rec.winAfter, bestScore: ev[i].lines[0].score, isTop: rec.isTop });
      rec.drawNote = dn;
      rec._sig = sig; rec._prev = prevSig(out[i - 1]);
      ctx.cache[i] = rec;
    }
    prevLoss = rec.loss;
    out.push(rec);
  }
  const done = out.length;
  const winsWhite = [];
  for (let i = 0; i <= n && ev[i]; i++) { const s = ev[i].lines[0].score; winsWhite.push(scoreWin(fensTurn(game, i) === 'w' ? s : flipScore(s))); }
  const evals = ev.map((e, i) => (e ? (fensTurn(game, i) === 'w' ? e.lines[0].score : flipScore(e.lines[0].score)) : null));
  /* What is DISPLAYED as "the evaluation before / after this move" is each position's own search (White's view), the
     same numbers as the eval bar and the graph. evBefore/evAfter stay the like-for-like pair the classification uses
     (for the engine's move both come from the same search, so a best move never shows a loss from search noise). */
  out.forEach((r, i) => { r.evPosBefore = evals[i] || null; r.evPosAfter = evals[i + 1] || null; });
  // accuracy: model-independent features first, then the selected accuracy model (see 09-accuracy.js)
  const features = accuracyFeatures(game, { moves: out, ev, evals });
  const scored = done ? scoreAccuracy(features, ctx.accModel) : null;
  const over = scored ? scored.perMove : [];
  const accuracy = scored ? { w: scored.w, b: scored.b } : { w: null, b: null };
  const counts = { w: {}, b: {} }, losses = { w: [], b: [] }, phaseAcc = { w: {}, b: {} };
  out.forEach((r, i) => {
    const me = plies[i].color;
    counts[me][r.cls] = (counts[me][r.cls] || 0) + 1;
    if (r.cls !== 'book' && r.cls !== 'forced') losses[me].push(r.cpLoss);
  });
  if (scored) for (const ph of ['opening', 'middlegame', 'endgame']) {
    const r = scoreAccuracy(features, ctx.accModel, (m, i) => out[i].cls !== 'book' && out[i].phase === ph);
    for (const side of ['w', 'b']) if (r.counted[side]) phaseAcc[side][ph] = r[side];
  }
  const key = out.map((r, i) => ({ i, r })).filter(x => ['blunder', 'mistake', 'miss', 'brilliant', 'great'].includes(x.r.cls)).sort((a, b) => (b.r.loss - a.r.loss) || (a.i - b.i));
  const keyMoments = [...key.filter(x => BAD.includes(x.r.cls)).slice(0, 5), ...key.filter(x => !BAD.includes(x.r.cls)).slice(0, 3)].sort((a, b) => a.i - b.i).map(x => x.i + 1);
  return {
    version: ANALYSIS_VERSION, partial: meta.partial, analysed: done, total: n,
    moves: out, ev: ev.slice(), evDepth: evDepth.slice(), evals,
    winsWhite, accuracy, features, accModel: ctx.accModelId, moveAcc: over, counts, phaseAcc, keyMoments,
    elo: { w: estimateElo(losses.w), b: estimateElo(losses.b) },
    gameRating: gameRatings(game, ctx, scored, features, accuracy),
    depth: meta.depth, quickDepth: meta.quick, deepDepth: meta.deep || null, verified: meta.verified || 0, deepened: meta.deepened || 0, budgetHit: !!meta.budgetHit,
    engine: meta.engine.name, engineId: meta.engine.id || meta.engine.name, reliable: meta.engine.reliable !== false,
    ratings: ctx.ratings, ratingAware: ctx.ratings.w != null || ctx.ratings.b != null ? ctx.k : null,
    opening: ctx.opening, end: ctx.draw.end, endText: drawEndText(ctx.draw.end),
    headers: game.headers, result: game.result, _ctx: ctx,
  };
}
// Game Rating per side from Chess.com-scale (caps2) accuracy; see gameRatingEstimate in 09-accuracy.js
function gameRatings(game, ctx, scored, features, accuracy) {
  if (!scored) return { w: null, b: null };
  const caps = ctx.accModel === 'caps2' ? accuracy : scoreAccuracy(features, 'caps2');
  const tc = timeClassOf(game.headers && game.headers.TimeControl);
  const one = s => gameRatingEstimate(caps[s], { rating: ctx.ratings.raw[s], timeClass: tc, moves: scored.counted[s] });
  return { w: one('w'), b: one('b'), timeClass: tc };
}
const fensTurn = (game, i) => (i === 0 ? (game.plies.length ? game.plies[0].fenBefore : game.startFen) : game.plies[i - 1].fenAfter).split(' ')[1];

// Explanation for move i of a review (computed once, then stored on the record).
function ensureExplanation(res, game, i) {
  const rec = res.moves[i]; if (!rec) return null;
  if (rec.explain) return rec.explain;
  const ctx = res._ctx;
  if (ctx && !ctx.moved) ctx.moved = movedSets(game);
  const pl = game.plies[i];
  rec.explain = explainPly(pl, rec, res.ev[i], res.ev[i + 1], { prevRec: i ? { ...game.plies[i - 1], ...res.moves[i - 1] } : null, moved: ctx && ctx.moved ? ctx.moved[i] : new Set() });
  return rec.explain;
}

/* ---------- interactive helpers ---------- */
/* Evaluate a move the user tries from a position (fen + history). Returns { rec, explain, e0, e1, pl }. */
async function evaluateUserMove(engine, fen, uci, o = {}) {
  const pos = parseFen(fen), m = parseUci(pos, uci);
  if (!m) throw new Error('Illegal move');
  const san = moveToSan(pos, m), legalCount = legalMoves(pos).length;
  const after = clonePos(pos); makeMove(after, m);
  const pl = { san, uci, from: m.from, to: m.to, piece: m.piece, cap: m.cap, promo: m.promo, flag: m.flag, color: pos.turn, fenBefore: fen, fenAfter: toFen(after), legalCount, ply: 1 };
  const hist0 = o.hist || { rootFen: fen, moves: [] };
  const hist1 = { rootFen: hist0.rootFen, moves: [...hist0.moves, uci] };
  const depth = o.depth || 14, signal = o.signal, store = o.store;
  const e0 = await evalPosition(engine, fen, depth, { hist: hist0, signal, store, priority: 5 });
  const e1 = await evalPosition(engine, pl.fenAfter, depth, { hist: hist1, signal, store, priority: 5 });
  const rec = classifyPly(pl, e0, e1, { k: o.k || 1, book: false, prevRec: o.prevRec || null });
  const explain = explainPly(pl, rec, e0, e1, { prevRec: o.prevRec || null });
  return { rec, explain, e0, e1, pl };
}

/* Opponent threats in a position: give the side that just moved another move (null move) and ask the engine what it
   would do. Only reported when it actually gains something (≥ 8% winning chances or material in the engine line). */
async function threatSearch(engine, fen, o = {}) {
  const pos = parseFen(fen);
  if (inCheck(pos) || !hasLegalMove(pos)) return null;
  const me = pos.turn, opp = OPP(me);
  const np = clonePos(pos); np.turn = opp; np.ep = -1;
  if (inCheck(np, me)) return null;
  if (!hasLegalMove(np)) return null;
  const nfen = toFen(np), depth = Math.max(8, (o.depth || 14) - 4);
  const base = o.base || await evalPosition(engine, fen, depth, { signal: o.signal, priority: 4, multipv: 3, store: o.store });
  const thr = await evalPosition(engine, nfen, depth, { signal: o.signal, priority: 4, multipv: 2, store: o.store });
  if (!thr.lines[0] || !thr.lines[0].pv.length) return null;
  const oppNow = 100 - scoreWin(base.lines[0].score), oppThreat = scoreWin(thr.lines[0].score);
  const gain = oppThreat - oppNow, mat = pvMaterial(nfen, thr.lines[0].pv, 6).diff;
  const mateThreat = thr.lines[0].score.mate != null && thr.lines[0].score.mate > 0;
  if (gain < 8 && mat < 1 && !mateThreat) return { none: true };
  const out = [];
  for (const L of thr.lines.slice(0, 2)) {
    const m = parseUci(np, L.pv[0]); if (!m) continue;
    const g = scoreWin(L.score) - oppNow, lm = pvMaterial(nfen, L.pv, 6).diff;
    if (out.length && g < 8 && lm < 1 && !(L.score.mate > 0)) continue;
    const san = moveToSan(np, m), cl = describeMove(np, m, san);
    const target = m.cap ? m.to : (hangingPieces(np, me).find(x => attackSquares((() => { const q = clonePos(np); makeMove(q, m); return q; })(), m.to).includes(x.sq)) || {}).sq;
    out.push({ uci: L.pv[0], san, from: m.from, to: m.to, target: target != null ? target : null, mate: L.score.mate > 0 ? L.score.mate : null, gain: Math.round(g), mat: lm,
      text: L.score.mate > 0 ? `${colorName(opp)} threatens ${san}, starting a forced mate in ${L.score.mate}.`
        : `${colorName(opp)} threatens ${san}${cl[0] ? `, which ${cl[0].text}` : ''}${lm >= 1 ? ` (the engine line wins ${matPhrase(lm)})` : ''}.`,
      line: pvLine(nfen, L.pv, 6).text });
  }
  return out.length ? { threats: out, side: opp } : { none: true };
}
