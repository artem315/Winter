'use strict';
// Мост между окном редактора и системой: только сохранение файла через диалог «Сохранить как».
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('holstNative', {
  saveFile: (name, data, filters) => ipcRenderer.invoke('holst:save-file', name, data, filters),
});
