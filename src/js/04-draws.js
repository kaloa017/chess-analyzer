/* Draw rules (FIDE Laws of Chess, art. 5, 9 and 9.6) and draw-related observations about a game.
   - threefold repetition (claimable) and fivefold repetition (automatic), using posKey() so en passant only counts
     when a capture is actually possible and castling rights are part of the position
   - 50-move rule (claimable at halfmove clock 100) and 75-move rule (automatic at 150; not if the last move mated)
   - stalemate, insufficient material / dead positions that can be recognised statically
   - perpetual check: one side checking on every move while positions repeat */

function insufficientMaterial(p) {
  const minors = { w: [], b: [] };
  for (let s = 0; s < 64; s++) {
    const c = p.b[s]; if (!c) continue;
    const t = c.toUpperCase();
    if (t === 'K') continue;
    if (t === 'P' || t === 'R' || t === 'Q') return false;
    minors[colorOf(c)].push({ t, sqColor: ((s >> 3) + (s & 7)) % 2 });
  }
  const all = minors.w.concat(minors.b);
  if (all.length <= 1) return true;                                              // K v K, K+minor v K
  if (all.every(x => x.t === 'B') && all.every(x => x.sqColor === all[0].sqColor)) return true;   // bishops all on one colour
  return false;
}

// Status of a single position. `rep` = how many times this position has occurred (including now).
function positionStatus(p, rep = 1) {
  const moves = legalMoves(p), check = inCheck(p);
  if (!moves.length) return check ? { over: 'checkmate' } : { over: 'stalemate', draw: true };
  if (insufficientMaterial(p)) return { over: 'insufficient', draw: true };
  if (rep >= 5) return { over: 'fivefold', draw: true };
  if (p.half >= 150) return { over: 'seventyfive', draw: true };
  const claim = rep >= 3 ? 'threefold' : p.half >= 100 ? 'fifty' : null;
  return { over: null, claim };
}

const DRAW_TEXT = {
  stalemate: 'stalemate: the side to move has no legal move but is not in check',
  insufficient: 'insufficient material: neither side can possibly deliver checkmate',
  fivefold: 'fivefold repetition, which ends the game automatically',
  seventyfive: 'the 75-move rule (75 moves by each side without a capture or pawn move), which ends the game automatically',
  threefold: 'threefold repetition, which either player may claim',
  fifty: 'the 50-move rule (50 moves by each side without a capture or pawn move), which either player may claim',
  perpetual: 'perpetual check',
  agreement: 'agreement',
};

/* Walk a parsed game once. Returns per-position info (index 0 = start) and a summary of how the game ended.
   positions[i] = { key, rep, half, status }  */
function gameDrawInfo(game) {
  const fens = [game.plies.length ? game.plies[0].fenBefore : game.startFen, ...game.plies.map(p => p.fenAfter)];
  const seen = new Map(), positions = [];
  fens.forEach((f, i) => {
    const p = parseFen(f), key = posKey(p);
    const rep = (seen.get(key) || 0) + 1; seen.set(key, rep);
    // repetition can only reach back to the last irreversible move: the halfmove clock bounds the window
    positions.push({ key, rep, half: p.half, status: i === fens.length - 1 || rep >= 3 || p.half >= 100 ? positionStatus(p, rep) : null });
  });
  const perpetual = perpetualCheck(game, positions);
  const end = gameEnd(game, positions, perpetual);
  return { positions, perpetual, end };
}

