/* Positional understanding: static features of a position and how a move changes them.
   Everything is computed from the concrete position so the text can name the actual pieces and squares. */

const PAWN_OF = c => (c === 'w' ? 'P' : 'p');
const sqColor = s => ((s >> 3) + (s & 7)) % 2;          // 0 = dark, 1 = light
const colorWord = s => (sqColor(s) ? 'light' : 'dark');
function pawnAttackSet(p, c) {
  const out = new Set(), pc = PAWN_OF(c), dr = c === 'w' ? 1 : -1;
  for (let s = 0; s < 64; s++) if (p.b[s] === pc) {
    const r = (s >> 3) + dr, f = s & 7;
    if (r < 0 || r > 7) continue;
    if (f > 0) out.add(r * 8 + f - 1);
    if (f < 7) out.add(r * 8 + f + 1);
  }
  return out;
}
// does a pawn of colour c attack sq? (the same as pawnAttackSet(p, c).has(sq), without building the whole set; 3.18.6)
function pawnAttacks(p, sq, c) {
  const pc = PAWN_OF(c), r = (sq >> 3) - (c === 'w' ? 1 : -1), f = sq & 7;
  if (r < 0 || r > 7) return false;
  return (f > 0 && p.b[r * 8 + f - 1] === pc) || (f < 7 && p.b[r * 8 + f + 1] === pc);
}
// Could a pawn of colour c ever attack sq (a c-pawn on an adjacent file that can still advance to it)?
function pawnCanReach(p, sq, c) {
  const f = sq & 7, r = sq >> 3, pc = PAWN_OF(c);
  for (const nf of [f - 1, f + 1]) {
    if (nf < 0 || nf > 7) continue;
    for (let nr = 0; nr < 8; nr++) if (p.b[nr * 8 + nf] === pc && (c === 'w' ? nr < r : nr > r)) return true;
  }
  return false;
}
// A square in the opponent's half, protected by our pawn, that no enemy pawn can ever attack.
function isOutpost(p, sq, c) {
  const rr = relRank(sq, c);
  if (rr < 3 || rr > 5) return false;
  return pawnAttacks(p, sq, c) && !pawnCanReach(p, sq, OPP(c));
}
// A hole: a square on our 3rd/4th rank (centre or near our king) that our pawns can no longer cover.
function holesOf(p, c) {
  const out = [], k = kingSq(p, c), kf = k & 7;
  for (let s = 0; s < 64; s++) {
    const rr = relRank(s, c), f = s & 7;
    if (rr < 2 || rr > 3) continue;
    const key = (f >= 2 && f <= 5) || (Math.abs(f - kf) <= 1 && relRank(k, c) <= 1);
    if (!key || p.b[s] === PAWN_OF(c)) continue;
    if (!pawnCanReach(p, s, c)) out.push(s);
  }
  return out;
}
// Safe mobility: squares a piece attacks that are not occupied by own pieces and not covered by enemy pawns.
function mobility(p, s, enemyPawnAtt) {
  const pc = p.b[s]; if (!pc) return 0;
  const c = colorOf(pc), epa = enemyPawnAtt || pawnAttackSet(p, OPP(c));
  let n = 0;
  for (const q of attackSquares(p, s)) if ((!p.b[q] || colorOf(p.b[q]) !== c) && (pc.toUpperCase() === 'P' || !epa.has(q))) n++;
  return n;
}
function pieceList(p, c, types = 'NBRQ') {
  const out = [];
  for (let s = 0; s < 64; s++) { const pc = p.b[s]; if (pc && colorOf(pc) === c && types.includes(pc.toUpperCase())) out.push(s); }
  return out;
}
function totalMobility(p, c) { const epa = pawnAttackSet(p, OPP(c)); return pieceList(p, c).reduce((a, s) => a + mobility(p, s, epa), 0); }
// bishop quality: own pawns fixed on the bishop's colour make it "bad"
function bishopQuality(p, s) {
  const c = colorOf(p.b[s]), col = sqColor(s), pc = PAWN_OF(c), dr = c === 'w' ? 8 : -8;
  let same = 0, blocked = 0;
  for (let q = 0; q < 64; q++) if (p.b[q] === pc && sqColor(q) === col) {
    same++;
    const f = q & 7, ahead = q + dr;
    if (ahead >= 0 && ahead < 64 && p.b[ahead] && f >= 2 && f <= 5) blocked++;
  }
  const mob = mobility(p, s);
  if (same >= 4 && blocked >= 2 && mob <= 4) return { kind: 'bad', same, blocked, mob };
  if (same <= 2 && mob >= 6) return { kind: 'good', same, blocked, mob };
  return { kind: 'normal', same, blocked, mob };
}
const fileOpenness = (p, f, c) => (pawnsOnFile(p, 'w', f) + pawnsOnFile(p, 'b', f) === 0 ? 'open' : !pawnsOnFile(p, c, f) ? 'semi-open' : 'closed');
function rooksConnected(p, c) {
  const rs = pieceList(p, c, 'R'); if (rs.length < 2) return false;
  const [a, b] = rs;
  if ((a >> 3) === (b >> 3)) { for (let s = Math.min(a, b) + 1; s < Math.max(a, b); s++) if (p.b[s]) return false; return true; }
  if ((a & 7) === (b & 7)) { for (let s = Math.min(a, b) + 8; s < Math.max(a, b); s += 8) if (p.b[s]) return false; return true; }
  return false;
}
function pawnWeaknesses(p, c) {
  const pc = PAWN_OF(c), out = [], enemyAtt = pawnAttackSet(p, OPP(c)), dr = c === 'w' ? 8 : -8;
  const iso = new Set(isolatedFiles(p, c));
  for (let s = 0; s < 64; s++) {
    if (p.b[s] !== pc) continue;
    const f = s & 7, rr = relRank(s, c);
    if (iso.has(f)) { out.push({ sq: s, kind: 'isolated' }); continue; }
    if (pawnsOnFile(p, c, f) >= 2) { out.push({ sq: s, kind: 'doubled' }); continue; }
    // backward: no friendly pawn beside or behind it on adjacent files, and its stop square is covered by an enemy pawn
    let support = false;
    for (const nf of [f - 1, f + 1]) {
      if (nf < 0 || nf > 7) continue;
      for (let q = nf; q < 64; q += 8) if (p.b[q] === pc && relRank(q, c) <= rr) support = true;
    }
    const stop = s + dr;
    if (!support && stop >= 0 && stop < 64 && enemyAtt.has(stop)) out.push({ sq: s, kind: 'backward' });
  }
  return out;
}
// space: squares in the centre files behind our own pawn chain on the opponent's side of our 4th rank
function spaceCount(p, c) {
  const pc = PAWN_OF(c), enemyAtt = pawnAttackSet(p, OPP(c));
  let n = 0;
  for (let f = 2; f <= 5; f++) {
    let front = -1;
    for (let s = f; s < 64; s += 8) if (p.b[s] === pc) front = Math.max(front, relRank(s, c));
    for (let rr = 2; rr < front; rr++) { const s = (c === 'w' ? rr : 7 - rr) * 8 + f; if (!enemyAtt.has(s) && p.b[s] !== pc) n++; }
  }
  return n;
}
function kingShield(p, c) {
  const k = kingSq(p, c), kf = k & 7, pc = PAWN_OF(c), dr = c === 'w' ? 8 : -8;
  let n = 0;
  for (let df = -1; df <= 1; df++) {
    const f = kf + df; if (f < 0 || f > 7) continue;
    for (let i = 1; i <= 2; i++) { const s = k + dr * i + df; if (s >= 0 && s < 64 && (s & 7) === f && p.b[s] === pc) { n++; break; } }
  }
  return n;
}
function backRankWeak(p, c) {
  const k = kingSq(p, c); if (relRank(k, c) !== 0) return false;
  const dr = c === 'w' ? 8 : -8, kf = k & 7;
  for (let df = -1; df <= 1; df++) {
    const f = kf + df; if (f < 0 || f > 7) continue;
    const s = k + dr + df, side = k + df;
    if (!p.b[s] || colorOf(p.b[s]) !== c) { if (df === 0 || !p.b[side] || !attacked(p, s, OPP(c))) return false; }
  }
  return true;
}
const sqLabel = (p, s) => `${pname(p.b[s])} on ${sqName(s)}`;
const pawnBreakTargets = (p, m, c) => {   // enemy pawns the moved pawn now attacks (a pawn lever)
  if (m.piece.toUpperCase() !== 'P') return [];
  const after = clonePos(p); makeMove(after, m);
  return attackSquares(after, m.to).filter(s => after.b[s] === PAWN_OF(OPP(c)));
};

