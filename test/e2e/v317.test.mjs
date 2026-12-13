// 3.17.0: Android install (button, one-time offer, steps, shortcuts), Android Back, Play board stays put on phones,
// the fixed phone top bar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, copyFileSync, readdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { launch, openApp } from './helpers.mjs';
import { ROOT } from '../helpers/load.mjs';
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';

// the web version as GitHub Pages serves it (page + manifest + service worker + icons), on http://localhost
function serveSite() {
  const dir = mkdtempSync(join(tmpdir(), 'ca-site-'));
  execFileSync('node', [join(ROOT, 'build.mjs'), '--out', join(dir, 'index.html')], { stdio: 'ignore' });
  for (const f of readdirSync(join(ROOT, 'web'))) copyFileSync(join(ROOT, 'web', f), join(dir, f));
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
  const srv = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    try { const b = readFileSync(join(dir, p)); res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' }); res.end(b); } catch (e) { res.writeHead(404); res.end(); }
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, url: `http://localhost:${srv.address().port}/` })));
}
const fakePrompt = p => p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__prompted = (window.__prompted || 0) + 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e); });

test('Android: install offer and button, install steps, app shortcuts, Back button goes back inside the app', { timeout: 240000 }, async () => {
  const { srv, url } = await serveSite();
  const { browser } = await launch();
  try {
    const man = JSON.parse(readFileSync(join(ROOT, 'web', 'manifest.webmanifest'), 'utf8'));
    assert.deepEqual(man.shortcuts.map(s => s.url), ['./?view=play', './?view=puzzles', './?view=openings', './?view=collection']);
    assert.ok(man.icons.some(i => i.purpose === 'maskable') && man.display === 'standalone' && man.id);
    const c = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, userAgent: ANDROID, serviceWorkers: 'block' });
    const p = await openApp(c, url);
    assert.ok(await p.evaluate(() => !!document.querySelector('link[rel=manifest]')));
    // Chrome says the app can be installed: a one-time offer appears; Install shows the browser's dialog
    await fakePrompt(p);
    await p.waitForSelector('#instOffer');
    await p.addScriptTag({ content: AXE });
    const v = await p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })).violations.map(x => x.id + ': ' + x.nodes.slice(0, 3).map(n => n.target.join(' ') + ' ' + n.failureSummary).join(', ')));
    assert.deepEqual(v, [], 'axe with the install offer showing');
    await p.click('#instOfferGo');
    await p.waitForFunction(() => window.__prompted === 1 && !document.getElementById('instOffer'));
    // Settings → Install as an app: installed now (the user accepted)
    await p.evaluate(() => showView('settings'));
    await p.evaluate(() => { SETQ.sec = 'install'; renderSettings(); });
    await p.waitForSelector('#sb_install');
    assert.match(await p.locator('#sb_install').textContent(), /Installed/);
    // a fresh start where the offer was declined before: no offer, but the Settings button works
    const p2 = await openApp(c, url + '?view=play');
    assert.equal(await p2.evaluate(() => S.view), 'play', '?view= opens a page (the app shortcuts)');
    await p2.evaluate(() => localStorage.setItem('ca.installOffer', 'no'));
    await fakePrompt(p2);
    assert.equal(await p2.locator('#instOffer').count(), 0);
    await p2.evaluate(() => { showView('settings'); SETQ.sec = 'install'; renderSettings(); });
    await p2.waitForSelector('#instBtn');
    assert.match(await p2.locator('#sb_install details summary >> nth=0').textContent(), /Android/, 'the Android steps come first on Android');
    await p2.click('#instBtn'); await p2.waitForFunction(() => window.__prompted === 1);
    // Back: Settings → (Play was before) → ... never leaves the app while there is somewhere to go back to
    await p2.evaluate(() => showView('openings')); await p2.waitForSelector('#opList .oprow');
    await p2.tap('#opList .oprow >> nth=0');
    assert.ok(await p2.evaluate(() => $('view-openings').classList.contains('op-open')));
    await p2.goBack(); await p2.waitForTimeout(300);
    assert.equal(await p2.evaluate(() => [S.view, $('view-openings').classList.contains('op-open')].join()), 'openings,false', 'Back closes the opened line first');
    await p2.goBack(); await p2.waitForTimeout(300);
    assert.equal(await p2.evaluate(() => S.view), 'settings', 'then returns to the previous page');
    assert.ok(p2.url().startsWith(url), 'still in the app');
    assert.deepEqual([...p.errors, ...p2.errors].filter(e => !/service ?worker|sw\.js/i.test(e)), []);
    await c.close();
  } finally { await browser.close(); srv.close(); }
});

