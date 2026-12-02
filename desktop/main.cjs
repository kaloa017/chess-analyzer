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
  win = new BrowserWindow({ width: 1400, height: 900, backgroundColor: '#262421', autoHideMenuBar: true, title: 'Chess Analyzer',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.loadFile(pageFile());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https:/.test(url)) shell.openExternal(url); } });
}

function install(file, version) {
  if (!valid(file)) return { ok: false, message: 'That is not a Chess Analyzer file.' };
  fs.copyFileSync(file, updated());
  setTimeout(() => win && win.loadFile(pageFile()), 300);
  return { ok: true, message: `Updated${version ? ' to ' + version : ''}. Reloading… (your data is untouched)` };
}

ipcMain.handle('update-from-file', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose the new chess-analyzer.html', filters: [{ name: 'Chess Analyzer', extensions: ['html'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return { ok: false, message: '' };
  return install(r.filePaths[0]);
});

ipcMain.handle('install-update', async (_e, url, version) => {
  if (!/^https:\/\//.test(url) || !/\.html?(\?|$)/i.test(url)) { shell.openExternal(url); return { ok: false, message: 'Opened the download page in your browser.' }; }
  const tmp = path.join(app.getPath('temp'), 'chess-analyzer-update.html');
  try {
    await new Promise((resolve, reject) => {
      const get = (u, hops) => https.get(u, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) { res.resume(); return get(new URL(res.headers.location, u).href, hops + 1); }
        if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
        res.pipe(fs.createWriteStream(tmp)).on('finish', resolve).on('error', reject);
      }).on('error', reject);
      get(url, 0);
    });
    return install(tmp, version);
  } catch (e) { return { ok: false, message: 'Download failed: ' + e.message }; }
});

app.whenReady().then(() => { Menu.setApplicationMenu(null); open(); app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) open(); }); });
app.on('window-all-closed', () => app.quit());
