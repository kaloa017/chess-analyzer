/* Native Stockfish for the desktop app.
   The official Stockfish binary (full NNUE network, all CPU cores) is not part of the exe (it would double its size):
   installEngine() downloads it once, on the user's request, from the official Stockfish release on GitHub into the
   app's data folder (<userData>/engine). Copies shipped in resources/engine by older builds are still used.
   The renderer talks UCI to it through IPC; it cannot choose which program runs or where a download comes from.
   CA_ENGINE (and CA_ENGINE_ARGS, a JSON array) override the binary, for development and tests. */
const { spawn, execFile } = require('child_process');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');

function findEngine(dirs) {
  if (process.env.CA_ENGINE) return { cmd: process.env.CA_ENGINE, args: JSON.parse(process.env.CA_ENGINE_ARGS || '[]') };
  const names = process.platform === 'win32' ? ['stockfish.exe'] : ['stockfish'];
  for (const d of dirs) for (const n of names) { const p = path.join(d, n); try { if (fs.statSync(p).isFile()) return { cmd: p, args: [] }; } catch (e) { /* not here */ } }
  return null;
}

/* host = createHost({ dirs, emit(id, kind, payload) }) — kind 'line' (payload: one output line) or 'exit' (payload: code) */
function createHost(o) {
  const procs = new Map();
  let seq = 0;
  const host = {
    info() {
      const e = findEngine(o.dirs || []);
      const base = { cores: os.cpus().length || 1, memMB: Math.round(os.totalmem() / 1048576), installable: !!o.installDir };
      if (!e) return { ...base, available: false };
      let about = ''; try { about = fs.readFileSync(path.join(path.dirname(e.cmd), 'README.txt'), 'utf8').split('\n')[0]; } catch (err) { /* none */ }
      return { ...base, available: true, about, removable: !!o.installDir && path.dirname(e.cmd) === o.installDir };
    },
    start() {
      const e = findEngine(o.dirs || []);
      if (!e) throw new Error('No desktop engine is installed with this copy of the app.');
      const id = ++seq;
      const ch = spawn(e.cmd, e.args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
      let buf = '';
      ch.stdout.setEncoding('utf8');
      ch.stdout.on('data', d => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); if (line) o.emit(id, 'line', line); }
      });
      ch.on('error', err => { procs.delete(id); o.emit(id, 'exit', String(err.message || err)); });
      ch.on('exit', code => { procs.delete(id); o.emit(id, 'exit', code); });
      ch.stdin.on('error', () => {});
      procs.set(id, ch);
      return id;
    },
    send(id, cmd) {
      const ch = procs.get(id);
      if (!ch || typeof cmd !== 'string' || cmd.length > 20000 || /[\r\n]/.test(cmd)) return false;
      ch.stdin.write(cmd + '\n');
      return true;
    },
    stop(id) {
      const ch = procs.get(id); if (!ch) return;
      procs.delete(id);
      try { ch.stdin.write('quit\n'); } catch (e) { /* closed */ }
      setTimeout(() => { try { ch.kill(); } catch (e) { /* gone */ } }, 500);
    },
    stopAll() { for (const id of [...procs.keys()]) host.stop(id); },
    count: () => procs.size,
  };
  return host;
}

/* ---------- one-time download of the official engine ---------- */
const RELEASE_API = 'https://api.github.com/repos/official-stockfish/Stockfish/releases/latest';
const ALLOWED_HOSTS = /^(api\.github\.com|github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)$/;
// newest first: one universal build (picks the code for the CPU), then the older per-CPU builds
const WIN_ASSETS = [/^stockfish-windows-x86-64-universal\.zip$/, /^stockfish-windows-x86-64-avx2\.zip$/, /^stockfish-windows-x86-64-sse41-popcnt\.zip$/];

/* Download with a fetch implementation. In the desktop app this is Electron's net.fetch, which goes through Chromium's
   network stack (system proxy, VPN and secure-DNS settings, like the browser), not Node's own DNS lookup. */
