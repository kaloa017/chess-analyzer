const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  updateFromFile: () => ipcRenderer.invoke('update-from-file'),
  installUpdate: (url, version, o) => ipcRenderer.invoke('install-update', url, version, o || {}),
  reload: () => ipcRenderer.invoke('reload-app'),
  fetchJson: url => ipcRenderer.invoke('fetch-json', url),
  ccPuzzleStats: user => ipcRenderer.invoke('cc-puzzle-stats', user),
  confirm: msg => ipcRenderer.sendSync('confirm-sync', msg),
  alert: msg => ipcRenderer.sendSync('alert-sync', msg),
  refocus: () => ipcRenderer.send('refocus'),
  // native Stockfish: start() -> id; events arrive through onEvent(fn(id, kind, payload)), kind 'line' or 'exit'
  engine: {
    info: () => ipcRenderer.invoke('engine-info'),
    start: () => ipcRenderer.invoke('engine-start'),
    send: (id, cmd) => ipcRenderer.send('engine-send', id, cmd),
    stop: id => ipcRenderer.invoke('engine-stop', id),
    onEvent: fn => { ipcRenderer.on('engine-event', (_e, id, kind, payload) => fn(id, kind, payload)); },
    install: how => ipcRenderer.invoke('engine-install', how),
    uninstall: () => ipcRenderer.invoke('engine-uninstall'),
    onInstallProgress: fn => { ipcRenderer.on('engine-install-progress', (_e, p) => fn(p)); },
  },
});
