import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';

const L = loadLogic();
const game = pgn => { const g = L.parsePgn(pgn); assert.equal(g.error, null, g.error); return g; };

test('move generator: perft from standard test positions', () => {
  assert.equal(L.perft(L.parseFen(L.START_FEN), 3), 8902);
  // "Kiwipete": castling, en passant, promotions, pins
  assert.equal(L.perft(L.parseFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'), 2), 2039);
  assert.equal(L.perft(L.parseFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'), 3), 2812);
});

test('posKey ignores en passant squares that cannot be used', () => {
  const g = game('1. e4 Nf6 2. Nf3');
  assert.equal(L.posKey(g.plies[0].fenAfter).split(' ')[3], '-');   // e3 is not capturable
  const g2 = game('1. e4 d5 2. e5 f5');                               // exf6 e.p. is possible
  assert.equal(L.posKey(g2.plies[3].fenAfter).split(' ')[3], 'f6');
});

test('PGN parsing: comments, variations, NAGs, several tags per line, castling', () => {
  const g = game('[White "A"][Black "B"][Result "0-1"]\n1. e4 {best} e5 (1... c5 2. Nf3) 2. Nf3 $1 Nc6 3. Bc4 Nf6 4. O-O Bc5 0-1');
  assert.equal(g.headers.White, 'A'); assert.equal(g.headers.Black, 'B');
  assert.equal(g.plies.map(p => p.san).join(' '), 'e4 e5 Nf3 Nc6 Bc4 Nf6 O-O Bc5');
  assert.equal(g.plies[6].uci, 'e1g1');
  assert.ok(L.parsePgn('1. e4 e5 2. Ke3 Qh4 3. Kxe5').error, 'illegal moves are reported');
});

test('rating-aware curve: parseElo validation and slope', () => {
  assert.equal(L.parseElo('1500'), 1500);
  for (const bad of ['', '?', '-', '0', '15', '99999', 'abc']) assert.equal(L.parseElo(bad), null, bad);
  assert.equal(L.ratingSlope(null), 1);
  assert.ok(L.ratingSlope(800) < 1 && L.ratingSlope(2400) > 1);
  // a +150 cp advantage means less to an 800 than to a 2400 player
  assert.ok(L.cpToWinK(150, L.ratingSlope(800)) < L.cpToWinK(150, L.ratingSlope(2400)));
  const r = L.playerRatings({ WhiteElo: '812', BlackElo: '?' });
  assert.equal(r.w, 812); assert.equal(r.b, 812);                       // falls back to the opponent's rating
  assert.equal(L.playerRatings({ WhiteElo: '812' }, false).w, null);
});

test('classification thresholds and brilliant rules', () => {
  const base = { winBest: 60, winAfter: 60, isTop: true, winSecond: 58, book: false, forced: false, sac: 0, sacStatic: 0, pvDiff: 0,
    afterMate: 0, altMate: false, prevLoss: 0, isRecapture: false, givesMate: false, pvChecks: 0, kingMoves: 0, oppOnly: false };
  const C = o => L.classifyMove({ ...base, ...o });
  assert.equal(C({}).cls, 'best');
  assert.equal(C({ isTop: false, winAfter: 59 }).cls, 'excellent');
  assert.equal(C({ isTop: false, winAfter: 56 }).cls, 'good');
  assert.equal(C({ isTop: false, winAfter: 52 }).cls, 'inaccuracy');
  assert.equal(C({ isTop: false, winAfter: 45 }).cls, 'mistake');
  assert.equal(C({ isTop: false, winAfter: 20 }).cls, 'blunder');
  assert.equal(C({ winSecond: 30 }).cls, 'great');
  assert.equal(C({ isTop: false, winAfter: 50, prevLoss: 0.2, winBest: 65 }).cls, 'miss');
  // sacrifice of a rook that the engine line wins back with interest
  const br = C({ sac: 5, pvDiff: 2, winAfter: 70, winBest: 70, winSecond: 55 });
  assert.equal(br.cls + ':' + br.kind, 'brilliant:recoup');
  assert.equal(C({ sac: 5, pvDiff: 2, winAfter: 70, winBest: 70, winSecond: 95 }).cls, 'best', 'not brilliant when a quiet move also wins');
  assert.equal(C({ sac: 5, pvDiff: 2, winAfter: 70, winBest: 70, isRecapture: true, winSecond: 55 }).cls !== 'brilliant', true);
  assert.equal(C({ sac: 9, winAfter: 100, winBest: 100, afterMate: 3, winSecond: 60 }).kind, 'mate');
  assert.notEqual(C({ sac: 9, winAfter: 100, winBest: 100, afterMate: 3, altMate: true }).cls, 'brilliant');
  assert.equal(C({ sac: 1, pvDiff: 2, winAfter: 70, winBest: 70, winSecond: 40 }).cls, 'great', 'pawn sacrifices are not brilliant');
  assert.equal(C({ book: true }).cls, 'book');
  assert.equal(C({ forced: true }).cls, 'forced');
  // escaping check, near-forced positions and material lost anyway are never brilliant
  assert.notEqual(C({ sac: 5, pvDiff: 2, winAfter: 70, winBest: 70, winSecond: 55, checked: true, kingMove: true }).cls, 'brilliant', 'king out of check');
  assert.notEqual(C({ sac: 5, pvDiff: 2, winAfter: 70, winBest: 70, winSecond: 55, checked: true }).cls, 'brilliant', 'block or capture out of check');
  assert.notEqual(C({ sac: 5, pvDiff: 2, winAfter: 70, winBest: 70, winSecond: 55, legalCount: 2 }).cls, 'brilliant', 'two legal moves');
  assert.notEqual(C({ sac: 5, pvDiff: 2, winAfter: 70, winBest: 70, winSecond: 55, lostAnyway: 5 }).cls, 'brilliant', 'forked rook');
  assert.equal(C({ sac: 9, pvDiff: 2, winAfter: 70, winBest: 70, winSecond: 55, lostAnyway: 5 }).cls, 'brilliant', 'giving more than was lost anyway');
});

test('3.18.3: a piece taken back after an in-between check is a trade, and a slower mate counts from the root', () => {
  // d4+ Kb4 Re3 Rxe5 a3+ Ka5 dxe5: the rook takes the knight and is taken back after the check (it was "Brilliant")
  assert.equal(L.pvSacrifice('r1b5/p1pp3p/1p6/2k1N1r1/2P1R3/3P4/PP3PPP/2R3K1 w - - 1 18', ['d3d4', 'c5b4', 'e4e3', 'g5e5', 'a2a3', 'b4a5', 'd4e5']).sac, 0);
  // the engine mates in 1; the played move lets the opponent be mated in 1 more: that is a mate in 2, not as fast
  const s = L.moveScores({ lines: [{ score: { mate: 1 }, pv: ['e3f4'], depth: 16 }] }, { lines: [{ score: { mate: -1 }, pv: ['g6h5'], depth: 15 }] }, { uci: 'f6f5' });
  assert.equal(s.afterSc.mate, 2);
  assert.equal(L.moveScores({ lines: [{ score: { cp: 0 }, pv: ['e3f4'], depth: 16 }] }, { lines: [{ score: { mate: 3 }, pv: ['g6h5'], depth: 15 }] }, { uci: 'f6f5' }).afterSc.mate, -3);
});

test('sacrifices in an engine line: only material the judged move gives up counts (no even trades, no later sacrifices)', () => {
  // the Opera game before 12. O-O-O. In the engine line O-O-O Rd8 Rxd7 Rxd7 Rd1 Qb4 Bxf6 gxf6 Bxd7+ Kd8, White gives
  // the exchange and later trades bishop for knight on f6: gxf6 only takes back, so it is not a 3-point sacrifice
  // (3.17.0 counted it, and labelled 12. O-O-O brilliant instead of 16. Qb8+)
  const opera = game('1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#');
  const before12 = opera.plies[21].fenAfter;
  const line = ['e1c1', 'a8d8', 'd1d7', 'd8d7', 'h1d1', 'e7b4', 'g5f6', 'g7f6', 'b5d7', 'e8d8'];
  assert.deepEqual({ ...L.pvSacrifice(before12, line) }, { sac: 0, diff: 3 });
  // 16. Qb8+ Nxb8 17. Rd8#: the queen is taken and nothing is taken back, a real 9-point sacrifice
  const before16 = opera.plies[29].fenAfter;
  assert.equal(L.pvSacrifice(before16, ['b3b8', 'd7b8', 'd1d8']).sac, 9);
  // a sacrifice early in the line still counts when an even trade follows it: Qxf7+ Qxf7 gives the queen for a pawn,
  // then Bxd7+ Nxd7 is bishop for knight
  assert.equal(L.pvSacrifice(before12, ['b3f7', 'e7f7', 'b5d7', 'f6d7']).sac, 9);
  assert.equal(L.pvSacrifice(before12, ['g5f6', 'g7f6']).sac, 0, 'Bxf6 gxf6 alone is an even trade');
  // a piece given up by a later quiet move belongs to that move: in 10. Nxb5 Na6 O-O-O Rb8 Nd6+ Qxd6 Bxf7+ Ke7 Bxf6+
  // the knight is sacrificed on move 12 with Nd6+, so 10. Nxb5 itself sacrifices nothing (3.17.0 called it brilliant)
  const before10 = opera.plies[17].fenAfter;
  assert.deepEqual({ ...L.pvSacrifice(before10, ['c3b5', 'b8a6', 'e1c1', 'a8b8', 'b5d6', 'e7d6', 'c4f7', 'e8e7', 'g5f6']) }, { sac: 0, diff: 2 });
  // ...while the line from 12. Nd6+ itself shows the knight sacrifice
  const nd6 = L.parsePgn('1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 Na6 11. O-O-O Rb8');
  assert.equal(L.pvSacrifice(nd6.plies.at(-1).fenAfter, ['b5d6', 'e7d6', 'c4f7', 'e8e7', 'g5f6']).sac, 3);
});

test('unavoidable loss: forks and checks', () => {
  // knight on c7 forks king e8 and rook a8, black to move: the rook is lost whatever black does
  assert.equal(L.unavoidableLoss(L.parseFen('r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1')), 5);
  // nothing attacked: nothing lost
  assert.equal(L.unavoidableLoss(L.parseFen('r3k3/8/8/8/8/8/8/4K3 b - - 0 1')), 0);
});

test('draws: stalemate, insufficient material, threefold, fivefold, 50/75-move rule', () => {
  assert.equal(L.positionStatus(L.parseFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).over, 'stalemate');
  assert.equal(L.positionStatus(L.parseFen('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1')).over, 'checkmate');
  assert.ok(L.insufficientMaterial(L.parseFen('8/8/4k3/8/8/2B5/8/4K3 w - - 0 1')));            // K+B v K
  assert.ok(L.insufficientMaterial(L.parseFen('8/8/4k3/8/3b4/2B5/8/4K3 w - - 0 1')));           // bishops on one colour
  assert.ok(!L.insufficientMaterial(L.parseFen('8/8/4k3/8/4b3/2B5/8/4K3 w - - 0 1')));          // opposite colours can mate
  assert.ok(!L.insufficientMaterial(L.parseFen('8/8/4k3/8/8/2N5/2N5/4K3 w - - 0 1')));          // two knights: mate possible
  assert.equal(L.positionStatus(L.parseFen('8/8/4k3/8/8/8/8/R3K3 w - - 100 80')).claim, 'fifty');
  assert.equal(L.positionStatus(L.parseFen('8/8/4k3/8/8/8/8/R3K3 w - - 150 80')).over, 'seventyfive');
  const shuffle = n => Array.from({ length: n }, () => 'Nf3 Nf6 Ng1 Ng8').join(' ');
  const g3 = game('1. e4 e5 ' + shuffle(2).split(' ').map((m, i) => (i % 2 ? m : `${i / 2 + 2}. ${m}`)).join(' '));
  const d3 = L.gameDrawInfo(g3);
  assert.equal(d3.positions.at(-1).rep, 3); assert.equal(d3.positions.at(-1).status.claim, 'threefold');
  const g5 = game('1. e4 e5 ' + shuffle(4).split(' ').map((m, i) => (i % 2 ? m : `${i / 2 + 2}. ${m}`)).join(' '));
  assert.equal(L.gameDrawInfo(g5).end.reason, 'fivefold');
});

test('draws: perpetual check is recognised and described', () => {
  const g = game('[Result "1/2-1/2"]\n1. e4 e5 2. Nf3 Nc6 1/2-1/2');
  assert.equal(L.gameDrawInfo(g).perpetual, null);
  assert.equal(L.gameDrawInfo(g).end.reason, 'agreement');
  const q = game('[Result "1/2-1/2"][FEN "6k1/6pp/8/8/8/8/1q4PP/3Q3K b - - 0 1"][SetUp "1"]\n1... Qb4 2. Qd8+ Kf7 3. Qd7+ Kf8 4. Qd8+ Kf7 5. Qd7+ Kf8 6. Qd8+ Kf7 7. Qd7+ 1/2-1/2');
  const info = L.gameDrawInfo(q);
  assert.equal(info.perpetual && info.perpetual.side, 'w');
  assert.match(L.drawEndText(info.end), /perpetual/i);
});

test('openings: names, transpositions and book membership', () => {
  const name = pgn => { const g = game(pgn); return L.gameOpening([g.plies[0].fenBefore, ...g.plies.map(p => p.fenAfter)]); };
  assert.match(name('1. e4 e5 2. Nf3 Nf6').name, /Petrov|Russian/);
  assert.match(name('1. e4 e5 2. Nf3 d6').name, /Philidor/);
  assert.match(name('1. Nf3 d5 2. d4 Nf6 3. c4 e6 4. Nc3').name, /Queen's Gambit Declined/);   // reached by transposition
  assert.match(name('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6').name, /Najdorf/);
  const g = game('1. e4 e5 2. Qh5 Ke7');
  assert.ok(L.isBookPos(g.plies[0].fenAfter));
  assert.ok(!L.isBookPos(g.plies[3].fenAfter));
});

test('positional features: outposts and pawn weaknesses', () => {
  // white knight on d5, no black c/e pawns able to challenge it
  const p = L.parseFen('r1bq1rk1/pp3ppp/3p4/3N4/4P3/8/PPP2PPP/R2QKB1R w KQ - 0 1');
  assert.ok(L.isOutpost(p, L.sqFrom('d5'), 'w'));
  const w = L.pawnWeaknesses(L.parseFen('4k3/8/8/8/8/8/P1P1PP2/4K3 w - - 0 1'), 'w');
  assert.ok(w.some(x => x.kind === 'isolated' && L.sqName(x.sq) === 'a2'), 'a2 is isolated');
  const d = L.pawnWeaknesses(L.parseFen('4k3/8/8/8/8/2P5/1PP5/4K3 w - - 0 1'), 'w');
  assert.ok(d.some(x => x.kind === 'doubled'), 'doubled c-pawns');
  const cl = L.positionalClauses(L.parseFen('r1bq1rk1/pp3ppp/3p4/8/4P3/2N5/PPP2PPP/R2QKB1R w KQ - 0 1'),
    L.parseUci(L.parseFen('r1bq1rk1/pp3ppp/3p4/8/4P3/2N5/PPP2PPP/R2QKB1R w KQ - 0 1'), 'c3d5'));
  assert.ok(cl.some(c => c.kind === 'outpost'), JSON.stringify(cl));
});

test('PGN in the wild: e.p. marks, en dashes, figurines, null moves and Chess960 are handled', () => {
  const sans = t => L.parsePgn(t).plies.map(p => p.san).join(' ');
  assert.equal(sans('[SetUp "1"]\n[FEN "8/P7/8/3pP3/8/8/8/k6K w - d6 0 1"]\n\n1. exd6 e.p. Kb2 2. a8=Q *'), 'exd6 Kb2 a8=Q');
  const dash = L.parsePgn('[Result "1–0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1–0');
  assert.equal(dash.error, null); assert.equal(dash.result, '1-0'); assert.equal(dash.headers.Result, '1-0');
  assert.equal(sans('1. e4 e5 2. ♘f3 ♞c6 3. ♗b5 *'), 'e4 e5 Nf3 Nc6 Bb5');
  assert.equal(sans('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0–0 *'), 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O', 'castling with an en dash');
  const nul = L.parsePgn('1. e4 -- 2. d4 *');
  assert.equal(nul.plies.length, 1); assert.match(nul.error, /null move/);
  assert.match(L.parsePgn('[Variant "Chess960"]\n[SetUp "1"]\n[FEN "bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9"]\n\n9. g3 *').error, /Chess960/);
});