async function getViaFetch(fetchFn, url, o = {}) {
  const check = x => { const u = new URL(x); if (!o.anyHost && (u.protocol !== 'https:' || !ALLOWED_HOSTS.test(u.hostname))) throw new Error('unexpected download address ' + u.hostname); };
  check(url);
  const ctl = new AbortController();
  let timer = setTimeout(() => ctl.abort(), 60000);
  const kick = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), 60000); };   // abort only when it stalls
  try {
    const res = await fetchFn(url, { headers: { 'User-Agent': 'chess-analyzer-desktop', Accept: o.json ? 'application/vnd.github+json' : '*/*' }, redirect: 'follow', signal: ctl.signal });
    if (res.url) check(res.url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (!o.file) { const t = await res.text(); return o.json ? JSON.parse(t) : t; }
    const total = +res.headers.get('content-length') || 0, out = fs.createWriteStream(o.file), reader = res.body.getReader();
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      kick(); got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise(r => out.once('drain', r));
      if (o.onProgress) o.onProgress(got, total);
    }
    await new Promise((r, j) => { out.on('error', j); out.end(r); });
    return got;
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'the download stalled' : (e.cause && e.cause.message) || e.message);
  } finally { clearTimeout(timer); }
}
function get(url, o = {}, hops = 0) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    if (!o.anyHost && (u.protocol !== 'https:' || !ALLOWED_HOSTS.test(u.hostname))) return reject(new Error('unexpected download address ' + u.hostname));
    const mod = u.protocol === 'http:' ? require('http') : https;
    const req = mod.get(u, { headers: { 'User-Agent': 'chess-analyzer-desktop', Accept: o.json ? 'application/vnd.github+json' : '*/*' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) { res.resume(); return resolve(get(new URL(res.headers.location, u).toString(), o, hops + 1)); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const total = +res.headers['content-length'] || 0;
      let got = 0;
      if (o.file) {
        const out = fs.createWriteStream(o.file);
        res.on('data', c => { got += c.length; if (o.onProgress) o.onProgress(got, total); });
        res.pipe(out); out.on('finish', () => out.close(() => resolve(got))); out.on('error', reject); res.on('error', reject);
      } else {
        const chunks = []; res.on('data', c => chunks.push(c));
        res.on('end', () => { const b = Buffer.concat(chunks); try { resolve(o.json ? JSON.parse(b.toString('utf8')) : b); } catch (e) { reject(e); } });
        res.on('error', reject);
      }
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('the download stalled')));
  });
}
const run = (cmd, args) => new Promise((resolve, reject) => execFile(cmd, args, { windowsHide: true, maxBuffer: 1 << 20 }, (e, so, se) => (e ? reject(new Error((se || e.message).toString().trim())) : resolve())));
// does the program speak UCI? resolves to its "id name"
function probe(cmd, args = []) {
  return new Promise((resolve, reject) => {
    const ch = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    let buf = '', name = '';
    const done = (err, v) => { clearTimeout(t); try { ch.kill(); } catch (e) { /* gone */ } err ? reject(err) : resolve(v); };
    const t = setTimeout(() => done(new Error('the engine did not answer')), 15000);
    ch.stdout.on('data', d => { buf += d; const m = /^id name (.+)$/m.exec(buf); if (m) name = m[1].trim(); if (/^uciok/m.test(buf)) done(null, name || 'Stockfish'); });
    ch.on('error', e => done(e)); ch.on('exit', c => done(new Error('the engine stopped (' + c + ')')));
    ch.stdin.on('error', () => {}); ch.stdin.write('uci\n');
  });
}
function findFile(dir, test) {
  for (const n of fs.readdirSync(dir)) { const p = path.join(dir, n), st = fs.statSync(p); if (st.isDirectory()) { const r = findFile(p, test); if (r) return r; } else if (test(n, p)) return p; }
  return null;
}
/* o = { dir, localFile?, fetch?, api?, assets?, extract?, onProgress?({ phase, got, total }) } -> { name, tag, path } */
async function installEngine(o) {
  const dir = o.dir, win = process.platform === 'win32', exeName = win ? 'stockfish.exe' : 'stockfish';
  const tmp = path.join(dir, '.download'), say = (phase, got = 0, total = 0) => o.onProgress && o.onProgress({ phase, got, total });
  fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  try {
    const fetchFn = o.fetch || (typeof fetch === 'function' ? fetch : null);
    const dl = (url, opt) => (fetchFn ? getViaFetch(fetchFn, url, opt) : get(url, opt));
    const retry = async (f) => { try { return await f(); } catch (e) { await new Promise(r => setTimeout(r, 1500)); return f(); } };
    let rel = { tag_name: '' }, asset = { name: o.localFile ? path.basename(o.localFile) : '' }, zip = null;
    const out = path.join(tmp, 'x'); fs.mkdirSync(out);
    if (o.localFile) {
      // a Stockfish the user downloaded themselves: a .zip from the official site, or the program itself
      if (/\.zip$/i.test(o.localFile)) zip = o.localFile;
      else fs.copyFileSync(o.localFile, path.join(out, win ? 'stockfish.exe' : 'stockfish'));
    } else {
      say('Finding the latest Stockfish release');
      rel = await retry(() => dl(o.api || RELEASE_API, { json: true, anyHost: !!o.api }));
      const assets = rel.assets || [];
      asset = null;
      for (const re of o.assets || WIN_ASSETS) { asset = assets.find(a => re.test(a.name)); if (asset) break; }
      if (!asset) throw new Error('no Windows download in Stockfish ' + (rel.tag_name || ''));
      zip = path.join(tmp, asset.name);
      await retry(() => dl(asset.browser_download_url, { file: zip, anyHost: !!o.api, onProgress: (g, t) => say('Downloading', g, t || asset.size || 0) }));
    }
    if (zip) {
      say('Unpacking');
      try { if (o.extract) await o.extract(zip, out); else await run(win ? 'tar' : 'unzip', win ? ['-xf', zip, '-C', out] : ['-q', zip, '-d', out]); }   // tar.exe ships with Windows 10 and 11
      catch (e) { throw new Error('the file could not be unpacked (is it the Stockfish .zip for Windows?)'); }
    }
    const bin = findFile(out, n => /^stockfish/i.test(n) && (win ? /\.exe$/i.test(n) : !/\.(md|txt|cpp|h|html|nnue|py|sh)$/i.test(n)));
    if (!bin) throw new Error('the download did not contain the engine');
    if (!win) fs.chmodSync(bin, 0o755);
    say('Checking the engine');
    const name = await probe(bin);
    const dest = path.join(dir, exeName);
    fs.rmSync(dest, { force: true }); fs.renameSync(bin, dest);
    fs.writeFileSync(path.join(dir, 'README.txt'), (o.localFile ? `${name} (from ${asset.name}, chosen by the user)` : `${name} (${asset.name}), official build from https://github.com/official-stockfish/Stockfish/releases/tag/${rel.tag_name}`) + '\nGPL-3.0. Delete this folder (or use Settings -> Engine -> Remove) to uninstall.\n');
    return { name, tag: rel.tag_name || '', path: dest };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

module.exports = { createHost, findEngine, installEngine, probe };
