// Electron shell for Chess Analyzer: opens the single-file app in its own window.
// Data (IndexedDB) lives in the user-data folder, so replacing/updating the program never touches it.
const { app, BrowserWindow, dialog, ipcMain, Menu, shell, net } = require('electron');
const fs = require('fs');
const path = require('path');
const https = require('https');
const { createHost, installEngine } = require('./native-engine.cjs');

const bundled = path.join(__dirname, '..', 'chess-analyzer.html');
const updated = () => path.join(app.getPath('userData'), 'chess-analyzer.html');
const versionOf = file => { try { const m = fs.readFileSync(file, 'utf8').match(/id="app-version">"([\d.]+)"/); return m ? m[1] : null; } catch { return null; } };
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; } return false; };
// An update dropped into the user-data folder wins only if it is newer than the version inside this exe.
const pageFile = () => { const u = versionOf(updated()), b = versionOf(bundled); return u && (!b || newer(u, b) || u === b) ? updated() : bundled; };
const valid = file => { try { const t = fs.readFileSync(file, 'utf8'); return /id="app-version"/.test(t) && /id="sf19-wasm"/.test(t) && t.length > 1e6; } catch { return false; } };

let win;
function open() {
  win = new BrowserWindow({ width: 1400, height: 900, backgroundColor: '#262421', autoHideMenuBar: true, title: 'Chess Analyzer', icon: path.join(__dirname, 'icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.loadFile(pageFile());
  // Electron on Windows can leave text fields unable to receive typing after a reload or a native dialog until the
  // window is re-focused: give the page the keyboard back whenever it (re)loads or the window gets focus.
  const refocus = () => { if (!win || win.isDestroyed()) return; win.webContents.focus(); };
  win.webContents.on('did-finish-load', refocus);
  win.on('focus', refocus);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https:/.test(url)) shell.openExternal(url); } });
}

// Remove what earlier updates left behind: downloads in the temp folder and any other copies of the page in the
// user-data folder (only the active chess-analyzer.html is kept). Your games live in IndexedDB and are never touched.
function cleanup(keep) {
  const dirs = [app.getPath('userData'), app.getPath('temp')];
  for (const d of dirs) {
    let names = []; try { names = fs.readdirSync(d); } catch { continue; }
    for (const n of names) {
      const f = path.join(d, n);
      if (f === keep || !/^chess-analyzer.*\.(html?|tmp|part|old|bak)$/i.test(n)) continue;
      try { fs.unlinkSync(f); } catch { /* in use: try again next time */ }
    }
  }
}
function install(file, version, o = {}) {
  if (!valid(file)) return { ok: false, message: 'That is not a Chess Analyzer file.' };
  const got = versionOf(file);
  if (version && got && newer(version, got)) return { ok: false, message: `The download contains version ${got}, not ${version}.` };
  const dest = updated(), part = dest + '.part';
  fs.copyFileSync(file, part);           // write next to the target first, then swap: never leaves a half-written page
  fs.renameSync(part, dest);
  cleanup(dest);
  if (o.reload !== false) setTimeout(() => win && win.loadFile(pageFile()), 300);
  return { ok: true, version: got || version, message: `Updated${got ? ' to ' + got : version ? ' to ' + version : ''}.${o.reload !== false ? ' Reloading…' : ' Restart to use it.'} (your data is untouched)` };
}

ipcMain.handle('update-from-file', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose the new chess-analyzer.html', filters: [{ name: 'Chess Analyzer', extensions: ['html'] }], properties: ['openFile'] });
  afterDialog();
  if (r.canceled || !r.filePaths[0]) return { ok: false, message: '' };
  return install(r.filePaths[0]);
});

// confirm()/alert() replacements: the page's own dialogs break keyboard input in Electron on Windows, so they are shown
// by the main process and the window is blurred and re-focused afterwards.
function afterDialog() { setTimeout(() => { if (!win || win.isDestroyed()) return; win.blur(); win.focus(); win.webContents.focus(); }, 30); }
ipcMain.on('confirm-sync', (e, msg) => {
  e.returnValue = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['OK', 'Cancel'], defaultId: 0, cancelId: 1, title: 'Chess Analyzer', message: String(msg || '') }) === 0;
  afterDialog();
});
ipcMain.on('alert-sync', (e, msg) => {
  dialog.showMessageBoxSync(win, { type: 'info', buttons: ['OK'], title: 'Chess Analyzer', message: String(msg || '') });
  e.returnValue = true; afterDialog();
});
ipcMain.on('refocus', () => afterDialog());
// JSON from Chess.com's own pages (puzzle-rating chart), which the page itself may not read because of browser rules.
// Only https://www.chess.com/callback/... addresses are allowed.
/* Chess.com puzzle-rating history. Chess.com's stats page loads it from its own service; there is no public address.
   Open that page in a hidden window and read the GetPuzzlesStats response it receives (nothing is sent by us). */
