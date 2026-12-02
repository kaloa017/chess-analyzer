/* Puzzle logic (no DOM). A puzzle is a position where the side to move has ONE clearly best move.

   Sources
     random   self-play with Stockfish where one side occasionally plays a real mistake; the position after the
              mistake is the puzzle (the way Lichess builds its puzzles from games, but generated here, offline)
     mine     positions from your own analysed games where you played a mistake, miss or blunder: find the move
     library  the same for every analysed game, plus "punish the mistake" positions (the reply to a blunder)

   Every puzzle is verified with the engine before it is offered:
     - the best move beats the second best by at least PUZ.gap win-% points (or it is the only mating move set), and
     - the second best is not itself winning, and the best line is clearly good for the solver.
   Difficulty 1..10 is this app's own estimate, not a Chess.com or Lichess puzzle rating. It combines
     how deep Stockfish has to search before it stably prefers the solution (shallow = easy to see),
     how many moves the solver must find, whether the first move gives up material, and whether it is a quiet move. */

const PUZ = { gap: 12, maxSecond: 80, minBest: 60, verifyDepth: 14, nextDepth: 12, depths: [1, 2, 3, 4, 6, 8, 10, 12], maxSolverMoves: 3, maxMate: 3 };
const puzWin = sc => scoreToWin(sc);                    // engine scores are from the side to move
const puzFen4 = fen => fen.split(' ').slice(0, 4).join(' ');
const puzzleId = (fen, first) => 'pz:' + cyrb53(puzFen4(fen) + '|' + first);
const DIFF_NAMES = ['', 'Beginner', 'Beginner', 'Easy', 'Easy', 'Medium', 'Medium', 'Hard', 'Hard', 'Expert', 'Expert'];
const diffName = d => DIFF_NAMES[Math.max(1, Math.min(10, d))] || '';
/* Elo-like number for a difficulty level (used for the puzzle rating and nothing else) */
const diffRating = d => 400 + 220 * (d - 1);

function puzzleDifficulty(f) {
  if (f.mateIn === 1) return 1;
  const D = f.depthNeeded;
  const dBase = D <= 1 ? 1 : D <= 2 ? 2 : D <= 3 ? 3 : D <= 4 ? 4 : D <= 6 ? 5 : D <= 8 ? 6 : D <= 10 ? 7 : D <= 12 ? 8 : 9;
  // how clearly even a 2-ply search prefers the solution: a free queen is obvious (big margin), a quiet idea is not
  const m = f.margin;
  const mBase = m == null ? 1 : m >= 50 ? 1 : m >= 35 ? 2 : m >= 22 ? 3 : m >= 12 ? 4 : m >= 5 ? 5 : 6;
  const base = Math.max(dBase, mBase);
  const x = base + (f.len - 1) * 0.8 + (f.sac >= 2 ? 1 : f.sac >= 1 ? 0.5 : 0) + (f.quiet && base >= 3 ? 0.5 : 0) + (f.mateIn ? Math.max(0, f.mateIn - 1) * 0.9 : 0) + (f.pieces <= 8 && base >= 3 ? 0.5 : 0);
  return Math.max(1, Math.min(10, Math.round(x)));
}

/* 'unique' test for one root position: lines = engine lines (side-to-move scores), best first.
   Returns { ok, alt: [uci of other moves that are equally good (mates of the same length)] } */
function puzzleUnique(lines) {
  if (!lines || lines.length < 2) return { ok: false };
  const l0 = lines[0], l1 = lines[1], m0 = l0.score.mate != null && l0.score.mate > 0, m1 = l1.score.mate != null && l1.score.mate > 0;
  if (m0) {
    if (l0.score.mate > PUZ.maxMate) return { ok: false };
    const alt = lines.slice(1).filter(l => l.score.mate != null && l.score.mate > 0 && l.score.mate <= l0.score.mate).map(l => l.pv[0]);
    // finding the shortest mate is the puzzle, whatever the non-mating moves are worth
    return { ok: true, alt, mate: l0.score.mate };
  }
  const w0 = puzWin(l0.score), w1 = puzWin(l1.score);
  if (w0 < PUZ.minBest || w0 - w1 < PUZ.gap || w1 > PUZ.maxSecond || m1) return { ok: false };
  return { ok: true, alt: [], mate: null };
}

