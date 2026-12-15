// End-to-end tests in a real Chromium browser (Brave by default) against the built single file.
// Run: npm run test:e2e   (set BROWSER_PATH to use another Chromium-based browser)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launch, openApp, importPgn, waitAnalysed, OPERA, SHORT, BROWSER, APP_URL } from './helpers.mjs';

const FAST = { depth: 10, deep: false };      // keep browser tests quick
let browser, context, page;
const setFast = ctx => ctx.addInitScript(s => { if (!localStorage.getItem('ca.settings')) localStorage.setItem('ca.settings', s); }, JSON.stringify(FAST));

before(async () => { ({ browser, context } = await launch()); await setFast(context); page = await openApp(context); });
after(async () => { if (browser) await browser.close(); });

test('browser found', () => assert.ok(BROWSER, 'no browser'));

test('import → progressive analysis → finished review without console errors', async () => {
  assert.equal(await page.locator('#dlg').evaluate(d => d.open), false, 'no import pop-up at start-up');
  await page.waitForSelector('#panel .qs');                                                  // the quick start instead
  await importPgn(page, OPERA);
  await page.waitForFunction(() => S.res && S.res.partial, null, { timeout: 60000 });       // partial results first
  assert.equal(await page.locator('#runbar').isVisible(), true);
  await waitAnalysed(page);
  const r = await page.evaluate(() => ({ n: S.res.moves.length, plies: S.game.plies.length, acc: S.res.accuracy, bril: S.res.counts.w.brilliant, run: document.getElementById('runbar').hidden }));
  assert.equal(r.n, r.plies);
  assert.ok(r.acc.w > 85 && r.acc.w > r.acc.b, 'Morphy is more accurate');
  assert.ok(r.bril >= 1, 'Opera game has a brilliant move');
  assert.equal(r.run, true, 'progress bar hidden after finishing');
  await page.click('#rtabs [data-tab="moves"]');
  assert.equal(await page.locator('#panel .mr').count(), r.plies);
  // compact list: explanations live in their own tab; double-click a move or press E to read it
  assert.equal(await page.locator('#coach').count(), 0);
  await page.click('#panel .mr[data-i="3"]');
  assert.equal(await page.evaluate(() => S.idx), 3);
  assert.equal(await page.locator('.mdetail').count(), 0, 'no inline details by default');
  await page.keyboard.press('e');
  assert.equal(await page.evaluate(() => S.tab), 'explain');
  assert.match(await page.locator('#coach').innerText(), /—/);
  await page.keyboard.press('e');
  assert.equal(await page.evaluate(() => S.tab), 'moves');
  await page.dblclick('#panel .mr[data-i="4"]');
  assert.equal(await page.evaluate(() => S.tab), 'explain');
  await page.click('#rtabs [data-tab="moves"]');
  assert.ok(await page.locator('.minsights .insight').count() >= 1, 'insights under the move list');
  await page.click('#rtabs [data-tab="review"]');
  await page.click('.kmom >> nth=0');
  assert.ok(await page.evaluate(() => S.idx > 0));
  assert.deepEqual(page.errors, []);
});

test('navigation, keyboard and engine lines', async () => {
  await page.click('#rtabs [data-tab="moves"]');
  await page.evaluate(() => goto(0));
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(() => S.idx), 2);
  await page.keyboard.press('End');
  assert.equal(await page.evaluate(() => S.idx), await page.evaluate(() => S.game.plies.length));
  await page.keyboard.press('Home');
  await page.waitForFunction(() => S.lines && !S.lines.pending && !S.lines.prelim && S.lines.lines.length >= 2, null, { timeout: 30000 });
  assert.equal(await page.locator('#lines .line').count(), 1, 'focus mode: one engine line');
  await page.click('#lines [data-colk]');
  assert.ok(await page.locator('#lines .line').count() >= 2, 'expanded: three lines');
  await page.keyboard.press('f');
  assert.equal(await page.evaluate(() => S.flip), true);
  await page.keyboard.press('f');
});

test('clicking an engine-line move explores the variation, Esc returns', async () => {
  await page.evaluate(() => goto(5));
  await page.waitForFunction(() => S.lines && S.lines.lines.length && document.querySelectorAll('#lines .lm').length > 2, null, { timeout: 30000 });
  await page.click('#lines .line >> nth=1 >> .lm >> nth=1');     // second move of the second line
  const v = await page.evaluate(() => ({ at: S.v && S.v.at, base: S.v && S.v.base, bar: !document.getElementById('varbar').hidden }));
  assert.equal(v.at, 2); assert.equal(v.base, 5); assert.equal(v.bar, true);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(() => S.v.at), 1);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => S.v), null);
  assert.equal(await page.evaluate(() => S.idx), 5);
});