ipcMain.handle('cc-puzzle-stats', async (_e, user) => {
  if (!/^[A-Za-z0-9_-]{3,25}$/.test(String(user))) return { ok: false, message: 'bad username' };
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: true, images: false } });
  w.webContents.setAudioMuted(true);
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));   // no pop-ups from the Chess.com page
  const dbg = w.webContents.debugger;
  try {
    // The debugger never answers in a window that has not loaded anything yet: load a blank page first.
    await w.loadURL('about:blank');
    return await new Promise(resolve => {
      const done = r => { clearTimeout(timer); resolve(r); };
      // Chess.com shows a Cloudflare check first (passes by itself in ~10 s), so allow for a slow connection.
      const timer = setTimeout(() => done({ ok: false, message: 'Chess.com did not send puzzle stats in time' }), 40000);
      try { dbg.attach('1.3'); } catch (e) { return done({ ok: false, message: e.message }); }
      // Pause the response and read it before letting it through (Network.getResponseBody sometimes finds it gone).
      dbg.on('message', async (_ev, method, params) => {
        if (method !== 'Fetch.requestPaused') return;
        const go = () => dbg.sendCommand('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {});
        if (params.responseStatusCode == null) {
          // the page asks for the last 90 days: ask for all time instead (what its "All time" choice sends)
          const body = params.request.postData;
          if (params.request.method === 'POST' && body && /"timeWindow"/.test(body)) {
            const all = body.replace(/"timeWindow":"[A-Z0-9_]+"/, '"timeWindow":"TIME_WINDOW_ALL_TIME"');
            return dbg.sendCommand('Fetch.continueRequest', { requestId: params.requestId, postData: Buffer.from(all).toString('base64') }).catch(() => {});
          }
          return go();
        }
        if (params.responseStatusCode !== 200) { go(); return done({ ok: false, message: 'HTTP ' + params.responseStatusCode }); }
        try {
          const b = await dbg.sendCommand('Fetch.getResponseBody', { requestId: params.requestId });
          const txt = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body;
          done({ ok: true, data: JSON.parse(txt) });
        } catch (e) { done({ ok: false, message: 'unreadable response: ' + e.message }); }
        go();
      });
      dbg.sendCommand('Fetch.enable', { patterns: ['Request', 'Response'].map(requestStage => ({ urlPattern: '*StatsService/GetPuzzlesStats*', requestStage })) }).then(() => {
        // The Cloudflare check reloads the page, which rejects this load (ERR_ABORTED): the timer covers real failures.
        w.loadURL(`https://www.chess.com/member/${encodeURIComponent(user)}/stats/puzzles`).catch(() => {});
      }).catch(e => done({ ok: false, message: e.message }));
    });
  } catch (e) { return { ok: false, message: e.message };
  } finally { try { dbg.detach(); } catch (e) {} w.destroy(); }
});
ipcMain.handle('fetch-json', async (_e, url) => {
  if (!/^https:\/\/www\.chess\.com\/callback\/[\w\/.-]+(\?[\w=&.-]*)?$/.test(String(url))) return { ok: false, message: 'address not allowed' };
  return new Promise(resolve => {
    const get = (u, hops) => https.get(u, { headers: { 'User-Agent': 'chess-analyzer (desktop)', Accept: 'application/json' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 3) {
        res.resume();
        // follow redirects only within Chess.com: the allow-list above must not be bypassed by a redirect
        const next = new URL(res.headers.location, u);
        if (next.protocol !== 'https:' || !/(^|\.)chess\.com$/i.test(next.hostname)) return resolve({ ok: false, message: 'redirected away from Chess.com' });
        return get(next.toString(), hops + 1);
      }
      if (res.statusCode !== 200) { res.resume(); return resolve({ ok: false, message: 'HTTP ' + res.statusCode }); }
      let body = ''; res.setEncoding('utf8'); res.on('data', c => { body += c; if (body.length > 4e6) res.destroy(); });
      res.on('end', () => { try { resolve({ ok: true, data: JSON.parse(body) }); } catch (e) { resolve({ ok: false, message: 'not JSON' }); } });
    }).on('error', e => resolve({ ok: false, message: e.message }));
    get(url, 0);
  });
});
ipcMain.handle('reload-app', () => { if (win) win.loadFile(pageFile()); return true; });
ipcMain.handle('install-update', async (_e, url, version, o = {}) => {
  url = String(url || '');
  // only web addresses: shell.openExternal() on anything else (file:, a program, another protocol) could run it
  if (!/^https:\/\//i.test(url)) return { ok: false, message: 'The update address must start with https://' };
  if (!/\.html?(\?|$)/i.test(url)) { shell.openExternal(url); return { ok: false, message: 'Opened the download page in your browser.' }; }
  const tmp = path.join(app.getPath('temp'), 'chess-analyzer-update.html');
  try {
    await new Promise((resolve, reject) => {
      const get = (u, hops) => https.get(u, { headers: { 'User-Agent': 'chess-analyzer-updater' } }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) { res.resume(); return get(new URL(res.headers.location, u).href, hops + 1); }
        if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
        res.pipe(fs.createWriteStream(tmp)).on('finish', resolve).on('error', reject);
      }).on('error', reject);
      get(url, 0);
    });
    const r = install(tmp, version, o || {});
    try { fs.unlinkSync(tmp); } catch { /* already gone */ }
    return r;
  } catch (e) { try { fs.unlinkSync(tmp); } catch { /* nothing to remove */ } return { ok: false, message: 'Download failed: ' + e.message }; }
});