// play `ucis` from `fen`: [{ uci, san, fenAfter }] (stops at the first illegal move)
function puzzleLine(fen, ucis, max = 12) {
  const p = parseFen(fen), out = [];
  for (const u of ucis.slice(0, max)) {
    const m = parseUci(p, u); if (!m) break;
    const san = moveToSan(p, m);
    makeMove(p, m); out.push({ uci: u, san, color: m.piece === m.piece.toUpperCase() ? 'w' : 'b', from: m.from, to: m.to, fenAfter: toFen(p) });
  }
  return out;
}

/* Verify a position as a puzzle and build the solution line. engine: UciEngine-like { analyse }.
   Resolves null (not a good puzzle) or { fen, sol: [uci...], alt, mateIn, depth }. */
async function puzzleVerify(engine, fen, o = {}) {
  const sig = o.signal ? { signal: o.signal } : {};
  const r = await engine.analyse(fen, o.depth || PUZ.verifyDepth, { multipv: 3, movetime: o.movetime || 6000, ...sig });
  if (r.partial) return null;
  const u = puzzleUnique(r.lines);
  if (!u.ok) return null;
  const pv = r.lines[0].pv, sol = [pv[0]];
  if (u.mate) {
    // the forced mate: keep the whole line (solver, reply, solver...) up to the mating move
    for (let k = 1; k < pv.length && sol.length < u.mate * 2 - 1; k++) sol.push(pv[k]);
    while (sol.length % 2 === 0) sol.pop();
  } else {
    // extend while the next solver move is also the only good one (checked with a shorter search)
    while (sol.length < PUZ.maxSolverMoves * 2 - 1 && pv.length >= sol.length + 2) {
      const reply = pv[sol.length], nextMove = pv[sol.length + 1];
      const line = puzzleLine(fen, [...sol, reply], sol.length + 1);
      if (line.length < sol.length + 1) break;
      const rr = await engine.analyse(line[line.length - 1].fenAfter, PUZ.nextDepth, { multipv: 2, movetime: 4000, ...sig });
      if (rr.partial || !rr.lines.length || rr.lines[0].pv[0] !== nextMove || !puzzleUnique(rr.lines).ok) break;
      sol.push(reply, nextMove);
    }
  }
  if (!puzzleLine(fen, sol, sol.length).length || puzzleLine(fen, sol, sol.length).length < sol.length) return null;
  return { fen, sol, alt: u.alt, mateIn: u.mate ? Math.ceil(sol.length / 2) : null, depth: r.depth, w0: puzWin(r.lines[0].score), w1: r.lines[1] ? puzWin(r.lines[1].score) : null };
}

/* How deep must Stockfish search before it stably prefers the solution? (smallest depth from which every deeper
   probe agrees; 16 means it did not settle by depth 12). */
async function puzzleDepthNeeded(engine, fen, first, o = {}) {
  let stable = 16;
  const sig = o.signal ? { signal: o.signal } : {};
  for (let k = PUZ.depths.length - 1; k >= 0; k--) {
    const d = PUZ.depths[k];
    const r = await engine.analyse(fen, d, { multipv: 1, movetime: 3000, ...sig });
    if (r.partial || !r.lines.length) return stable;
    if (r.lines[0].pv[0] === first) stable = d; else break;
  }
  return stable;
}

/* win-% lead of the solution over the best alternative as seen by a 2-ply search (negative = not even the top move) */
async function puzzleShallowMargin(engine, fen, first, o = {}) {
  const r = await engine.analyse(fen, 2, { multipv: 3, movetime: 2000, ...(o.signal ? { signal: o.signal } : {}) });
  if (r.partial || !r.lines.length) return null;
  const mine = r.lines.find(l => l.pv[0] === first), others = r.lines.filter(l => l.pv[0] !== first);
  if (!mine) return -30;
  return others.length ? puzWin(mine.score) - Math.max(...others.map(l => puzWin(l.score))) : 60;
}

