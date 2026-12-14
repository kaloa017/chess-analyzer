import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';

const L = loadLogic();
const PGN = `[Event "Live Chess"][Site "Chess.com"][Date "2024.03.05"][White "alice"][Black "bob"][Result "1-0"][WhiteElo "812"][BlackElo "845"]
[Link "https://www.chess.com/game/live/104512345678"]
1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`;

test('game identity: platform ids, normalised hashes, no false merges', () => {
  const g = L.parsePgn(PGN);
  assert.equal(L.gameIdentity(g).id, 'cc:live:104512345678'); assert.equal(L.gameIdentity(g).source, 'chess.com');
  assert.equal(L.gameIdentity(L.parsePgn('[Site "https://lichess.org/AbCdEfGh"]\n1. e4 *')).id, 'li:AbCdEfGh');
  const a = L.parsePgn('[White "A"]\n[Black "B"]\n[Date "2024.01.01"]\n\n1. e4 {hello} e5 2. Nf3 {[%clk 0:01:00]} Nc6 *');
  const b = L.parsePgn('[Date "2024.01.01"][Black "B"][White "A"]\n1.e4 e5 2.Nf3 Nc6 *');
  assert.equal(L.gameIdentity(a).id, L.gameIdentity(b).id, 'comments, clocks, tag order and spacing do not matter');
  const c = L.parsePgn('[White "A"][Black "B"][Date "2024.01.01"]\n1. e4 e5 2. Nf3 Nf6 *');
  const d = L.parsePgn('[White "A"][Black "C"][Date "2024.01.01"]\n1. e4 e5 2. Nf3 Nc6 *');
  assert.notEqual(L.gameIdentity(a).id, L.gameIdentity(c).id, 'different moves');
  assert.notEqual(L.gameIdentity(a).id, L.gameIdentity(d).id, 'different opponent');
  assert.equal(L.normDate('2024.03.??'), '2024-03');            // an unknown day is NOT turned into the 1st
  assert.equal(L.normDate('2024.??.??'), '2024');
  assert.equal(L.bestDate({ Date: '????.??.??', UTCDate: '2024.03.05' }), '2024-03-05');
  assert.equal(L.bestDate({ Date: '2024.03.??' }), '2024-03');
  assert.equal(L.normDate('????.??.??'), '');
});

test('catalogue rows are compact and keyed by game and ply', () => {
  const g = L.parsePgn(PGN);
  const res = { opening: { eco: 'C20', name: "King's Pawn Game" }, moves: g.plies.map((p, i) => ({ cls: i === 6 ? 'best' : 'book', loss: 0, evBefore: { cp: 30 }, evAfter: { mate: 0 }, bestSan: p.san, explain: { paras: ['x'.repeat(400)] } })) };
  const rows = L.catalogueRows('cc:live:1', 'chess.com', g, res);
  assert.equal(rows.length, 7);
  assert.equal(rows[6].ply, 7); assert.equal(rows[6].cls, 'best'); assert.equal(rows[6].opp, 'bob'); assert.equal(rows[6].oppElo, 845);
  assert.equal(rows[1].player, 'bob'); assert.equal(rows[1].opp, 'alice');
  assert.ok(rows[0].ex.length <= 260);
  assert.ok(!('pgn' in rows[0]), 'no PGN copies in move rows');
  assert.equal(rows[6].date, '2024-03-05');
});

function fakeFetch(routes, log = []) {
  return async url => {
    log.push(url);
    const r = routes[url];
    if (typeof r === 'function') return r();
    if (r === undefined) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => structuredClone(r) };
  };
}
const game = (t, white, wr, black, br, wres, bres, tc = 'blitz') => ({ end_time: t, time_class: tc, rules: 'chess', white: { username: white, rating: wr, result: wres }, black: { username: black, rating: br, result: bres }, url: 'u' + t, pgn: '' });

