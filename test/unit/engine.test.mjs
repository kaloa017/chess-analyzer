// UCI engine integration, tested with a scripted fake engine (no Stockfish needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLogic } from '../helpers/load.mjs';
const L = loadLogic();
const J = v => JSON.parse(JSON.stringify(v));

// a transport whose engine answers each "go" with the scripted info lines, then bestmove
function fakeTransport(script) {
  const t = { sent: [], onLine: null, onDead: null, hold: false };
  t.send = cmd => {
    t.sent.push(cmd);
    const say = l => setTimeout(() => t.onLine && t.onLine(l), 0);
    if (cmd === 'uci') { say('id name FakeFish 1'); say('uciok'); }
    else if (cmd === 'isready') say('readyok');
    else if (cmd.startsWith('go')) {
      const lines = typeof script === 'function' ? script(t) : script;
      if (t.hold) { t.pending = lines; return; }
      for (const l of lines) say(l);
    } else if (cmd === 'stop' && t.pending) { for (const l of t.pending) say(l); t.pending = null; }
  };
  return t;
}
const mk = async script => { const t = fakeTransport(script); const e = new L.UciEngine(t, { id: 'fake', name: 'Fake' }); await e.init(2000); return { e, t }; };

test('UCI: bound scores are ignored, MultiPV lines come back in order, mate scores stay mate scores', async () => {
  const { e } = await mk([
    'info depth 10 multipv 1 score cp 50 lowerbound nodes 1 pv e2e4',
    'info depth 10 multipv 2 score cp 20 nodes 1 pv d2d4 d7d5',
    'info depth 10 multipv 1 score cp 35 nodes 1 pv e2e4 e7e5',
    'info depth 10 multipv 3 score mate -4 nodes 1 pv f2f3 e7e5',
    'info depth 10 multipv 1 score cp 999 upperbound nodes 1 pv a2a3',
    'bestmove e2e4 ponder e7e5']);
  const r = await e.analyse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 10, { multipv: 3 });
  assert.deepEqual(J(r.lines.map(l => [l.score, l.pv[0]])), [[{ cp: 35 }, 'e2e4'], [{ cp: 20 }, 'd2d4'], [{ mate: -4 }, 'f2f3']]);
  assert.equal(r.depth, 10); assert.equal(r.partial, false);
});

test('UCI: the position and history are sent with every search; MultiPV is only changed when needed', async () => {
  const { e, t } = await mk(['info depth 5 multipv 1 score cp 1 pv e7e5', 'bestmove e7e5']);
  await e.analyse('startfen', 5, { multipv: 2, moves: ['e2e4'] });
  await e.analyse('startfen', 5, { multipv: 2 });
  const pos = t.sent.filter(c => c.startsWith('position'));
  assert.deepEqual(pos, ['position fen startfen moves e2e4', 'position fen startfen']);
  assert.equal(t.sent.filter(c => c === 'setoption name MultiPV value 2').length, 1);
});

test('UCI: a stopped search is marked partial; cancelling one caller leaves other callers alone', async () => {
  const { e, t } = await mk(['info depth 3 multipv 1 score cp 10 pv e2e4', 'bestmove e2e4']);
  t.hold = true;
  const a = { stop: false }, b = { stop: false };
  const pa = e.analyse('fenA', 20, { signal: a });
  const pb = e.analyse('fenB', 20, { signal: b, priority: 0 });
  await new Promise(r => setTimeout(r, 10));
  a.stop = true; e.cancel(a);                       // stops the running search of A
  const ra = await pa;
  assert.equal(ra.partial, true, 'a stopped search must not be used as a final result');
  await new Promise(r => setTimeout(r, 10));
  t.hold = false; t.send('stop');                   // let B's search finish
  const rb = await pb;
  assert.equal(rb.partial, false);
  assert.ok(t.sent.includes('position fen fenB'), 'B still ran');
  // a queued job of a cancelled caller is rejected without running
  t.hold = true;
  const c = { stop: false };
  const p1 = e.analyse('fenC1', 20, { signal: b }), p2 = e.analyse('fenC2', 20, { signal: c });
  await new Promise(r => setTimeout(r, 10));
  c.stop = true; e.cancel(c);
  await assert.rejects(p2, err => err.name === 'AbortError');
  t.hold = false; t.send('stop');
  await p1;
  assert.ok(!t.sent.includes('position fen fenC2'), 'the cancelled job never reached the engine');
});

