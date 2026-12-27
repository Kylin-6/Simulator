'use strict';
const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('artinxPack', {
  read: hash => ipcRenderer.invoke('artinx-read', hash)
});