test('Chess.com client: validation, caching, 429 back-off, 404 and invalid usernames', async () => {
  const base = 'https://api.chess.com/pub/player/kasper';
  let n429 = 0;
  const routes = {
    [base]: { username: 'Kasper', avatar: 'https://images.chesscomfiles.com/x.png', followers: 3, country: 'https://api.chess.com/pub/country/DK', joined: 1600000000 },
    [base + '/stats']: { chess_blitz: { last: { rating: 900, date: 1 }, best: { rating: 950, date: 1, game: 'g' }, record: { win: 10, loss: 8, draw: 2 } }, chess_rapid: { last: { rating: 0, date: 1 }, record: { win: 0, loss: 0, draw: 0 } } },
    [base + '/games/archives']: () => (n429++ < 1 ? { ok: false, status: 429, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ archives: [base + '/games/2024/02', base + '/games/2024/01', 'junk'] }) }),
  };
  const log = [], mem = new Map();
  const cache = { getHttp: async u => mem.get(u), putHttp: async (u, data) => { mem.set(u, { url: u, data, t: Date.now() }); } };
  const cc = L.makeCcClient({ fetch: fakeFetch(routes, log), cache, sleep: async () => {} });
  const p = await cc.profile('Kasper');
  assert.equal(p.username, 'Kasper'); assert.equal(p.country, 'DK');
  await cc.profile('kasper');
  assert.equal(log.filter(u => u === base).length, 1, 'second lookup served from cache');
  const s = await cc.stats('kasper');
  assert.equal(s.blitz.current, 900); assert.equal(s.blitz.best, 950);
  assert.equal(s.rapid.current, 0, 'a real zero stays zero');
  assert.equal(s.bullet, null, 'missing data is null, not zero');
  assert.equal((await cc.archives('kasper')).join(), [base + '/games/2024/01', base + '/games/2024/02'].join());
  await assert.rejects(cc.profile('nobody_here'), /Not found/);
  await assert.rejects(cc.profile('a b'), /valid Chess.com username/);
});

test('Chess.com client: a finished month cached while it was still running is fetched once more, then kept', async () => {
  const url = 'https://api.chess.com/pub/player/kasper/games/2024/11';
  const g = t => ({ end_time: t, time_class: 'blitz', rules: 'chess', white: { username: 'a', rating: 1, result: 'win' }, black: { username: 'b', rating: 1, result: 'checkmated' }, url: 'u' + t, pgn: '' });
  const log = [], mem = new Map([[url, { url, data: { games: [g(1)] }, t: Date.UTC(2024, 10, 29) }]]);   // cached on 29 Nov
  const cache = { getHttp: async u => mem.get(u), putHttp: async (u, data) => { mem.set(u, { url: u, data, t: Date.now() }); } };
  const cc = L.makeCcClient({ fetch: fakeFetch({ [url]: { games: [g(1), g(2)] } }, log), cache, sleep: async () => {} });
  assert.equal((await cc.month(url)).length, 2, 'the games of 30 November appear');
  assert.equal((await cc.month(url)).length, 2);
  assert.equal(log.length, 1, 'fetched once; the copy from after the month ended is kept for good');
});

test('Chess.com statistics: rating history, records, periods, opponents', () => {
  const T = d => Date.UTC(2024, 0, d) / 1000;
  const gs = [game(T(1), 'me', 800, 'x', 810, 'win', 'resigned'), game(T(2), 'y', 900, 'me', 808, 'win', 'checkmated'),
    game(T(3), 'me', 801, 'x', 790, 'agreed', 'agreed', 'rapid'), game(T(40), 'Me', 812, 'z', 700, 'timeout', 'win')];
  const hist = L.ccRatingHistory(gs, 'me');
  assert.equal(hist.blitz.map(x => x.r).join(), '800,808,812');
  assert.equal(hist.rapid.map(x => x.r).join(), '801');
  const rec = L.ccRecord(gs, 'me');
  assert.equal(rec.games, 4); assert.equal(rec.win, 1); assert.equal(rec.loss, 2); assert.equal(rec.draw, 1);
  assert.equal(L.ccByPeriod(gs, 'me').length, 2);
  const op = L.ccOpponents(gs, 'me', 'x');
  assert.equal(op.length, 1); assert.equal(op[0].games, 2);
  assert.equal(L.ccFilter(gs, 'me', { classes: new Set(['rapid']) }).length, 1);
  assert.equal(L.ccFilter(gs, 'me', { from: T(30) * 1000 }).length, 1);
});