function puzzleFeatures(fen, sol, mateIn) {
  const pos = parseFen(fen), m = parseUci(pos, sol[0]);
  const sac = m ? sacrificeValue(pos, m) : 0;
  const after = clonePos(pos); if (m) makeMove(after, m);
  const check = !!m && inCheck(after, after.turn);
  const quiet = !!m && !m.cap && !check && !m.promo;
  const pieces = pos.b.filter(Boolean).length;
  const themes = [];
  if (mateIn) themes.push(mateIn === 1 ? 'Mate in 1' : `Mate in ${mateIn}`);
  if (sac >= 2) themes.push('Sacrifice');
  if (m && m.promo) themes.push('Promotion');
  if (!mateIn && m && m.cap && sac < 1) themes.push('Wins material');
  if (check && !mateIn) themes.push('Check');
  if (quiet && !mateIn) themes.push('Quiet move');
  if (pieces <= 10) themes.push('Endgame');
  return { sac, check, quiet, pieces, themes, len: Math.ceil(sol.length / 2), capture: !!(m && m.cap) };
}

/* Build a complete puzzle record from a verified position. `meta` carries the source and where it came from. */
async function puzzleBuild(engine, fen, meta = {}, o = {}) {
  const v = await puzzleVerify(engine, fen, o);
  if (!v) return null;
  const depthNeeded = await puzzleDepthNeeded(engine, fen, v.sol[0], o);
  const f = puzzleFeatures(fen, v.sol, v.mateIn), margin = await puzzleShallowMargin(engine, fen, v.sol[0], o);
  const diff = puzzleDifficulty({ ...f, mateIn: v.mateIn, depthNeeded, margin });
  const pos = parseFen(fen), color = pos.turn;
  const san = puzzleLine(fen, v.sol, v.sol.length).map(x => x.san);
  return { id: puzzleId(fen, v.sol[0]), fen, sol: v.sol, san, alt: v.alt, color, mateIn: v.mateIn, depthNeeded, margin: margin == null ? null : Math.round(margin), diff, themes: f.themes, len: f.len, sac: f.sac,
    w0: Math.round(v.w0), src: meta.src || 'random', gid: meta.gid || '', ply: meta.ply || 0, prev: meta.prev || '', note: meta.note || '', who: meta.who || '', created: Date.now(), tries: 0, solved: 0, fails: 0 };
}

/* ---------- candidates from analysed games ---------- */
const PUZ_BAD = new Set(['blunder', 'mistake', 'miss']);
/* game: parsePgn result; review: a saved review's data (moves[], ev[]).
   o.missedSides: colours whose own mistakes become "find the better move" puzzles (default both);
   o.punishSides: colours whose mistakes become "punish it" puzzles for the opponent (default none).
   Returns [{ fen, ply, kind: 'missed'|'punish', prev, who, note }] — a cheap pre-filter; the engine verifies later. */
function puzzleCandidates(game, review, o = {}) {
  const out = [], missed = o.missedSides || ['w', 'b'], punish = o.punishSides || [], n = Math.min(game.plies.length, review.moves.length);
  const h = game.headers || {}, nm = c => h[c === 'w' ? 'White' : 'Black'] || (c === 'w' ? 'White' : 'Black');
  for (let i = 0; i < n; i++) {
    const r = review.moves[i], pl = game.plies[i], ev = review.ev && review.ev[i];
    if (!r || !PUZ_BAD.has(r.cls) || !r.bestUci || r.loss < 0.1) continue;
    if (missed.includes(pl.color) && ev && ev.lines && ev.lines.length >= 2) {
      const w0 = puzWin(ev.lines[0].score), gap = w0 - puzWin(ev.lines[1].score);
      if ((gap >= 8 || ev.lines[0].score.mate > 0) && w0 >= 45) out.push({ fen: pl.fenBefore, ply: pl.ply, kind: 'missed', prev: i ? game.plies[i - 1].uci : '', who: nm(pl.color), note: `${Math.ceil(pl.ply / 2)}${pl.color === 'w' ? '.' : '…'} ${pl.san} was ${CLS[r.cls].label.toLowerCase()}` });
    }
    const nx = review.ev && review.ev[i + 1];
    if (punish.includes(pl.color) && r.loss >= 0.15 && nx && nx.lines && nx.lines.length >= 2 && !nx.terminal) {
      const gap = puzWin(nx.lines[0].score) - puzWin(nx.lines[1].score);
      if (gap >= 8 || nx.lines[0].score.mate > 0) out.push({ fen: pl.fenAfter, ply: pl.ply + 1, kind: 'punish', prev: pl.uci, who: nm(pl.color === 'w' ? 'b' : 'w'), note: `${nm(pl.color)} played ${pl.san}` });
    }
  }
  return out;
}

