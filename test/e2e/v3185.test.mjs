// 3.18.5: Chess.com statistics with a large archive. While months load, Fun statistics (and Ratings & stats) are
// redrawn about once a second, not after every month, and in full when loading ends. The loading line still moves
// on with every month, and its Stop button keeps the keyboard focus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp } from './helpers.mjs';

const NOW = Date.now();
const SAN = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(' ');
// `n` months of `per` games each, ending now, with PGNs like Chess.com's (clock comments, start and end times)
function archive(n = 40, per = 30) {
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
        pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "${day}"]\n[White "${me ? 'Funny' : opp}"]\n[Black "${me ? opp : 'Funny'}"]\n[Result "${res}"]\n[ECOUrl "https://www.chess.com/openings/Philidor-Defense-3.d4-Bg4"]\n[TimeControl "600"]\n[StartTime "14:50:00"]\n[EndTime "15:0${i % 10}:00"]\n\n${mv} ${res}\n` });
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

test('loading All time with Fun statistics open: redrawn about once a second, not per month, and in full at the end', { timeout: 180000 }, async () => {
  const byMonth = archive(), total = [...byMonth.values()].reduce((a, v) => a + v.length, 0);
  const { browser, context } = await launch();
  try {
    await mock(context, byMonth, 60);
    const p = await openApp(context);
    await openFunny(p);
    await p.click('[data-cct="fun"]');
    await p.waitForFunction(() => document.querySelector('#funCal') && document.querySelector('#funCal').children.length > 0);
    const before = await p.evaluate(() => CCV.months.size);
    await p.evaluate(() => {
      window.__draws = 0; window.__lines = new Set();
      const fun = renderFunStats;
      window.renderFunStats = gs => { window.__draws++; return fun(gs); };
      new MutationObserver(() => { if (CCV.loading) window.__lines.add(CCV.loading); }).observe(document.getElementById('ccLoadMsg'), { childList: true, subtree: true, characterData: true });
      window.__t0 = performance.now();
    });
    await p.selectOption('#ccRange', 'all');
    await p.waitForFunction(n => !CCV.loading && CCV.games.length === n, total, { timeout: 120000 });
    // (since 3.18.6 the cards follow the header a moment later: they are worked out in steps, and the box is aria-busy
    // until the last step is done)
    await p.waitForFunction(n => { const h = document.querySelector('#ccStats .panelhd'); return !!(h && document.querySelector('#ccFun:not([aria-busy]) .fun') && h.textContent.includes(`from the ${n} games`)); }, total, { timeout: 30000 });
    const r = await p.evaluate(() => ({ draws: window.__draws, ms: performance.now() - window.__t0, lines: [...window.__lines] }));
    const loaded = byMonth.size - before;
    assert.ok(loaded >= 30, `months loaded: ${loaded}`);
    assert.ok(r.draws >= 2 && r.draws <= 2 + Math.ceil(r.ms / 1000), `Fun statistics drawn ${r.draws} times in ${Math.round(r.ms)} ms for ${loaded} months`);
    for (let k = 1; k <= loaded; k++) assert.ok(r.lines.some(l => l.endsWith(`(${k}/${loaded})…`)), `the loading line showed month ${k} of ${loaded}: ${r.lines.slice(0, 3).join(' | ')}`);
    assert.match(await p.textContent('#ccLoadMsg'), new RegExp(`^${total} games loaded from ${byMonth.size} of ${byMonth.size} monthly archives`));
    // drawn again from what each game's PGN gave the first time: the same cards
    const cards = await p.evaluate(() => [...document.querySelectorAll('#ccFun .fun')].map(e => e.textContent).join('\n'));
    await p.click('[data-cct="games"]'); await p.click('[data-cct="fun"]');
    await p.waitForSelector('#ccFun:not([aria-busy]) .fun');
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#ccFun .fun')].map(e => e.textContent).join('\n')), cards);
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

// (phones hide the loading line and its Stop button to save room, since 3.11.1)
test('the Stop button keeps the keyboard focus while months load', { timeout: 180000 }, async () => {
  const byMonth = archive(30, 10);
  const { browser } = await launch();
  try {
    for (const viewport of [{ width: 1400, height: 950 }, { width: 800, height: 700 }]) {
      const c = await browser.newContext({ viewport });
      await mock(c, byMonth, 300);
      const p = await openApp(c);
      await openFunny(p);
      await p.selectOption('#ccRange', 'all');
      await p.waitForSelector('#ccStop');
      await p.focus('#ccStop');
      const first = await p.textContent('#ccLoadMsg .cclt');
      await p.waitForFunction(t => document.querySelector('#ccLoadMsg .cclt') && document.querySelector('#ccLoadMsg .cclt').textContent !== t, first, { timeout: 30000 });
      assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.id), 'ccStop', `${viewport.width} px: focus stays on Stop after the next month`);
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => !CCV.loading, null, { timeout: 30000 });
      const msg = await p.textContent('#ccLoadMsg'), m = /(\d+) of (\d+) monthly archives/.exec(msg);
      assert.ok(m && +m[1] < +m[2], `${viewport.width} px: stopped part-way: ${msg}`);
      assert.deepEqual(p.errors, []);
      await c.close();
    }
  } finally { await browser.close(); }
});
