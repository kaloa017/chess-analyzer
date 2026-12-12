// Browser tests for board motion: check square and shake, mated king, planning marks in the check red,
// tab indicators, and that Reduce motion turns all movement off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, OPERA } from './helpers.mjs';

const setup = async (extra = {}) => {
  const ctx = await launch();
  await ctx.context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 8, deep: false, animMs: 300, ...extra }));
  const p = await openApp(ctx.context);
  await p.evaluate(pgn => importText(pgn), OPERA);
  await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
  return { ctx, p };
};
const center = (p, s) => p.evaluate(s => { const r = document.querySelector(`#board .sq[data-sq="${s}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, s);

test('check: red king square, the king shakes once; mate leaves the king tilted; marks use the same red', { timeout: 240000 }, async () => {
  const { ctx, p } = await setup();
  try {
    const i = await p.evaluate(() => S.game.plies.findIndex(x => x.san === 'Bxb5+'));
    await p.evaluate(i => goto(i), i);
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(120);
    const mid = await p.evaluate(() => document.getAnimations().filter(a => !(a instanceof CSSAnimation)).length);
    assert.ok(mid >= 2, 'the moving bishop and the captured pawn are animated');
    await p.evaluate(() => renderAll());   // a re-render during the motion must not cut it off
    const st = await p.evaluate(() => ({ chk: document.querySelector('#board .sq.chk').dataset.sq, shake: document.querySelectorAll('#board .pc.shake').length,
      red: getComputedStyle(document.querySelector('#board .sq.chk'), '::after').backgroundColor, label: document.getElementById('board').getAttribute('aria-label') }));
    assert.equal(st.chk, '60'); assert.equal(st.shake, 1); assert.equal(st.red, 'rgb(235, 97, 80)'); assert.match(st.label, /in check/);
    await p.keyboard.press('End'); await p.waitForTimeout(1600);
    const tf = await p.evaluate(() => getComputedStyle(document.querySelector('#board .pc.mated')).transform);
    assert.ok(/matrix\(0\.97/.test(tf), 'mated king tilted: ' + tf);
    const a = await center(p, 28); await p.mouse.move(a.x, a.y); await p.mouse.down({ button: 'right' }); await p.mouse.up({ button: 'right' });
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#board .sq.mk'), '::after').backgroundColor), 'rgb(235, 97, 80)');
    const b = await center(p, 12), c = await center(p, 36); await p.mouse.move(b.x, b.y); await p.mouse.down({ button: 'right' }); await p.mouse.move(c.x, c.y, { steps: 4 }); await p.mouse.up({ button: 'right' });
    assert.equal(await p.locator('#arrows .mkarrow').count(), 1);
    await p.click('#rtabs [data-tab="review"]'); await p.waitForTimeout(450);
    const ink = await p.evaluate(() => { const i = document.querySelector('#rtabs > .ink').getBoundingClientRect(), o = document.querySelector('#rtabs button.on').getBoundingClientRect(); return [i.left - o.left, i.width - o.width]; });
    assert.ok(Math.abs(ink[0]) < 1.5 && Math.abs(ink[1]) < 1.5, 'the indicator sits under the selected tab: ' + ink);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('Reduce motion: no movement at all, but check and marks still show', { timeout: 240000 }, async () => {
  const { ctx, p } = await setup({ reduceMotion: true });
  try {
    const i = await p.evaluate(() => S.game.plies.findIndex(x => x.san === 'Bxb5+'));
    await p.evaluate(i => goto(i), i);
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(60);
    assert.equal(await p.evaluate(() => document.getAnimations().filter(a => !(a instanceof CSSAnimation)).length), 0, 'no scripted animations');
    assert.equal(await p.evaluate(() => document.getElementById('board').classList.contains('fresh')), false);
    assert.equal(await p.locator('#board .sq.chk').count(), 1, 'the check square is still shown');
    await p.click('#nav [data-view="play"]');
    assert.equal(await p.evaluate(() => document.getElementById('view-play').classList.contains('enter')), false);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});
