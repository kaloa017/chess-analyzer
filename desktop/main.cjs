// Electron shell for Chess Analyzer: opens the single-file app in its own window.
// Data (IndexedDB) lives in the user-data folder, so replacing/updating the program never touches it.
const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const https = require('https');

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
ipcMain.handle('fetch-json', async (_e, url) => {
  if (!/^https:\/\/www\.chess\.com\/callback\/[\w\/.-]+(\?[\w=&.-]*)?$/.test(String(url))) return { ok: false, message: 'address not allowed' };
  return new Promise(resolve => {
    const get = (u, hops) => https.get(u, { headers: { 'User-Agent': 'chess-analyzer (desktop)', Accept: 'application/json' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 3) { res.resume(); return get(new URL(res.headers.location, u).toString(), hops + 1); }
      if (res.statusCode !== 200) { res.resume(); return resolve({ ok: false, message: 'HTTP ' + res.statusCode }); }
      let body = ''; res.setEncoding('utf8'); res.on('data', c => { body += c; if (body.length > 4e6) res.destroy(); });
      res.on('end', () => { try { resolve({ ok: true, data: JSON.parse(body) }); } catch (e) { resolve({ ok: false, message: 'not JSON' }); } });
    }).on('error', e => resolve({ ok: false, message: e.message }));
    get(url, 0);
  });
});
ipcMain.handle('reload-app', () => { if (win) win.loadFile(pageFile()); return true; });
ipcMain.handle('install-update', async (_e, url, version, o = {}) => {
  if (!/^https:\/\//.test(url) || !/\.html?(\?|$)/i.test(url)) { shell.openExternal(url); return { ok: false, message: 'Opened the download page in your browser.' }; }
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

app.whenReady().then(() => { Menu.setApplicationMenu(null); cleanup(updated()); open(); app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) open(); }); });
app.on('window-all-closed', () => app.quit());
