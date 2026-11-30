const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('abarrotesNative', {
  isNativeDesktop: true,
  readLocalDB: () => ipcRenderer.sendSync('abarrotes:read-local-db'),
  writeLocalDB: (data) => ipcRenderer.sendSync('abarrotes:write-local-db', data)
});