test('own move on the board is evaluated and can be undone', async () => {
  await page.evaluate(() => goto(0));
  await page.click('.sq[data-sq="11"]');           // d2
  assert.ok(await page.locator('.tgt').count() >= 2, 'legal target dots');
  await page.click('.sq[data-sq="27"]');           // d4
  await page.waitForFunction(() => S.v && S.v.moves[0] && S.v.moves[0].evalr, null, { timeout: 30000 });
  const m = await page.evaluate(() => ({ san: S.v.moves[0].san, cls: S.v.moves[0].evalr.rec.cls, txt: document.getElementById('coach').textContent }));
  assert.equal(m.san, 'd4');
  assert.match(m.txt, /Your move/);
  // drag a reply for Black
  const b = await page.locator('#board').boundingBox(), q = b.width / 8;
  const at = (f, r) => ({ x: b.x + (f + 0.5) * q, y: b.y + (7 - r + 0.5) * q });
  const g8 = at(6, 7), f6 = at(5, 5);
  await page.mouse.move(g8.x, g8.y); await page.mouse.down(); await page.mouse.move(f6.x, f6.y, { steps: 6 }); await page.mouse.up();
  await page.waitForFunction(() => S.v && S.v.moves.length === 2 && S.v.moves[1].evalr, null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => S.v.moves[1].san), 'Nf6');
  await page.click('#vUndo');
  assert.equal(await page.evaluate(() => S.v.moves.length), 1);
  await page.click('#vBack');
  assert.equal(await page.evaluate(() => S.v), null);
});

test('threat view finds a threat and draws arrows', async () => {
  // after 9...b5 the knight sacrifice Nxb5 is coming; show Black's view after White's 9th move: position after 8...c6, White to move — use ply 17 (9.Bg5) so Black to move, threats are White's
  await page.evaluate(() => goto(17));
  await page.check('#tThreats', { force: true });
  await page.waitForFunction(() => S.threatRes && S.threatRes.fen === curFen() && !S.threatRes.pending, null, { timeout: 30000 });
  const t = await page.evaluate(() => ({ r: S.threatRes.r, box: !!document.querySelector('#coach .threatbox'), arrows: document.querySelectorAll('#arrows g').length }));
  assert.ok(t.box, 'threat box shown');
  if (t.r && t.r.threats) assert.ok(t.arrows >= 1, 'threat arrows');
  await page.uncheck('#tThreats', { force: true });
  assert.equal(await page.evaluate(() => S.threats), false);
});

test('retry mistakes: reveal and summary', async () => {
  await page.click('#bRetry');
  const r0 = await page.evaluate(() => ({ on: !!S.retry, n: S.retry.list.length, i: S.retry.i, idx: S.idx }));
  assert.ok(r0.on && r0.n >= 1);
  assert.equal(r0.idx, r0.i, 'board shows position before the mistake');
  assert.equal(await page.locator('#board .badge').count(), 0, 'no badge giving the answer away');
  // play the engine's move -> correct
  const best = await page.evaluate(() => S.res.moves[S.retry.i].bestUci);
  const sq = s => (s.charCodeAt(1) - 49) * 8 + (s.charCodeAt(0) - 97);
  await page.click(`.sq[data-sq="${sq(best.slice(0, 2))}"]`); await page.click(`.sq[data-sq="${sq(best.slice(2, 4))}"]`);
  await page.waitForFunction(() => S.retry.locked && S.retry.results[S.retry.k] === 'solved');
  assert.match(await page.locator('#coach').textContent(), /Correct/);
  while (await page.locator('#rNext').count()) {
    await page.click('#rNext');
    if (await page.locator('#rShow').count()) await page.click('#rShow');
  }
  assert.match(await page.locator('#coach').textContent(), /solved/i);
  await page.click('#rExit');
  assert.equal(await page.evaluate(() => S.retry), null);
});

test('PDF export downloads a valid PDF', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#bPdf')]);
  const p = await dl.path(), buf = readFileSync(p);
  assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
  assert.match(buf.subarray(-6).toString(), /%%EOF/);
  assert.ok(buf.length > 20000, 'includes diagrams');
  assert.match(dl.suggestedFilename(), /^review_Paul_Morphy_vs_.*\.pdf$/);
});

test('saved review reloads instantly after a page reload; no duplicate rows', async () => {
  await page.reload(); await page.waitForFunction(() => typeof S === 'object');
  await importPgn(page, OPERA);
  await page.waitForFunction(() => S.res && S.fromSaved, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => S.running), null, 'no re-analysis');
  // re-import a re-formatted copy (comments + different whitespace) -> same game id
  await importPgn(page, OPERA.replace('1. e4', '1. e4 {King pawn}').replace(/\n\n/, '\n\n\n'));
  await page.waitForFunction(() => S.res && S.fromSaved, null, { timeout: 15000 });
  const c = await page.evaluate(async () => ({ games: await Store.count('games'), moves: await Store.count('moves'), plies: S.game.plies.length, reviews: await Store.count('reviews') }));
  assert.equal(c.games, 1); assert.equal(c.moves, c.plies); assert.equal(c.reviews, 1);
  // force re-analysis still keeps a single game + one review per config
  await page.click('#bReanalyse');
  await waitAnalysed(page);
  const c2 = await page.evaluate(async () => ({ games: await Store.count('games'), moves: await Store.count('moves'), reviews: await Store.count('reviews') }));
  assert.deepEqual(c2, { games: 1, moves: c.moves, reviews: 1 });
});