/* Positional effects of a move, strongest first: [{w, text, kind, plan}] where `plan` marks long-term strategic ideas
   (used by missed-plan detection). Negative effects (weaknesses created) have kind 'weak'. */
function positionalClauses(pos, m) {
  const me = pos.turn, opp = OPP(me), t = m.piece.toUpperCase(), out = [];
  const after = clonePos(pos); makeMove(after, m);
  const add = (w, text, kind, plan) => out.push({ w, text, kind, plan: plan || null });
  const phase = phaseOf(pos);
  const oppAttB = pawnAttackSet(pos, opp);
  const safeTo = seeGain(after, m.to) === 0;

  // outposts
  if ((t === 'N' || t === 'B') && isOutpost(after, m.to, me) && safeTo) {
    const sup = [m.to + (me === 'w' ? -7 : 7), m.to + (me === 'w' ? -9 : 9)].filter(s => s >= 0 && s < 64 && Math.abs((s & 7) - (m.to & 7)) === 1 && after.b[s] === PAWN_OF(me));
    add(t === 'N' ? 6 : 4, `plants the ${pname(m.piece)} on the outpost ${sqName(m.to)}: it is protected by the pawn on ${sqName(sup[0])} and no ${colorName(opp).toLowerCase()} pawn can ever chase it away`, 'outpost', 'outpost');
  }
  // exchanging the opponent's best piece / bad bishop trades
  if (m.cap && m.cap.toUpperCase() !== 'P') {
    const capSq = m.to;
    if ((m.cap.toUpperCase() === 'N' || m.cap.toUpperCase() === 'B') && isOutpost(pos, capSq, opp)) add(5, `removes ${colorName(opp)}'s strong ${pname(m.cap)} from the outpost on ${sqName(capSq)}`, 'exchange', 'exchange');
    else if (m.cap.toUpperCase() === 'B' && bishopQuality(pos, capSq).kind === 'good' && t !== 'B') add(4, `takes off ${colorName(opp)}'s active ${colorWord(capSq)}-squared bishop`, 'exchange', 'exchange');
    if (t === 'B' && bishopQuality(pos, m.from).kind === 'bad') add(4, `trades off its own bad bishop, which was hemmed in by pawns on ${colorWord(m.from)} squares`, 'exchange', 'exchange');
    const bpB = pieceList(pos, opp, 'B'), bpA = pieceList(after, opp, 'B'), mine = pieceList(after, me, 'B');
    if (bpB.length === 2 && bpA.length === 1 && mine.length === 2 && t !== 'B') add(3, `wins the bishop pair, which tends to grow stronger as the position opens up`, 'bishops');
  }
  // rook activity
  if (t === 'R') {
    const f = m.to & 7, open = fileOpenness(after, f, me);
    if ((m.from & 7) !== f && open !== 'closed') add(4, `puts the rook on the ${open} ${FILES[f]}-file${open === 'semi-open' && pawnsOnFile(after, opp, f) ? `, pressing against the pawn on ${sqName(after.b.findIndex((c, s) => (s & 7) === f && c === PAWN_OF(opp)))}` : ''}`, 'file', 'rook');
    const mb = mobility(pos, m.from), ma = mobility(after, m.to);
    if (mb <= 4 && ma >= mb + 4 && !out.some(x => x.kind === 'file')) add(4, `activates the rook: on ${sqName(m.from)} it had ${mb} safe square${mb === 1 ? '' : 's'}, on ${sqName(m.to)} it has ${ma}`, 'rook', 'rook');
    if (pieceList(after, me, 'R').length === 2 && pieceList(after, me, 'R').every(s => (s & 7) === f) && fileOpenness(after, f, me) !== 'closed') add(4, `doubles the rooks on the ${FILES[f]}-file`, 'file', 'rook');
  }
  if (!rooksConnected(pos, me) && rooksConnected(after, me) && t !== 'R' && phase !== 'endgame') add(2, 'connects the rooks', 'connect');
  // improving the worst-placed piece
  if ('NBRQ'.includes(t) && !m.cap) {
    const epa = oppAttB, mine = pieceList(pos, me).map(s => ({ s, mob: mobility(pos, s, epa) })).sort((a, b) => a.mob - b.mob);
    const worst = mine[0], ma = mobility(after, m.to);
    if (worst && worst.s === m.from && worst.mob <= 2 && ma >= worst.mob + 3 && !out.some(x => x.kind === 'rook'))
      add(4, `improves its worst piece: the ${pname(m.piece)} on ${sqName(m.from)} had only ${worst.mob} safe square${worst.mob === 1 ? '' : 's'}, on ${sqName(m.to)} it has ${ma}`, 'improve', 'improve');
  }
  // restricting the opponent
  const oppPieces = pieceList(pos, opp);
  const tamed = oppPieces.map(s => ({ s, b: mobility(pos, s), a: after.b[s] === pos.b[s] ? mobility(after, s) : null }))
    .filter(x => x.a !== null && x.b >= 3 && x.a <= 1 && pos.b[x.s].toUpperCase() !== 'Q').sort((a, b) => b.b - a.b);
  if (tamed.length) add(4, `takes squares away from the ${sqLabel(pos, tamed[0].s)}, which now has ${tamed[0].a ? 'just one safe square' : 'no safe squares at all'}`, 'restrict');
  else {
    const mb = totalMobility(pos, opp), ma = totalMobility(after, opp);
    if (mb - ma >= 7 && !m.cap) add(3, `restricts ${colorName(opp)}'s pieces (their safe moves drop from ${mb} to ${ma})`, 'restrict');
  }
  // prophylaxis: taking away an outpost from the opponent / making luft
  const oppOutB = [], oppOutA = new Set();
  for (let s = 0; s < 64; s++) { if (isOutpost(pos, s, opp)) oppOutB.push(s); if (isOutpost(after, s, opp)) oppOutA.add(s); }
  const denied = oppOutB.filter(s => !oppOutA.has(s) && relRank(s, me) >= 2 && relRank(s, me) <= 4);
  if (denied.length && t === 'P') add(4, `prophylaxis: takes the ${sqName(denied[0])}-square away from ${colorName(opp)}'s pieces before they can settle there`, 'prophylaxis');
  if (t === 'P' && backRankWeak(pos, me) && !backRankWeak(after, me) && phase !== 'opening') add(4, 'makes luft for the king, removing any back-rank mate ideas', 'prophylaxis');
  // pawn play: breaks, space, passed pawns, structure
  if (t === 'P') {
    const levers = pawnBreakTargets(pos, m, me);
    if (levers.length && !m.cap) add(5, `is a pawn break, striking at the pawn on ${sqName(levers[0])} to open lines`, 'break', 'break');
    const sb = spaceCount(pos, me), sa = spaceCount(after, me);
    if (sa - sb >= 2 && phase !== 'endgame') add(3, `gains space in the centre (more room behind the pawns for ${colorName(me)}'s pieces)`, 'space');
    const ownWeakB = pawnWeaknesses(pos, me), ownWeakA = pawnWeaknesses(after, me);
    const newBack = ownWeakA.filter(x => x.kind === 'backward' && !ownWeakB.some(y => y.kind === 'backward' && y.sq === x.sq));
    if (newBack.length) add(3, `leaves the pawn on ${sqName(newBack[0].sq)} backward: it can no longer be supported by a pawn and its advance square is controlled by ${colorName(opp)}`, 'weak');
    const hb = new Set(holesOf(pos, me)), newHoles = holesOf(after, me).filter(s => !hb.has(s) && !after.b[s]);
    const reachable = newHoles.filter(s => pieceList(after, opp, 'N').length || pieceList(after, opp, 'B').some(b => sqColor(b) === sqColor(s)));
    if (reachable.length && phase !== 'endgame') add(3, `gives up control of ${sqName(reachable[0])} for good: no ${colorName(me).toLowerCase()} pawn can ever cover it again, so it can become a strong square for ${colorName(opp)}`, 'weak');
  }
  // structural damage to the opponent through captures
  if (m.cap) {
    const wb = pawnWeaknesses(pos, opp), wa = pawnWeaknesses(after, opp);
    const fresh = wa.filter(x => !wb.some(y => y.sq === x.sq && y.kind === x.kind));
    const iso = fresh.find(x => x.kind === 'isolated'), dbl = fresh.find(x => x.kind === 'doubled');
    if (iso) add(3, `leaves ${colorName(opp)} with an isolated pawn on ${sqName(iso.sq)}`, 'structure');
    else if (dbl && m.cap.toUpperCase() !== 'P') add(3, `forces doubled pawns on the ${FILES[dbl.sq & 7]}-file after the recapture`, 'structure');
  }
  // attacking a weak pawn
  if ('NBRQ'.includes(t)) {
    const weak = pawnWeaknesses(after, opp).filter(x => attackSquares(after, m.to).includes(x.sq) && !attackSquares(pos, m.from).includes(x.sq));
    if (weak.length && safeTo) add(4, `targets the ${weak[0].kind} pawn on ${sqName(weak[0].sq)}`, 'target', 'target');
  }
  // endgame king
  if (t === 'K' && phase === 'endgame' && !m.flag) {
    const kOpp = kingSq(after, opp), dist = (a, b) => Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7)));
    const passers = []; for (let s = 0; s < 64; s++) if (after.b[s] && after.b[s].toUpperCase() === 'P' && isPassed(after, s, colorOf(after.b[s]))) passers.push(s);
    const near = passers.filter(s => dist(m.to, s) < dist(m.from, s));
    if (near.length) add(4, `activates the king toward the passed pawn on ${sqName(near[0])}${colorOf(after.b[near[0]]) === me ? ' to escort it' : ' to stop it'}`, 'king');
    else if (dist(m.to, kOpp) < dist(m.from, kOpp) && dist(m.to, kOpp) === 2) add(3, 'takes the opposition, pushing the enemy king back', 'king');
  }
  return out.sort((a, b) => b.w - a.w);
}