test('PDF report is a structurally valid PDF', () => {
  const g = L.parsePgn(PGN);
  const mv = (cls, i) => ({ cls, loss: cls === 'blunder' ? 0.4 : 0, evBefore: { cp: 20 }, evAfter: { cp: -300 }, bestSan: 'Nf3', opening: i < 2 ? 'Test' : null, explain: { paras: ['A long (explanation) with \\ backslashes, “quotes” and a −minus → arrow.'] } });
  const res = { engine: 'Stockfish 19 Lite', depth: 16, reliable: true, opening: { eco: 'C20', name: 'Test Opening' }, endText: 'The game ended in checkmate.',
    accuracy: { w: 90.5, b: 40.1 }, elo: { w: { elo: 1500, margin: 300 }, b: { elo: 600, margin: 300 } }, counts: { w: { best: 3 }, b: { blunder: 1 } },
    phaseAcc: { w: { opening: 90 }, b: {} }, winsWhite: [50, 52, 51, 60, 55, 99, 100, 100], keyMoments: [6],
    moves: g.plies.map((p, i) => mv(i === 5 ? 'blunder' : i < 2 ? 'book' : 'best', i)) };
  const bytes = L.reviewPdf(g, res, {});
  const s = Buffer.from(bytes).toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4')); assert.ok(s.trimEnd().endsWith('%%EOF'));
  // every xref offset points at the start of its object
  const xref = +/startxref\n(\d+)/.exec(s)[1];
  const offs = s.slice(xref).split('\n').slice(3).filter(l => / 00000 n $/.test(l)).map(l => +l.slice(0, 10));
  offs.forEach((o, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, o), `object ${i + 1}`));
  assert.ok(s.includes('Test Opening'));
  assert.ok(s.includes('\\(explanation\\)'), 'parentheses are escaped');
});

test('share links round-trip and reject damaged input', async () => {
  const g = L.parsePgn(PGN.replace('1. e4', '{secret note} 1. e4'));
  const tok = await L.encodeShare({ game: g, ply: 3, variation: ['b8c6', 'f1c4'], cfg: { depth: 18, ratingAware: true } });
  assert.match(tok, /^[A-Za-z0-9_-]+$/);
  const d = await L.decodeShare(tok);
  assert.equal(d.ply, 3); assert.equal(d.variation.join(), 'b8c6,f1c4'); assert.equal(d.cfg.depth, 18);
  assert.equal(d.game.plies.length, 7);
  assert.ok(!d.pgn.includes('secret'), 'comments are not shared');
  assert.equal(L.gameIdentity(d.game).id, L.gameIdentity(g).id, 'the same game identity on both sides');
  await assert.rejects(L.decodeShare('abc$'), /invalid/);
  await assert.rejects(L.decodeShare(tok.slice(0, -6) + 'AAAAAA'), /invalid|could not/);
  const bad = await L.encodeShare({ game: g, ply: 999, variation: ['e2e4'] });
  const d2 = await L.decodeShare(bad);
  assert.equal(d2.ply, 7); assert.equal(d2.variation, null, 'illegal variations are dropped');
});

const J = v => JSON.parse(JSON.stringify(v));
test('Chess.com puzzle chart parser accepts the common shapes and drops junk', () => {
  const d = Date.UTC(2026, 0, 2) / 1000;
  const a = [...L.parseTacticsChart([{ timestamp: d, rating: 1500 }, { timestamp: d - 86400, rating: 1480 }, { timestamp: d, rating: 'x' }])];
  assert.deepEqual(J(a.map(p => p.y)), [1480, 1500]); assert.equal(a[1].t, d * 1000);
  assert.deepEqual(J(L.parseTacticsChart({ data: [{ date: '2026-01-02', rating: 1700 }] }).map(p => p.y)), [1700]);
  assert.deepEqual(J(L.parseTacticsChart([[d * 1000, 1900]]).map(p => [p.t, p.y])), [[d * 1000, 1900]]);
  assert.deepEqual(J(L.parseTacticsChart({ chart: [{ day: d, close: 1222 }] }).map(p => p.y)), [1222]);
  assert.deepEqual(J(L.parseTacticsChart(null)), []); assert.deepEqual(J(L.parseTacticsChart({ message: 'nope' })), []);
});

