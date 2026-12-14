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

// a Chess.com player with a long name and no avatar; 12 games this month
async function mockCc(ctx, user) {
  const now = Math.floor(Date.now() / 1000), ym = new Date().toISOString().slice(0, 7).replace('-', '/');
  const g = k => ({ url: `https://www.chess.com/game/live/${9000 + k}`, end_time: now - k * 86400, time_class: 'blitz', rules: 'chess', rated: true,
    white: { username: k % 2 ? user : 'opp' + k, rating: 1500 + k, result: k % 2 ? 'win' : 'resigned' }, black: { username: k % 2 ? 'opp' + k : user, rating: 1480, result: k % 2 ? 'resigned' : 'win' },
    pgn: `[White "${k % 2 ? user : 'opp' + k}"]\n[Black "${k % 2 ? 'opp' + k : user}"]\n[Result "1-0"]\n[Link "https://www.chess.com/game/live/${9000 + k}"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1` });
  await ctx.route('https://api.chess.com/**', async route => {
    const u = new URL(route.request().url()).pathname, json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (new RegExp(`/player/${user.toLowerCase()}$`).test(u)) return json({ username: user.toLowerCase(), joined: now - 4e7, last_online: now, followers: 3, country: 'https://api.chess.com/pub/country/NO' });
    if (/\/stats$/.test(u)) { await new Promise(r => setTimeout(r, 600)); return json({ chess_blitz: { last: { rating: 1523, date: now }, best: { rating: 1610, date: now }, record: { win: 4, loss: 3, draw: 1 } } }); }
    if (/archives$/.test(u)) return json({ archives: [`https://api.chess.com/pub/player/${user.toLowerCase()}/games/${ym}`] });
    if (/games\/\d{4}\/\d{2}$/.test(u)) { await new Promise(r => setTimeout(r, 600)); return json({ games: Array.from({ length: 12 }, (_, k) => g(k + 1)) }); }
    return json({}, 404);
  });
  await ctx.route('https://www.chess.com/**', r => r.fulfill({ status: 404, body: '' }));
}

test('phone Chess.com profile: name, flag and ratings up top, details behind a button that stays open, first game and Review in view', async () => {
  const user = 'AVeryLongUsernameAbc_1234';
  const ctx = await launch(); await setFast(ctx.context); await mockCc(ctx.context, user);
  try {
    const p = await openApp(ctx.context);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => showView('chesscom'));
    await p.fill('#ccQ', user); await p.click('#ccGo');
    await p.waitForSelector('#ccDetBtn');
    // open details while the profile is still loading, then switch tabs: it stays open, nothing jumps
    await p.click('#ccDetBtn');
    await p.waitForSelector('#ccGames tbody tr');
    assert.equal(await p.evaluate(() => document.getElementById('view-chesscom').classList.contains('ccdetopen')), true);
    assert.ok(await p.locator('.rcards').isVisible(), 'full rating cards inside the details');
    await p.click('[data-cct="fun"]'); await p.click('[data-cct="games"]');
    assert.equal(await p.evaluate(() => document.getElementById('view-chesscom').classList.contains('ccdetopen')), true, 'still open after switching tabs');
    await p.click('#ccDetBtn');
    assert.equal(await p.locator('.rcards').isVisible(), false);
    assert.match(await p.locator('.ccmini').innerText(), /Blitz\s+1523/);
    assert.ok(await p.locator('#ccQ').isVisible(), 'the username search stays');
    const nav = await box(p, '#nav'), rev = await box(p, '#ccGames .revbtn');
    assert.ok(rev.bottom <= nav.top && rev.right <= 390, 'the first Review button is on screen');
    assert.equal(await p.evaluate(() => document.documentElement.scrollHeight), 844, 'the page itself does not scroll');
    await p.setViewportSize({ width: 320, height: 640 }); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320, 'no sideways scroll at 320 px');
    // Review opens the game
    await p.click('#ccGames .revbtn >> nth=0');
    await p.waitForFunction(() => S.view === 'review' && S.game && S.game.plies.length === 14);
    assert.deepEqual(p.errors.filter(e => !/status of 404/.test(e)), []);
  } finally { await ctx.browser.close(); }
});

