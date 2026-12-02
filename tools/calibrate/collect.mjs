// Grow the CAPS2 reference set with real Chess.com games that carry Chess.com's own Game Review accuracies.
// Needs internet, so run it on your own PC:
//
//   node tools/calibrate/collect.mjs --users hikaru,magnuscarlsen,yourname --months 6 --max 400
//   npm run calibrate:analyse && npm run calibrate:evaluate && npm run build
//
// Options: --users a,b,c   (Chess.com usernames; pick a spread of ratings, the more varied the better)
//          --months N      (how many recent months per user, default 6)
//          --max N         (stop after N new games, default 400)
// Existing games are kept; duplicates are skipped by game id.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../test/helpers/load.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const users = (arg('--users', '') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const months = +arg('--months', 6), max = +arg('--max', 400);
if (!users.length) { console.error('Usage: node tools/calibrate/collect.mjs --users name1,name2 [--months 6] [--max 400]'); process.exit(1); }

const file = join(ROOT, 'calibration/reference/chesscom-caps2.json');
const set = JSON.parse(readFileSync(file, 'utf8'));
const have = new Set(set.games.map(g => g.id));
const get = async u => { const r = await fetch(u, { headers: { 'User-Agent': 'chess-analyzer calibration collector' } }); if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); };
let added = 0;

for (const user of users) {
  if (added >= max) break;
  let archives;
  try { archives = (await get(`https://api.chess.com/pub/player/${user}/games/archives`)).archives.slice(-months).reverse(); }
  catch (e) { console.warn('skip', user, e.message); continue; }
  for (const url of archives) {
    if (added >= max) break;
    let list;
    try { list = (await get(url)).games || []; } catch (e) { console.warn('skip', url, e.message); continue; }
    for (const g of list) {
      if (added >= max) break;
      if (g.rules !== 'chess' || !g.accuracies || !g.pgn || /\[(FEN|SetUp)\s/.test(g.pgn)) continue;
      const id = 'cc:' + String(g.url).split('/').pop();
      if (have.has(id)) continue;
      const date = (g.pgn.match(/\[Date "([^"]+)"/) || [])[1] || '';
      set.games.push({
        id, set: /checkmated|by checkmate/i.test(g.pgn.match(/\[Termination "([^"]*)"/)?.[1] || '') || /#/.test(g.pgn) ? 'checkmate' : 'general',
        timeClass: g.time_class, timeControl: g.time_control,
        white: { rating: g.white.rating, accuracy: g.accuracies.white },
        black: { rating: g.black.rating, accuracy: g.accuracies.black },
        date, pgn: g.pgn,
      });
      have.add(id); added++;
    }
    console.log(`${user} ${url.split('/').slice(-2).join('/')}: total new ${added}`);
    await new Promise(r => setTimeout(r, 300));          // be polite to the API
  }
}
set.about = set.about.replace(/ \+ \d+ collected games.*$/, '') + ` + ${set.games.length - 65} collected games (tools/calibrate/collect.mjs, ${new Date().toISOString().slice(0, 10)}).`;
writeFileSync(file, JSON.stringify(set));
console.log(`added ${added}; reference set now ${set.games.length} games`);