test('Phones: the Play board does not move or shrink when the first move is played; all seven buttons are visible; fixed top bar', { timeout: 180000 }, async () => {
  const { browser } = await launch();
  try {
    for (const [w, h, sat, sab] of [[393, 852, 59, 34], [390, 844, 47, 34], [375, 667, 20, 0], [320, 568, 20, 0]]) {
      const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
      await c.addInitScript(([t, b]) => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('--sat', t + 'px'); document.documentElement.style.setProperty('--sab', b + 'px'); }), [sat, sab]);
      const p = await openApp(c);
      await p.evaluate(() => showView('play')); await p.waitForTimeout(900);
      const rect = () => p.evaluate(() => { const r = $('plBoard').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)].join(); });
      const before = await rect();
      await p.evaluate(() => plPlay(parseUci(PL.pos, 'e2e4'), 'me'));
      for (let i = 0; i < 10; i++) { await p.waitForTimeout(80); assert.equal(await rect(), before, `${w}×${h}: board moved after the first move`); }
      await p.evaluate(() => plPlay(parseUci(PL.pos, 'e7e5'), 'me')); await p.waitForTimeout(700);
      assert.equal(await rect(), before, `${w}×${h}: board moved after the second move`);
      const btns = await p.evaluate(() => [...document.querySelectorAll('#plCtl .plbtns .plb')].map(b => { const r = b.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0 && r.height >= 24 && r.width >= 24; }));
      assert.deepEqual(btns, Array(7).fill(true), `${w}×${h}: every button visible and big enough`);
      assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), 'no page scrolling');
      assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.topbar')).position), 'fixed');
      console.log('# board', w, h, await rect());
      assert.ok(+(await rect()).split(',')[2] >= (w <= 320 ? 140 : 200), `${w}×${h}: board is a usable size`);
      await c.close();
    }
  } finally { await browser.close(); }
});

test('Planning marks without dragging: long-press a square, then tap another (arrow) or the same one (mark); works with touch', { timeout: 240000 }, async () => {
  const { browser } = await launch();
  try {
    const c = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const p = await openApp(c);
    // Play (canvas): square centre in page coordinates
    await p.evaluate(() => showView('play')); await p.waitForTimeout(600);
    const at = (id, sq, flip = false) => p.evaluate(([id, sq, flip]) => { const r = $(id).getBoundingClientRect(), f = 'abcdefgh'.indexOf(sq[0]), k = +sq[1] - 1; const x = flip ? 7 - f : f, y = flip ? k : 7 - k; return [r.left + (x + 0.5) * r.width / 8, r.top + (y + 0.5) * r.height / 8]; }, [id, sq, flip]);
    const longPress = async xy => { await p.mouse.move(...xy); await p.mouse.down(); await p.waitForTimeout(600); await p.mouse.up(); };
    const tap = async xy => { await p.mouse.click(...xy); await p.waitForTimeout(80); };
    await longPress(await at('plBoard', 'e2'));
    assert.equal(await p.evaluate(() => PL.marks.pick), 12, 'e2 picked');
    await tap(await at('plBoard', 'e4'));
    assert.deepEqual(await p.evaluate(() => [PL.hist.length, [...PL.marks.arrows.keys()].join(), PL.sel]), [0, '12-28', null], 'an arrow, and no move was played');
    await longPress(await at('plBoard', 'g1')); await tap(await at('plBoard', 'f3'));
    await longPress(await at('plBoard', 'd5')); await tap(await at('plBoard', 'd5'));
    assert.deepEqual(await p.evaluate(() => [[...PL.marks.arrows.keys()].sort().join(), [...PL.marks.squares.keys()].join(), PL.hist.length]), ['12-28,6-21', '35', 0], 'earlier arrows stay; same square = a mark');
    // a normal move still works afterwards and clears the marks
    await tap(await at('plBoard', 'e2')); await tap(await at('plBoard', 'e4'));
    await p.waitForFunction(() => PL.hist.length === 1);
    assert.equal(await p.evaluate(() => PL.marks.any()), false);
    // Review (DOM board): long-press a piece, tap a square: an arrow, not a variation
    await p.evaluate(pgn => importText(pgn), '1. e4 e5 2. Nf3 Nc6 *');
    await p.waitForFunction(() => S.game && S.view === 'review');
    await p.evaluate(() => goto(0)); await p.waitForTimeout(300);
    const before = await p.evaluate(() => [S.ply, !!S.var].join());
    await longPress(await at('board', 'g1')); await tap(await at('board', 'f3'));
    assert.deepEqual(await p.evaluate(() => [[...UI.marks.arrows.keys()].join(), [S.ply, !!S.var].join(), S.sel]), ['6-21', before, null]);
    assert.deepEqual(p.errors, []);
    await c.close();
    // touch (phone): the same with a finger
    const t = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const q = await openApp(t);
    await q.evaluate(() => showView('play')); await q.waitForTimeout(800);
    const cdp = await t.newCDPSession(q);
    const xy = sq => q.evaluate(sq => { const r = $('plBoard').getBoundingClientRect(), f = 'abcdefgh'.indexOf(sq[0]), k = +sq[1] - 1; return [r.left + (f + 0.5) * r.width / 8, r.top + (7 - k + 0.5) * r.height / 8]; }, sq);
    const touch = async (pt, hold) => { const [x, y] = pt; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await q.waitForTimeout(hold); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await q.waitForTimeout(120); };
    await touch(await xy('b1'), 650); await touch(await xy('c3'), 40);
    assert.deepEqual(await q.evaluate(() => [[...PL.marks.arrows.keys()].join(), PL.hist.length]), ['1-18', 0]);
    assert.deepEqual(q.errors, []);
    await t.close();
  } finally { await browser.close(); }
});

