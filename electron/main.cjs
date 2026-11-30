const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

const LOCAL_INDEX_PATH = path.join(__dirname, '..', 'dist', 'index.html');
const PRELOAD_PATH = path.join(__dirname, 'preload.cjs');
const ICON_PATH = path.join(__dirname, 'icon.ico');

function getLocalDbPath() {
  const dir = path.join(app.getPath('userData'), 'LocalData');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'base_local_pos.json');
}

ipcMain.on('abarrotes:read-local-db', (event) => {
  try {
    const dbPath = getLocalDbPath();
    if (fs.existsSync(dbPath)) {
      event.returnValue = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
      return;
    }
  } catch {}
  event.returnValue = null;
});

ipcMain.on('abarrotes:write-local-db', (event, data) => {
  try {
    const dbPath = getLocalDbPath();
    const tmpPath = dbPath + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf-8');
    fs.renameSync(tmpPath, dbPath);
    event.returnValue = true;
    return;
  } catch {}
  event.returnValue = false;
});

function createMainWindow() {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    title: 'Abarrotes IQ',
    width: 1366,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    icon: ICON_PATH,
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://wa.me') || url.startsWith('mailto:') || url.startsWith('tel:')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  // Ejecución 100% local desde archivos instalados en el equipo (sin depender de internet)
  win.loadFile(LOCAL_INDEX_PATH);
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.whenReady().then(createMainWindow);
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
