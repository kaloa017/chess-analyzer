const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  updateFromFile: () => ipcRenderer.invoke('update-from-file'),
  installUpdate: (url, version, o) => ipcRenderer.invoke('install-update', url, version, o || {}),
  reload: () => ipcRenderer.invoke('reload-app'),
});
