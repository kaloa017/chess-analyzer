// Browser tests for 3.8: planning arrows/highlights with the right mouse button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, OPERA } from './helpers.mjs';

const FAST = { depth: 10, deep: false };
const setFast = ctx => ctx.addInitScript(s => { if (!localStorage.getItem('ca.settings')) localStorage.setItem('ca.settings', s); }, JSON.stringify(FAST));
// centre of a square (0 = a1) on the review board, white at the bottom
const sqPt = async (p, sq) => p.evaluate(s => { const r = document.getElementById('board').getBoundingClientRect(), q = r.width / 8, f = s & 7, rk = s >> 3; const fl = S.flip; return [r.left + ((fl ? 7 - f : f) + 0.5) * q, r.top + ((fl ? rk : 7 - rk) + 0.5) * q]; }, sq);
async function rdrag(p, from, to, mods = []) {
  const [x1, y1] = await sqPt(p, from), [x2, y2] = await sqPt(p, to);
  for (const m of mods) await p.keyboard.down(m);
  await p.mouse.move(x1, y1); await p.mouse.down({ button: 'right' }); await p.mouse.move(x2, y2, { steps: 4 }); await p.mouse.up({ button: 'right' });
  for (const m of mods) await p.keyboard.up(m);
}

test('right mouse button: arrows, knight arrows, square highlights, colours, toggling, left click clears', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.game && S.game.plies.length > 10);
    const arrows = () => p.evaluate(() => document.querySelectorAll('#arrows path').length);
    await rdrag(p, 12, 28);                                  // e2-e4
    assert.equal(await arrows(), 1);
    assert.equal(await p.evaluate(() => document.querySelector('#arrows path').getAttribute('stroke')), '#ffaa00');
    await rdrag(p, 6, 21);                                   // g1-f3: knight jump, L-shaped
    assert.equal(await arrows(), 2);
    assert.equal(await p.evaluate(() => (document.querySelectorAll('#arrows path')[1].getAttribute('d').match(/L/g) || []).length), 2, 'knight arrow has a corner');
    await rdrag(p, 12, 28);                                  // same arrow again removes it
    assert.equal(await arrows(), 1);
    await rdrag(p, 3, 39, ['Shift']);                        // green with Shift
    assert.ok(await p.evaluate(() => [...document.querySelectorAll('#arrows path')].some(e => e.getAttribute('stroke') === '#9fcf3f')));
    await rdrag(p, 36, 36);                                  // right-click e5: highlight
    assert.equal(await p.evaluate(() => document.querySelector('#board .sq[data-sq="36"]').classList.contains('mk')), true);
    assert.equal(await p.evaluate(() => S.idx), 0, 'right-clicking does not move pieces or change the move');
    const shot = await p.locator('#boardFrame').screenshot(); assert.ok(shot.length > 1000);
    await p.screenshot({ path: '/tmp/marks.png' });
    const [x, y] = await sqPt(p, 27); await p.mouse.click(x, y);   // left click clears everything
    assert.equal(await arrows(), 0);
    assert.equal(await p.locator('#board .sq.mk').count(), 0);
    await rdrag(p, 12, 28); await p.keyboard.press('ArrowRight');    // a new position clears the marks
    await p.waitForFunction(() => S.idx === 1);
    assert.equal(await arrows(), 0);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('quick start on the empty Review page: paste a PGN and analyse; username box; Library opens on Games', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.waitForSelector('#panel .qs');
    assert.equal(await p.locator('#qsUser').count(), 1, 'asks for the Chess.com username when none is set');
    await p.fill('#qsPgn', OPERA); await p.click('#qsGo');
    await p.waitForFunction(() => S.game && S.game.plies.length > 10);
    // a move that cannot be read: the game is cut there, and the user is told
    await p.evaluate(() => importText('1. e4 e5 2. Ke3 Nc6 *'));
    await p.waitForFunction(() => S.game.plies.length === 2);
    assert.match(await p.locator('#toast').innerText(), /Could not read move "Ke3"[\s\S]*Only the 2 moves before it/);
    await p.click('#nav [data-view="collection"]');
    assert.equal(await p.evaluate(() => C.tab), 'games');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('quick start ignores late games from the previous account and skips variant-only archives', async () => {
  const ctx = await launch();
  try {
    const p = await openApp(ctx.context);
    const names = await p.evaluate(async () => {
      let finish;
      const late = new Promise(resolve => { finish = resolve; });
      ccClient.archives = async user => user === 'first' ? ['old'] : ['standard', 'variants'];
      const game = opp => ({ rules: 'chess', pgn: '1. e4', end_time: 1, white: { username: 'second' }, black: { username: opp } });
      ccClient.month = async url => url === 'old' ? late : url === 'variants' ? Array(10).fill({ rules: 'bughouse', pgn: '1. e4' }) : [game('CurrentOpponent')];
      SET.ccUser = 'first';
      const first = qsRenderCc();
      await Promise.resolve();
      SET.ccUser = 'second';
      await qsRenderCc();
      finish([game('OldOpponent')]); await first;
      return [...document.querySelectorAll('#qsCc .qs-main b')].map(e => e.textContent);
    });
    assert.deepEqual(names, ['CurrentOpponent']);
  } finally { await ctx.browser.close(); }
});

test('stopping an in-flight monthly archive keeps the game list unchanged and clears loading', async () => {
  const ctx = await launch();
  try {
    const p = await openApp(ctx.context);
    const result = await p.evaluate(async () => {
      Object.assign(CCV, { profile: { username: 'alice' }, user: 'alice', range: 'all', archives: ['month'] });
      let finish;
      ccClient.month = () => new Promise(resolve => { finish = resolve; });
      const load = ccLoadGames();
      CCV.loadTok.stop = true;
      finish([{ url: 'cancelled' }]); await load;
      return [CCV.games.length, CCV.months.size, CCV.loading, CCV.loadTok];
    });
    assert.deepEqual(result, [0, 0, null, null]);
  } finally { await ctx.browser.close(); }
});

/* The desktop engine path: window.desktop.engine is backed by desktop/native-engine.cjs (the module the Electron main
   process uses), which spawns a real UCI process. Here that process is the bundled Stockfish run by Node, standing in
   for the official native binary that the release build ships. */
import { createRequire } from 'node:module';
import { mkdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { createHost } = require('../../desktop/native-engine.cjs');
function cliEngine() {
  const dir = join(tmpdir(), 'ca-native-test'); mkdirSync(dir, { recursive: true });
  const a = join(import.meta.dirname, '..', '..', 'src', 'assets');
  copyFileSync(join(a, 'stockfish-19-lite.js'), join(dir, 'sf.js'));
  for (const w of ['sf.wasm', 'stockfish.wasm']) copyFileSync(join(a, 'stockfish-19-lite.wasm'), join(dir, w));
  process.env.CA_ENGINE = process.execPath; process.env.CA_ENGINE_ARGS = JSON.stringify([join(dir, 'sf.js')]);
}
async function bridge(page, o = {}) {
  let q = [], timer = null;
  const host = createHost({ dirs: [], emit: (id, kind, payload) => { q.push([id, kind, payload]); if (!timer) timer = setTimeout(() => { const b = q; q = []; timer = null; page.evaluate(x => window.__engEv(x), b).catch(() => {}); }, 5); } });
  const st = { installed: !o.notInstalled };
  await page.exposeFunction('__engInfo', () => (o.missing || !st.installed ? { available: false, installable: !o.missing, cores: 3, memMB: 8000 } : { available: true, cores: 3, memMB: 8000, about: 'Stockfish test build', removable: true, installable: true }));
  await page.exposeFunction('__engInstall', async () => {
    for (const [phase, got] of [['Finding the latest Stockfish release', 0], ['Downloading', 40e6], ['Downloading', 80e6], ['Unpacking', 0], ['Checking the engine', 0]]) { await page.evaluate(x => window.__engProg(x), { phase, got, total: 80e6 }).catch(() => {}); await new Promise(r => setTimeout(r, 60)); }
    if (o.installFails) return { ok: false, message: 'HTTP 503' };
    st.installed = true; return { ok: true, name: 'Stockfish 19', tag: 'sf_19' };
  });
  await page.exposeFunction('__engUninstall', () => { st.installed = false; return { ok: true }; });
  await page.exposeFunction('__engStart', () => { if (o.broken) throw new Error('cannot start'); return host.start(); });
  await page.exposeFunction('__engSend', (id, c) => host.send(id, c));
  await page.exposeFunction('__engStop', id => host.stop(id));
  await page.addInitScript(() => {
    window.desktop = { engine: { info: () => window.__engInfo(), start: () => window.__engStart(), send: (id, c) => { window.__engSend(id, c); }, stop: id => window.__engStop(id), onEvent: fn => { window.__engFn = fn; },
      install: () => window.__engInstall(), uninstall: () => window.__engUninstall(), onInstallProgress: fn => { window.__engProg = fn; } } };
    window.__engEv = b => b.forEach(([i, k, p]) => window.__engFn && window.__engFn(i, k, p));
  });
  return host;
}

test('desktop engine: reviews run on the native engine through the bridge, deeper; falls back to Lite if it fails', async () => {
  cliEngine();
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await ctx.context.newPage(); p.errors = [];
    p.on('pageerror', e => p.errors.push(String(e)));
    const host = await bridge(p);
    await p.goto((await import('./helpers.mjs')).APP_URL);
    await p.keyboard.press('Escape');
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.res && !S.res.partial && !S.running, null, { timeout: 240000 });
    const r = await p.evaluate(() => ({ id: ENGINE.id, name: ENGINE.name, threads: ENGINE.threads, engine: S.res.engine, depth: S.res.depth, acc: S.res.accuracy }));
    assert.equal(r.id, 'native');
    assert.match(r.name, /Stockfish 19 Lite WASM \(desktop\)/, 'name comes from the engine itself');
    assert.equal(r.threads, 2, 'all cores but one');
    assert.equal(r.depth, 14, 'four plies deeper than the depth setting (10)');
    assert.ok(r.acc.w > 0 && r.acc.b > 0);
    assert.ok(host.count() >= 1);
    // the Settings page lists it as running
    await p.click('#nav [data-view="settings"]');
    assert.match(await p.locator('label.eng:has(input[value="native"])').innerText(), /running/);
    assert.deepEqual(p.errors, []);
    await p.close(); assert.ok(true);
    // a desktop engine that cannot start: Lite takes over
    const p2 = await ctx.context.newPage(); await bridge(p2, { broken: true });
    await p2.goto((await import('./helpers.mjs')).APP_URL);
    await p2.waitForFunction(() => typeof getEngine === 'function');
    assert.equal(await p2.evaluate(async () => (await getEngine()).id), 'stockfish');
    assert.match(await p2.evaluate(() => String(ENGINE_STATUS.native)), /cannot start/);
    host.stopAll();
  } finally { await ctx.browser.close(); }
});

