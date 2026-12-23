// Preload seguro para el cliente de escritorio (contextIsolation: true).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('islaDesktop', {
  isDesktop: true,
  platform: process.platform,
  quit: () => ipcRenderer.send('isla-quit'),
});
