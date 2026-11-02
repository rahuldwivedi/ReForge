// Synthetic Electron main process for REA contract testing
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile('index.html');
}

// IPC Channel 1: Ping / Pong check
ipcMain.handle('app:ping', async (event, message) => {
  return { status: 'ok', reply: `pong: ${message}`, timestamp: Date.now() };
});

// IPC Channel 2: Fetch notes list
ipcMain.handle('notes:list', async () => {
  return [
    { id: 'note-1', title: 'First Note', content: 'Sample text' },
    { id: 'note-2', title: 'Second Note', content: 'Another note' }
  ];
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
