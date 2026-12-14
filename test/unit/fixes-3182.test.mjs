// 3.18.2: fixes from the 14 Dec logic audit (draw reasons, daily-game durations, openings search, FEN and SAN reading,
// the puzzle calendar).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';

const L = loadLogic();
const game = pgn => { const g = L.parsePgn(pgn); assert.equal(g.error, null, g.error); return g; };

test('a draw on time against insufficient material is named as such (Chess.com and Lichess wording)', () => {
  for (const term of ['Game drawn by timeout vs insufficient material', 'Time forfeit']) {
    const g = game(`[Result "1/2-1/2"]\n[Termination "${term}"]\n\n1. e4 e5 2. Nf3 Nc6 1/2-1/2`);
    const info = JSON.stringify(L.gameDrawInfo(g));
    assert.match(info, /timeout-insufficient/, term);
  }
  // a real insufficient-material draw keeps its own reason
  assert.doesNotMatch(JSON.stringify(L.gameDrawInfo(game('[Result "1/2-1/2"]\n[Termination "Game drawn by insufficient material"]\n\n1. e4 e5 1/2-1/2'))), /timeout-insufficient/);
});

test('daily games have no time at the board; live games keep theirs', () => {
  assert.equal(L.pgnDuration({ TimeControl: '1/86400', StartTime: '09:00:00', EndTime: '08:00:00' }), null);
  assert.equal(L.pgnDuration({ TimeControl: '600', StartTime: '09:00:00', EndTime: '09:12:00' }), 720);
});

test('openings search by moves reads b-pawn moves as pawn moves', () => {
  for (const q of ['1. b4', '1. b3', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 bxc6']) assert.ok(L.searchOpenings(q).length > 0, q);
  assert.equal(L.searchOpenings('1. b4')[0].ucis[0], 'b2b4');
});

test('a FEN without castling field is read instead of crashing the import', () => {
  const g = game('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/4K2R w"]\n\n1. Kd2 *');
  assert.equal(g.plies.length, 1);
});

test('over-specified and long algebraic moves are read', () => {
  const g = game('1. e4 e5 2. d4 exd4 3. Nc3 Bb4 4. Nge2 d5 *');
  assert.equal(g.plies[6].san, 'Ne2');
  assert.equal(game('1. e2e4 e7e5 2. Ng1-f3 Nb8c6 *').plies.map(p => p.san).join(' '), 'e4 e5 Nf3 Nc6');
});

test('puzzle calendar: solved attempts come from the stored flag; a history that starts elsewhere has no fake gain', () => {
  const t = new Date(2026, 5, 1, 12).getTime();
  const flagged = [...L.puzzleDays([[t, 1600, 1], [t + 1, 1600, 1], [t + 2, 1590, 0]]).values()][0];
  assert.equal([flagged.n, flagged.solved, flagged.net].join(), '3,2,-10');
  const old = [...L.puzzleDays([[t, 810], [t + 1, 805]]).values()][0];
  assert.equal([old.n, old.solved, old.net].join(), '2,1,5');
});
