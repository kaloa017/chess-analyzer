// Accessibility (WCAG 2.2 AA, automated part): axe-core on every page, both themes, desktop and phone sizes; the
// keyboard move field. Automated checks cover only part of WCAG; see docs/ACCESSIBILITY.md for the manual checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { launch, openApp, OPERA } from './helpers.mjs';
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function scanAll(theme) {
  const { browser, context } = await launch();
  await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 8, deep: false, theme }));
  const found = [];
  const scan = async (p, label) => {
    await p.addScriptTag({ content: AXE });
    const v = await p.evaluate(async tags => (await axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] })).violations.map(x => `${x.id}: ${x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', ')}`), TAGS);
    for (const x of v) found.push(`${label} — ${x}`);
  };
  try {
    for (const [w, h, tag] of [[1400, 900, 'desktop'], [390, 844, 'phone']]) {
      const p = await openApp(context);
      await p.setViewportSize({ width: w, height: h });
      // the layout switches on the next frame (fitLayout): scan the new layout, not the frame before it
      await p.waitForFunction(phone => (document.documentElement.dataset.w === 'phone') === phone, w <= 640);
      await scan(p, `${tag} empty review`);
      await p.evaluate(pgn => importText(pgn), OPERA);
      await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
      await p.evaluate(() => goto(20));
      for (const t of ['moves', 'explain', 'review', 'how']) { await p.evaluate(t => showTab(t), t); await p.waitForTimeout(300); await scan(p, `${tag} review/${t}`); }
      for (const v of ['collection', 'chesscom', 'openings', 'puzzles', 'play', 'calibration', 'settings']) { await p.evaluate(v => showView(v), v); await p.waitForTimeout(900); await scan(p, `${tag} ${v}`); }
      // states inside the pages: the Library's statistics, an opened opening line
      await p.evaluate(() => { showView('collection'); document.querySelector('#coltabs [data-ctab="stats"]').click(); }); await p.waitForTimeout(900); await scan(p, `${tag} library statistics`);
      await p.evaluate(() => document.querySelector('#coltabs [data-ctab="openings"]').click()); await p.waitForTimeout(600); await scan(p, `${tag} library openings`);
      await p.evaluate(() => document.querySelector('#coltabs [data-ctab="games"]').click());
      await p.evaluate(() => { showView('openings'); document.querySelector('.oprow').click(); }); await p.waitForTimeout(600); await scan(p, `${tag} opening line`);
      await p.evaluate(() => { showView('review'); openImport(); }); await p.waitForTimeout(300); await scan(p, `${tag} import dialog`);
      assert.deepEqual(p.errors, []);
      await p.close();
    }
  } finally { await browser.close(); }
  return found;
}
test('axe: no WCAG 2.2 AA violations on any page (dark theme)', { timeout: 600000 }, async () => { assert.deepEqual(await scanAll('dark'), []); });
test('axe: no WCAG 2.2 AA violations on any page (light theme)', { timeout: 600000 }, async () => { assert.deepEqual(await scanAll('light'), []); });

test('keyboard: every board has a "Type a move" field; moves are announced', { timeout: 240000 }, async () => {
  const { browser, context } = await launch();
  await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 8, deep: false }));
  try {
    const p = await openApp(context);
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
    await p.evaluate(() => goto(4));
    assert.deepEqual(await p.evaluate(() => { const r = document.querySelector('.boardwrap .kbmove').getBoundingClientRect(); return [r.width, r.height]; }), [1, 1], 'out of sight until focused');
    await p.focus('.boardwrap .kbmove input');
    assert.ok(await p.evaluate(() => document.querySelector('.boardwrap .kbmove').getBoundingClientRect().width > 100), 'shown when focused');
    await p.keyboard.type('nc3'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => inVar() && S.v.moves[0].san === 'Nc3');
    await p.waitForFunction(() => document.getElementById('srLive').textContent === 'You played Nc3.');
    await p.keyboard.type('Qz9'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => /not a legal move/.test(document.getElementById('srLive').textContent));
    assert.equal(await p.evaluate(() => S.flip), false, 'typing F in the field does not flip the board');
    await p.keyboard.type('?'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => /^Black to move\. White: king e1, queen d1/.test(document.getElementById('srLive').textContent));
    // the play board: a typed move is played
    await p.keyboard.press('Escape');
    await p.evaluate(() => showView('play')); await p.waitForTimeout(500);
    await p.focus('#view-play .kbmove input'); await p.keyboard.type('e4'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => PL.hist.length >= 1 && PL.hist[0].san === 'e4');
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});
