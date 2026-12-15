/* Move classification + explanations (needs chess.js, pgn.js, scoring.js) */
const CLS = {
  brilliant:  { label: 'Brilliant',  sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(7.2 12) scale(0.82) translate(-12 -12)"><path d="M12 4.6v9.2" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.3"/><circle cx="12" cy="19.4" r="1.848" fill="currentColor"/></g><g transform="translate(16.8 12) scale(0.82) translate(-12 -12)"><path d="M12 4.6v9.2" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.3"/><circle cx="12" cy="19.4" r="1.848" fill="currentColor"/></g></svg>', color: '#26c2a3' },
  great:      { label: 'Great',      sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(12 12) scale(1) translate(-12 -12)"><path d="M12 4.6v9.2" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.8"/><circle cx="12" cy="19.4" r="2.128" fill="currentColor"/></g></svg>',  color: '#749bbf' },
  best:       { label: 'Best',       sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.7l-5.7 3.3 1.4-6.3-4.8-4.3 6.4-.7z" fill="currentColor"/></svg>',  color: '#81b64c' },
  excellent:  { label: 'Excellent',  sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(12 12.3) scale(0.68) translate(-12 -11)"><path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z" fill="currentColor"/></g></svg>', color: '#81b64c' },
  good:       { label: 'Good',       sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.8l4.6 4.6L19 7.6" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.6"/></svg>',  color: '#95b776' },
  book:       { label: 'Book',       sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.6 5.6c3.1-1 6.1-.7 8.4 1v12.5c-2.3-1.6-5.3-1.9-8.4-.9z" fill="currentColor"/><path d="M21.4 5.6c-3.1-1-6.1-.7-8.4 1v12.5c2.3-1.6 5.3-1.9 8.4-.9z" fill="currentColor"/></svg>', color: '#a88865' },
  forced:     { label: 'Forced',     sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12h14M13 6.2l5.8 5.8-5.8 5.8" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.2"/></svg>',  color: '#8b8987' },
  inaccuracy: { label: 'Inaccuracy', sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(8 12) scale(0.8) translate(-12 -12)"><path d="M8 8.6c0-2.5 1.7-4 4-4s4 1.4 4 3.5c0 3.3-4 3.2-4 6.3" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.1"/><circle cx="12" cy="19.4" r="1.7360000000000002" fill="currentColor"/></g><g transform="translate(17.2 12) scale(0.8) translate(-12 -12)"><path d="M12 4.6v9.2" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.3"/><circle cx="12" cy="19.4" r="1.848" fill="currentColor"/></g></svg>', color: '#f7c631' },
  mistake:    { label: 'Mistake',    sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(12 12) scale(1) translate(-12 -12)"><path d="M8 8.6c0-2.5 1.7-4 4-4s4 1.4 4 3.5c0 3.3-4 3.2-4 6.3" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.8"/><circle cx="12" cy="19.4" r="2.128" fill="currentColor"/></g></svg>',  color: '#ffa459' },
  miss:       { label: 'Miss',       sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 6.6l10.8 10.8M17.4 6.6L6.6 17.4" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.6"/></svg>',  color: '#ff7769' },
  blunder:    { label: 'Blunder',    sym: '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(7.2 12) scale(0.82) translate(-12 -12)"><path d="M8 8.6c0-2.5 1.7-4 4-4s4 1.4 4 3.5c0 3.3-4 3.2-4 6.3" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.3"/><circle cx="12" cy="19.4" r="1.848" fill="currentColor"/></g><g transform="translate(16.8 12) scale(0.82) translate(-12 -12)"><path d="M8 8.6c0-2.5 1.7-4 4-4s4 1.4 4 3.5c0 3.3-4 3.2-4 6.3" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.3"/><circle cx="12" cy="19.4" r="1.848" fill="currentColor"/></g></svg>', color: '#fa412d' },
};

/* c = { winBest, winAfter, isTop, winSecond|null, book, forced, sac, sacStatic, pvDiff, afterMate, altMate, pvChecks,
         kingMoves, oppOnly, prevLoss, prevBefore|null, isRecapture, givesMate, elo|null }
   prevBefore = the mover's winning chances before the opponent's previous move; elo = the mover's rating if known
   win values are percent from the mover's point of view (already rating-adjusted by the caller) */
function classifyMove(c) {
  if (c.book) return { cls: 'book', loss: 0 };
  if (c.forced) return { cls: 'forced', loss: 0 };
  const loss = c.isTop ? 0 : Math.max(0, (c.winBest - c.winAfter) / 100);
  const kind = brilliantKind(c, loss);
  if (kind) return { cls: 'brilliant', loss, kind };
  if (loss <= 0.005 && c.winSecond != null && c.winBest - c.winSecond >= greatGap(c.elo) && !c.isRecapture && !c.givesMate && c.winAfter >= 25)
    return { cls: 'great', loss };
  // only the engine's choice (or a move it scores the same, within 10 cp) is Best
  if (loss <= 0.001 && (c.isTop || c.rawLoss == null || c.rawLoss <= 10) && !(c.decisive && c.rawLoss > 10)) return { cls: 'best', loss };
  // decisive positions: winning chances barely move, so grade the real centipawn loss (never harsher than Mistake)
  if (c.decisive && c.rawLoss != null) {
    const r = c.rawLoss <= 60 ? 'excellent' : c.rawLoss <= 150 ? 'good' : c.rawLoss <= 350 ? 'inaccuracy' : 'mistake';
    const byWin = loss <= CLASS_LIMITS.excellent ? 'excellent' : loss <= CLASS_LIMITS.good ? 'good' : loss <= CLASS_LIMITS.inaccuracy ? 'inaccuracy' : loss <= CLASS_LIMITS.mistake ? 'mistake' : 'blunder';
    const order = ['excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
    return { cls: order[Math.max(order.indexOf(r), order.indexOf(byWin))], loss };
  }
  if (loss <= 0.001) return { cls: 'excellent', loss };
  if (loss <= CLASS_LIMITS.excellent) return { cls: 'excellent', loss };
  if (loss <= CLASS_LIMITS.good) return { cls: 'good', loss };
  if (isMiss(c, loss)) return { cls: 'miss', loss };
  if (loss <= CLASS_LIMITS.inaccuracy) return { cls: 'inaccuracy', loss };
  if (loss <= CLASS_LIMITS.mistake) return { cls: 'mistake', loss };
  return { cls: 'blunder', loss };
}
/* Rating-dependent parts of Classification V2. Chess.com documents only the direction ("Brilliant and Great are
   more generous for newer players"; Miss uses winning/equal/losing thresholds that vary by rating); the magnitudes
   below are this app's assumptions, kept deliberately modest.
   Great: the second-best move must be at least this much worse (win-% points): 15 at 1500, 10 at ≤ 750, 20 at ≥ 2250. */
const greatGap = elo => (elo == null ? 15 : Math.max(10, Math.min(20, 15 + (elo - 1500) / 150)));
/* Miss: the opponent's previous move was a mistake or worse (≥ 10% expected points), the mover could have kept a
   clearly better position (≥ 65%, the "winning" threshold on the rating-aware curve), and the move gives at least
   10% back, ending roughly where the mover stood before the opponent's error (not more than 10 points below it,
   otherwise the move is judged as an ordinary mistake/blunder). Without that reference the older rule is used. */
function isMiss(c, loss) {
  if (!(c.prevLoss >= 0.10) || c.winBest < 65 || loss < 0.10) return false;
  if (c.prevBefore == null) return c.winAfter >= 25 && loss <= CLASS_LIMITS.mistake;
  return c.winAfter >= c.prevBefore - 10 && c.winAfter <= c.prevBefore + 8;
}
/* A brilliant move is a sound sacrifice that the engine confirms as (near) best and that has a concrete justification:
   - mate:      the sacrifice forces checkmate (and no other move mates as quickly)
   - recoup:    the engine line wins the material back with interest and a clearly better position
   - kinghunt:  the enemy king is driven out by checks in the engine line and the attacker ends up clearly better
   - attack:    a forcing attack (repeated checks) that no quieter move matches
   - defence:   the opponent is left with a single saving move (extremely difficult defence)
   - positional / exchange: long-term compensation the engine rates far above every alternative
   Never brilliant: escaping check, positions with three or fewer legal moves, and material that is lost whatever
   the mover plays (forks, pins) — only the part of the sacrifice that could have been kept counts.
   Every kind requires no recapture and not losing afterwards. All but mate also require that the position is not already
   won without the sacrifice: a sacrifice that forces mate counts even when a quieter move also wins.
   Below 1200 a sacrifice of two points (e.g. the exchange) is enough for the attacking kinds ("piece sacrifices are
   defined more generously for newer players"); above, a minor piece or more. */
function brilliantKind(c, loss) {
  // escaping check is never brilliant: a king step, a block or a capture of the checker is a reaction, not an idea
  if (c.checked) return null;
  // with only two or three legal moves there is hardly a choice to be brilliant about
  if (c.legalCount != null && c.legalCount <= 3) return null;
  const sac = Math.max(c.sac || 0, c.sacStatic || 0) - (c.lostAnyway || 0);
  if (sac < 2 || c.isRecapture || c.givesMate || loss > CLASS_LIMITS.excellent || c.winAfter < 50) return null;
  const big = c.elo != null && c.elo < 1200 ? 2 : 3;
  if (c.afterMate > 0) return sac >= big && !c.altMate ? 'mate' : null;
  const alt = c.winSecond == null ? c.winBest : c.winSecond;
  if (alt >= 90) return null;                                         // a quiet move wins just as well
  const edge = c.winAfter - alt;                                      // how much the sacrifice beats the next move
  if (sac >= big && c.pvDiff >= 1 && c.winAfter >= 55) return 'recoup';
  if (sac >= big && c.winAfter >= 60 && edge >= 8 && c.kingMoves >= 2 && c.pvChecks >= 2) return 'kinghunt';
  if (sac >= big && c.winAfter >= 60 && edge >= 8 && c.pvChecks >= 3) return 'attack';
  if (sac >= big && c.winAfter >= 58 && edge >= 10 && c.oppOnly) return 'defence';
  if (c.isTop && c.winAfter >= 55 && edge >= 12) return sac >= 3 ? 'positional' : 'exchange';
  return null;
}

const PNAME = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };
const pname = p => PNAME[p.toUpperCase()];
function fmtEval(sc) {          // sc = {cp}|{mate} from WHITE's view
  if (sc.mate === 0) return '#';
  if (sc.mate !== undefined && sc.mate !== null) return (sc.mate > 0 ? '+M' : '-M') + Math.abs(sc.mate);
  const v = sc.cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
}

/* ======================= Understanding positions & explaining moves =======================
   Everything below is derived from the position and from the engine's own lines, so the text
   describes what actually happens (captures, threats, pins, forks, mates, material at the end of the
   engine line) rather than giving generic advice. */
const OPP = c => (c === 'w' ? 'b' : 'w');
const BAD = ['inaccuracy', 'mistake', 'miss', 'blunder'];
const colorName = c => (c === 'w' ? 'White' : 'Black');
const relRank = (sq, c) => (c === 'w' ? sq >> 3 : 7 - (sq >> 3));      // 0..7 counted from the player's own back rank
const CENTER4 = new Set([27, 28, 35, 36]);                                  // d4 e4 d5 e5
const CENTER12 = new Set([18, 19, 20, 21, 26, 27, 28, 29, 34, 35, 36, 37, 42, 43, 44, 45]);
const nonPawnMat = p => p.b.reduce((a, c) => a + (c && !'pPkK'.includes(c) ? pv(c) : 0), 0);
function phaseOf(p) {
  const np = nonPawnMat(p);
  if (np <= 26) return 'endgame';
  if (p.full <= 12 && np >= 50) return 'opening';
  return 'middlegame';
}
function matBalance(p, c) { let s = 0; for (const x of p.b) if (x && x !== 'K' && x !== 'k') s += (colorOf(x) === c ? 1 : -1) * pv(x); return s; }

function attackSquares(p, s) {
  const pc = p.b[s]; if (!pc) return [];
  const t = pc.toUpperCase(), r = s >> 3, f = s & 7, out = [];
  if (t === 'P') {
    const dr = pc === 'P' ? 1 : -1;
    for (const df of [-1, 1]) { const nf = f + df, nr = r + dr; if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) out.push(nr * 8 + nf); }
    return out;
  }
  if (t === 'N' || t === 'K') {
    for (const [df, dr] of (t === 'N' ? KN : KG)) { const nf = f + df, nr = r + dr; if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) out.push(nr * 8 + nf); }
    return out;
  }
  for (const [df, dr] of (t === 'B' ? DIAG : t === 'R' ? ORTH : DIAG.concat(ORTH))) {
    let nf = f + df, nr = r + dr;
    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) { const q = nr * 8 + nf; out.push(q); if (p.b[q]) break; nf += df; nr += dr; }
  }
  return out;
}
const isDefended = (p, sq) => attacked(p, sq, colorOf(p.b[sq]));

// Best net material the side to move wins by capturing on `sq` (with all recaptures). Always >= 0.
function seeGain(p, sq, depth = 8) {
  if (depth <= 0) return 0;
  // nothing of the side to move attacks sq, so it has no capture there: the last step of every exchange (3.18.6)
  if (!attacked(p, sq, p.turn)) return 0;
  let best = 0;
  const caps = pseudoMoves(p).filter(m => m.to === sq && m.cap && isLegal(p, m)).sort((a, b) => pv(a.piece) - pv(b.piece));
  for (const m of caps) {
    const u = makeMove(p, m);
    const g = pv(m.cap) + (m.promo ? 8 : 0) - seeGain(p, sq, depth - 1);
    undoMove(p, m, u);
    if (g > best) best = g;
  }
  return best;
}
// Pieces of `color` that the opponent would win material on if it were the opponent's move.
function hangingPieces(p, color) {
  const q = clonePos(p); q.turn = OPP(color); q.ep = -1;
  if (inCheck(q, color) || kingSq(q, OPP(color)) < 0) return [];
  const out = [];
  for (let s = 0; s < 64; s++) {
    const c = q.b[s];
    if (!c || colorOf(c) !== color || c.toUpperCase() === 'K') continue;
    if (!attacked(q, s, OPP(color))) continue;
    const g = seeGain(q, s);
    if (g >= 1) out.push({ sq: s, piece: c, net: g });
  }
  return out;
}
// Pieces of `victim` pinned against something more valuable (or the king) by enemy bishops, rooks and queens.
function pinsAgainst(p, victim) {
  const out = [], hunter = OPP(victim);
  for (let s = 0; s < 64; s++) {
    const pc = p.b[s]; if (!pc || colorOf(pc) !== hunter) continue;
    const t = pc.toUpperCase(); if (t !== 'B' && t !== 'R' && t !== 'Q') continue;
    for (const [df, dr] of (t === 'B' ? DIAG : t === 'R' ? ORTH : DIAG.concat(ORTH))) {
      let f = (s & 7) + df, r = (s >> 3) + dr, first = -1;
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        const sq = r * 8 + f, c = p.b[sq];
        if (c) {
          if (first < 0) { if (colorOf(c) !== victim || c.toUpperCase() === 'K') break; first = sq; }
          else {
            if (colorOf(c) === victim && (c.toUpperCase() === 'K' || pv(c) > pv(p.b[first]))) out.push({ pinner: s, pinned: first, target: sq, abs: c.toUpperCase() === 'K', piece: p.b[first], tpiece: c });
            break;
          }
        }
        f += df; r += dr;
      }
    }
  }
  return out;
}
const pawnsOnFile = (p, c, f) => { let n = 0; for (let r = 0; r < 8; r++) if (p.b[r * 8 + f] === (c === 'w' ? 'P' : 'p')) n++; return n; };
function isolatedFiles(p, c) {
  const out = [];
  for (let f = 0; f < 8; f++) if (pawnsOnFile(p, c, f) && !(f > 0 && pawnsOnFile(p, c, f - 1)) && !(f < 7 && pawnsOnFile(p, c, f + 1))) out.push(f);
  return out;
}
function isPassed(p, sq, c) {
  const f = sq & 7, r = sq >> 3, ep = c === 'w' ? 'p' : 'P';
  for (let df = -1; df <= 1; df++) {
    const nf = f + df; if (nf < 0 || nf > 7) continue;
    for (let nr = r + (c === 'w' ? 1 : -1); nr >= 0 && nr < 8; nr += (c === 'w' ? 1 : -1)) if (p.b[nr * 8 + nf] === ep) return false;
  }
  return true;
}

/* ---------- engine lines -> SAN text and material outcome ---------- */
function pvLine(fen, ucis, maxPlies = 8) {
  const p = parseFen(fen), parts = [], sans = [], moves = [];
  for (let i = 0; i < Math.min(ucis.length, maxPlies); i++) {
    const m = parseUci(p, ucis[i]); if (!m) break;
    const san = moveToSan(p, m);
    if (p.turn === 'w') parts.push(`${p.full}. ${san}`); else parts.push(i === 0 ? `${p.full}… ${san}` : san);
    sans.push(san); moves.push(m); makeMove(p, m);
  }
  return { text: parts.join(' '), sans, moves, end: p };
}
// material change (from the point of view of the side to move in `fen`) at the end of the capture sequence in a line
function pvMaterial(fen, ucis, maxPlies = 10) {
  const p = parseFen(fen), side = p.turn, base = matBalance(p, side), bal = [];
  let last = -1;
  for (let i = 0; i < Math.min(ucis.length, maxPlies); i++) {
    const m = parseUci(p, ucis[i]); if (!m) break;
    makeMove(p, m); bal.push(matBalance(p, side) - base);
    if (m.cap || m.promo) last = i;
  }
  return { diff: last >= 0 ? bal[last] : 0, last };
}
// Sacrifice as played out in an engine line: the biggest piece the opponent captures without a (matching) recapture,
// and the net material change for the mover at the end of the capture sequence.
function pvSacrifice(fen, ucis, maxPlies = 10) {
  const p = parseFen(fen), side = p.turn, base = matBalance(p, side), mv = [], bal = [];
  let last = -1;
  for (let i = 0; i < Math.min(ucis.length, maxPlies); i++) {
    const m = parseUci(p, ucis[i]); if (!m) break;
    makeMove(p, m); mv.push(m); bal.push(matBalance(p, side) - base);
    if (m.cap || m.promo) last = i;
  }
  let sac = 0;
  for (let i = 1; i < mv.length; i += 2) {                       // opponent plies
    const m = mv[i]; if (!m.cap || m.flag === 'e') continue;
    const next = mv[i + 1], before = mv[i - 1];
    if (next && next.cap && next.to === m.to) continue;          // immediately recaptured: an exchange, judged at the end of the chain
    // traded straight back on another square (Nxe5 Nxe5 Bxb7), or taken back after an in-between move such as a check
    // (d4+ Kb4 Re3 Rxe5 a3+ Ka5 dxe5): trades, not sacrifices; Chess.com never calls a trade brilliant (3.18.3)
    if (next && next.cap && Math.abs(pv(next.cap) - pv(m.cap)) <= 1) continue;
    if (mv[i + 3] && mv[i + 3].cap && mv[i + 3].to === m.to && !(mv[i + 2] && mv[i + 2].from === m.to)) continue;
    // the opponent only took back on a square where we had just captured something of (about) the same value: an even
    // trade we started, not a sacrifice, even when an earlier sacrifice in the line still leaves us behind (3.18.0)
    if (before && before.cap && before.to === m.to && pv(before.cap) >= pv(m.cap) - 1) continue;
    // the piece was put there by a later move of ours that was not a recapture: that later move makes the sacrifice,
    // not the move being judged (10. Nxb5 Na6 O-O-O Rb8 Nd6+ Qxd6: the knight is given up on move 12, 3.18.0)
    let j = i - 1; while (j >= 0 && mv[j].to !== m.to) j -= 2;
    if (j >= 2 && !(mv[j - 1].cap && mv[j - 1].to === m.to)) continue;
    // a real sacrifice: after the opponent's capture we are down about the value of the piece (at most 1 point of compensation)
    if (bal[i] <= -(pv(m.cap) - 1)) sac = Math.max(sac, pv(m.cap));
  }
  return { sac, diff: last >= 0 ? bal[last] : 0 };
}
// How forcing an engine line is for the side to move: checks it gives and how often the enemy king has to move.
function pvAttackStats(fen, ucis, maxPlies = 12) {
  const p = parseFen(fen), side = p.turn;
  let checks = 0, kingMoves = 0;
  for (let i = 0; i < Math.min(ucis.length, maxPlies); i++) {
    const m = parseUci(p, ucis[i]); if (!m) break;
    const mover = p.turn; makeMove(p, m);
    if (mover === side && inCheck(p)) checks++;
    if (mover !== side && m.piece.toUpperCase() === 'K' && !m.flag) kingMoves++;
  }
  return { checks, kingMoves };
}
const matPhrase = n => { n = Math.round(Math.abs(n)); return n === 1 ? 'a pawn' : n === 3 ? 'a piece (3 points)' : n === 5 ? 'a rook (5 points)' : n === 9 ? 'a queen (9 points)' : `${n} points of material`; };
function evalWords(w) {              // w = white winning chances in percent
  const d = Math.abs(w - 50), who = w >= 50 ? 'White' : 'Black';
  if (d < 6) return 'roughly equal';
  if (d < 15) return `slightly better for ${who}`;
  if (d < 28) return `clearly better for ${who}`;
  return `winning for ${who}`;
}
const sqList = items => {                     // [{piece, sq}] -> "rook on a8 and bishop on c8"
  const t = items.slice(0, 3).map(x => `${pname(x.piece)} on ${sqName(x.sq)}`);
  return t.length < 2 ? t[0] : t.slice(0, -1).join(', ') + ' and ' + t[t.length - 1];
};
const joinClauses = a => (a.length < 2 ? a[0] || '' : a.length === 2 ? `${a[0]} and ${a[1]}` : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

/* ---------- what does a move do? (ordered by importance) ---------- */
function describeMove(pos, m, san, prev) {
  const me = pos.turn, opp = OPP(me), t = m.piece.toUpperCase(), P = pname(m.piece), to = sqName(m.to);
  const after = clonePos(pos); makeMove(after, m);
  const cl = [], add = (w, text, kind) => cl.push({ w, text, kind });
  const phase = phaseOf(pos);

  if (m.flag === 'k' || m.flag === 'q') add(6, `castles ${m.flag === 'k' ? 'kingside' : 'queenside'}, tucking the king away and bringing a rook into play`, 'castle');
  if (m.promo) add(11, `promotes the pawn to ${m.promo.toLowerCase() === 'q' ? 'a queen' : 'a ' + pname(m.promo)}`, 'promo');
  if (m.cap) {
    const got = pv(m.cap), back = seeGain(after, m.to), net = got - back, cap = pname(m.cap);
    if (m.flag === 'e') add(5, 'captures a pawn en passant', 'capture');
    else if (prev && prev.cap && prev.to === m.to) add(6, `recaptures the ${cap} on ${to}`, 'trade');
    else if (back === 0) add(got >= 3 ? 9 : 7, `wins the ${cap} on ${to}`, 'capture');
    else if (net >= 1) add(8, `captures the ${cap} on ${to} and comes out ahead even after the recapture`, 'capture');
    else if (net === 0) add(got >= 3 ? 6 : 4, t === m.cap.toUpperCase() ? `trades ${P}s on ${to}` : `exchanges the ${P} for the ${cap} on ${to}`, 'trade');
    else add(3, `takes the ${cap} on ${to}, although the ${P} can be taken back`, 'capture');
  }
  if (san && san.endsWith('#')) add(14, 'delivers checkmate', 'mate');
  else if (inCheck(after)) add(5, 'gives check', 'check');

  // threats created / pins / forks
  const safe = seeGain(after, m.to) === 0;      // threats only count if the moved piece cannot just be taken
  const tb = hangingPieces(pos, opp), ta = safe ? hangingPieces(after, opp) : [];
  const newThr = ta.filter(x => !tb.some(y => y.sq === x.sq && y.piece === x.piece));
  const att = new Set(attackSquares(after, m.to));
  const byMoved = newThr.filter(x => att.has(x.sq));
  if (byMoved.length >= 2 && byMoved.some(x => pv(x.piece) >= 3)) add(9, `forks the ${sqList(byMoved)}`, 'fork');
  else if (newThr.length) { const x = newThr.sort((a, b) => b.net - a.net)[0]; add(x.net >= 3 ? 7 : 5, `threatens to win the ${pname(x.piece)} on ${sqName(x.sq)}`, 'threat'); }
  const pinsB = pinsAgainst(pos, opp), pinsA = pinsAgainst(after, opp);
  const np = !safe ? null : pinsA.find(x => (x.abs || (pv(x.piece) >= 3 && pv(x.tpiece) - pv(x.piece) >= 2)) && !pinsB.some(y => y.pinned === x.pinned && y.pinner === x.pinner));
  if (np) add(np.abs ? 7 : 5, `pins the ${pname(np.piece)} on ${sqName(np.pinned)} to the ${np.abs ? 'king' : pname(np.tpiece) + ' on ' + sqName(np.target)}`, 'pin');

  // deals with a threat against us
  const thrMe = hangingPieces(pos, me), hangAfter = hangingPieces(after, me);
  const resolved = thrMe.filter(x => { const nsq = x.sq === m.from ? m.to : x.sq; return !hangAfter.some(y => y.sq === nsq && y.piece === x.piece); });
  if (resolved.length) {
    const x = resolved.sort((a, b) => b.net - a.net)[0];
    if (x.sq === m.from) add(7, `moves the attacked ${pname(x.piece)} out of danger`, 'parry');
    else if (m.cap && attackSquares(pos, m.to).includes(x.sq)) add(7, `captures the piece that was attacking the ${pname(x.piece)} on ${sqName(x.sq)}`, 'parry');
    else if (m.cap && attacked(pos, x.sq, opp) && !attacked(after, x.sq, opp)) add(7, `removes the attacker of the ${pname(x.piece)} on ${sqName(x.sq)}`, 'parry');
    else if (isDefended(after, x.sq) && !isDefended(pos, x.sq)) add(7, `protects the ${pname(x.piece)} on ${sqName(x.sq)}, which was under attack`, 'parry');
    else add(6, `deals with the threat against the ${pname(x.piece)} on ${sqName(x.sq)}`, 'parry');
  }

  // positional ideas (lower priority)
  if (phase === 'opening' && (t === 'N' || t === 'B') && relRank(m.from, me) === 0 && relRank(m.to, me) > 0 && !m.cap) add(4, `develops the ${P}${CENTER12.has(m.to) ? ' to an active square' : ''}`, 'develop');
  if (t === 'P' && CENTER4.has(m.to) && phase !== 'endgame' && !m.cap) add(4, 'stakes a claim in the center', 'center');
  if (t === 'N' && CENTER4.has(m.to) && !m.cap) add(3, `centralizes the knight on ${to}`, 'center');
  if (t === 'B' && ['g2', 'b2', 'g7', 'b7'].includes(to) && phase === 'opening') add(3, 'puts the bishop on the long diagonal', 'fianchetto');
  if (t === 'R' && (m.from & 7) !== (m.to & 7)) {
    const f = m.to & 7, own = pawnsOnFile(after, me, f), their = pawnsOnFile(after, opp, f);
    if (!own && !their) add(4, `puts the rook on the open ${FILES[f]}-file`, 'file');
    else if (!own) add(3, `puts the rook on the half-open ${FILES[f]}-file`, 'file');
  }
  if ((t === 'R' || t === 'Q') && relRank(m.to, me) === 6 && relRank(m.from, me) !== 6) add(4, 'invades the seventh rank', 'seventh');
  if (t === 'P' && isPassed(after, m.to, me) && relRank(m.to, me) >= 4) add(relRank(m.to, me) >= 6 ? 8 : 5, `pushes the passed pawn to ${to}`, 'passer');
  if (t === 'K' && phase === 'endgame' && !m.flag) {
    const dist = s => Math.abs((s >> 3) - 3.5) + Math.abs((s & 7) - 3.5);
    if (dist(m.to) < dist(m.from)) add(3, 'brings the king toward the center, where it is strong in the endgame', 'king');
  }
  cl.sort((a, b) => b.w - a.w);
  return cl[0] && cl[0].kind === 'mate' ? [cl[0]] : cl;
}

// drawbacks of a move that has nothing to do with immediate tactics
function weaknessClauses(pos, m, moved) {
  const me = pos.turn, t = m.piece.toUpperCase(), phase = phaseOf(pos), out = [];
  const after = clonePos(pos); makeMove(after, m);
  const kS = kingSq(pos, me), kf = kS & 7, home = relRank(kS, me) === 0;
  if (t === 'N' && phase !== 'endgame' && ((m.to & 7) === 0 || (m.to & 7) === 7) && !m.cap) out.push({ w: 3, text: 'puts the knight on the rim, where it controls far fewer squares' });
  if (moved && moved.has(m.from) && phase === 'opening' && t !== 'P' && t !== 'K' && !m.cap) out.push({ w: 3, text: `spends another tempo moving the same ${pname(m.piece)} in the opening instead of developing a new piece` });
  if (t === 'Q' && phase === 'opening' && pos.full <= 7 && !m.cap) out.push({ w: 2, text: 'brings the queen out early, where it can be chased with tempo' });
  if (t === 'P' && home && phase !== 'endgame' && Math.abs((m.from & 7) - kf) <= 1 && (kf >= 5 || kf <= 2) && relRank(m.from, me) <= 2 && !m.cap) out.push({ w: 4, text: 'loosens the pawn cover in front of its own king' });
  if (t === 'K' && !m.flag && phase !== 'endgame' && (pos.castle[me === 'w' ? 'K' : 'k'] || pos.castle[me === 'w' ? 'Q' : 'q'])) out.push({ w: 4, text: 'gives up the right to castle and leaves the king in the center' });
  if (t === 'P' && m.cap) {
    const f = m.to & 7;
    if (pawnsOnFile(after, me, f) >= 2 && pawnsOnFile(pos, me, f) < 2) out.push({ w: 3, text: `doubles its pawns on the ${FILES[f]}-file` });
  }
  const isoA = isolatedFiles(after, me), isoB = isolatedFiles(pos, me), nIso = isoA.filter(f => !isoB.includes(f));
  if (nIso.length && t === 'P') out.push({ w: 3, text: `leaves an isolated pawn on the ${FILES[nIso[0]]}-file` });
  return out.sort((a, b) => b.w - a.w);
}

/* ---------- opening ideas shown with book moves ---------- */
const OPENING_IDEAS = [
  ['Ruy Lopez', 'White pressures the knight that guards e5 and aims at long-term pressure on Black\'s center.'],
  ['Italian Game', 'Both sides develop quickly; White\'s bishop eyes f7 while Black fights for the center.'],
  ['Scotch Game', 'White opens the center at once with d4 to gain space and piece activity.'],
  ['Four Knights', 'A solid, symmetrical setup where both sides develop their knights and keep the center stable.'],
  ['Petrov', 'Black counterattacks e4 instead of defending e5, heading for a solid, symmetrical game.'],
  ['Philidor', 'Black supports e5 with d6, accepting a slightly passive but very sturdy position.'],
  ['King\'s Gambit', 'White offers a pawn for rapid development and control of the center.'],
  ['Vienna Game', 'White develops the queenside knight first and prepares the f4 break.'],
  ['Bishop\'s Opening', 'White develops the bishop early and keeps options open for d3 and Nf3.'],
  ['Najdorf', 'Black plays ...a6 to keep options open and prepare ...e5 or ...b5, in a sharp, flexible structure.'],
  ['Dragon', 'Black fianchettoes the bishop on the long diagonal; both sides usually attack on opposite wings.'],
  ['Sveshnikov', 'Black accepts a hole on d5 in return for active pieces and central pawn play.'],
  ['Sicilian', 'Black fights for the center asymmetrically, leading to unbalanced, double-edged play.'],
  ['French Defense', 'Black builds a solid pawn chain and challenges the center with ...d5; the light-squared bishop can become restricted.'],
  ['Caro-Kann', 'Black supports ...d5 with a pawn on c6, keeping a solid structure and a free light-squared bishop.'],
  ['Scandinavian', 'Black challenges e4 immediately with ...d5 and accepts early queen development.'],
  ['Alekhine', 'Black invites White\'s pawns forward and aims to attack them later.'],
  ['Pirc', 'Black lets White build a broad center and plans to undermine it with ...c5 or ...e5.'],
  ['Modern Defense', 'Black fianchettoes first and challenges the center from a distance.'],
  ['Queen\'s Gambit Accepted', 'Black takes the c-pawn; White develops quickly and usually regains it.'],
  ['Queen\'s Gambit Declined', 'Black holds the center with ...e6 and builds a solid, classical position.'],
  ['Queen\'s Gambit', 'White offers the c-pawn to deflect Black\'s center pawn and take control of the center.'],
  ['Semi-Slav', 'Black combines ...c6 and ...e6, building a sturdy but complex structure.'],
  ['Slav', 'Black supports d5 with ...c6 and keeps the light-squared bishop free.'],
  ['London System', 'White sets up a solid, easy-to-play structure with Bf4, e3 and c3.'],
  ['Colle', 'White builds a compact center with e3 and Bd3, preparing the e4 break.'],
  ['Trompowsky', 'White pins or harasses the knight early with Bg5 to unbalance the game.'],
  ['King\'s Indian', 'Black lets White take the center, then attacks it with ...e5 or ...c5 and goes for kingside play.'],
  ['Grünfeld', 'Black strikes at the center from the side with ...d5 and pressures d4.'],
  ['Nimzo-Indian', 'Black pins the c3-knight to control e4 and stop White building a big center.'],
  ['Queen\'s Indian', 'Black controls e4 with a fianchettoed bishop and keeps a flexible structure.'],
  ['Bogo-Indian', 'Black checks with the bishop to disturb White\'s development without giving up the bishop pair easily.'],
  ['Catalan', 'White\'s fianchettoed bishop on g2 puts long-term pressure on Black\'s queenside and center.'],
  ['Benoni', 'Black accepts a space disadvantage for active queenside play and the ...b5 and ...e5 breaks.'],
  ['Stonewall', 'Black builds a pawn wall on c6-d5-e6-f5, gaining kingside space at the cost of a weak e5-square.'],
  ['Dutch', 'Black fights for e4 with ...f5 and aims for kingside initiative.'],
  ['English', 'White controls d5 from the flank and keeps the pawn structure flexible.'],
  ['Réti', 'A hypermodern approach: White controls the center with pieces and flank pawns rather than occupying it.'],
  ['Bird', 'White controls e5 with f4 and aims for a kingside-oriented game.'],
  ['Polish', 'White grabs queenside space and develops the bishop to the long diagonal.'],
  ['Hungarian', 'White fianchettoes the king\'s bishop and keeps the center flexible.'],
  ['King\'s Knight', 'White develops with tempo against e5 and prepares to castle quickly.'],
  ['Open Game', 'Both sides claim a central pawn, which usually leads to open, tactical play.'],
  ['King\'s Pawn', 'White takes space in the center and opens lines for the queen and bishop.'],
  ['Queen\'s Pawn', 'White takes the center with the d-pawn, a more controlled start than 1.e4.'],
  ['Fried Liver', 'White sacrifices the knight on f7 to drag Black\'s king into the open; very dangerous in practice.'],
  ['Two Knights', 'Black counterattacks e4 instead of guarding f7, inviting sharp tactics such as Ng5.'],
  ['Evans Gambit', 'White gives the b-pawn to gain time for c3 and d4 and a fast attack on the center.'],
  ['Ponziani', 'White prepares d4 with c3, aiming for a big pawn center at the cost of some speed.'],
  ['Danish Gambit', 'White gives up two pawns for a huge lead in development and two bishops raking the board.'],
  ['Latvian Gambit', 'Black plays an aggressive but risky ...f5 counter-gambit, weakening the king.'],
  ['Elephant Gambit', 'Black strikes back with ...d5 at once, a speculative pawn sacrifice.'],
  ['Englund Gambit', 'Black gives a pawn with 1...e5 against 1.d4, hoping for traps more than sound compensation.'],
  ['Budapest', 'Black sacrifices the e-pawn temporarily to get quick piece play against White\'s center.'],
  ['Benko', 'Black gives a queenside pawn for open a- and b-files and long-term pressure.'],
  ['Blackmar-Diemer', 'White gambits a pawn to open the f-file and attack quickly.'],
  ['Smith-Morra', 'White gives a pawn against the Sicilian for fast development and open lines.'],
  ['Alapin', 'White prepares d4 with c3 so that a pawn can recapture and keep a full center.'],
  ['Rossolimo', 'White develops the bishop to b5 to fight for the d5 square without allowing Black\'s main Sicilian setups.'],
  ['Owen', 'Black fianchettoes the queen\'s bishop early to pressure e4 from a distance.'],
  ['St. George', 'Black plays an early ...a6 and ...b5, an offbeat hypermodern setup.'],
  ['Grob', 'White plays the risky g4, weakening the kingside for an early diagonal for the bishop.'],
  ['Nimzo-Larsen', 'White fianchettoes the queen\'s bishop at once to control the long diagonal.'],
  ['Zukertort', 'White starts with Nf3, keeping all central pawn options open.'],
  ['Jobava', 'White develops Nc3 and Bf4 early, aiming for quick, active piece play.'],
  ['Van Geet', 'White plays Nc3 first, an offbeat opening that often transposes to 1.e4 lines.'],
  ['Old Indian', 'Black keeps the bishop on e7 and plays ...d6 and ...e5, a solid but passive setup.'],
  ['Accelerated Dragon', 'Black fianchettoes quickly and keeps ...d5 in one move as an option.'],
  ['Rat Defense', 'Black waits with ...d6 and ...g6, inviting White to overextend.'],
];
function openingIdea(name) {
  if (!name) return '';
  let best = null;
  for (const [k, v] of OPENING_IDEAS) if (name.includes(k) && (!best || k.length > best[0].length)) best = [k, v];
  return best ? best[1] : '';
}

/* ---------- the explanation itself ----------
   c = { pl, cls, loss, pos, after, m, L0 (root lines, mover view), L1 (reply search), bestMove, bestSan, afterSc,
         evB, evA (white view), winBest, winAfter (mover %), winSecond, phase, opening, sac, prevRec, moved, isTop, reasons } */
function buildExplanation(c) {
  const { pl, cls, pos, after, m, L0, L1, bestMove } = c;
  const me = pl.color, opp = OPP(me), mover = colorName(me), other = colorName(opp), san = pl.san;
  const best = L0[0], pct = Math.round(c.loss * 100);
  const paras = [], lines = [];
  const safeCall = (fn, dflt) => { try { return fn(); } catch (e) { console.error(e); return dflt; } };
  const mergeCl = (tac, pos) => {
    const kinds = new Set(tac.map(x => x.kind));
    return tac.concat(pos.filter(x => x.kind !== 'weak' && !kinds.has(x.kind))).sort((a, b) => b.w - a.w);
  };
  const posCl = safeCall(() => positionalClauses(pos, m), []);
  const bestPosCl = bestMove ? safeCall(() => positionalClauses(pos, bestMove), []) : [];
  const clauses = joinClauses(mergeCl(describeMove(pos, m, san, c.prevRec), posCl).slice(0, 2).map(x => x.text));
  const bestClauses = bestMove ? joinClauses(mergeCl(describeMove(pos, bestMove, c.bestSan, c.prevRec), bestPosCl).slice(0, 2).map(x => x.text)) : '';
  const plan = cls !== 'best' && bestMove && !c.isTop ? safeCall(() => missedPlan(pos, m, bestMove, c.bestSan), null) : null;
  const whiteAfter = c.evA, assess = sc => (sc.mate != null && sc.mate !== 0 ? `${sc.mate > 0 ? 'White' : 'Black'} has a forced mate` : evalWords(scoreWin(sc)));

  // line shown for the played move: use the root line when the engine ranked it, else the reply search
  const playedRoot = L0.find(l => l.pv[0] === pl.uci);
  const replyPv = L1.lines && L1.lines[0] ? L1.lines[0].pv : [];
  const playedUcis = playedRoot ? playedRoot.pv : [pl.uci, ...replyPv];
  const playedMat = pvMaterial(pl.fenBefore, playedUcis);
  const bestUcis = best.pv, bestMat = pvMaterial(pl.fenBefore, bestUcis);
  const showPlies = mat => Math.min(10, Math.max(4, mat.last + 1));
  const playedLine = pvLine(pl.fenBefore, playedUcis, showPlies(playedMat));
  const bestLine = pvLine(pl.fenBefore, bestUcis, showPlies(bestMat));
  const bestEvWhite = me === 'w' ? best.score : flipScore(best.score);
  const reply = playedUcis[1] ? parseUci(after, playedUcis[1]) : null;
  const replySan = reply ? moveToSan(after, reply) : '';

  const addLines = () => {
    if (bestLine.text) lines.push({ label: c.isTop ? 'Engine line' : 'Best line', san: bestLine.text, ev: fmtEval(bestEvWhite) });
    if (!c.isTop && playedLine.text) lines.push({ label: `After ${san}`, san: playedLine.text, ev: fmtEval(whiteAfter) });
  };
  const prevBad = c.prevRec && BAD.includes(c.prevRec.cls);

  if (cls === 'book') {
    const idea = openingIdea(c.opening);
    const nexts = bookNextSan(pl.fenBefore).filter(s => s !== san.replace(/[+#]/g, ''));
    paras.push(`${san} is a book move${c.opening ? `, leading into the ${c.opening}` : ''}.${idea ? ' ' + idea : ''}`);
    if (nexts.length) paras.push(`Other moves that are also well-known theory here: ${nexts.slice(0, 3).join(', ')}.`);
    return { paras, lines, headline: '' };
  }
  if (cls === 'forced') {
    paras.push(inCheck(pos) ? `${san} is forced: ${mover}'s king is in check and this is the only legal way out.` : `${san} is the only legal move, so there was nothing to decide here.`);
    return { paras, lines, headline: '' };
  }

  if (cls === 'brilliant') {
    const kind = c.brilliantKind || 'recoup';
    const payoff = {
      mate: `but the engine line forces checkmate in ${c.afterSc.mate != null ? c.afterSc.mate : '?'}`,
      recoup: `but the engine line wins it back and ends up ${matPhrase(Math.max(1, c.pvDiff))} ahead in a better position`,
      kinghunt: `and drives ${other}'s king into the open with a series of checks`,
      attack: `and gets a forcing attack: the engine line keeps giving check while ${other} has to scramble`,
      defence: `leaving ${other} only one move that does not lose on the spot`,
      positional: `for lasting positional compensation that the engine rates far above any quieter move`,
      exchange: `for lasting positional compensation that the engine rates far above the alternatives`,
    }[kind];
    paras.push(`${san} is a brilliant move. ${mover} sacrifices ${matPhrase(c.sac)}, ${payoff}.${clauses ? ' The move ' + clauses + '.' : ''}`);
    paras.push(`After it the evaluation is ${fmtEval(whiteAfter)} (${assess(whiteAfter)}).${!c.isTop && L0[0] ? ` The engine’s first choice, ${altSan(c, 0)}, is about as strong (${fmtEval(me === 'w' ? L0[0].score : flipScore(L0[0].score))}).` : c.winSecond != null ? ` The next best move, ${altSan(c, 1)}, gives noticeably less (${fmtEval(me === 'w' ? L0[1].score : flipScore(L0[1].score))}).` : ''}`);
    if (c.drawNote) paras.push(c.drawNote.text);
    addLines();
    return { paras, lines, headline: '' };
  }

  if (cls === 'great') {
    const alt = L0[1];
    let why;
    if (alt && alt.score.mate != null && alt.score.mate < 0) why = `Every other reasonable move, such as ${altSan(c, 1)}, allows a forced checkmate in ${-alt.score.mate}.`;
    else if (alt) why = `The next best move, ${altSan(c, 1)}, would drop the evaluation to ${fmtEval(me === 'w' ? alt.score : flipScore(alt.score))}, which gives up about ${Math.round(c.winBest - c.winSecond)}% of ${mover}'s winning chances.`;
    else why = 'Alternatives are clearly worse.';
    paras.push(`${san} is a great move: it is the only move that keeps ${mover}'s position healthy.${clauses ? ' It ' + clauses + '.' : ''}`);
    paras.push(why);
    addLines();
    return { paras, lines, headline: '' };
  }

  if (cls === 'best' || cls === 'excellent' || cls === 'good') {
    const label = cls === 'best' ? 'the best move in the position' : cls === 'excellent' ? 'an excellent move, nearly as strong as the best' : 'a good move';
    let p1 = `${san} is ${label}.`;
    if (clauses) p1 += ` It ${clauses}.`;
    else {
      const tr = safeCall(() => strategicTrumps(after, me), []);
      if (tr.length) p1 += ` ${mover}'s long-term trumps here: ${joinClauses(tr.slice(0, 3))}.`;
      else if (c.phase === 'endgame') p1 += ' It keeps the endgame under control.';
    }
    paras.push(p1);
    const bits = [];
    if (prevBad) bits.push(`${other}'s previous move (${c.prevRec.san}) was ${{ inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder', miss: 'a miss' }[c.prevRec.cls]}, and this reply makes the most of it.`);
    if (cls === 'best' && playedMat.diff >= 1 && !san.endsWith('#') && !(c.prevRec && c.prevRec.cap && c.prevRec.to === m.to)) bits.push(`The engine line wins ${matPhrase(playedMat.diff)}.`);
    bits.push(`The position is now ${fmtEval(whiteAfter)}, ${assess(whiteAfter)}.`);
    paras.push(bits.join(' '));
    if (cls !== 'best' && c.bestSan && bestMove) {
      if (plan && c.loss >= 0.01) paras.push(plan.text);
      else {
        const w = bestClauses ? `, which ${bestClauses}` : '';
        paras.push(`${c.bestSan} was slightly more accurate${w}${pct >= 1 ? ` (about ${pct}% of winning chances difference)` : ', though the difference is negligible'}.`);
      }
    }
    if (c.drawNote) paras.push(c.drawNote.text);
    addLines();
    return { paras, lines, headline: '' };
  }

  /* inaccuracy / mistake / blunder / miss */
  const noun = { inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder', miss: 'a miss' }[cls];
  let p1 = `${san} is ${noun}: the evaluation goes from ${fmtEval(c.evB)} to ${fmtEval(whiteAfter)}${pct >= 1 ? `, costing about ${pct}% of ${mover}'s winning chances` : ` (the result is not in doubt, but ${c.bestSan || 'the engine’s move'} was clearly stronger)`}.`;
  if (cls === 'miss') p1 = `${other}'s last move (${c.prevRec ? c.prevRec.san : 'the previous move'}) was an error and ${mover} was clearly better, but ${san} lets the chance slip: ${fmtEval(c.evB)} became ${fmtEval(whiteAfter)}, about ${pct}% of winning chances lost.`;
  paras.push(p1);

  const why = [];
  const lossNet = Math.min(-playedMat.diff, bestMat.diff - playedMat.diff);   // material lost compared with the best line
  const sqOf = x => sqName(x.sq), pn = x => pname(x.piece);
  const thrMe = hangingPieces(pos, me), hangAfter = hangingPieces(after, me);
  const track = x => (x.sq === m.from ? m.to : x.sq);
  const ignored = thrMe.filter(x => hangAfter.some(y => y.sq === track(x) && y.piece === x.piece));
  const newly = hangAfter.filter(y => !thrMe.some(x => track(x) === y.sq && x.piece === y.piece));

  if (c.afterSc.mate != null && c.afterSc.mate < 0) {
    why.push(`It allows a forced checkmate in ${-c.afterSc.mate}: ${pvLine(pl.fenBefore, playedUcis, Math.min(9, 2 * -c.afterSc.mate + 2)).text}.`);
  } else if (reply && reply.cap && lossNet >= 1) {
    if (reply.to === m.to) why.push(`${other} simply takes the ${pname(reply.cap)} with ${replySan}${m.cap ? ', so the capture on ' + sqName(m.to) + ' does not pay off' : ''}: the ${pname(m.piece)} on ${sqName(m.to)} ${seeGain(after, m.to) > 0 ? 'is not safe there' : 'can be captured'}.`);
    else if (ignored.some(x => x.sq === reply.to)) why.push(`It ignores the threat against the ${pname(reply.cap)} on ${sqName(reply.to)}, and ${other} takes it with ${replySan}.`);
    else if (newly.some(y => y.sq === reply.to)) why.push(`It leaves the ${pname(reply.cap)} on ${sqName(reply.to)} without enough protection, and ${replySan} wins it.`);
    else why.push(`${other} answers ${replySan}, capturing the ${pname(reply.cap)} on ${sqName(reply.to)}.`);
    why.push(`The engine line (${playedLine.text}) costs ${mover} ${matPhrase(lossNet)} compared with the best line.`);
  } else if (lossNet >= 2) {
    why.push(`The engine line ${playedLine.text} costs ${mover} ${matPhrase(lossNet)} compared with the best line.`);
  }
  if (reply && why.length < 2 && !(c.afterSc.mate != null && c.afterSc.mate < 0)) {
    const rc = describeMove(after, reply, replySan).find(x => ['fork', 'pin', 'threat', 'mate', 'check'].includes(x.kind));
    if (rc && !(reply.cap && lossNet >= 1)) why.push(`${other}'s reply ${replySan} ${rc.text}.`);
  }
  if (best.score.mate != null && best.score.mate > 0 && !(c.afterSc.mate != null && c.afterSc.mate > 0) && !why.some(w => /misses a forced/.test(w)))
    why.push(`It misses a forced checkmate in ${best.score.mate}: ${bestLine.text}.`);
  else if (bestMat.diff - Math.max(0, playedMat.diff) >= 1 && bestMove && lossNet < 1 && why.length < 3) {
    why.push(`It misses a chance to win ${matPhrase(bestMat.diff - Math.max(0, playedMat.diff))}: ${bestLine.text}.`);
  }
  if (why.length < 2 && ignored.length && !(c.afterSc.mate != null && c.afterSc.mate < 0)) { const x = ignored.sort((a, b) => b.net - a.net)[0]; why.push(`It does not deal with the attack on the ${pn(x)} on ${sqOf(x)}.`); }
  if (why.length < 2) {
    const wk = weaknessClauses(pos, m, c.moved).concat(posCl.filter(x => x.kind === 'weak')).sort((a, b) => b.w - a.w);
    if (wk.length) why.push(`The move ${wk[0].text}.`);
  }
  const tactical = why.length > 0;
  if (!why.length) {
    why.push(reply
      ? `There is no immediate tactic, but ${other} ${(me === 'w' ? 100 - scoreWin(whiteAfter) : scoreWin(whiteAfter)) >= 56 ? 'gets a lasting edge' : 'improves'} with ${replySan}, and the position becomes ${assess(whiteAfter)}.`
      : `The position becomes ${assess(whiteAfter)} after this move.`);
  }
  paras.push(why.slice(0, 3).join(' '));
  if (c.drawNote) paras.push(c.drawNote.text);

  if (bestMove) {
    const what = bestClauses ? ` It ${bestClauses}.` : '';
    const keep = c.winBest >= 85 ? 'keeps a winning position' : c.winBest >= 62 ? 'keeps a clear advantage' : c.winBest >= 54 ? 'keeps a slight edge' : c.winBest >= 46 ? 'keeps the balance' : c.winBest >= 30 ? 'limits the damage to a small disadvantage' : 'puts up the toughest resistance';
    if (plan && !tactical && cls === 'inaccuracy') paras.push(`${plan.text} It ${keep} (${fmtEval(bestEvWhite)}).`);
    else paras.push(`${c.bestSan} was better.${what} It ${keep} (${fmtEval(bestEvWhite)}).`);
  }
  addLines();
  return { paras, lines, headline: '' };
}
function altSan(c, k) {
  const l = c.L0[k]; if (!l) return 'the alternative';
  const m = parseUci(parseFen(c.pl.fenBefore), l.pv[0]);
  return m ? moveToSan(parseFen(c.pl.fenBefore), m) : l.pv[0];
}

