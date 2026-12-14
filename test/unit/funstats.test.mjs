import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';
const L = loadLogic();

const mk = (i, res, o = {}) => ({
  url: 'https://www.chess.com/game/live/' + i, rules: 'chess', time_class: o.cls || 'blitz', end_time: o.t || 1700000000 + i * 3600,
  white: { username: 'Me', rating: o.mine || 1000, result: res === 'win' ? 'win' : res === 'loss' ? 'resigned' : 'agreed' },
  black: { username: o.opp || 'Foe', rating: o.oppR || 1000, result: res === 'win' ? 'checkmated' : res === 'loss' ? 'win' : 'agreed' },
  pgn: `[ECOUrl "https://www.chess.com/openings/Italian-Game-Giuoco-Piano-4.c3-Nf6"]\n[StartTime "10:00:00"]\n[EndTime "10:${String(o.min || 5).padStart(2, '0')}:30"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ${o.long ? '4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 ' : ''}1-0`,
});

test('streaks, record keeping and time at the board', () => {
  const res = ['win', 'win', 'win', 'loss', 'draw', 'win', 'loss', 'loss'];
  const games = res.map((r, i) => mk(i, r, { min: 5 + i }));
  const f = L.ccFunStats(games, 'Me');
  assert.equal(f.games, 8);
  assert.equal(f.streaks.win.n, 3); assert.equal(f.streaks.loss.n, 2); assert.equal(f.streaks.unbeaten.n, 3 + 0 || 3);
  assert.equal(f.streaks.current.type, 'loss'); assert.equal(f.streaks.current.n, 2);
  assert.equal(f.time.timedGames, 8);
  assert.equal(f.time.longest.sec, (12 * 60 + 30));            // the 12-minute game (+30 s)
  assert.equal(f.finishes.matesGiven, 4); assert.equal(f.finishes.resignedMe, 3);
});

test('openings come from the ECOUrl tag and are cut before the move list', () => {
  assert.equal(L.ccOpeningName({ ECOUrl: 'https://www.chess.com/openings/Sicilian-Defense-Open-Smyslov-Variation-3.d4-cxd4' }), 'Sicilian Defense Open Smyslov Variation');
  const f = L.ccFunStats([mk(1, 'win'), mk(2, 'loss')], 'Me');
  assert.equal(f.openings[0].name, 'Italian Game Giuoco Piano'); assert.equal(f.openings[0].games, 2);
});

test('full-move count and duration helpers', () => {
  assert.equal(L.pgnFullMoves('[A "b"]\n\n1. e4 e5 2. Nf3 {x} Nc6 3. Bb5 a6 1-0'), 3);
  assert.equal(L.pgnDuration({ StartTime: '23:59:00', EndTime: '00:01:00' }), 120);   // past midnight
  assert.equal(L.pgnDuration({}), null);
});

test('upset, nemesis and a rating-day gain use only what the games contain', () => {
  const g = [mk(1, 'win', { oppR: 1300, mine: 1000, opp: 'Big' }), mk(2, 'loss', { opp: 'Nem' }), mk(3, 'loss', { opp: 'Nem' }), mk(4, 'loss', { opp: 'Nem' })];
  const f = L.ccFunStats(g, 'Me');
  assert.equal(f.upset.gap, 300); assert.equal(f.topBeaten.rating, 1300);
  assert.equal(f.nemesis.name, 'Nem'); assert.equal(f.victim, null);
  assert.equal(L.ccFunStats([], 'Me'), null);
});

test('hour and weekday buckets use the local clock of the viewer', () => {
  const f = L.ccFunStats([mk(1, 'win', { t: 1700000000 })], 'Me');
  const d = new Date(1700000000 * 1000);
  assert.equal(f.hours[d.getHours()].win, 1); assert.equal(f.weekdays[d.getDay()].win, 1);
});

test('games per opponent country: counted per game, unknown opponents pending, players without a country apart', () => {
  const g = [mk(1, 'win', { opp: 'Ola' }), mk(2, 'loss', { opp: 'ola' }), mk(3, 'draw', { opp: 'Kari' }), mk(4, 'win', { opp: 'Hans' }), mk(5, 'win', { opp: 'Gone' }), mk(6, 'win', { opp: 'New' })];
  const s = L.ccCountryStats(g, 'Me', new Map([['ola', 'NO'], ['kari', 'NO'], ['hans', 'DE'], ['gone', null]]));
  assert.deepEqual(JSON.parse(JSON.stringify(s.rows)), [
    { code: 'NO', games: 3, win: 1, draw: 1, loss: 1, opponents: 2, score: 0.5 },
    { code: 'DE', games: 1, win: 1, draw: 0, loss: 0, opponents: 1, score: 1 }]);
  assert.equal(s.total, 6); assert.equal(s.known, 4); assert.equal(s.none, 1); assert.equal(s.opponents, 5);
  assert.deepEqual([...s.pending], ['new']);
});

test('3.18.5: each game\'s PGN is read once and kept with the game; a changed PGN is read again', () => {
  const games = ['win', 'loss', 'draw', 'win', 'win', 'loss'].map((r, i) => mk(i, r, { min: 3 + i, cls: i % 2 ? 'rapid' : 'blitz', opp: 'F' + (i % 3), long: i % 2 === 0 }));
  games[2].accuracies = { white: 88.5, black: 70 }; games[4].accuracies = { white: 91, black: 80 };
  const maps = (k, v) => (Object.prototype.toString.call(v) === '[object Map]' ? [...v] : v);
  const all = gs => JSON.stringify([L.ccFunStats(gs, 'Me'), L.ccDaily(gs, 'Me'), L.ccDayStats(gs, 'Me', 30), L.ccAccuracyStats(gs, 'Me', {}, 1)], maps);
  const fresh = all(structuredClone(games));
  assert.equal(all(games), fresh);
  assert.equal(all(games), fresh, 'drawn again from the kept facts: the same numbers');
  const f = L.pgnFacts(games[0]);
  assert.equal(L.pgnFacts(games[0]), f, 'kept with the game');
  assert.equal(L.gameFullMoves(games[0]), 7); assert.equal(L.gamePlayerMoves(games[0], 'white'), 7); assert.equal(f.dur, 3 * 60 + 30);
  games[0].pgn = mk(0, 'win', { min: 20 }).pgn;
  assert.equal(L.pgnFacts(games[0]).dur, 20 * 60 + 30, 'a changed PGN is read again');
  assert.equal(L.gameFullMoves(games[0]), 3); assert.equal(L.gamePlayerMoves(games[0], 'black'), 3);
});