test('won positions: a move that is not the engine choice is never Best, and real centipawn losses still count', () => {
  const base = { winBest: 97.5, winAfter: 97.5, winSecond: 97.5, book: false, forced: false, sac: 0, sacStatic: 0, pvDiff: 0, afterMate: 0, prevLoss: 0, legalCount: 30 };
  assert.equal(L.classifyMove({ ...base, isTop: true, rawLoss: 0, decisive: true }).cls, 'best');
  assert.equal(L.classifyMove({ ...base, isTop: false, rawLoss: 5, decisive: true }).cls, 'best');          // equal alternative
  assert.equal(L.classifyMove({ ...base, isTop: false, rawLoss: 40, decisive: true }).cls, 'excellent');
  assert.equal(L.classifyMove({ ...base, isTop: false, rawLoss: 300, decisive: true }).cls, 'inaccuracy');  // drops a piece at +30
  assert.equal(L.classifyMove({ ...base, isTop: false, rawLoss: 900, decisive: true }).cls, 'mistake');
  assert.equal(L.rawCpLoss({ mate: 3 }, { mate: 3 }), 0);
  assert.ok(L.rawCpLoss({ mate: 2 }, { mate: 6 }) > 10, 'a slower mate is not Best');
  assert.ok(L.rawCpLoss({ mate: -6 }, { mate: -2 }) > 150, 'walking into a faster mate is not Best');
  assert.equal(L.rawCpLoss({ mate: -2 }, { mate: -6 }), 0);
  assert.equal(L.classifyMove({ ...base, isTop: false, rawLoss: L.rawCpLoss({ mate: -6 }, { mate: -2 }), decisive: true }).cls, 'inaccuracy');
  assert.equal(L.rawCpLoss({ cp: 2600 }, { cp: 2300 }), 300);
  assert.equal(L.decisiveScores({ cp: 2600 }, { cp: 2300 }), true); assert.equal(L.decisiveScores({ cp: 300 }, { cp: 100 }), false);
});

test('my names: names with spaces are kept whole; commas separate names', () => {
  const s = [...L.myNameSet({ myNames: 'Magnus Carlsen, kasper_l', ccUser: 'Kaloa017' })].sort();
  assert.deepEqual(s, ['kaloa017', 'kasper_l', 'magnus carlsen']);
});

test('Chess.com puzzle stats (GetPuzzlesStats, real shape): daily closing rating', () => {
  const d = { puzzlesRating: { rating: 614, historicalStats: [{ timestamp: '2026-09-11T07:00:00Z', stat: 400.0 }, { timestamp: '2026-12-10T08:00:00Z', stat: 614.0 }] },
    puzzlesStats: { highestRating: 614, historicalPuzzleStats: [{ timestamp: '2026-09-10T11:22:57Z', ratingHigh: 400, ratingOpen: 400, ratingClose: 400 },
      { timestamp: '2026-11-27T08:00:00Z', ratingHigh: 493, ratingOpen: 435, ratingClose: 356 }, { timestamp: '2026-12-10T08:00:00Z', ratingHigh: 614, ratingOpen: 551, ratingClose: 614 }] } };
  assert.deepEqual(J(L.parseTacticsChart(d).map(p => p.y)), [400, 356, 614]);
  assert.equal(L.parseTacticsChart(d)[2].t, Date.parse('2026-12-10T08:00:00Z'));
  assert.deepEqual(J(L.parseTacticsChart({ puzzlesRating: { historicalStats: [{ timestamp: '2026-12-10T08:00:00Z', stat: 614 }] } }).map(p => p.y)), [614]);
  // the all-time window starts with a placeholder dated 1969-12-31 (the starting rating): not a real point
  const all = { puzzlesStats: { historicalPuzzleStats: [{ timestamp: '1969-12-31T00:00:00Z', ratingOpen: 695, ratingClose: 695 }, { timestamp: '2014-01-06T08:00:00Z', ratingOpen: 695, ratingClose: 2505 }] } };
  assert.deepEqual(J(L.parseTacticsChart(all).map(p => p.y)), [2505]);
});

test('PGN: games pasted back to back without a blank line are split; promotions without "=" or in lower case are read', () => {
  const g = '[Event "a"]\n[White "x"]\n[Black "y"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n';
  assert.equal(L.splitPgn(g + g + g).length, 3);
  assert.equal(L.splitPgn(g + '\n' + g).length, 2);
  assert.equal(L.splitPgn('[Event "a"]\n\n[White "b"]\n\n1. e4 *').length, 1, 'a tag section split by a blank line stays one game');
  for (const san of ['a8=Q+', 'a8Q', 'a8=q', 'a8q'])
    assert.equal(L.parsePgn(`[SetUp "1"]\n[FEN "8/P7/8/8/8/8/8/k6K w - - 0 1"]\n\n1. ${san} Kb2 *`).plies.length, 2, san);
  assert.equal(L.parsePgn('[SetUp "1"]\n[FEN "8/P7/8/8/8/8/8/k6K w - - 0 1"]\n\n1. a8=N Kb2 *').plies[0].san, 'a8=N');
});

