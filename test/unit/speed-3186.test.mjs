// 3.18.6: faster move helpers (only the moves asked about are checked for legality) and PGN facts worked out in slices.
// The new helpers are compared with the 3.18.5 versions, kept here, on thousands of positions from random games.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';

const L = loadLogic();
// the logic runs in its own VM context, so its arrays and objects are compared by their JSON
const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);

// the 3.18.5 versions, written with legalMoves() only
const old = {
  parseUci: (p, u) => L.legalMoves(p).find(m => L.uciOf(m) === u || (u.length === 4 && L.uciOf(m).slice(0, 4) === u && m.promo === 'q')) || null,
  moveToSan(p, m, legal) {
    const t = m.piece.toUpperCase();
    let s;
    if (m.flag === 'k') s = 'O-O';
    else if (m.flag === 'q') s = 'O-O-O';
    else {
      s = '';
      if (t !== 'P') {
        s += t;
        const others = (legal || L.legalMoves(p)).filter(o => o.from !== m.from && o.piece === m.piece && o.to === m.to);
        if (others.length) {
          const sameFile = others.some(o => (o.from & 7) === (m.from & 7)), sameRank = others.some(o => (o.from >> 3) === (m.from >> 3));
          if (!sameFile) s += 'abcdefgh'[m.from & 7]; else if (!sameRank) s += (m.from >> 3) + 1; else s += L.sqName(m.from);
        }
      } else if (m.cap) s += 'abcdefgh'[m.from & 7];
      if (m.cap) s += 'x';
      s += L.sqName(m.to);
      if (m.promo) s += '=' + m.promo.toUpperCase();
    }
    const u = L.makeMove(p, m);
    if (L.inCheck(p)) s += L.legalMoves(p).length ? '+' : '#';
    L.undoMove(p, m, u);
    return s;
  },
  seeGain(p, sq, depth = 8) {
    if (depth <= 0) return 0;
    let best = 0;
    const caps = L.legalMoves(p).filter(m => m.to === sq && m.cap).sort((a, b) => L.pv(a.piece) - L.pv(b.piece));
    for (const m of caps) {
      const u = L.makeMove(p, m);
      const g = L.pv(m.cap) + (m.promo ? 8 : 0) - old.seeGain(p, sq, depth - 1);
      L.undoMove(p, m, u);
      if (g > best) best = g;
    }
    return best;
  },
};
// a small deterministic random number generator, so the walk is the same every run
const rng = seed => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const STARTS = [
  L.START_FEN,
  'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',          // Kiwipete: castling, pins, en passant
  '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',                                      // rook endgame with en passant pins
  'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',               // promotions and checks
  'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',                      // promotion with capture
];
function* positions(perStart = 12, plies = 60) {
  for (const [k, fen] of STARTS.entries()) for (let g = 0; g < perStart; g++) {
    const r = rng(1000 * k + g + 1), p = L.parseFen(fen);
    for (let i = 0; i < plies; i++) {
      const legal = L.legalMoves(p);
      yield p;
      if (!legal.length) break;
      L.makeMove(p, legal[Math.floor(r() * legal.length)]);
    }
  }
}

test('3.18.6 move helpers give exactly what the 3.18.5 ones gave: captures, any legal move, UCI and SAN reading, exchanges', () => {
  let n = 0, caps = 0, checks = 0;
  for (const p of positions()) {
    n++;
    const fen = L.toFen(p), legal = L.legalMoves(p), pseudo = L.pseudoMoves(p);
    // the per-square generator gives pseudoMoves, square by square
    const bySquare = []; for (let s = 0; s < 64; s++) if (p.b[s] && L.colorOf(p.b[s]) === p.turn) L.genFrom(p, s, bySquare);
    same(bySquare, pseudo, fen);
    same(L.legalCaptures(p), legal.filter(m => m.cap), fen);
    caps += legal.filter(m => m.cap).length;
    assert.equal(L.hasLegalMove(p), legal.length > 0, fen);
    for (const m of pseudo) {
      const u = L.uciOf(m);
      same(L.parseUci(p, u), old.parseUci(p, u), `${fen} ${u}`);
      if (m.promo === 'q') same(L.parseUci(p, u.slice(0, 4)), old.parseUci(p, u.slice(0, 4)), `${fen} ${u.slice(0, 4)}`);
    }
    for (const m of legal) {
      const want = old.moveToSan(p, m);
      if (/[+#]$/.test(want)) checks++;
      assert.equal(L.moveToSan(p, m), want, fen);
      assert.equal(L.moveToSan(p, m, legal), want, fen);
      same(L.parseSan(p, want), m, `${fen} ${want}`);
    }
    for (let s = 0; s < 64; s++) if (p.b[s] && L.colorOf(p.b[s]) !== p.turn) assert.equal(L.seeGain(p, s), old.seeGain(p, s), `${fen} ${L.sqName(s)}`);
    assert.equal(L.toFen(p), fen, 'the position is left as it was');
  }
  // about 3,500 positions, 16,000 captures and 6,000 checking moves
  assert.ok(n > 3000 && caps > 10000 && checks > 3000, `positions ${n}, captures ${caps}, checks ${checks}`);
  // malformed or impossible UCI strings are refused, as before
  const p = L.parseFen(L.START_FEN);
  for (const u of ['', 'e9e4', 'z2z4', 'e7e5', 'e2e5', 'a1a2']) assert.equal(L.parseUci(p, u), null, u);
});

test('3.18.6: every game\'s PGN facts are worked out in slices, the same as when asked for one by one; a stale warm-up stops', async () => {
  const pgn = n => `[Event "Live Chess"]\n[White "a"]\n[Black "b"]\n[Result "1-0"]\n[ECOUrl "https://www.chess.com/openings/Italian-Game"]\n[StartTime "10:00:00"]\n[EndDate "2024.01.01"]\n[EndTime "10:0${n % 10}:00"]\n[Date "2024.01.01"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 ${n % 2 ? 'Bc5 1-0' : 'Nf6 4. Ng5 1-0'}`;
  const games = Array.from({ length: 400 }, (_, i) => ({ url: 'g' + i, pgn: pgn(i) }));
  assert.equal(games.every(L.pgnFactsReady), false);
  const ok = await L.warmPgnFacts(games, () => false, () => Promise.resolve());
  assert.equal(ok, true);
  assert.ok(games.every(L.pgnFactsReady), 'every game is ready');
  // the same facts as worked out directly from fresh copies of the games
  for (const g of games.slice(0, 40)) {
    const c = { ...g };
    same([L.pgnFacts(g).dur, L.pgnFacts(g).opening, L.gameFullMoves(g), L.gamePlayerMoves(g, 'white'), L.gamePlayerMoves(g, 'black')],
      [L.pgnFacts(c).dur, L.pgnFacts(c).opening, L.gameFullMoves(c), L.gamePlayerMoves(c, 'white'), L.gamePlayerMoves(c, 'black')]);
  }
  // a changed PGN is not ready any more
  games[0].pgn = pgn(7);
  assert.equal(L.pgnFactsReady(games[0]), false);
  // a warm-up whose drawing is gone stops at its first pause
  const many = Array.from({ length: 30000 }, (_, i) => ({ url: 'h' + i, pgn: pgn(i) }));
  let stale = false, seen = 0;
  const r = await L.warmPgnFacts(many, () => stale, () => { seen++; stale = true; return Promise.resolve(); });
  assert.equal(r, false);
  assert.equal(seen, 1);
  assert.ok(!many.every(L.pgnFactsReady), 'it stopped before the end');
});
