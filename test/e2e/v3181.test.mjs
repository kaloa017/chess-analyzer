// 3.18.1: the web app never waits on a stuck connection (iPhone white screen); the saved-games database reconnects; and
// keyboard / screen-reader fixes: file pickers, tab lists, sheets, focus after redraws, headings, status messages,
// form-field borders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openApp, SHORT } from './helpers.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const ready = (p, timeout = 30000) => p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout });

test('the installed web app opens from its saved copy when the connection hangs, fails or is gone', { timeout: 240000 }, async () => {
  const page = readFileSync(path.join(ROOT, 'chess-analyzer.html'));
  const TYPES = { 'sw.js': 'text/javascript', 'manifest.webmanifest': 'application/manifest+json', 'icon-192.png': 'image/png', 'icon-512.png': 'image/png', 'apple-touch-icon.png': 'image/png' };
  let mode = 'ok';
  const timers = new Set();
  const srv = createServer((req, res) => {
    const name = new URL(req.url, 'http://x').pathname.replace(/^\/+/, '') || 'index.html';
    const body = name === 'index.html' ? page : TYPES[name] ? readFileSync(path.join(ROOT, 'web', name)) : null;
    if (!body) { res.writeHead(404); res.end(); return; }
    const send = () => {
      if (res.destroyed) return;
      if (name === 'index.html' && mode === '503') { res.writeHead(503, { 'content-type': 'text/plain' }); res.end('Service Unavailable'); return; }
      const etag = '"' + createHash('sha1').update(body).digest('hex').slice(0, 16) + '"';
      const head = { 'content-type': name === 'index.html' ? 'text/html; charset=utf-8' : TYPES[name], etag };
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, head); res.end(); return; }
      res.writeHead(200, head); res.end(body);
    };
    if (name === 'index.html' && mode === 'slow') { const t = setTimeout(() => { timers.delete(t); send(); }, 20000); timers.add(t); } else send();
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = `http://localhost:${srv.address().port}/`;
  const { browser } = await launch();
  try {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await openApp(c, url);
    await p.evaluate(async () => { await navigator.serviceWorker.register('./sw.js'); await navigator.serviceWorker.ready; });
    await p.waitForTimeout(1000);
    await p.goto(url); await ready(p);
    assert.ok(await p.evaluate(() => !!navigator.serviceWorker.controller), 'the service worker controls the page');
    const start = async (m, offline = false) => {
      mode = m; await c.setOffline(offline);
      const t = Date.now();
      await p.goto(url, { timeout: 30000 }); await ready(p);
      return Date.now() - t;
    };
    assert.ok(await start('ok') < 5000, 'a normal start');
    // a server error used to be shown as the page (a white screen in an iPhone home-screen app)
    await start('503');
    assert.equal(await p.evaluate(() => !!document.getElementById('view-review')), true, 'a server error shows the saved app');
    // a connection that hangs: the saved copy after about 3 s, instead of waiting for the network
    const slow = await start('slow');
    assert.ok(slow < 9000, `a stuck connection took ${slow} ms`);
    await start('ok', true);
    assert.equal(p.errors.filter(e => !/Failed to load resource/.test(e)).length, 0, p.errors.join('\n'));
  } finally { for (const t of timers) clearTimeout(t); await browser.close(); srv.closeAllConnections(); srv.close(); }
});

test('saved games still load after the database connection was closed', { timeout: 60000 }, async () => {
  const { browser } = await launch();
  try {
    const p = await openApp(await browser.newContext());
    // closed (a closing connection throws InvalidStateError) and lost (the browser fires close, as iOS does)
    assert.equal(await p.evaluate(async () => { (await openDb()).close(); return Array.isArray(await Store.allGames()); }), true);
    assert.equal(await p.evaluate(async () => { const db = await openDb(); db.onclose(); return (await openDb()) !== db && Array.isArray(await Store.allGames()); }), true);
  } finally { await browser.close(); }
});

test('keyboard: file pickers are buttons, tab lists follow the arrow keys, focus survives a redraw', { timeout: 120000 }, async () => {
  const { browser } = await launch();
  try {
    const c = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await c.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 6, deep: false }));
    const p = await openApp(c);
    assert.equal(await p.locator('label input[type=file]').count(), 0, 'no file input hidden inside a label');
    await p.evaluate(() => showImportDlg());
    const chooser = p.waitForEvent('filechooser', { timeout: 5000 });
    await p.focus('button[data-file="pgnFile"]'); await p.keyboard.press('Enter');
    await chooser;
    assert.deepEqual(await p.evaluate(() => [$('status').getAttribute('role'), $('pgnMsg').getAttribute('role'), $('pgnText').getAttribute('aria-describedby')]), [null, 'status', 'pgnMsg']);
    await p.evaluate(() => $('dlg').close());

    await p.evaluate(pgn => importText(pgn), SHORT);
    await p.waitForFunction(() => S.game && S.game.plies.length >= 4);
    await p.evaluate(() => goto(2));
    const tabs = await p.evaluate(() => [...document.querySelectorAll('#rtabs [role=tab]')].filter(t => t.offsetParent !== null).map(t => t.dataset.tab));
    // with keyboard focus on a tab, ArrowRight opens the next tab and leaves the game where it was
    await p.focus(`#rtabs [data-tab="${tabs[0]}"]`);
    await p.keyboard.press('ArrowRight');
    assert.deepEqual(await p.evaluate(() => [S.idx, document.activeElement.dataset.tab, document.querySelector('#rtabs [aria-selected=true]').dataset.tab]), [2, tabs[1], tabs[1]]);
    // after a mouse click on a tab, the arrow keys still step through the game
    await p.click(`#rtabs [data-tab="${tabs[0]}"]`);
    await p.keyboard.press('ArrowRight');
    assert.equal(await p.evaluate(() => S.idx), 3);

    // a panel rebuilt with innerHTML: the focused control's twin gets the focus; focus that left on purpose stays away
    assert.deepEqual(await p.evaluate(async () => {
      const box = document.createElement('div'), html = '<button data-v="a">A</button><button data-v="b">B</button>', tick = () => new Promise(r => setTimeout(r, 0));
      box.id = 'kfTest'; box.innerHTML = html; document.body.append(box);
      box.querySelector('[data-v=b]').focus(); box.innerHTML = html; await tick();
      const kept = document.activeElement.dataset.v;
      document.activeElement.blur(); await tick(); box.innerHTML = html; await tick();
      const away = document.activeElement === document.body;
      box.remove(); return [kept, away];
    }), ['b', true]);
    // and in the app: the Play mode buttons are redrawn when one is chosen
    await p.evaluate(() => showView('play'));
    await p.focus('#plMode [data-m="bot"]'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => PL.mode === 'bot');
    assert.deepEqual(await p.evaluate(() => [document.activeElement.dataset.m, document.activeElement.getAttribute('aria-pressed')]), ['bot', 'true']);
  } finally { await browser.close(); }
});

