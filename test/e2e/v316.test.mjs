// Browser tests for 3.16: Fun statistics calendar (GitHub-style), weekday × hour grid, day cards, accuracy record with a
// 10-move minimum; phone sheets below the top bar (iPhone home-screen app); Play board icons; the motion override.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { launch, openApp, OPERA } from './helpers.mjs';
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

// a year of simulated games for "Funny": evenings, more at weekends; one 4-move game with 100% accuracy
function simulate() {
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const now = Date.now(), DAY = 864e5, byMonth = new Map(); let rating = 900, n = 0;
  const add = (end, res, moves, acc) => {
    const white = rnd() < 0.5, me = { username: 'Funny', rating: rating += res === 'win' ? 8 : res === 'loss' ? -8 : 0, result: res === 'win' ? 'win' : res === 'draw' ? 'agreed' : 'resigned' };
    const op = { username: 'opp' + Math.floor(rnd() * 30), rating: 1000, result: res === 'win' ? 'resigned' : res === 'draw' ? 'agreed' : 'win' };
    const ed = new Date(end), sd = new Date(end - 400e3), hms = x => x.toISOString().slice(11, 19);
    const pgn = `[StartTime "${hms(sd)}"]\n[EndTime "${hms(ed)}"]\n\n${Array.from({ length: moves }, (_, i) => `${i + 1}. e4 e5`).join(' ')} *`;
    const g = { url: 'https://www.chess.com/game/live/' + (++n), end_time: Math.round(end / 1000), time_class: 'blitz', rules: 'chess', rated: true, white: white ? me : op, black: white ? op : me, pgn, accuracies: acc != null ? { white: acc, black: acc } : undefined };
    const ym = ed.getUTCFullYear() + '/' + String(ed.getUTCMonth() + 1).padStart(2, '0');
    if (!byMonth.has(ym)) byMonth.set(ym, []); byMonth.get(ym).push(g);
  };
  for (let d = 330; d >= 1; d--) {
    const day = new Date(now - d * DAY); if (rnd() > (day.getDay() % 6 === 0 ? 0.8 : 0.45)) continue;
    for (let k = 0, m = 1 + Math.floor(rnd() * 6); k < m; k++) { const t = new Date(day); t.setHours(18, 10 * k, 0, 0); const r = rnd(); add(t.getTime(), r < 0.5 ? 'win' : r < 0.57 ? 'draw' : 'loss', 12 + Math.floor(rnd() * 30), rnd() < 0.3 ? 70 + Math.round(rnd() * 25) : null); }
  }
  const t = new Date(now - 3 * DAY); t.setHours(12, 0, 0, 0); add(t.getTime(), 'win', 4, 100);   // too short for the record
  return byMonth;
}
async function mockFunny(context, byMonth) {
  await context.route('https://api.chess.com/**', route => {
    const u = new URL(route.request().url()).pathname, json = b => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b) });
    if (/\/player\/funny$/.test(u)) return json({ username: 'Funny', joined: Math.round(Date.now() / 1000) - 400 * 86400, last_online: Math.round(Date.now() / 1000) });
    if (/\/player\/funny\/stats$/.test(u)) return json({});
    if (/\/player\/funny\/games\/archives$/.test(u)) return json({ archives: [...byMonth.keys()].sort().map(k => 'https://api.chess.com/pub/player/funny/games/' + k) });
    const m = /\/games\/(\d{4}\/\d{2})$/.exec(u); if (m) return json({ games: byMonth.get(m[1]) || [] });
    return json({});
  });
  await context.route('https://www.chess.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
}
async function openFun(p) {
  await p.evaluate(() => showView('chesscom'));
  await p.fill('#ccQ', 'Funny'); await p.click('#ccGo');
  await p.waitForSelector('#ccRange'); await p.selectOption('#ccRange', 'all');
  await p.waitForFunction(() => CCV.games.length > 200, null, { timeout: 60000 });
  await p.click('.tabs button:has-text("Fun statistics")');
  await p.waitForSelector('#funCal .heat');
}