test('Openings: Learn this line — your moves from memory, wrong moves not played, hints, result saved; as Black too', { timeout: 240000 }, async () => {
  const { browser } = await launch();
  try {
    for (const [w, h, mob] of [[1400, 900, false], [390, 844, true]]) {
      const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: mob, isMobile: mob });
      const p = await openApp(c);
      await p.evaluate(() => showView('openings'));
      await p.waitForSelector('#opList .oprow');
      await p.evaluate(() => opSelectFamily('Italian Game'));
      const line = await p.evaluate(() => OP.ucis.join(' '));
      assert.equal(line, 'e2e4 e7e5 g1f3 b8c6 f1c4');
      await p.click('#opLearn');
      await p.waitForSelector('#opDrillInfo');
      const sq = s => p.evaluate(s => { const r = $('opBoard').getBoundingClientRect(), f = 'abcdefgh'.indexOf(s[0]), k = +s[1] - 1, fl = !!OP.flip; return [r.left + ((fl ? 7 - f : f) + 0.5) * r.width / 8, r.top + ((fl ? k : 7 - k) + 0.5) * r.height / 8]; }, s);
      const move = async (a, b) => { const A = await sq(a), B = await sq(b); if (mob) { await p.touchscreen.tap(...A); await p.touchscreen.tap(...B); } else { await p.mouse.click(...A); await p.mouse.click(...B); } };
      // wrong first move: not played, counted once
      await move('d2', 'd4');
      assert.deepEqual(await p.evaluate(() => [OP.drill.ply, OP.drill.mistakes, OP.drill.tries]), [0, 1, 1]);
      await move('c2', 'c4'); assert.equal(await p.evaluate(() => [OP.drill.mistakes, OP.drill.hint].join()), '1,1', 'second wrong try: still one mistake, the piece is shown');
      assert.match(await p.locator('#opDrillInfo').textContent(), /outlined/);
      await move('e2', 'e4');
      await p.waitForFunction(() => OP.drill.ply === 2, null, { timeout: 5000 });   // the app answered e5
      await move('g1', 'f3'); await p.waitForFunction(() => OP.drill.ply === 4, null, { timeout: 5000 });
      await move('f1', 'c4');
      await p.waitForFunction(() => OP.drill.done);
      assert.match(await p.locator('#opDrillInfo').textContent(), /Done, with 1 mistake/);
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('ca.opLearn'))['e2e4 e7e5 g1f3 b8c6 f1c4|w'].best), 1);
      await p.addScriptTag({ content: AXE });
      const v = await p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })).violations.map(x => x.id + ': ' + x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', ')));
      assert.deepEqual(v, [], `axe, learning (${w}px)`);
      // again, as Black: the app plays White's moves
      await p.click('#opDrAgain'); await p.waitForFunction(() => OP.drill && !OP.drill.done && OP.drill.ply === 0);
      await p.click('#opDrSide');
      await p.waitForFunction(() => OP.drill.side === 'b' && OP.drill.ply === 1 && OP.flip);
      await move('e7', 'e5'); await p.waitForFunction(() => OP.drill.ply === 3, null, { timeout: 5000 });
      await move('b8', 'c6'); await p.waitForFunction(() => OP.drill.done, null, { timeout: 5000 });
      assert.match(await p.locator('#opDrillInfo').textContent(), /without a mistake/);
      if (mob) assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), 'no page scrolling');
      await p.click('#opDrStop');
      assert.match(await p.locator('#opDetail').textContent(), /Learned 1×/);
      assert.deepEqual(p.errors, []);
      await c.close();
    }
  } finally { await browser.close(); }
});
