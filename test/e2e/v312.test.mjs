// Browser tests for 3.12.1: the phone move strip always matches the current classifications, and classification
// symbols are visible (sized) in the strip, the coach and on the board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, OPERA, SHORT } from './helpers.mjs';

const rgb = hex => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };

test('phone strip: chips follow re-labelled moves and a newly opened game; icons have visible symbols', { timeout: 300000 }, async () => {
  const { browser, context } = await launch();
  await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 8, deep: true }));
  try {
    const p = await openApp(context);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 240000 });
    await p.evaluate(() => goto(20));
    const check = () => p.evaluate(() => S.game.plies.map((pl, j) => { const b = document.querySelector(`#mstrip [data-i="${j + 1}"] .ico`); return [S.res.moves[j].cls, b ? b.style.background : null]; }));
    for (const [cls, bg] of await check()) assert.equal(bg, rgb(await p.evaluate(c => CLS[c].color, cls)), `${cls} chip colour`);
    // a re-label (deep pass, new analysis version) with the same number of moves
    await p.evaluate(() => { S.res.moves[19].cls = S.res.moves[19].cls === 'great' ? 'best' : 'great'; renderAll(); });
    const [cls20, bg20] = (await check())[19];
    assert.equal(bg20, rgb(await p.evaluate(c => CLS[c].color, cls20)), 'the strip follows the new label');
    const sizes = await p.evaluate(() => ['#mstrip .cur .ico svg', '#pcoach .pcic .ico svg'].map(s => document.querySelector(s).getBoundingClientRect().width));
    assert.ok(sizes.every(w => w > 6), 'symbols have a size: ' + sizes);
    await p.evaluate(pgn => importText(pgn), SHORT);
    await p.waitForFunction(() => S.game && S.game.headers.White === 'Alice' && S.res && !S.res.partial && !S.running, null, { timeout: 240000 });
    assert.equal(await p.locator('#mstrip button').count(), await p.evaluate(() => S.game.plies.length), 'the strip shows the new game');
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('report: a three-sentence summary on top with linked moves; labelled data sections', { timeout: 300000 }, async () => {
  const { browser, context } = await launch();
  await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 10, deep: false }));
  try {
    const p = await openApp(context);
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 240000 });
    await p.click('#rtabs [data-tab="review"]');
    const story = await p.locator('.brief p').textContent();
    assert.match(story, /^Paul Morphy won by checkmate after 17 moves/);
    assert.equal(story.split(/(?<=[^0-9][.!])\s+(?=[A-Z])/).length, 3, 'three sentences: ' + story);
    assert.match(story, /16\. Qb8\+, a brilliant/);
    const secs = await p.evaluate(() => [...document.querySelectorAll('.report details.rsec summary')].map(s => s.textContent));
    for (const t of ['Players', 'Accuracy by phase', 'Move quality', 'Game', 'Analysis details']) assert.ok(secs.includes(t), t);
    assert.ok(await p.evaluate(() => [...document.querySelectorAll('.rtab th[scope=row]')].some(t => /^Accuracy0–100/.test(t.textContent))), 'labelled rows with a hint');
    // hover a move: the preview shows the position after it; leaving hides it; Esc hides it
    await p.locator('.brief .mvref', { hasText: 'Qb8+' }).hover();
    await p.waitForFunction(() => !document.getElementById('mvpop').hidden);
    assert.equal(await p.locator('#mvpop .mvcap').textContent(), 'After 16. Qb8+');
    await p.mouse.move(2, 2); await p.waitForFunction(() => document.getElementById('mvpop').hidden);
    await p.locator('.brief .mvref').first().focus(); await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(() => document.getElementById('mvpop').hidden), false, 'keyboard opens it');
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => document.getElementById('mvpop').hidden), true, 'Esc closes it');
    // the explanation of a move links its moves; square names are not linked
    await p.evaluate(() => { goto(20); showTab('explain'); });
    const refs = await p.evaluate(() => [...document.querySelectorAll('#coach .mvref')].map(e => e.textContent));
    assert.ok(refs.length >= 1 && refs.every(t => /^(\d+[.…]\s?)?(O-O|[KQRBN]|[a-h]x|[a-h][1-8])/.test(t)), refs.join(','));
    assert.equal(await p.evaluate(() => hiBest('the queen on d4 is attacked by Qh7', [], moveCtx(0))), 'the queen on d4 is attacked by Qh7', 'a square name stays text; an illegal move is not linked');
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('phone: tapping a move in the coach shows the position and does not open the coach; a tap elsewhere hides it', { timeout: 300000 }, async () => {
  const { browser } = await launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 8, deep: false }));
  try {
    const p = await openApp(context);
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 240000 });
    await p.evaluate(() => goto(20));
    const before = await p.evaluate(() => !!S.pcoachOpen);
    await p.locator('#pcoach .mvref').first().tap();
    assert.equal(await p.evaluate(() => !document.getElementById('mvpop').hidden), true);
    assert.equal(await p.evaluate(() => !!S.pcoachOpen), before, 'the coach did not toggle');
    assert.ok(await p.evaluate(() => { const r = document.getElementById('mvpop').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }), 'inside the screen');
    await p.tap('#mstrip');
    assert.equal(await p.evaluate(() => document.getElementById('mvpop').hidden), true);
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('puzzles: the opponent move is played in, pieces can be dragged, a wrong move goes there and back', { timeout: 200000 }, async () => {
  const { browser, context } = await launch();
  await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ animMs: 300 }));
  try {
    const p = await openApp(context);
    await p.click('#nav [data-view="puzzles"]');
    await p.waitForFunction(() => PZ.state === 'play' || PZ.state === 'none', null, { timeout: 60000 }); await p.waitForTimeout(1500);
    await p.evaluate(() => { puzzlePause(); pzClearTimers(); PZ.busy = null; });
    await p.evaluate(z => pzLoad(z), { id: 'tst', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', sol: ['a1a8'], san: ['Ra8#'], diff: 2, src: 'random', prev: 'h8g8', color: 'w', note: 'test' });
    assert.equal(await p.evaluate(() => PZ.introFen), '7k/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', 'starts from the position before the opponent move');
    await p.waitForFunction(() => !PZ.introFen && !PZ.locked);
    const cv = await p.evaluate(() => { const r = document.getElementById('puzBoard').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; });
    const c = s => ({ x: cv.x + (s & 7) * cv.w / 8 + cv.w / 16, y: cv.y + (7 - (s >> 3)) * cv.w / 8 + cv.w / 16 });
    let a = c(0), b = c(48);
    await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    assert.equal(await p.evaluate(() => PZ.drag && PZ.drag.from), 0, 'the rook is being dragged');
    await p.mouse.move(b.x, b.y, { steps: 3 }); await p.mouse.up();
    assert.deepEqual(await p.evaluate(() => [!!PZ.preview, PZ.wrong]), [true, 1], 'the wrong move is shown');
    await p.waitForFunction(() => !PZ.preview && !PZ.locked);
    assert.equal(await p.evaluate(() => PZ.pos.b[0]), 'R', 'and taken back');
    b = c(56); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 6 }); await p.mouse.up();
    await p.waitForFunction(() => PZ.state === 'done');
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

test('Lichess: a pasted game link opens the game (white/black side and move number from the link); errors are explained', { timeout: 200000 }, async () => {
  const { browser, context } = await launch();
  await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 8, deep: false, autoAnalyse: false }));
  await context.route('https://lichess.org/game/export/**', route => {
    const id = route.request().url().split('/export/')[1].split('?')[0];
    if (id === 'missing1') return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, contentType: 'application/x-chess-pgn', headers: { 'Access-Control-Allow-Origin': '*' },
      body: `[Event "Rated blitz game"]\n[Site "https://lichess.org/${id}"]\n[White "alice"]\n[Black "bob"]\n[Result "1-0"]\n\n1. e4 { [%clk 0:03:00] } e5 { [%clk 0:03:00] } 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n` });
  });
  try {
    const p = await openApp(context);
    await p.evaluate(() => importText('https://lichess.org/AbCd1234wxyz/black#3'));
    await p.waitForFunction(() => S.game && S.game.headers.White === 'alice');
    assert.deepEqual(await p.evaluate(() => [S.flip, S.idx, S.game.plies.length]), [true, 3, 7]);
    await p.evaluate(() => importText('lichess.org/missing1'));
    await p.waitForFunction(() => /no game with that link/.test(document.getElementById('toast').textContent));
    assert.equal(await p.evaluate(() => S.game.headers.White), 'alice', 'the open game is kept');
    assert.deepEqual(p.errors.filter(e => !/404/.test(e)), []);
  } finally { await browser.close(); }
});

test('phone: switching tabs in the analysis sheet shows the new tab from its top, below the sheet header', { timeout: 200000 }, async () => {
  const { browser } = await launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 8, deep: false }));
  try {
    const p = await openApp(context);
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
    await p.evaluate(() => { showTab('moves'); phoneSheet(true); });
    await p.waitForTimeout(700);   // the sheet slides in first
    await p.evaluate(() => { document.getElementById('right').scrollTop = 900; showTab('review'); });
    const r = await p.evaluate(() => { const hd = document.getElementById('sheetHd').getBoundingClientRect(), tabs = document.getElementById('rtabs').getBoundingClientRect(), brief = document.querySelector('.brief').getBoundingClientRect(); return { hdBottom: hd.bottom, tabsTop: tabs.top, briefTop: brief.top, h: innerHeight }; });
    assert.ok(r.tabsTop >= r.hdBottom - 1 && r.tabsTop < r.hdBottom + 40, 'the tab bar sits right under the header ' + JSON.stringify(r));
    assert.ok(r.briefTop > r.tabsTop && r.briefTop < r.h / 2, 'the summary is visible ' + JSON.stringify(r));
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});