/* ---------- random puzzles: self-play with the occasional real mistake ---------- */
const puzRand = (rng, n) => Math.floor(rng() * n);
/* Plays one game from the start position. Every verified puzzle found on the way is reported through o.onFound(p);
   the first one that satisfies o.accept(p) (default: any) ends the game and is returned. Two kinds of positions are
   tried: the position right after a deliberate mistake, and ordinary positions where the side to move has one clear move.
   o: { rng, maxPlies, signal, onStep, onFound, accept } */
async function puzzleSelfPlay(engine, o = {}) {
  const rng = o.rng || Math.random, pos = parseFen(START_FEN), maxPlies = o.maxPlies || 70, accept = o.accept || (() => true);
  let tries = 0, natural = 0;
  const sig = o.signal ? { signal: o.signal } : {};
  const consider = async (fen, meta) => {
    const p = await puzzleBuild(engine, fen, meta, o);
    if (!p) return null;
    if (o.onFound) o.onFound(p);
    return accept(p) ? p : null;
  };
  for (let ply = 0; ply < maxPlies; ply++) {
    if (o.signal && o.signal.stop) throw abortError();
    const legal = legalMoves(pos); if (!legal.length) return null;
    const fen = toFen(pos);
    const r = await engine.analyse(fen, o.deep ? 9 : 6, { multipv: o.deep ? 4 : 8, movetime: 1200, ...sig });
    if (r.partial) throw abortError();
    const lines = r.lines.filter(l => l.pv && l.pv[0]);
    if (!lines.length) return null;
    const w0 = puzWin(lines[0].score);
    if (w0 < 8 || w0 > 92) return null;                // the game is already decided
    // an ordinary position with one clear move is worth a closer look (deep mode: seen at depth 9, so tactics that need real calculation)
    if (ply >= (o.deep ? 8 : 10) && natural < (o.deep ? 8 : 4) && lines.length > 1 && w0 >= PUZ.minBest && w0 - puzWin(lines[1].score) >= (o.deep ? 10 : PUZ.gap) && rng() < (o.deep ? 0.95 : 0.6)) {
      natural++;
      const p = await consider(fen, { src: 'random', who: pos.turn === 'w' ? 'White' : 'Black', ply: ply + 1, note: 'A position from a generated game' }); if (p) return p;
    }
    let pick = null;
    if (!o.deep && ply >= 6 && tries < 6 && rng() < 0.4) {
      // try several different mistakes from this position: some are refuted by an obvious capture, others by a deep tactic
      const [e0, e1] = o.errRange || [8, 60], bad = lines.filter(l => w0 - puzWin(l.score) >= e0 && w0 - puzWin(l.score) <= e1);
      for (let k = bad.length - 1; k > 0; k--) { const j = puzRand(rng, k + 1); [bad[k], bad[j]] = [bad[j], bad[k]]; }
      tries++;
      for (const cand of bad.slice(0, 5)) {
        const m2 = parseUci(pos, cand.pv[0]); if (!m2) continue;
        const q = clonePos(pos); makeMove(q, m2);
        const p = await consider(toFen(q), { src: 'random', prev: cand.pv[0], who: q.turn === 'w' ? 'White' : 'Black', ply: ply + 1, note: 'Your opponent just made a mistake' }); if (p) return p;
        pick = pick || cand;
      }
    }
    if (!pick) {
      const near = lines.filter(l => w0 - puzWin(l.score) <= (ply < 10 ? 6 : 3));
      pick = near[puzRand(rng, near.length)] || lines[0];
    }
    const m = parseUci(pos, pick.pv[0]); if (!m) return null;
    makeMove(pos, m);
    if (o.onStep) o.onStep(ply);
  }
  return null;
}

