// Assembles the single-file, offline chess-analyzer.html from src/.
// Usage: node build.mjs [--out path]
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const root = dirname(fileURLToPath(import.meta.url));
const src = p => join(root, 'src', p);
const read = p => readFileSync(src(p), 'utf8').replace(/^\uFEFF/, '');
const b64 = p => readFileSync(src(p)).toString('base64');

export function jsModules() {
  return readdirSync(src('js')).filter(f => f.endsWith('.js')).sort();
}

export function build(out = join(root, 'chess-analyzer.html')) {
  const scripts = jsModules().map(f => `/* ===== ${f} ===== */\n${read('js/' + f)}`).join('\n');
  if (scripts.includes('</script')) throw new Error('A source file contains "</script", which would break the inline script.');
  const chartJs = read('assets/chart-4.6.2.umd.min.js');
  if (chartJs.includes('</script')) throw new Error('chart.js contains "</script"');
  // Chess.com default sounds, if fetched with `npm run sounds` (embedded as base64 so the file works offline)
  const sndDir = src('assets/sounds'), sounds = {};
  if (existsSync(sndDir)) for (const f of readdirSync(sndDir).filter(f => f.endsWith('.mp3'))) sounds[f.slice(0, -4)] = 'data:audio/mpeg;base64,' + readFileSync(join(sndDir, f)).toString('base64');
  // the app's own "Wood" sound set (tools/sounds/synth.py), always built in: keys 'wood/<name>'
  const woodDir = join(sndDir, 'wood');
  if (existsSync(woodDir)) for (const f of readdirSync(woodDir).filter(f => f.endsWith('.mp3'))) sounds['wood/' + f.slice(0, -4)] = 'data:audio/mpeg;base64,' + readFileSync(join(woodDir, f)).toString('base64');
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  const assets = [
    `<script type="application/json" id="app-version">${JSON.stringify(version)}</script>`,
    `<script type="application/json" id="snd-data">${JSON.stringify(sounds)}</script>`,
    '<!-- Chart.js 4.6.2 (MIT License, https://www.chartjs.org) -->',
    // kept as text and run on the first chart (26-charts.js chartOk), so the page starts without evaluating it
    `<script type="text/plain" id="chartjs-src">${chartJs}</script>`,
    `<script type="application/json" id="puz-seed">${existsSync(src('data/puzzles-seed.json')) ? read('data/puzzles-seed.json').trim() : '{"puzzles":[]}'}</script>`,
    `<script type="application/json" id="cal-ref">${read('data/caps2-reference.json').trim()}</script>`,
    '<!-- Country flags: country-flag-icons by catamphetamine (MIT License) -->',
    `<script type="application/json" id="flags-data">${read('assets/flags.json').trim()}</script>`,
    `<script type="application/json" id="changelog-data">${JSON.stringify(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).replace(/<\//g, '<\\/')}</script>`,
    '<!-- Chess.com Neo pieces embedded from assets-themes.chess.com for this local analyzer. -->',
    `<script type="application/json" id="chesscom-pieces">${read('assets/pieces.json').trim()}</script>`,
    read('assets/stockfish-NOTICE.txt').trim(),
    `<script type="application/octet-stream" id="sf19-js">${b64('assets/stockfish-19-lite.js')}</script>`,
    // deflate-compressed (2.5 → 1.6 MB of base64); the engine worker inflates it (07-engine.js WorkerTransport)
    `<script type="application/octet-stream" id="sf19-wasm" data-enc="deflate-raw">${deflateRawSync(readFileSync(src('assets/stockfish-19-lite.wasm')), { level: 9 }).toString('base64')}</script>`,
  ].join('\n');
  const html = read('index.html')
    .replace('/*STYLES*/', () => read('styles.css'))
    .replace('<!--ASSETS-->', () => assets)
    .replace('/*SCRIPTS*/', () => scripts);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  return { out, bytes: Buffer.byteLength(html) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const i = process.argv.indexOf('--out');
  const r = build(i > 0 ? process.argv[i + 1] : undefined);
  console.log(`built ${r.out} (${(r.bytes / 1024 / 1024).toFixed(2)} MB)`);
}
