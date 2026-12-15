/* Minimal chess rules: FEN, legal moves, SAN, make/undo, perft */
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = 'abcdefgh';
const sqName = s => FILES[s & 7] + ((s >> 3) + 1);
const sqFrom = n => FILES.indexOf(n[0]) + 8 * (n[1] - 1);
const isWhite = p => p >= 'A' && p <= 'Z';
const colorOf = p => (isWhite(p) ? 'w' : 'b');
const KN = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
const KG = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
const DIAG = [[1,1],[1,-1],[-1,1],[-1,-1]];
const ORTH = [[1,0],[-1,0],[0,1],[0,-1]];

function parseFen(fen) {
  const [pl, tn, ca = '-', ep, hm, fm] = fen.trim().split(/\s+/);
  const b = new Array(64).fill('');
  pl.split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') f += +ch;
      else b[(7 - i) * 8 + f++] = ch;
    }
  });
  return { b, turn: tn || 'w', castle: { K: ca.includes('K'), Q: ca.includes('Q'), k: ca.includes('k'), q: ca.includes('q') },
    ep: ep && ep !== '-' ? sqFrom(ep) : -1, half: +hm || 0, full: +fm || 1 };
}
function toFen(p, short) {
  let s = '';
  for (let r = 7; r >= 0; r--) {
    let e = 0;
    for (let f = 0; f < 8; f++) {
      const c = p.b[r * 8 + f];
      if (!c) e++; else { if (e) { s += e; e = 0; } s += c; }
    }
    if (e) s += e;
    if (r) s += '/';
  }
  const c = (p.castle.K ? 'K' : '') + (p.castle.Q ? 'Q' : '') + (p.castle.k ? 'k' : '') + (p.castle.q ? 'q' : '') || '-';
  const base = `${s} ${p.turn} ${c} ${p.ep >= 0 ? sqName(p.ep) : '-'}`;
  return short ? base : `${base} ${p.half} ${p.full}`;
}
/* Position identity for repetition/transpositions (FIDE 9.2): en passant counts only if a pawn could actually capture. */
function epCapturable(p) {
  if (p.ep < 0) return false;
  const pc = p.turn === 'w' ? 'P' : 'p', r = p.turn === 'w' ? -8 : 8, f = p.ep & 7;
  return (f > 0 && p.b[p.ep + r - 1] === pc) || (f < 7 && p.b[p.ep + r + 1] === pc);
}
function posKey(p) {
  if (typeof p === 'string') p = parseFen(p);
  const ep = p.ep;
  if (!epCapturable(p)) p.ep = -1;
  const k = toFen(p, true);
  p.ep = ep;
  return k;
}
/* Apply a UCI move without legality checking (trusted input, e.g. the opening book). */
function applyUciFast(p, uci) {
  const from = sqFrom(uci.slice(0, 2)), to = sqFrom(uci.slice(2, 4)), piece = p.b[from], t = piece.toUpperCase();
  let flag = '', cap = p.b[to];
  if (t === 'K' && Math.abs((to & 7) - (from & 7)) === 2) flag = (to & 7) === 6 ? 'k' : 'q';
  else if (t === 'P' && Math.abs(to - from) === 16) flag = 'd';
  else if (t === 'P' && !cap && (to & 7) !== (from & 7)) { flag = 'e'; cap = p.turn === 'w' ? 'p' : 'P'; }
  const m = { from, to, piece, cap, promo: uci[4] || '', flag };
  makeMove(p, m);
  return m;
}
const clonePos = p => ({ b: p.b.slice(), turn: p.turn, castle: { ...p.castle }, ep: p.ep, half: p.half, full: p.full });

function attacked(p, sq, by) {
  const r = sq >> 3, f = sq & 7, b = p.b;
  const pc = by === 'w' ? 'P' : 'p';
  const pr = by === 'w' ? r - 1 : r + 1;
  if (pr >= 0 && pr < 8) for (const df of [-1, 1]) if (f + df >= 0 && f + df < 8 && b[pr * 8 + f + df] === pc) return true;
  const kn = by === 'w' ? 'N' : 'n', kg = by === 'w' ? 'K' : 'k';
  for (const [df, dr] of KN) { const nf = f + df, nr = r + dr; if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && b[nr * 8 + nf] === kn) return true; }
  for (const [df, dr] of KG) { const nf = f + df, nr = r + dr; if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && b[nr * 8 + nf] === kg) return true; }
  const sl = (dirs, a, q) => {
    for (const [df, dr] of dirs) {
      let nf = f + df, nr = r + dr;
      while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
        const c = b[nr * 8 + nf];
        if (c) { if (c === a || c === q) return true; break; }
        nf += df; nr += dr;
      }
    }
    return false;
  };
  return sl(DIAG, by === 'w' ? 'B' : 'b', by === 'w' ? 'Q' : 'q') || sl(ORTH, by === 'w' ? 'R' : 'r', by === 'w' ? 'Q' : 'q');
}
const kingSq = (p, c) => p.b.indexOf(c === 'w' ? 'K' : 'k');
const inCheck = (p, c = p.turn) => attacked(p, kingSq(p, c), c === 'w' ? 'b' : 'w');

function pseudoMoves(p) {
  const out = [], b = p.b, me = p.turn;
  for (let s = 0; s < 64; s++) if (b[s] && colorOf(b[s]) === me) genFrom(p, s, out);
  return out;
}
/* The pseudo-legal moves of the side to move's piece on square s, appended to out in the order pseudoMoves gives them.
   (The move objects are built without an object spread, which made generating moves about a third cheaper; 3.18.6.) */