test('collection shows categories, filters and opens a move', async () => {
  await importPgn(page, SHORT);
  await waitAnalysed(page);
  await page.click('#nav [data-view="collection"]');
  await page.click('#coltabs [data-ctab="moves"]');
  await page.waitForSelector('.ccard');
  const bl = Number(await page.locator('.ccard[data-cls="brilliant"] b').textContent());
  assert.ok(bl >= 1);
  await page.click('.ccard[data-cls="brilliant"]');
  await page.waitForSelector('.mcard');
  assert.equal(await page.locator('.mcard').count(), bl);
  await page.click('summary');
  await page.fill('#fOpp', 'zzzz-nobody');
  await page.waitForSelector('#colList .empty');
  await page.click('#fReset');
  await page.waitForSelector('.mcard');
  await page.click('#coltabs [data-ctab="games"]');
  assert.equal(await page.locator('[data-open]').count(), 2);
  await page.click('#coltabs [data-ctab="moves"]');
  await page.click('.ccard[data-cls="brilliant"]');
  await page.click('.mcard >> nth=0');
  await page.waitForFunction(() => S.view === 'review' && S.game.headers.White === 'Paul Morphy' && S.res && S.fromSaved);
  assert.equal(await page.evaluate(() => S.res.moves[S.idx - 1].cls), 'brilliant');
  // collection persists across a reload
  await page.reload(); await page.waitForFunction(() => typeof S === 'object');
  await page.keyboard.press('Escape');
  await page.click('#nav [data-view="collection"]');
  await page.click('#coltabs [data-ctab="moves"]');
  await page.waitForSelector('.ccard');
  assert.equal(Number(await page.locator('.ccard[data-cls="brilliant"] b').textContent()), bl);
});