test('UCI: an engine that dies rejects the running search and later ones', async () => {
  const { e, t } = await mk([]);
  t.hold = true;
  const p = e.analyse('fen', 10);
  await new Promise(r => setTimeout(r, 5));
  t.onDead(new Error('crashed'));
  await assert.rejects(p, /crashed/);
  await assert.rejects(e.analyse('fen', 10), /crashed/);
});

test('analysis: a MultiPV line shallower than the main line is approximate and never used as the second-best move', async () => {
  const { e } = await mk([
    'info depth 16 multipv 1 score cp 40 pv e2e4 e7e5',
    'info depth 15 multipv 2 score cp 38 pv d2d4 d7d5',
    'bestmove e2e4']);
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const r = await L.evalPosition(e, fen, 16, { multipv: 2 });
  assert.equal(r.lines[1].approx, true);
  const pl = { uci: 'd2d4' };
  const ms = L.moveScores(r, { lines: [{ score: { cp: -10 }, pv: ['d7d5'] }] }, pl);
  assert.equal(ms.second, null, 'no exact second line');
  assert.equal(ms.hit, undefined, 'the played move is scored from its own search instead');
  assert.deepEqual(J(ms.afterSc), { cp: 10 });
  // an older saved review without the flag: the depth decides
  const old = { lines: [{ score: { cp: 40 }, pv: ['e2e4'], depth: 16 }, { score: { cp: 38 }, pv: ['d2d4'], depth: 15 }] };
  assert.equal(L.moveScores(old, { lines: [{ score: { cp: -10 }, pv: ['d7d5'] }] }, pl).second, null);
});

test('mate handling: mate scores are never read as centipawns, the mover keeps the sign, checkmate is 0/100', () => {
  assert.equal(L.scoreToCp({ mate: 3 }), 1000); assert.equal(L.scoreToCp({ mate: -1 }), -1000);
  assert.equal(L.scoreToCp({ mate: 0, cp: -1000 }), -1000);
  assert.ok(L.scoreToWin({ mate: 12 }) > L.scoreToWin({ cp: 900 }));
  assert.deepEqual(J(L.flipScore({ mate: 4 })), { mate: -4 });
  assert.deepEqual(J(L.flipScore({ cp: 35 })), { cp: -35 });
  assert.equal(L.scoreWin({ mate: 0, cp: -1 }), 0); assert.equal(L.scoreWin({ mate: 0, cp: 1 }), 100);
});

test('UCI watchdog: a search that never ends is stopped; an engine that ignores stop is declared dead', async () => {
  // 1. answers only after "stop"
  let { e, t } = await mk([]);
  e.graceMs = 30; t.hold = true;
  const p1 = e.analyse('fen', 10, { movetime: 20 });
  t.pending = ['info depth 4 multipv 1 score cp 12 pv e2e4', 'bestmove e2e4'];
  const r = await p1;
  assert.ok(t.sent.includes('stop'), 'stop was sent'); assert.equal(r.lines[0].pv[0], 'e2e4');
  // 2. never answers at all
  ({ e, t } = await mk([]));
  e.graceMs = 20; t.hold = true; t.send = (orig => cmd => { if (cmd !== 'stop') orig(cmd); else t.sent.push(cmd); })(t.send);
  await assert.rejects(e.analyse('fen', 10, { movetime: 10 }), /stopped responding/);
  assert.ok(e._dead, 'marked dead');
  await assert.rejects(e.analyse('fen', 10), /stopped responding/, 'later jobs fail at once');
});

test('UCI: a search stopped mid-iteration keeps one line per move, and the engine’s own move first when it was failing high', async () => {
  const { e } = await mk([
    'info depth 11 multipv 1 score cp 325 nodes 1 pv f1b5 c7c6',
    'info depth 11 multipv 2 score cp 300 nodes 1 pv d1f3 e7e6',
    'info depth 11 multipv 3 score cp 250 nodes 1 pv c2c3',
    'info depth 12 multipv 1 score cp 346 lowerbound nodes 1 pv d1f3',
    'info depth 12 multipv 2 score cp 310 nodes 1 pv f1b5 c7c6',
    'bestmove d1f3']);
  const r = await e.analyse('rnb1kb1r/ppp2pp1/7p/3P1q2/3PN3/8/PPP2PPP/R2QKBNR w KQkq - 1 8', 12, { multipv: 3 });
  assert.deepEqual(J(r.lines.map(l => [l.pv[0], l.depth])), [['d1f3', 12], ['f1b5', 12], ['c2c3', 11]]);
});
