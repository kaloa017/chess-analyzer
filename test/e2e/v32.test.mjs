// Browser tests for the 3.2 features: start-up auto-update, the Library account picker, upgrading saved reviews to new
// move rules without re-analysis, settings of the move list, and puzzle rating history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, OPERA } from './helpers.mjs';

const FAST = { depth: 10, deep: false };
const setFast = ctx => ctx.addInitScript(s => { if (!localStorage.getItem('ca.settings')) localStorage.setItem('ca.settings', s); }, JSON.stringify(FAST));
const release = tag => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
  body: JSON.stringify({ tag_name: tag, name: 'Release', html_url: 'https://github.com/kaloa017/chess-analyzer/releases/tag/' + tag, assets: [{ name: 'chess-analyzer.html', browser_download_url: 'https://github.com/kaloa017/chess-analyzer/releases/download/' + tag + '/chess-analyzer.html' }] }) });

test('auto-update at start-up: browser gets a download banner, desktop installs and reloads', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    await ctx.context.addInitScript(() => { window.__testAutoUpdate = true; });
    await ctx.context.route('https://api.github.com/repos/kaloa017/chess-analyzer/releases/latest', r => r.fulfill(release('v99.0.0')));
    const p = await openApp(ctx.context);
    await p.waitForSelector('#updBanner', { timeout: 10000 });
    assert.match(await p.locator('#updBanner').innerText(), /99\.0\.0 is available/);
    // desktop: installs without asking; nothing is open, so it reloads straight away
    await p.evaluate(() => { localStorage.removeItem('ca.updateTried'); window.__calls = []; window.desktop = { installUpdate: async (url, v, o) => { window.__calls.push({ url, v, o }); return { ok: true }; }, reload: async () => true }; });
    await p.evaluate(() => autoUpdate());
    const calls = await p.evaluate(() => window.__calls);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].v, '99.0.0'); assert.equal(calls[0].o.reload, true);
    assert.match(calls[0].url, /releases\/download\/v99\.0\.0\/chess-analyzer\.html$/);
    // the same version is not retried at once (no update loops)
    await p.evaluate(() => autoUpdate());
    assert.equal(await p.evaluate(() => window.__calls.length), 1);
    // switched off: no check at all
    await p.evaluate(() => { localStorage.removeItem('ca.updateTried'); SET.autoUpdate = false; return autoUpdate(); });
    assert.equal(await p.evaluate(() => window.__calls.length), 1);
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
    await p.evaluate(() => { SET.moveDetails = 'current'; renderAll(false); });
    assert.equal(await p.locator('.mdetail[data-i="12"]').count(), 1);
    await p.keyboard.press('ArrowRight');
    assert.equal(await p.locator('.mdetail[data-i="13"]').count(), 1);
    await p.evaluate(() => { SET.movesFocus = false; renderAll(false); });
    assert.equal(await p.locator('#coach').isVisible(), true);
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