// Long-term trumps of each side in a position (for summaries)
function strategicTrumps(p, c) {
  const opp = OPP(c), out = [];
  if (pieceList(p, c, 'B').length === 2 && pieceList(p, opp, 'B').length < 2) out.push('the bishop pair');
  for (const s of pieceList(p, c, 'N')) if (isOutpost(p, s, c)) { out.push(`a knight on the outpost ${sqName(s)}`); break; }
  const passed = []; for (let s = 0; s < 64; s++) if (p.b[s] === PAWN_OF(c) && isPassed(p, s, c) && relRank(s, c) >= 3) passed.push(s);
  if (passed.length) out.push(`a passed pawn on ${sqName(passed.sort((a, b) => relRank(b, c) - relRank(a, c))[0])}`);
  const ow = pawnWeaknesses(p, opp).filter(x => x.kind !== 'doubled');
  if (ow.length) out.push(`${colorName(opp)}'s ${ow[0].kind} pawn on ${sqName(ow[0].sq)}`);
  for (const s of pieceList(p, opp, 'B')) if (bishopQuality(p, s).kind === 'bad') { out.push(`${colorName(opp)}'s bad bishop on ${sqName(s)}`); break; }
  if (spaceCount(p, c) - spaceCount(p, opp) >= 4) out.push('more space');
  if (phaseOf(p) !== 'endgame' && kingShield(p, opp) <= 1 && kingShield(p, c) >= 2 && nonPawnMat(p) >= 20) out.push(`the safer king`);
  return out;
}

/* Missed plan: the engine's move pursued a strategic idea that the played move did not. */
function missedPlan(pos, played, best, bestSan) {
  if (!best) return null;
  const bp = positionalClauses(pos, best).filter(x => x.plan), pp = positionalClauses(pos, played);
  const pkinds = new Set(pp.filter(x => x.plan).map(x => x.plan));
  const cand = bp.find(x => !pkinds.has(x.plan));
  if (!cand) return null;
  const name = { break: 'a pawn break', outpost: 'an outpost', rook: 'rook activation', exchange: 'a favourable exchange', target: 'pressure on a weak pawn', improve: 'improving the worst piece' }[cand.plan];
  return { plan: cand.plan, text: `Missed plan (${name}): ${bestSan} ${cand.text}.` };
}
