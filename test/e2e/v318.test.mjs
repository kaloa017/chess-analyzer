// 3.18.0: the layout mode is known before the first paint; switching between the phone and wider layouts does not fade
// colours (a contrast check once caught the Import button half-way between gold and green).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { launch, openApp, OPERA } from './helpers.mjs';
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

// the a11y scan only met this when the engine happened to label the current move Inaccuracy, Mistake…: force every label
test('the current move keeps 4.5:1 for every coloured label, on its tinted row and phone chip, in both themes', { timeout: 300000 }, async () => {
  const { browser } = await launch();
  const bad = [];
  try {
    for (const theme of ['light', 'dark']) {
      const c = await browser.newContext({ viewport: { width: 1400, height: 900 } });
      await c.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 6, deep: false, theme }));
      const p = await openApp(c);
      await p.evaluate(pgn => importText(pgn), OPERA);
      await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
      await p.addScriptTag({ content: AXE });
      for (const [w, h, phone] of [[1400, 900, false], [390, 844, true]]) {
        await p.setViewportSize({ width: w, height: h });
        await p.waitForFunction(ph => (document.documentElement.dataset.w === 'phone') === ph, phone);
        for (const cls of ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']) {
          const v = await p.evaluate(async cls => {
            S.res.moves[19].cls = cls; renderMoves.key = null; goto(20); showTab('moves'); renderAll(false);
            await new Promise(r => setTimeout(r, 200));
            const r = await axe.run({ include: [['.mr.cur'], ['#mstrip .cur'], ['.moves .mv.cur']] }, { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations'] });
            return r.violations.flatMap(x => x.nodes.map(n => `${n.target.join(' ')} ${n.any.map(a => a.data && a.data.contrastRatio).join('/')}:1`));
          }, cls);
          for (const x of v) bad.push(`${theme} ${phone ? 'phone' : 'desktop'} ${cls}: ${x}`);
        }
      }
      assert.deepEqual(p.errors, []);
      await c.close();
    }
  } finally { await browser.close(); }
  assert.deepEqual(bad, []);
});

// the inked colours are written into the list's HTML: a new theme or layout mode must draw the list again, unforced
test('after a theme change or a switch to the phone layout the move list is drawn again in colours that read there', { timeout: 300000 }, async () => {
  const { browser } = await launch();
  try {
    const c = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await c.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 6, deep: false, theme: 'dark' }));
    const p = await openApp(c);
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
    await p.addScriptTag({ content: AXE });
    // set up once (the only forced redraw): move 20 is a blunder, the move list is open on it
    await p.evaluate(async () => { S.res.moves[19].cls = 'blunder'; renderMoves.key = null; goto(20); showTab('moves'); renderAll(false); await new Promise(r => setTimeout(r, 200)); });
    // the label's own colour, the shade curInk() gives for the page as it is now (both as rgb()), and axe's verdict
    const look = sel => p.evaluate(async sel => {
      const el = document.querySelector(sel), t = document.createElement('i');
      t.style.color = curInk(CLS.blunder.color);
      const r = await axe.run({ include: [[sel]] }, { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations'] });
      return { ink: el ? el.style.color : 'missing', want: t.style.color, bad: r.violations.length };
    }, sel);
    const dark = await look('.mr.cur .san');
    assert.equal(dark.ink, dark.want, 'dark: the label is inked for the dark theme');
    // the theme changes in Settings: the list is drawn again for the light background
    await p.evaluate(async () => { SET.theme = 'light'; applySettings(); await new Promise(r => setTimeout(r, 300)); });
    const light = await look('.mr.cur .san');
    assert.notEqual(light.want, dark.want, 'light and dark need different shades');
    assert.equal(light.ink, light.want, 'light: the label was drawn again in the light-theme shade');
    assert.equal(light.bad, 0, 'light: 4.5:1 on the current move');
    // back to dark, then the phone layout (its own lighter dark greys): the strip and the list follow without a forced redraw
    await p.evaluate(async () => { SET.theme = 'dark'; applySettings(); await new Promise(r => setTimeout(r, 300)); });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForFunction(() => document.documentElement.dataset.w === 'phone');
    await p.waitForTimeout(300);
    const chip = await look('#mstrip .cur span:last-child');
    assert.notEqual(chip.want, dark.want, 'the phone dark palette needs its own shade');
    assert.equal(chip.ink, chip.want, 'phone: the move strip chip is inked for the phone palette');
    assert.equal(chip.bad, 0, 'phone: 4.5:1 on the current chip');
    assert.equal((await look('.mr.cur .san')).ink, chip.want, 'phone: the move list was drawn again too');
    assert.deepEqual(p.errors, []);
    await c.close();
  } finally { await browser.close(); }
});