const JJ = v => JSON.parse(JSON.stringify(v));
test('days: calendar grid (Monday first), streaks and breaks, puzzle days', () => {
  const g = L.calendarGrid('2026-01-01', '2026-12-31');
  assert.equal(g.weeks.length, 53);
  assert.deepEqual(JJ(g.weeks[0].slice(0, 4)), [null, null, null, '2026-01-01'], '1 Jan 2026 is a Thursday');
  assert.equal(g.weeks.flat().filter(Boolean).length, 365);
  assert.deepEqual(JJ(g.months.map(m => m.month)), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const s = L.dayStreaks(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-10', '2026-12-11', '2026-12-12'], '2026-12-13');
  assert.deepEqual(JJ([s.longest.n, s.longest.from, s.current, s.longestBreak.n, s.longestBreak.from, s.longestBreak.to, s.active]), [3, '2026-12-01', 3, 6, '2026-12-04', '2026-12-09', 6]);
  assert.equal(L.dayStreaks(['2026-12-01'], '2026-12-13').current, 0, 'a streak ends after a day without play');
  assert.deepEqual(JJ(L.heatThresholds([1, 1, 2, 3, 5, 8, 13, 40])), [1, 1, 3, 8]);
  assert.equal(L.heatLevel(0, [1, 1, 3, 8]), 0); assert.equal(L.heatLevel(40, [1, 1, 3, 8]), 4);
  const t = new Date(2026, 11, 5, 12).getTime();
  const pd = L.puzzleDays([[t, 810], [t + 6e4, 800], [t + 12e4, 812], [t + 864e5, 820]]);
  assert.deepEqual(JJ([...pd.values()].map(e => [e.n, e.solved, e.net])), [[3, 2, 12], [1, 1, 8]]);
});

test('Chess.com day statistics: sessions, tilt, first game of the day, weekday × hour, highest accuracy needs 10 moves', () => {
  const at = (d, h, m) => Math.round(new Date(2026, 10, d, h, m).getTime() / 1000);
  const mk = (t, res, n = 30, acc = null, url = 'u' + t) => ({ url, end_time: t, rules: 'chess', time_class: 'blitz', white: { username: 'me', rating: 1000, result: res === 'win' ? 'win' : res === 'draw' ? 'agreed' : 'resigned' }, black: { username: 'x', rating: 1000, result: res === 'win' ? 'resigned' : res === 'draw' ? 'agreed' : 'win' }, accuracies: acc != null ? { white: acc, black: 50 } : undefined, pgn: Array.from({ length: n }, (_, i) => `${i + 1}. e4 e5`).join(' ') });
  // Monday 2 Nov 2026: a session of three (loss, win, win), then one game in the evening; Tuesday: one game
  const gs = [mk(at(2, 18, 0), 'loss', 4, 100), mk(at(2, 18, 10), 'win', 30, 91), mk(at(2, 18, 25), 'win', 30, 95.5), mk(at(2, 22, 0), 'draw'), mk(at(3, 9, 0), 'win', 12, 70)];
  const d = L.ccDayStats(gs, 'me');
  assert.equal(d.sessions.count, 3); assert.equal(d.sessions.longest.games, 3);
  assert.deepEqual(JJ([d.tilt.afterLoss, d.tilt.afterLossN, d.tilt.afterWin, d.tilt.afterWinN]), [1, 1, 1, 1]);
  assert.deepEqual(JJ([d.firstOfDay.first, d.firstOfDay.firstN]), [0.5, 2], 'first games: a loss and a win');
  assert.equal(d.punch[0][18].games, 3, 'Monday 18:00'); assert.equal(d.punch[1][9].games, 1, 'Tuesday 09:00');
  assert.deepEqual(JJ(d.topMonth), { month: '2026-11', games: 5 });
  const daily = L.ccDaily(gs, 'me');
  assert.deepEqual(JJ([...daily.values()].map(e => [e.key, e.games, e.win, e.draw, e.loss])), [['2026-11-02', 4, 2, 1, 1], ['2026-11-03', 1, 1, 0, 0]]);
  const a = L.ccAccuracyStats(gs, 'me', {});
  assert.equal(a.best.acc, 95.5, 'the 4-move game with 100 does not count for the highest');
  assert.equal(a.worst.acc, 70); assert.equal(a.eligible, 3); assert.equal(a.n, 4);
  assert.equal(L.ccAccuracyStats(gs, 'me', { [gs[3].url]: 99 }).best.acc, 99, "this app's accuracy is used when Chess.com has none");
  assert.equal(L.gamePlayerMoves({ pgn: '1. e4 {c} e5 (1... c5 2. Nf3) 2. Nf3 Nc6 3. Bb5 1-0' }, 'white'), 3);
  assert.equal(L.gamePlayerMoves({ pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 1-0' }, 'black'), 2);
});

test('opening catalogue: families, search by name / ECO / moves, your record', () => {
  const c = L.openingCatalogue();
  assert.ok(c.lines.length > 3000 && c.families.length > 100);
  const sic = c.byName.get('Sicilian Defense');
  assert.equal(sic.group, '1.e4'); assert.deepEqual(JJ(L.lineSans(sic.root.ucis)), ['e4', 'c5']);
  assert.equal(L.lineMovetext(['e4', 'c5', 'Nf3']), '1. e4 c5 2. Nf3');
  assert.ok(L.searchOpenings('najdorf').every(l => /Najdorf/.test(l.name)));
  assert.ok(L.searchOpenings('reti').some(l => l.name.startsWith('Réti Opening')), 'accents ignored');
  assert.ok(L.searchOpenings('B90').length && L.searchOpenings('b90').every(l => l.eco === 'B90'));
  const byMoves = L.searchOpenings('1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6');
  assert.equal(byMoves[0].name, 'Sicilian Defense: Najdorf Variation', 'moves (with numbers) find the lines that start with them, shortest first');
  assert.equal(L.searchOpenings('e4 nf6')[0].family, 'Alekhine Defense', 'lower-case piece letters work');
  const games = [{ opening: 'Sicilian Defense: Najdorf Variation', white: 'Me', black: 'x', result: '1-0' }, { opening: 'Sicilian Defense', white: 'x', black: 'me', result: '1-0' }, { opening: 'Sicilian Defense: Najdorf Variation', white: 'a', black: 'b', result: '0-1' }, { opening: 'French Defense', white: 'me', black: 'x', result: '1/2-1/2' }];
  assert.deepEqual(JJ(L.openingRecord(games, 'Sicilian Defense', new Set(['me']))), { games: 2, win: 1, draw: 0, loss: 1, white: 1, black: 1 });
  assert.equal(L.openingRecord(games, 'Sicilian Defense: Najdorf Variation', new Set(['me'])).games, 1);
});

test('Play bot: human-like move choice weights moves by how much they lose', () => {
  const seq = vals => { let i = 0; return () => vals[i++ % vals.length]; };
  const lines = [{ score: { cp: 50 }, pv: ['e2e4'] }, { score: { cp: 30 }, pv: ['d2d4'] }, { score: { cp: -400 }, pv: ['f2f3'] }];
  const moves = ['e2e4', 'd2d4', 'f2f3', 'a2a3', 'g1f3'].map(u => ({ uci: u, capture: false, check: false }));
  // tally over a deterministic sweep of random numbers
  const tally = temp => { const c = {}; for (let i = 0; i < 1000; i++) { const u = L.humanPick(lines, moves, { temp, wild: 0 }, seq([(i + 0.5) / 1000])); c[u] = (c[u] || 0) + 1; } return c; };
  const sloppy = tally(22), careful = tally(4);
  assert.ok(careful.e2e4 > careful.d2d4 && careful.d2d4 > 0, 'the best move is likeliest; a near-equal move is played too');
  assert.ok(!careful.f2f3, 'a careful player does not throw away 4 pawns');
  assert.ok(sloppy.f2f3 > 0 && sloppy.f2f3 < sloppy.e2e4, 'a beginner sometimes does');
  assert.ok(!careful.a2a3 && !sloppy.a2a3, 'moves the engine did not list are only played in "wild" moves');
  // a wild move prefers captures and checks
  const mv = [{ uci: 'a2a3', capture: false, check: false }, { uci: 'd1h5', capture: true, check: true }];
  const wild = {}; for (let i = 0; i < 100; i++) { const u = L.humanPick([], mv, { temp: 5, wild: 1 }, seq([0, (i + 0.5) / 100])); wild[u] = (wild[u] || 0) + 1; }
  assert.ok(wild.d1h5 > 3 * wild.a2a3);
  assert.equal(L.humanPick([], [], { temp: 5 }), null);
});
