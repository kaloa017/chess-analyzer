// 3.18.4: speed (Chart.js runs on the first chart, the engine's WASM is embedded compressed, the eval bar animates a
// transform, Review scrolls the move list and strip in the next frame, the Library reads only what a tab needs and
// keeps it until something is saved) and the red loss chip's contrast in every theme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, waitAnalysed, SHORT, OPERA } from './helpers.mjs';

const settings = context => context.addInitScript(() => { if (!localStorage.getItem('ca.settings')) localStorage.setItem('ca.settings', JSON.stringify({ depth: 6, deep: false })); });
const nextFrames = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

test('Chart.js runs on the first chart; the compressed engine analyses; the eval bar is scaled from White’s side', async () => {
  const { browser, context } = await launch();
  try {
    await settings(context);
    const p = await openApp(context);
    assert.equal(await p.evaluate(() => typeof Chart), 'undefined', 'Chart.js is not evaluated at start-up');
    assert.equal(await p.evaluate(() => document.getElementById('sf19-wasm').dataset.enc), 'deflate-raw', 'the WASM is stored compressed');
    await p.evaluate(pgn => importText(pgn), OPERA);
    await waitAnalysed(p);
    assert.equal(await p.evaluate(() => typeof Chart), 'function', 'loaded for the evaluation graph');
    assert.ok(await p.evaluate(() => !!document.querySelector('#evalgraph canvas')), 'the graph is drawn');
    const bar = () => p.evaluate(() => {
      const f = document.getElementById('evalfill'), cs = getComputedStyle(f), [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat);
      const m = /scale([XY])\(([^)]+)\)/.exec(f.style.transform) || [];
      return { axis: m[1], share: 100 * parseFloat(m[2]), now: +document.getElementById('evalbar').getAttribute('aria-valuenow'), ox, oy, w: f.offsetWidth, h: f.offsetHeight };
    });
    for (const i of [0, 12, 33]) {
      await p.evaluate(x => goto(x), i);
      const b = await bar();
      assert.equal(b.axis, 'Y', 'a vertical bar on wide screens');
      assert.ok(Math.abs(b.share - b.now) < 1, `move ${i}: the white part is White’s share (${b.share} vs ${b.now})`);
      assert.ok(Math.abs(b.oy - b.h) < 1, 'White grows from the bottom');
    }
    await p.evaluate(() => { S.flip = true; renderAll(); });
    assert.ok(Math.abs((await bar()).oy) < 1, 'flipped: White grows from the top');
    await p.evaluate(() => { S.flip = false; renderAll(); });
    // stepping: the move list follows the current move one frame later
    await p.evaluate(() => { showTab('moves'); goto(0); goto(S.game.plies.length); });
    await nextFrames(p);
    const seen = await p.evaluate(() => {
      const cur = document.querySelector('#panel .cur'); if (!cur) return 'no current move';
      let box = cur.parentElement; while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      if (!box) return 'no scroll box';
      const r = cur.getBoundingClientRect(), b = box.getBoundingClientRect();
      return r.top >= b.top - 1 && r.bottom <= b.bottom + 1 ? 'visible' : `outside ${r.top}-${r.bottom} of ${b.top}-${b.bottom}`;
    });
    assert.equal(seen, 'visible');
    // phones: the strip scrolls to the current move
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForFunction(() => document.documentElement.dataset.w === 'phone');
    await p.evaluate(() => { goto(0); goto(S.game.plies.length); });
    await nextFrames(p);
    const strip = await p.evaluate(() => { const el = document.getElementById('mstrip'), cur = el.querySelector('.cur'), r = cur.getBoundingClientRect(), b = el.getBoundingClientRect(); return { left: el.scrollLeft, inside: r.left >= b.left - 1 && r.right <= b.right + 1 }; });
    assert.ok(strip.left > 0 && strip.inside, `the last move is in view (${JSON.stringify(strip)})`);
    const hb = await bar();
    assert.equal(hb.axis, 'X', 'a horizontal bar on phones');
    assert.ok(Math.abs(hb.share - hb.now) < 1 && Math.abs(hb.ox) < 1, 'White grows from the left');
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('the Library opens on Games without reading the moves, and reads nothing again until something is saved', async () => {
  const { browser, context } = await launch();
  try {
    await settings(context);
    const p = await openApp(context);
    await p.evaluate(pgn => importText(pgn), SHORT);
    await waitAnalysed(p);
    await p.waitForFunction(async () => (await Store.allGames()).length === 1);
    await p.evaluate(() => {
      window.__reads = { moves: 0, allGames: 0, allReviews: 0, reviewIndex: 0 };
      for (const k of Object.keys(window.__reads)) { const f = Store[k]; Store[k] = (...a) => { window.__reads[k]++; return f(...a); }; }
    });
    const reads = () => p.evaluate(() => ({ ...window.__reads }));
    await p.evaluate(() => showView('collection'));
    await p.waitForSelector('#colBody table.savedg');
    assert.deepEqual(await reads(), { moves: 0, allGames: 1, allReviews: 0, reviewIndex: 0 }, 'Games needs only the game list');
    const visit = async () => {
      await p.click('#coltabs [data-ctab="moves"]'); await p.waitForSelector('#colList .mcard, #colList .empty');
      await p.click('#coltabs [data-ctab="stats"]'); await p.waitForSelector('#libAcc canvas, #libAcc .empty');
      await p.click('#coltabs [data-ctab="games"]'); await p.waitForSelector('#colBody table.savedg');
    };
    await visit();
    const first = await reads();
    assert.equal(first.moves, 1, 'the moves are read once, for the Catalogue');
    assert.equal(first.reviewIndex, 1, 'the reviews are listed once, for Statistics');
    assert.equal(first.allReviews, 0, 'and not read all at once (since 3.18.6 only the ones needed are read)');
    await p.evaluate(() => showView('review'));
    await p.evaluate(() => showView('collection'));
    await visit();
    assert.deepEqual(await reads(), first, 'a second visit reads nothing again');
    // a change (here: the game is deleted) makes the next visit read again
    await p.evaluate(async () => { await Store.deleteGame([...C.games.keys()][0]); showView('review'); showView('collection'); });
    await p.waitForSelector('#colBody .empty.big');
    assert.equal((await reads()).allGames, 2, 'read again after a change');
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('the red loss chip reads at 4.5:1 or more on the panel and on a chip in both themes and on phones', async () => {
  const { browser, context } = await launch();
  try {
    const p = await openApp(context);
    const check = () => p.evaluate(() => {
      const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim(), ink = chipInk('--bad');
      return { ink, panel2: +contrastRatio(ink, v('--panel2')).toFixed(2), panel: +contrastRatio(ink, v('--panel')).toFixed(2) };
    });
    for (const [w, h] of [[1400, 950], [390, 844]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForFunction(phone => (document.documentElement.dataset.w === 'phone') === phone, w < 640);
      for (const theme of ['dark', 'light']) {
        await p.evaluate(t => { SET.theme = t; applySettings(); }, theme);
        const r = await check();
        assert.ok(r.panel2 >= 4.5 && r.panel >= 4.5, `${w}px ${theme}: ${JSON.stringify(r)}`);
      }
    }
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});