test('phone Settings: Jump to section shows one section; About & updates one tap away; desktop sidebar unchanged', async () => {
  const ctx = await launch();
  try {
    const p = await openApp(ctx.context);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => showView('settings'));
    await p.selectOption('#setJump', 'about');
    const vis = await p.evaluate(() => [...document.querySelectorAll('.sgroup')].filter(s => s.offsetHeight).map(s => s.id));
    assert.deepEqual(vis, ['sg_about']);
    assert.equal(await p.evaluate(() => document.getElementById('setJump').selectedOptions[0].textContent), 'About & updates');
    const h = await box(p, '#sg_about h3'), top = await box(p, '.topbar');
    assert.ok(h.top >= top.bottom, 'the heading is not under the top bar');
    assert.equal(await p.evaluate(() => document.documentElement.scrollHeight), 844, 'the page does not scroll');
    await p.fill('#setSearch', 'theme');
    assert.ok((await p.evaluate(() => [...document.querySelectorAll('.sgroup')].filter(s => s.offsetHeight).length)) >= 1);
    await p.fill('#setSearch', '');
    await p.setViewportSize({ width: 1400, height: 900 }); await p.waitForTimeout(200);
    assert.ok(await p.locator('#setNavList button').first().isVisible(), 'desktop keeps the sidebar');
    assert.equal(await p.locator('#setJump').isVisible(), false);
    assert.ok((await p.evaluate(() => [...document.querySelectorAll('.sgroup')].filter(s => s.offsetHeight).length)) > 5, 'all sections on desktop');
    // Manage (Library) in Data & storage still opens the Library, not a section
    await p.evaluate(() => document.querySelector('#setSections [data-go="collection"]').click());
    assert.equal(await p.evaluate(() => S.view), 'collection');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});

test('7.5 phone board: horizontal eval bar above an exactly centred square board at 320/375/390/430; follows navigation; desktop unchanged', async () => {
  const ctx = await launch(); await setFast(ctx.context);
  try {
    const p = await openApp(ctx.context);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.res && !S.res.partial && !S.running, null, { timeout: 120000 });
    for (const [w, h] of [[320, 568], [375, 667], [390, 844], [430, 932]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300);
      for (const i of [0, 9, 20]) {
        await p.evaluate(x => goto(x), i);
        const m = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const bar = r('#evalbar'), bd = r('#board');
          return { bar: { l: bar.left, r: bar.right, b: bar.bottom, w: bar.width, h: bar.height }, bd: { l: bd.left, r: bd.right, t: bd.top, w: bd.width, h: bd.height }, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
            now: +document.getElementById('evalbar').getAttribute('aria-valuenow'), want: Math.round(scoreToWin(S.res.evals[S.idx])), fill: 100 * parseFloat((/scaleX\(([^)]+)\)/.exec(document.getElementById('evalfill').style.transform) || [])[1]) }; });
        assert.ok(m.bar.w > m.bar.h * 5, `${w}px: the eval bar is horizontal`);
        assert.ok(m.bar.b <= m.bd.t + 0.5 && Math.abs(m.bar.l - m.bd.l) < 1 && Math.abs(m.bar.r - m.bd.r) < 1, `${w}px: directly above the board, same width`);
        assert.ok(Math.abs((m.bd.l + m.bd.r) / 2 - w / 2) < 0.51, `${w}px: the board is centred`);
        assert.ok(Math.abs(m.bd.w - m.bd.h) < 0.5, 'square');
        assert.equal(m.sw, w, 'no horizontal overflow');
        assert.ok(m.sh <= h, 'no vertical scrolling');
        assert.equal(m.now, m.want, `move ${i}: the bar shows the evaluation of the shown position`);
        assert.ok(Math.abs(m.fill - m.want) < 1, 'the white part is White’s winning chance');
      }
    }
    await p.evaluate(() => { S.flip = true; renderAll(); });
    assert.match(await p.evaluate(() => document.getElementById('evalfill').style.transformOrigin), /^right/, 'flipped: White grows from the right');
    await p.evaluate(() => { S.flip = false; renderAll(); goto(0); });
    const sq = async s => p.evaluate(x => { const r = document.getElementById('board').getBoundingClientRect(), q = r.width / 8; return [r.left + ((x & 7) + .5) * q, r.top + (7 - (x >> 3) + .5) * q]; }, s);
    const [a, b] = await sq(11), [c, d] = await sq(27);
    await p.mouse.click(a, b); await p.mouse.click(c, d);
    await p.waitForFunction(() => S.v && S.v.moves.length === 1 && S.v.moves[0].san === 'd4');
    await p.setViewportSize({ width: 1400, height: 900 }); await p.waitForTimeout(300);
    const dsk = await p.evaluate(() => { const b = document.getElementById('evalbar').getBoundingClientRect(), bd = document.getElementById('board').getBoundingClientRect(); return { horiz: document.getElementById('evalbar').classList.contains('horiz'), w: b.width, sameH: Math.abs(b.height - bd.height) < 1, left: b.right <= bd.left }; });
    assert.deepEqual(dsk, { horiz: false, w: 18, sameH: true, left: true }, 'desktop keeps the vertical bar beside the board');
    assert.deepEqual(p.errors, []);
  } finally { await ctx.browser.close(); }
});
