'use strict';
// Холст — оболочка настольного приложения (Electron).
const { app, BrowserWindow, Menu, dialog, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#141518',
    title: 'Холст',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Своё меню нарисовано внутри окна, системное не нужно.
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'app', 'index.html'));

  // F12 — инструменты разработчика, Ctrl+R — перезагрузка (удобно при доработке).
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') win.webContents.toggleDevTools();
    if (input.control && input.key.toLowerCase() === 'r' && !app.isPackaged) win.webContents.reload();
  });

  // Предупреждение о несохранённых изменениях при закрытии окна.
  win.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Закрыть без сохранения', 'Отмена'],
      defaultId: 1,
      cancelId: 1,
      title: 'Холст',
      message: 'Есть несохранённые изменения.',
      detail: 'Закрыть программу и потерять их?',
    });
    if (choice === 0) event.preventDefault();
  });

  // Ссылки открываются в обычном браузере, а не внутри редактора.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

// Сохранение файла: системное окно «Сохранить как», запись на диск.
ipcMain.handle('holst:save-file', async (event, name, data, filters) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const safeName = path.basename(String(name || 'image.png'));
  const res = await dialog.showSaveDialog(win, {
    title: 'Сохранить как',
    defaultPath: path.join(app.getPath('pictures'), safeName),
    filters: Array.isArray(filters) ? filters : [],
  });
  if (res.canceled || !res.filePath) return null;
  await fs.promises.writeFile(res.filePath, Buffer.from(data));
  return path.basename(res.filePath);
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
