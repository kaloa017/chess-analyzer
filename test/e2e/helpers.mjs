// Shared helpers for the browser tests: launch Brave (or Chrome/Edge) through playwright-core and open the built file.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const APP_URL = pathToFileURL(path.join(ROOT, 'chess-analyzer.html')).href;
const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/brave-browser', '/usr/bin/google-chrome', '/usr/bin/chromium',
].filter(Boolean);
export const BROWSER = CANDIDATES.find(p => existsSync(p));

// Opera game (Morphy 1858): short, decisive, includes sacrifices
export const OPERA = `[Event "Paris"]
[Site "Paris FRA"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]
[WhiteElo "2690"]
[BlackElo "1800"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

export const SHORT = `[White "Alice"]
[Black "Bob"]
[Result "0-1"]

1. f3 e5 2. g4 Qh4# 0-1`;

export async function launch(o = {}) {
  if (!BROWSER) throw new Error('No Chromium-based browser found; set BROWSER_PATH');
  const browser = await chromium.launch({ executablePath: BROWSER, headless: o.headless !== false, args: ['--allow-file-access-from-files'] });
  const context = await browser.newContext({ viewport: o.viewport || { width: 1400, height: 950 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  return { browser, context };
}
// opens the app; collects console errors and page errors in page.errors
export async function openApp(context, url = APP_URL, o = {}) {
  const page = await context.newPage();
  page.errors = [];
  page.on('console', m => { if (m.type() === 'error' && !(o.ignore || []).some(r => r.test(m.text()))) page.errors.push('console: ' + m.text()); });
  page.on('pageerror', e => page.errors.push('pageerror: ' + e.message));
  await page.goto(url);
  await page.waitForFunction(() => typeof S === 'object' && document.readyState === 'complete' && document.documentElement.dataset.ready === '1');
  return page;
}
export async function importPgn(page, pgn) {
  if (!(await page.locator('#dlg').evaluate(d => d.open))) await page.click('#btnImport');
  await page.fill('#pgnText', pgn);
  await page.click('#pgnGo');
}
export const waitAnalysed = (page, timeout = 180000) => page.waitForFunction(() => S.res && !S.res.partial && !S.running, null, { timeout });