test('Fun statistics: GitHub-style calendar with measures and tips, weekday × hour grid, day cards, accuracy record ≥10 moves', { timeout: 300000 }, async () => {
  const byMonth = simulate(), { browser } = await launch();
  try {
    for (const [w, h, theme] of [[1400, 900, 'dark'], [390, 844, 'light']]) {
      const context = await browser.newContext({ viewport: { width: w, height: h } });
      await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ theme }));
      await mockFunny(context, byMonth);
      const p = await openApp(context);
      await openFun(p);
      const r = await p.evaluate(() => ({ days: document.querySelectorAll('#funCal .heatcells i[data-k]').length, lit: document.querySelectorAll('#funCal .heatcells i[data-k][class*="l"]').length, mon: document.querySelector('#funCal .heatdays span:nth-child(2)').textContent, cards: [...document.querySelectorAll('.funs .fun .k')].map(e => e.textContent), punch: document.querySelectorAll('#funPunch i[data-k]').length }));
      assert.equal(r.days, 365, 'one square per day of the last 12 months');
      assert.ok(r.lit > 100, 'days with games are coloured');
      assert.equal(r.mon, 'Mon', 'the first row is Monday');
      assert.equal(r.punch, 7 * 24);
      for (const k of ['Longest daily streak', 'Current daily streak', 'Days played', 'Most active month', 'Longest session', 'Highest accuracy', 'Average accuracy']) assert.ok(r.cards.includes(k), k);
      const best = await p.evaluate(() => [...document.querySelectorAll('.funs .fun')].find(e => e.querySelector('.k').textContent === 'Highest accuracy').textContent);
      assert.doesNotMatch(best, /100\.0/, 'the 4-move game with 100% is not the record');
      assert.match(best, /\d+ moves/);
      // measures and the year picker
      for (const m of ['results', 'rating', 'time', 'acc', 'games']) { await p.click(`#funCal [data-m="${m}"]`); assert.equal(await p.evaluate(m => document.querySelector(`#funCal [data-m="${m}"]`).getAttribute('aria-pressed'), m), 'true'); }
      const years = await p.evaluate(() => [...document.querySelectorAll('#funCalRange option')].map(o => o.value));
      await p.selectOption('#funCalRange', years[years.length - 1]);
      assert.ok(await p.evaluate(() => document.querySelectorAll('#funCal .heatcells i[data-k]').length) > 0);
      // tip on a day with games
      await p.click('#funCal .heatcells i[data-k][class*="l"] >> nth=-1');
      assert.match(await p.evaluate(() => document.getElementById('heatTip').textContent), /\d+ games? · \d+W \d+D \d+L/);
      // accessibility of the page
      await p.keyboard.press('Escape');
      await p.addScriptTag({ content: AXE });
      const v = await p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })).violations.map(x => x.id + ': ' + x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', ')));
      assert.deepEqual(v, [], `${theme} ${w}px`);
      assert.deepEqual(p.errors, []);
      await context.close();
    }
  } finally { await browser.close(); }
});

test('iPhone home-screen app: the analysis sheet stays below the top bar, so its Close button can be tapped', { timeout: 200000 }, async () => {
  const { browser } = await launch();
  try {
    for (const [w, h] of [[393, 852], [375, 667]]) {
      const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
      await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 8, deep: false }));
      const p = await openApp(context);
      await p.evaluate(() => { document.documentElement.style.setProperty('--sat', '59px'); document.documentElement.style.setProperty('--sab', '34px'); });
      await p.evaluate(pgn => importText(pgn), OPERA);
      await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
      await p.evaluate(() => { showTab('review'); phoneSheet(true); }); await p.waitForTimeout(700);
      const r = await p.evaluate(() => ({ sheet: document.getElementById('right').getBoundingClientRect().top, bar: document.querySelector('.topbar').getBoundingClientRect().bottom }));
      assert.ok(r.sheet >= r.bar, `sheet top ${r.sheet} below the top bar ${r.bar} (${w}×${h})`);
      await p.tap('#sheetClose');
      assert.equal(await p.evaluate(() => document.documentElement.classList.contains('sheet')), false);
      await context.close();
    }
  } finally { await browser.close(); }
});

test('Play: the board badge uses the same icon as the review board; the motion override animates despite reduced motion', { timeout: 200000 }, async () => {
  const { browser } = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1300, height: 860 }, reducedMotion: 'reduce' });
    await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ animMs: 200 }));
    const p = await openApp(context);
    await p.evaluate(() => showView('play'));
    assert.equal(await p.evaluate(() => [systemReducedMotion(), pieceMotion()].join()), 'true,false', 'the device asks for less motion: no piece motion');
    await p.evaluate(() => { SET.motionOverride = true; applySettings(); });
    assert.equal(await p.evaluate(() => [pieceMotion(), document.documentElement.classList.contains('motion-ok')].join()), 'true,true');
    await p.evaluate(() => { window.__f = 0; const o = drawBoardCanvas; drawBoardCanvas = function (cv) { if (cv.id === 'plBoard') window.__f++; return o.apply(this, arguments); }; plTry(12, 28); });
    await p.waitForTimeout(400);
    assert.ok(await p.evaluate(() => window.__f) > 5, 'the move is animated frame by frame');
    await p.waitForFunction(() => PL.hist[0] && PL.hist[0].rec, null, { timeout: 60000 });
    await p.waitForFunction(() => { const im = CLS_ICON_IMG[PL.hist[0].rec.cls]; return im && im.complete && im.naturalWidth > 0; });
    assert.ok(await p.evaluate(() => document.querySelector('.plverdict .big svg').getBoundingClientRect().width) > 10, 'the verdict icon has a size');
    assert.deepEqual(p.errors, []);
  } finally { await browser.close(); }
});