// One side gave check with every one of its last ≥3 moves and a position repeated during that run.
function perpetualCheck(game, positions) {
  const pl = game.plies, n = pl.length;
  for (const side of ['w', 'b']) {
    let checks = 0, first = n, repeated = false;
    for (let i = n - 1; i >= 0; i--) {
      if (pl[i].color !== side) continue;
      if (!/[+#]$/.test(pl[i].san) || pl[i].san.endsWith('#')) break;
      checks++; first = i;
    }
    if (checks < 3) continue;
    for (let i = first; i <= n; i++) if (positions[i].rep >= 2) { repeated = true; break; }
    if (repeated) return { side, from: first, checks };
  }
  return null;
}

function gameEnd(game, positions, perpetual) {
  const last = positions[positions.length - 1], st = last.status || {};
  const term = String(game.headers.Termination || '').toLowerCase(), res = game.result || game.headers.Result || '*';
  let reason = null, auto = false;
  if (st.over === 'checkmate') reason = 'checkmate';
  else if (st.over) { reason = st.over; auto = true; }
  else if (res === '1/2-1/2') {
    if (perpetual) reason = 'perpetual';
    else if (st.claim) reason = st.claim;
    else if (/repetition/.test(term)) reason = 'threefold';
    else if (/50|fifty/.test(term)) reason = 'fifty';
    else if (/timeout vs insufficient|time.*insufficient|time forfeit|timeout/.test(term)) reason = 'timeout-insufficient';   // before /insufficient/
    else if (/insufficient/.test(term)) reason = 'insufficient';
    else if (/stalemate/.test(term)) reason = 'stalemate';
    else reason = 'agreement';
  } else if (/time/.test(term)) reason = 'time';
  else if (/resign/.test(term)) reason = 'resignation';
  else if (/abandon/.test(term)) reason = 'abandoned';
  else if (res === '1-0' || res === '0-1') reason = 'resignation';
  return { reason, auto, result: res, claimable: st.claim || null, perpetualBy: perpetual ? perpetual.side : null };
}

function drawEndText(end) {
  if (!end || !end.reason) return '';
  const r = end.reason;
  if (r === 'checkmate') return 'The game ended in checkmate.';
  if (r === 'time') return `The game was decided on time (${end.result}).`;
  if (r === 'resignation') return `The game ended by resignation (${end.result}).`;
  if (r === 'abandoned') return `The game was abandoned (${end.result}).`;
  if (r === 'timeout-insufficient') return 'Drawn: a player ran out of time, but the opponent had insufficient material to win.';
  if (r === 'perpetual') return `Drawn by perpetual check: ${colorName(end.perpetualBy)} kept checking and the position repeated.`;
  if (r === 'agreement') return end.claimable ? `Drawn: the final position allowed a claim by ${DRAW_TEXT[end.claimable]}.` : 'The players agreed to a draw.';
  const txt = DRAW_TEXT[r];
  if (end.result !== '1/2-1/2' && (r === 'threefold' || r === 'fifty')) return `A draw could have been claimed by ${txt}, but the game continued to a decision.`;
  return `Drawn by ${txt}.`;
}

/* Legal moves that draw on the spot: stalemate, insufficient material, or a third repetition (claimable).
   `counts` = Map(posKey -> occurrences so far). */
function drawingMoves(p, counts) {
  const out = [], canRepeat = [...counts.values()].some(v => v >= 2);
  const nullP = clonePos(p); nullP.turn = OPP(p.turn); nullP.ep = -1;
  const oppFew = !inCheck(nullP, p.turn) && legalMoves(nullP).length <= 8;     // stalemate tricks need a nearly immobile opponent
  const lowMat = p.b.filter(c => c && 'PpRrQq'.includes(c)).length <= 1;
  if (!canRepeat && !oppFew && !lowMat) return out;
  for (const m of legalMoves(p)) {
    const q = clonePos(p); makeMove(q, m);
    let kind = null;
    if (canRepeat && (counts.get(posKey(q)) || 0) + 1 >= 3) kind = 'threefold';
    else if ((oppFew || m.cap) && !inCheck(q) && !legalMoves(q).length) kind = 'stalemate';
    else if (lowMat && m.cap && insufficientMaterial(q)) kind = 'insufficient';
    if (kind) out.push({ m, kind });
  }
  return out;
}

// Does an engine line repeat a position (from the game history or within the line)? Used to explain 0.00 lines.
function pvRepeats(fen, ucis, historyKeys, maxPlies = 12) {
  const p = parseFen(fen), seen = new Map();
  for (const k of historyKeys) seen.set(k, (seen.get(k) || 0) + 1);
  const k0 = posKey(p); seen.set(k0, (seen.get(k0) || 0) + 1);
  let checksBy = { w: 0, b: 0 }, moves = { w: 0, b: 0 };
  for (let i = 0; i < Math.min(ucis.length, maxPlies); i++) {
    const m = parseUci(p, ucis[i]); if (!m) break;
    const side = p.turn; makeMove(p, m); moves[side]++;
    if (inCheck(p)) checksBy[side]++;
    const k = posKey(p), n = (seen.get(k) || 0) + 1; seen.set(k, n);
    if (n >= 2) {
      const perp = ['w', 'b'].find(s => moves[s] >= 2 && checksBy[s] === moves[s]) || null;
      return { ply: i, perpetualBy: perp };
    }
  }
  return null;
}

/* Draw observations for the move at index i (mover's view). sc = { winBest, winAfter, bestScore } with the mover's
   win% values. Returns { kind, text } or null. */
function drawNote(game, info, i, ev, sc) {
  const pl = game.plies[i], me = pl.color, mover = colorName(me);
  const pos = parseFen(pl.fenBefore), after = info.positions[i + 1], start = Math.max(0, i - pos.half);
  const counts = new Map();
  for (let k = start; k <= i; k++) counts.set(info.positions[k].key, (counts.get(info.positions[k].key) || 0) + 1);
  const st = after.status;
  if (st && st.over === 'stalemate') return { kind: 'stalemate', text: `${pl.san} stalemates the opponent, so the game is drawn immediately.` };
  if (st && st.over === 'insufficient') return { kind: 'insufficient', text: `After ${pl.san} neither side has enough material to checkmate: the game is a draw.` };
  if (st && st.over === 'fivefold') return { kind: 'fivefold', text: 'This position has now occurred five times, so the game is drawn automatically (fivefold repetition).' };
  if (st && st.over === 'seventyfive') return { kind: 'seventyfive', text: 'Seventy-five moves by each side without a capture or pawn move: the game is drawn automatically.' };
  const playedDraw = after.rep >= 3 ? { kind: 'threefold' } : null;
  if (playedDraw)
    return { kind: 'threefold', text: `${pl.san} repeats the position for the third time, so a draw can be claimed (threefold repetition).${sc.winBest >= 60 ? ` ${mover} was better here and could have played for more.` : ''}` };
  if (st && st.claim === 'fifty' && info.positions[i].half < 100)
    return { kind: 'fifty', text: 'Fifty moves by each side have now passed without a capture or pawn move: either player may claim a draw (50-move rule).' };
  // missed / avoided draws: a drawing move was available and the move played made things clearly worse
  const lost = sc.winBest - sc.winAfter;
  const draws = lost >= 5 && sc.winAfter < 45 ? drawingMoves(pos, counts) : [];
  const drawMove = draws.find(d => d.kind === 'threefold') || draws[0];
  const keys = () => { const a = []; for (let k = start; k <= i; k++) a.push(info.positions[k].key); return a; };
  if (!playedDraw && lost >= 5 && sc.winAfter < 45) {
    let dm = drawMove, how = dm ? (dm.kind === 'threefold' ? 'a threefold repetition' : dm.kind === 'stalemate' ? 'stalemate' : 'trading into a dead position') : null;
    if (!dm && sc.bestScore && sc.bestScore.cp === 0 && sc.bestScore.mate == null && ev && ev.lines[0]) {
      const rep = pvRepeats(pl.fenBefore, ev.lines[0].pv, keys());
      if (rep) { how = rep.perpetualBy === me ? 'perpetual check' : 'a repetition'; dm = { m: parseUci(pos, ev.lines[0].pv[0]) }; }
    }
    if (dm && dm.m) {
      const dSan = moveToSan(pos, dm.m);
      if (sc.winAfter < 30) return { kind: 'missedDraw', text: `Missed draw: ${dSan} would have secured a draw by ${how}. After ${pl.san} ${mover} is in serious trouble.` };
      return { kind: 'avoidedDraw', text: `${mover} avoids a draw that was available with ${dSan} (${how}), and the position gets worse instead of better.` };
    }
  }
  // the engine's best play is a forced draw (0.00 with a repeating line) and the player found it
  if (sc.isTop && sc.bestScore && sc.bestScore.cp === 0 && sc.bestScore.mate == null && ev && ev.lines[0] && ev.lines[0].pv.length >= 2) {
    const rep = pvRepeats(pl.fenBefore, ev.lines[0].pv, keys());
    if (rep) return { kind: 'forcedDraw', text: rep.perpetualBy === me ? `${pl.san} starts a perpetual check: ${mover} can force a draw by checking forever.`
      : rep.perpetualBy ? `The position is a forced draw: ${colorName(rep.perpetualBy)} can give perpetual check.` : 'With best play the position is a forced draw by repetition.' };
  }
  return null;
}