function genFrom(p, s, out) {
  const b = p.b, me = p.turn, opp = me === 'w' ? 'b' : 'w', pc = b[s];
  const add = (from, to, piece, cap, promo = '', flag = '') => out.push({ from, to, piece, cap: cap || '', promo, flag });
  const t = pc.toUpperCase(), r = s >> 3, f = s & 7;
  if (t === 'P') {
    const dir = me === 'w' ? 1 : -1, start = me === 'w' ? 1 : 6, last = me === 'w' ? 7 : 0;
    const pushP = (to, cap, flag) => {
      if ((to >> 3) === last) for (const pr of 'qrbn') add(s, to, pc, cap, pr, flag);
      else add(s, to, pc, cap, '', flag);
    };
    const one = s + dir * 8;
    if (!b[one]) {
      pushP(one, '', '');
      if (r === start && !b[one + dir * 8]) add(s, one + dir * 8, pc, '', '', 'd');
    }
    for (const df of [-1, 1]) {
      const nf = f + df; if (nf < 0 || nf > 7) continue;
      const to = one + df;
      if (b[to] && colorOf(b[to]) === opp) pushP(to, b[to], '');
      else if (to === p.ep) add(s, to, pc, me === 'w' ? 'p' : 'P', '', 'e');
    }
  } else if (t === 'N' || t === 'K') {
    for (const [df, dr] of (t === 'N' ? KN : KG)) {
      const nf = f + df, nr = r + dr; if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
      const to = nr * 8 + nf;
      if (!b[to] || colorOf(b[to]) === opp) add(s, to, pc, b[to]);
    }
    if (t === 'K') {
      const row = me === 'w' ? 0 : 7;
      if (s === row * 8 + 4 && !inCheck(p, me)) {
        const ks = me === 'w' ? 'K' : 'k', qs = me === 'w' ? 'Q' : 'q', rk = me === 'w' ? 'R' : 'r';
        if (p.castle[ks] && b[row * 8 + 7] === rk && !b[row * 8 + 5] && !b[row * 8 + 6] &&
          !attacked(p, row * 8 + 5, opp) && !attacked(p, row * 8 + 6, opp)) add(s, row * 8 + 6, pc, '', '', 'k');
        if (p.castle[qs] && b[row * 8] === rk && !b[row * 8 + 1] && !b[row * 8 + 2] && !b[row * 8 + 3] &&
          !attacked(p, row * 8 + 3, opp) && !attacked(p, row * 8 + 2, opp)) add(s, row * 8 + 2, pc, '', '', 'q');
      }
    }
  } else {
    const dirs = t === 'B' ? DIAG : t === 'R' ? ORTH : DIAG.concat(ORTH);
    for (const [df, dr] of dirs) {
      let nf = f + df, nr = r + dr;
      while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
        const to = nr * 8 + nf;
        if (b[to]) { if (colorOf(b[to]) === opp) add(s, to, pc, b[to]); break; }
        add(s, to, pc, '');
        nf += df; nr += dr;
      }
    }
  }
  return out;
}

function makeMove(p, m) {
  const u = { castle: { ...p.castle }, ep: p.ep, half: p.half, full: p.full };
  const b = p.b, me = p.turn;
  b[m.from] = ''; b[m.to] = m.promo ? (me === 'w' ? m.promo.toUpperCase() : m.promo) : m.piece;
  if (m.flag === 'e') b[m.to + (me === 'w' ? -8 : 8)] = '';
  if (m.flag === 'k') { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = ''; }
  if (m.flag === 'q') { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = ''; }
  const c = p.castle;
  if (m.piece === 'K') { c.K = c.Q = false; } if (m.piece === 'k') { c.k = c.q = false; }
  for (const s of [m.from, m.to]) { if (s === 0) c.Q = false; if (s === 7) c.K = false; if (s === 56) c.q = false; if (s === 63) c.k = false; }
  p.ep = m.flag === 'd' ? (m.from + m.to) / 2 : -1;
  p.half = (m.piece.toUpperCase() === 'P' || m.cap) ? 0 : p.half + 1;
  if (me === 'b') p.full++;
  p.turn = me === 'w' ? 'b' : 'w';
  return u;
}
function undoMove(p, m, u) {
  const b = p.b, me = m.piece === m.piece.toUpperCase() ? 'w' : 'b';
  b[m.from] = m.piece; b[m.to] = m.cap || '';
  if (m.flag === 'e') { b[m.to] = ''; b[m.to + (me === 'w' ? -8 : 8)] = m.cap; }
  if (m.flag === 'k') { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = ''; }
  if (m.flag === 'q') { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = ''; }
  p.castle = u.castle; p.ep = u.ep; p.half = u.half; p.full = u.full; p.turn = me;
}
// a pseudo-legal move is legal when it leaves the mover's own king safe
function isLegal(p, m) {
  const me = p.turn, u = makeMove(p, m), ok = !inCheck(p, me);
  undoMove(p, m, u);
  return ok;
}
function legalMoves(p) {
  const res = [];
  for (const m of pseudoMoves(p)) if (isLegal(p, m)) res.push(m);
  return res;
}
/* Cheaper answers to narrower questions, each the same as filtering legalMoves(p) (same moves, same order): only the
   moves asked about are checked for legality, which made labelling and explaining moves several times faster (3.18.6). */
const legalCaptures = p => pseudoMoves(p).filter(m => m.cap && isLegal(p, m));
const hasLegalMove = p => pseudoMoves(p).some(m => isLegal(p, m));
function perft(p, d) {
  if (!d) return 1;
  let n = 0;
  for (const m of legalMoves(p)) { const u = makeMove(p, m); n += perft(p, d - 1); undoMove(p, m, u); }
  return n;
}

