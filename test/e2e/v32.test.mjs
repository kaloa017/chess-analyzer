// Browser tests for the 3.2 features: start-up auto-update, the Library account picker, upgrading saved reviews to new
// move rules without re-analysis, settings of the move list, and puzzle rating history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, OPERA } from './helpers.mjs';

const FAST = { depth: 10, deep: false };
const setFast = ctx => ctx.addInitScript(s => { if (!localStorage.getItem('ca.settings')) localStorage.setItem('ca.settings', s); }, JSON.stringify(FAST));
const release = tag => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
  body: JSON.stringify({ tag_name: tag, name: 'Release', html_url: 'https://github.com/kaloa017/chess-analyzer/releases/tag/' + tag, assets: [{ name: 'chess-analyzer.html', browser_download_url: 'https://github.com/kaloa017/chess-analyzer/releases/download/' + tag + '/chess-analyzer.html' }] }) });

test("updates at start-up: asks first; skip a version; stop checking; what's new after an update", async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    await ctx.context.addInitScript(() => { window.__testAutoUpdate = true; });
    await ctx.context.route('https://api.github.com/repos/kaloa017/chess-analyzer/releases/latest', r => r.fulfill(release('v99.0.0')));
    await ctx.context.route('https://raw.githubusercontent.com/kaloa017/chess-analyzer/v99.0.0/CHANGELOG.md', r => r.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: '# Changelog\n\n## 99.0.0\n- **Robots** now play chess.\n\n## 3.0\n- old\n' }));
    await ctx.context.route('https://raw.githubusercontent.com/kaloa017/chess-analyzer/main/CHANGELOG.md', r => r.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: '# Changelog\n\n## 3.0\n- stale copy\n' }));
    const p = await openApp(ctx.context);
    await p.waitForFunction(() => $('newsDlg').open, null, { timeout: 10000 });
    assert.match(await p.locator('#newsTitle').innerText(), /99\.0\.0/);
    assert.match(await p.locator('#newsBody').innerText(), /Robots now play chess/);
    // desktop: nothing is downloaded until "Download and install"
    await p.evaluate(() => { $('newsDlg').close(); window.__calls = []; window.desktop = { installUpdate: async (url, v, o) => { window.__calls.push({ url, v, o }); return { ok: true }; }, reload: async () => true }; });
    await p.evaluate(() => autoUpdate());
    assert.equal(await p.evaluate(() => window.__calls.length), 0, 'asks first');
    await p.click('#newsActs button:has-text("Download and install")');
    await p.waitForFunction(() => window.__calls.length === 1);
    const c = await p.evaluate(() => window.__calls[0]);
    assert.equal(c.v, '99.0.0'); assert.match(c.url, /releases\/download\/v99\.0\.0\/chess-analyzer\.html$/);
    // skip this version: not offered again
    await p.evaluate(() => autoUpdate());
    await p.click('#newsActs button:has-text("Skip this version")');
    assert.equal(await p.evaluate(() => SET.skipVersion), '99.0.0');
    assert.equal(await p.evaluate(async () => (await autoUpdate()) === null && !$('newsDlg').open), true);
    // stop checking
    await p.evaluate(() => { SET.skipVersion = ''; return autoUpdate(); });
    await p.click('#newsActs button:has-text("Stop checking")');
    assert.equal(await p.evaluate(() => SET.autoUpdate), false);
    // what's new after an update: the version seen last time was older
    await p.evaluate(() => { window.__testWhatsNew = true; localStorage.setItem('ca.seenVersion', '3.0.0'); SET.whatsNew = 'update'; });
    assert.equal(await p.evaluate(() => whatsNewOnStart()), true);
    assert.match(await p.locator('#newsTitle').innerText(), /What's new/);
    await p.click('#newsClose');
    assert.equal(await p.evaluate(() => whatsNewOnStart()), false, 'only once per version');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('Library: show another account’s moves; old reviews are re-classified without the engine', { timeout: 240000 }, async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
    await p.waitForFunction(async () => (await Store.count('reviews')) === 1);
    await p.evaluate(() => { addRecentProfile('Paul Morphy'); addRecentProfile('hikaru'); });
    await p.click('#nav [data-view="collection"]');
    await p.click('#coltabs [data-ctab="moves"]');
    await p.waitForSelector('.acctbar');
    assert.ok(await p.locator('.acctbar [data-acct="hikaru"]').count(), 'recently viewed profiles are offered');
    await p.click('.acctbar [data-acct="Paul Morphy"]');
    await p.waitForFunction(() => document.querySelectorAll('#colList .mcard').length > 0);
    const n = await p.evaluate(() => colFiltered(true).length);
    assert.equal(n, 17, 'only Morphy’s 17 moves');
    await p.click('.acctbar [data-acct="hikaru"]');
    assert.match(await p.locator('#colBody').innerText(), /No analysed games of hikaru/);
    await p.fill('#fAcct', 'Duke Karl / Count Isouard'); await p.locator('#fAcct').dispatchEvent('change');
    assert.equal(await p.evaluate(() => colFiltered(true).length), 16);
    // pretend the saved review was made under the previous move rules, then upgrade it in place
    const before = await p.evaluate(async () => {
      const [r] = await Store.allReviews(); const oldKey = r.key.replace('|' + ANALYSIS_VERSION + ':', '|' + (ANALYSIS_VERSION - 1) + ':');
      await Store.delReview(r.key);
      await withStore('reviews', 'readwrite', s => { s.put({ ...r, key: oldKey, configKey: oldKey.split('|')[1], data: { ...r.data, version: ANALYSIS_VERSION - 1 } }); });
      return oldKey;
    });
    const n2 = await p.evaluate(() => upgradeSavedReviews());
    assert.equal(n2, 1);
    const keys = await p.evaluate(() => Store.reviewKeys());
    assert.equal(keys.length, 1);
    assert.notEqual(keys[0], before);
    assert.match(keys[0], new RegExp('\\|' + (await p.evaluate(() => ANALYSIS_VERSION)) + ':'));
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('move list settings: value column, details always open, focus off; report sections fold', { timeout: 240000 }, async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
    await p.evaluate(() => goto(12));       // 6... Nf6, a mistake
    const v = await p.locator('.mr[data-i="12"] .val').innerText();
    assert.match(v, /^−\d\.\d\d$/, 'evaluation change for the mover: ' + v);
    await p.evaluate(() => { SET.listValue = 'loss'; renderAll(false); });
    assert.match(await p.locator('.mr[data-i="12"] .val').innerText(), /^−\d+%$/);
    await p.evaluate(() => { SET.inlineDetails = true; renderAll(false); });
    await p.click('.mr[data-i="12"]');
    assert.equal(await p.locator('.mdetail[data-i="12"]').count(), 1, 'inline details when switched on');
    await p.click('.mr[data-i="12"]');
    assert.equal(await p.locator('.mdetail').count(), 0, 'a second click folds it');
    // scoreboard folds to one line and back
    await p.click('#scoreboard [data-colk]');
    assert.equal(await p.locator('.sbmini').count(), 1);
    await p.click('#scoreboard [data-colk]');
    assert.equal(await p.locator('.sbmini').count(), 0);
    // report: insights shown; a closed section stays closed after re-rendering
    await p.click('#rtabs [data-tab="review"]');
    assert.ok(await p.locator('details.rsec[data-sec="insights"] .insight').count() >= 1);
    await p.click('details.rsec[data-sec="quality"] > summary');
    await p.waitForFunction(() => setHas('reportClosed', 'quality'));
    await p.evaluate(() => renderPanel());
    assert.equal(await p.locator('details.rsec[data-sec="quality"]').evaluate(d => d.open), false);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('puzzle rating history is kept and charted', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    await ctx.context.addInitScript(() => localStorage.setItem('ca.puzzles', JSON.stringify({ rating: 950, solved: 3, failed: 1, hist: [[Date.now() - 2 * 864e5, 820], [Date.now() - 864e5, 900], [Date.now(), 950]] })));
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    const h = await p.evaluate(() => pzHistory().length);
    assert.ok(h >= 3);
    await p.click('#nav [data-view="puzzles"]');
    await p.waitForSelector('#pzRatingCh canvas, #pzRatingCh .empty', { timeout: 20000 });
    assert.equal(await p.locator('#pzRatingCh canvas').count(), 1);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('Play page: live labels, bot replies at different levels, position editor, statistics', { timeout: 240000 }, async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.click('#nav [data-view="play"]');
    await p.waitForSelector('#plBoard');
    const mv = (a, b) => p.evaluate(([a, b]) => plTry(sqFrom(a), sqFrom(b)), [a, b]);
    await mv('e2', 'e4'); await mv('e7', 'e5'); await mv('g1', 'f3'); await mv('d8', 'h4');   // Qh4?? walks into Nxh4
    await p.waitForFunction(() => PL.hist.length === 4 && PL.hist.every(h => !h.pending), null, { timeout: 60000 });
    const cls = await p.evaluate(() => PL.hist.map(h => h.rec.cls));
    assert.equal(cls[0], 'book');
    assert.equal(cls[3], 'blunder', 'Qh4 hangs the queen');
    assert.match(await p.locator('#plStats').innerText(), /this session/i);
    await p.click('#plUndo');
    assert.equal(await p.evaluate(() => PL.hist.length), 3);
    // bot: level 1 and level 6 both answer with a legal move
    for (const lv of ['1', '6']) {
      await p.click('[data-m="bot"]').catch(() => {});
      await p.selectOption('#plLevel', lv); await p.selectOption('#plSide', 'w'); await p.click('#plNewB');
      await mv('d2', 'd4');
      await p.waitForFunction(() => PL.hist.length === 2 && !PL.thinking, null, { timeout: 30000 });
      assert.equal(await p.evaluate(() => PL.hist[1].by), 'bot');
    }
    // editor: invalid position is refused, a valid one starts a game from it
    await p.click('#plEdit'); await p.click('#plEdClear');
    await p.click('#plEdDone');
    assert.match(await p.locator('#plEdMsg').innerText(), /exactly one king/);
    await p.evaluate(() => { PL.edit.b[sqFrom('e1')] = 'K'; PL.edit.b[sqFrom('e8')] = 'k'; PL.edit.b[sqFrom('h1')] = 'R'; });
    await p.click('#plEdDone');
    assert.equal(await p.evaluate(() => PL.startFen.split(' ').slice(0, 3).join(' ')), '4k3/8/8/8/8/8/8/4K2R w K');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('3.4: promotion picker, bot follows a named opening, PGN from Play and review, import many games, Openings tab', { timeout: 400000 }, async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    await ctx.context.addInitScript(() => { const s = JSON.parse(localStorage.getItem('ca.settings') || '{}'); s.myNames = 'me'; localStorage.setItem('ca.settings', JSON.stringify(s)); });
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    // promotion picker
    await p.click('#nav [data-view="play"]'); await p.waitForSelector('#plBoard');
    await p.click('#plEdit'); await p.click('#plEdClear');
    await p.evaluate(() => { PL.edit.b[sqFrom('a1')] = 'K'; PL.edit.b[sqFrom('h8')] = 'k'; PL.edit.b[sqFrom('b7')] = 'P'; });
    await p.click('#plEdDone');
    await p.evaluate(() => plTry(sqFrom('b7'), sqFrom('b8')));
    assert.equal(await p.locator('#plPromo').isVisible(), true);
    await p.click('#plPromo [data-pr="n"]');
    assert.equal(await p.evaluate(() => PL.hist[0].san), 'b8=N');
    // the bot follows a named opening (it plays White: the first move comes from the line)
    await p.click('#plEdit'); await p.click('#plEdStart'); await p.click('#plEdDone');
    await p.click('[data-m="bot"]'); await p.selectOption('#plSide', 'b'); await p.selectOption('#plOpen', 'line');
    const label = await p.evaluate(() => lineLabel(openingLines().find(l => l.name === 'Ruy Lopez')));
    await p.fill('#plLine', label); await p.locator('#plLine').dispatchEvent('change');
    await p.click('#plNewB');
    await p.waitForFunction(() => PL.hist.length === 1, null, { timeout: 30000 });
    await p.evaluate(() => plTry(sqFrom('e7'), sqFrom('e5')));
    await p.waitForFunction(() => PL.hist.length === 3, null, { timeout: 30000 });
    await p.evaluate(() => plTry(sqFrom('b8'), sqFrom('c6')));
    await p.waitForFunction(() => PL.hist.length === 5, null, { timeout: 30000 });
    assert.deepEqual(await p.evaluate(() => PL.hist.filter(h => h.by === 'bot').map(h => h.san)), ['e4', 'Nf3', 'Bb5']);
    const dl = p.waitForEvent('download'); await p.click('#plPgnB'); const f = await dl;
    assert.match(f.suggestedFilename(), /\.pgn$/);
    // import a file with several games and analyse them all into the Library
    const pgns = ['1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1', '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 1-0', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 1/2-1/2']
      .map((m, i) => `[White "me"][Black "opp${i}"][Result "${m.split(' ').pop()}"]\n\n${m}`).join('\n\n');
    await p.click('#btnImport'); await p.fill('#pgnText', pgns); await p.click('#pgnGo');
    await p.waitForSelector('#pgnAll');
    await p.click('#pgnAll');
    await p.waitForFunction(async () => !JOB.run && (await Store.count('games')) === 3, null, { timeout: 240000 });
    // Openings tab: my games as White
    await p.click('#nav [data-view="collection"]'); await p.click('#coltabs [data-ctab="openings"]');
    await p.waitForSelector('.ottab tr[data-mv="e4"]');
    assert.match(await p.locator('.ottab tr[data-mv="e4"]').innerText(), /e4\s+2/);
    await p.click('.ottab tr[data-mv="e4"]');
    assert.match(await p.locator('.otcrumbs').innerText(), /e4/);
    // annotated PGN from the review
    await p.evaluate(async () => { const g = (await Store.allGames())[0]; await openSaved(g.id, {}); });
    await p.waitForFunction(() => S.res && !S.res.partial && !S.running, null, { timeout: 120000 });
    const dl2 = p.waitForEvent('download'); await p.click('#bPgn'); const f2 = await dl2; const path = await f2.path();
    const txt = (await import('node:fs')).readFileSync(path, 'utf8');
    assert.match(txt, /\[Annotator "Chess Analyzer/); assert.match(txt, /\[%eval /);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('phone review: coach bubble, Start review / Next / Best, swipe', { timeout: 240000 }, async () => {
  const ctx = await launch({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
    await p.evaluate(() => goto(0));
    assert.match(await p.locator('#pcoach').innerText(), /Game reviewed/);
    await p.click('#pact [data-a="next"]');
    assert.equal(await p.evaluate(() => S.idx), 1);
    assert.match(await p.locator('#pcoach').innerText(), /e4 is a book move/);
    await p.evaluate(() => goto(12));
    assert.match(await p.locator('#pcoach .pchd').innerText(), /^Nf6 is (an inaccuracy|a mistake|a blunder)/);
    await p.click('#pact [data-a="best"]');
    assert.equal(await p.evaluate(() => inVar()), true);
    await p.click('#pact [data-a="game"]');
    assert.equal(await p.evaluate(() => [inVar(), S.idx].join()), 'false,12');
    assert.equal(await p.locator('#nav').evaluate(n => getComputedStyle(n).position), 'fixed', 'bottom tab bar');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});
