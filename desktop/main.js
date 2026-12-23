// Cliente de escritorio Windows (Electron) para Isla Primitiva.
// Carga exactamente el mismo cliente web y se conecta al mismo servidor global (cuentas, parcelas, inventario y mundo compartidos).
const { app, BrowserWindow, globalShortcut, ipcMain } = require('electron');
const path = require('node:path');

const SERVER_URL = process.env.ISLA_SERVER_URL || 'http://127.0.0.1:3000';
const START_FULLSCREEN = process.env.ISLA_WINDOWED !== '1';

function createWindow() {
  const win = new BrowserWindow({
    title: 'Isla Primitiva — Supervivencia Medieval Online',
    width: 1280,
    height: 720,
    minWidth: 1024,
    minHeight: 600,
    backgroundColor: '#16110c',
    autoHideMenuBar: true,
    fullscreen: START_FULLSCREEN,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.loadURL(SERVER_URL);

  // Alternar pantalla completa con F11 o Alt+Enter
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.key === 'F11' || (input.alt && input.key === 'Enter'))) {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
ipcMain.on('isla-quit', () => app.quit());

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  globalShortcut.unregisterAll();
  if (process.platform !== 'darwin') app.quit();
});
