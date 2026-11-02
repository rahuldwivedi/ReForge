// Synthetic Electron preload script exposing safe IPC bridge
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  ping: (msg) => ipcRenderer.invoke('app:ping', msg),
  listNotes: () => ipcRenderer.invoke('notes:list')
});