test('desktop engine download: offered on the empty Review page, progress shown, then used; Settings can remove it', async () => {
  cliEngine();
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await ctx.context.newPage(); p.errors = [];
    p.on('pageerror', e => p.errors.push(String(e)));
    p.on('dialog', d => d.accept());
    const host = await bridge(p, { notInstalled: true });
    await p.goto((await import('./helpers.mjs')).APP_URL);
    await p.waitForSelector('#qsEng .qs-offer');
    assert.match(await p.locator('#qsEng').innerText(), /about 80 MB/);
    assert.equal(await p.evaluate(async () => (await getEngine()).id), 'stockfish', 'Lite until the download');
    await p.click('#qsEngGo');
    await p.waitForFunction(() => /installed/.test(document.getElementById('toast').innerText));
    assert.equal(await p.locator('#qsEng .qs-offer').count(), 0);
    assert.equal(await p.evaluate(async () => (await getEngine()).id), 'native', 'the next analysis uses the downloaded engine');
    // Settings: shown as running, with a Remove button
    await p.click('#nav [data-view="settings"]');
    await p.waitForSelector('label.eng:has(input[value="native"]) [data-eng="remove"]');
    await p.click('[data-eng="remove"]');
    await p.waitForSelector('label.eng:has(input[value="native"]) [data-eng="install"]');
    assert.equal(await p.evaluate(async () => (await getEngine()).id), 'stockfish');
    // "Not now" hides the offer for good
    await p.evaluate(() => showView('review'));
    await p.waitForSelector('#qsEng .qs-offer');
    await p.click('#qsEngNo');
    assert.equal(await p.evaluate(() => SET.nativeOffer), false);
    assert.deepEqual(p.errors, []);
    host.stopAll();
    // a failed download is reported and nothing changes
    const p2 = await ctx.context.newPage(); await bridge(p2, { notInstalled: true, installFails: true });
    await p2.goto((await import('./helpers.mjs')).APP_URL);
    await p2.evaluate(() => showView('settings'));
    await p2.click('[data-eng="install"]');
    await p2.waitForFunction(() => /could not be downloaded: HTTP 503/.test(document.getElementById('toast').innerText));
    assert.match(await p2.locator('label.eng:has(input[value="native"])').innerText(), /not downloaded/);
  } finally { await ctx.browser.close(); }
});