/* ---------- random endgames: few pieces, one precise winning move (often deep: opposition, tempo, promotion races) ---------- */
const PUZ_ENDGAMES = ['KP:K', 'KP:K', 'KPP:KP', 'KR:K', 'KRP:KR', 'KRP:KR', 'KQ:KR', 'KQ:KP', 'KRR:KR', 'KBN:K', 'KBP:KB', 'KNP:KN', 'KQP:KQ', 'KRB:KR', 'KRN:KR', 'KPP:KPP', 'KBB:KN'];
function puzzleRandomPosition(rng) {
  const spec = PUZ_ENDGAMES[puzRand(rng, PUZ_ENDGAMES.length)].split(':');
  for (let attempt = 0; attempt < 200; attempt++) {
    const b = new Array(64).fill(''), used = new Set();
    const put = (ch, pawn) => {
      for (let k = 0; k < 40; k++) {
        const sq = puzRand(rng, 64), rank = sq >> 3;
        if (used.has(sq) || (pawn && (rank === 0 || rank === 7))) continue;
        used.add(sq); b[sq] = ch; return sq;
      }
      return -1;
    };
    let ok = true;
    for (let side = 0; side < 2 && ok; side++) for (const c of spec[side]) {
      const ch = side === 0 ? c : c.toLowerCase();
      if (put(ch, c === 'P') < 0) { ok = false; break; }
    }
    if (!ok) continue;
    const wk = b.indexOf('K'), bk = b.indexOf('k');
    if (Math.abs((wk & 7) - (bk & 7)) <= 1 && Math.abs((wk >> 3) - (bk >> 3)) <= 1) continue;
    const turn = rng() < 0.5 ? 'w' : 'b';
    const pos = { b, turn, castle: { K: false, Q: false, k: false, q: false }, ep: -1, half: 0, full: 1 };
    const other = turn === 'w' ? 'b' : 'w';
    if (inCheck(pos, other)) continue;                   // the side NOT to move cannot be in check
    const legal = legalMoves(pos);
    if (legal.length < 4) continue;
    return toFen(pos);
  }
  return null;
}
async function puzzleRandomEndgame(engine, o = {}) {
  const rng = o.rng || Math.random, accept = o.accept || (() => true);
  for (let k = 0; k < (o.attempts || 12); k++) {
    if (o.signal && o.signal.stop) throw abortError();
    const fen = puzzleRandomPosition(rng); if (!fen) continue;
    const p = await puzzleBuild(engine, fen, { src: 'random', who: fen.split(' ')[1] === 'w' ? 'White' : 'Black', note: 'A generated endgame' }, o);
    if (!p) continue;
    if (o.onFound) o.onFound(p);
    if (accept(p)) return p;
  }
  return null;
}

/* ---------- play ---------- */
/* Is `uci` an acceptable answer at solution index `i` (0 = first solver move)? Synchronous part: exact move, listed
   alternatives (equal mates), and an immediate checkmate. Returns true / false / 'ask' (needs an engine check). */
function puzzleAccepts(puz, i, fen, uci) {
  if (uci === puz.sol[i]) return true;
  if (i === 0 && (puz.alt || []).includes(uci)) return true;
  if (puz.mateIn) {
    const pos = parseFen(fen), m = parseUci(pos, uci);
    if (!m) return false;
    makeMove(pos, m);
    if (inCheck(pos, pos.turn) && !legalMoves(pos).length) return true;
    return i + 1 < puz.sol.length && puz.sol.length - i <= 5 ? 'ask' : false;
  }
  return false;
}
/* Rating update after a puzzle: expected score from the rating gap, K = 24 (rating floor 100). */
function puzzleRatingDelta(rating, diff, solved) {
  const exp = 1 / (1 + Math.pow(10, (diffRating(diff) - rating) / 400));
  return Math.round(24 * ((solved ? 1 : 0) - exp));
}

/* Spaced repetition for "Review mistakes" (Leitner boxes). A puzzle solved cleanly moves up a box and comes back after
   1, 3, 7, 14, 30, 60 days; a miss sends it back to box 0 and it returns ten minutes later. New puzzles are due now. */
const SRS_DAYS = [0, 1, 3, 7, 14, 30, 60];
function srsNext(srs, ok, now = Date.now()) {
  const box = ok ? Math.min(SRS_DAYS.length - 1, ((srs && srs.box) || 0) + 1) : 0;
  const due = ok ? now + SRS_DAYS[box] * 864e5 : now + 10 * 60e3;
  return { box, due, seen: ((srs && srs.seen) || 0) + 1, ok: ((srs && srs.ok) || 0) + (ok ? 1 : 0), last: now };
}
const srsDue = (p, now = Date.now()) => !p.srs || p.srs.due <= now;
// the order to review in: the most overdue first, puzzles never seen last (so a backlog does not bury old ones)
function srsQueue(list, now = Date.now()) {
  return list.filter(p => srsDue(p, now)).sort((a, b) => (a.srs ? a.srs.due : now + 1) - (b.srs ? b.srs.due : now + 1));
}