// native Stockfish (resources/engine/stockfish.exe, added by the release build); see native-engine.cjs
const engineDir = () => path.join(app.getPath('userData'), 'engine');
const engines = createHost({
  installDir: engineDir(),
  dirs: [engineDir(), path.join(process.resourcesPath || '', 'engine'), path.join(__dirname, '..', 'engine')],
  emit: (id, kind, payload) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('engine-event', id, kind, payload); },
});
ipcMain.handle('engine-info', () => engines.info());
ipcMain.handle('engine-start', () => engines.start());
ipcMain.on('engine-send', (_e, id, cmd) => { engines.send(id, cmd); });
ipcMain.handle('engine-stop', (_e, id) => engines.stop(id));
// one-time download of the official engine (Settings -> Engine); progress goes to the window that asked
let installing = null;
ipcMain.handle('engine-install', async (e, how) => {
  if (installing) return installing;
  const wc = e.sender;
  let localFile = null;
  if (how === 'file') {   // the user picks a Stockfish they downloaded themselves
    const w = BrowserWindow.fromWebContents(wc);
    const pick = await dialog.showOpenDialog(w, { title: 'Choose the Stockfish download (.zip) or stockfish .exe', properties: ['openFile'], filters: [{ name: 'Stockfish', extensions: ['zip', 'exe'] }] });
    if (pick.canceled || !pick.filePaths[0]) return { ok: false, cancelled: true };
    localFile = pick.filePaths[0];
  }
  installing = (async () => {
    try {
      fs.mkdirSync(engineDir(), { recursive: true });
      const r = await installEngine({ dir: engineDir(), localFile, fetch: (u, opt) => net.fetch(u, opt), onProgress: p => { if (!wc.isDestroyed()) wc.send('engine-install-progress', p); } });
      return { ok: true, ...r };
    } catch (err) { return { ok: false, message: err.message || String(err) }; } finally { installing = null; }
  })();
  return installing;
});
ipcMain.handle('engine-uninstall', async () => { engines.stopAll(); await new Promise(r => setTimeout(r, 900)); try { fs.rmSync(engineDir(), { recursive: true, force: true }); return { ok: true }; } catch (err) { return { ok: false, message: err.message }; } });
app.on('before-quit', () => engines.stopAll());

// One window at a time: a second copy of the app would share the data folder, and Chromium keeps the database
// (IndexedDB) and settings (localStorage) locked by the first one, so the second could not open or save games.
// Starting the app again brings the open window to the front instead.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (!win || win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
  app.whenReady().then(() => { Menu.setApplicationMenu(null); cleanup(updated()); open(); app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) open(); }); });
}
app.on('window-all-closed', () => app.quit());