test('phones: the sheets take the focus and give it back, every page keeps a heading, and axe passes', { timeout: 150000 }, async () => {
  const { browser } = await launch();
  try {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await c.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 6, deep: false }));
    const p = await openApp(c);
    await p.addScriptTag({ content: AXE });
    const axeRun = () => p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`));
    await p.evaluate(pgn => importText(pgn), SHORT);
    await p.waitForSelector('#pact [data-a="sheet"]', { state: 'visible' });
    await p.focus('#pact [data-a="sheet"]'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.documentElement.classList.contains('sheet'));
    await p.waitForTimeout(600);   // let the slide-up finish: axe reads the colours where the elements are
    assert.deepEqual(await p.evaluate(() => [document.activeElement.id, $('left').inert, $('right').getAttribute('role')]), ['sheetClose', true, 'dialog']);
    assert.deepEqual(await axeRun(), [], 'the analysis sheet');
    await p.keyboard.press('Escape');
    assert.deepEqual(await p.evaluate(() => [document.activeElement.dataset.a, $('left').inert, $('right').getAttribute('role')]), ['sheet', false, null]);
    // the move strip says what each move was
    assert.match(await p.evaluate(() => document.querySelector('#mstrip button').getAttribute('aria-label')), /^1\. f3\b/);

    await p.evaluate(() => showView('puzzles'));
    await p.waitForSelector('#view-puzzles .vsheetbtn', { state: 'visible' });
    await p.focus('#view-puzzles .vsheetbtn'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => $('puzzlesSheet').classList.contains('open'));
    await p.waitForTimeout(600);
    assert.deepEqual(await p.evaluate(() => [document.activeElement.matches('#puzzlesSheet [data-close]'), document.querySelector('#view-puzzles .vsheetbtn').getAttribute('aria-expanded')]), [true, 'true']);
    assert.deepEqual(await axeRun(), [], 'the Puzzles sheet');
    await p.keyboard.press('Escape');
    assert.deepEqual(await p.evaluate(() => [document.activeElement.classList.contains('vsheetbtn'), document.activeElement.getAttribute('aria-expanded')]), [true, 'false']);

    for (const v of ['puzzles', 'play', 'chesscom', 'openings']) {
      const got = await p.evaluate(v => {
        showView(v);
        const h = document.querySelector(`#view-${v} h2`), cs = getComputedStyle(h), b = h.getBoundingClientRect();
        return [$('view-' + v).getAttribute('role'), cs.display !== 'none' && cs.visibility !== 'hidden', Math.min(b.width, h.parentElement.getBoundingClientRect().width) <= 1];
      }, v);
      assert.deepEqual(got, ['main', true, true], v);
    }
  } finally { await browser.close(); }
});

test('form fields and switches have a 3:1 border in every theme', { timeout: 120000 }, async () => {
  const { browser } = await launch();
  const low = [];
  try {
    for (const [theme, w, h] of [['dark', 1400, 900], ['light', 1400, 900], ['dark', 390, 844]]) {
      const c = await browser.newContext({ viewport: { width: w, height: h } });
      await c.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ theme }));
      const p = await openApp(c);
      await p.evaluate(() => { showView('settings'); showImportDlg(); });
      const r = await p.evaluate(() => {
        const rgb = s => s.match(/[\d.]+/g).slice(0, 3).map(Number);
        const lum = c => { const [r, g, b] = c.map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const bgOf = el => { for (let e = el.parentElement; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c !== 'transparent' && !/,\s*0\)$/.test(c)) return rgb(c); } return [255, 255, 255]; };
        const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const fields = [...document.querySelectorAll('#pgnText, #view-settings select')].map(el => [el.id || el.tagName, ratio(rgb(getComputedStyle(el).borderTopColor), bgOf(el))]);
        const sw = document.querySelector('#view-settings .tog input:not(:checked) + .sw');
        if (sw) fields.push(['switch', ratio(rgb(getComputedStyle(sw).boxShadow.match(/rgba?\([^)]*\)/)[0]), bgOf(sw))]);
        return fields;
      });
      assert.ok(r.length > 2, 'fields found');
      for (const [n, x] of r) if (x < 3) low.push(`${theme} ${w}px ${n} ${x.toFixed(2)}:1`);
      await c.close();
    }
  } finally { await browser.close(); }
  assert.deepEqual(low, []);
});