test('share link opens the same game and position in a fresh browser profile', async () => {
  await page.click('#nav [data-view="review"]');
  await importPgn(page, OPERA);
  await page.waitForFunction(() => S.res && S.fromSaved);
  await page.evaluate(() => goto(10));
  await page.click('#bShare');
  await page.waitForFunction(() => document.getElementById('shareDlg').open);
  const url = await page.inputValue('#shareUrl');
  assert.match(url, /#review=[A-Za-z0-9_-]+$/);
  await page.click('#shareClose');
  const { browser: b2, context: c2 } = await launch(); await setFast(c2);
  try {
    const p2 = await openApp(c2, url);
    await p2.waitForFunction(() => S.game && S.game.plies.length === 33, null, { timeout: 15000 });
    assert.equal(await p2.evaluate(() => S.idx), 10);
    assert.equal(await p2.evaluate(() => S.game.headers.White), 'Paul Morphy');
    assert.equal(await p2.evaluate(() => location.hash), '');
    const bad = await openApp(c2, APP_URL + '#review=AAAA_broken');
    await bad.waitForFunction(() => document.getElementById('toast').textContent.includes('invalid'));
    assert.deepEqual(p2.errors, []);
  } finally { await b2.close(); }
});

test('settings apply immediately and persist', async () => {
  await page.click('#nav [data-view="settings"]');
  await page.selectOption('#set_theme', 'light');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  await page.click('[data-board="blue"]');
  await page.click('label:has(#set_evalBar)');
  assert.equal(await page.evaluate(() => document.body.classList.contains('no-evalbar')), true);
  await page.reload(); await page.waitForFunction(() => typeof S === 'object');
  const s = await page.evaluate(() => ({ t: document.documentElement.dataset.theme, b: SET.board, e: SET.evalBar, light: getComputedStyle(document.documentElement).getPropertyValue('--light').trim() }));
  assert.deepEqual(s, { t: 'light', b: 'blue', e: false, light: '#dee3e6' });
  await page.keyboard.press('Escape');
  await page.click('#nav [data-view="settings"]');
  await page.click('#setReset').catch(() => {});
  page.once('dialog', d => d.accept());
  await page.click('#setReset');
  await page.waitForFunction(() => SET.theme === 'dark' && SET.evalBar === true);
  await page.evaluate(s => { Object.assign(SET, s); saveSettings(SET); }, FAST);
});

/* ---------- Chess.com (network mocked with the API's response shapes) ---------- */
const now = Math.floor(Date.now() / 1000), ym = new Date().toISOString().slice(0, 7).replace('-', '/');
const ccGame = (k, white, black, wres, bres, cls) => ({
  url: `https://www.chess.com/game/live/${1000 + k}`, end_time: now - k * 86400, time_class: cls, rules: 'chess', rated: true,
  white: { username: white, rating: 1500 + k * 5, result: wres }, black: { username: black, rating: 1480 + k, result: bres },
  pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n[White "${white}"]\n[Black "${black}"]\n[Result "${wres === 'win' ? '1-0' : bres === 'win' ? '0-1' : '1/2-1/2'}"]\n[Link "https://www.chess.com/game/live/${1000 + k}"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1`,
});
const GAMES = [ccGame(1, 'TestUser', 'rivalOne', 'win', 'resigned', 'blitz'), ccGame(2, 'rivalOne', 'TestUser', 'checkmated', 'win', 'blitz'),
  ccGame(3, 'TestUser', 'otherGuy', 'agreed', 'agreed', 'rapid'), ccGame(4, 'TestUser', 'rivalTwo', 'timeout', 'win', 'bullet')];
async function mockChesscom(ctx) {
  let calls = 0;
  await ctx.route('https://api.chess.com/**', route => {
    calls++;
    const u = new URL(route.request().url()).pathname, json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (/\/player\/testuser$/.test(u)) return json({ username: 'testuser', name: 'Test User', avatar: 'https://example.invalid/a.png', country: 'https://api.chess.com/pub/country/DK', followers: 12, joined: now - 400 * 86400, last_online: now - 3600, status: 'premium', url: 'https://www.chess.com/member/testuser' });
    if (/\/player\/testuser\/stats$/.test(u)) return json({ chess_blitz: { last: { rating: 1523, date: now }, best: { rating: 1610, date: now - 9e5 }, record: { win: 40, loss: 35, draw: 5 } }, chess_rapid: { last: { rating: 1650, date: now }, record: { win: 0, loss: 0, draw: 0 } }, tactics: { highest: { rating: 2100 } } });
    if (/\/player\/testuser\/games\/archives$/.test(u)) return json({ archives: [`https://api.chess.com/pub/player/testuser/games/${ym}`] });
    if (/\/player\/testuser\/games\/\d{4}\/\d{2}$/.test(u)) return json({ games: GAMES });
    if (/\/player\/rivalone$/.test(u)) return json({ username: 'rivalOne', country: 'https://api.chess.com/pub/country/NO', joined: now - 1e7, last_online: now, followers: 1 });
    if (/\/player\/rivalone\/stats$/.test(u)) return json({ chess_blitz: { last: { rating: 1490, date: now }, record: { win: 3, loss: 2, draw: 0 } } });
    if (/\/player\/rivalone\/games\/archives$/.test(u)) return json({ archives: [] });
    return json({ code: 0, message: 'not found' }, 404);
  });
  // Chess.com's puzzle-rating chart (unofficial): data for testuser, nothing for anyone else
  await ctx.route('https://www.chess.com/callback/**', route => {
    const u = route.request().url(), day = 864e5, t0 = Date.now();
    const body = /tactics\/stats\/testuser\/chart/.test(u) ? [{ timestamp: Math.round((t0 - 9 * day) / 1000), rating: 1800 }, { timestamp: Math.round((t0 - 2 * day) / 1000), rating: 1834 }] : [];
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  return () => calls;
}

test('Chess.com: profile, ratings, charts, opponents, invalid and unknown usernames', async () => {
  const ctx = (await launch()); await setFast(ctx.context); const calls = await mockChesscom(ctx.context);
  try {
    const p = await openApp(ctx.context, APP_URL, { ignore: [/example\.invalid/, /ERR_NAME_NOT_RESOLVED/, /ERR_TUNNEL_CONNECTION_FAILED/, /status of 404/] });
    await p.keyboard.press('Escape');
    await p.click('#nav [data-view="chesscom"]');
    await p.fill('#ccQ', 'x!'); await p.click('#ccGo');
    await p.waitForFunction(() => document.getElementById('toast').textContent.includes('3–25'));
    await p.fill('#ccQ', 'nosuchuser'); await p.click('#ccGo');
    await p.waitForSelector('text=No Chess.com player named');
    await p.fill('#ccQ', 'TestUser'); await p.click('#ccGo');
    await p.waitForSelector('.pcard');
    const cards = await p.locator('.rcard').allTextContents();
    assert.match(cards[0], /Rapid\s*1650/); assert.match(cards[1], /Blitz\s*1523/); assert.match(cards[2], /No data/);   // null ≠ 0
    await p.waitForSelector('#ccGames tbody tr');
    assert.equal(await p.locator('#ccGames tbody tr').count(), 4);
    assert.equal((await p.locator('#ccGames tbody tr >> nth=0 >> td.num').innerText()).trim(), '7', 'the games list shows the number of moves');
    assert.ok(await p.locator('.ccside').count(), 'the Games tab has the side column');
    await p.click('[data-cct="stats"]');
    await p.waitForSelector('#chPeriod canvas');      // each chart in a task of its own since 3.18.6
    assert.equal(await p.locator('#chRating canvas').count(), 1);
    assert.ok(await p.evaluate(() => document.getElementById('chRating')._chart.data.datasets.reduce((a, d) => a + d.data.length, 0)) >= 2);
    assert.equal(await p.locator('#chPeriod canvas').count(), 1);
    // Chess.com puzzle rating: on the card and as a line in the rating graph, with a toggle
    await p.waitForFunction(() => document.getElementById('chRating')._chart?.data.datasets.some(d => d.label === 'Puzzles'));
    assert.match(await p.locator('#ccPzCard').innerText(), /1834/);
    await p.uncheck('#ccShowPz');
    await p.waitForFunction(() => document.getElementById('chRating')._chart?.data.datasets.every(d => d.label !== 'Puzzles'));
    await p.check('#ccShowPz');
    await p.uncheck('[data-cls="bullet"]');
    await p.click('[data-cct="games"]');
    assert.equal(await p.locator('#ccGames tbody tr').count(), 3);
    await p.click('[data-cct="opp"]');
    await p.fill('#ccOppQ', 'rival');
    assert.equal(await p.locator('#ccOppList tr').count(), 1);
    await p.click('[data-ovs="rivalOne"]');
    assert.equal(await p.locator('#ccGames tbody tr').count(), 2);
    await p.click('#ccOppClr');
    await p.click('#ccGames [data-oprof="rivalOne"] >> nth=0');
    await p.waitForSelector('.pname:has-text("rivalOne")');
    assert.equal(await p.locator('#btnBack').isDisabled(), false, 'the global Back button is enabled after opening a profile');
    await p.click('#btnBack');
    await p.waitForSelector('.pname:has-text("testuser")');
    assert.match(await p.locator('.pcard').innerText(), /Last online/);
    await p.click('[data-cct="fun"]');
    await p.waitForSelector('#ccFun .fun');
    assert.ok(await p.locator('#ccFun .fun').count() >= 6, 'fun statistics are shown');
    await p.waitForSelector('#funHours canvas');      // drawn a task after the cards since 3.18.6
    assert.equal(await p.locator('#funHours canvas').count(), 1);
    // opponents by country: rivalOne is Norwegian (2 games), the others have no profile (404)
    await p.waitForFunction(() => /1 country/.test(document.getElementById('ccCountries').textContent) && !document.querySelector('#ccCountries .spin'));
    const country = p.locator('#ccCountries tbody tr').first();
    assert.match(await country.locator('td').first().innerText(), /Norway/);
    assert.equal(await country.locator('td').nth(2).innerText(), '2');
    await p.setViewportSize({ width: 320, height: 800 });
    await p.waitForFunction(() => document.documentElement.dataset.w === 'phone');
    assert.equal(await country.locator('.cbar').isVisible(), false);
    assert.ok(await p.locator('.ctys').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await p.setViewportSize({ width: 1400, height: 950 });
    const before = calls();
    await p.click('[data-cct="games"]');
    await p.click('[data-rev] >> nth=0');
    await p.waitForFunction(() => S.view === 'review' && S.game && S.game.plies.length === 14);
    assert.equal(calls(), before, 'reviewing a game needs no extra request');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('Chess.com batch: plan with estimate, period filter, time left, results kept after reopening', { timeout: 300000 }, async () => {
  const ctx = (await launch()); await setFast(ctx.context); await mockChesscom(ctx.context);
  try {
    const p = await openApp(ctx.context, APP_URL, { ignore: [/example\.invalid/, /ERR_NAME_NOT_RESOLVED/, /ERR_TUNNEL_CONNECTION_FAILED/, /status of 404/] });
    await p.keyboard.press('Escape');
    await p.click('#nav [data-view="chesscom"]');
    await p.fill('#ccQ', 'TestUser'); await p.click('#ccGo');
    await p.waitForSelector('#ccBatchBox .bplan1');
    await p.selectOption('#bLimit', 'all'); await p.selectOption('#bDepth', '8');
    assert.match(await p.locator('.bplan1').innerText(), /4 to analyse · ≈/);
    await p.click('#ccBMore');
    // a period that holds only the two newest games
    const from = await p.evaluate(() => { const d = new Date(Date.now() - 2 * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });   // local date: games 1 and 2 days old
    await p.fill('#bFrom', from); await p.locator('#bFrom').dispatchEvent('change');
    assert.match(await p.locator('.bplan1').innerText(), /2 to analyse/);
    await p.click('#ccBatch');
    await p.waitForFunction(() => !CCV.batch && Object.keys(CCV.results).length === 2, null, { timeout: 240000 });
    assert.match(await p.locator('#toast').innerText(), /2 games added to your Library/);
    assert.equal(await p.evaluate(() => Store.count('games')), 2);
    assert.ok(await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('ca.batchSpeed') || '{}')).includes('8')), 'speed of this computer is learnt');
    // reopening the profile restores "This app" accuracies from the Library
    await p.evaluate(() => { CCV.results = {}; return ccFillResults(); });
    assert.equal(await p.evaluate(() => Object.keys(CCV.results).length), 2);
    // the recently viewed profile is offered in the Library
    await p.click('#nav [data-view="collection"]');
    await p.click('#coltabs [data-ctab="moves"]');
    await p.waitForSelector('.acctbar [data-acct="testuser"]');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('cancel stops a running analysis and keeps partial results', async () => {
  const ctx = await launch(); await ctx.context.addInitScript(() => localStorage.setItem('ca.settings', JSON.stringify({ depth: 18, deep: true, selective: false })));
  try {
    const p = await openApp(ctx.context);
    await importPgn(p, OPERA);
    await p.waitForFunction(() => S.res && S.res.partial && S.res.analysed >= 3, null, { timeout: 60000 });
    await p.click('#runCancel');
    await p.waitForFunction(() => !S.running, null, { timeout: 10000 });
    const r = await p.evaluate(() => ({ partial: S.res && S.res.partial, notice: document.getElementById('notice').textContent, saved: null }));
    assert.equal(r.partial, true);
    assert.match(r.notice, /cancelled/);
    assert.equal(await p.evaluate(() => Store.count('reviews')), 0, 'cancelled analyses are not saved');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('back button: game → Library → back returns to the same game and move; Alt+Left works too', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await importPgn(p, SHORT);
    await p.waitForFunction(() => S.game && S.game.plies.length === 4 && S.idx === 0);
    await p.evaluate(() => goto(3));
    assert.equal(await p.locator('#btnBack').isDisabled(), true, 'nothing to go back to yet');
    await p.click('#nav [data-view="collection"]');
    assert.equal(await p.locator('#btnBack').isDisabled(), false);
    await p.click('#btnBack');
    assert.equal(await p.evaluate(() => S.view + ':' + S.idx + ':' + S.game.plies.length), 'review:3:4');
    await p.click('#nav [data-view="settings"]');
    await p.click('#nav [data-view="puzzles"]');
    await p.keyboard.press('Alt+ArrowLeft');
    assert.equal(await p.evaluate(() => S.view), 'settings');
    await p.keyboard.press('Alt+ArrowLeft');
    assert.equal(await p.evaluate(() => S.view + ':' + S.idx), 'review:3');
    assert.equal(await p.locator('#btnBack').isDisabled(), true);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('move catalogue: one point per real day (no fake first-of-month), partial dates stay unknown', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  const dated = d => OPERA.replace('[Date "1858.??.??"]', `[Date "${d}"]\n[UTCDate "${d}"]\n[UTCTime "10:00:00"]`), partial = OPERA.replace('[Date "1858.??.??"]', '[Date "2026.11.??"]');
  try {
    const p = await openApp(ctx.context);
    await importPgn(p, dated('2026.11.14')); await waitAnalysed(p);
    await importPgn(p, partial); await waitAnalysed(p);
    await p.click('#nav [data-view="collection"]');
    await p.click('#coltabs [data-ctab="moves"]');
    await p.waitForSelector('#colTrend canvas');
    const xs = await p.evaluate(() => [...new Set(document.getElementById('colTrend')._chart.data.datasets.flatMap(d => d.data.map(q => q.x)))]);
    assert.deepEqual(xs, [Date.UTC(2026, 10, 14)], 'only the game with a full date is plotted, on its own day');
    const dates = await p.evaluate(() => [...C.games.values()].map(g => g.date).sort());
    assert.deepEqual(dates, ['2026-11', '2026-11-14']);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('puzzles: random puzzle with a 1–10 level, wrong move, hint, solution, rating and streak', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.click('#nav [data-view="puzzles"]');
    await p.waitForFunction(() => PZ.cur && PZ.state === 'play', null, { timeout: 120000 });
    const info = await p.evaluate(() => ({ diff: PZ.cur.diff, sol: PZ.cur.sol, color: PZ.cur.color, flip: PZ.flip, src: PZ.cur.src }));
    assert.ok(info.diff >= 1 && info.diff <= 10); assert.equal(info.src, 'random'); assert.equal(info.flip, info.color === 'b');
    assert.match(await p.locator('#puzCard').innerText(), /Level \d+\/10/);
    // a wrong move: any legal move that is not the solution
    await p.evaluate(() => { const m = legalMoves(PZ.pos).find(x => uciOf(x) !== PZ.cur.sol[0] && !(PZ.cur.alt || []).includes(uciOf(x))); pzAttempt(m.from, m.to); });
    await p.waitForFunction(() => PZ.wrong === 1);
    assert.equal(await p.evaluate(() => pzStats().streak), 0);
    await p.click('#pzHint');
    assert.equal(await p.evaluate(() => PZ.hint !== null), true);
    // play the whole solution through the same entry point the board uses
    await p.evaluate(async () => { while (PZ.state === 'play') { while (PZ.locked) await new Promise(r => setTimeout(r, 100)); const u = PZ.cur.sol[PZ.idx]; await pzAttempt(sqFrom(u.slice(0, 2)), sqFrom(u.slice(2, 4))); } });
    await p.waitForFunction(() => PZ.state === 'done');
    const txt = await p.locator('#puzCard').innerText();
    assert.match(txt, /solution|Solved/i);
    assert.equal(await p.locator('#puzCard .bestmv').count() >= 1, true, 'the correct move is shown in green italics');
    assert.equal(await p.evaluate(() => pzStats().failed), 1);
    // next puzzle, narrow range → every puzzle served is inside it (or says why not)
    await p.click('.pzlv [data-a="1"][data-b="2"]');
    await p.waitForFunction(() => PZ.state === 'play' || PZ.state === 'none', null, { timeout: 120000 });
    if (await p.evaluate(() => PZ.state === 'play' && !PZ.msg)) assert.ok(await p.evaluate(() => PZ.cur.diff <= 2));
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('puzzles from my games: explains what is missing when no game is analysed', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.click('#nav [data-view="puzzles"]');
    await p.waitForFunction(() => PZ.cur);
    await p.click('#pzSrc [data-v="library"]');
    await p.waitForFunction(() => PZ.state === 'none' || (PZ.cur && PZ.cur.src === 'library'), null, { timeout: 30000 });
    assert.equal(await p.evaluate(() => PZ.state), 'none');
    assert.match(await p.locator('#puzCard').innerText(), /analysed games|Analyse some games/i);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('updates: version shown; check says newer / up to date from the update address', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    let served = '99.0.0';
    await ctx.context.route('https://updates.test/version.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ version: served, url: 'https://updates.test/chess-analyzer.html', notes: 'More puzzles' }) }));
    await p.click('#nav [data-view="settings"]');
    assert.match(await p.locator('#appVer').innerText(), /^\d+\.\d+\.\d+$/);
    assert.match(await p.locator('#set_updateUrl').getAttribute('placeholder'), /kaloa017\/chess-analyzer/);   // GitHub repo is the default source
    await p.fill('#set_updateUrl', 'https://updates.test/version.json'); await p.locator('#set_updateUrl').blur();
    await p.click('#updCheck');
    await p.waitForFunction(() => /available/.test($('updMsg').textContent));
    assert.match(await p.locator('#updMsg').innerText(), /99\.0\.0.*More puzzles/);
    assert.equal(await p.locator('#updMsg a').count(), 1);
    // the changelog is shown before installing, also from Settings
    await p.evaluate(() => { window.__calls = []; window.desktop = { installUpdate: async (url, v) => { window.__calls.push(v); return { ok: true }; }, reload: async () => true }; });
    await p.click('#updNews');
    await p.waitForFunction(() => $('newsDlg').open);
    assert.match(await p.locator('#newsBody').innerText(), /More puzzles/);
    assert.equal(await p.evaluate(() => window.__calls.length), 0, 'nothing installed before the user agrees');
    await p.click('#newsActs button:has-text("Download and install")');
    await p.waitForFunction(() => window.__calls.length === 1);
    await p.evaluate(() => { delete window.desktop; });
    // GitHub source: "owner/repo" reads the newest release and finds the html asset
    let tag = 'v99.1.0';
    await ctx.context.route('https://api.github.com/repos/me/chess/releases/latest', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ tag_name: tag, name: 'Big release', html_url: 'https://github.com/me/chess/releases/tag/' + tag, assets: [{ name: 'chess-analyzer.html', browser_download_url: 'https://github.com/me/chess/releases/download/' + tag + '/chess-analyzer.html' }] }) }));
    await p.fill('#set_updateUrl', 'me/chess'); await p.locator('#set_updateUrl').blur();
    await p.click('#updCheck');
    await p.waitForFunction(() => /available/.test($('updMsg').textContent));
    assert.match(await p.locator('#updMsg').innerText(), /99\.1\.0.*Big release/);
    assert.match(await p.locator('#updMsg a').getAttribute('href'), /releases\/download\/v99\.1\.0\/chess-analyzer\.html/);
    tag = 'v0.0.1';
    await p.click('#updCheck');
    await p.waitForFunction(() => /up to date/.test($('updMsg').textContent));
    await p.fill('#set_updateUrl', 'https://updates.test/version.json'); await p.locator('#set_updateUrl').blur();
    served = '0.0.1';
    await p.click('#updCheck');
    await p.waitForFunction(() => /up to date/.test($('updMsg').textContent));
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('puzzles: shipped pool imports, deleting it brings it back, leaving mid-reply never leaves a puzzle stuck, H hints', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.click('#nav [data-view="puzzles"]');
    await p.waitForFunction(() => PZ.cur && PZ.state === 'play', null, { timeout: 120000 });
    const n1 = await p.evaluate(async () => (await Store.puzzles()).length);
    assert.ok(n1 >= 100, 'seed pool imported: ' + n1);
    const lv = await p.evaluate(async () => { const c = {}; for (const x of await Store.puzzles()) c[x.diff] = (c[x.diff] || 0) + 1; return c; });
    assert.ok(lv[1] && lv[3] && lv[5], JSON.stringify(lv));
    await p.keyboard.press('h');
    assert.equal(await p.evaluate(() => PZ.hint !== null), true);
    // first correct move, then leave while the opponent is about to answer
    const multi = await p.evaluate(async () => { for (let i = 0; i < 40 && PZ.cur.sol.length < 2; i++) { await pzNext({}); } return PZ.cur.sol.length >= 2; });
    if (multi) {
      await p.evaluate(() => { const u = PZ.cur.sol[0]; pzAttempt(sqFrom(u.slice(0, 2)), sqFrom(u.slice(2, 4))); });
      await p.click('#nav [data-view="settings"]');
      await p.click('#nav [data-view="puzzles"]');
      await p.waitForFunction(() => PZ.idx === 2 && !PZ.locked, null, { timeout: 5000 });
    }
    // delete everything → seed pool is imported again on the next visit
    p.on('dialog', d => d.accept());
    await p.click('#puzStats details.manage summary'); await p.click('#pzClear');
    await p.waitForFunction(async () => (await Store.puzzles()).length === 0 || PZ.cur);
    await p.click('#nav [data-view="settings"]'); await p.click('#nav [data-view="puzzles"]');
    await p.waitForFunction(async () => (await Store.puzzles()).length >= 100, null, { timeout: 120000 });
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('layout fits the window: no horizontal overflow on any page from 2560 px down to a phone, board stays on screen', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.res && !S.res.partial && !S.running, null, { timeout: 120000 });
    for (const [w, h] of [[2560, 1440], [1920, 1080], [1366, 768], [1024, 768], [800, 1000], [390, 844]]) {
      await p.setViewportSize({ width: w, height: h });
      for (const v of ['review', 'collection', 'chesscom', 'puzzles', 'calibration', 'settings']) {
        await p.evaluate(v => showView(v), v); await p.waitForTimeout(250);
        const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, W: innerWidth }));
        assert.ok(o.sw <= o.W + 1, `${w}x${h} ${v}: scrollWidth ${o.sw} > ${o.W}`);
      }
      await p.evaluate(() => showView('review')); await p.waitForTimeout(250);
      const b = await p.evaluate(() => { const r = $('board').getBoundingClientRect(); return { l: r.left, r: r.right, w: r.width, W: innerWidth, H: innerHeight, t: r.top, bt: r.bottom }; });
      assert.ok(b.l >= -1 && b.r <= b.W + 1, `${w}: board inside window width`);
      
      if (w >= 1100) assert.ok(b.bt <= b.H + 1, `${w}x${h}: whole board visible without scrolling (${Math.round(b.bt)} > ${b.H})`);
    }
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});
const $_ = x => x;

test('big-screen zoom: clicking and dragging on the board still hits the right squares', async () => {
  const ctx = await launch({ viewport: { width: 2560, height: 1440 } }); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.evaluate(pgn => importText(pgn), SHORT);
    await p.waitForFunction(() => S.res && !S.running, null, { timeout: 60000 });
    assert.ok(await p.evaluate(() => UI.z) > 1, 'auto scale kicked in');
    await p.evaluate(() => goto(0));
    const sq = async s => p.evaluate(s => { const r = $('board').getBoundingClientRect(), f = S.flip ? 7 - (s & 7) : s & 7, k = S.flip ? (s >> 3) : 7 - (s >> 3); return [r.left + (f + .5) * r.width / 8, r.top + (k + .5) * r.height / 8]; }, s);
    const [x1, y1] = await sq(12), [x2, y2] = await sq(28);   // e2 -> e4
    await p.mouse.move(x1, y1); await p.mouse.down(); await p.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 4 }); await p.mouse.move(x2, y2, { steps: 4 });
    const ghost = await p.evaluate(() => { const g = document.querySelector('.dragimg'); if (!g) return null; const r = g.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    assert.ok(ghost && Math.abs(ghost[0] - x2) < 4 && Math.abs(ghost[1] - y2) < 4, 'dragged piece follows the pointer: ' + JSON.stringify(ghost) + ' vs ' + x2 + ',' + y2);
    await p.mouse.up();
    await p.waitForFunction(() => S.v && S.v.moves && S.v.moves.length >= 1 || S.idx > 0, null, { timeout: 5000 }).catch(() => {});
    assert.match(await p.evaluate(() => curFen()), /4P3/, 'pawn landed on e4');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('settings: search, quick setup, reset a section, back up and restore, new options apply', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.click('#nav [data-view="settings"]');
    // search narrows the list
    await p.fill('#setSearch', 'volume');
    assert.equal(await p.locator('#setSections .sgroup').count(), 1);
    assert.ok(await p.locator('#set_volume').count() === 1 && await p.locator('#set_theme').count() === 0);
    await p.fill('#setSearch', 'zzzz');
    assert.equal(await p.locator('#setSections .sgroup').count(), 0);
    await p.fill('#setSearch', '');
    assert.ok(await p.locator('#setSections .sgroup').count() >= 8);
    // quick setup + per-section reset
    await p.click('[data-preset="thorough"]');
    assert.deepEqual(await p.evaluate(() => [SET.depth, SET.deep, SET.selective]), [22, true, false]);
    await p.click('#sg_analysis [data-greset]');
    assert.equal(await p.evaluate(() => SET.depth), 16);
    // new options take effect immediately
    await p.selectOption('#set_theme', 'system'); await p.selectOption('#set_accent', 'blue'); await p.selectOption('#set_density', 'compact'); await p.selectOption('#set_textSize', 'large');
    await p.click('label:has(#set_reduceMotion)');
    const d = await p.evaluate(() => ({ a: document.documentElement.dataset.accent, de: document.documentElement.dataset.density, t: document.documentElement.dataset.text, rm: document.body.classList.contains('reduce-motion') }));
    assert.deepEqual(d, { a: 'blue', de: 'compact', t: 'large', rm: true });
    await p.selectOption('#set_uiScale', '125');
    assert.equal(await p.evaluate(() => UI.z), 1.25);
    await p.selectOption('#set_boardMax', '480'); await p.click('#nav [data-view="review"]'); await p.waitForTimeout(300);
    assert.ok(await p.evaluate(() => $('board').offsetWidth) <= 481);
    // back up, wreck, restore
    await p.click('#nav [data-view="settings"]');
    const dl = p.waitForEvent('download'); await p.click('#setBackup'); const file = await (await dl).path();
    await p.evaluate(() => { Object.assign(SET, DEFAULT_SETTINGS); saveSettings(SET); applySettings(); renderSettings(); });
    assert.equal(await p.evaluate(() => SET.accent), 'brass');
    await p.setInputFiles('#setRestore', file);
    await p.waitForFunction(() => SET.accent === 'blue');
    assert.deepEqual(await p.evaluate(() => [SET.density, SET.uiScale, SET.boardMax]), ['compact', '125', 480]);
    // start page
    await p.selectOption('#set_startView', 'puzzles');
    await p.reload(); await p.waitForFunction(() => typeof S === 'object' && document.documentElement.dataset.ready === '1');
    assert.equal(await p.evaluate(() => S.view), 'puzzles');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('moves list shows the time spent per move (from %clk), and the setting hides it', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    const pgn = `[TimeControl "180+2"]\n[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 {[%clk 0:02:59.0]} e5 {[%clk 0:02:55.0]} 2. Nf3 {[%clk 0:02:50.0]} Nc6 {[%clk 0:02:30.0]} *`;
    await p.evaluate(t => importText(t), pgn);
    await p.waitForFunction(() => S.res && !S.running, null, { timeout: 60000 });
    const times = await p.locator('.mr .tm').allInnerTexts();
    assert.deepEqual(times, ['3.0s', '7.0s', '11s', '27s']);
    await p.click('.mr[data-i="4"]');
    await p.click('#rtabs [data-tab="explain"]');
    assert.match(await p.locator('#coach').innerText(), /⏱ 27s/);
    await p.click('#rtabs [data-tab="moves"]');
    await p.evaluate(() => { SET.moveTimes = false; renderAll(false); });
    assert.equal(await p.locator('.mr .tm').count(), 0);
    // classic two-column list still available
    await p.evaluate(() => { SET.movesStyle = 'grid'; SET.moveTimes = true; renderAll(false); });
    assert.deepEqual(await p.locator('.moves .mv .tm').allInnerTexts(), ['3.0s', '7.0s', '11s', '27s']);

    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('holding an arrow key: renders coalesce but the final position, highlight and list are right', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.res && !S.res.partial && !S.running, null, { timeout: 120000 });
    await p.click('#rtabs [data-tab="moves"]');
    await p.evaluate(() => goto(0));
    await p.evaluate(async () => { for (let i = 0; i < 12; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: i > 0, bubbles: true })); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
    assert.equal(await p.evaluate(() => S.idx), 12);
    assert.equal(await p.locator('.mr.cur').count(), 1);
    assert.equal(await p.locator('.mr.cur').getAttribute('data-i'), '12');
    assert.equal(await p.evaluate(() => curFen() === S.game.plies[11].fenAfter), true);
    await p.keyboard.press('ArrowLeft');
    assert.equal(await p.locator('.mr.cur').getAttribute('data-i'), '11');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});
