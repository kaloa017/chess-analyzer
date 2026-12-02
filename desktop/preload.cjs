const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  updateFromFile: () => ipcRenderer.invoke('update-from-file'),
  installUpdate: (url, version) => ipcRenderer.invoke('install-update', url, version),
});
