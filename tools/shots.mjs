// Screenshots of every page at several window sizes and in both themes, for a visual check before a release.
// Uses the built chess-analyzer.html (run `npm run build` first) and the browser the e2e tests use.
//   node tools/shots.mjs [outdir=shots] [sizes=desktop,narrow,phone,small] [themes=dark,light] [only=regex]
//   e.g. node tools/shots.mjs shots phone,small dark "review|library"
// Sizes: desktop 1400×900, wide 1920×1080, laptop 1280×720, mid 1150×800, narrow 900×820, tab 768×1024,
// phone 390×844, small 320×568. The Windows app button only shows over http (npm run serve), not in these file:// shots.
import { mkdirSync } from 'node:fs';
import { launch, openApp, OPERA } from '../test/e2e/helpers.mjs';

const [OUT = 'shots', sizeArg = 'desktop,narrow,phone,small', themeArg = 'dark,light', onlyArg] = process.argv.slice(2);
const SIZES = { desktop: [1400, 900], wide: [1920, 1080], laptop: [1280, 720], mid: [1150, 800], narrow: [900, 820], tab: [768, 1024], phone: [390, 844], small: [320, 568] };
const only = onlyArg ? new RegExp(onlyArg) : null;
mkdirSync(OUT, { recursive: true });
const { browser } = await launch();
try {
  for (const theme of themeArg.split(',')) for (const sz of sizeArg.split(',')) {
    if (!SIZES[sz]) throw new Error(`unknown size ${sz} (${Object.keys(SIZES).join(', ')})`);
    const [w, h] = SIZES[sz], phone = w <= 640;
    const context = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
    await context.addInitScript(s => { localStorage.setItem('ca.settings', s); localStorage.setItem('ca.seenVersion', '99.0.0'); }, JSON.stringify({ depth: 8, deep: false, theme }));
    const p = await openApp(context);
    const shot = async name => { if (only && !only.test(name)) return; await p.waitForTimeout(450); await p.screenshot({ path: `${OUT}/${theme}-${sz}-${name}.png` }); };
    await shot('01-review-empty');
    await p.evaluate(pgn => importText(pgn), OPERA);
    await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 180000 });
    await p.evaluate(() => goto(31));
    await shot('02-review-moves');
    for (const t of ['explain', 'review', 'how']) { await p.evaluate(t => showTab(t), t); await shot('03-review-' + t); }
    if (phone) { await p.evaluate(() => { showTab('moves'); phoneSheet(true); }); await shot('04-review-sheet'); await p.evaluate(() => phoneSheet(false)); }
    for (const v of ['collection', 'openings', 'puzzles', 'play', 'calibration', 'settings', 'chesscom']) { await p.evaluate(v => showView(v), v); await p.waitForTimeout(700); await shot('10-' + v); }
    await p.evaluate(() => showView('collection'));
    for (const t of ['stats', 'openings', 'moves']) { await p.evaluate(t => document.querySelector(`#coltabs [data-ctab="${t}"]`).click(), t); await p.waitForTimeout(600); await shot('11-library-' + t); }
    await p.evaluate(() => showView('openings')); await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelector('.oprow').click()); await shot('12-openings-line');
    await p.evaluate(() => { showView('review'); openImport(); }); await shot('20-import');
    await context.close();
    console.log('done', theme, sz);
  }
} finally { await browser.close(); }
