// The screenshots in README.md (docs/screenshots/). Uses the built chess-analyzer.html and the browser the e2e tests use.
//   npm run build && node tools/readme-shots.mjs [outdir=docs/screenshots]
import { mkdirSync } from 'node:fs';
import { launch, openApp, OPERA } from '../test/e2e/helpers.mjs';

const OUT = process.argv[2] || 'docs/screenshots';
const SETTINGS = JSON.stringify({ depth: 14, deep: false, theme: 'dark', sound: false });
mkdirSync(OUT, { recursive: true });

const settle = p => p.waitForTimeout(900);
const analysed = async p => {
  await p.evaluate(pgn => importText(pgn), OPERA);
  await p.waitForFunction(() => S.game && S.res && !S.res.partial && !S.running, null, { timeout: 300000 });
};
// a mistake with a move named in its explanation, for the Explanation shot
const gotoMistake = p => p.evaluate(() => {
  const i = S.res.moves.findIndex(m => ['blunder', 'mistake', 'inaccuracy', 'miss'].includes(m.cls));
  goto(i >= 0 ? i + 1 : 10); showTab('explain');
});
// a few moves on the Play page; free play labels each one. The Blackburne Shilling trap shows a range of labels.
const TRAP = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Qg5', 'Nxf7', 'Qxg2'];
const playSome = (p, sans) => p.evaluate(sans => {
  showView('play');
  for (const san of sans) { const m = legalMoves(PL.pos).find(x => moveToSan(PL.pos, x) === san); if (!m) break; plPlay(m, 'me'); }
}, sans);

const { browser } = await launch();
try {
  for (const phone of [false, true]) {
    const context = await browser.newContext(phone
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
      : { viewport: { width: 1600, height: 900 } });
    await context.addInitScript(s => { localStorage.setItem('ca.settings', s); localStorage.setItem('ca.seenVersion', '99.0.0'); localStorage.setItem('ca.swipeHint', '1'); }, SETTINGS);
    const p = await openApp(context);
    const shot = async name => { await settle(p); await p.screenshot({ path: `${OUT}/${name}.png` }); console.log('wrote', name); };
    await analysed(p);
    if (phone) {
      await p.evaluate(() => goto(24)); await shot('phone-review');
      await p.evaluate(() => showView('puzzles')); await p.waitForTimeout(1500); await shot('phone-puzzles');
      await playSome(p, TRAP); await p.waitForTimeout(4000); await shot('phone-play');
    } else {
      await p.evaluate(() => { goto(31); showTab('moves'); }); await shot('review');
      await gotoMistake(p); await shot('explanation');
      await p.evaluate(() => showView('puzzles')); await p.waitForTimeout(1500); await shot('puzzles');
      await p.evaluate(() => showView('openings')); await p.waitForTimeout(600);
      await p.evaluate(() => { const r = [...document.querySelectorAll('.oprow')].find(x => /Ruy Lopez|Italian|Sicilian/.test(x.textContent)) || document.querySelector('.oprow'); r.click(); });
      await shot('openings');
      await playSome(p, TRAP); await p.waitForTimeout(5000); await shot('play');
    }
    await context.close();
  }
} finally { await browser.close(); }