// Play's move list highlights the last move the same way (.mr.cur on --accent-bg)
test('Play: a coloured label on the last move reads on its highlighted row, in both themes', { timeout: 300000 }, async () => {
  const { browser } = await launch();
  const bad = [];
  try {
    for (const theme of ['light', 'dark']) {
      const c = await browser.newContext({ viewport: { width: 1400, height: 900 } });
      await c.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ theme }));
      const p = await openApp(c);
      await p.evaluate(() => showView('play')); await p.waitForTimeout(500);
      await p.focus('#view-play .kbmove input'); await p.keyboard.type('e4'); await p.keyboard.press('Enter');
      await p.waitForFunction(() => PL.hist[0] && PL.hist[0].rec, null, { timeout: 60000 });
      await p.addScriptTag({ content: AXE });
      for (const cls of ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']) {
        const v = await p.evaluate(async cls => {
          PL.hist[0].rec.cls = cls; plMovesList();
          const r = await axe.run({ include: [['#plMoves .mr.cur']] }, { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations'] });
          return r.violations.flatMap(x => x.nodes.map(n => `${n.target.join(' ')} ${n.any.map(a => a.data && a.data.contrastRatio).join('/')}:1`));
        }, cls);
        for (const x of v) bad.push(`${theme} ${cls}: ${x}`);
      }
      assert.deepEqual(p.errors, []);
      await c.close();
    }
  } finally { await browser.close(); }
  assert.deepEqual(bad, []);
});

test('the layout mode is set before the page content arrives (a phone never gets the desktop layout first)', { timeout: 120000 }, async () => {
  const { browser } = await launch();
  try {
    for (const [w, h, want] of [[390, 844, 'phone'], [900, 800, 'narrow'], [1400, 900, 'wide']]) {
      const c = await browser.newContext({ viewport: { width: w, height: h } });
      // note data-w when the top bar is parsed: long before the app's own scripts at the end of the page run
      await c.addInitScript(() => {
        new MutationObserver((ms, ob) => { if (document.querySelector('.topbar')) { window.__wAtTopbar = document.documentElement.dataset.w || 'unset'; ob.disconnect(); } })
          .observe(document, { childList: true, subtree: true });
      });
      const p = await openApp(c);
      assert.equal(await p.evaluate(() => window.__wAtTopbar), want, `${w}px: mode when the top bar arrives`);
      assert.equal(await p.evaluate(() => document.documentElement.dataset.w), want, `${w}px: mode after start-up`);
      assert.deepEqual(p.errors, []);
      await c.close();
    }
  } finally { await browser.close(); }
});

test('switching between the phone and the wide layout changes colours at once, without a fade', { timeout: 120000 }, async () => {
  const { browser, context } = await launch();
  try {
    const p = await openApp(context);
    const importBg = () => p.evaluate(() => getComputedStyle(document.getElementById('btnImport')).backgroundColor);
    const wide = await importBg();
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForFunction(() => document.documentElement.dataset.w === 'phone');
    const atSwitch = await importBg();
    await p.waitForTimeout(400);
    const settled = await importBg();
    assert.notEqual(settled, wide, 'the phone top bar has its own Import colour');
    assert.equal(atSwitch, settled, 'the colour is final in the frame of the switch');
    // and back: the phone parts return to their desktop places
    await p.setViewportSize({ width: 1400, height: 900 });
    await p.waitForFunction(() => document.documentElement.dataset.w === 'wide');
    assert.equal(await importBg(), wide);
    assert.ok(await p.evaluate(() => !!document.querySelector('#left .toolbar .tools')), 'the tools row is back under the board');
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});