async function axeCheck(p, label) {
  await p.addScriptTag({ content: AXE });
  const v = await p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] })).violations.map(x => x.id + ': ' + x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', ')));
  assert.deepEqual(v, [], label);
}

test('Openings: browse families, search, step through a line, book moves, your record, analyse and practise; phone layout', { timeout: 300000 }, async () => {
  const { browser } = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.addInitScript(s => localStorage.setItem('ca.settings', s), JSON.stringify({ depth: 8, deep: false, myNames: 'Paul Morphy' }));
    const p = await openApp(context);
    // a game in the Library, so "Your games" has something (the Opera game: Philidor Defense)
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
    await p.click('#nav [data-view="openings"]');
    await p.waitForSelector('#opList .oprow');
    assert.ok(await p.locator('#opList .oprow').count() > 100, 'all families listed');
    await p.click('#opGroup [data-g="1.d4"]');
    assert.ok(await p.evaluate(() => [...document.querySelectorAll('#opList .opm')].every(e => e.textContent.startsWith('1. d4'))));
    await p.click('#opGroup [data-g="all"]');
    await p.selectOption('#opSort', 'mine');
    assert.match(await p.locator('#opList .oprow >> nth=0').textContent(), /Philidor Defense.*1 game · 100%/);
    // search by moves, then open the result
    await p.fill('#opQ', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6');
    await p.waitForFunction(() => /Najdorf/.test(document.querySelector('#opList .oprow .opn').textContent));
    await p.click('#opList .oprow >> nth=0');
    await p.waitForSelector('#opBoard');
    assert.match(await p.locator('.ophead h3').textContent(), /Sicilian Defense/);
    assert.equal(await p.locator('.opvar').textContent(), 'Najdorf Variation');
    assert.equal(await p.locator('.ophead .eco').textContent(), 'B90');
    // stepping (buttons and keys) and following a book move
    await p.click('#opPrev'); assert.equal(await p.evaluate(() => OP.ply), 9);
    await p.focus('#opNext'); await p.keyboard.press('Home'); assert.equal(await p.evaluate(() => OP.ply), 0);
    await p.keyboard.press('End'); assert.equal(await p.evaluate(() => OP.ply), 10);
    const nextN = await p.locator('.opnext .chip').count(); assert.ok(nextN >= 3, 'book continuations after the Najdorf');
    await p.click('.opnext .chip:has-text("Be3")');
    assert.equal(await p.evaluate(() => OP.ucis.length), 11);
    assert.match(await p.locator('.opvar').textContent(), /English Attack|Najdorf/);
    await p.waitForTimeout(500); await p.screenshot({ path: '/tmp/mo/op-desk.png' });
    await axeCheck(p, 'Openings, dark, desktop');
    // practise against the bot from here: you play Black, the line is on the board
    await p.click('#opPractise');
    await p.waitForFunction(() => S.view === 'play' && PL.hist.length === 11);
    assert.deepEqual(await p.evaluate(() => [PL.mode, PL.me, PL.hist[10].san]), ['bot', 'b', 'Be3']);
    // analyse on the board: opened in Review, but not added to the Library
    await p.click('#nav [data-view="openings"]'); await p.click('#opAnalyse');
    await p.waitForFunction(() => S.view === 'review' && S.study && S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
    assert.equal(await p.evaluate(async () => (await Store.allGames()).length), 1, 'only the real game is in the Library');
    assert.deepEqual(p.errors, []);
    await context.close();
    // phone: the list fills the page; a line opens full width with a Back button
    const ph = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const q = await openApp(ph);
    await q.evaluate(() => showView('openings'));
    await q.waitForSelector('#opList .oprow');
    assert.ok(await q.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), 'no page scrolling');
    await q.tap('#opList .oprow >> nth=0');
    assert.equal(await q.evaluate(() => getComputedStyle(document.querySelector('.oplist')).display), 'none');
    assert.ok(await q.evaluate(() => document.getElementById('opBoard').getBoundingClientRect().width > 250));
    await q.waitForTimeout(500); await axeCheck(q, 'Openings detail, phone');
    await q.tap('#opBack');
    assert.notEqual(await q.evaluate(() => getComputedStyle(document.querySelector('.oplist')).display), 'none');
    assert.deepEqual(q.errors, []);
    await ph.close();
  } finally { await browser.close(); }
});
