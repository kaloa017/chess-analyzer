// Browser tests for 3.11 (UI handoff): phone quick start above the board, Open file straight to the picker,
// compact Chess.com profile on phones, Settings section picker, training-data actions tucked away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, openApp, OPERA } from './helpers.mjs';

const FAST = { depth: 8, deep: false };
const setFast = ctx => ctx.addInitScript(s => { if (!localStorage.getItem('ca.settings')) localStorage.setItem('ca.settings', s); }, JSON.stringify(FAST));
const box = (p, sel) => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }, sel);

test('phone: the empty Review page shows the PGN box and Analyse above the board, without scrolling; the board returns after a game opens', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    for (const [w, h] of [[390, 844], [320, 568]]) {
      const p = await openApp(ctx.context);
      await p.setViewportSize({ width: w, height: h });
      await p.waitForSelector('#qsTop .qs');
      const pgn = await box(p, '#qsPgn'), go = await box(p, '#qsGo'), nav = await box(p, '#nav');
      assert.ok(pgn.top >= 0 && go.bottom <= nav.top, `${w}x${h}: PGN box and Analyse above the bottom navigation`);
      assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#view-review .boardwrap')).display), 'none', 'the empty board makes room for the quick start');
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), w, 'no horizontal scroll');
      assert.equal(await p.locator('#qsPgn').count(), 1, 'one PGN box');
      if (w === 390) {
        await p.fill('#qsPgn', 'my draft');
        await p.setViewportSize({ width: 1200, height: 844 });
        await p.waitForFunction(() => document.querySelector('.qs').parentElement.id === 'panel');
        assert.equal(await p.inputValue('#qsPgn'), 'my draft', 'typed text survives the resize');
        await p.setViewportSize({ width: 390, height: 844 });
        await p.waitForFunction(() => document.querySelector('.qs').parentElement.id === 'qsTop');
        assert.equal(await p.inputValue('#qsPgn'), 'my draft');
        await p.fill('#qsPgn', OPERA); await p.click('#qsGo');
        await p.waitForFunction(() => S.game && S.game.plies.length > 10);
        assert.equal(await p.evaluate(() => document.getElementById('qsTop').hidden), true, 'the quick start is gone once a game is open');
        assert.ok((await box(p, '#boardFrame')).top < 300, 'the board is back near the top');
      }
      assert.deepEqual(p.errors, []);
      await p.close();
    }
  } finally { await ctx.browser.close(); }
});

test('Open file… goes straight to the picker: cancel, one game, two games, invalid file, same file twice', async () => {
  const dir = join(tmpdir(), 'ca-pgn-files'); mkdirSync(dir, { recursive: true });
  const one = join(dir, 'one.pgn'), two = join(dir, 'two.pgn'), bad = join(dir, 'bad.pgn');
  writeFileSync(one, OPERA); writeFileSync(two, OPERA + '\n\n' + OPERA.replace('Morphy', 'Someone')); writeFileSync(bad, 'this is not a chess game');
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.keyboard.press('Escape');
    await p.waitForSelector('#qsMore');
    await p.fill('#qsPgn', 'draft');
    const pick = async file => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#qsMore')]); if (file) await fc.setFiles(file); };
    // cancel: nothing changes, no dialog
    await pick(null); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => document.getElementById('dlg').open), false, 'cancelling opens no dialog');
    assert.equal(await p.inputValue('#qsPgn'), 'draft');
    // invalid file: the explanation is visible
    await pick(bad);
    await p.waitForFunction(() => document.getElementById('dlg').open);
    assert.match(await p.locator('#pgnMsg').innerText(), /No (game found|moves could be read)/);
    await p.keyboard.press('Escape');
    // two games: the chooser is visible; picking one opens it
    await pick(two);
    await p.waitForFunction(() => document.getElementById('dlg').open && document.querySelectorAll('#pgnChoose tr.g').length === 2);
    assert.ok(await p.locator('#pgnChoose').isVisible());
    await p.keyboard.press('Escape');
    // one game: opens directly, without the dialog
    await pick(one);
    await p.waitForFunction(() => S.game && S.game.plies.length > 10);
    assert.equal(await p.evaluate(() => document.getElementById('dlg').open), false, 'one game opens without the dialog');
    // the same file a second time (the same file input, reached through Import) still opens it
    await p.evaluate(() => { window.__opens = 0; const o = openGame; openGame = (...a) => { window.__opens++; return o(...a); }; });
    await p.evaluate(() => openImport());
    const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => document.getElementById('pgnFile').click())]);
    await fc2.setFiles(one);
    await p.waitForFunction(() => window.__opens === 1 && !document.getElementById('dlg').open);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('phone: Review (empty and with a game), Puzzles and Play fit one screen, no vertical scrolling; the rest is in sheets', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    const fits = async (label, sel) => {
      const r = await p.evaluate(s => {
        const nav = document.getElementById('nav').getBoundingClientRect().top;
        const els = [...document.querySelectorAll(s)].filter(e => e.offsetHeight && !e.closest('.vsheet,#right,dialog'));
        return { sh: document.documentElement.scrollHeight, vh: innerHeight, bottom: Math.max(...els.map(e => e.getBoundingClientRect().bottom)), nav };
      }, sel);
      assert.ok(r.sh <= r.vh, `${label}: the page does not scroll (${r.sh} > ${r.vh})`);
      assert.ok(r.bottom <= r.nav + 1, `${label}: everything is above the bottom tabs (${r.bottom} > ${r.nav})`);
    };
    for (const [w, h] of [[390, 844], [375, 667]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.evaluate(() => showView('review')); await p.waitForTimeout(300);
      if (!(await p.evaluate(() => S.game && S.game.plies.length))) await fits(`${w}x${h} empty review`, '#view-review #left *');
      if (!(await p.evaluate(() => S.game && S.game.plies.length))) { await p.evaluate(pgn => importText(pgn), OPERA); await p.waitForFunction(() => S.res && !S.res.partial && !S.running, null, { timeout: 120000 }); }
      await p.waitForTimeout(300);
      await fits(`${w}x${h} review`, '#view-review #left *');
      // the analysis sheet holds the move list, tools and graph; picking a move closes it
      await p.click('#pact [data-a="sheet"]');
      await p.waitForFunction(() => document.documentElement.classList.contains('sheet'));
      assert.ok(await p.locator('#right #bPgn').isVisible() || await p.locator('#right .tools').count(), 'the tools are in the sheet');
      await p.click('#panel .mr[data-i="3"]');
      await p.waitForFunction(() => !document.documentElement.classList.contains('sheet') && S.idx === 3);
      await p.evaluate(() => showView('puzzles')); await p.waitForTimeout(900);
      await fits(`${w}x${h} puzzles`, '#view-puzzles .puzlay *');
      await p.click('#view-puzzles .vsheetbtn'); await p.waitForSelector('#puzzlesSheet.open #puzStats');
      await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('#puzzlesSheet.open'));
      await p.evaluate(() => showView('play')); await p.waitForTimeout(900);
      await fits(`${w}x${h} play`, '#view-play .puzlay *');
    }
    // back on a wide screen the panels return to the page
    await p.setViewportSize({ width: 1400, height: 900 }); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => !!document.querySelector('#view-play .puzright #plStats') && !!document.querySelector('#left .toolbar .tools')), true);
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});
