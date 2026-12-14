// 3.18.2: the Chess.com profile scrolls on phones (Profile details used to leave the stats a few pixels); the activity
// calendar counts the games of the days it shows, not only those of the page's Period; fixes from the 14 Dec audits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, waitAnalysed, SHORT } from './helpers.mjs';

const DAY = 864e5, NOW = Date.now();
// one game every second day for 330 days, ending yesterday
function months() {
  const byMonth = new Map();
  for (let d = 1, i = 0; d <= 330; d += 2, i++) {
    const t = new Date(NOW - d * DAY); t.setHours(15, 0, 0, 0);
    const g = { url: 'https://www.chess.com/game/live/' + (9e6 + i), time_class: ['rapid', 'blitz', 'bullet'][i % 3], rules: 'chess', rated: true, end_time: Math.round(t.getTime() / 1000), time_control: '600', white: { username: 'Funny', rating: 1500 + (i % 9), result: i % 3 ? 'win' : 'resigned' }, black: { username: 'Opp' + (i % 7), rating: 1490, result: i % 3 ? 'resigned' : 'win' }, pgn: '[Event "x"]\n\n1. e4 e5 *' };
    const k = t.getUTCFullYear() + '/' + String(t.getUTCMonth() + 1).padStart(2, '0');
    if (!byMonth.has(k)) byMonth.set(k, []); byMonth.get(k).push(g);
  }
  return byMonth;
}
async function mockFunny(context, byMonth) {
  const rec = r => ({ last: { rating: r, date: Math.round(NOW / 1000) }, best: { rating: r + 80, date: Math.round(NOW / 1000) - 9e6 }, record: { win: 40, loss: 30, draw: 5 } });
  await context.route('https://api.chess.com/**', route => {
    const u = new URL(route.request().url()).pathname, json = b => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (/\/player\/funny$/.test(u)) return json({ username: 'Funny', name: 'Funny Person', joined: Math.round(NOW / 1000) - 400 * 86400, last_online: Math.round(NOW / 1000), followers: 12 });
    if (/\/player\/funny\/stats$/.test(u)) return json({ chess_rapid: rec(1500), chess_blitz: rec(1400), chess_bullet: rec(1300), chess_daily: rec(1600), tactics: { highest: { rating: 2100 }, lowest: { rating: 700 } } });
    if (/\/games\/archives$/.test(u)) return json({ archives: [...byMonth.keys()].sort().map(k => 'https://api.chess.com/pub/player/funny/games/' + k) });
    const m = /\/games\/(\d{4}\/\d{2})$/.exec(u); if (m) return json({ games: byMonth.get(m[1]) || [] });
    return json({});
  });
  await context.route('https://www.chess.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
}
async function openFunny(p, range) {
  await p.evaluate(() => showView('chesscom'));
  await p.fill('#ccQ', 'Funny'); await p.click('#ccGo');
  await p.waitForSelector('#ccRange');
  if (range) await p.selectOption('#ccRange', range);
  await p.waitForFunction(() => !CCV.loading && CCV.games.length > 0, null, { timeout: 30000 });
}

test('phones: the Chess.com profile scrolls to its end, also with Profile details open, and the tabs stay on top', { timeout: 120000 }, async () => {
  const byMonth = months(), { browser } = await launch();
  try {
    for (const [w, h] of [[390, 844], [375, 667]]) {
      const c = await browser.newContext({ viewport: { width: w, height: h } });
      await mockFunny(c, byMonth);
      const p = await openApp(c);
      await openFunny(p, '12');
      await p.click('#ccDetBtn');
      const r = await p.evaluate(async () => {
        const body = $('ccBody'), tabs = document.querySelector('#ccStats .cctabs');
        body.scrollTop = body.scrollHeight; await new Promise(r => setTimeout(r, 100));
        const last = [...document.querySelectorAll('#ccStats *')].filter(e => e.offsetParent).pop().getBoundingClientRect(), box = body.getBoundingClientRect();
        return { scrolls: body.scrollTop > 0, lastShown: last.bottom <= box.bottom + 1, tabsOnTop: Math.abs(tabs.getBoundingClientRect().top - box.top) < 2, page: document.scrollingElement.scrollHeight - innerHeight };
      });
      assert.deepEqual(r, { scrolls: true, lastShown: true, tabsOnTop: true, page: 0 }, `${w}x${h}`);
      await c.close();
    }
  } finally { await browser.close(); }
});

test('the activity calendar counts the games of the 12 months it shows, also when the Period is the last month', { timeout: 120000 }, async () => {
  const byMonth = months(), { browser } = await launch();
  try {
    const c = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await mockFunny(c, byMonth);
    const p = await openApp(c);
    await openFunny(p, '1');
    await p.click('.tabs button:has-text("Fun statistics")');
    await p.waitForSelector('#funCal .heat');
    await p.waitForFunction(() => !CCV.calTok && CCV.months.size >= 11, null, { timeout: 30000 });
    const r = await p.evaluate(() => ({ range: CCV.range, lit: document.querySelectorAll('#funCal .heatcells i[data-k][class*="l"]').length, sum: document.querySelector('#funCal .calsum').textContent }));
    assert.equal(r.range, '1', 'the page keeps its Period');
    assert.ok(r.lit >= 150, `${r.lit} days lit (one game every second day for 330 days): ${r.sum}`);
  } finally { await browser.close(); }
});

test('audit fixes: Elo tags stay text, a game without Black accuracy keeps the Library, Ctrl and Space reach the browser and buttons, the bot moves after a pause', { timeout: 240000 }, async () => {
  const { browser } = await launch();
  try {
    const c = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await c.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 6, deep: false }));
    const p = await openApp(c);
    // an Elo tag (from a file or share link) is shown as text in the Report, never run; Black has no move, so no accuracy
    await p.evaluate(pgn => importText(pgn), '[White "A"]\n[Black "B"]\n[WhiteElo "<img src=x onerror=window.__xss=1>"]\n[BlackElo "1500"]\n\n1. e4 *');
    await waitAnalysed(p);
    await p.evaluate(() => showTab('review'));
    await p.waitForTimeout(500);
    assert.equal(await p.evaluate(() => window.__xss), undefined, 'no script ran');
    assert.match(await p.evaluate(() => $('right').innerText), /<img src=x/);
    // the Library's Games tab still opens with that game in it
    await p.evaluate(() => showView('collection'));
    await p.waitForFunction(() => !/Loading your collection/.test($('colBody').textContent) && /–/.test($('colBody').textContent), null, { timeout: 15000 });
    assert.deepEqual(p.errors.filter(e => /toFixed/.test(e)), []);

    // Ctrl+F is the browser's (it used to flip the board); Space on a focused button presses it instead of autoplay
    await p.evaluate(pgn => { showView('review'); importText(pgn); }, SHORT);
    await p.waitForFunction(() => S.game && S.game.plies.length >= 4);
    await p.evaluate(() => goto(0));
    const flip = await p.evaluate(() => S.flip);
    await p.keyboard.press('Control+f');
    assert.equal(await p.evaluate(() => S.flip), flip);
    await p.focus('#rtabs [data-tab="moves"]'); await p.keyboard.press(' ');
    await p.waitForTimeout(1500);
    assert.equal(await p.evaluate(() => S.idx), 0, 'no autoplay');

    // Play: leave while the bot is thinking, come back: it moves
    await p.evaluate(() => showView('play'));
    await p.click('#plMode [data-m="bot"]');
    await p.waitForFunction(() => PL.mode === 'bot' && PL.pos.turn === PL.me && !PL.thinking);
    const before = await p.evaluate(() => PL.hist.length);
    await p.evaluate(() => { const legal = legalMoves(PL.pos); plPlay(legal.find(m => uciOf(m) === 'e2e4') || legal[0], 'me'); showView('review'); });
    await p.evaluate(() => showView('play'));
    await p.waitForFunction(n => PL.hist.length >= n + 2, before, { timeout: 30000 });
  } finally { await browser.close(); }
});

test('small phones: the Play controls scroll inside their card instead of running under the bottom bar', { timeout: 120000 }, async () => {
  const { browser } = await launch();
  try {
    const c = await browser.newContext({ viewport: { width: 320, height: 568 } });
    const p = await openApp(c);
    await p.evaluate(() => showView('play'));
    await p.click('#plMode [data-m="bot"]');
    await p.evaluate(() => { PL.botSetOpen = true; renderPlay(); const d = document.querySelector('.plbotset'); if (d) d.open = true; });
    await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const b = document.querySelector('#view-play .vsheetbtn').getBoundingClientRect(); return { btn: b.bottom <= innerHeight - 56 && b.top >= 0, page: document.scrollingElement.scrollHeight - innerHeight }; });
    assert.deepEqual(r, { btn: true, page: 0 });
  } finally { await browser.close(); }
});
