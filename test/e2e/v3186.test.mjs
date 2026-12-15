// 3.18.6: no long pauses left in the statistics. The Library lists the saved reviews and reads only those it needs; the
// Chess.com charts and Fun statistics are drawn in steps, a task each (Fun statistics keep what they show while they
// are worked out again, marked aria-busy, and show a spinner only while the games are read the first time); big charts
// and Reduce motion skip the charts' entrance animation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { launch, openApp, waitAnalysed, SHORT, OPERA } from './helpers.mjs';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const axeRun = p => p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`));
// axe reads the colours as they are on screen: let slide-ins and fades finish first (spinners turn for ever)
const settle = p => p.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().iterations === Infinity));
const settings = context => context.addInitScript(() => { if (!localStorage.getItem('ca.settings')) localStorage.setItem('ca.settings', JSON.stringify({ depth: 6, deep: false })); });

const NOW = Date.now();
const SAN = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(' ');
// `n` months of `per` games each, ending now, with PGNs like Chess.com's (as in v3185.test.mjs)
function archive(n, per) {
  const byMonth = new Map();
  for (let m = 0; m < n; m++) {
    const d0 = new Date(NOW); d0.setUTCDate(1); d0.setUTCHours(0, 0, 0, 0); d0.setUTCMonth(d0.getUTCMonth() - m);
    const k = d0.getUTCFullYear() + '/' + String(d0.getUTCMonth() + 1).padStart(2, '0'), games = [];
    for (let i = 0; i < per; i++) {
      const t = Math.round(d0.getTime() / 1000) + Math.floor((i / per) * 27 * 86400) + 3600;
      if (t * 1000 > NOW) continue;
      const me = i % 2 === 0, res = i % 3 === 0 ? '0-1' : '1-0', opp = 'Opp' + (i % 11), day = new Date(t * 1000).toISOString().slice(0, 10).replace(/-/g, '.');
      const plies = 8 + (i % 25), mv = SAN.slice(0, plies).map((s, j) => (j % 2 ? `${(j + 1) / 2}... ` : `${j / 2 + 1}. `) + `${s} {[%clk 0:0${9 - (j % 9)}:1${j % 10}.${j % 10}]}`).join(' ');
      games.push({ url: `https://www.chess.com/game/live/${7e8 + m * 1000 + i}`, time_class: ['rapid', 'blitz', 'bullet'][i % 3], rules: 'chess', rated: true, end_time: t, time_control: '600',
        accuracies: i % 4 ? { white: 80 + (i % 15), black: 70 + (i % 20) } : undefined,
        white: { username: me ? 'Funny' : opp, rating: 1500 + (i % 9), result: (res === '1-0') ? 'win' : 'resigned' }, black: { username: me ? opp : 'Funny', rating: 1490, result: (res === '0-1') ? 'win' : 'resigned' },
        pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "${day}"]\n[White "${me ? 'Funny' : opp}"]\n[Black "${me ? opp : 'Funny'}"]\n[Result "${res}"]\n[ECOUrl "https://www.chess.com/openings/Philidor-Defense-3.d4-Bg4"]\n[TimeControl "600"]\n[StartTime "10:00:00"]\n[EndDate "${day}"]\n[EndTime "10:0${i % 10}:00"]\n\n${mv} ${res}` });
    }
    byMonth.set(k, games);
  }
  return byMonth;
}
async function mock(context, byMonth, delay) {
  const rec = r => ({ last: { rating: r, date: Math.round(NOW / 1000) }, best: { rating: r + 80, date: Math.round(NOW / 1000) - 9e6 }, record: { win: 40, loss: 30, draw: 5 } });
  await context.route('https://api.chess.com/**', async route => {
    const u = new URL(route.request().url()).pathname, json = b => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (/\/player\/funny$/.test(u)) return json({ username: 'Funny', name: 'Funny Person', joined: Math.round(NOW / 1000) - 4 * 365 * 86400, last_online: Math.round(NOW / 1000), followers: 12 });
    if (/\/player\/funny\/stats$/.test(u)) return json({ chess_rapid: rec(1500), chess_blitz: rec(1400), chess_bullet: rec(1300) });
    if (/\/games\/archives$/.test(u)) return json({ archives: [...byMonth.keys()].sort().map(k => 'https://api.chess.com/pub/player/funny/games/' + k) });
    const m = /\/games\/(\d{4}\/\d{2})$/.exec(u);
    if (m) { await new Promise(r => setTimeout(r, delay)); return json({ games: byMonth.get(m[1]) || [] }); }
    return json({});
  });
  await context.route('https://www.chess.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
}
async function openFunny(p) {
  await p.evaluate(() => showView('chesscom'));
  await p.fill('#ccQ', 'Funny'); await p.click('#ccGo');
  await p.waitForSelector('#ccRange');
  await p.waitForFunction(() => CCV.archives && !CCV.loading && CCV.games.length > 0, null, { timeout: 60000 });
}

test('Library statistics list the reviews and read only those they need; a newest review without moves falls back to the one before; the chart comes after the numbers', { timeout: 300000 }, async () => {
  const { browser, context } = await launch();
  try {
    await settings(context);
    const p = await openApp(context);
    // dated copies of the two test games, so the accuracy chart has points
    await p.evaluate(pgn => importText(pgn), SHORT.replace('[White', '[UTCDate "2024.03.01"]\n[UTCTime "12:00:00"]\n[White'));
    await waitAnalysed(p);
    await p.evaluate(pgn => importText(pgn), OPERA.replace('[Date "1858.??.??"]', '[Date "2024.03.02"]\n[UTCDate "2024.03.02"]\n[UTCTime "12:00:00"]'));
    await p.waitForFunction(() => S.game && S.game.plies.length > 20);
    await waitAnalysed(p);
    await p.waitForFunction(async () => (await Store.allGames()).length === 2 && (await Store.allReviews()).length === 2);
    await p.evaluate(() => {
      window.__reads = { allReviews: 0, reviewIndex: 0, reviewsByKey: 0, keys: 0, getReview: 0 };
      for (const k of ['allReviews', 'reviewIndex', 'reviewsByKey', 'getReview']) { const f = Store[k]; Store[k] = (...a) => { window.__reads[k]++; if (k === 'reviewsByKey') window.__reads.keys += a[0].length; return f(...a); }; }
    });
    await p.evaluate(() => showView('collection'));
    await p.waitForSelector('#colBody table.savedg');
    await p.evaluate(() => {
      // one entry per batch of changes (one per task): are the numbers there, is the chart drawn
      window.__batches = [];
      new MutationObserver(() => window.__batches.push([!!document.querySelector('#colBody .stats'), !!document.querySelector('#libAcc canvas')])).observe(document.getElementById('colBody'), { childList: true, subtree: true });
    });
    await p.click('#coltabs [data-ctab="stats"]');
    await p.waitForSelector('#libAcc canvas');
    assert.deepEqual(await p.evaluate(() => window.__reads), { allReviews: 0, reviewIndex: 1, reviewsByKey: 1, keys: 2, getReview: 0 }, 'the keys are listed, then each game’s review is read once');
    assert.match(await p.locator('#colBody .stat').first().innerText(), /Analysed games\s+2/i);
    const b = await p.evaluate(() => window.__batches), nums = b.findIndex(x => x[0]);
    assert.ok(nums >= 0 && !b[nums][1] && b.slice(nums).some(x => x[1]), `the numbers come in a task before the chart: ${JSON.stringify(b)}`);
    // a newer review without moves (an interrupted save could leave one) falls back to the older, complete review;
    // only that game is read again
    await p.evaluate(async () => {
      const [r] = await Store.allReviews();
      await withStore('reviews', 'readwrite', s => { s.put({ ...r, key: r.gid + '|test-newer', saved: Date.now() + 1000, data: { ...r.data, moves: null } }); });
      for (const k of Object.keys(window.__reads)) window.__reads[k] = 0;
      C.hist = null;
    });
    await p.click('#coltabs [data-ctab="games"]'); await p.waitForSelector('#colBody table.savedg');
    await p.click('#coltabs [data-ctab="stats"]'); await p.waitForSelector('#libAcc canvas');
    assert.deepEqual(await p.evaluate(() => window.__reads), { allReviews: 0, reviewIndex: 1, reviewsByKey: 1, keys: 1, getReview: 1 });
    assert.match(await p.locator('#colBody .stat').first().innerText(), /Analysed games\s+2/i);
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('charts skip the entrance animation when they are big or Reduce motion is on; small charts keep it', async () => {
  const { browser, context } = await launch();
  try {
    const p = await openApp(context);
    const r = await p.evaluate(() => {
      const host = document.createElement('div'); host.style.width = '600px'; document.body.appendChild(host);
      const day = i => Date.UTC(2024, 0, 1) + i * 864e5;
      const animated = n => { timeChart(host, { series: [{ name: 'A', color: '#86b54f', points: Array.from({ length: n }, (_, i) => ({ x: day(i), y: 1500 + (i % 40) })) }], daily: true }); return host._chart.options.animation !== false; };
      const out = { small: animated(60), big: animated(1000) };
      SET.reduceMotion = true; out.reduced = animated(60); SET.reduceMotion = false;
      out.again = animated(60);
      destroyChart(host); host.remove();
      return out;
    });
    assert.deepEqual(r, { small: true, big: false, reduced: false, again: true });
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('Ratings & stats draws each chart in a task of its own, and a newer drawing replaces an older one before it draws', { timeout: 120000 }, async () => {
  const { browser, context } = await launch();
  try {
    await mock(context, archive(6, 20), 0);
    const p = await openApp(context);
    await openFunny(p);
    await p.evaluate(() => {
      window.__batches = [];
      new MutationObserver(() => window.__batches.push(['chRating', 'chAcc', 'chPeriod'].filter(id => document.querySelector(`#${id} canvas`)).length)).observe(document.getElementById('ccStats'), { childList: true, subtree: true });
    });
    await p.click('[data-cct="stats"]');
    await p.waitForSelector('#chPeriod canvas');
    const b = await p.evaluate(() => window.__batches);
    assert.equal(b[b.length - 1], 3);
    assert.ok(b.every((n, i) => i === 0 || n - b[i - 1] <= 1) && b.includes(1) && b.includes(2), `one chart per task: ${JSON.stringify(b)}`);
    const drawn = await p.evaluate(async () => {
      let n = 0; const tc = timeChart, bc = barChart;
      window.timeChart = (...a) => { n++; return tc(...a); }; window.barChart = (...a) => { n++; return bc(...a); };
      try {
        const gs = ccFilterNow();
        drawCcCharts(gs); drawCcCharts(gs);
        await new Promise(r => setTimeout(r, 500));
        return n;
      } finally { window.timeChart = tc; window.barChart = bc; }
    });
    assert.equal(drawn, 3, 'three charts, not six: the first drawing gave way to the second');
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('Fun statistics: a spinner while the games are read (axe passes), then the cards; redraws while months load keep the cards (aria-busy) with no spinner in between', { timeout: 300000 }, async () => {
  const byMonth = archive(40, 30), total = [...byMonth.values()].reduce((a, v) => a + v.length, 0);
  const { browser } = await launch();
  try {
    for (const viewport of [{ width: 1400, height: 950 }, { width: 390, height: 844 }]) {
      const c = await browser.newContext({ viewport });
      await mock(c, byMonth, 60);
      const p = await openApp(c);
      await p.addScriptTag({ content: AXE });
      await openFunny(p);
      // fresh copies of the games have no PGN facts yet; the reading waits until the waiting state has been checked
      await p.evaluate(() => {
        CCV.games = CCV.games.map(g => ({ ...g }));
        const w = warmPgnFacts;
        window.warmPgnFacts = async (...a) => { await new Promise(r => { window.__go = r; }); window.warmPgnFacts = w; return w(...a); };
      });
      await p.click('[data-cct="fun"]');
      await p.waitForSelector('#ccFun[aria-busy="true"] .spin');
      assert.match(await p.textContent('#ccFun'), /Reading the games/);
      await settle(p);
      assert.deepEqual(await axeRun(p), [], `${viewport.width} px: while the games are read`);
      await p.evaluate(() => window.__go());
      await p.waitForSelector('#ccFun:not([aria-busy]) .fun');
      await p.waitForSelector('#funHours canvas');
      await settle(p);
      assert.deepEqual(await axeRun(p), [], `${viewport.width} px: the cards`);
      await p.evaluate(() => {
        window.__spin = 0; window.__busy = 0;
        new MutationObserver(() => { const f = document.getElementById('ccFun'); if (!f) return; if (f.querySelector('.spin')) window.__spin++; if (f.getAttribute('aria-busy')) window.__busy++; })
          .observe(document.getElementById('ccStats'), { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
      });
      await p.selectOption('#ccRange', 'all');
      await p.waitForFunction(n => !CCV.loading && CCV.games.length === n, total, { timeout: 120000 });
      await p.waitForFunction(n => !!document.querySelector('#ccFun:not([aria-busy]) .fun') && document.querySelector('#ccStats .panelhd').textContent.includes(`from the ${n} games`), total, { timeout: 30000 });
      const r = await p.evaluate(() => ({ spin: window.__spin, busy: window.__busy }));
      assert.equal(r.spin, 0, `${viewport.width} px: no spinner while months load: the cards stay until the new ones are ready`);
      assert.ok(r.busy > 0, `${viewport.width} px: the box is marked busy meanwhile`);
      assert.deepEqual(p.errors, []);
      await c.close();
    }
  } finally { await browser.close(); }
});
