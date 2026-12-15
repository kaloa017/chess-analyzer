// 3.18.7: on big screens (the interface zoomed, Settings → Interface size: Auto) the move previews, the calendar tips and
// the charts' tooltips sit at the mouse again, and a click on the evaluation graph picks the move under it; on wide
// windows the Review board no longer jumps sideways when the evaluation graph is drawn, leaving an empty band.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, waitAnalysed, OPERA } from './helpers.mjs';

const settings = context => context.addInitScript(() => { if (!localStorage.getItem('ca.settings')) localStorage.setItem('ca.settings', JSON.stringify({ depth: 6, deep: false })); });

test('wide window: the board stays put while the game is analysed, and the side panel sits next to it', { timeout: 180000 }, async () => {
  const { browser } = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 2000, height: 1000 } });
    await settings(context);
    const p = await openApp(context);
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForSelector('#board .pc');
    const at = () => p.evaluate(() => { const b = document.getElementById('board').getBoundingClientRect(), r = document.getElementById('right').getBoundingClientRect(); return { left: Math.round(b.left), gap: Math.round(r.left - b.right) }; });
    const first = await at();
    await waitAnalysed(p);
    await p.waitForSelector('.evalgraph canvas');
    await p.waitForTimeout(300);
    const after = await at();
    assert.equal(after.left, first.left, 'the board does not move when the graph is drawn');
    assert.ok(after.gap < 120, `the side panel is next to the board: ${after.gap} px between them`);
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('interface zoom 1.5: the graph picks the move under the mouse, previews open by the move, calendar tips by the square', { timeout: 180000 }, async () => {
  const { browser } = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 2560, height: 1400 } });
    await settings(context);
    const p = await openApp(context);
    assert.equal(await p.evaluate(() => UI.z), 1.5);
    await p.evaluate(pgn => importText(pgn), OPERA);
    await waitAnalysed(p);
    await p.waitForSelector('.evalgraph canvas');
    await p.waitForTimeout(300);
    // the evaluation graph: the tooltip's move is the one under the mouse, and a click goes there
    const g = await p.locator('.evalgraph canvas').boundingBox();
    for (const f of [0.25, 0.6]) {
      await p.mouse.move(g.x + g.width * f, g.y + g.height / 2); await p.waitForTimeout(250);
      const r = await p.evaluate(() => { const ch = [...document.querySelectorAll('.evalgraph, .evalgraph *')].map(e => e._chart).find(Boolean); const a = ch.tooltip.getActiveElements()[0]; return { n: ch.scales.x.max, ply: a ? a.index : null }; });
      assert.ok(r.ply != null && Math.abs(r.ply - f * r.n) <= 1, `mouse at ${f * 100}% of ${r.n} plies: the tooltip shows ply ${r.ply}`);
      await p.mouse.click(g.x + g.width * f, g.y + g.height / 2); await p.waitForTimeout(150);
      assert.ok(Math.abs(await p.evaluate(() => S.idx) - f * r.n) <= 1, 'a click goes to the move under the mouse');
    }
    // a move named in an explanation: its preview opens just below or above it
    let found = false;
    for (let i = 1; i <= 33 && !found; i++) { await p.evaluate(i => { goto(i); showTab('explain'); }, i); found = (await p.locator('.mvref').count()) > 0; }
    assert.ok(found, 'an explanation names a move');
    const ref = p.locator('.mvref').first(), rb = await ref.boundingBox();
    await ref.hover(); await p.waitForTimeout(400);
    const pop = await p.evaluate(() => { const d = document.getElementById('mvpop'), b = d.getBoundingClientRect(); return { hidden: d.hidden, left: b.left, right: b.right, top: b.top, bottom: b.bottom }; });
    assert.equal(pop.hidden, false);
    assert.ok(pop.left <= rb.x + rb.width && pop.right >= rb.x, `the preview overlaps the move horizontally: ${JSON.stringify(pop)} vs ${JSON.stringify(rb)}`);
    assert.ok(Math.abs(pop.top - (rb.y + rb.height)) < 20 || Math.abs(pop.bottom - rb.y) < 20, `the preview is just below or above the move: ${JSON.stringify(pop)} vs ${JSON.stringify(rb)}`);
    // a calendar square's tip sits right above it
    await p.evaluate(() => {
      const host = document.createElement('div'); host.id = 'zoomHeat'; host.style.cssText = 'position:fixed;right:40px;bottom:40px;width:700px;z-index:99';
      host.innerHTML = punchHtml({ cell: () => ({ cls: 'l2' }), label: 'test' }); document.body.appendChild(host);
      bindHeatTips(host, k => 'tip ' + k);
    });
    const cell = p.locator('#zoomHeat i[data-k="3:20"]'), cb = await cell.boundingBox();
    await cell.hover(); await p.waitForTimeout(200);
    const tip = await p.evaluate(() => { const b = document.getElementById('heatTip').getBoundingClientRect(); return { left: b.left, right: b.right, bottom: b.bottom, top: b.top }; });
    assert.ok(tip.left <= cb.x + cb.width && tip.right >= cb.x && Math.abs(tip.bottom - cb.y) < 20, `the tip sits above the square: ${JSON.stringify(tip)} vs ${JSON.stringify(cb)}`);
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});
