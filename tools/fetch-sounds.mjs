// Downloads Chess.com's default sound theme into src/assets/sounds/ so `npm run build` can embed it (works offline).
//   npm run sounds        (needs internet; run once)
// Files: https://images.chesscomfiles.com/chess-themes/sounds/_MP3_/default/<name>.mp3 — Chess.com's own assets, for personal use.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'sounds');
const BASE = 'https://images.chesscomfiles.com/chess-themes/sounds/_MP3_/default/';
const NAMES = ['move-self', 'move-opponent', 'capture', 'move-check', 'castle', 'promote', 'illegal', 'game-start', 'game-end', 'game-draw', 'notify'];
mkdirSync(DIR, { recursive: true });
let ok = 0;
for (const n of NAMES) {
  try {
    const r = await fetch(BASE + n + '.mp3');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 500) throw new Error('file too small');
    writeFileSync(join(DIR, n + '.mp3'), buf); ok++;
    console.log(`  ${n}.mp3  ${(buf.length / 1024).toFixed(1)} KB`);
  } catch (e) { console.log(`  ${n}.mp3  FAILED (${e.message})`); }
}
console.log(`${ok}/${NAMES.length} sounds saved to ${DIR}. Now run: npm run build`);
