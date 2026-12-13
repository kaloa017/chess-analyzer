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
