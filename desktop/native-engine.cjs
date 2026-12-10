/* Native Stockfish for the desktop app.
   The official Stockfish binary (full NNUE network, all CPU cores) is shipped next to the app in resources/engine/
   by the release build. The renderer talks UCI to it through IPC; it cannot choose which program runs.
   CA_ENGINE (and CA_ENGINE_ARGS, a JSON array) override the binary, for development and tests. */
const { spawn } = require('child_process');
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
      return e ? { available: true, cores: os.cpus().length || 1, memMB: Math.round(os.totalmem() / 1048576) } : { available: false };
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

module.exports = { createHost, findEngine };
